# Descriptive Class Tests (proctored, typed answers)

A written/subjective class test that runs on this static site (GitHub Pages) with
**Firebase Firestore** as the backend. Students type their answers in a formatting
toolbar with symbols, equations and uploaded diagrams; you watch them live and mark
the papers in the same dashboard.

Descriptive tests share a Firebase project and faculty account with
[assignments](../assignment/README.md). The [classroom quiz](../quiz/README.md)
runs independently on a local server.

| | MCQ quiz (`../quiz/`) | Descriptive test (this folder) |
|---|---|---|
| Answers | pick an option | typed prose, tables, equations, diagrams |
| Grading | automatic | manual, per question, in the dashboard |
| Storage | Local SQLite | `exams`, `examKeys`, `examAttempts` |
| Text entry | none | rich editor with an internal-only clipboard |

---

## What protects the test

| Layer | What it does |
|---|---|
| **Full-screen lock** | The test only starts in full screen. Leaving full screen is detected instantly. |
| **Focus enforcement** | Tab switch, app switch, minimise and window-blur each raise a **violation**: a blocking overlay covers the paper, the count goes up, and the event is timestamped in Firestore. |
| **Auto-submit** | On the *n*-th violation (default 3) the paper is submitted automatically with whatever is written. |
| **Screen blanking** | The paper is blurred the instant focus is lost, so a screenshot or screen-share taken while switching away captures nothing. |
| **Paste is dead** | Every route text can take into the answer box — Ctrl+V, right-click paste, middle-click paste, drag-and-drop, autofill, `insertReplacementText` — is blocked and counted. Nothing written in another window can reach the paper. |
| **Internal clipboard** | Cut/copy/paste still work **inside** the exam, served from a JavaScript variable. The system clipboard is never read or written, so text cannot travel in or out. Students can still restructure their own answers. |
| **Keystroke telemetry** | Printable keystrokes are counted and stored next to the word count. The dashboard flags large differences for faculty review. Counts alone cannot establish misconduct. |
| **Selection fenced** | Text can only be selected inside an answer box, so the question paper itself cannot be swept up and dragged elsewhere. |
| **Dialogs the page opens** | The table sizer, symbol palette, equation box and drawing pad are drawn inside the page, so they cost no focus and can never be a violation. The one unavoidable exception — the operating system's file chooser — opens a *grace window*: the focus loss is excused, but it is logged with its reason, it is time-boxed, and it ends the instant focus returns. |
| **Input blocking** | Right-click, printing, F12, Ctrl+Shift+I/J/C/K, Ctrl+U/S/P/F, Ctrl+T/N/W/O/H. Ctrl+B/I/U/Z/Y stay with the editor, because the student needs them. |
| **Marks cannot be self-written** | Firestore rules forbid a student's browser from writing `score`, `marks`, `graded` or another student's document. |
| **Model answers never leave the server** | The marking scheme lives in `examKeys/{id}`, which students cannot read. |
| **Roster restriction** | Only SAP IDs you upload can start (can be switched off deliberately for an invigilated room). |
| **Identity on record** | Name, SAP ID, mobile and college email are captured before the paper opens, with the email restricted to the domains you set. |
| **Server clock** | The page calculates remaining time from the server start timestamp, resynchronises during the test, and listens for extra time. |
| **Reliability** | Autosave after a pause of about one second, a 20 s heartbeat, retries for transient failures, resume from saved work while entry is open, and a downloadable backup while submission is unconfirmed. |
| **Faculty rescue** | A student knocked offline can be put back in from the dashboard — on any device, with extra minutes — or have their paper closed for marking as it stands. |

### What it honestly cannot do

Read this before you rely on it:

- **A second device.** A phone beside the laptop is invisible to the browser. The
  student can read an answer off it and type it in by hand — the keystroke counter will
  look completely normal, because they really did type it.
- **Another person in the room**, or a screen-share to a friend on a different machine.
- **Distinguishing a genuine upload from a pretext.** While the file chooser is open
  the proctor is not counting, so a student could alt-tab during it. The window is
  short, it closes the moment focus returns, the paper stays blurred throughout, and
  every grace is written to the event log with its reason — but it is not zero.
- **Truly preventing** the student from leaving full screen. The browser will not let a
  page trap the user — we can only *detect* the exit and react, which is what we do.
- **An on-screen keyboard or a macro pad** that types the text for them. Blocked pastes
  are caught; synthetic keystrokes from outside the browser are not.
- **Proving identity.** The roster stops an unenrolled ID being used, but not a
  classmate typing an enrolled one. Physical invigilation still matters.

Treat the violation count, the blocked-paste count and the ⚑ flag as **evidence for a
conversation**, not automatic proof of cheating — laptops raise notifications, and a
legitimate student can lose focus or hit Ctrl+V out of habit once.

---

## One-time setup

Use the shared [Firebase configuration](../assets/firebase-config.js) for descriptive
tests and assignments. For a new project, create Firestore, enable Anonymous and
Email/Password sign-in in Firebase Authentication, and create a faculty account.
Set the project configuration and `ADMIN_EMAILS` in the shared file and match
the faculty email in `isAdmin()` in [the rules](../firestore.rules).

> **The complete ruleset for this Firebase project is [`../firestore.rules`](../firestore.rules).**
> It covers descriptive tests, assignments and read-only faculty access to historical
> MCQ records. Firestore replaces the entire ruleset on every publish. Always publish
> the whole file.

Firestore → **Rules** → replace everything with the contents of
[`../firestore.rules`](../firestore.rules) → **Publish**.

Signed-in users can read active papers. Drafts, closed papers, rosters and marking
keys are restricted to faculty. The roster is checked when a student starts a paper.
The start time must be a server timestamp. Closing entry blocks new attempts, including
students who were still reading the instructions. Students already writing can finish.
The page runs the countdown using the server time. The rules protect scores, the
start time and submitted work, but do not independently enforce the countdown.

**No Cloud Storage is needed.** Diagrams are compressed in the browser and stored as
documents in Firestore, so there is nothing else to enable or configure.

---

## Running a test

**Before the class**

1. Open `exam/admin.html` and sign in with the same faculty account as assignments.
2. Write the questions in the builder — question text, marks, optional word guidance,
   and whether that question accepts diagrams. Or upload a JSON file
   ([`sample-exam.json`](sample-exam.json) is a working example) and edit what it fills in.
3. Put the **model answer / marking scheme** in each question's second box. It is stored
   in `examKeys/{id}` and shown to you while marking — students never receive it.
4. Set duration, reading time (the compulsory instructions screen, **2 minutes** by
   default; `0` removes it), violations allowed, and the **allowed email domains**.
5. Paste the **roster** of SAP IDs (or upload a `.txt`/`.csv`). Saving is blocked without
   one unless you deliberately tick the open-roster box.
6. Leave status **Draft**. Click **Save as new test**. Check the monitor dropdown.

**In the class**

7. Select the saved test in the monitor and click **Publish draft**. This keeps
   the paper, roster and key together under one ID. Older inactive records have
   no draft flag, so check their title before choosing **Open inactive test**.
   Saving from the builder creates a separate test.
8. Tell students: laptop only, close other apps, stable network, **answers must be typed —
   pasting is blocked and reported**, and leaving the window three times ends the paper.
9. Keep the dashboard open. Watch **Viol.**, **Blocked**, the ⚑ next to a word count, and
   the **Live** column — "stale" means a browser has not checked in for a minute.

**When a student drops out mid-test**

The **Saved** indicator confirms the last server write. Edits made after that may
still be local. If a submission is waiting for confirmation, keep the tab open.
After ten seconds the student can download a backup while the write is pending.
A rejected submission offers a retry. A faculty force-submit ends the student
session using the answers that reached the server by that point.

| Button | What it does |
|---|---|
| **Allow resume** | Puts the paper back in play. You are asked how many **extra minutes** to grant (pre-filled with the time they lost); the deadline moves by that much. The student signs in again with the same SAP ID — **on any device** — and carries on from their saved text, with their diagrams and violation count intact. The row reads **resume open** until they are back. |
| **Force submit** | Closes the paper as it stands so it can be marked. Shown as `faculty` in the submit-reason column and the CSV. |

**Reopen** does the same for a paper that is already submitted. Any marks it had are
cleared, so it will need evaluating again.

Have the student resume **before** you press *Close test*. A closed test is no
longer listed, and its **Reopen** and **Allow resume** actions are disabled.

**Marking**

10. Press **Close test** so late arrivals cannot start.
11. Press **Evaluate** on a submitted row. You get the whole paper — formatting,
    equations re-rendered, diagrams full size — with the marking scheme beside each
    question, a marks box and a comment box. The total updates as you type; **Save marks**
    writes `marks`, `feedback`, `score` and `graded`.
    The proctoring banner at the top shows the violations, the blocked pastes and the
    first dozen logged events with their timestamps.
12. **Export CSV** — the marks sheet: per-question marks, total, words, keystrokes,
    diagrams, each violation with its kind and timestamp, blocked pastes, extra minutes
    granted, and the true elapsed time from server timestamps.
13. **Download all papers** — every paper as **one** self-contained HTML file: a summary
    table, then each student's full answer paper with diagrams embedded and equations
    rendered. It opens in any browser with no network, and printing it gives one student
    per page.

    The file contains the marking scheme — it is a **faculty copy**, not something to
    hand back as it is.

If a student's submission failed (rare — they will see a red "Submission not confirmed"
panel), they can download their whole paper, diagrams included, as a timestamped HTML
file and email it to you.

---

## What the student gets

**Formatting** — headings, sub-headings, minor headings, quote blocks, monospace blocks,
**bold**, *italic*, underline, strikethrough, superscript, subscript, bulleted and
numbered lists, tables (any size up to 20×10) and horizontal rules.

**Symbols (Ω)** — a palette of Greek letters, operators, relations, set and logic symbols,
arrows, superscript/subscript digits and units, inserted straight into the text as
ordinary characters.

**Equations (√x)** — a LaTeX box with a live KaTeX preview and one-click templates for
fractions, roots, powers, summations, products, integrals, limits, derivatives, partial
derivatives, logarithms, big-O, binomials, matrices, cases, vectors and Bayes' rule. Only
the LaTeX is stored; it is re-rendered from that source everywhere it is shown, so no
student-authored HTML is ever trusted.

**Diagrams — two routes.** **✏ Draw** opens a pad inside the page: mouse, trackpad,
finger or stylus, four pen colours, three widths, an eraser, and an Undo that also undoes
a Clear. It exports at twice the on-screen resolution; a line drawing typically lands
around 20 KB. **🖼 Upload** takes a photograph of something drawn on paper and resizes it
to 1500 px, re-encoding until it is small enough to store. Both routes produce the same
figure with an editable caption, and both are capped at 4 per question and 15 per paper.

Tell students to prefer **Draw**: it is the only one of the two that opens no
operating-system window, so it cannot interrupt their paper at all.

**Tables (▦)** — a size dialog with a live preview, inside the page. Up to 20 rows by 10
columns, with an optional heading row.

**Word counts** — live per answer, against the min/max you suggested, and shown to you in
the dashboard and on every dot in the question navigator.

---

## Testing it without a class

Open `exam/selftest.html`. It runs ~50 offline checks over the sanitiser, the identity
checks, the word counter and the proctoring engine (fake document, fake clock — nothing
is written anywhere), and gives you the real answer editor in a sandbox so you can try
the toolbar, the symbol palette, the equation dialog and diagram upload before a class.

Run it after changing `common.js`, `proctor.js` or `editor.js`.

---

## Files

| File | Purpose |
|------|---------|
| `index.html` / `exam.js` | Student sign-in, proctored test runner, submission |
| `editor.js` | The answer editor: toolbar, internal clipboard, symbols, equations, diagram upload and compression |
| `proctor.js` | Proctoring engine tuned for typing — see the comments at the top for what it allows and why |
| `admin.html` / `admin.js` | Faculty: write tests, roster, live monitor, evaluation, CSV, offline report |
| `common.js` | Sanitiser, word counting, identity checks, image limits, timing helpers |
| `selftest.html` / `selftest.js` | Offline checks + editor sandbox |
| `sample-exam.json` | A working four-question paper you can upload |
| `styles.css` | Styling, including the editor, the modals and the proctor overlay |
| `../assets/firebase-config.js` | Firebase keys and the faculty allow-list shared with assignments |

## Data model

```
exams/{examId}         public   { title, instructions, durationMinutes, maxViolations,
                                  readingMinutes, emailDomains[], active, maxScore,
                                  questions[] }                    ← no model answers
examKeys/{examId}      faculty  { rubric: { qid: modelAnswer }, roster[], rosterOpen }
examAttempts/{examId__sapId}    { uid, name, sapId, mobile, email, status,
                                  startedAt, submittedAt, lastSeenAt,
                                  answers: { qid: html },          ← diagrams stripped out
                                  wordCounts: { qid: n }, order[],
                                  typedChars, pasteAttempts, imageCount,
                                  violations, violationLog[], eventLog[],
                                  marks: { qid: n }, feedback: { qid: text },
                                  score, graded, autoSubmitted, submitReason,
                                  extraMinutes, resumeAllowed }    ← faculty-set
examAttempts/{id}/images/{imgId} { uid, qid, sapId, dataUrl, bytes, w, h, at }
```

The answer HTML holds `<figure class="dgm" data-img="…">` placeholders, never pixels, so
a paper with fifteen photographs still writes a few kilobytes on every autosave.
