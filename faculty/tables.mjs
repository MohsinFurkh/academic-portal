import {csv} from "./data.mjs";

export function el(tag, cls, ...content) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  node.append(...content.filter(value => value != null));
  return node;
}
export const hint = text => el("p","hint",text);
export const bar = (...items) => el("div","tools",...items);
export const block = (...items) => el("section","",...items);
export const callout = text => el("p","callout",text);
export function button(label, fn, cls = "btn") {
  const b = el("button",cls,label);
  b.type = "button";
  b.addEventListener("click",fn);
  return b;
}
export function link(text,path,cls = "link") {
  const a = el("a",cls,text);
  a.href = path;
  if (path.startsWith("http://127.0.0.1")) {
    a.rel = "noopener";
    a.target = "_blank";
  }
  return a;
}
export const label = (name, field) => el("label","",name,field);
export function fill(select, options, chosen) {
  select.replaceChildren(...options.map(([key,title])=>new Option(title,key,false,key===chosen)));
  return select;
}
export function select(id,options,chosen,change) {
  const s = fill(el("select"), options, chosen);
  if (id) s.id = id;
  if (change) s.addEventListener("change",()=>change(s.value));
  return s;
}

export const fmt = n => n == null ? "—" : typeof n === "number" ? String(Number(n.toFixed(3))) : String(n);
export const pct = n => n == null ? "—" : Number(n.toFixed(1)) + "%";
export function metrics(items) {
  return el("div","metrics",...items.map(([k,v])=>el("div","metric",el("small","",k),el("strong","",v))));
}
export function bars(data,field) {
  return el("div","",...data.map(row=>{
    const span = el("span");
    span.style.width = Math.min(100,Math.max(0,row.percent ?? 0)) + "%";
    return el("div","outcome",row[field]||"Unassigned",el("div","track",span),el("strong","",pct(row.percent)));
  }));
}

// Shared column definitions keep preview, printed output and CSV in agreement.
const identity = {sap:"SAP ID",name:"Student",batch:"Batch"};
const source = {title:"Assessment",kind:"Type"};
const summary = {expected:"Expected",participated:"Participated",submitted:"Submitted",pending:"Pending",
  graded:"Graded",earned:"Marks",max:"Max",percent:"Score %"};
const evidence = {n:"Students",earned:"Marks",max:"Max",percent:"Score %",met:"Met",attainment:"Attainment %",groups:"Teams"};
export const reports = {
  students:["Student summary",{...identity,...summary}],
  marks:["Marks and feedback",{...source,...identity,status:"Status",score:"Mark",max:"Max",percent:"Score %",feedback:"Feedback",group:"Team",key:"Assessment ID"}],
  attendance:["Participation and attendance",{...source,...identity,status:"Status",participated:"Participated",submitted:"Submitted",rosterStatus:"Roster check",group:"Team",key:"Assessment ID"}],
  batches:["Batch comparison",{batch:"Batch",students:"Students",...summary}],
  questions:["Question analysis",{title:"Assessment",id:"Item",label:"Question",co:"CO",topic:"Topic",bloom:"Bloom’s level",
    max:"Max",n:"Papers",groups:"Teams",facility:"Score %",difficulty:"Difficulty %",discrimination:"Item-rest r",pairs:"Pairs",reason:"Note",key:"Assessment ID"}],
  outcomes:["Course outcomes",{co:"CO",...evidence}],
  individual:["Student outcomes",{...identity,co:"CO",earned:"Marks",max:"Max",percent:"Score %",met:"Met target"}],
  topics:["Topic performance",{topic:"Topic",...evidence}],
  remedial:["Topics to revisit",{topic:"Topic",...evidence}],
  programs:["Programme outcomes",{po:"PO",coCount:"Linked COs",weight:"Total weight",percent:"Score %",attainment:"Attainment %",missing:"Missing COs"}],
  weights:["CO–PO mapping",{co:"CO",po:"PO",weight:"Weight",percent:"CO score %",attainment:"CO attainment %"}],
};
export function rowsFor(type, r, term) {
  if (type === "individual") return r.students.flatMap(({sap,name,batch,outcomes}) =>
    outcomes.map(o => ({sap,name,batch,...o})));
  if (type === "weights") return term.poWeights.map(w => {
    const o = r.outcomes.find(item=>item.co===w.co);
    return {...w,percent:o?.percent,attainment:o?.attainment};
  });
  if (type === "attendance" || type === "marks") return r.records;
  return r[type];
}

const numbers = new Set("expected participated submitted pending graded earned max percent n met attainment groups score facility difficulty discrimination pairs students weight coCount".split(" "));
const prose = new Set(["name","title","label","reason","topic","feedback","rosterStatus","group","key","status","missing"]);
const cell = v => typeof v==="boolean" ? (v?"Yes":"No") : v;
export function table(fields,rows,caption = "Results") {
  if (!rows.length) return callout("No matching records.");
  const head = el("tr");
  const style = k => k==="key" ? "no-print" : numbers.has(k) ? "num" : "";
  for (const [k,v] of Object.entries(fields)) head.append(el("th",style(k),v));
  const body = el("tbody");
  for (const row of rows) {
    const tr = el("tr");
    for (const k of Object.keys(fields)) {
      const value = cell(row[k]);
      const text = value instanceof Node ? value : fmt(value==="" ? null : value);
      tr.append(el("td",style(k),prose.has(k)?el("div","",text):text));
    }
    body.append(tr);
  }
  const grid = el("table","",el("thead","",head),body);
  grid.setAttribute("aria-label",caption);
  const box = el("div","scroll",grid);
  box.tabIndex = 0;
  return box;
}

export function download(name,fields,rows,metadata={}) {
  const prefix = Object.values(metadata);
  const data = [[...Object.keys(metadata),...Object.values(fields)],
    ...rows.map(row=>[...prefix,...Object.keys(fields).map(k=>cell(row[k]))])];
  const url = URL.createObjectURL(new Blob(["\uFEFF",csv(data)],{type:"text/csv;charset=utf-8"}));
  const a = link("",url);
  a.download = "faculty_report_" + name.replace(/[^A-Za-z0-9_-]+/g,"-").replace(/-+$/,"") + ".csv";
  a.click();
  setTimeout(()=>URL.revokeObjectURL(url),5000);
}
