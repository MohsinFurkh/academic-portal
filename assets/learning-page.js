/* My learning uses real links so each unit, revision sheet and saved list can
   be opened in another tab or reached again via Back and Forward. */
(() => {
  "use strict";
  const S = window.portalStudy;
  const {courses, node, anchor, button, icon, destination, get, count, last, next, url} = S;
  const root = document.getElementById("learning");
  const sheets = JSON.parse(document.getElementById("unit-sheets").textContent);
  const query = new URLSearchParams(location.search);
  const course = courses.find(c => c.id === query.get("course")) || courses[0];
  const recentUnit = last(course)?.unit;
  const unit = course.units.find(u => String(u.number) === query.get("unit")) ||
    (recentUnit && count(recentUnit) < recentUnit.items.length ? recentUnit : next(course)?.unit) || course.units[0];
  const sheet = u => sheets[course.id][u.label];
  const tabs = {roadmap:"Roadmap",revision:"Revision",companion:"Companion",saved:"Saved"};
  const view = Object.hasOwn(tabs, query.get("view")) ? query.get("view") : "roadmap";
  const fields = ["bookmark","review","note"];
  const saved = i => fields.some(f => get(i, f));
  const total = c => c.items.filter(saved).length;
  const status = S.statusLine();
  const cls = "learn-";
  const text = (name, content) => node("p", cls + name, content);
  const meter = node("progress");
  meter.max = course.items.length;
  meter.setAttribute("aria-label", "Course completion");
  const progress = node("span");
  const percent = node("span");
  const badges = [];
  const rows = new Map();
  const select = node("select");
  const savedCount = node("span","learn-badge");
  const resume = node("div","learn-resume");
  const content = node("section","learn-content");
  const currentTitle = node("h2","",sheet(unit).title);
  const savedList = node("div");
  const filter = node("select");
  const across = node("input");
  const outline = node("nav","learn-outline");
  const unitSelect = node("select","learn-unit-picker");
  const unitLabel = u => u.label === "Python Programming Lab" ? "Lab" : u.label;
  const pct = n => Math.round(n / course.items.length * 100) + "%";
  function option(label, value, selected) {
    const o = node("option","",label);
    o.value = value;
    o.selected = selected;
    return o;
  }
  function head() {
    const top = node("div","learn-head");
    const left = node("div");
    const title = node("h1","learn-title");
    const name = node("span","",course.title);
    select.setAttribute("aria-label","Choose a course");
    for (const c of courses) select.append(option(c.title,c.id,c === course));
    select.addEventListener("change", () => {
      location.href = destination(courses.find(c => c.id === select.value), null, view);
    });
    const picker = node("div","learn-select");
    title.append(name);
    picker.append(title, select);
    left.append(text("eyebrow","My learning" + (course.code ? "   /   " + course.code : "")),picker);
    const right = node("div","learn-progress");
    const meta = node("div");
    meta.append(progress,percent);
    right.append(meta,meter);
    top.append(left,right);
    const nav = node("nav","learn-tabs");
    nav.setAttribute("aria-label","My learning");
    for (const [key,label] of Object.entries(tabs)) {
      const a = anchor(label,destination(course,unit,key),"");
      if (view === key) a.setAttribute("aria-current","page");
      if (key === "saved") a.append(savedCount);
      nav.append(a);
    }
    const guide = anchor("",url(course.guide),"learn-guide");
    guide.setAttribute("aria-label","Course guide");
    guide.append(node("span","","Course "), "Guide");
    guide.append(icon("arrow"));
    nav.append(guide);
    root.append(top,nav);
  }
  function units() {
    outline.setAttribute("aria-label","Course units");
    outline.append(text("eyebrow","Learning path"));
    unitSelect.setAttribute("aria-label","Choose a unit");
    for (const u of course.units) {
      const a = anchor("",destination(course,u,view),"learn-step");
      if (u === unit) a.setAttribute("aria-current","step");
      const badge = node("span","learn-step-mark");
      const info = node("span","learn-step-info");
      const caption = node("span","learn-caption");
      const value = node("span");
      caption.append(node("span","",unitLabel(u)),value);
      info.append(caption,node("span","",sheet(u).title));
      a.append(badge,info);
      outline.append(a);
      const opt = option("",a.href,u === unit);
      unitSelect.append(opt);
      badges.push({u, badge, value, opt, a});
    }
    unitSelect.addEventListener("change", () => {location.href = unitSelect.value;});
    const side = node("aside","learn-side");
    side.append(outline,unitSelect);
    return side;
  }
  function section(label) {
    const part = node("section","learn-part");
    part.append(node("h3","",label));
    content.append(part);
    return part;
  }
  function row(item, list, showNotes = false) {
    const li = node("li","learn-row");
    const info = node("div","learn-item");
    const tools = node("div","learn-item-tools");
    const completion = S.action(item,"done",status,true);
    const name = anchor(item.title,url(item.path),"learn-item-title");
    const meta = node("div","learn-item-meta");
    const kind = item.kind === "Page" ? "Guide" : item.kind;
    const detail = kind + (item.n ? " " + String(item.n).padStart(2,"0") : "");
    meta.append(node("span","",detail));
    if (showNotes) {
      meta.prepend(node("span","", (across.checked ? item.course.title + " · " : "") + unitLabel(item.unit)));
    }
    if (["math","dsa"].includes(item.course.id)) meta.append(anchor("Practice",url(item.path) + "#practice"));
    info.append(meta,name);
    for (const field of fields) tools.append(S.action(item,field,status,true));
    li.append(completion,info,tools);
    if (showNotes && get(item,"note")) li.append(text("personal",get(item,"note")));
    list.append(li);
    rows.set(item,li);
  }
  function unitHeader() {
    const strip = node("div","learn-strip");
    strip.append(text("eyebrow", unitLabel(unit) + "   /   " + tabs[view]));
    if (view === "revision") {
      strip.append(button("Print sheet", () => window.print(), "link learn-print"));
      content.append(text("print-course", course.title + " · " + unitLabel(unit)));
    }
    content.append(strip,currentTitle);
    content.append(text("outcome",sheet(unit).outcome));
  }
  function roadmap() {
    unitHeader();
    const prereq = node("div","learn-requires");
    prereq.append(node("strong","","Before you start"),node("span","",sheet(unit).prerequisite));
    for (const label of sheet(unit).review || []) {
      const prior = course.units.find(u => u.label === label);
      prereq.append(anchor("Review " + sheet(prior).title,destination(course,prior)));
    }
    content.append(prereq);
    const links = node("div","learn-links");
    links.append(anchor("Revise this unit",destination(course,unit,"revision"),"btn btn--primary"),
      anchor("Practice questions",destination(course,unit,"revision") + "#practice","btn"));
    content.append(links);
    if (unit.items.length) {
      const onlyLectures = unit.items.every(item => item.kind === "Lecture");
      const part = section(onlyLectures ? "Lectures" : "Learning materials");
      const list = node("ol","learn-items");
      for (const item of unit.items) row(item,list);
      part.append(list);
    } else {
      content.append(text("empty","The course guide lists the syllabus for this unit. Lecture files have yet to be published. You can use the revision sheet and practice questions now."));
    }
    footerNav();
  }
  function footerNav() {
    const bottom = node("nav","learn-pager");
    bottom.setAttribute("aria-label","Adjacent units");
    const prev = course.units[unit.number-2];
    const after = course.units[unit.number];
    if (prev) bottom.append(anchor("← " + unitLabel(prev),destination(course,prev,view)));
    if (after) bottom.append(anchor(unitLabel(after) + " →",destination(course,after,view)));
    content.append(bottom);
  }
  function exercise(pair, name) {
    const block = node("div","learn-exercise");
    const details = node("details");
    details.append(node("summary","","Show solution"),text("solution",pair[1]));
    block.append(text("eyebrow",name),text("question",pair[0]),details);
    return block;
  }
  function diagnostic(questions) {
    const part = section("Check your understanding");
    part.id = "diagnostic";
    part.append(text("subtle","Three questions for self-assessment. Your answers stay on this page and do not affect your grades."));
    const keyList = node("ol","learn-print-key");
    const form = node("form","learn-quiz");
    const results = node("div","learn-result");
    results.setAttribute("role","status");
    results.tabIndex = -1;
    const entries = questions.map(([prompt,options,key,why], i) => {
      const field = node("fieldset");
      field.append(node("legend","", (i+1) + ". " + prompt));
      const inputs = options.map((choice,j) => {
        const input = node("input");
        input.type = "radio";
        input.name = "q" + i;
        input.required = true;
        input.value = j;
        const label = node("label");
        label.append(input,node("span","",choice));
        field.append(label);
        return input;
      });
      const feedback = text("explanation");
      feedback.hidden = true;
      const keyText = options[key] + ". " + why;
      field.append(feedback);
      keyList.append(node("li","learn-print-answer","Answer — " + keyText));
      form.append(field);
      return {inputs,key,feedback,keyText};
    });
    const submit = node("button","btn btn--primary","Check answers");
    submit.type = "submit";
    const retry = button("Try again", () => {
      form.reset();
      for (const entry of entries) {
        entry.feedback.hidden = true;
        entry.inputs.forEach(input => {input.disabled = false;});
      }
      results.textContent = "";
      submit.hidden = false;
      retry.hidden = true;
      entries[0].inputs[0].focus();
    }, "btn");
    retry.hidden = true;
    form.addEventListener("submit", event => {
      event.preventDefault();
      let score = 0;
      for (const {inputs,key,feedback,keyText} of entries) {
        const right = inputs[key].checked;
        if (right) score++;
        inputs.forEach(input => {input.disabled = true;});
        feedback.textContent = (right ? "Correct. " : "Review this answer. ") + keyText;
        feedback.dataset.right = String(right);
        feedback.hidden = false;
      }
      results.textContent = score + " of 3 correct. " + (score === 3 ? "You answered all three correctly." : "Review the explanations and try again.");
      submit.hidden = true;
      retry.hidden = false;
      results.focus();
    });
    form.append(results,submit,retry);
    part.append(form,node("h3","learn-key-heading","Answer key"),keyList);
  }
  function revision() {
    unitHeader();
    const data = sheet(unit);
    const essentials = section("Key ideas");
    const list = node("ul","learn-essentials");
    data.essentials.forEach(idea => list.append(node("li","",idea)));
    essentials.append(list);
    const pitfall = node("div","learn-mistake");
    pitfall.append(node("strong","","Common mistake"),text("question",data.mistake));
    essentials.append(pitfall);
    section("Worked example").append(exercise(data.worked,"Exam-style question"));
    const practice = section("Practice questions");
    practice.id = "practice";
    data.practice.forEach((pair,i) => practice.append(exercise(pair,["Warm-up","Apply","Challenge"][i])));
    practice.append(anchor("Take the self-check","#diagnostic","link learn-quiz-link"));
    diagnostic(data.quiz);
    const resources = section("Study this unit");
    resources.classList.add("learn-revisit");
    resources.append(anchor("Open the roadmap",destination(course,unit)));
    if (["math","dsa"].includes(course.id)) for (const item of unit.items) {
      resources.append(anchor((item.n ? "Lecture " + item.n : item.title) + " practice",url(item.path) + "#practice"));
    }
    footerNav();
    let closed;
    window.addEventListener("beforeprint", () => {
      closed = [...content.querySelectorAll("details:not([open])")];
      closed.forEach(el => { el.open = true; });
    });
    window.addEventListener("afterprint", () => closed?.forEach(el => {el.open = false;}));
  }
  function savedView() {
    content.append(node("h2","","Saved lessons"));
    const controls = node("div","learn-filters");
    filter.setAttribute("aria-label","Show saved lessons");
    for (const [key,title] of [["any","All saved"],["bookmark","Bookmarks"],["review","For revision"],["note","With notes"]])
      filter.append(option(title,key,key === "any"));
    across.type = "checkbox";
    const label = node("label");
    label.append(across,node("span","","All courses"));
    controls.append(filter,label);
    content.append(controls,savedList);
    for (const control of [filter,across]) control.addEventListener("change",update);
  }
  function updateSaved() {
    const active = document.activeElement;
    const previous = [...rows].find(([,li]) => li.contains(active));
    rows.clear();
    const list = node("ul","learn-items");
    for (const c of across.checked ? courses : [course]) {
      for (const item of c.items) {
        if (filter.value === "any" ? saved(item) : get(item,filter.value)) row(item,list,true);
      }
    }
    savedList.replaceChildren(rows.size ? list : text("empty","No lessons in this list yet. Use the bookmark, flag or notes button on a lecture or roadmap to save a lesson here."));
    if (previous) {
      const match = rows.get(previous[0])?.querySelector('[data-field="' + active.dataset.field + '"]');
      (match || filter).focus({preventScroll:true});
    }
  }
  function update() {
    const n = count(course);
    meter.value = n;
    progress.textContent = n + " of " + course.items.length + " complete";
    percent.textContent = pct(n);
    savedCount.textContent = total(course) || "";
    [...select.options].forEach((opt,i) => {
      const c = courses[i];
      opt.textContent = c.title + " · " + count(c) + "/" + c.items.length;
      opt.selected = c === course;
    });
    for (const {u, badge, value, opt, a} of badges) {
      const n = count(u);
      const finished = n > 0 && n === u.items.length;
      a.dataset.complete = String(finished);
      badge.replaceChildren(finished ? icon("done") : String(u.number).padStart(2,"0"));
      value.textContent = u.items.length ? n + "/" + u.items.length : "Syllabus";
      opt.textContent = unitLabel(u) + " · " + sheet(u).title + " (" + value.textContent + ")";
      opt.selected = u === unit;
    }
    if (view === "roadmap") {
      const latest = last(course);
      const todo = next(course);
      resume.replaceChildren();
      if (latest) {
        const link = anchor("Resume · " + latest.title,url(latest.path),"learn-continue");
        link.append(icon("arrow"));
        const clear = button("Forget", () => {
          if (!S.write(S.lastKey(course),null)) status.textContent = S.failure;
          update();
        }, "link");
        resume.append(link,clear);
      } else if (todo) {
        const link = anchor((n ? "Continue · " : "Start · ") + todo.title,url(todo.path),"learn-continue");
        link.append(icon("arrow"));
        resume.append(link);
      } else resume.append(text("subtle","All published materials completed."));
    }
    // Keep the opener mounted until the dialog can restore keyboard focus.
    if (view === "saved" && !document.querySelector("portal-study")) updateSaved();
    for (const [item,li] of rows) {
      li.querySelectorAll("[data-field]").forEach(b => S.updateAction(b,item));
      li.dataset.complete = String(get(item,"done"));
    }
  }

  document.title = tabs[view] + " · " + (view === "saved" ? "" : sheet(unit).title + " · ") + course.title;
  head();
  if (view === "roadmap") root.append(resume);
  root.append(status);
  if (view === "saved") {
    content.classList.add("learn-saved");
    savedView();
    root.append(content);
  } else {
    const layout = node("div","learn-layout");
    layout.append(units(),content);
    root.append(layout);
    if (view === "revision") revision();
    else if (view === "companion") {
      unitHeader();
      const panel = node("div","coach");
      content.append(panel);
      const start = async () => {
        panel.textContent = "Checking study availability…";
        for (const file of ["assessment-lock","companion-core","companion"]) {
          await new Promise((resolve,reject) => {
            const script = node("script");
            script.src = url("assets/" + file + ".js");
            script.onload = resolve;
            script.onerror = reject;
            document.head.append(script);
          });
        }
        window.mountCompanion({S,course,unit,sheet,panel,lesson:query.get("lesson")});
      };
      start().catch(() => {panel.textContent = "Study companion unavailable. Reconnect and reload this page.";});
      footerNav();
    } else roadmap();
  }
  root.append(text("privacy","Progress, bookmarks and notes are local to this browser profile. Clearing site data removes them. On a shared device, use your own browser profile."));
  const offline = document.getElementById("offline");
  root.append(offline);
  S.selection = {course,unit,sheet,view};
  if (location.hash === "#offline") {
    offline.open = true;
    offline.scrollIntoView();
  }
  window.dispatchEvent(new Event("portallearning"));
  S.listeners.add(update);
  update();
  if (["#practice","#diagnostic"].includes(location.hash))
    document.getElementById(location.hash.slice(1))?.scrollIntoView();
})();
