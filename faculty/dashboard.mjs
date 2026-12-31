import {login, logout, isAdminUser, onUser, listAssessments, loadAssessment} from "./sources.mjs";
import {listTerms, saveTerm, readNotice, publish} from "./store.mjs";
import {emptyTerm, termId, rosterFrom, policyFrom, csv} from "./data.mjs";
import {parseQuiz, MAX_QUIZ_BYTES} from "./quiz-import.mjs";
import {analyze} from "./reports.mjs";
import {el, hint, bar, block, callout, button, link, label, fill, select, pct, metrics,
  bars, reports, rowsFor, table, download} from "./tables.mjs";

const $ = id => document.getElementById(id);
const courses = window.portalCourses;
const sections = {
  overview:"Overview", teaching:"Teaching plan", roster:"Student roster", notices:"Announcements",
  assessments:"Assessment centre", evaluation:"Evaluation", attendance:"Attendance",
  mapping:"Outcome mapping", analytics:"Analytics", reports:"Reports"
};
const pane = $("pane");
const quizURL = "http://127.0.0.1:8765/admin.html";
const kinds = {exam:"Class test",assignment:"Assignment",quiz:"Quiz"};
const primary = "btn btn--primary";
const h3 = text => el("h3","",text);
const code = w => termId(w.course,w.term);
const bags = new Map(); // Local quiz results never enter a Firestore document.
let session = 0, user, terms, term, course, available, assessments, missing, stamp;
let section = "overview", report = "students", batch = "", source = "", mapping = "";
let dirty = false, busy = false;
const snapshots = () => bags.get(code(term)) || new Map();
const admin = a => a.kind === "quiz" ? quizURL : "../"+a.kind+"/admin.html?assessment="+encodeURIComponent(a.id);
function assessmentTitle(a) {
  const same = assessments.filter(item=>item.title===a.title);
  if (same.length<2) return a.title;
  const suffix=a.id.slice(-8);
  const unique=same.filter(item=>item.kind===a.kind && item.id.endsWith(suffix)).length===1;
  return a.title+" · "+(unique?a.kind+" "+suffix:a.key);
}
const describe = a => kinds[a.kind] + " · " + assessmentTitle(a);
const showTime = ms => new Date(ms).toLocaleString("en-IN",{dateStyle:"medium",timeStyle:"short"});
const confirmLeave = () => !dirty || confirm("Discard unsaved changes?");
const idFor = key => key.slice(key.indexOf(":")+1);
const keyLabel = key => available.find(a=>a.key===key)?.title || (key.startsWith("quiz:")?"Quiz ":"Assessment ") + idFor(key).slice(-8);
function status(message) { $("status").textContent = message; }
function errorMessage(e) {
  if (e.code === "permission-denied") return "Access denied. Check the faculty account and the published Firestore rules.";
  if (e.code === "unavailable") return "The server is unavailable. Check your connection and try again.";
  return e.message || "This action could not be completed. Try again.";
}
function lock(value) {
  busy = value;
  $("work").inert = value;
  $("work").setAttribute("aria-busy",String(value));
  // A failed initial read must never expose controls for an empty replacement.
  for (const panel of document.querySelectorAll(".context,aside")) panel.hidden=!term;
}
async function run(fn, message = "Loading…") {
  if (busy || !user) return;
  const active = session;
  lock(true);
  status(message);
  try {
    const result = await fn(() => active===session);
    if (session===active) status(result || "");
  } catch (e) {
    if (active===session) {
      status(errorMessage(e));
      $("status").scrollIntoView({block:"nearest"});
    }
  } finally { if (active===session) lock(false); }
}
function resetFilters() { batch = source = mapping = ""; }
function choose(next) {
  if (!term || code(next)!==code(term)) resetFilters();
  term = next;
  course = courses.find(c=>c.id===term.course);
  $("course").value = course.id;
  $("courseName").textContent = course.title;
  fill($("term"),terms.filter(w=>w.course===course.id).map(w=>[code(w),w.term]),code(term));
  // Return from the linked editors to the same semester in this tab. Never
  // put a roster, grade, question or student identifier into browser storage.
  try { sessionStorage.setItem("portal-faculty-term",code(term)); } catch {}
}
function remember(w) {
  const pos = terms.findIndex(t=>code(t)===code(w));
  if (pos<0) terms.push(w);
  else terms[pos] = w;
}
async function load(active) {
  const online = term.links.filter(k=>!k.startsWith("quiz:"));
  const result = await Promise.allSettled(online.map(loadAssessment));
  if (!active()) return;
  const local = snapshots();
  for (const key of local.keys()) if (!term.links.includes(key)) local.delete(key);
  assessments = result.filter(r=>r.status==="fulfilled").map(r=>r.value).concat([...local.values()]);
  missing = term.links.filter(k=>!assessments.some(a=>a.key===k));
  stamp = Date.now();
  if (!assessments.some(a=>a.key===source)) source = "";
  draw();
}
async function bootstrap(active) {
  const [saved, items] = await Promise.all([listTerms(user.uid),listAssessments()]);
  if (!active()) return;
  terms = courses.map(c=>emptyTerm(c));
  for (const w of saved) if (courses.some(c=>c.id===w.course)) remember(w);
  available = items;
  let preferred;
  try { preferred=sessionStorage.getItem("portal-faculty-term"); } catch {}
  const previous = terms.find(w=>code(w)===(term?code(term):preferred));
  choose(previous || terms[0]);
  await load(active);
}
function commit(changes, message) {
  run(async active=>{
    const saved = await saveTerm(user.uid,term,changes);
    if (!active()) return;
    remember(saved);
    term = saved;
    draw();
    return message;
  },"Saving…");
}
function changeTerm(next) {
  if (!confirmLeave()) {
    $("course").value=course.id;
    $("term").value=code(term);
    return;
  }
  run(async active=>{ choose(next); await load(active); });
}
function addTerm() {
  if (!confirmLeave()) return;
  const name = prompt("Semester name for " + course.title);
  if (name==null) return;
  run(async active=>{
    const next = emptyTerm(course,name);
    const id = code(next);
    if (terms.some(w=>code(w)===id)) throw Error("This semester already exists. Select it from the semester list.");
    const saved = await saveTerm(user.uid,next,{});
    if (!active()) return;
    remember(saved);
    choose(saved);
    await load(active);
    return "Semester added. Its roster and teaching plan are separate.";
  });
}

function visit(name) {
  if (!confirmLeave()) { $("section").value = section; return; }
  section = name;
  status("");
  draw();
  $("title").focus({preventScroll:true});
  if ($("title").getBoundingClientRect().top<0) $("title").scrollIntoView();
}
function draw() {
  dirty = false;
  pane.replaceChildren();
  $("title").textContent = sections[section];
  $("section").value = section;
  $("stamp").textContent = stamp ? "As of " + showTime(stamp) : "";
  $("nav").querySelectorAll("button").forEach(b=>{
    if (b.dataset.section===section) b.setAttribute("aria-current","page");
    else b.removeAttribute("aria-current");
  });
  if (missing.length) pane.append(callout("Incomplete data. Reconnect or remove unavailable assessments, or reimport the quiz file in Assessment centre. Missing entries — " + missing.map(keyLabel).join(", ")));
  ({overview, teaching, roster, notices, assessments:centre, evaluation, attendance,
    mapping:mapOutcomes, analytics, reports:reportView})[section]();
}
function calculate(filtered = true) {
  const selected=filtered && source ? assessments.filter(a=>a.key===source) : assessments;
  return analyze({...term,assessments:selected.map(a=>({...a,title:assessmentTitle(a)})),batch:filtered ? batch : ""});
}
function filters() {
  const names = [...new Set(term.roster.map(r=>r.batch).filter(Boolean))].sort();
  if (!names.includes(batch)) batch = "";
  const which = select("source",[["","All assessments"],...assessments.map(a=>[a.key,describe(a)])],
    source,v=>{source=v;draw();});
  const group = select("batch",[["","All batches"],...names.map(v=>[v,v])],batch,v=>{batch=v;draw();});
  pane.append(el("div","tools controls",label("Assessment",which),label("Batch",group)));
}
function ready() {
  if (!assessments.length) {
    pane.append(callout("Link a class test or assignment, or import a classroom quiz to see results here."),
      bar(button("Open assessment centre",()=>visit("assessments"),primary)));
    return false;
  }
  filters();
  if (missing.length && !source) {
    pane.append(hint("Combined results are paused until every linked assessment is available. You can still select a single assessment above."));
    return false;
  }
  return true;
}
function warning(r) {
  if (r.warnings.length) pane.append(callout(r.warnings.join("\n")));
}
function line(title, detail, ...actions) {
  return el("div","line",el("div","",el("b","",title),hint(detail)),bar(...actions));
}
function overview() {
  const r = calculate(false);
  const pending = r.records.filter(v=>v.status==="submitted");
  const graded = r.records.filter(v=>v.graded);
  pane.append(metrics([["Enrolled",term.roster.length],["Assessments",assessments.length],
    ["Pending review",pending.length],["Graded",graded.length]]));
  const items = block(h3("Teaching progress"));
  const byUnit = course.units.map(u=>({label:u.label,total:u.items.length,
    done:u.items.filter(i=>term.covered.includes(i.path)).length})).filter(u=>u.total);
  const next = byUnit.find(u=>u.done<u.total);
  const total = byUnit.reduce((n,u)=>n+u.total,0), done=byUnit.reduce((n,u)=>n+u.done,0);
  items.append(bars([{label:done+" of "+total+" resources covered",percent:done/total*100}],"label"),
    bar(button(next ? "Plan " + next.label : "Review teaching plan",()=>visit("teaching"),"link"),
      link("Course guide ↗","../"+course.guide),link("Roadmap ↗","../learning.html?course="+course.id)));
  const actions = el("div");
  if (!term.roster.length) actions.append(line("Set up the student roster","Use SAP IDs to match enrolments and compare batches.",button("Add roster",()=>visit("roster"))));
  if (!assessments.length) actions.append(line("Connect assessment results","Choose the tests, assignments and local quizzes for this semester.",button("Add assessment",()=>visit("assessments"))));
  for (const a of assessments) {
    const records = r.records.filter(v=>v.key===a.key);
    const n = records.filter(v=>v.status==="submitted").length;
    actions.append(line(assessmentTitle(a),kinds[a.kind]+" · "+records.filter(v=>v.graded).length+" graded · "+n+" pending",
      link(n?"Review work →":"Open monitor →",admin(a))));
  }
  pane.append(items,block(h3("Assessment activity"),actions));
  if (assessments.length) pane.append(hint("Counts are per student and assessment. Shared submissions can cover several students."),bar(button("View analytics",()=>visit("analytics")),button("Prepare report",()=>visit("reports"))));
}
function teaching() {
  const units = el("div");
  const covered = new Set(term.covered);
  const next = course.units.find(u=>u.items.some(i=>!covered.has(i.path)));
  pane.append(hint("Record what you taught this semester. These checks are private and independent of student progress."));
  for (const u of course.units) {
    const summary = el("summary");
    const d = el("details","",summary);
    d.open = u===next;
    const refresh = () => {
      const n = u.items.filter(i=>covered.has(i.path)).length;
      summary.textContent = u.label+" · "+(u.items.length ? n+" of "+u.items.length+" covered" : "Syllabus only");
    };
    refresh();
    const path = "../learning.html?course="+course.id+"&unit="+(course.units.indexOf(u)+1);
    d.append(bar(link("Roadmap",path),link("Revision sheet",path+"&view=revision")));
    for (const item of u.items) {
      const check = el("input");
      check.type="checkbox";
      check.checked=covered.has(item.path);
      check.onchange = ()=>{ if (check.checked) covered.add(item.path); else covered.delete(item.path); refresh(); };
      d.append(el("div","check",el("label","check",check,el("span","",item.title)),link("Open ↗","../"+item.path)));
    }
    units.append(d);
  }
  pane.append(units,bar(button("Save coverage",()=>commit({covered:[...covered]},"Teaching plan saved."),primary)));
}
function draft(id, value, rows=6) {
  const area = el("textarea");
  area.id=id;
  area.value=value;
  area.rows=rows;
  area.spellcheck=false;
  return area;
}
function roster() {
  const fields = {sap:"SAP ID",name:"Name",batch:"Batch"};
  const edit = draft("rosterText",csv(term.roster.map(r=>[r.sap,r.name,r.batch]),false),8);
  const file = el("input");
  file.type="file";
  file.accept=".csv,.tsv,.txt";
  file.id="rosterFile";
  file.onchange=()=>run(async active=>{
    const f = file.files[0];
    if (!f) return;
    if (f.size>1024*1024) throw Error("Choose a roster up to 1 MiB.");
    const content = await f.text();
    const parsed = rosterFrom(content);
    if (!parsed.length) throw Error("No enrolments found.");
    if (!active()) return;
    edit.value=content;
    dirty=true;
    return parsed.length+" valid rows. Review the list and save to replace this semester’s roster.";
  });
  const save = button("Save roster",()=>{
    let rows;
    try { rows=rosterFrom(edit.value); } catch (e) {status(e.message);return;}
    const ids=new Set(rows.map(r=>r.sap));
    const dropped=term.roster.filter(r=>!ids.has(r.sap));
    if (dropped.length && !confirm("Remove "+dropped.length+" enrolment(s) from this semester’s reporting roster?")) return;
    batch="";
    commit({roster:rows},rows.length+" enrolments saved.");
  },primary);
  pane.append(hint("This private roster matches students across assessments. Entry permissions remain in each assessment’s monitor."),
    label("Import a CSV or tab-separated file",file),
    label("One student per line, in the order SAP ID, Name, Batch",edit),
    hint('Include all three columns. For example, 001,"Singh, Asha",B1. To change a batch or remove an enrolment, edit the list and save.'),
    bar(save,term.roster.length?button("Download roster",()=>download(course.id+"-roster",fields,term.roster)):null));
  if (term.roster.length) pane.append(block(h3("Saved enrolments · "+term.roster.length),table(fields,term.roster)));
}

function centre() {
  pane.append(bar(link("Create class test","../exam/admin.html?create=1","btn"),link("Create assignment","../assignment/admin.html?create=1","btn"),link("Local quiz monitor ↗",quizURL,"btn")));
  const items = el("div");
  for (const a of assessments) {
    const map = button("Map outcomes",()=>{mapping=a.key;visit("mapping");},"link");
    const date = a.exportedAt ? " · Exported "+showTime(a.exportedAt) : "";
    items.append(line(assessmentTitle(a),kinds[a.kind]+" · "+a.state+date+" · "+a.questions.length+" items",
      link("Monitor ↗",admin(a)),map,button("Unlink",()=>unlink(a.key),"link")));
  }
  for (const k of missing) items.append(line(keyLabel(k),k.startsWith("quiz:")?"Reimport the local snapshot to include this quiz.":"Could not verify this assessment. Check the source and refresh.",
    button("Unlink",()=>unlink(k),"link")));
  const options = available.filter(a=>!term.links.includes(a.key)).map(a=>[a.key,kinds[a.kind]+" · "+a.title+" · "+a.state+" · "+a.id.slice(-8)]);
  const picker = select("assessmentPicker",[["",options.length?"Select a test or assignment":"No more assessments available"],...options],"");
  const add = button("Link assessment",()=>{
    const key=picker.value;
    if (!key) return status("Select an assessment first.");
    run(async active=>{
      const item=await loadAssessment(key);
      if (!active()) return;
      const saved=await saveTerm(user.uid,term,{links:[...term.links,key]});
      if (!active()) return;
      remember(saved);
      term=saved;
      if (!assessments.some(a=>a.kind!=="quiz")) stamp=Date.now();
      assessments.push(item);
      resetFilters();
      draw();
      return "Assessment linked. The original assessment is unchanged.";
    });
  },primary);
  pane.append(block(h3("This semester"),items.childElementCount?items:hint("No results linked yet."),
    el("div","tools controls",label("Available assessments",picker),add),
    hint("Link only the assessments that belong to this course and semester. Refresh after marking or creating work.")));
  const file=el("input");
  file.id="quizFile";
  file.type="file";
  file.accept=".json,application/json";
  const attach = button("Import quiz",()=>run(async active=>{
    const f=file.files[0];
    if (!f || f.size>MAX_QUIZ_BYTES) throw Error("Choose a quiz results JSON file of up to 8 MiB.");
    const item=parseQuiz(await f.text());
    if (!active()) return;
    const local=snapshots();
    if (local.has(item.key) && !confirm("Replace the current snapshot for "+item.title+" with the export from "+showTime(item.exportedAt)+"?")) return;
    if (!term.links.includes(item.key)) {
      const saved=await saveTerm(user.uid,term,{links:[...term.links,item.key]});
      if (!active()) return;
      term=saved; remember(saved);
    }
    local.set(item.key,item);
    bags.set(code(term),local);
    assessments=assessments.filter(a=>a.key!==item.key).concat(item);
    missing=missing.filter(k=>k!==item.key);
    resetFilters();
    draw();
    return "Quiz imported. Reimport a newer export when grading changes.";
  },"Checking quiz…"));
  pane.append(block(h3("Classroom quiz"),
    hint("In the local quiz monitor, choose Export for faculty dashboard. Quiz results stay in memory on this page. Only the quiz ID and any question mappings you save go to the private semester record. Reimport the file after a reload."),
    el("div","tools controls",label("Quiz results file",file),attach)));
}

function unlink(key) {
  const item=assessments.find(a=>a.key===key);
  if (!confirm("Unlink "+(item?describe(item):keyLabel(key))+" and remove its question mappings from this semester? Original results will be preserved.")) return;
  run(async active=>{
    const mappings={...term.mappings};
    delete mappings[key];
    const saved=await saveTerm(user.uid,term,{links:term.links.filter(k=>k!==key),mappings});
    if (!active()) return;
    snapshots().delete(key);
    term=saved; remember(saved);
    assessments=assessments.filter(a=>a.key!==key);
    missing=missing.filter(k=>k!==key);
    resetFilters(); draw();
    return "Assessment unlinked.";
  },"Saving…");
}
function evaluation() {
  if (!ready()) return;
  const r=calculate();
  const pending=r.records.filter(row=>row.status==="submitted");
  const graded=r.records.filter(row=>row.graded);
  pane.append(metrics([["Awaiting marks",pending.length],["Graded",graded.length],["In progress",r.records.filter(v=>v.status==="started").length],
    ["Unsubmitted",r.records.filter(v=>v.status==="joined"||v.status==="absent").length]]),
    hint("Counts are per student. One group submission may cover several students. Open its monitor to evaluate work or release feedback."));
  const queue = block(h3("Pending evaluation"));
  if (!pending.length) queue.append(callout("No submitted work awaiting marks in this selection."));
  for (const a of assessments) {
    const rows=pending.filter(v=>v.key===a.key);
    if (!rows.length) continue;
    queue.append(el("div","spread",el("strong","",describe(a)),link("Open monitor →",admin(a))),
      table({sap:"SAP ID",name:"Student",batch:"Batch",group:"Team"},rows));
  }
  pane.append(queue,bar(button("View marks and feedback",()=>{report="marks";visit("reports");})));
}
function attendance() {
  if (!ready()) return;
  const r=calculate();
  const rows = r.records;
  const issues = rows.filter(v=>v.rosterStatus==="missing from course" ||
    (v.expected && v.rosterStatus==="not on assessment roster") || v.status==="unresolved");
  pane.append(metrics([["Participated",rows.filter(v=>v.participated).length],["Joined only",rows.filter(v=>v.status==="joined").length],
    ["Absent",rows.filter(v=>v.status==="absent").length],["Roster checks",issues.length]]),
    hint("Each entry covers one assessment. Joined means checked in without starting. Team submissions reflect group activity. Participation alone cannot establish physical attendance. A student outside a restricted roster is unassigned unless participation was recorded."));
  if (issues.length) pane.append(block(h3("Check enrolment"),table({sap:"SAP ID",name:"Name",title:"Assessment",rosterStatus:"Roster check",status:"Status"},issues)));
  const result=el("div");
  const states=[...new Set(rows.map(row=>row.status))];
  const filter = select("attendanceStatus",[["","All statuses"],...states.map(v=>[v,v])],"",v=>update(v));
  function update(value) {
    const selected=rows.filter(row=>!value || row.status===value);
    result.replaceChildren(table({sap:"SAP ID",name:"Name",batch:"Batch",title:"Assessment",status:"Status",rosterStatus:"Roster check"},selected));
  }
  update("");
  pane.append(block(h3("Participation log"),el("div","tools controls",label("Status",filter),
    button("Full attendance report",()=>{report="attendance";visit("reports");})),result));
}
function input(value, name, max=64) {
  const i=el("input");
  i.value=value??"";
  i.maxLength=max;
  i.setAttribute("aria-label",name);
  return i;
}
function mapOutcomes() {
  const target=input(term.threshold,"Target percentage");
  target.id="threshold";
  target.type="number";target.step="any";target.min=0;target.max=100;
  target.placeholder="Unset";
  const po = draft("weights",csv(term.poWeights.map(w=>[w.co,w.po,w.weight]),false),4);
  po.placeholder="CO1,PO1,3";
  const chosen=assessments.find(a=>a.key===mapping)||assessments[0];
  const editors=[];
  if (chosen) {
    mapping=chosen.key;
    const picker=select("mapAssessment",assessments.map(a=>[a.key,describe(a)]),mapping,v=>{
      if (v===mapping) return;
      if (!confirmLeave()) {picker.value=mapping;return;}
      mapping=v; draw();
    });
    const levels=["Remember","Understand","Apply","Analyse","Evaluate","Create"];
    for (const [idx,q] of chosen.questions.entries()) {
      const old=term.mappings[mapping]?.[q.id]??q;
      const name="Question "+(idx+1);
      const co=input(old.co,name+" course outcome");
      co.placeholder="CO";
      const topic=input(old.topic,name+" topic",1000);
      topic.className="topic";
      const bloom=select("",[["","Unmapped"],...levels.map(level=>[level,level])],old.bloom);
      bloom.setAttribute("aria-label",name+" Bloom’s level");
      editors.push({id:q.id,label:(idx+1)+". "+q.label,max:q.max,co,topic,bloom});
    }
    pane.append(block(label("Assessment",picker),hint("Use the same outcome codes across assessments. Marks come from the original paper. Unmapped items stay in student totals."),
      table({label:"Question or section",max:"Marks",co:"Course outcome",topic:"Topic",bloom:"Bloom’s level"},editors,"Question mappings")));
  } else pane.append(hint("Link an assessment to tag each question with its course outcome, topic and Bloom’s level."));
  const save = button("Save mapping",()=>{
    let policy;
    try {policy=policyFrom(target.value,po.value);} catch(e) {status(e.message);return;}
    if (!target.checkValidity()) return target.reportValidity();
    const mappings={...term.mappings};
    if (chosen) {
      mappings[chosen.key]=Object.fromEntries(editors.map(e=>[e.id,{co:e.co.value.trim(),topic:e.topic.value.trim(),bloom:e.bloom.value}]));
    }
    commit({...policy,mappings},"Outcome mapping and semester settings saved.");
  },primary);
  pane.append(block(h3("Semester settings"),
    hint("Enter the approved minimum percentage per student. Attainment is the share of students with marked evidence who meet this target. Leave it blank to report scores only."),
    bar(label("Target (%)",target)),
    label("CO–PO mapping · one CO, PO, positive weight per line",po),
    hint("Programme outcomes use a weighted average of the mapped course outcomes. Weights are normalised within each PO. Leave the mapping blank if your institution uses a different method. A missing CO score leaves the PO blank."),
    bar(save)));
}
function analytics() {
  if (!ready()) return;
  const r=calculate();
  const graded=r.records.filter(v=>v.graded && v.max>0);
  const total=graded.reduce((s,v)=>s+v.max,0);
  const mean=total?graded.reduce((s,v)=>s+v.score,0)/total*100:null;
  pane.append(metrics([["Students",r.students.length],["Graded",graded.length],["Weighted score",pct(mean)],["Target",pct(r.threshold)]]));
  warning(r);
  const missingCO=r.questions.filter(v=>!v.co).length;
  if (missingCO || term.threshold==null) pane.append(bar(hint(missingCO+" of "+r.questions.length+" items lack a CO. "+(term.threshold==null?"Set a target to calculate attainment.":"")),
    button("Edit mapping",()=>{mapping=source || mapping;visit("mapping");},"link")));
  if (r.outcomes.length) pane.append(block(h3("Course outcomes"),hint("Bars show earned marks as a percentage of possible marks. Attainment counts the students who met the target."),bars(r.outcomes,"co"),table(reports.outcomes[1],r.outcomes)));
  if (r.batches.length) pane.append(block(h3("Batch comparison"),bars(r.batches,"batch"),table({batch:"Batch",students:"Students",graded:"Graded",pending:"Pending",percent:"Score %"},r.batches)));
  if (r.topics.length) {
    const topics = block(h3("Topics to revisit"));
    if (term.threshold===null) topics.append(hint("No target set. Topics are listed by score."),bars([...r.topics].sort((a,b)=>(a.percent??Infinity)-(b.percent??Infinity)),"topic"));
    else if (!r.remedial.length) topics.append(hint("No scored topic falls below the selected target."));
    else topics.append(hint("These topics fall below the target on marks earned. Review the underlying questions before planning a revision class."),bars(r.remedial,"topic"));
    pane.append(topics);
  }
  const q=block(h3("Question analysis"),
    hint("Difficulty is 100 minus the mean score percentage. Negative marks can push it above 100. Discrimination uses the Pearson correlation with marks on the remaining questions for complete papers. Small samples need caution."),
    table({title:"Assessment",id:"Item",topic:"Topic",n:"Papers",difficulty:"Difficulty %",discrimination:"Item-rest r",reason:"Note"},r.questions));
  pane.append(q,bar(button("Open reports",()=>visit("reports"))));
}
function reportView() {
  if (!ready()) return;
  const r=calculate();
  const [name,fields]=reports[report];
  const rows=rowsFor(report,r,term);
  const which=select("reportType",Object.entries(reports).map(([key,[title]])=>[key,title]),report,v=>{report=v;draw();});
  const scope=source?describe(assessments.find(a=>a.key===source)):"All assessments";
  const details = [course.title,term.term,batch||"All batches",scope,showTime(stamp)];
  const quizzes=assessments.filter(a=>a.exportedAt && (!source || a.key===source));
  const exported=quizzes.map(a=>a.title+" · "+showTime(a.exportedAt)).join(" / ");
  if (term.threshold!==null) details.push("Target "+term.threshold+"%");
  const header=el("div","",h3(name),hint(details.join(" · ")));
  header.id="printLabel";
  const actions=el("div","tools controls",label("Report",which));
  if (rows.length) {
    const downloadReport=()=>{
      const metadata={Course:course.title,Semester:term.term,Scope:scope,"Source ID":source,"Batch filter":batch||"All batches",
        "Loaded at":showTime(stamp),"Quiz exports":exported,"Target %":term.threshold};
      download([course.id,term.term,report,batch].join("-"),fields,rows,metadata);
    };
    const save=button("Download CSV",downloadReport,primary);
    save.id="download";
    actions.append(save,button("Print report",()=>window.print()));
  }
  pane.append(header,actions);
  if (exported) pane.append(hint("Quiz snapshots — "+exported+". Reimport after any changes."));
  warning(r);
  const notes = {
    questions:"Item-rest r uses complete papers only. Difficulty is 100 minus mean score percentage and may exceed 100 with penalties.",
    attendance:"Participation is assessment activity. A team submission alone does not establish individual attendance.",
    programs:"Weighted averages require a score for every linked CO. Missing COs are listed.",
    marks:"This file includes personal feedback, including unreleased marks. Store downloads privately.",
    remedial:"Topics with a points-weighted score below the selected target are listed in ascending order."
  };
  if (notes[report]) pane.append(hint(notes[report]));
  if (["outcomes","individual","programs","topics","weights","remedial"].includes(report)) {
    pane.append(hint(term.threshold===null?"Set a target in Outcome mapping to calculate attainment.":"Attainment uses the proportion of students with marked evidence meeting "+term.threshold+"%."));
  }
  if (rows.length) pane.append(table(fields,rows,name));
  else pane.append(callout("No data for this report. Check filters, question mappings and the semester settings."));
  pane.append(hint("Blank marks are excluded from score calculations. Keep exported student data private."));
}
function notices() {
  const area=block(hint("Checking the current public announcement…"));
  pane.append(area);
  const id=course.id;
  const active=session;
  readNotice(id).then(previous=>{
    if (active!==session || !area.isConnected) return;
    const text=draft("noticeText",previous?.message||"",5);
    text.maxLength=1200;
    const post=message=>{
      if (message==="") return status("Write an announcement first.");
      const prompt=message ? "Publish this text publicly on the course guide? It will replace the current notice for all semesters." : "Withdraw the public announcement for this course?";
      if (!confirm(prompt)) return;
      run(async valid=>{
        await publish(id,term.term,message,previous);
        if (!valid()) return;
        draw();
        return message?"Announcement published.":"Announcement withdrawn.";
      },"Updating public announcement…");
    };
    area.replaceChildren(h3("Course announcement"),hint("The course guide displays one public notice across all semesters. Never include student details, results or private links."),
      previous ? callout(previous.term+" · "+showTime(previous.postedAt.toMillis())+"\n"+previous.message) : hint("No current announcement."),
      label("Public message · up to 1,200 characters",text),
      bar(button(previous?"Replace announcement":"Publish announcement",()=>post(text.value.trim()),primary),
        previous?button("Withdraw",()=>post(null)):null,link("View course guide ↗","../"+course.guide)));
  }).catch(e=>area.replaceChildren(callout(errorMessage(e))));
}

fill($("course"),courses.map(c=>[c.id,c.title]));
fill($("section"),Object.entries(sections));
const groups={overview:"Course",assessments:"Assessments",mapping:"Reporting"};
for (const [id,name] of Object.entries(sections)) {
  if (groups[id]) $("nav").append(el("small","",groups[id]));
  const nav=button(name,()=>visit(id),"");
  nav.dataset.section=id;
  $("nav").append(nav);
}
$("course").onchange=e=>changeTerm(terms.find(t=>t.course===e.target.value));
$("term").onchange=e=>changeTerm(terms.find(t=>code(t)===e.target.value));
$("newTerm").onclick=addTerm;
$("section").onchange=e=>visit(e.target.value);
$("refresh").onclick=()=>{if (confirmLeave()) run(bootstrap,"Refreshing from the server…");};
pane.addEventListener("input",e=>{
  if (["teaching","roster","notices","mapping"].includes(section) && e.target.id!=="mapAssessment") dirty=true;
});
window.addEventListener("beforeunload",e=>{
  if (dirty) {e.preventDefault();e.returnValue=true;}
});
$("login").onsubmit=async e=>{
  e.preventDefault();
  $("enter").disabled=true;
  $("gateStatus").textContent="Signing in…";
  try {
    await login($("email").value,$("password").value);
  } catch {
    $("gateStatus").textContent="Sign-in failed. Check your faculty credentials and connection.";
  } finally {
    $("password").value="";
    $("enter").disabled=false;
  }
};
$("logout").onclick=async ()=>{
  if (!confirmLeave()) return;
  try {await logout();} catch {status("Sign-out failed. Try again or close this tab.");}
};
onUser(current=>{
  session++;
  lock(false);
  dirty=false;
  user=null;
  term=terms=course=assessments=available=missing=stamp=null;
  bags.clear();
  pane.replaceChildren();
  $("work").hidden=true;
  $("gate").hidden=false;
  $("logout").hidden=true;
  $("account").textContent=$("courseName").textContent=$("stamp").textContent="";
  $("term").replaceChildren();
  $("login").reset();
  $("enter").disabled=false;
  $("gateStatus").textContent="";
  status("");
  resetFilters();
  section="overview";
  report="students";
  if (!current) return;
  if (!isAdminUser(current)) {
    $("gateStatus").textContent="This account does not have faculty access.";
    return;
  }
  user=current;
  $("account").textContent=current.email;
  $("gate").hidden=true;
  $("work").hidden=false;
  $("logout").hidden=false;
  run(bootstrap,"Loading your semesters and assessments…");
});
