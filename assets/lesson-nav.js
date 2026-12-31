/* Navigation for self-contained lectures. Keep portal controls isolated from
   the broad nav / button / keyboard selectors used by older presentations. */
(() => {
  "use strict";
  const script = document.currentScript;
  const {course, title, prev, next} = script.dataset;
  const home = new URL("../index.html", script.src).href;
  const html = document.documentElement;
  const bar = document.createElement("portal-lesson");
  const shadow = bar.attachShadow({ mode: "open" });
  shadow.innerHTML = `
    <style>
      :host{display:block; height:48px; flex:none; position:relative; z-index:1100;
        --paper:#faf8f5; --ink:#242019; --line:#ddd7ca; --accent:#91411c; --tint:#f3ece2;
        background:var(--paper); color:var(--ink); font:15px/1.3 system-ui,sans-serif;
        text-align:left; text-transform:none; letter-spacing:normal; box-sizing:border-box;
        border-bottom:1px solid var(--line); width:100%; max-width:100%}
      :host([dark]){--paper:#191815;--ink:#f3eee5;--line:#433e35;--accent:#e59b77;--tint:#352a23}
      *{box-sizing:border-box}
      nav{height:47px; display:flex; align-items:center; max-width:1200px; margin:0 auto; padding:0 14px}
      a,button{height:44px; min-width:44px; display:flex; align-items:center; justify-content:center; gap:7px;
        padding:0 12px; color:inherit; background:transparent; text-decoration:none; border:0; cursor:pointer;
        font:inherit; font-size:14px; border-radius:4px}
      a:focus-visible,button:focus-visible{outline:2px solid var(--accent);outline-offset:-2px}
      a:hover,button:hover,button[aria-expanded=true]{color:var(--accent);background:var(--tint)}
      svg{width:18px;height:18px;flex:none;stroke:currentColor;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round;fill:none}
      #course{display:block; flex:0 1 auto; min-width:0; line-height:44px; margin-right:auto;
        text-overflow:ellipsis; white-space:nowrap; overflow:hidden; font-size:15px; font-weight:500}
      #home{color:var(--accent)}
      #options{position:absolute;min-width:210px;top:46px;right:max(8px, (100% - 1172px)/2);
        max-height:calc(100dvh - 54px);overflow:auto;padding:5px;border:1px solid var(--line);
        border-radius:5px;background:var(--paper);box-shadow:0 6px 18px #0002}
      #options a,#options button{justify-content:flex-start;width:100%}
      @media(max-width:650px){nav{padding:0 3px}a,button{padding:0}#course{padding:0 6px;font-size:14px}
        nav span{display:none}#options a,#options button{padding:0 12px}}
      @media print{:host{display:none}}
    </style>
    <nav aria-label="Course navigation">
      <a id="home" aria-label="Portal home" title="Portal home"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m3 10 9-7 9 7v11h-6v-7H9v7H3Z"/></svg><span>Portal</span></a>
      <a id="course"></a>
      <a id="prev" aria-label="Previous lesson" title="Previous lesson"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12H4m7-7-7 7 7 7"/></svg><span>Previous</span></a>
      <a id="next" aria-label="Next lesson" title="Next lesson"><span>Next</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h16m-7-7 7 7-7 7"/></svg></a>
      <button type="button" aria-expanded="false" aria-controls="options" aria-label="Portal menu"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18M3 12h18M3 18h18"/></svg></button>
      <div id="options" hidden></div>
    </nav>`;
  const el = id => shadow.getElementById(id);
  el("home").href = home;
  el("course").href = course;
  el("course").textContent = title;
  el("course").title = title + " course guide";
  for (const [id, url] of [["prev",prev],["next",next]]) {
    if (url) el(id).href = url;
    else el(id).remove();
  }
  const button = shadow.querySelector("button");
  const menu = el("options");
  for (const [label, path] of [["Course library","index.html#courses"], ["Assessments","index.html#assessments"],
    ["Research","research.html"], ["Blog","blog/index.html"], ["About","about.html"]]) {
    const link = document.createElement("a");
    link.href = new URL(path, home).href;
    link.textContent = label;
    menu.append(link);
  }
  function toggle(open) {
    button.setAttribute("aria-expanded",String(open));
    menu.hidden = !open;
  }
  button.addEventListener("click", () => toggle(menu.hidden));
  shadow.addEventListener("click", e => e.stopPropagation());
  shadow.addEventListener("keydown", e => {
    e.stopPropagation();
    if (e.key === "Escape") { toggle(false); button.focus(); }
  });
  function dismiss(e) { if (!menu.hidden && !e.composedPath().includes(bar)) toggle(false); }
  document.addEventListener("click",dismiss);
  document.addEventListener("focusin",dismiss);
  const reader = html.dataset.reader;
  function saved(key) {
    try { return localStorage.getItem(key); } catch (_) { return null; }
  }
  function theme() {
    const mode = saved("portal-theme") || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
    // Respect a course-specific preference. Only opt in readers with their
    // own light/dark palettes, leaving fixed-colour diagrams intact.
    const key = reader === "ml" ? "mlc-theme" : reader === "notes" ?
      (course.includes("Modeling") || title.includes("Simulation") ? "ms-notes-theme" : "rm-notes-theme") : null;
    if (key) html.dataset.theme = saved(key) || mode;
    if (reader === "automation") html.dataset.theme = mode;
    bar.toggleAttribute("dark", (html.dataset.theme || mode) === "dark");
  }
  theme();
  window.addEventListener("storage", event => {
    if (!event.key || event.key.endsWith("-theme")) theme();
  });
  new MutationObserver(() => bar.toggleAttribute("dark", html.dataset.theme === "dark"))
    .observe(html, {attributes:true, attributeFilter:["data-theme"]});
  document.body.prepend(bar);

  if (reader === "research-deck" || reader === "automation") {
    // The deck engine calculated its initial fit before this bar was mounted.
    if (reader === "research-deck") {
      window.fitStage?.();
      const stage = document.getElementById("stage");
      const observer = new MutationObserver(() => stage.parentElement.scrollTo(0, 0));
      for (const slide of stage.querySelectorAll(".slide")) {
        observer.observe(slide, {attributes:true, attributeFilter:["class"]});
      }
    } else {
      // Some versions wait for DOMContentLoaded before selecting the first slide.
      const active = document.querySelector(".slide.active");
      if (active) window.fitSlide?.(active);
    }
  }
  if (reader === "overview" || reader === "oop" || reader === "devops") {
    // The slide controls can remain visible while the reader is far down a
    // long slide. Reset only on a slide transition, never on a quiz answer.
    const track = document.querySelector(".slides-track, #deck > .slides");
    const reset = new MutationObserver(() => {
      document.querySelector(".slide.active")?.scrollTo(0, 0);
      if (window.scrollY) window.scrollTo({top:0, behavior:"instant"});
    });
    if (track) reset.observe(track, {attributes:true, attributeFilter:["style"]});
    else for (const slide of document.querySelectorAll(".slide")) {
      reset.observe(slide, {attributes:true, attributeFilter:["class"]});
    }
  }
  if (["research-deck","automation","devops","overview","oop"].includes(reader)) {
    // A horizontal pan inside a wide example must not trigger a slide swipe.
    for (const example of document.querySelectorAll(".slide :is(table,pre,.codeline,.code-card,.table-wrap)")) {
      example.addEventListener("touchend", event => {
        if (example.scrollWidth > example.clientWidth) event.stopPropagation();
      }, {passive:true});
    }
  }
})();
