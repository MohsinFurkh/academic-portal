// Read-only calculations over normalized faculty snapshots. Never infer a grade
// from attendance, a question score from a total, or an individual adjustment
// from the marks on a shared paper.
const text = value => typeof value === "string" ? value.trim() : "";
const id = value => Number.isSafeInteger(value) ? String(value) : text(value);
const field = (object, key) => object && Object.hasOwn(object, key) ? object[key] : undefined;
const list = value => Array.isArray(value) ? value : [];
const clean = n => Number(n.toPrecision(14)); // Stabilize decimal marks at target boundaries.
const rate = (earned, max) => max > 0 && Number.isFinite(earned) ? clean(earned / max * 100) : null;
const sum = (items, key) => clean(items.reduce((total, row) => total + row[key], 0));
const statuses = new Set(["absent", "joined", "started", "submitted", "graded"]);
const numericSetting = value => typeof value === "number" ? value : text(value) ? Number(value) : NaN;

function totals(rows) {
  const graded = rows.filter(row => row.graded);
  const scored = graded.filter(row => row.max > 0);
  const earned = scored.length ? sum(scored, "score") : null;
  const max = scored.length ? sum(scored, "max") : null;
  return {
    expected: rows.filter(r => r.expected).length,
    absent: rows.filter(r => r.status === "absent").length,
    joined: rows.filter(r => r.status === "joined").length,
    participated: rows.filter(r => r.participated).length,
    submitted: rows.filter(r => r.submitted).length,
    pending: rows.filter(r => r.status === "submitted").length,
    graded: graded.length, earned, max, percent: rate(earned, max),
  };
}

// Corrected item–total correlation uses only complete papers. The other
// questions' sum excludes this item and any manual adjustment to a student's
// overall grade. Two observations always give a misleading perfect |r|.
function correlation(pairs) {
  if (pairs.length < 3) return {discrimination:null, reason:"Fewer than 3 complete papers"};
  const x = sum(pairs, "item") / pairs.length;
  const y = sum(pairs, "rest") / pairs.length;
  let xx = 0, yy = 0, xy = 0;
  for (const {item, rest} of pairs) {
    xx += (item - x) ** 2;
    yy += (rest - y) ** 2;
    xy += (item - x) * (rest - y);
  }
  if (xx === 0 || pairs.every(p => p.item === pairs[0].item))
    return {discrimination:null, reason:"Identical item scores"};
  // Subtracting a large item from a decimal total can create a tiny apparent
  // spread, even when every other mark is identical. Reject variation within
  // the floating-point error of adding and subtracting these marks.
  if (yy === 0 || pairs.every(p => Math.abs(p.rest - pairs[0].rest) <= p.error + pairs[0].error))
    return {discrimination:null, reason:"Identical scores on the other items"};
  const r = xy / Math.sqrt(xx * yy);
  if (!Number.isFinite(r)) return {discrimination:null, reason:"Insufficient variation"};
  return {discrimination:clean(Math.max(-1, Math.min(1, r))), reason:""};
}

function questionStats(q, papers, scoredItems) {
  let earned = 0, n = 0, groups = 0;
  const pairs = [];
  for (const paper of papers) {
    const value = paper.marks.get(q.id);
    if (!Number.isFinite(value)) continue;
    earned += value;
    n++;
    if (paper.group) groups++;
    if (q.max > 0 && paper.complete) pairs.push({item:value, rest:paper.total - value, error:paper.error});
  }
  const facility = rate(earned, q.max * n);
  const reason = !q.max ? "No positive maximum" : !n ? "No graded marks" :
    scoredItems < 2 ? "No other scored question" : "";
  return {
    ...q, n, groups, facility, difficulty:facility === null ? null : clean(100 - facility),
    pairs:pairs.length, ...(reason ? {discrimination:null, reason} : correlation(pairs)),
  };
}

// Each student is counted once per CO or topic, irrespective of how many
// questions or assessments contribute. The denominator only includes marked
// questions. Shared section marks are explicitly counted as group evidence.
function dimensions(questions, papers, dimensionsByName) {
  for (const q of questions) {
    for (const [dimension, byLabel] of Object.entries(dimensionsByName)) {
      const label = q[dimension];
      if (!label || !q.max) continue;
      if (!byLabel.has(label)) byLabel.set(label, {people:new Map(), groups:new Set()});
      const {people, groups} = byLabel.get(label);
      for (const paper of papers) {
        const value = paper.marks.get(q.id);
        if (!Number.isFinite(value)) continue;
        if (paper.group) groups.add(paper);
        for (const sap of paper.members) {
          if (!people.has(sap)) people.set(sap, {earned:0, max:0});
          const result = people.get(sap);
          result.earned += value;
          result.max += q.max;
        }
      }
    }
  }
}

function attainment(byLabel, dimension, students, target) {
  const rows = [];
  for (const [label, {people, groups}] of byLabel) {
    const evidence = [];
    for (const [sap, score] of people) {
      const earned = clean(score.earned), max = clean(score.max);
      const percent = rate(earned, max);
      const result = {[dimension]:label, earned, max, percent, met:target === null ? null : percent >= target};
      students.get(sap)[dimension === "co" ? "outcomes" : "topics"].push(result);
      evidence.push(result);
    }
    const n = evidence.length;
    const earned = n ? sum(evidence, "earned") : null;
    const max = n ? sum(evidence, "max") : null;
    const met = target === null || !n ? null : evidence.filter(r => r.met).length;
    rows.push({[dimension]:label, n, met, attainment:rate(met, n), earned, max,
      percent:rate(earned, max), groups:groups.size});
  }
  return rows;
}

function programOutcomes(weights, outcomes, warn) {
  const lookup = new Map(outcomes.map(row => [row.co, row]));
  const programs = new Map();
  for (const link of list(weights)) {
    const po = text(link?.po), co = text(link?.co), weight = numericSetting(link?.weight);
    if (!po) { warn("A mapping without a programme outcome was skipped."); continue; }
    if (!programs.has(po)) programs.set(po, {links:new Map(), invalid:false});
    const program = programs.get(po);
    if (!co || !Number.isFinite(weight) || weight <= 0 || program.links.has(co)) {
      warn(po + " has invalid or duplicate weights. Check the CO–PO mapping.");
      program.invalid = true;
    } else program.links.set(co, weight);
  }
  return Array.from(programs, ([po, {links, invalid}]) => {
    const missing = [...links.keys()].filter(co => !lookup.get(co)?.n);
    const weight = clean([...links.values()].reduce((a, b) => a + b, 0));
    // Never silently redistribute the weight of an outcome without evidence.
    function weighted(key) {
      if (invalid || missing.length || !weight) return null;
      let total = 0;
      for (const [co, w] of links) {
        const value = lookup.get(co)[key];
        if (value === null) return null;
        total += value * (w / weight);
      }
      return clean(total);
    }
    return {po, coCount:links.size, weight, percent:weighted("percent"),
      attainment:weighted("attainment"), missing:missing.join(", ")};
  });
}

// A restricted assessment may cover only part of the course. Keep the rest
// visible as "not assigned" without counting them as absent. Always retain
// observed participants, even when their roster entry requires reconciliation.
function attendance(course, assessment, hasCourse, hasAssessment) {
  if (!hasCourse) return "assessment only";
  if (!course) return "missing from course";
  if (!hasAssessment) return "course only";
  return assessment ? "matched" : "not on assessment roster";
}

function assessmentData(a, course, mappings, warn) {
  const title = text(a.title) || a.key;
  const log = message => warn(title + " — " + message);
  const bySap = new Map();
  for (const entry of list(a.roster)) {
    const sap = id(entry?.sap);
    if (sap) bySap.set(sap, entry);
    else log("A roster entry has no SAP ID.");
  }
  const rows = new Map();
  for (const row of list(a.rows)) {
    const sap = id(row?.sap);
    if (!sap) { log("Ignored a record without a SAP ID."); continue; }
    if (rows.has(sap)) {
      // Duplicates need resolution at the source. Neither record is a safe default.
      log("Duplicate records for " + sap + " were excluded from grading. Check the source.");
      rows.set(sap, {status:"unresolved"});
    } else rows.set(sap, row);
  }
  const questions = [], ids = new Set();
  let valid = true;
  for (const source of list(a.questions)) {
    const qid = id(source?.id);
    if (!qid || ids.has(qid) || !Number.isFinite(source.max) || source.max < 0) {
      valid = false;
      log("Invalid question ID or maximum. Percentages for this assessment are unavailable.");
      continue;
    }
    ids.add(qid);
    const map = field(field(mappings, a.key), qid);
    const tag = k => text(field(map, k) ?? field(source, k));
    questions.push({key:a.key, title, id:qid, label:text(source.label) || qid, max:source.max,
      co:tag("co"), topic:tag("topic"), bloom:tag("bloom")});
  }
  const max = valid ? sum(questions, "max") : null;
  if (max === 0) log("No positive maximum. Grades are excluded from percentages.");
  const idsToCheck = new Set([...course.keys(), ...bySap.keys(), ...rows.keys()]);
  const records = [];
  for (const sap of idsToCheck) {
    const member = course.get(sap), assigned = bySap.get(sap), row = rows.get(sap);
    const listed = bySap.size ? !!assigned : !!member;
    let status = row ? row.status : listed ? "absent" : "not assigned";
    if (row && !statuses.has(status)) {
      status = "unresolved";
      log("Check records with unresolved participation.");
    }
    if (status === "graded" && !Number.isFinite(row.score)) {
      log("Missing or invalid grades are shown as pending.");
      status = "submitted";
    }
    const graded = status === "graded";
    // An instructor may assess a closed assignment draft without the student
    // ever having submitted it. Preserve the mark without inventing a receipt.
    const submitted = status === "submitted" || (graded && row.submitted !== false);
    const participated = submitted || graded || status === "started";
    if (graded && !submitted) log("Graded drafts are included in marks but excluded from submitted counts.");
    const expected = listed || participated || status === "joined" || status === "unresolved";
    if (!expected) status = "not assigned";
    const score = graded ? row.score : null;
    const group = a.kind === "assignment" ? text(row?.group) : "";
    records.push({key:a.key, title, kind:a.kind, sap,
      name:text(member?.name) || text(assigned?.name) || text(row?.name),
      batch:text(member?.batch), group, status, score, max, percent:rate(score, max),
      feedback:text(row?.feedback), expected, participated, submitted, graded,
      rosterStatus:attendance(member, assigned, course.size, bySap.size)});
  }
  return {questions:valid ? questions : [], records, rows, log};
}

function papersFor(records, rows, questions, log) {
  const papers = new Map();
  const items = questions.filter(q => q.max > 0);
  for (const record of records) {
    if (!record.graded) continue;
    const {group, sap} = record;
    const key = group ? "group:" + group : "student:" + sap;
    const marks = rows.get(sap).marks;
    const existing = papers.get(key);
    const paper = existing || {group, members:[], marks:new Map()};
    paper.members.push(sap);
    for (const q of questions) {
      const mark = field(marks, q.id);
      if (q.max && !Number.isFinite(mark)) log("Some item marks are missing. Reports use recorded marks only.");
      if (existing && paper.marks.get(q.id) !== mark) {
        log("Conflicting section marks for one group were excluded from item and outcome reports.");
        paper.marks.delete(q.id);
      } else if (Number.isFinite(mark)) paper.marks.set(q.id, mark);
    }
    papers.set(key, paper);
  }
  for (const paper of papers.values()) {
    paper.complete = items.every(q => paper.marks.has(q.id));
    if (paper.complete) {
      paper.total = items.reduce((v, q) => v + paper.marks.get(q.id), 0);
      const magnitude = items.reduce((v, q) => v + Math.abs(paper.marks.get(q.id)), 0);
      paper.error = Number.EPSILON * (items.length + 1) * magnitude;
    }
  }
  return {papers:[...papers.values()], scoredItems:items.length};
}

export function analyze({assessments = [], roster = [], mappings = {}, threshold = null,
                         poWeights = [], batch = ""} = {}) {
  const warnings = new Set();
  const warn = message => warnings.add(message);
  let target = threshold === null || threshold === undefined || threshold === "" ? null : numericSetting(threshold);
  if (target !== null && (!Number.isFinite(target) || target < 0 || target > 100)) {
    warn("The target must be a percentage between 0 and 100. Target comparisons were skipped.");
    target = null;
  }
  const course = new Map(), people = new Map(), byBatch = new Map();
  function addStudent(student) {
    if (batch && student.batch !== batch) return;
    if (!people.has(student.sap)) {
      const entry = {sap:student.sap, name:text(student.name), batch:text(student.batch),
        outcomes:[], topics:[], records:[]};
      people.set(entry.sap, entry);
      if (!byBatch.has(entry.batch)) byBatch.set(entry.batch, []);
      byBatch.get(entry.batch).push(entry);
    } else if (!people.get(student.sap).name) people.get(student.sap).name = text(student.name);
  }
  for (const member of list(roster)) {
    const sap = id(member?.sap);
    if (!sap || course.has(sap)) { warn("Check missing or repeated SAP IDs in the course roster."); continue; }
    course.set(sap, member);
    addStudent({sap, batch:text(member.batch), name:member.name});
  }
  const seen = new Set(), records = [], questions = [];
  const groups = {co:new Map(), topic:new Map()};
  for (const a of list(assessments)) {
    if (!text(a?.key) || seen.has(a.key)) {
      warn("Skipped an unidentified or repeated assessment.");
      continue;
    }
    seen.add(a.key);
    const data = assessmentData(a, course, mappings, warn);
    const selected = batch ? data.records.filter(r => r.batch === batch) : data.records;
    for (const row of selected) {
      addStudent(row);
      people.get(row.sap).records.push(row);
      records.push(row);
    }
    const {papers, scoredItems} = papersFor(selected, data.rows, data.questions, data.log);
    for (const q of data.questions) questions.push(questionStats(q, papers, scoredItems));
    dimensions(data.questions, papers, groups);
  }
  if (records.some(r => r.graded && r.group)) {
    warn("Shared sections count once per team in item statistics. CO and topic evidence uses each member’s shared section marks. Totals use individual grades.");
  }
  const outcomes = attainment(groups.co, "co", people, target);
  const topics = attainment(groups.topic, "topic", people, target);
  const remedial = target === null ? [] : topics.filter(t => t.n && t.percent < target).sort((a,b) => a.percent - b.percent);
  const programs = programOutcomes(poWeights, outcomes, warn);
  const batches = Array.from(byBatch, ([batch, members]) => ({batch, students:members.length,
    ...totals(members.flatMap(member => member.records))}));
  const students = Array.from(people.values(), ({records, ...student}) => ({...student, ...totals(records)}));
  return {students, records, batches, questions, outcomes, topics, remedial, programs,
    warnings:[...warnings], threshold:target};
}
