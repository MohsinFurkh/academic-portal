// ---------------------------------------------------------------------------
// Shared browser helpers for paper import and display
// ---------------------------------------------------------------------------

// Accepts either of the two formats used in this repo and returns a uniform
// array of questions:
//   {
//     id, question, explanation, topic,
//     multi: true|false,
//     options: [{ key: "A", text: "..." }, ...],
//     correct: ["A", "C"]        // array of keys
//   }
//
// Format A (DevOps_MidSem_MCQs.json):
//   options: { "A": "...", "B": "..." }, correct_answers: ["A","B"]
// Format B (mcq-tests/questions.js):
//   options: ["...", "..."], correctAnswer: 1   (0-based index)
export function normalizeQuestions(raw) {
  const list = Array.isArray(raw) ? raw : (raw.questions || []);
  return list.map((q, i) => {
    let options = [];
    let correct = [];
    let multi = false;

    // Already normalized by the builder.
    if (Array.isArray(q.options) && q.options[0] &&
        typeof q.options[0] === "object" && "key" in q.options[0] && "text" in q.options[0]) {
      return {
        id: q.id != null ? String(q.id) : String(i + 1),
        question: q.question || "(no question text)",
        explanation: q.explanation || "",
        topic: q.topic || "",
        multi: !!q.multi,
        shuffleOptions: q.shuffleOptions !== false,
        options: q.options.map((o) => ({ key: String(o.key), text: o.text })),
        correct: (q.correct || []).map(String),
      };
    }

    if (Array.isArray(q.options)) {
      // Format B — array of option strings, single correct index
      options = q.options.map((text, idx) => ({ key: String(idx), text }));
      if (Array.isArray(q.correct_answers)) {
        correct = q.correct_answers.map(String);
        multi = true;
      } else {
        correct = [String(q.correctAnswer)];
        multi = false;
      }
    } else if (q.options && typeof q.options === "object") {
      // Format A — { "A": "...", ... }
      options = Object.entries(q.options).map(([key, text]) => ({ key, text }));
      correct = (q.correct_answers || (q.correct_answer ? [q.correct_answer] : []))
        .map(String);
      multi = correct.length !== 1;
    }

    return {
      id: q.id != null ? String(q.id) : String(i + 1),
      question: q.question || q.text || "(no question text)",
      explanation: q.explanation || "",
      topic: q.topic || q.unit || "",
      multi,
      // Set "shuffleOptions": false on questions whose options have an inherent
      // order (numeric answers, "both of the above", ordinal scales).
      shuffleOptions: q.shuffleOptions !== false,
      options,
      correct,
    };
  });
}

// Reads the metadata block of an uploaded quiz JSON (Format A style).
export function readMeta(raw) {
  return {
    course: raw.course || "",
    assessment: raw.assessment || raw.title || "",
    instructions: raw.instructions || "",
  };
}

// Normalises a pasted/uploaded roster into a clean list of SAP IDs.
export function parseRoster(text) {
  return [...new Set(
    String(text || "")
      .split(/[\s,;]+/)
      .map((s) => s.trim())
      .filter(Boolean)
  )];
}

// Deterministic shuffle: the same seed always produces the same order, so a
// student who refreshes or resumes sees their options in the same places.
export function seededShuffle(arr, seed) {
  let h = 2166136261 >>> 0;                    // FNV-1a over the seed string
  const s = String(seed);
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  const rand = () => {                          // mulberry32
    h = (h + 0x6D2B79F5) >>> 0;
    let t = h;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Builds the options a particular student sees for a question: order is
// randomised per attempt, but each option keeps its ORIGINAL key so grading is
// unaffected. `label` is what is shown (A, B, C, D by position).
export function displayOptions(question, attemptId) {
  const src = question.options || [];
  const list = (question.shuffleOptions === false)
    ? src.slice()
    : seededShuffle(src, `${attemptId}::${question.id}`);
  return list.map((o, i) => ({
    key: String(o.key),                 // stored + graded
    label: String.fromCharCode(65 + i), // displayed
    text: o.text,
  }));
}

// A cleared response follows the same save path as an ordinary choice. Render
// restored selections without queuing a change merely because the page loaded.
export function bindResponseControls(card, dot, number, onChange) {
  const inputs = [...card.querySelectorAll("input")];
  const clear = document.createElement("button");
  clear.type = "button";
  clear.className = "btn secondary sm clear-response";
  clear.textContent = "Clear response";
  clear.setAttribute("aria-label", `Clear response for question ${number}`);
  card.append(clear);

  function render() {
    const selected = [];
    for (const input of inputs) {
      input.parentElement.classList.toggle("checked", input.checked);
      if (input.checked) selected.push(input.value);
    }
    clear.disabled = !selected.length;
    dot.classList.toggle("answered", !!selected.length);
    dot.setAttribute("aria-label", `Question ${number}, ${selected.length ? "answered" : "unanswered"}`);
    return selected;
  }
  card.onchange = () => onChange(render());
  clear.onclick = () => {
    for (const input of inputs) input.checked = false;
    onChange(render());
    inputs[0].focus();
  };
  render();
}

// Project the original records into the same faculty view for the monitor,
// marks sheet and HTML report. Closing while reading creates a real receipt
// but the paper was never shown. Preserve that record without counting a zero.
export function rosterResults({ rows, unjoined = [] }) {
  const joined = rows.map((r) => r.status === "submitted" && r.startedAt == null
    ? { ...r, status: "never-started", score: null, maxScore: null, correctCount: null, graded: false }
    : r);
  joined.sort((a, b) => a.name.localeCompare(b.name) || a.sapId.localeCompare(b.sapId));
  const all = joined.concat(unjoined.map((sapId) => ({ sapId, status: "never-joined" })));
  const submitted = joined.filter((r) => r.status === "submitted");
  const scored = submitted.filter((r) => r.score != null);
  const neverStarted = joined.filter((r) => r.status === "never-started").length;
  return {
    joined, all, unjoined, neverStarted, submitted: submitted.length,
    active: joined.length - submitted.length - neverStarted,
    average: scored.length ? (scored.reduce((sum, r) => sum + r.score, 0) / scored.length).toFixed(2) : "–",
  };
}

// The answer sheet and the dashboard export use the grader's exact-match rule.
export function sameSet(a, b) {
  if (a.length !== b.length) return false;
  const s = new Set(a);
  return b.every((k) => s.has(k));
}

// Only the authenticated local monitor has these records. Never copy a full
// attempt or question into the transfer file. Keep marks in original paper
// order even if students saw different question and option orders.
export function facultySnapshot(result) {
  const { quiz, now } = result;
  const { id, title, active, questions, marksPerQuestion, negativeMarks } = quiz;
  const rows = rosterResults(result).all.map((r) => {
    const status = r.status === "never-joined" ? "absent"
      : r.startedAt == null ? "joined"
      : r.status === "in-progress" ? "started"
      : r.graded && r.score != null ? "graded" : "submitted";
    const score = status === "graded" ? r.score : null;
    const marks = score === null ? [] : questions.map((q) => {
      const selected = r.answers?.[q.id];
      if (!selected?.length) return 0;
      return sameSet(selected, q.correct) ? marksPerQuestion : -negativeMarks;
    });
    const cents = marks.reduce((sum, n) => sum + Math.round(n * 100), 0);
    if (score !== null && cents / 100 !== score) {
      throw new Error("Item marks disagree with a recorded score. Review the original quiz.");
    }
    return { sap: r.sapId, name: r.name || "", status, score, marks };
  });
  return { format: "academic-quiz/v1", id, title, active, exportedAt: now, marksPerQuestion,
    negativeMarks, topics: questions.map(q => q.topic || ""), rows };
}

// A browser that has not checked in for this long is shown as "stale" in the
// dashboard: the student crashed, slept the laptop or lost the network.
export const STALE_MS = 60000;

// Extra minutes granted by faculty to make up for a disconnection.
export function extraMinutes(attempt) {
  const n = Number(attempt && attempt.extraMinutes);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

export function fmtTime(totalSeconds) {
  const s = Math.max(0, Math.floor(totalSeconds));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
}
