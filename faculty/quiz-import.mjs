// The classroom server stays offline. Only accept its purpose-built results
// file, never a question paper, answer sheet, admission slip or raw database.
export const MAX_QUIZ_BYTES = 8 * 1024 * 1024;

function check(ok, message) {
  if (!ok) throw new Error(message || "Choose the JSON file from Export for faculty dashboard in the local quiz monitor.");
}

function fields(obj, keys) {
  check(obj && typeof obj === "object" && !Array.isArray(obj) &&
    Object.keys(obj).length === keys.length && keys.every(k => Object.hasOwn(obj, k)));
}

function text(value, max) {
  check(typeof value === "string" && value.length <= 2 * max && [...value].length <= max &&
    !/[\x00-\x08\x0b\x0c\x0e-\x1f\ud800-\udfff]/u.test(value), "Invalid text in quiz results.");
  return value.trim().replace(/[\r\n\t]/g, " ");
}

function points(value, min) {
  check(Number.isFinite(value) && value >= min && value <= 1000 && Math.round(value * 100) / 100 === value,
    "Check the marks and penalty in the original quiz.");
}

export function parseQuiz(source) {
  check(typeof source === "string" && source.length <= MAX_QUIZ_BYTES &&
    new TextEncoder().encode(source).length <= MAX_QUIZ_BYTES, "Choose a quiz snapshot up to 8 MiB.");
  let data;
  try { data = JSON.parse(source); }
  catch { throw new Error("The file is not valid JSON. Export the quiz again."); }
  fields(data, ["format", "id", "title", "active", "exportedAt", "marksPerQuestion", "negativeMarks", "topics", "rows"]);
  const { id, active, exportedAt, marksPerQuestion, negativeMarks, topics } = data;
  check(data.format === "academic-quiz/v1" && typeof id === "string" && /^[a-f0-9]{24}$/.test(id));
  check(typeof active === "boolean" && Number.isSafeInteger(exportedAt) && exportedAt > 0 && exportedAt <= 8.64e15);
  const title = text(data.title, 200);
  check(title && Array.isArray(topics) && topics.length >= 1 && topics.length <= 300);
  points(marksPerQuestion, 0.01);
  points(negativeMarks, 0);
  const questions = topics.map((topic, i) => ({
    id: String(i + 1), label: "Question " + (i + 1), max: marksPerQuestion, topic: text(topic, 500),
  }));

  check(Array.isArray(data.rows) && data.rows.length >= 1 && data.rows.length <= 2000);
  const seen = new Set();
  const rows = data.rows.map(row => {
    fields(row, ["sap", "name", "status", "score", "marks"]);
    const { sap, status, score } = row;
    check(typeof sap === "string" && /^[A-Za-z0-9_-]{1,40}$/.test(sap) && !seen.has(sap),
      "Quiz results contain an invalid or duplicate SAP ID.");
    seen.add(sap);
    const name = text(row.name, 120);
    check(["absent", "joined", "started", "submitted", "graded"].includes(status));
    check((status === "absent") === (name === "") && (active || status !== "started"),
      "Participation does not match the quiz roster or status.");
    check(Array.isArray(row.marks));
    const marks = {};
    if (status === "graded") {
      check(row.marks.length === questions.length, "The result is missing question marks.");
      let cents = 0;
      row.marks.forEach((mark, i) => {
        check(mark === 0 || mark === marksPerQuestion || mark === -negativeMarks,
          "An item mark does not match the quiz marking scheme.");
        cents += Math.round(mark * 100);
        marks[questions[i].id] = mark;
      });
      check(score === cents / 100, "Item marks do not add up to the recorded quiz score.");
    } else {
      check(score === null && !row.marks.length, "An ungraded attempt has marks.");
    }
    return { sap, name, status, score, marks, feedback: "", group: "" };
  });
  return {
    key: "quiz:" + id, kind: "quiz", id, title, state: active ? "Open" : "Closed / draft", exportedAt,
    questions, roster: rows.map(({ sap, name }) => ({ sap, name })), rows,
  };
}
