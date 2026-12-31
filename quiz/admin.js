import { api } from "./api.js";
import {
  normalizeQuestions, readMeta, parseRoster, displayOptions, STALE_MS, extraMinutes, rosterResults,
  sameSet, facultySnapshot,
} from "./common.js";

const $ = (id) => document.getElementById(id);
function msg(el, text, kind = "err") {
  el.innerHTML = text ? `<div class="notice ${kind}">${text}</div>` : "";
}

let qRows = [];
let saving = false;
let current = null;
let pollTimer;
let generation = 0;

async function checkSession() {
  // A publicly hosted copy of this page must never request credentials.
  if (location.pathname !== "/admin.html" || !["127.0.0.1", "localhost"].includes(location.hostname)) return;
  try {
    const session = await api("/api/admin/session");
    if (typeof session.authenticated !== "boolean") throw new Error("Unknown service.");
    $("offlineView").classList.add("hidden");
    if (session.authenticated) showDashboard(session);
    else {
      $("gateView").classList.remove("hidden");
      $("password").disabled = false;
      $("password").focus();
    }
  } catch (e) {
    msg($("serverMsg"), "Could not reach the local server. " + escapeHtml(e.message));
  }
}

$("signInForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const password = $("password").value;
  $("password").value = "";
  $("gateBtn").disabled = true;
  try {
    const session = await api("/api/admin/login", { password });
    showDashboard(session);
  } catch (e) {
    msg($("gateMsg"), "Sign-in failed. " + escapeHtml(e.message));
    $("password").focus();
  } finally {
    $("gateBtn").disabled = false;
  }
});

$("signOutBtn").addEventListener("click", async () => {
  try {
    await api("/api/admin/logout", {});
    location.reload();
  } catch (e) {
    if (e.status === 401) location.reload();
    else window.alert("Sign-out was not confirmed. Please retry. " + e.message);
  }
});

// A restored page may refer to an expired or signed-out faculty session.
window.addEventListener("pageshow", (event) => { if (event.persisted) location.reload(); });

function showDashboard(session) {
  $("gateView").classList.add("hidden");
  $("app").classList.remove("hidden");
  $("signOutBtn").classList.remove("hidden");
  $("studentUrl").textContent = session.studentUrl;
  $("localOnly").classList.toggle("hidden", !/^https?:\/\/(127\.0\.0\.1|localhost)(:|\/|$)/.test(session.studentUrl));
  $("newQuizBtn").addEventListener("click", () => {
    $("builder").open = true;
    $("builder").scrollIntoView();
    $("title").focus({ preventScroll: true });
  });
  $("jsonFile").addEventListener("change", onFile);
  $("rosterFile").addEventListener("change", onRosterFile);
  $("roster").addEventListener("input", onRosterInput);
  $("title").addEventListener("input", refreshSaveState);
  $("addQBtn").addEventListener("click", () => {
    addQuestionRow().querySelector(".f-q").focus();
    refreshSaveState();
  });
  $("saveQuizBtn").addEventListener("click", saveQuiz);
  $("monitorQuiz").addEventListener("change", () => selectQuiz());
  $("activeBtn").addEventListener("click", toggleActive);
  $("entryBtn").addEventListener("click", toggleEntry);
  $("ticketsBtn").addEventListener("click", downloadTickets);
  $("replaceBtn").addEventListener("click", () => rescue());
  $("reportBtn").addEventListener("click", () => downloadResults("html"));
  $("exportBtn").addEventListener("click", () => downloadResults("csv"));
  $("facultyBtn").addEventListener("click", () => downloadResults("faculty"));
  $("rows").addEventListener("click", onRowAction);
  $("hideCodeBtn").addEventListener("click", () => $("codeDialog").close());
  $("codeDialog").addEventListener("close", () => {
    $("replacementCode").textContent = "";
    $("codeFor").textContent = "";
  });
  addQuestionRow();
  refreshSaveState();
  loadQuizList();
}

// ---------------------------------------------------------------------------
// Question builder — every question is shown here for checking before it is
// saved, whether it was typed in or loaded from a JSON file.
// ---------------------------------------------------------------------------
const letter = (i) => String.fromCharCode(65 + i);

function addQuestionRow(q) {
  const row = document.createElement("div");
  row.className = "qbuild-row";
  row.innerHTML = `
    <div class="qnum"></div>
    <div class="qtext">
      <label>Question</label>
      <textarea class="f-q" rows="2" maxlength="20000" placeholder="e.g. In a 64K x 8 chip, each cell stores:">${escapeHtml(q?.question || "")}</textarea>
      <label style="margin-top:8px">Options — tick the correct one(s)</label>
      <div class="f-opts"></div>
      <button type="button" class="btn secondary xs f-addopt">+ Option</button>
      <label style="margin-top:8px">Explanation (faculty only — never sent to students)</label>
      <textarea class="f-expl" rows="2" maxlength="20000" placeholder="Why the correct option is correct — used in the post-quiz walkthrough.">${escapeHtml(q?.explanation || "")}</textarea>
    </div>
    <div class="qside">
      <label>Topic</label>
      <input type="text" class="f-topic" maxlength="500" value="${escapeHtml(q?.topic || "")}" placeholder="optional" />
      <label class="chk" title="Students tick every option they think is correct, instead of one">
        <input type="checkbox" class="f-multi" ${q?.multi ? "checked" : ""} /> select all that apply
      </label>
      <label class="chk" title="For options with a natural order: numbers, 'both of the above', scales">
        <input type="checkbox" class="f-fixed" ${q && q.shuffleOptions === false ? "checked" : ""} /> keep option order
      </label>
      <div class="qmove">
        <button type="button" class="btn secondary xs f-up" title="Move up">↑</button>
        <button type="button" class="btn secondary xs f-down" title="Move down">↓</button>
        <button type="button" class="btn secondary xs f-del">Remove</button>
      </div>
    </div>`;

  const opts = q?.options?.length ? q.options : [{}, {}, {}, {}];
  const correct = new Set((q?.correct || []).map(String));
  opts.forEach((o) => addOptionRow(row, o.text || "", correct.has(String(o.key))));

  row.querySelector(".f-addopt").addEventListener("click", () => {
    addOptionRow(row, "", false).querySelector(".o-text").focus();
    refreshSaveState();
  });
  row.querySelector(".f-del").addEventListener("click", () => {
    const text = row.querySelector(".f-q").value.trim();
    if (text && !window.confirm("Remove this question?")) return;
    qRows = qRows.filter((r) => r !== row);
    row.remove();
    renumber();
    refreshSaveState();
  });
  row.querySelector(".f-up").addEventListener("click", () => moveRow(row, -1));
  row.querySelector(".f-down").addEventListener("click", () => moveRow(row, 1));
  row.addEventListener("input", refreshSaveState);
  row.addEventListener("change", refreshSaveState);

  $("qbuild").appendChild(row);
  qRows.push(row);
  renumber();
  return row;
}

function addOptionRow(row, text, isCorrect) {
  const o = document.createElement("div");
  o.className = "opt-row";
  o.innerHTML = `
    <input type="checkbox" class="o-ok" title="Correct answer" ${isCorrect ? "checked" : ""} />
    <span class="o-key"></span>
    <input type="text" class="o-text" maxlength="10000" value="${escapeHtml(text)}" placeholder="Option text" />
    <button type="button" class="btn secondary xs o-del" title="Remove option">✕</button>`;
  o.querySelector(".o-del").addEventListener("click", () => {
    o.remove();
    relabel(row);
    refreshSaveState();
  });
  row.querySelector(".f-opts").appendChild(o);
  relabel(row);
  return o;
}

function relabel(row) {
  row.querySelectorAll(".opt-row .o-key").forEach((el, i) => { el.textContent = letter(i); });
}

function moveRow(row, dir) {
  const i = qRows.indexOf(row);
  const j = i + dir;
  if (j < 0 || j >= qRows.length) return;
  [qRows[i], qRows[j]] = [qRows[j], qRows[i]];
  qRows.forEach((r) => $("qbuild").appendChild(r));
  renumber();
  row.scrollIntoView({ block: "nearest" });
}

function renumber() {
  qRows.forEach((r, i) => { r.querySelector(".qnum").textContent = `Q${i + 1}`; });
}

// Reads the builder into normalized questions (the shape normalizeQuestions
// produces), plus a list of problems that would make the quiz unfair to grade.
// Options are re-keyed A, B, C… by position, so a question loaded from any of
// the supported JSON formats is saved in one consistent shape.
function readBuilder() {
  const questions = [];
  const problems = [];
  qRows.forEach((r, i) => {
    const text = r.querySelector(".f-q").value.trim();
    const opts = [...r.querySelectorAll(".opt-row")]
      .map((o) => ({ text: o.querySelector(".o-text").value.trim(), ok: o.querySelector(".o-ok").checked }))
      .filter((o) => o.text);
    r.classList.remove("bad");
    if (!text && !opts.length) return;              // an untouched blank row
    const options = opts.map((o, k) => ({ key: letter(k), text: o.text }));
    const correct = opts.map((o, k) => (o.ok ? letter(k) : null)).filter(Boolean);
    const n = `Q${i + 1}`;
    if (!text) problems.push(`${n} has no question text`);
    if (options.length < 2 || options.length > 26) problems.push(`${n} needs 2 to 26 options`);
    if (!correct.length) problems.push(`${n} has no correct option ticked`);
    if (!text || options.length < 2 || options.length > 26 || !correct.length) r.classList.add("bad");
    questions.push({
      id: String(questions.length + 1),
      question: text,
      explanation: r.querySelector(".f-expl").value.trim(),
      topic: r.querySelector(".f-topic").value.trim(),
      multi: r.querySelector(".f-multi").checked || correct.length > 1,
      shuffleOptions: !r.querySelector(".f-fixed").checked,
      options,
      correct,
    });
  });
  if (questions.length > 300) problems.push("Use up to 300 questions");
  return { questions, problems };
}

// ---- Questions JSON upload (fills the builder, for checking before saving) ----
function onFile(ev) {
  const file = ev.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onerror = () => msg($("createMsg"), "Could not read the questions file.");
  reader.onload = () => {
    try {
      const raw = JSON.parse(reader.result);
      const questions = normalizeQuestions(raw);
      if (!questions.length) throw new Error("no questions found in that file");
      if (questions.length > 300 || questions.some((q) => q.options.length > 26)) {
        throw new Error("use up to 300 questions with at most 26 options each");
      }
      const hasWork = qRows.some((r) => r.querySelector(".f-q").value.trim());
      if (hasWork && !window.confirm(
        "Replace the questions currently in the form with the ones from this file?")) {
        $("jsonFile").value = "";
        return;
      }

      $("qbuild").innerHTML = "";
      qRows = [];
      questions.forEach((q) => {
        if (q.question === "(no question text)") q.question = "";
        addQuestionRow(q);
      });

      const meta = readMeta(raw);
      if (!$("title").value.trim()) {
        $("title").value = meta.assessment || meta.course || file.name.replace(/\.json$/i, "");
      }
      if (meta.instructions && !$("instructions").value.trim()) {
        $("instructions").value = meta.instructions;
      }
      const { problems } = readBuilder();
      msg($("createMsg"),
        `Loaded <b>${questions.length}</b> question(s)` +
        (meta.course ? ` · ${escapeHtml(meta.course)}` : "") +
        `. Check them below, edit anything, then save.` +
        (problems.length ? ` <b>${problems.length} problem(s) are highlighted.</b>` : ""),
        problems.length ? "warn" : "ok");
    } catch (e) {
      msg($("createMsg"), "Could not read that file: " + escapeHtml(e.message));
    }
    refreshSaveState();
  };
  reader.readAsText(file);
}

// ---- Roster ----
function onRosterFile(ev) {
  const file = ev.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onerror = () => msg($("createMsg"), "Could not read the roster file.");
  reader.onload = () => {
    $("roster").value = String(reader.result);
    onRosterInput();
  };
  reader.readAsText(file);
}

function onRosterInput() {
  const ids = parseRoster($("roster").value);
  $("rosterInfo").textContent = validRoster(ids)
    ? `${ids.length} unique SAP ID(s). Check the count against your roster before saving.`
    : "Use 1–2,000 IDs, each with up to 40 letters (A–Z), digits, hyphens or underscores.";
  refreshSaveState();
}

function validRoster(ids) {
  return ids.length > 0 && ids.length <= 2000 && ids.every((id) => /^[A-Za-z0-9_-]{1,40}$/.test(id));
}

function refreshSaveState() {
  const { questions, problems } = readBuilder();
  const hasRoster = validRoster(parseRoster($("roster").value));
  $("qTotals").innerHTML = !questions.length
    ? "No questions written yet."
    : `${questions.length} question(s)` + (problems.length
      ? ` · <span style="color:var(--bad)">⚠ ${escapeHtml(problems.slice(0, 3).join("; "))}` +
        `${problems.length > 3 ? ` and ${problems.length - 3} more` : ""}</span>`
      : " · ready");
  $("saveQuizBtn").disabled = saving || $("monitor").inert || !(questions.length && !problems.length && hasRoster);
}

// ---- Save a new quiz, including its private key and roster, in a single request ----
const quizzesUrl = "/api/admin/quizzes";
const quizUrl = (id) => quizzesUrl + "/" + encodeURIComponent(id);

async function saveQuiz() {
  if (saving || $("monitor").inert) return;
  for (const field of $("builder").querySelectorAll("input, textarea")) {
    if (!field.reportValidity()) return;
  }
  const { questions, problems } = readBuilder();
  const roster = parseRoster($("roster").value);
  const title = $("title").value.trim();
  if (!title || !questions.length || problems.length || !validRoster(roster)) {
    msg($("createMsg"), "Check the title, questions and roster before saving.");
    return;
  }
  const newQuiz = {
    title, questions, roster,
    instructions: $("instructions").value.trim(),
    durationMinutes: $("duration").valueAsNumber,
    marksPerQuestion: $("marks").valueAsNumber,
    negativeMarks: $("negative").valueAsNumber,
    maxViolations: $("maxViolations").valueAsNumber,
    readingMinutes: $("readingMinutes").valueAsNumber,
    active: $("active").value === "true",
    shuffle: $("shuffle").value === "true",
  };
  if (new Blob([JSON.stringify(newQuiz)]).size > 4 * 1024 * 1024) {
    msg($("createMsg"), "The quiz exceeds the 4 MiB request limit. Reduce the paper or roster.");
    $("builder").scrollIntoView();
    return;
  }

  saving = true;
  $("saveQuizBtn").disabled = true;
  $("builder").inert = $("monitor").inert = true;
  try {
    const { id } = await api(quizzesUrl, newQuiz);
    $("builder").open = false;
    $("jsonFile").value = "";
    $("active").value = "false";
    msg($("createMsg"), "");
    $("monitor").scrollIntoView();
    await loadQuizList(id);
    msg($("monitorMsg"),
      `Saved <b>${escapeHtml(title)}</b> for ${roster.length} students. ` +
      (newQuiz.active ? "The quiz is open." : "The quiz is a draft.") +
      " Download the admission slips and distribute them privately.", "ok");
  } catch (e) {
    msg($("createMsg"), "Save not confirmed. " + escapeHtml(e.message) +
      " Check the list before trying again.");
    $("builder").scrollIntoView();
    await loadQuizList();
  } finally {
    saving = false;
    $("builder").inert = $("monitor").inert = false;
    refreshSaveState();
  }
}

// ---- Live monitor ----
function quizLabel(quiz) {
  return `${quiz.title} · ${quiz.entryLocked ? "ENTRY LOCKED" : quiz.active ? "OPEN" : "closed / draft"} · ${fmtDate(quiz.createdAt)} · ${quiz.id.slice(-6)}`;
}

async function loadQuizList(selectId) {
  const sel = $("monitorQuiz");
  const request = ++generation;
  clearTimeout(pollTimer);
  try {
    const { quizzes } = await api(quizzesUrl);
    if (request !== generation) return;
    sel.replaceChildren(...quizzes.map((q) => new Option(quizLabel(q), q.id)));
    if (!quizzes.length) {
      sel.add(new Option("No quizzes yet", ""));
      $("builder").open = true;
    }
    if (selectId) sel.value = selectId;
    selectQuiz();
  } catch (e) {
    if (request !== generation) return;
    if (e.status === 401) return location.reload();
    msg($("connectionMsg"), "Cannot load the quiz list. Retrying… " + escapeHtml(e.message));
    pollTimer = setTimeout(() => loadQuizList(selectId), 5000);
  }
}

function selectQuiz() {
  current = null;
  $("monitorDetail").classList.add("hidden");
  msg($("monitorMsg"), "");
  msg($("connectionMsg"), "");
  refreshMonitor();
}

// Every selection change and action invalidates older poll responses. Schedule
// the next poll only after this one has settled, even on slow connections.
async function refreshMonitor() {
  clearTimeout(pollTimer);
  const request = ++generation;
  const id = $("monitorQuiz").value;
  if (!id) return;
  try {
    const result = await api(quizUrl(id));
    if (request !== generation) return;
    const { quiz, now } = result;
    current = result;
    $("monitorQuiz").selectedOptions[0].textContent = quizLabel(quiz);
    $("entryBtn").classList.toggle("hidden", !quiz.active);
    $("entryBtn").textContent = quiz.entryLocked ? "Unlock entry" : "Lock entry";
    $("activeBtn").textContent = quiz.active ? "Close quiz" : "Open quiz";
    $("activeBtn").classList.toggle("danger", quiz.active);
    $("replaceBtn").disabled = !quiz.active;
    $("syncInfo").textContent = `${quiz.questions.length} questions · ${quiz.durationMinutes} min · ` +
      `Updated ${new Date(now).toLocaleTimeString()} · Refreshes every 5 seconds`;
    renderRows(rosterResults(result), now, quiz);
    $("monitorDetail").classList.remove("hidden");
    msg($("connectionMsg"), "");
  } catch (e) {
    if (request !== generation) return;
    if (e.status === 401) return location.reload();
    msg($("connectionMsg"), "Live data unavailable. The monitor may be out of date. Retrying… " +
      escapeHtml(e.message));
  } finally {
    if (request === generation) pollTimer = setTimeout(refreshMonitor, 5000);
  }
}

function isStale(row, now) {
  return row.status === "in-progress" && row.lastSeenAt && now - row.lastSeenAt > STALE_MS;
}

function renderRows(results, nowMs, quiz) {
  const { joined: rows, all, unjoined, neverStarted, active, submitted, average } = results;
  if (!rows.length) {
    $("rows").innerHTML = `<tr><td colspan="11" class="muted">No students have joined yet.</td></tr>`;
  } else {
    $("rows").innerHTML = rows.map((r) => {
      const unstarted = r.status === "never-started";
      const done = unstarted || r.status === "submitted";
      const reading = r.status === "reading";
      const v = r.violations || 0;
      const stale = isStale(r, nowMs);
      const extra = extraMinutes(r);
      const statusPill = unstarted ? `<span class="pill live">Never started</span>` : done
        ? `<span class="pill done">Submitted${r.submitReason ? ` (${escapeHtml(r.submitReason || "auto")})` : ""}</span>`
        : `<span class="pill live">${reading ? "Reading" : "In progress"}</span>`;
      const answered = Object.values(r.answers || {}).filter((a) => a && a.length).length;
      const log = r.violationLog || [];
      const last = log.length ? log[log.length - 1] : null;
      // A granted resume the student has not picked up yet.
      const waiting = !done && r.resumeAllowed === true;
      const livePill = done || reading ? "–"
        : waiting ? `<span class="pill warnpill">resume open</span>`
          : stale ? `<span class="pill flag">stale</span>`
            : `<span class="pill done">live</span>`;
      return `<tr>
        <td>${escapeHtml(r.name || "")}</td>
        <td class="mono">${escapeHtml(r.sapId || "")}</td>
        <td>${statusPill}${extra ? ` <span class="pill warnpill" title="Extra time granted">+${extra} min</span>` : ""}</td>
        <td class="right-align"><span class="pill ${v > 0 ? "flag" : ""}">${v}</span></td>
        <td class="muted" style="font-size:.82rem">${last ? `${escapeHtml(last.kind || "")} · ${fmtDate(last.at)}` : "–"}</td>
        <td class="right-align">${r.startedAt == null ? "–" : `${answered}/${quiz.questions.length}`}</td>
        <td class="right-align">${r.score == null ? "–" : `<b>${r.score}</b> / ${r.maxScore}`}</td>
        <td>${fmtDate(r.startedAt)}</td>
        <td>${fmtDate(r.submittedAt)}</td>
        <td>${livePill}</td>
        <td class="row-actions">
          ${quiz.active ? `<button class="btn secondary xs" data-act="resume" data-id="${escapeHtml(r._id)}">${done ? "Reopen" : "Replace code"}</button>` : "–"}
          ${done || !quiz.active ? "" : `<button class="btn secondary xs" data-act="submit" data-id="${escapeHtml(r._id)}">Force submit</button>`}
        </td>
      </tr>`;
    }).join("");
  }

  const stale = rows.filter((r) => isStale(r, nowMs)).length;
  $("sTotal").textContent = `${rows.length} / ${all.length}`;
  $("sUnjoined").textContent = unjoined.length;
  $("unjoinedDetails").classList.toggle("hidden", !unjoined.length);
  const ids = unjoined.join(", ");
  if ($("unjoinedIds").textContent !== ids) $("unjoinedIds").textContent = ids;
  $("sNeverStarted").textContent = neverStarted;
  $("reviewNotice").classList.toggle("hidden", !neverStarted);
  $("sLive").textContent = active;
  $("sDone").textContent = submitted;
  $("sAvg").textContent = average;
  $("sFlag").textContent = rows.filter((r) => (r.violations || 0) > 0).length;
  $("sStale").textContent = stale;
}

// Keep actions tied to the selected quiz. Do not retry a write automatically.
// The server could have accepted it even if its response never arrived.
async function runAction(action) {
  if (!current || $("monitor").inert) return;
  $("monitor").inert = true;
  $("saveQuizBtn").disabled = true;
  clearTimeout(pollTimer);
  ++generation;
  msg($("monitorMsg"), "");
  try {
    await action(quizUrl(current.quiz.id), current.quiz);
  } catch (e) {
    if (e.status === 401) return location.reload();
    msg($("monitorMsg"), "Action not confirmed. " + escapeHtml(e.message) +
      " Check the monitor before trying again.");
    $("monitor").scrollIntoView();
  } finally {
    await refreshMonitor();
    $("monitor").inert = false;
    refreshSaveState();
  }
}

function toggleEntry() {
  runAction(async (url, quiz) => {
    const locked = !quiz.entryLocked;
    const prompt = locked
      ? "Stop new admissions? Students already signed in can start, resume and submit."
      : "Allow students to join with unused admission slips again?";
    if (!window.confirm(prompt)) return;
    await api(url + "/entry", { locked });
    msg($("monitorMsg"), locked ? "Entry locked. Current attempts continue."
      : "Entry unlocked. Unused slips are valid again.", "ok");
  });
}

function toggleActive() {
  runAction(async (url, quiz) => {
    const prompt = quiz.active
      ? `Close "${quiz.title}" now? This immediately grades saved answers. Anyone still reading will be marked “Never started” and excluded from the average.`
      : `Open "${quiz.title}" for rostered students with a valid code? Previously submitted attempts will stay closed.`;
    if (!window.confirm(prompt)) return;
    await api(url + "/active", { active: !quiz.active });
    msg($("monitorMsg"), quiz.active ? "Quiz closed. Review the roster before recording marks."
      : "Quiz open. Give each student their own admission slip.", "ok");
  });
}

function onRowAction(event) {
  const button = event.target.closest("button[data-act]");
  if (!button) return;
  const row = current.rows.find((r) => r._id === button.dataset.id);
  if (!row) return;
  if (button.dataset.act === "resume") return rescue(row.sapId);

  runAction(async (url) => {
    const action = row.startedAt == null ? "End reading and record “Never started”" : "Submit and grade saved answers";
    if (!window.confirm(`${action} for ${row.name} (${row.sapId}) now? This ends their attempt.`)) return;
    await api(url + "/submit", { sapId: row.sapId });
    msg($("monitorMsg"), `Ended the attempt for ${escapeHtml(row.sapId)}. Check its status below.`, "ok");
  });
}

function rescue(id) {
  const sapId = id || window.prompt("Enter the SAP ID from the student's identity card.")?.trim();
  if (!sapId) return;
  runAction(async (url, quiz) => {
    // Refresh before asking for approval, especially for a manually entered ID.
    const { rows, now } = await api(url);
    const row = rows.find((r) => r.sapId === sapId);
    const who = row ? `${row.name} (${sapId})` : sapId;
    const warning = row?.status === "submitted"
      ? "This will REOPEN a submitted attempt and clear its score until it is submitted again. "
      : "";
    if (!window.confirm(`Issue a new code for ${who} on "${quiz.title}"?\n\n${warning}` +
      "This revokes the previous code and browser session. Saved answers and violation history remain. " +
      "Verify the student's ID and turn off projection first.")) return;

    let minutes = 0;
    if (row?.startedAt) {
      const remaining = Math.ceil((row.deadline - now) / 60000);
      const reply = window.prompt(
        `Add how many minutes to the current deadline for ${who}?\n` +
        `Deadline ${fmtDate(row.deadline)}. ${extraMinutes(row)} extra minutes already granted.\n` +
        "Enter an additional 0 to 180 whole minutes.", String(remaining <= 0 ? 1 - remaining : 0));
      if (reply === null) return;
      if (!/^\d{1,3}$/.test(reply.trim()) || Number(reply) > 180) {
        throw new Error("Enter 0 to 180 whole minutes.");
      }
      minutes = Number(reply);
    }

    const { code } = await api(url + "/rescue", { sapId, extraMinutes: minutes });
    $("codeFor").textContent = `${quiz.title} · ${who} · +${minutes} min`;
    $("replacementCode").textContent = code;
    $("codeDialog").showModal();
  });
}

function downloadTickets() {
  runAction(async (url, quiz) => {
    const { tickets } = await api(url + "/tickets");
    if (!tickets.length) return msg($("monitorMsg"), "All codes have been claimed.", "warn");
    const slips = tickets.map(({ sapId, code }) =>
      `<article><b>${escapeHtml(quiz.title)} · ${escapeHtml(quiz.id.slice(-6))}</b><br>SAP ID &nbsp; ${escapeHtml(sapId)}` +
      `<p>Single-use code &nbsp; <strong>${escapeHtml(code)}</strong></p>` +
      `<small>Keep this code private. Use the address your instructor gives you in class.</small></article>`
    ).join("");
    const html = `<!doctype html><html lang="en"><meta charset="utf-8">
      <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
      <title>Private admission slips</title>
      <style>
        body{font:11pt/1.4 system-ui,sans-serif;margin:0}
        article{display:inline-block;vertical-align:top;box-sizing:border-box;
          width:50%;border:1px dashed #555;break-inside:avoid;padding:5mm;overflow-wrap:anywhere}
        p{margin:2mm 0}strong{font:700 14pt monospace;letter-spacing:1pt}
        small{font-size:9pt}
      </style><body>${slips}</body></html>`;
    download(html, `quiz_tickets_${quiz.id}.html`, "text/html;charset=utf-8");
    msg($("monitorMsg"), `Downloaded ${tickets.length} unclaimed slip(s). Open the file privately, ` +
      "print it, cut along the dashed lines and securely delete the file after use. Never project it.", "warn");
  });
}

function downloadResults(format) {
  runAction(async (url) => {
    const result = await api(url);
    const { quiz } = result;
    if (format === "faculty") {
      const snapshot = facultySnapshot(result);
      download(JSON.stringify(snapshot), `quiz_faculty_${quiz.id}.json`, "application/json");
      msg($("monitorMsg"), "Import the private JSON file in the faculty dashboard. It contains names, SAP IDs, participation and item marks. " +
        (quiz.active ? "The quiz is open. Export it again after closing." : "Keep this file outside the public portal."), "warn");
      return;
    }
    const results = rosterResults(result);
    if (format === "csv") {
      exportCsv(quiz.id, results.all);
      msg($("monitorMsg"), "Downloaded the full roster. Only students who started and submitted have scores.", "ok");
      return;
    }
    const html = buildAttemptsReport({ quizId: quiz.id, quiz, questions: quiz.questions, results });
    download(html, `quiz_attempts_${quiz.id}.html`, "text/html;charset=utf-8");
    msg($("monitorMsg"), "Downloaded the answer sheets with the answer key. Keep this file private.", "warn");
  });
}

function buildAttemptsReport({ quizId, quiz, questions, results }) {
  const { all: rows, submitted, joined, unjoined, neverStarted, average } = results;
  const marks = quiz.marksPerQuestion || 1;
  const neg = quiz.negativeMarks || 0;
  const byId = Object.fromEntries(questions.map((q) => [q.id, q]));

  // ---- per student ----
  const sheets = rows.map((r, idx) => {
    if (r.startedAt == null) return null;
    const answers = r.answers || {};
    const order = (r.order && r.order.length) ? r.order : questions.map((q) => q.id);
    const answered = Object.values(answers).filter((a) => a && a.length).length;
    const items = order.map((qid, i) => {
      const q = byId[qid];
      if (!q) return "";
      const sel = answers[qid] || [];
      const ok = sameSet(sel, q.correct || []);
      // Show the options in the order THIS student saw them, so "option B" in
      // the file means what it meant on their screen.
      const opts = displayOptions(q, r._id).map((o) => {
        const picked = sel.includes(o.key);
        const right = (q.correct || []).includes(o.key);
        const cls = [picked ? "picked" : "", right ? "right" : ""].filter(Boolean).join(" ");
        const tag = picked && right ? "✓ chosen"
          : picked ? "✗ chosen"
            : right ? "correct answer" : "";
        return `<li class="${cls}"><b>${escapeHtml(o.label)}.</b> ${escapeHtml(o.text)}` +
          (tag ? ` <span class="tag">${tag}</span>` : "") + `</li>`;
      }).join("");
      const verdict = !sel.length ? `<span class="v skip">not answered</span>`
          : ok ? `<span class="v ok">correct</span>` : `<span class="v bad">wrong</span>`;
      const why = q.explanation;
      return `<div class="q">
        <div class="qh"><span class="qn">Q${i + 1}</span>${verdict}</div>
        <div class="qt">${escapeHtml(q.question)}${q.multi ? ` <span class="tag">select all that apply</span>` : ""}</div>
        <ul class="opts">${opts}</ul>
        ${why ? `<div class="why"><b>Why:</b> ${escapeHtml(why)}</div>` : ""}
      </div>`;
    }).join("");

    const head = `<div class="shead">
        <div>
          <h2>${escapeHtml(r.name || "(no name)")}</h2>
          <div class="meta mono">${escapeHtml(r.sapId || "")}</div>
        </div>
        <div class="score">${r.score == null ? "Pending" : `${r.score} / ${r.maxScore}`}
          <div class="meta">${answered} of ${questions.length} answered${r.score == null ? "" : ` · ${r.correctCount} correct`}</div>
        </div>
      </div>
      <div class="meta srow">
        Status: <b>${escapeHtml(r.status || "?")}</b>${r.submitReason ? ` (${escapeHtml(r.submitReason || "auto")})` : ""}
        · Violations: <b>${r.violations || 0}</b>
        ${r.receipt ? `· Receipt <span class="mono">${escapeHtml(r.receipt)}</span>` : ""}
        · Started ${escapeHtml(fmtDate(r.startedAt) || "–")}
        · Submitted ${escapeHtml(fmtDate(r.submittedAt) || "–")}
        ${extraMinutes(r) ? `· <b>+${extraMinutes(r)} min granted</b>` : ""}
      </div>`;

    return { anchor: `s${idx}`, name: r.name || r.sapId || "(no name)", html:
      `<section class="sheet" id="s${idx}">${head}${items || `<p class="meta">No answers recorded.</p>`}</section>` };
  }).filter(Boolean);

  // ---- how the class did on each question ----
  const items = questions.map((q, i) => {
    let attempted = 0, correct = 0;
    const tally = {};
    joined.forEach((r) => {
      const sel = (r.answers || {})[q.id] || [];
      if (!sel.length) return;
      attempted++;
      if (sameSet(sel, q.correct || [])) correct++;
      sel.forEach((k) => { tally[k] = (tally[k] || 0) + 1; });
    });
    const pct = attempted ? Math.round((correct / attempted) * 100) : 0;
    const text = (k) => (q.options.find((o) => String(o.key) === String(k)) || {}).text || k;
    const popular = Object.entries(tally).sort((a, b) => b[1] - a[1])
      .map(([k, n]) => `${escapeHtml(String(text(k)).slice(0, 60))} (${n})`).slice(0, 3).join("<br>");
    return `<tr>
      <td>${i + 1}</td>
      <td>${escapeHtml(q.question)}</td>
      <td class="num">${attempted}</td>
      <td class="num">${correct} (${pct}%)</td>
      <td class="small">${popular || "–"}</td>
    </tr>`;
  }).join("");

  const summary = rows.map((r, idx) => {
    const answered = Object.values(r.answers || {}).filter((a) => a && a.length).length;
    const name = escapeHtml(r.name || "–");
    const status = { "never-joined": "Never joined", "never-started": "Never started",
      "in-progress": "In progress", reading: "Reading", submitted: "Submitted" }[r.status];
    return `<tr>
      <td>${r.startedAt == null ? name : `<a href="#s${idx}">${name}</a>`}</td>
      <td class="mono">${escapeHtml(r.sapId || "")}</td>
      <td>${escapeHtml(status || "?")}${r.submitReason ? ` (${escapeHtml(r.submitReason)})` : ""}
        ${r.startedAt == null && r.receipt ? `<br>Receipt <span class="mono">${escapeHtml(r.receipt)}</span>` : ""}</td>
      <td class="num">${r.startedAt == null ? "–" : `${answered}/${questions.length}`}</td>
      <td class="num">${r.score == null ? "–" : `${r.score}/${r.maxScore}`}</td>
      <td class="num">${r.violations ?? "–"}</td>
      <td class="small">${escapeHtml(fmtDate(r.submittedAt) || "–")}</td>
    </tr>`;
  }).join("");

  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<title>${escapeHtml(quiz.title || quizId)} — all attempts</title>
<style>
  :root { --line:#dde5ec; --muted:#6b7c8a; --primary:#1a5276; --good:#1e8449; --bad:#c0392b; }
  * { box-sizing:border-box }
  body { font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif; margin:0;
         padding:26px; color:#22313a; line-height:1.45; background:#f6f9fb }
  .wrap { max-width:940px; margin:0 auto }
  h1 { color:var(--primary); margin:0 0 4px; font-size:1.5rem }
  h2 { margin:0; font-size:1.15rem; color:var(--primary) }
  h3 { color:var(--primary); margin:30px 0 10px; font-size:1.05rem }
  .meta { color:var(--muted); font-size:.85rem }
  .mono { font-family:ui-monospace,"Cascadia Code",monospace }
  .banner { background:#fdecea; border:1px solid #f5c6cb; color:var(--bad);
            border-radius:8px; padding:10px 14px; margin:14px 0; font-size:.9rem }
  table { width:100%; border-collapse:collapse; font-size:.88rem; background:#fff;
          border:1px solid var(--line); border-radius:8px; overflow:hidden }
  th,td { padding:8px 10px; text-align:left; border-bottom:1px solid var(--line);
          vertical-align:top }
  th { background:#f0f5f9; color:var(--primary); font-size:.78rem; text-transform:uppercase;
       letter-spacing:.03em }
  td.num { text-align:right; white-space:nowrap }
  td.small,.small { font-size:.8rem; color:var(--muted) }
  a { color:var(--primary) }
  .sheet { background:#fff; border:1px solid var(--line); border-radius:10px;
           padding:20px; margin:20px 0 }
  .shead { display:flex; justify-content:space-between; align-items:flex-start;
           gap:14px; flex-wrap:wrap; border-bottom:1px solid var(--line); padding-bottom:10px }
  .score { font-size:1.35rem; font-weight:700; color:var(--primary); text-align:right }
  .srow { margin:8px 0 4px }
  .q { border-top:1px solid var(--line); padding:12px 0 4px }
  .qh { display:flex; align-items:center; gap:10px; margin-bottom:4px }
  .qn { font-weight:700; color:var(--muted); font-size:.8rem; letter-spacing:.04em }
  .qt { font-weight:600; margin-bottom:8px }
  .v { font-size:.75rem; font-weight:700; padding:1px 8px; border-radius:20px }
  .v.ok { background:#eafaf1; color:var(--good) } .v.bad { background:#fdecea; color:var(--bad) }
  .v.skip { background:#eef3f7; color:var(--muted) }
  ul.opts { list-style:none; margin:0; padding:0 }
  ul.opts li { padding:5px 10px; border:1px solid transparent; border-radius:6px;
               margin-bottom:3px; font-size:.92rem }
  li.right { background:#eafaf1; border-color:#bfe6cd }
  li.picked { border-color:var(--primary); background:#eef3f7 }
  li.picked.right { background:#eafaf1; border-color:var(--good) }
  .tag { font-size:.72rem; color:var(--muted); font-weight:600; text-transform:uppercase;
         letter-spacing:.03em }
  li.right .tag { color:var(--good) } li.picked:not(.right) .tag { color:var(--bad) }
  .why { background:#f6f9fb; border-left:3px solid var(--primary); padding:7px 11px;
         font-size:.85rem; margin:6px 0 2px; border-radius:0 6px 6px 0 }
  @media print {
    body { background:#fff; padding:0 }
    .sheet { page-break-before:always; border:0; padding:0 }
    .noprint { display:none }
  }
</style></head><body><div class="wrap">

  <h1>${escapeHtml(quiz.title || quizId)}</h1>
  <div class="meta">
    ${rows.length} on roster · ${joined.length} joined · ${unjoined.length} never joined · ${neverStarted} never started<br>
    ${submitted} submitted · Average score ${average} · ${questions.length} questions ·
    ${quiz.durationMinutes} min · ${marks} mark(s) each${neg ? ` · −${neg} wrong` : ""}<br>
    Downloaded ${escapeHtml(new Date().toLocaleString())} · quiz id <span class="mono">${escapeHtml(quizId)}</span>
  </div>

  <div class="banner"><b>Faculty copy.</b> This file contains the correct answers${
    questions.some((q) => q.explanation) ? " and the explanations" : ""}. Do not hand it to students as it is.</div>

  <h3>Summary</h3>
  <p class="meta">The average includes submitted papers, including scores of zero. A blank score means
    the student has no completed paper. Review “Never started” entries before recording marks.</p>
  <table><thead><tr>
    <th>Name</th><th>SAP ID</th><th>Status</th><th class="num">Answered</th>
    <th class="num">Score</th><th class="num">Viol.</th><th>Submitted</th>
  </tr></thead><tbody>${summary}</tbody></table>

  <h3>How the class did, question by question</h3>
  <table><thead><tr>
    <th>#</th><th>Question</th><th class="num">Attempted</th><th class="num">Correct</th>
    <th>Most chosen</th>
  </tr></thead><tbody>${items}</tbody></table>

  <h3>Answer sheets</h3>
  ${sheets.map((s) => s.html).join("") || '<p class="meta">No one has started the paper.</p>'}

</div></body></html>`;
}

function download(text, filename, type) {
  const blob = new Blob([text], { type });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

// ---- CSV ----
function exportCsv(quizId, rows) {
  const head = ["Name", "SAP ID", "Status", "Submit reason", "Violations", "Violation times",
    "Answered", "Score", "Max", "Correct", "Started", "Submitted", "Duration (min)",
    "Extra minutes granted", "Receipt"];
  const lines = [head.join(",")];
  rows.forEach((r) => {
    const started = r.startedAt, sub = r.submittedAt;
    const answered = Object.values(r.answers || {}).filter((a) => a && a.length).length;
    const times = (r.violationLog || []).map((v) => `${v.kind}@${fmtDate(v.at)}`).join(" | ");
    lines.push([
      csv(r.name), csv(r.sapId), csv(r.status), csv(r.submitReason || ""),
      r.violations ?? "", csv(times), started == null ? "" : answered,
      r.score ?? "", r.maxScore ?? "", r.correctCount ?? "",
      csv(fmtDate(started)), csv(fmtDate(sub)),
      started && sub ? ((sub - started) / 60000).toFixed(1) : "",
      extraMinutes(r) || "", csv(r.receipt),
    ].join(","));
  });
  download("\uFEFF" + lines.join("\r\n"), `quiz_results_${quizId}.csv`, "text/csv;charset=utf-8");
}

// ---- utils ----
// Quote text cells and guard spreadsheet formulas, including leading spaces,
// invisible control characters and alternate field separators.
function csv(value) {
  let text = String(value ?? "").replace(/[\r\n\t\0]/g, " ");
  if (/^[\s\p{Cf}\p{Cc}]*[=+@\-＝＋＠－]/u.test(text)) text = "'" + text;
  return `"${text.replace(/"/g, '""')}"`;
}
function fmtDate(msVal) {
  if (!msVal) return "";
  return new Date(msVal).toLocaleString([], {
    hour: "2-digit", minute: "2-digit", second: "2-digit", day: "2-digit", month: "short",
  });
}
function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

checkSession();
