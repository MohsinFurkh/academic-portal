// Project only the fields a faculty report needs. Never return student answers,
// contact details, peer declarations, sign-in IDs, or the marking scheme.
const text = value => typeof value === "string" ? value.trim() : "";
const number = value => Number.isFinite(value) ? value : null;
const millis = value => value?.toMillis?.() ?? number(value) ?? 0;

function identifier(value) {
  const id = Number.isSafeInteger(value) ? String(value) : text(value);
  if (!id) throw new Error("A report record has no identifier. Check the assessment in its monitor.");
  return id;
}

export function summary(kind, paper, now = Date.now()) {
  const id = identifier(paper.id);
  const title = text(paper.title) || id;
  const state = kind === "exam"
    ? (paper.active ? "Active" : paper.draft ? "Draft" : paper.closedAt ? "Closed" : "Inactive")
    : (paper.active && millis(paper.deadline) > now ? "Open" : "Closed");
  return { key: kind + ":" + id, kind, id, title, state };
}

function questionsFor(paper) {
  const seen = new Set();
  return paper.questions.map((q, i) => {
    const id = identifier(q.id);
    const max = number(q.marks);
    if (seen.has(id) || max === null || max < 0) {
      throw new Error("Check question IDs and marks in the assessment before reporting.");
    }
    seen.add(id);
    return { id, label: text(q.question) || "Question " + (i + 1), max };
  });
}

function result(sap, name, status, group = "") {
  return { sap, name: text(name), status, group, score: null, marks: {}, feedback: "" };
}

function applyGrade(row, questions, evaluation, score, overall, comment) {
  // A manual adjustment can legitimately differ from the sum of the sections.
  // Blank marks remain omitted, including on papers with a saved total of zero.
  if (number(score) === null) return;
  const max = questions.reduce((sum, q) => sum + q.max, 0);
  if (number(evaluation.maxScore) !== null && Math.abs(max - evaluation.maxScore) > 1e-6) {
    throw new Error("The saved maximum differs from the current paper. Review the evaluation in the monitor.");
  }
  const marks = evaluation.marks || {};
  const ids = new Set(questions.map(q => q.id));
  if (Object.keys(marks).some(id => !ids.has(id))) {
    throw new Error("A graded section is no longer on this paper. Review the evaluation in the monitor.");
  }
  row.status = "graded";
  row.score = score;
  row.marks = Object.fromEntries(Object.entries(marks).filter(([, value]) => Number.isFinite(value)));
  const comments = questions.map(({id}, index) => {
    const feedback = text(evaluation.feedback?.[id]);
    return feedback ? "Q" + (index + 1) + " — " + feedback : "";
  });
  row.feedback = [text(overall), ...comments, text(comment)].filter(Boolean).join("\n");
}

function assignmentStatus(sub, sap, claim) {
  if (sub.status === "submitted") return "submitted";
  // Being put in a fixed group by faculty is not evidence of opening the work.
  if (sub.kind === "group" && !text(sub.memberNames?.[sap]) && !claim) return "absent";
  if (sub.kind === "group" && !sub.confirmed) return "joined";
  return "started";
}

export function normalizeAssessment(kind, paper, key, entries, claims = [], evaluations = [], now = Date.now()) {
  const questions = questionsFor(paper);
  const rows = new Map();
  const rosterIds = key.rosterOpen ? [] : [...new Set((key.roster || []).map(identifier))];
  for (const sap of rosterIds) rows.set(sap, result(sap, "", "absent"));
  const seen = new Set();
  const add = row => {
    if (seen.has(row.sap)) {
      throw new Error("Multiple submissions have the same SAP ID. Resolve the duplicate in the monitor before reporting.");
    }
    rows.set(row.sap, row);
    seen.add(row.sap);
  };

  if (kind === "exam") {
    for (const attempt of entries) {
      const sap = identifier(attempt.sapId);
      const submitted = attempt.status === "submitted";
      const row = result(sap, attempt.name, submitted ? "submitted" : "started");
      if (submitted && attempt.graded === true) applyGrade(row, questions, attempt, attempt.score);
      add(row);
    }
  } else {
    const byStudent = new Map();
    for (const claim of claims) {
      const sap = identifier(claim.sapId);
      byStudent.set(sap, claim);
      rows.set(sap, result(sap, claim.name, "joined"));
    }
    const grades = new Map(evaluations.map(ev => [ev.id, ev]));
    for (const sub of entries) {
      const group = sub.kind === "group" ? identifier(sub.id) : "";
      const ev = grades.get(sub.id);
      // Reopening an assignment leaves the earlier evaluation in Firestore.
      // A newer edit or resubmission needs a fresh decision from the marker.
      const latest = Math.max(millis(sub.lastEditAt), millis(sub.submittedAt));
      const current = ev && (!millis(ev.gradedAt) || millis(ev.gradedAt) >= latest);
      // Faculty can mark closed drafts after the deadline. An unmarked draft
      // still has no submission receipt, even after the deadline has passed.
      const deadline = Math.max(millis(paper.deadline), millis(sub.extensionUntil));
      const closed = !paper.active || now >= deadline;
      for (const value of sub.members || []) {
        const sap = identifier(value);
        const claim = byStudent.get(sap);
        const status = assignmentStatus(sub, sap, claim);
        const row = result(sap, sub.memberNames?.[sap] || claim?.name, status, group);
        if (current && (status === "submitted" || (closed && status === "started"))) {
          const member = ev.members?.[sap];
          applyGrade(row, questions, ev, member?.score, ev.overall, member?.comment);
          if (row.status === "graded" && status !== "submitted") row.submitted = false;
        }
        add(row);
      }
    }
  }
  const roster = rosterIds.map(sap => ({sap, name: rows.get(sap).name}));
  return { ...summary(kind, paper, now), questions, roster, rows: [...rows.values()] };
}
