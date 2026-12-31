import { api } from "./api.js";
import { bindResponseControls, displayOptions, fmtTime } from "./common.js";
import { createProctor, goFullscreen, exitFullscreen } from "./proctor.js";

const $ = (id) => document.getElementById(id);
const pendingKey = "classroomQuiz.pending";
let quiz, attempt, serverOffset, lastContact;
let disconnected = false;
const CONTACT_LIMIT_MS = 30000;
let gateTimer, clockTimer, heartbeat, saveTimer, proctor;

// The server decides when to admit, accept answers and close an attempt. The
// monotonic clock is just for displaying the countdown between responses.
const remaining = (until) => Math.max(0, Math.ceil((until - serverOffset - performance.now()) / 1000));
function sync(state) {
  lastContact = performance.now();
  serverOffset = state.now - lastContact;
  attempt = state.attempt;
}

function show(view) {
  for (const section of $("mainWrap").children) {
    section.classList.toggle("hidden", section.id !== view + "View");
  }
}

function warn(id, message) {
  $(id).textContent = message;
  $(id).classList.toggle("hidden", !message);
}

async function loadQuizzes() {
  $("startBtn").disabled = $("refreshBtn").disabled = true;
  try {
    const { quizzes } = await api("/api/quizzes");
    const select = $("quizSelect");
    const previous = select.value;
    select.replaceChildren(...quizzes.map(q =>
      new Option(q.title + " · " + q.id.slice(-6) + (q.entryLocked ? " · Entry locked" : ""), q.id)));
    if (!quizzes.length) select.add(new Option("No quizzes are open", ""));
    if (quizzes.some(q => q.id === previous)) select.value = previous;
    $("startBtn").disabled = !quizzes.length;
    warn("loginMsg", "");
    show("login");
  } catch {
    $("serverMsg").textContent = "Could not reach the classroom quiz server. Check the address and connection.";
    show("server");
  } finally {
    $("refreshBtn").disabled = false;
  }
}

async function init() {
  // The local service only serves the student entry point at its root.
  // Never request an API from the static portal's origin.
  if (!["/", "/index.html"].includes(location.pathname) || location.hostname.endsWith(".github.io")) return;
  if (location.protocol !== "https:" && !["127.0.0.1", "localhost"].includes(location.hostname)) return;
  $("portalLink").classList.add("hidden");
  $("joinSteps").classList.add("hidden");
  $("retryConnection").classList.remove("hidden");
  try {
    ready(await api("/api/state"));
  } catch (err) {
    if (err.status === 401) return loadQuizzes();
    $("serverMsg").textContent = "Could not restore a quiz session here. Check the address and connection.";
    show("server");
  }
}

async function join(event) {
  event.preventDefault();
  $("startBtn").disabled = $("refreshBtn").disabled = true;
  warn("loginMsg", "");
  try {
    ready(await api("/api/join", {
      quizId: $("quizSelect").value,
      name: $("name").value.trim(),
      sapId: $("sapId").value.trim(),
      code: $("code").value.trim().toUpperCase(),
    }));
  } catch (err) {
    // A lost response can still have set the cookie and spent the slip.
    const state = await api("/api/state").catch(() => null);
    if (state) ready(state);
    else warn("loginMsg", err.message + " If your code was already used, ask your instructor for a replacement.");
  } finally {
    $("code").value = "";
    $("startBtn").disabled = $("refreshBtn").disabled = false;
  }
}

function ready(state) {
  sync(state);
  quiz = state.quiz;
  $("whoami").textContent = attempt.name + " · " + attempt.sapId;
  if (attempt.status === "submitted") return result();

  const resuming = attempt.status === "in-progress";
  $("readyTitle").textContent = quiz.title;
  $("readyMeta").textContent = [
    quiz.totalQuestions + " questions", quiz.durationMinutes + " minutes",
    quiz.marksPerQuestion + " mark(s) each",
  ].join(" · ");
  $("scoringRules").textContent = "For “select all that apply”, choose every correct option and no others. " +
    (quiz.negativeMarks ? `Wrong or partial answers lose ${quiz.negativeMarks} mark(s). `
      : "Wrong or partial answers score zero. ") +
    "Blanks score zero. Use Clear response to leave a question blank.";
  $("readyInstructions").textContent = quiz.instructions;
  $("readyInstructions").classList.toggle("hidden", !quiz.instructions);
  for (const id of ["ruleMax", "switchMax", "proctorMax"]) $(id).textContent = quiz.maxViolations;
  $("agreement").classList.toggle("hidden", resuming);
  $("agree").checked = resuming;
  $("agree").disabled = !resuming;
  $("beginBtn").textContent = resuming ? "Resume in full screen" : "Start quiz in full screen";
  $("readGate").classList.toggle("hidden", !resuming && !quiz.readingMinutes);
  if (resuming) {
    $("gateLabel").textContent = "Quiz time remaining";
    $("readGateNote").textContent = "Your clock is running. Resume with the answers already saved.";
  }
  show("ready");
  clearInterval(gateTimer);
  gateTimer = setInterval(updateGate, 500);
  updateGate();
}

function updateGate() {
  const resuming = attempt.status === "in-progress";
  const left = remaining(resuming ? attempt.deadline : attempt.readyAt);
  $("readTimer").textContent = fmtTime(left);
  if (resuming && !left) {
    clearInterval(gateTimer);
    return init();
  }
  if (!resuming && !left) {
    clearInterval(gateTimer);
    $("readGate").classList.add("unlocked");
    $("readGateNote").textContent = "Tick the box below to start.";
    $("agree").disabled = false;
  }
  $("beginBtn").disabled = !$("agree").checked;
}

async function begin() {
  clearInterval(gateTimer);
  $("beginBtn").disabled = true;
  warn("fsWarn", "");
  if (!await goFullscreen()) {
    warn("fsWarn", "Full screen is required. Allow it in your browser, then try again.");
    $("beginBtn").disabled = false;
    if (attempt.status === "in-progress") gateTimer = setInterval(updateGate, 500);
    return;
  }
  try {
    const state = await api("/api/start", { attemptId: attempt._id });
    sync(state);
    quiz = state.quiz;
    if (attempt.status === "submitted") return result();
    enterQuiz();
  } catch (err) {
    exitFullscreen();
    if (err.status === 401 || err.status === 409) return conflict(err.status);
    warn("fsWarn", err.message + " Try again. If the quiz already started, its timer is still running.");
    $("beginBtn").disabled = false;
    if (attempt.status === "in-progress") gateTimer = setInterval(updateGate, 500);
  }
}

// Only the unconfirmed work for this tab is mirrored. No tickets, names,
// questions or authentication tokens go into browser storage.
let answers, events = [], submitting = false, stopped = false;
let outbox = null, busy = false, retryDelay = 0;

function clearPending() {
  try { sessionStorage.removeItem(pendingKey); } catch { /* Storage may be disabled. */ }
}

function pending() {
  try {
    const p = JSON.parse(sessionStorage.getItem(pendingKey));
    if (p?.id === attempt._id && p.generation === attempt.generation) return p;
  } catch { /* Fall back to the last server save. */ }
  return null;
}

function persist() {
  if (!outbox && !hasChanges()) return clearPending();
  try {
    sessionStorage.setItem(pendingKey, JSON.stringify({
      id: attempt._id, generation: attempt.generation, revision: attempt.revision,
      answers, events, submitting, outbox,
    }));
  } catch { /* Continue saving to the server if storage is full or disabled. */ }
}

function enterQuiz() {
  const p = pending();
  answers = attempt.answers;
  if (p) {
    // A save may have committed just before a refresh. Match its receipt
    // before replaying anything, including proctor events.
    const committed = p.outbox && p.outbox.requestId === attempt.lastRequestId;
    if (p.revision !== attempt.revision && !committed) return conflict(409);
    answers = p.answers;
    events = committed ? p.events.slice(p.outbox.events.length) : p.events;
    outbox = committed ? null : p.outbox;
    submitting = p.submitting;
    persist();
  }
  if (submitting || !remaining(attempt.deadline)) return submit();

  $("quizViewTitle").textContent = quiz.title;
  $("extraChip").classList.toggle("hidden", !attempt.extraMinutes);
  $("extraChip").textContent = "+" + attempt.extraMinutes + " min granted";
  renderQuestions();
  show("quiz");
  enableProctor();
  clockTimer = setInterval(tick, 500);
  heartbeat = setInterval(() => { if (!busy && !retryDelay) save(); }, 15000);
  tick();
  if (outbox || hasChanges()) scheduleSave();
  else paintSave();
}

function renderQuestions() {
  const byId = new Map(quiz.questions.map(q => [q.id, q]));
  $("questions").replaceChildren();
  $("dots").replaceChildren();
  attempt.order.forEach((qid, i) => {
    const q = byId.get(qid);
    const card = document.createElement("div");
    card.className = "card q-block";
    const number = document.createElement("div");
    number.className = "q-num";
    number.textContent = "QUESTION " + (i + 1) + " OF " + attempt.order.length +
      (q.multi ? " · select all that apply" : "");
    const text = document.createElement("div");
    text.className = "q-text";
    text.id = "question-" + i;
    text.textContent = q.question;
    card.setAttribute("role", "group");
    card.setAttribute("aria-labelledby", text.id);
    card.append(number, text);

    const dot = document.createElement("button");
    dot.className = "dot";
    dot.textContent = i + 1;
    dot.onclick = () => card.scrollIntoView({ behavior: "smooth", block: "center" });
    $("dots").append(dot);

    for (const option of displayOptions(q, attempt._id)) {
      const label = document.createElement("label");
      label.className = "opt";
      const input = document.createElement("input");
      input.type = q.multi ? "checkbox" : "radio";
      input.name = "q_" + i;
      input.value = option.key;
      input.checked = !!answers[qid]?.includes(option.key);
      const caption = document.createElement("span");
      const letter = document.createElement("span");
      letter.className = "key";
      letter.textContent = option.label + ". ";
      caption.append(letter, option.text);
      label.append(input, caption);
      card.append(label);
    }
    bindResponseControls(card, dot, i + 1, (selection) => {
      // Replace instead of mutating any snapshot currently on the wire.
      answers = { ...answers, [qid]: selection };
      scheduleSave();
    });
    $("questions").append(card);
  });
}

function tick() {
  const left = remaining(attempt.deadline);
  $("timer").textContent = $("proctorTimer").textContent = fmtTime(left);
  $("timer").classList.toggle("low", left <= 60);
  if (!left) return submit();
  // Give brief Wi-Fi glitches time to recover. Beyond two heartbeats the
  // ordinary UI is unavailable until the server confirms a save again.
  if (!disconnected && performance.now() - lastContact >= CONTACT_LIMIT_MS) {
    disconnected = true;
    $("resumeBtn").disabled = true;
    cover("Classroom connection lost. Stay on this page and tell your instructor. Reconnecting…");
  }
}

function enableProctor() {
  const wm = document.createElement("div");
  wm.className = "wm";
  wm.textContent = attempt.sapId + " · " + attempt.name;
  document.body.append(wm);

  const record = (count, kind, remaining) => {
    events = [...events, kind];
    $("switchCount").textContent = count;
    if (count >= quiz.maxViolations) return submit();
    cover("You left the quiz window (" + kind + "). " + remaining +
      " more violation(s) will end the attempt.");
    scheduleSave();
  };
  proctor = createProctor({
    maxViolations: quiz.maxViolations, now: () => performance.now(),
    onViolation: record, onLimit: record,
  });
  proctor.count = attempt.violations + events.length;
  $("switchCount").textContent = proctor.count;
  proctor.attach();
  // Even an exit within the debounce window must cover the paper.
  document.addEventListener("fullscreenchange", checkFullscreen);
  window.addEventListener("blur", checkFocus);
  checkFullscreen();
}

function checkFocus() {
  if (!$("mainWrap").inert) cover("Return to this window to continue your quiz.");
}

function checkFullscreen() {
  if (!document.fullscreenElement && !$("mainWrap").inert) cover("The quiz requires full screen.");
}

function cover(message) {
  $("confirmDialog").close();
  $("mainWrap").inert = true;
  document.body.classList.add("screen-hidden");
  $("proctorBody").textContent = message;
  $("proctorCount").textContent = proctor.count;
  $("proctorOverlay").classList.remove("hidden");
  $("resumeBtn").focus();
}

function uncover() {
  $("mainWrap").inert = false;
  document.body.classList.remove("screen-hidden");
  $("proctorOverlay").classList.add("hidden");
}

function stopPaper() {
  clearInterval(clockTimer);
  clearInterval(heartbeat);
  clearInterval(gateTimer);
  clearTimeout(saveTimer);
  proctor?.detach();
  document.removeEventListener("fullscreenchange", checkFullscreen);
  window.removeEventListener("blur", checkFocus);
  $("confirmDialog").close();
  uncover();
  $("questions").replaceChildren();
  $("dots").replaceChildren();
  document.querySelector(".wm")?.remove();
  $("netChip").classList.add("hidden");
  exitFullscreen();
}

// Saves run serially. A retry always sends the exact original request ID and
// revision. Later edits remain queued until that snapshot is acknowledged.
function sameAnswers(a, b) {
  const ids = new Set([...Object.keys(a), ...Object.keys(b)]);
  return [...ids].every(id => {
    const left = a[id] || [], right = b[id] || [];
    return left.length === right.length && left.every(k => right.includes(k));
  });
}

function hasChanges() {
  return submitting || events.length > 0 || !sameAnswers(answers, attempt.answers);
}

function paintSave() {
  const saved = !outbox && !hasChanges();
  const message = retryDelay ? "Save unconfirmed. Reconnecting…"
    : saved ? "Saved on server" : "Saving…";
  $("savedChip").textContent = $("proctorStatus").textContent = message;
  $("savedChip").style.color = saved ? "var(--good)" : "var(--warn)";
  $("netChip").classList.toggle("hidden", !retryDelay || submitting);
  $("netChip").textContent = message;
}

function scheduleSave() {
  persist();
  paintSave();
  if (busy || retryDelay) return;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(save, 150);
}

async function save() {
  if (busy || stopped) return;
  clearTimeout(saveTimer);
  busy = true;
  $("retryBtn").disabled = true;
  outbox ??= {
    attemptId: attempt._id, revision: attempt.revision,
    requestId: Array.from(crypto.getRandomValues(new Uint8Array(16)),
      byte => byte.toString(16).padStart(2, "0")).join(""),
    answers, events, submit: submitting,
  };
  persist();
  try {
    const state = await api("/api/save", outbox);
    sync(state);
    if (attempt.status === "submitted") return result();
    if (disconnected) {
      disconnected = false;
      $("resumeBtn").disabled = false;
      $("proctorBody").textContent = "Classroom connection restored. Return to the quiz to continue.";
    }
    events = events.slice(outbox.events.length);
    outbox = null;
    retryDelay = 0;
    persist();
  } catch (err) {
    if (err.status >= 400 && err.status < 500 && err.status !== 429) return conflict(err.status);
    retryDelay = Math.min(8000, retryDelay ? retryDelay * 2 : 1000);
    if (submitting) $("rescueMessage").textContent =
      "Submission is unconfirmed. Keep this tab open and tell your instructor. Retrying automatically.";
  } finally {
    busy = false;
    $("retryBtn").disabled = false;
  }
  paintSave();
  if (outbox || hasChanges()) saveTimer = setTimeout(save, retryDelay);
}

function confirmSubmission() {
  const left = attempt.order.filter(id => !answers[id]?.length).length;
  $("confirmSummary").textContent = left ? "You have " + left + " unanswered question(s)." :
    "You have answered all the questions.";
  $("confirmDialog").showModal();
}

function submit() {
  submitting = true;
  stopPaper();
  persist();
  $("rescueMessage").textContent = "Keep this tab open until your receipt appears.";
  show("rescue");
  save();
}

function conflict(status) {
  stopped = true;
  stopPaper();
  $("rescueTitle").textContent = status === 401 ? "Session ended" : "Save interrupted";
  $("rescueMessage").textContent = status === 401
    ? "Ask your instructor for a replacement code. Only answers already saved on the server will carry over."
    : "The server could not accept this version. Close any other quiz tabs. Reloading the saved version will discard unconfirmed edits from this tab. Tell your instructor before continuing.";
  $("retryBtn").textContent = status === 401 ? "Return to sign-in" : "Reload saved version";
  $("retryBtn").onclick = () => { clearPending(); location.reload(); };
  show("rescue");
}

function result() {
  stopped = true;
  stopPaper();
  const local = answers || pending()?.answers;
  const missedChanges = local && !sameAnswers(local, attempt.answers);
  clearPending();
  const count = Object.values(attempt.answers).filter(a => a.length).length;
  const reasons = {
    manual: "Submitted by you", timeout: "Time expired", violations: "Violation limit reached",
    closed: "Quiz closed by your instructor", faculty: "Submitted by your instructor",
  };
  $("resultMeta").textContent = quiz.title + " · " + new Date(attempt.submittedAt).toLocaleString() +
    " · " + (reasons[attempt.submitReason] || "Recorded by the server");
  const unstarted = attempt.startedAt == null;
  $("resultTitle").textContent = unstarted ? "Attempt ended before you started" : "Submission confirmed";
  $("rAnswered").textContent = unstarted ? "–" : count + " / " + quiz.totalQuestions;
  $("rSwitches").textContent = attempt.violations;
  $("rReceipt").textContent = attempt.receipt;
  $("resultNotice").className = missedChanges || unstarted ? "notice warn" : "notice ok";
  $("resultNotice").textContent = unstarted
    ? "Your paper never opened. Keep this receipt and ask your instructor to review your attempt."
    : missedChanges
    ? "Some changes in this tab did not reach the server before submission. Tell your instructor now."
    : "Keep your receipt and sign out. Your instructor will release scores separately.";
  show("result");
}

$("loginForm").onsubmit = join;
$("refreshBtn").onclick = loadQuizzes;
$("agree").onchange = updateGate;
$("beginBtn").onclick = begin;
$("resumeBtn").onclick = async () => {
  if (disconnected) return;
  if (await goFullscreen() && !disconnected) uncover();
  else $("proctorBody").textContent = "Allow full screen in this browser and try again.";
};
$("submitBtn").onclick = $("submitBtn2").onclick = confirmSubmission;
$("cancelSubmit").onclick = () => $("confirmDialog").close();
$("confirmSubmit").onclick = submit;
$("retryBtn").onclick = save;
$("leaveBtn").onclick = async () => {
  $("leaveBtn").disabled = true;
  try {
    await api("/api/leave", { attemptId: attempt._id });
    location.reload();
  } catch (err) {
    warn("leaveMsg", err.message);
    $("leaveBtn").disabled = false;
  }
};
window.addEventListener("beforeunload", event => {
  if (!stopped && answers && (outbox || hasChanges())) {
    event.preventDefault();
    event.returnValue = "";
  }
});
// A normal reload fires visibilitychange after pagehide. Do not charge it
// as a tab switch when the student resumes the quiz in the same browser.
window.addEventListener("pagehide", () => proctor?.detach());
window.addEventListener("pageshow", e => { if (e.persisted) location.reload(); });
window.addEventListener("online", () => { if (retryDelay) save(); });
init();
