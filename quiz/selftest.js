// ---------------------------------------------------------------------------
// Browser utility checks. No network or database access.
// ---------------------------------------------------------------------------
import {
  normalizeQuestions, parseRoster, fmtTime, seededShuffle, displayOptions, extraMinutes,
  bindResponseControls, rosterResults,
} from "./common.js";
import { createProctor, VIOLATION_DEBOUNCE_MS, GRACE_TAIL_MS } from "./proctor.js";

const out = document.getElementById("results");
let pass = 0, fail = 0;

function group(name) {
  const d = document.createElement("div");
  d.className = "grp";
  d.textContent = name;
  out.appendChild(d);
}
function check(name, cond, why = "") {
  const ok = !!cond;
  ok ? pass++ : fail++;
  const d = document.createElement("div");
  d.className = "t-row " + (ok ? "pass" : "fail");
  d.innerHTML = `<span class="st">${ok ? "PASS" : "FAIL"}</span><span>${name}</span>` +
    (why && !ok ? `<span class="why">— ${why}</span>` : "");
  out.appendChild(d);
}
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// --- fixtures -------------------------------------------------------------
const rawFormatA = {
  course: "CSEG3060",
  assessment: "Quiz 1",
  questions: [
    { id: 1, question: "Single answer?", options: { A: "a", B: "b", C: "c" }, correct_answer: "B" },
    { id: 2, question: "Multi answer?", options: { A: "a", B: "b", C: "c" }, correct_answers: ["A", "C"] },
  ],
};
const rawFormatB = [
  { question: "Index style?", options: ["zero", "one", "two"], correctAnswer: 2 },
];

// --- normalisation --------------------------------------------------------
group("Question normalisation");
const qa = normalizeQuestions(rawFormatA);
check("Format A: two questions parsed", qa.length === 2);
check("Format A: single-answer question is not multi", qa[0].multi === false);
check("Format A: correct key preserved", eq(qa[0].correct, ["B"]));
check("Format A: multi-answer flagged and both keys kept",
  qa[1].multi === true && eq(qa[1].correct, ["A", "C"]));
const qb = normalizeQuestions(rawFormatB);
check("Format B: index converted to a key", eq(qb[0].correct, ["2"]));
check("Re-normalising an already-normal question is stable",
  eq(normalizeQuestions(qa), qa));

// --- roster ---------------------------------------------------------------
group("Roster parsing");
check("Splits on spaces, commas and newlines",
  eq(parseRoster("500098765, 500098766\n500098767  500098768"),
    ["500098765", "500098766", "500098767", "500098768"]));
check("Removes duplicates", parseRoster("5001 5001 5002").length === 2);
check("Empty input gives an empty roster", parseRoster("  \n ").length === 0);

group("Roster and marks");
{
  const closed = { sapId: "010", name: "A", status: "submitted", startedAt: null,
    score: 0, maxScore: 10, correctCount: 0, receipt: "retained" };
  const rows = [closed, { ...closed, sapId: "020", name: "B", startedAt: 50 },
    { ...closed, sapId: "030", name: "C", startedAt: 50, score: 8 },
    { sapId: "040", name: "D", status: "reading" },
    { sapId: "050", name: "E", status: "in-progress", startedAt: 60 }];
  const results = rosterResults({ rows, unjoined: ["060"] });
  check("Joined, missing, reading, in progress and completed reconcile",
    results.all.length === 6 && results.joined.length === 5 && results.active === 2 &&
    results.neverStarted === 1 && results.submitted === 2 && results.all[5].status === "never-joined");
  check("A genuine zero counts while a closed reading session has no mark",
    results.average === "4.00" && results.all[1].score === 0 &&
    results.all[0].score === null && results.all[0].correctCount === null &&
    results.all[0].maxScore === null && results.all[0].status === "never-started");
  check("Original records and receipts survive reporting",
    closed.status === "submitted" && closed.score === 0 && results.all[0].receipt === "retained");
  check("A roster without submissions has no average",
    rosterResults({ rows: [closed], unjoined: ["020"] }).average === "–");
}

group("Clear response");
for (const type of ["radio", "checkbox"]) {
  const card = document.createElement("div");
  const dot = document.createElement("button");
  const changes = [];
  card.innerHTML = `<label><input type="${type}" name="q" value="A" checked></label>
    <label><input type="${type}" name="q" value="B" ${type === "checkbox" ? "checked" : ""}></label>`;
  bindResponseControls(card, dot, 3, selection => changes.push(selection));
  const clear = card.querySelector("button");
  check(`Restored ${type} selection is clearable without an initial save`,
    !clear.disabled && dot.classList.contains("answered") && !changes.length);
  clear.click();
  check(`Clearing ${type} saves a blank once and updates progress`,
    eq(changes, [[]]) && !card.querySelector("input:checked, .checked") &&
    clear.disabled && !dot.classList.contains("answered"));
  const input = card.querySelector("input");
  input.checked = true;
  input.dispatchEvent(new Event("change", { bubbles: true }));
  check(`A student can answer again after clearing ${type}`,
    eq(changes, [[], ["A"]]) && !clear.disabled && dot.classList.contains("answered"));
}

// --- misc helpers ---------------------------------------------------------
group("Helpers");
check("Timer formats mm:ss", fmtTime(95) === "01:35");
check("Timer clamps negative time to 00:00", fmtTime(-5) === "00:00");
check("Junk and negative grants are ignored",
  extraMinutes({ extraMinutes: "abc" }) === 0 &&
  extraMinutes({ extraMinutes: -5 }) === 0 &&
  extraMinutes({}) === 0);
check("A grant sent as a string from a prompt still counts",
  extraMinutes({ extraMinutes: "10" }) === 10);

// --- proctoring engine ----------------------------------------------------
group("Proctoring engine");
{
  let clock = 0;
  const seen = [];
  let limitFired = 0;
  const p = createProctor({
    maxViolations: 3,
    now: () => clock,
    doc: null, win: null,                      // no real listeners in the test
    onViolation: (c, kind, remaining) => seen.push({ c, kind, remaining }),
    onLimit: () => { limitFired++; },
  });

  p.report("tab/minimise");
  check("First violation is counted", p.count === 1);

  clock += 100;
  p.report("window focus lost");
  check("A second event from the same incident is ignored (debounce)", p.count === 1,
    `count became ${p.count}`);

  clock += VIOLATION_DEBOUNCE_MS + 1;
  p.report("left full screen");
  check("A genuinely new incident is counted", p.count === 2);
  check("Remaining count is reported to the UI", seen[1] && seen[1].remaining === 1);
  check("Limit has not fired early", limitFired === 0);

  clock += VIOLATION_DEBOUNCE_MS + 1;
  p.report("tab/minimise");
  check("Reaching the limit fires onLimit exactly once", limitFired === 1);
  check("onViolation is NOT also fired at the limit", seen.length === 2);

  clock += VIOLATION_DEBOUNCE_MS + 1;
  p.report("tab/minimise");
  check("No further violations are counted after the limit",
    p.count === 3 && limitFired === 1);
}

// --- keyboard blocking ----------------------------------------------------
group("Blocked shortcuts");
{
  const p = createProctor({ doc: null, win: null });
  const key = (k, mod = {}) => p.keyGuard({ key: k, preventDefault() { }, ...mod });
  check("F12 blocked", key("F12"));
  check("Ctrl+Shift+I blocked", key("I", { ctrlKey: true, shiftKey: true }));
  check("Ctrl+U (view source) blocked", key("u", { ctrlKey: true }));
  check("Ctrl+C blocked", key("c", { ctrlKey: true }));
  check("Cmd+C blocked on Mac", key("c", { metaKey: true }));
  check("Ctrl+P (print) blocked", key("p", { ctrlKey: true }));
  check("Ctrl+T (new tab) blocked", key("t", { ctrlKey: true }));
  check("Plain typing is NOT blocked", key("a") === false);
  check("Arrow keys are NOT blocked", key("ArrowDown") === false);
  check("Tab key is NOT blocked (keyboard navigation still works)", key("Tab") === false);
}

// --- grace windows --------------------------------------------------------
group("Grace windows (Submit confirmation, backup download)");
{
  const make = () => {
    let clock = 0;
    const fired = { violations: 0, graced: [] };
    const fake = {
      listeners: {}, hidden: false, fullscreenElement: null,
      addEventListener(k, fn) { (this.listeners[k] = this.listeners[k] || []).push(fn); },
      removeEventListener() { },
    };
    const p = createProctor({
      maxViolations: 3, doc: fake, win: fake, now: () => clock,
      onViolation: () => { fired.violations += 1; },
      onGrace: (k, r) => fired.graced.push([k, r]),
    }).attach();
    const focus = () => fake.listeners.focus.forEach((fn) => fn());
    return { p, fired, focus, tick: (ms) => { clock += ms; } };
  };

  let t = make();
  t.p.grace("submit confirmation", 60000);
  t.p.report("window focus lost");
  check("A graced focus loss costs no violation", t.p.count === 0 && t.fired.violations === 0);
  check("…and is still reported with its reason", t.fired.graced[0]?.[1] === "submit confirmation");

  t = make();
  t.p.grace("submit confirmation", 60000);
  t.focus();                                   // confirm() closed
  t.tick(200);
  t.p.report("left full screen");              // the browser's late event
  check("A full-screen exit arriving just after focus returns is still graced", t.p.count === 0);

  t = make();
  t.p.grace("answer backup download", 60000);
  t.focus();
  t.tick(GRACE_TAIL_MS + 100);
  t.p.report("tab/minimise");                  // a genuine departure, later
  check("Grace ends shortly after focus comes back", t.p.count === 1 && !t.p.inGrace);

  t = make();
  t.p.grace("answer backup download", 25000);
  t.tick(25001);
  t.p.report("window focus lost");
  check("Grace expires on its own", t.p.count === 1);

  t = make();
  t.p.grace("submit confirmation", 60000);
  t.p.clearGrace();
  t.p.report("tab/minimise");
  check("clearGrace is immediate", t.p.count === 1);
}

// --- attach/detach lifecycle ---------------------------------------------
group("Listener lifecycle");
{
  const added = [], removed = [];
  const fakeDoc = {
    hidden: false, fullscreenElement: null,
    addEventListener: (e) => added.push("doc:" + e),
    removeEventListener: (e) => removed.push("doc:" + e),
  };
  const fakeWin = {
    addEventListener: (e) => added.push("win:" + e),
    removeEventListener: (e) => removed.push("win:" + e),
  };
  const p = createProctor({ doc: fakeDoc, win: fakeWin });
  p.attach();
  check("attach() listens for visibilitychange", added.includes("doc:visibilitychange"));
  check("attach() listens for blur", added.includes("win:blur"));
  check("attach() listens for fullscreenchange", added.includes("doc:fullscreenchange"));
  check("attach() blocks copy/paste/contextmenu",
    added.includes("doc:copy") && added.includes("doc:paste") && added.includes("doc:contextmenu"));
  p.detach();
  check("detach() removes every listener it added", removed.length === added.length,
    `${added.length} added, ${removed.length} removed`);
  p.report("tab/minimise");
  check("No violations are recorded after detach (submitted attempts stay clean)",
    p.count === 0);
}

// --- per-student option order --------------------------------------------
group("Option shuffling (anti copy-from-neighbour)");
{
  const q = normalizeQuestions({
    questions: [{
      id: 5, question: "Q?",
      options: { A: "alpha", B: "bravo", C: "charlie", D: "delta" },
      correct_answer: "C",
    }],
  })[0];

  const a1 = displayOptions(q, "quiz__500001");
  const a2 = displayOptions(q, "quiz__500001");

  check("Same student sees the same order on every render (resume-safe)",
    eq(a1.map((o) => o.key), a2.map((o) => o.key)));
  check("Every option survives the shuffle",
    eq([...a1.map((o) => o.key)].sort(), ["A", "B", "C", "D"]));
  check("Displayed labels are always A, B, C, D in position order",
    eq(a1.map((o) => o.label), ["A", "B", "C", "D"]));
  check("Each option keeps its ORIGINAL key, so grading is unaffected",
    a1.every((o) => q.options.find((x) => x.key === o.key).text === o.text));

  // Across many students the order must actually vary.
  const orders = new Set();
  for (let i = 0; i < 40; i++) {
    orders.add(displayOptions(q, `quiz__50${i}`).map((o) => o.key).join(""));
  }
  check("Different students get different option orders", orders.size > 5,
    `only ${orders.size} distinct orders in 40 students`);

  const fixedQ = normalizeQuestions({
    questions: [{
      id: 6, question: "Numeric?", shuffleOptions: false,
      options: { A: "1", B: "3", C: "9", D: "18" }, correct_answer: "D",
    }],
  })[0];
  check("shuffleOptions:false keeps the authored order (numeric/ordinal answers)",
    eq(displayOptions(fixedQ, "quiz__500001").map((o) => o.key), ["A", "B", "C", "D"]));
  check("seededShuffle is deterministic for a given seed",
    eq(seededShuffle([1, 2, 3, 4, 5], "x"), seededShuffle([1, 2, 3, 4, 5], "x")));
  check("seededShuffle does not mutate its input",
    eq((() => { const src = [1, 2, 3]; seededShuffle(src, "s"); return src; })(), [1, 2, 3]));
}

// --- summary --------------------------------------------------------------
const s = document.getElementById("summary");
s.className = "notice " + (fail === 0 ? "ok" : "err");
s.innerHTML = fail === 0
  ? `<b>All ${pass} checks passed.</b> The import, display, roster and proctoring checks passed. Run the Python tests for the server.`
  : `<b>${fail} check(s) failed</b> out of ${pass + fail}. Do not run the quiz until these are fixed.`;
