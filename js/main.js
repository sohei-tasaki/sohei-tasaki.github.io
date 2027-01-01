document.addEventListener("DOMContentLoaded", () => {
  const RM_USER_ID = "sohei_tasaki";
  const PUB_DATA_URL = "data/publications.json";
  const htmlEl = document.documentElement;
  const langToggleBtn = document.getElementById("lang-toggle");

  // 1. 言語設定の初期化（localStorage または URLパラメータ ?lang=en に対応）
  const urlParams = new URLSearchParams(window.location.search);
  const savedLang = urlParams.get("lang") || localStorage.getItem("site-lang") || "ja";
  setLanguage(savedLang);

  if (langToggleBtn) {
    langToggleBtn.addEventListener("click", () => {
      const current = htmlEl.getAttribute("data-lang");
      const next = current === "ja" ? "en" : "ja";
      setLanguage(next);
    });
  }

  function setLanguage(lang) {
    htmlEl.setAttribute("data-lang", lang);
    htmlEl.setAttribute("lang", lang);
    localStorage.setItem("site-lang", lang);
  }

  // 2. News の読み込みと描画（ローカルの data/news.json）
  fetch("data/news.json")
    .then((res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    })
    .then((items) => {
      const list = document.getElementById("news-list");
      if (!list) return;
      list.innerHTML = items
        .map(
          (item) => `
          <li class="news-item">
            <span class="news-date">${escapeHtml(item.date)}</span>
			<div>
              <span lang="ja">${formatNewsText(item.ja)}</span>
              <span lang="en">${formatNewsText(item.en)}</span>
            </div>					
          </li>
        `
        )
        .join("");
    })
    .catch((err) => console.error("Failed to load news.json:", err));

  // 3. ローカルの data/publications.json から論文・講演を読み込み
  let allPublications = [];
  let currentFilter = "all";
  let showAllYears = false;

  const pubContainer = document.getElementById("pub-list");

  fetch(PUB_DATA_URL, { cache: "no-cache" })
    .then((res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    })
    .then((data) => {
      const records = Array.isArray(data) ? data : data.items || [];

      if (!Array.isArray(data) && data.updatedAt) {
        const updatedJa = document.getElementById("pub-updated-ja");
        const updatedEn = document.getElementById("pub-updated-en");
        if (updatedJa) updatedJa.textContent = `（最終更新: ${data.updatedAt}）`;
        if (updatedEn) updatedEn.textContent = `(Last updated: ${data.updatedAt})`;
      }

      const normalized = [];
      records.forEach((rec) => {
        const recType = rec.type || (rec.insert && rec.insert.type) || "";
        const merge = rec.merge || rec;
        if (!merge || (merge.display && merge.display !== "disclosed")) return;

        if (recType === "published_papers") {
          normalized.push(normalizePaper(merge));
        } else if (recType === "presentations") {
          normalized.push(normalizeTalk(merge));
        }
      });

      allPublications = normalized;
      renderPublications(currentFilter);
    })
    .catch((err) => {
      console.error("Failed to load local publications.json:", err);
      if (pubContainer) {
        pubContainer.innerHTML = `
          <p class="loading-text">
            <span lang="ja">業績データの読み込みに失敗しました。<a href="https://researchmap.jp/${RM_USER_ID}/" target="_blank" rel="noopener">researchmap</a> を直接ご覧ください。</span>
            <span lang="en">Failed to load publications. Please visit <a href="https://researchmap.jp/${RM_USER_ID}/" target="_blank" rel="noopener">researchmap</a> directly.</span>
          </p>
        `;
      }
    });

  // フィルタボタンのイベント設定
  document.querySelectorAll(".filter-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".filter-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      currentFilter = btn.dataset.filter;
      renderPublications(currentFilter);
    });
  });

  // --- researchmap JSON の正規化ヘルパー ---

  function normalizeText(str) {
    if (!str) return "";
    return String(str).normalize("NFC");
  }

  function pickLang(obj, preferredLang) {
    if (!obj) return "";
    if (typeof obj === "string") return normalizeText(obj);
    return normalizeText(obj[preferredLang] || obj.en || obj.ja || "");
  }

  function formatAuthors(authorsObj, preferredLang) {
    if (!authorsObj) return "";
    const list = authorsObj[preferredLang] || authorsObj.en || authorsObj.ja || [];
    if (!Array.isArray(list)) return "";
    return list.map((a) => normalizeText(a.name)).filter(Boolean).join(", ");
  }

  function sanitizeUrl(url) {
    if (!url) return "";
    const trimmed = String(url).trim();
    return /^https?:\/\//i.test(trimmed) ? trimmed : "";
  }

  function normalizePaper(item) {
    const dateStr = item.publication_date || "";
    const year = parseInt(dateStr.slice(0, 4), 10) || 0;

    const vol = item.volume ? `Vol. ${item.volume}` : "";
    const num = item.number ? `No. ${item.number}` : "";

    let pages = "";
    if (item.starting_page && item.ending_page) {
      pages =
        String(item.starting_page) === String(item.ending_page)
          ? String(item.starting_page)
          : `pp. ${item.starting_page}-${item.ending_page}`;
    } else if (item.starting_page) {
      pages = String(item.starting_page);
    }
    const details = [vol, num, pages].filter(Boolean).join(", ");

    let link = "";
    if (item.identifiers && item.identifiers.doi && item.identifiers.doi[0]) {
      link = `https://doi.org/${item.identifiers.doi[0]}`;
    } else if (item.see_also && item.see_also[0] && item.see_also[0]["@id"]) {
      link = item.see_also[0]["@id"];
    }

    return {
      type: "paper",
      year,
      dateStr,
      titleJa: pickLang(item.paper_title, "ja"),
      titleEn: pickLang(item.paper_title, "en"),
      authorsJa: formatAuthors(item.authors, "ja"),
      authorsEn: formatAuthors(item.authors, "en"),
      venueJa: [pickLang(item.publication_name, "ja"), details].filter(Boolean).join(", "),
      venueEn: [pickLang(item.publication_name, "en"), details].filter(Boolean).join(", "),
      url: sanitizeUrl(link),
    };
  }

  function normalizeTalk(item) {
    const dateStr = item.publication_date || item.from_event_date || "";
    const year = parseInt(dateStr.slice(0, 4), 10) || 0;

    let link = "";
    if (item.see_also && item.see_also[0] && item.see_also[0]["@id"]) {
      link = item.see_also[0]["@id"];
    }

    return {
      type: "talk",
      year,
      dateStr,
      titleJa: pickLang(item.presentation_title, "ja"),
      titleEn: pickLang(item.presentation_title, "en"),
      authorsJa: formatAuthors(item.presenters, "ja"),
      authorsEn: formatAuthors(item.presenters, "en"),
      venueJa: pickLang(item.event, "ja"),
      venueEn: pickLang(item.event, "en"),
      url: sanitizeUrl(link),
    };
  }

  // --- 描画処理 ---

  function renderYearGroups(items) {
    const byYear = items.reduce((acc, item) => {
      const y = item.year || "Other";
      acc[y] = acc[y] || [];
      acc[y].push(item);
      return acc;
    }, {});

    const years = Object.keys(byYear).sort((a, b) => {
      if (a === "Other") return 1;
      if (b === "Other") return -1;
      return Number(b) - Number(a);
    });

    return years
      .map(
        (year) => `
        <div class="pub-year-group">
          <h3 class="pub-year">${year} <span class="pub-count">(${byYear[year].length})</span></h3>
          <ul class="pub-list">
            ${byYear[year]
              .map(
                (p) => `
                <li class="pub-item">
                  <span class="pub-badge">${p.type}</span>
                  <span lang="ja">
                    ${p.authorsJa ? `<span class="pub-authors">${escapeHtml(p.authorsJa)}, </span>` : ""}
                    <span class="pub-title">"${formatSafeTitle(p.titleJa)}"</span>
                    ${p.venueJa ? `, <span class="pub-venue">${escapeHtml(p.venueJa)}</span>` : ""}
                  </span>
                  <span lang="en">
                    ${p.authorsEn ? `<span class="pub-authors">${escapeHtml(p.authorsEn)}, </span>` : ""}
                    <span class="pub-title">"${formatSafeTitle(p.titleEn)}"</span>
                    ${p.venueEn ? `, <span class="pub-venue">${escapeHtml(p.venueEn)}</span>` : ""}
                  </span>
                  ${p.url ? `<a class="pub-link" href="${escapeHtml(p.url)}" target="_blank" rel="noopener">[Link]</a>` : ""}
                </li>
              `
              )
              .join("")}
          </ul>
        </div>
      `
      )
      .join("");
  }

  function renderPublications(filterType) {
    if (!pubContainer) return;

    const filtered =
      filterType === "all"
        ? allPublications.slice()
        : allPublications.filter((p) => p.type === filterType);

    if (filtered.length === 0) {
      pubContainer.innerHTML = `
        <p class="loading-text">
          <span lang="ja">該当する業績がありません。</span>
          <span lang="en">No items found.</span>
        </p>
      `;
      return;
    }

    filtered.sort((a, b) => (b.dateStr || "").localeCompare(a.dateStr || ""));

    const minYear = new Date().getFullYear() - 4; // 今年を含む直近5年
    const recentItems = filtered.filter((p) => p.year >= minYear);
    const olderItems = filtered.filter((p) => p.year < minYear);

    // 直近5年が0件のときは、空画面を防ぐため取得できた全件を表示
    const hasRecent = recentItems.length > 0;
    const primaryHtml = hasRecent
      ? renderYearGroups(recentItems)
      : renderYearGroups(filtered);

    let archiveHtml = "";
    let toggleHtml = "";

    if (hasRecent && olderItems.length > 0) {
      const validOlderYears = olderItems.map((p) => p.year).filter((y) => y > 0);
      const oldestYear = validOlderYears.length > 0 ? Math.min(...validOlderYears) : 0;
      const rangeJa = oldestYear > 0 ? `・${oldestYear}〜${minYear - 1}年` : "";
      const rangeEn = oldestYear > 0 ? `, ${oldestYear}–${minYear - 1}` : "";

      if (showAllYears) {
        archiveHtml = `<div id="pub-archive" class="pub-archive">${renderYearGroups(olderItems)}</div>`;
      }

      toggleHtml = `
        <div class="pub-toggle-wrap">
          <button
            type="button"
            id="pub-toggle-all"
            class="pub-toggle-btn"
            aria-expanded="${showAllYears}"
            aria-controls="pub-archive"
          >
            ${
              showAllYears
                ? `<span lang="ja">直近5年のみ表示に戻す</span><span lang="en">Show only recent 5 years</span>`
                : `<span lang="ja">過去の業績をすべて表示（${olderItems.length}件${rangeJa}）</span><span lang="en">Show all past works (${olderItems.length} items${rangeEn})</span>`
            }
          </button>
        </div>
      `;
    }

    pubContainer.innerHTML = primaryHtml + archiveHtml + toggleHtml;

    const toggleBtn = document.getElementById("pub-toggle-all");
    if (toggleBtn) {
      toggleBtn.addEventListener("click", () => {
        showAllYears = !showAllYears;
        renderPublications(currentFilter);
      });
    }
  }

  function escapeHtml(str) {
    if (!str) return "";
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }
				
// <i>...</i> だけを安全に斜体として復元（閉じタグのない <i> や属性付き・他のタグはエスケープのまま）
  function escapeWithItalic(str) {
    return escapeHtml(str).replace(
      /&lt;i&gt;((?:(?!&lt;\/?i&gt;)[\s\S])*?)&lt;\/i&gt;/gi,
      "<i>$1</i>"
    );
  }

  // [テキスト](URL) だけを安全にリンクへ変換（http / https のみ許可・<i>...</i> 斜体対応）
  function formatNewsText(str) {
    const text = String(str || "");
    const linkPattern = /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g;
    let result = "";
    let lastIndex = 0;
    let match;

    while ((match = linkPattern.exec(text)) !== null) {
      result += escapeWithItalic(text.slice(lastIndex, match.index));
      const cleanUrl = sanitizeUrl(match[2]);
      result += cleanUrl
        ? `<a class="news-link" href="${escapeHtml(cleanUrl)}" target="_blank" rel="noopener noreferrer">${escapeWithItalic(match[1])}</a>`
        : escapeWithItalic(match[0]);
      lastIndex = match.index + match[0].length;
    }

    result += escapeWithItalic(text.slice(lastIndex));
    return result;
  }			
				
  // タイトル内の <i>...</i> / <I>...</I> だけを安全に斜体として復元
  function formatSafeTitle(str) {
    return escapeHtml(normalizeText(str))
      .replace(/&lt;i&gt;/gi, "<i>")
      .replace(/&lt;\/i&gt;/gi, "</i>");
  }

  // 4. 細胞のように漂い・ゆがむ背景アニメーション（消えたら自動削除）
  (function initCellBackground() {
    var reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    document.querySelectorAll("[data-tlani-bgcell]").forEach(function (bg) {
      if (bg.dataset.tlaniInit) return;
      bg.dataset.tlaniInit = "1";
      var count = parseInt(bg.dataset.count, 10) || 18;

      function spawn(still) {
        var b = document.createElement("i");
        var s = 10 + Math.random() * 18; // サイズ: 10〜28px
        var op = 0.25 + Math.random() * 0.45; // 透明度: 0.25〜0.70

        b.style.width = b.style.height = s + "px";
        b.style.left = Math.random() * 100 + "%";
		b.style.top = Math.random() * 100 + "%";
				
        var t = Math.random();
        var r = Math.round(19 + (30 - 19) * t);
        var g = Math.round(42 + (178 - 42) * t);
        var bl = Math.round(82 + (242 - 82) * t);
        b.style.setProperty('--c1', 'rgb(' + r + ',' + g + ',' + bl + ')');				

        if (still) {
          b.style.opacity = op;
          b.style.animation = "none";
        } else {
          b.style.setProperty("--op", op);
          b.style.setProperty("--dx", Math.random() * 120 - 60 + "px");
          b.style.setProperty("--dy", Math.random() * 120 - 60 + "px");
          b.style.setProperty("--dur", 6 + Math.random() * 6 + "s");
          b.style.setProperty("--morph-dur", 2.5 + Math.random() * 3 + "s");
          b.addEventListener("animationend", function () {
            b.remove();
          });
        }
        bg.appendChild(b);
      }

      if (reduced) {
        for (var i = 0; i < count; i++) spawn(true);
        return;
      }

      var raf = 0,
        last = 0,
        shown = true,
        gap = 9000 / count;
      function tick(now) {
        if (now - last > gap) {
          last = now;
          spawn(false);
        }
        raf = requestAnimationFrame(tick);
      }
      function start() {
        if (!raf && shown) raf = requestAnimationFrame(tick);
      }
      function stop() {
        cancelAnimationFrame(raf);
        raf = 0;
      }

      for (var j = 0; j < Math.min(8, count); j++) {
        spawn(false);
      }
      start();

      if ("IntersectionObserver" in window) {
        new IntersectionObserver(function (en) {
          shown = en[0].isIntersecting;
          if (shown) start();
          else stop();
        }).observe(bg);
      }
    });
  })();
});