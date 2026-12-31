/* ==========================================================================
   Academic Portal — behaviour
   No dependencies. Everything here is progressive: the pages work without it.

     1  Theme
     2  Mobile navigation
     3  Search
     4  Section scrollspy
     5  Study home
   ========================================================================== */

(function () {
  "use strict";

  var root = document.documentElement;
  var BASE = root.getAttribute("data-base") || "";

  /* --- 1  Theme ---------------------------------------------------------
     The resolved theme is written to <html data-theme> by an inline script
     in the head so there is no flash; this only wires the toggle.          */

  function initTheme() {
    var btn = document.querySelector(".theme-toggle");
    if (!btn) return;

    function label() {
      var dark = root.getAttribute("data-theme") === "dark";
      btn.setAttribute("aria-label", dark ? "Switch to light theme" : "Switch to dark theme");
      btn.setAttribute("title", dark ? "Light theme" : "Dark theme");
    }

    btn.addEventListener("click", function () {
      var next = root.getAttribute("data-theme") === "dark" ? "light" : "dark";
      root.setAttribute("data-theme", next);
      try { localStorage.setItem("portal-theme", next); } catch (e) {}
      label();
    });

    label();
  }

  /* --- 2  Mobile navigation --------------------------------------------- */

  function initNav() {
    var toggle = document.querySelector(".nav-toggle");
    var nav = document.getElementById("site-nav");
    if (!toggle || !nav) return;

    function setOpen(open) {
      nav.setAttribute("data-open", open ? "true" : "false");
      toggle.setAttribute("aria-expanded", open ? "true" : "false");
    }

    toggle.addEventListener("click", function (e) {
      e.stopPropagation();
      var opening = nav.getAttribute("data-open") !== "true";
      if (opening) {
        var search = document.querySelector('.search-toggle[aria-expanded="true"]');
        if (search) search.click();
      }
      setOpen(opening);
      if (opening && e.detail === 0) nav.querySelector("a").focus();
    });

    document.addEventListener("focusin", function (e) {
      if (!nav.contains(e.target) && !toggle.contains(e.target)) setOpen(false);
    });

    nav.addEventListener("click", function (e) {
      if (e.target.closest("a")) setOpen(false);
    });

    document.addEventListener("click", function (e) {
      if (nav.getAttribute("data-open") === "true" &&
          !nav.contains(e.target) && !toggle.contains(e.target)) setOpen(false);
    });

    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && nav.getAttribute("data-open") === "true") {
        setOpen(false);
        toggle.focus();
      }
    });

    // The menu is a fixed overlay below 54rem only; reset when we grow past it.
    var mq = window.matchMedia("(min-width: 54rem)");
    (mq.addEventListener ? mq.addEventListener.bind(mq, "change") : mq.addListener.bind(mq))(
      function () { setOpen(false); }
    );
  }

  /* --- 3  Search ---------------------------------------------------------
     The index is a static JSON file built by tools/build-search-index.py.
     It is fetched once, on first intent (focus or keypress), so the page
     itself costs nothing.                                                  */

  var IDX = null;
  var idxState = "idle"; // idle | loading | ready | error
  var idxPromise = null;

  function loadIndex() {
    // One shared promise: focus starts the fetch, the first keystroke waits on
    // that same fetch rather than resolving immediately against a null index.
    if (idxPromise) return idxPromise;
    idxState = "loading";
    idxPromise = fetch(BASE + "assets/search-index.json")
      .then(function (r) {
        if (!r.ok) throw new Error(r.status);
        return r.json();
      })
      .then(function (data) {
        IDX = data.records || [];
        IDX.forEach(function (r) {
          r._h = fold([r.t, r.c, r.u, r.k, r.x, r.code].join(" "));
          r._t = fold(r.t);
          r._unit = unitNumber((r.u || "").replace(/^Unit /, ""));
        });
        idxState = "ready";
        return IDX;
      })
      .catch(function () { idxState = "error"; idxPromise = null; return null; });
    return idxPromise;
  }

  function fold(text) {
    return text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  }

  function unitNumber(label) {
    if (/^\d+$/.test(label)) return Number(label);
    return ["", "i", "ii", "iii", "iv", "v", "vi", "vii", "viii", "ix", "x"].indexOf(label.toLowerCase());
  }

  function parseQuery(q) {
    var query = {};
    // Match identifiers as fields, so Unit II does not also return Unit III.
    var words = fold(q)
      .replace(/\b(cs[a-z]{2})[ -]?(\d{4})\b/g, function (_, prefix, n) {
        query.code = (prefix + n).toUpperCase(); return " ";
      })
      .replace(/\bunit[ -]*(\d+|v?i{1,3}|iv|ix|v|x)\b/g, function (_, n) {
        query.unit = unitNumber(n); return " ";
      })
      .replace(/\b(?:lecture|lec|l)[ -]*(\d+)\b/g, function (_, n) {
        query.lecture = Number(n); return " ";
      });
    query.terms = words.split(/\s+/).filter(Boolean);
    return query;
  }

  function score(rec, query, type) {
    if (query.code && rec.code !== query.code) return 0;
    if (query.unit !== undefined && (!query.unit || rec._unit !== query.unit)) return 0;
    if (query.lecture !== undefined && rec.n !== query.lecture) return 0;
    if (type === "Download") {
      if (/\.html(?:[?#]|$)/i.test(rec.url)) return 0;
    } else if (type && rec.k !== type) return 0;
    var terms = query.terms;
    var total = 1;
    for (var i = 0; i < terms.length; i++) {
      var term = terms[i];
      if (rec._h.indexOf(term) === -1) return 0;       // every term must appear
      var inTitle = rec._t.indexOf(term);
      if (inTitle === 0) total += 12;                   // title starts with it
      else if (inTitle > 0) {
        total += /\W/.test(rec._t.charAt(inTitle - 1)) ? 8 : 6;
      } else total += 2;                                // matched elsewhere
    }
    if (rec.p) total += rec.p;                          // per-record priority
    return total;
  }

  function escapeHTML(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function highlight(text, terms) {
    if (!terms.length) return escapeHTML(text);
    // Only add markup around literal matches in the original text.
    var pattern = terms.map(function (term) {
      return term.replace(/[.*+?^$()|[\]\\]/g, "\\$&").replace(/[{}]/g, "\\$&");
    }).join("|");
    return text.split(new RegExp("(" + pattern + ")", "ig")).map(function (part, i) {
      return i % 2 ? "<mark>" + escapeHTML(part) + "</mark>" : escapeHTML(part);
    }).join("");
  }

  function initSearch(box) {
    if (!box) return;

    var input = box.querySelector(".search__input");
    var panel = box.querySelector(".search__panel");
    var clear = box.querySelector(".search__clear");
    if (!input || !panel) return;

    var type = document.createElement("select");
    type.className = "search__type";
    type.setAttribute("aria-label", "Filter by resource type");
    [["", "All types"], ["Course", "Courses"], ["Lecture", "Lectures"], ["Notes", "Notes"],
      ["Lab", "Labs"], ["Download", "Downloads"], ["Assessment", "Assessments"],
      ["Post", "Writing"]].forEach(function (option) {
      type.add(new Option(option[1], option[0]));
    });
    input.after(type);
    var active = -1;
    var generation = 0;

    function close() {
      generation++;
      input.removeAttribute("aria-activedescendant");
      panel.replaceChildren();
      box.setAttribute("data-open", "false");
      input.setAttribute("aria-expanded", "false");
      active = -1;
    }

    function open() {
      box.setAttribute("data-open", "true");
      input.setAttribute("aria-expanded", "true");
    }

    function setActive(i) {
      var nodes = panel.querySelectorAll(".search__hit");
      if (!nodes.length) return;
      if (i < 0) i = nodes.length - 1;
      if (i >= nodes.length) i = 0;
      nodes.forEach(function (n) { n.removeAttribute("data-active"); n.removeAttribute("aria-selected"); });
      nodes[i].setAttribute("aria-selected", "true");
      nodes[i].setAttribute("data-active", "true");
      nodes[i].scrollIntoView({ block: "nearest" });
      input.setAttribute("aria-activedescendant", nodes[i].id);
      active = i;
    }

    function message(html) {
      panel.innerHTML = '<p class="search__status">' + html + "</p>";
      open();
    }

    function render(q) {
      var query = parseQuery(q);
      if (idxState === "error") {
        message("Search could not load. Type again to retry.");
        return;
      }

      var hits = [];
      for (var i = 0; i < IDX.length; i++) {
        var s = score(IDX[i], query, type.value);
        if (s > 0) hits.push({ r: IDX[i], s: s });
      }
      hits.sort(function (a, b) {
        return b.s - a.s || (a.r.n ?? Infinity) - (b.r.n ?? Infinity) || a.r.t.length - b.r.t.length;
      });

      if (!hits.length) {
        message("No matches for &ldquo;" + escapeHTML(q) + "&rdquo;.");
        return;
      }

      // Group by course so results read as a path into the library.
      var order = [], groups = {};
      hits.forEach(function (h) {
        var key = h.r.c || "Portal";
        if (!groups[key]) { groups[key] = []; order.push(key); }
        groups[key].push(h.r);
      });

      var html = "", n = 0;
      order.forEach(function (key) {
        html += '<div class="search__group">' +
                '<p class="search__group-head">' + escapeHTML(key) + "</p>";
        groups[key].forEach(function (r) {
          var path = [];
          if (r.code) path.push(escapeHTML(r.code));
          if (r.u) path.push(escapeHTML(r.u));
          if (r.n !== undefined) path.push("Lecture " + r.n);
          if (r.k && (r.k !== "Lecture" || r.n === undefined)) path.push(escapeHTML(r.k));
          html += '<a class="search__hit" id="' + escapeHTML(input.id) + '-hit-' + n + '" role="option" ' +
                  'href="' + escapeHTML(BASE + r.url) + '">' +
                  '<span class="search__hit-title">' + highlight(r.t, query.terms) + "</span>" +
                  (path.length
                    ? '<span class="search__hit-path">' +
                      path.map(function (p) { return "<span>" + p + "</span>"; }).join("") +
                      "</span>"
                    : "") +
                  "</a>";
          n++;
        });
        html += "</div>";
      });

      html += '<p class="search__foot"><span>' + hits.length +
              (hits.length === 1 ? " result" : " results") +
              "</span><span>&uarr;&darr; move &middot; &crarr; open &middot; esc close</span></p>";

      panel.innerHTML = html;
      panel.scrollTop = 0;
      open();
      active = -1;
    }

    function onInput() {
      var q = input.value.trim();
      var request = ++generation;
      active = -1;
      input.removeAttribute("aria-activedescendant");
      box.setAttribute("data-has-query", q ? "true" : "false");
      if (!q) { type.value = ""; close(); return; }
      if (idxState === "ready") { render(q); return; }
      message("Searching…");
      loadIndex().then(function () {
        if (request === generation) render(q);
      });
    }

    type.addEventListener("change", onInput);
    type.addEventListener("keydown", function (e) {
      if (e.key === "Escape") { input.focus(); close(); }
    });
    input.addEventListener("focus", function () {
      if (input.value.trim()) onInput();
      else loadIndex();
    });
    input.addEventListener("input", onInput);
    box.addEventListener("focusout", function (e) {
      if (e.relatedTarget && !box.contains(e.relatedTarget)) close();
    });

    input.addEventListener("keydown", function (e) {
      var open_ = box.getAttribute("data-open") === "true";
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        if (!input.value.trim()) return;
        e.preventDefault();
        if (!open_) onInput();
        setActive(active + (e.key === "ArrowDown" ? 1 : -1));
      } else if (e.key === "Enter") {
        var node = open_ && panel.querySelector('.search__hit[data-active="true"]');
        if (node) { e.preventDefault(); window.location.href = node.href; }
      } else if (e.key === "Escape") {
        // The browser otherwise clears type=search on the first Escape.
        e.preventDefault();
        if (open_) { close(); } else { input.value = ""; onInput(); }
      }
    });

    if (clear) {
      clear.addEventListener("click", function () {
        input.value = "";
        onInput();
        input.focus();
      });
    }

    document.addEventListener("click", function (e) {
      if (!box.contains(e.target)) close();
    });

  }

  /* The masthead carries a search field on every page; it is collapsed until
     asked for, by the toolbar button or by "/". */
  function initSearchAll() {
    var boxes = document.querySelectorAll("[data-search]");
    Array.prototype.forEach.call(boxes, initSearch);
    if (!boxes.length) return;

    var toggle = document.querySelector(".search-toggle");
    var drawer = document.getElementById("masthead-search");

    function openDrawer() {
      if (!drawer) return null;
      var menu = document.querySelector('.nav-toggle[aria-expanded="true"]');
      if (menu) menu.click();
      drawer.setAttribute("data-open", "true");
      if (toggle) toggle.setAttribute("aria-expanded", "true");
      return drawer.querySelector(".search__input");
    }

    function closeDrawer() {
      if (!drawer) return;
      drawer.setAttribute("data-open", "false");
      if (toggle) toggle.setAttribute("aria-expanded", "false");
    }

    if (toggle) {
      toggle.addEventListener("click", function (e) {
        e.stopPropagation();
        if (drawer.getAttribute("data-open") === "true") {
          closeDrawer();
          return;
        }
        var field = openDrawer();
        if (field) field.focus();
      });
    }

    function visibleInput() {
      // The drawer collapses by clipping, which does not change the input's
      // own box, so measuring it proves nothing. Look for a field that lives
      // outside the drawer instead: on the home page that is the hero search.
      for (var i = 0; i < boxes.length; i++) {
        var el = boxes[i].querySelector(".search__input");
        if (!el || (drawer && drawer.contains(el))) continue;
        if (el.offsetParent !== null && el.getBoundingClientRect().height > 4) return el;
      }
      return null;
    }

    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && drawer && drawer.getAttribute("data-open") === "true") {
        closeDrawer();
        if (toggle) toggle.focus();
        return;
      }
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return;
      var t = e.target;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
      e.preventDefault();
      var field = visibleInput() || openDrawer();
      if (field) { field.focus(); field.select(); }
    });
  }

  /* --- 4  Section scrollspy ---------------------------------------------- */

  function initSpy() {
    var links = Array.prototype.slice.call(document.querySelectorAll(".toc__link"));
    if (!links.length || !("IntersectionObserver" in window)) return;

    var targets = links
      .map(function (a) { return document.querySelector(a.getAttribute("href")); })
      .filter(Boolean);
    if (!targets.length) return;

    var visible = new Set();

    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) visible.add(en.target.id);
        else visible.delete(en.target.id);
      });
      var first = targets.filter(function (t) { return visible.has(t.id); })[0];
      links.forEach(function (a) {
        var on = first && a.getAttribute("href") === "#" + first.id;
        if (on) a.setAttribute("aria-current", "true");
        else a.removeAttribute("aria-current");
      });
    }, { rootMargin: "-72px 0px -60% 0px", threshold: 0 });

    targets.forEach(function (t) { io.observe(t); });
  }

  /* --- 5  Study home ----------------------------------------------------
     Only a relative lesson path is stored. Titles, links and practice URLs
     always come from the current course guide, including after a rename. */
  function initStudy() {
    var library = document.getElementById("courses");
    if (!library || !library.matches("details.library")) return;

    function revealLibrary() {
      if (location.hash === "#courses") library.open = true;
    }
    if (matchMedia("(max-width: 44rem)").matches && location.hash !== "#courses") {
      library.open = false;
    }
    revealLibrary();
    window.addEventListener("hashchange", revealLibrary);
    document.querySelectorAll('a[href="#courses"],a[href="index.html#courses"]').forEach(function (link) {
      link.addEventListener("click", function () { library.open = true; });
    });

    var picker = document.getElementById("lecture-picker");
    if (!picker || !picker.options.length) return;
    var open = document.getElementById("study-open");
    var practice = document.getElementById("study-practice");
    var recent = document.getElementById("study-recent");
    var last = "";
    function display() {
      var item = picker.selectedOptions[0];
      if (!item) return;
      var resume = item.value === last;
      document.getElementById("lecture-label").textContent = item.dataset.label;
      document.getElementById("lecture-title").textContent = item.textContent.split(" · ").slice(1).join(" · ");
      open.href = item.value;
      open.firstElementChild.textContent = resume ? "Resume lecture" : last ? "Open lecture" : "Start lecture";
      practice.href = item.dataset.practice;
      recent.hidden = !resume;
      picker.dispatchEvent(new Event("lecturechange"));
    }
    function restore() {
      var stored;
      try { stored = localStorage.getItem("portal-last-CSEG2006"); } catch (_) {}
      var entry = Array.from(picker.options).find(function (option) {
        return decodeURIComponent(option.value) === stored;
      });
      last = entry ? entry.value : "";
      picker.selectedIndex = entry ? entry.index : 0;
      display();
    }
    document.getElementById("forget-lecture").addEventListener("click", function () {
      try { localStorage.removeItem("portal-last-CSEG2006"); } catch (_) {}
      last = "";
      picker.selectedIndex = 0;
      display();
      picker.focus();
    });
    picker.hidden = false;
    picker.addEventListener("change", display);
    restore();
    window.addEventListener("pageshow", function (event) { if (event.persisted) restore(); });
    window.addEventListener("storage", function (event) {
      if (!event.key || event.key === "portal-last-CSEG2006") restore();
    });
  }

  function ready(fn) {
    if (document.readyState !== "loading") fn();
    else document.addEventListener("DOMContentLoaded", fn);
  }

  ready(function () {
    initTheme();
    initNav();
    initSearchAll();
    initSpy();
    initStudy();
    document.documentElement.classList.add("js");
  });
})();
