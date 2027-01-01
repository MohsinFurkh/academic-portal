/* Personal study tools. The published catalogue is the only source of links.
   Keep notes and flags separate so an edit cannot overwrite another field. */
(() => {
  "use strict";
  const courses = window.portalCourses;
  if (!courses?.length) return;
  const root = new URL("../", document.currentScript.src);
  const url = path => new URL(path, root).href;
  const locationPath = decodeURIComponent(location.pathname.slice(root.pathname.length));
  // The Pages project root and the installed app's ./ launch URL both
  // resolve to an empty relative path on the first visit.
  const path = !locationPath || locationPath.endsWith("/") ? locationPath + "index.html" : locationPath;
  const byPath = new Map();
  for (const course of courses) {
    course.items = [];
    course.units.forEach((unit, index) => {
      unit.number = index + 1;
      for (const item of unit.items) {
        item.course = course;
        item.unit = unit;
        course.items.push(item);
        byPath.set(item.path, item);
      }
    });
  }
  const current = byPath.get(path);
  const eligible = item => !item.assessment;
  function companionLink(item) {
    return destination(item.course, item.unit, "companion") + "&lesson=" + (item.unit.items.indexOf(item) + 1);
  }
  const guide = courses.find(c => path === c.guide);
  const lastKey = c => "portal-last-" + (c.code || c.id);
  const fieldKey = (item, field) => "portal-study:v1:" + field + ":" + item.path;
  const mlKey = item => item.unit.label.startsWith("Phase A") ? "mlc-done" : "mlcB-done";
  const slug = item => item.path.split("/").pop().replace(/\.html$/, "");
  const read = key => { try { return localStorage.getItem(key); } catch (_) { return null; } };
  const write = (key, value) => {
    try {
      if (value === null) localStorage.removeItem(key);
      else localStorage.setItem(key, value);
      return true;
    } catch (_) { return false; }
  };
  function mlRecords(item) {
    try {
      const value = JSON.parse(read(mlKey(item)) ?? "{}");
      return value && typeof value === "object" && !Array.isArray(value) ? value : null;
    } catch (_) { return null; }
  }
  function get(item, field) {
    if (field === "done" && item.course.id === "ml") return !!mlRecords(item)?.[slug(item)];
    const value = read(fieldKey(item, field));
    return field === "note" ? value || "" : value === "1";
  }
  const failure = "Could not save on this browser. Check available storage and site permissions.";
  const listeners = new Set();
  const refresh = () => listeners.forEach(fn => fn());
  function set(item, field, value) {
    let ok;
    if (field === "done" && item.course.id === "ml") {
      const data = mlRecords(item);
      if (!data) return false; // Do not replace a damaged pre-existing progress map.
      if (value) data[slug(item)] = 1;
      else delete data[slug(item)];
      ok = write(mlKey(item), JSON.stringify(data));
    } else {
      ok = write(fieldKey(item, field), field === "note" ? value || null : value ? "1" : null);
    }
    if (ok) refresh();
    return ok;
  }
  const count = group => group.items.filter(i => get(i, "done")).length;
  function last(course) {
    const item = byPath.get(read(lastKey(course)));
    return item?.course === course ? item : null;
  }
  function next(course) { return course.items.find(item => !get(item, "done")); }
  function destination(course, unit, view = "roadmap") {
    const link = new URL("learning.html", root);
    link.searchParams.set("course", course.id);
    if (unit) link.searchParams.set("unit", unit.number);
    if (view !== "roadmap") link.searchParams.set("view", view);
    return link.href;
  }
  function node(tag, cls, text) {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text != null) el.textContent = text;
    return el;
  }
  function anchor(label, href, cls = "link") {
    const a = node("a", cls, label);
    a.href = href;
    return a;
  }
  function button(label, fn, cls) {
    const b = node("button", cls, label);
    b.type = "button";
    b.addEventListener("click", fn);
    return b;
  }
  const paths = {
    done: "M4 12l5 5L20 6",
    bookmark: "M6 3h12v18l-6-4-6 4z",
    review: "M5 21V4c5-4 9 4 15 0v10c-6 4-10-4-15 0",
    note: "M13 4H4v16h16v-9M17 3l4 4-10 10H7v-4z",
    study: "M3 4q5-1 9 2 4-3 9-2v15q-5-1-9 2-4-3-9-2zM12 6v15",
    close: "M6 6l12 12M18 6L6 18",
    arrow: "M4 12h16m-7-7 7 7-7 7",
  };
  function icon(name) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    svg.innerHTML = '<path d="' + paths[name] + '"/>';
    return svg;
  }
  const labels = {done:["Mark complete","Completed"], bookmark:["Bookmark","Bookmarked"],
                  review:["Revise later","For revision"], note:["Notes","Edit note"]};
  function updateAction(b, item) {
    const field = b.dataset.field;
    const active = !!get(item, field);
    const label = labels[field][Number(active)];
    b.title = field === "done" && active ? "Mark incomplete" : label;
    if (field !== "note") b.setAttribute("aria-pressed", String(active));
    else b.dataset.saved = String(active);
    b.setAttribute("aria-label", label + " · " + item.title);
    if (b.lastElementChild.localName === "span") b.lastElementChild.textContent = label;
  }
  function action(item, field, status, compact = false) {
    const b = button("", () => {
      if (field === "note") { openTools(item, true); return; }
      status.textContent = "";
      if (!set(item, field, !get(item, field))) status.textContent = failure;
    }, "learn-action");
    b.dataset.field = field;
    b.append(icon(field));
    if (!compact) b.append(node("span"));
    updateAction(b, item);
    return b;
  }
  function statusLine() {
    const status = node("p", "learn-status");
    status.setAttribute("role", "status");
    return status;
  }
  // Use a modal in its own shadow tree so slide-key handlers and broad
  // lesson CSS cannot capture input or style the controls.
  function openTools(item, focusNote = false) {
    const host = node("portal-study");
    host.style.display = "contents";
    const shadow = host.attachShadow({mode:"open"});
    const style = node("style");
    style.textContent = `
      dialog{--paper:#faf8f5;--ink:#191713;--muted:#645e56;--rule:#d7cfc4;--rust:#91411c;--tint:#f6ece5;
        color:var(--ink);background:var(--paper);border:1px solid var(--rule);border-radius:8px;
        width:min(450px,calc(100vw - 24px));max-height:calc(100dvh - 32px);overflow:auto;
        padding:clamp(16px,4vw,28px);font:15px/1.45 system-ui,sans-serif;text-align:left;letter-spacing:normal;
        text-transform:none;box-shadow:0 18px 60px #0003;overscroll-behavior:contain;overflow-wrap:anywhere}
      dialog[dark]{--paper:#1b1917;--ink:#f3eee6;--muted:#c8c0b6;--rule:#4f4944;--rust:#e39b75;--tint:#38291f}
      dialog::backdrop{background:#17130e84}*{box-sizing:border-box}
      h2{font:normal 25px/1.15 Georgia,serif;margin:6px 26px 16px 0}
      p{margin:6px 0 14px;color:var(--muted);font-size:13px}
      .context{color:var(--rust);font:12px/1.4 monospace;margin:0 34px 0 0}
      .actions,footer,nav{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
      button,a{font:inherit;font-size:14px;display:inline-flex;min-height:44px;padding:7px 10px;cursor:pointer;
        align-items:center;justify-content:center;color:inherit;background:none;border:1px solid var(--rule);
        border-radius:4px;gap:6px}
      [aria-pressed=true],button:hover{background:var(--tint);color:var(--rust);border-color:var(--rust)}
      .actions button{flex:1 1 auto;font-size:13px;padding:6px 8px}
      svg{width:17px;height:17px;fill:none;stroke:currentColor;stroke-width:1.65;stroke-linecap:round;stroke-linejoin:round}
      #close{position:absolute;right:8px;top:8px;border:none;width:44px}
      label{display:block;font-weight:600;margin:18px 0 7px}
      textarea{font:16px/1.5 system-ui,sans-serif;display:block;width:100%;min-height:120px;padding:10px 12px;
        border:1px solid var(--rule);border-radius:4px;background:transparent;color:inherit;resize:vertical}
      footer{justify-content:space-between}#save{background:var(--ink);color:var(--paper);padding-inline:16px}
      .learn-status:not(:empty){color:var(--rust);font-weight:500;margin:10px 0}
      .learn-status:empty,[hidden]{display:none}
      nav{margin-top:16px;border-top:1px solid var(--rule);justify-content:space-between}
      a{padding:4px 0 0;border:none;text-underline-offset:4px;color:var(--rust)}
      :focus-visible{outline:2px solid var(--rust);outline-offset:2px}
      @media print{dialog,dialog::backdrop{display:none!important}}
    `;
    const dialog = node("dialog");
    dialog.setAttribute("aria-labelledby", "lesson-title");
    if (document.documentElement.dataset.theme === "dark" ||
        document.querySelector("portal-lesson[dark]")) dialog.setAttribute("dark", "");
    const title = node("h2", "", item.title);
    title.id = "lesson-title";
    const status = statusLine();
    const note = node("textarea");
    note.id = "personal-note";
    note.placeholder = "What would you like to remember?";
    const label = node("label", "", "Personal note");
    label.htmlFor = note.id;
    let original = note.value = get(item, "note");
    const close = () => {
      if (note.value === original || confirm("Discard the changes to your note?")) dialog.close();
    };
    const x = button("", close);
    x.id = "close";
    x.setAttribute("aria-label", "Close study tools");
    x.append(icon("close"));
    const actions = node("div","actions");
    for (const field of ["done","bookmark","review"]) actions.append(action(item, field, status));
    const footer = node("footer");
    const saveNote = value => {
      if (get(item, "note") !== original && !confirm("This note changed in another tab. Replace the newer note?")) return;
      if (!set(item, "note", value)) { status.textContent = failure; return; }
      original = note.value = value;
      remove.hidden = !value;
      status.textContent = value ? "Note saved on this browser." : "Note removed.";
    };
    const save = button("Save note", () => saveNote(note.value.trim()));
    save.id = "save";
    const remove = button("Delete note", () => {
      if (confirm("Delete the saved note for this lesson?")) saveNote("");
    });
    remove.hidden = !original;
    note.addEventListener("input", () => { status.textContent = ""; });
    footer.append(save, remove);
    const nav = node("nav");
    const guardNote = e => {
      if (note.value !== original && !confirm("Leave without saving the changes to your note?")) e.preventDefault();
    };
    for (const [name, view] of [["Roadmap","roadmap"],["Revision","revision"],["Saved","saved"]]) {
      const a = anchor(name, destination(item.course, item.unit, view));
      a.addEventListener("click",guardNote);
      nav.append(a);
    }
    dialog.append(x, node("p","context",item.course.title + " · " + item.unit.label), title, actions, label,
      note, node("p","","Saved only in this browser profile. Anyone using this profile can read your notes."),
      footer, status, nav);
    if (eligible(item)) {
      const ask = anchor("Ask this lecture", companionLink(item));
      ask.addEventListener("click",guardNote);
      dialog.append(ask);
    }
    for (const event of ["keydown","keyup","keypress","click","touchstart","touchend"]) {
      shadow.addEventListener(event, e => e.stopPropagation());
    }
    dialog.addEventListener("cancel", e => { e.preventDefault(); close(); });
    const update = () => { for (const b of actions.children) updateAction(b, item); };
    listeners.add(update);
    dialog.addEventListener("close", () => {
      listeners.delete(update);
      host.remove();
      refresh();
    });
    shadow.append(style, dialog);
    document.body.append(host);
    dialog.showModal();
    if (focusNote) note.focus();
  }
  function mountBar(bar) {
    const shadow = bar.shadowRoot;
    const menu = shadow.querySelector("button");
    const tools = button("", () => {
      if (menu.getAttribute("aria-expanded") === "true") menu.click();
      openTools(current);
    });
    tools.id = "study-tools";
    tools.title = "Study tools";
    tools.setAttribute("aria-label", "Study tools and notes");
    tools.setAttribute("aria-haspopup","dialog");
    tools.append(icon("study"), node("span","","Study"));
    // Keep the original menu first in keyboard and DOM order.
    shadow.querySelector("nav").append(tools);
    const update = () => {
      const saved = get(current,"bookmark") || get(current,"review") || get(current,"note");
      tools.firstElementChild.replaceWith(icon(get(current,"done") ? "done" : saved ? "bookmark" : "study"));
      tools.style.color = saved || get(current,"done") ? "var(--accent)" : "";
      const mlButton = current.course.id === "ml" && document.getElementById("donebtn");
      if (mlButton) {
        mlButton.disabled = get(current,"done");
        mlButton.textContent = mlButton.disabled ? "✓ Completed" : "Mark complete";
      }
    };
    document.getElementById("donebtn")?.addEventListener("click", () => {
      if (current.course.id === "ml" && !get(current, "done")) alert(failure);
      update();
    });
    listeners.add(update);
  }
  function mountLecture() {
    const row = node("div","learn-tools");
    const status = statusLine();
    for (const field of Object.keys(labels)) row.append(action(current, field, status));
    row.append(anchor("Unit revision", destination(current.course, current.unit, "revision")),
      anchor("Ask this lecture", companionLink(current)), status);
    document.querySelector(".dm .page-head").append(row);
    const end = button("Study tools and notes", () => openTools(current), "link learn-end");
    document.querySelector(".dm .pager")?.before(end);
    listeners.add(() => row.querySelectorAll("[data-field]").forEach(b => updateAction(b, current)));
  }
  function mountGuide(course) {
    const header = document.querySelector("main .page-head, main .hero .section-header, main .ms-hero .container");
    if (!header) return;
    const row = node("div","learn-summary");
    const meter = node("progress");
    meter.max = course.items.length;
    meter.setAttribute("aria-label", "Course completion");
    const label = node("span");
    const resume = anchor("Resume", "#");
    const roadmap = anchor("Roadmap", destination(course));
    const revision = anchor("Revision", destination(course, null, "revision"));
    const saved = anchor("Saved", destination(course, null, "saved"));
    const panel = node("div","learn-notice");
    panel.id = "course-announcement";
    panel.setAttribute("role","status");
    panel.hidden = true;
    // Only fetch the public notice when requested. Reading course material
    // continues to work without Firebase or a network connection.
    const notices = button("Announcements", async () => {
      panel.hidden = !panel.hidden;
      notices.setAttribute("aria-expanded", String(!panel.hidden));
      if (panel.hidden) return;
      panel.textContent = "Checking for announcements…";
      try {
        const [{db}, {doc, getDocFromServer}] = await Promise.all([
          import(url("assets/firebase-config.js")),
          import("https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js")
        ]);
        const snap = await getDocFromServer(doc(db, "courseNotices", course.id));
        if (!snap.exists()) panel.textContent = "No announcement for this course.";
        else {
          const data = snap.data();
          const when = data.postedAt.toDate().toLocaleDateString("en-IN", {dateStyle:"medium"});
          panel.replaceChildren(node("strong","",data.term + " · " + when), node("p","",data.message));
        }
      } catch {
        panel.textContent = "Could not load announcements. Check your connection and try again.";
      }
    }, "link");
    notices.setAttribute("aria-controls", panel.id);
    notices.setAttribute("aria-expanded","false");
    row.append(meter,label,resume,roadmap,revision,saved,notices,panel);
    header.append(row);
    listeners.add(() => {
      meter.value = count(course);
      label.textContent = meter.value + " of " + meter.max + " complete";
      const item = last(course);
      resume.hidden = !item;
      if (item) { resume.href = url(item.path); resume.title = item.title; }
      revision.href = destination(course, (item || next(course))?.unit, "revision");
    });
  }
  function mountHome(panel) {
    const course = courses.find(c => c.id === panel.dataset.course);
    const picker = panel.querySelector("select");
    if (!course || !picker?.options.length) return;
    const control = name => document.getElementById(picker.id.replace("lecture-picker", name));
    const open = control("study-open");
    const progress = node("span", "learn-home-count");
    control("my-learning").append(progress);
    // Resolve only published paths from this guide. Stored paths never become links.
    const items = Array.from(picker.options, option => byPath.get(decodeURIComponent(option.value)));
    let previous;
    function display() {
      const option = picker.selectedOptions[0];
      const item = items[picker.selectedIndex];
      const resume = !!previous && previous === item;
      control("lecture-label").textContent = option.dataset.label;
      control("lecture-title").textContent = option.textContent.split(" · ").slice(1).join(" · ");
      open.href = option.value;
      open.firstElementChild.textContent = (resume ? "Resume " : previous ? "Open " : "Start ") + (item?.kind === "Lab" ? "lab" : panel.dataset.noun);
      control("study-practice").href = option.dataset.practice;
      control("study-recent").hidden = !resume;
      control("home-revision").href = destination(course, item?.unit, "revision");
      if (item) control("home-companion").href = companionLink(item);
    }
    function update() {
      const stored = last(course);
      // A change in another course must not disturb a selection in this one.
      if (previous !== stored) {
        previous = stored;
        picker.selectedIndex = Math.max(0, items.indexOf(stored));
        display();
      }
      const n = count(course);
      progress.textContent = n ? n + "/" + course.items.length : "";
    }
    control("forget-lecture").addEventListener("click", () => {
      write(lastKey(course), null);
      update();
      picker.focus();
    });
    picker.hidden = false;
    picker.addEventListener("change", display);
    listeners.add(update);
  }

  window.portalStudy = {courses, eligible, companionLink, current, url, get, set, count, last, next, lastKey, write, destination,
    node, button, icon, anchor, action, updateAction, statusLine, openTools, listeners, refresh, failure};
  if (current) {
    const bar = document.querySelector("portal-lesson");
    if (bar) mountBar(bar);
    else if (document.querySelector(".dm .page-head")) mountLecture();
    // Discrete Mathematics retains the Phase 2 writer and Forget control.
    if (current.course.id !== "math") window.addEventListener("pageshow", () =>
      write(lastKey(current.course), current.path));
  } else if (guide) mountGuide(guide);
  else if (document.getElementById("my-learning")) document.querySelectorAll(".study__course").forEach(mountHome);
  else if (document.documentElement.dataset.reader === "ml" && typeof window.refresh === "function") {
    listeners.add(window.refresh);
  }
  window.addEventListener("storage", e => {
    if (!e.key || /^(portal-study:|portal-last-|mlcB?-done$)/.test(e.key)) refresh();
  });
  if (current && !eligible(current)) {
    const guard = node("script");
    guard.src = url("assets/assessment-lock.js");
    guard.dataset.assessment = "viva";
    document.head.append(guard);
  } else if (current || guide || ["index.html","learning.html"].includes(path)) {
    window.addEventListener("beforeinstallprompt", e => {
      // Only replace the native prompt where an install button is present.
      if (document.getElementById("offline")) {
        e.preventDefault();
        window.portalStudy.installPrompt = e;
        window.dispatchEvent(new Event("portalinstall"));
      }
    });
    const offline = node("script");
    offline.src = url("assets/offline.js");
    document.head.append(offline);
  }
  window.addEventListener("pageshow", refresh);
  refresh();
})();
