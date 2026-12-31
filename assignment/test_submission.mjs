// Run with node --experimental-vm-modules assignment/test_submission.mjs.
// Link the real browser modules to an in-memory transaction and a tiny DOM.
// No network, credentials, emulator or third-party packages are needed.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { SourceTextModule, SyntheticModule, createContext } from "node:vm";
import { webcrypto } from "node:crypto";

function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

async function workspace() {
  const nodes = {};
  const $ = id => nodes[id] ??= {
    addEventListener() {}, classList: {
      values: new Set(),
      add(key) { this.values.add(key); }, remove(key) { this.values.delete(key); },
      toggle(key, yes) { if (yes) this.add(key); else this.remove(key); },
    },
    querySelectorAll: () => [], textContent: "", innerHTML: "",
  };
  const db = { writes: [], revisions: [], text: "unsaved words" };
  const snapshot = () => ({
    data: () => structuredClone(db.data), exists: () => true,
    metadata: { fromCache: false, hasPendingWrites: false },
  });
  const runTransaction = async (_, body) => {
    let patch;
    const revisions = [];
    await body({
      get: snapshot, update: (_, fields) => { patch = fields; },
      set: (_, record) => { revisions.push(record); },
    });
    if (db.block) {
      const block = db.block;
      db.block = null;
      block.started.resolve();
      await block.commit.promise;
    }
    if (db.reject) throw new Error("simulated disconnect");
    db.writes.push(patch);
    db.revisions.push(...revisions);
    for (const [path, value] of Object.entries(patch)) {
      const keys = path.split(".");
      let obj = db.data;
      for (const key of keys.slice(0, -1)) obj = (obj[key] ??= {});
      if (value === "DELETE") delete obj[keys.at(-1)];
      else obj[keys.at(-1)] = value;
    }
  };
  const context = createContext({
    crypto: webcrypto, window: { addEventListener() {}, scrollTo() {} },
    document: { getElementById: $, body: $("body") },
    setTimeout() {}, clearTimeout() {}, clearInterval() {}, console: { warn() {} }, store: db,
  });
  const moduleFor = (name, extra = "") => new SourceTextModule(
    readFileSync(new URL(name, import.meta.url), "utf8") + extra, { context, identifier: name },
  );
  const common = moduleFor("./common.js");
  const submission = moduleFor("./submission.js");
  const app = moduleFor("./student.js", `
    // The editor and nonessential rendering are stubs. Exercise the actual
    // student save, retry, release, closure and submit handlers.
    A = { active: true, deadline: Date.now() + 60000, questions: [{ id: "q" }] };
    user = { uid: "first" };
    sap = "A"; myName = "Test"; sid = "test"; subRef = {}; built = true;
    sub = { status: "draft", confirmed: true, kind: "individual", members: ["A"],
      answers: { q: "old" }, locks: { q: { dev: DEV, sap, at: Date.now() } } };
    store.data = JSON.parse(JSON.stringify(sub));
    applied.q = "old";
    held.q = { dirty: true, wordsBefore: 1, typed: 3, revHtml: "old" };
    editors.q = { getHTML: () => store.text, stats: () => ({ words: 2 }),
      setHTML: value => { store.text = value; }, setEditable: value => { store.editable = value; } };
    paintLinks = () => {};
    onSubChanged = () => { updateClosed(); syncSections(); paintBannerState(); };
    const assignment = A;
    const editor = editors.q;
    export const api = {
      submit: () => { $("submitGo").disabled = false; return doSubmit(); },
      save: () => saveSections(["q"]),
      release: () => release("q", "session"),
      dirty: () => held.q?.dirty, closed: () => closedReason,
      recovery: () => recovery.q, snapshot: snap => acceptSubmission({ metadata: {}, ...snap }),
      waiting: () => awaitingReceipt, canFinish, unsaved: hasUnsaved,
      returnTo: (uid, id, metadata = {}) => {
        A = assignment; user = { uid }; sid = id; subRef = {}; built = true;
        editors.q = editor;
        acceptSubmission({ metadata, data: () => JSON.parse(JSON.stringify(store.data)) });
      },
    };
  `);
  const sdk = {
    db, runTransaction, serverTimestamp: () => 123456789, deleteField: () => "DELETE",
    increment: n => n, getDocFromServer: async () => {
      if (db.readFailure) throw new Error("receipt unavailable");
      if (db.readBlock) return db.readBlock.promise;
      return snapshot();
    },
    onUser: fn => { db.authChange = fn; },
    resetEditorSession: () => { db.editorCleared = true; },
    doc: () => ({}), collection: () => ({}),
  };
  const stubs = {
    "./firebase.js": "db onUser signIn register resetPassword logOut authMessage isAdminUser",
    "./editor.js": "createEditor renderMath resetEditorSession", "./guard.js": "createGuard",
    firestore: "collection query where getDocs doc getDoc getDocFromServer setDoc updateDoc onSnapshot writeBatch runTransaction serverTimestamp increment arrayUnion arrayRemove deleteField",
  };
  await app.link(id => {
    if (id === "./common.js") return common;
    if (id === "./submission.js") return submission;
    const names = stubs[id.includes("firebase-firestore.js") ? "firestore" : id].split(" ");
    return new SyntheticModule(names, function () {
      for (const name of names) this.setExport(name, sdk[name] ?? (() => {}));
    }, { context });
  });
  await app.evaluate();
  return { db, $, api: app.namespace.api, common: common.namespace, helpers: submission.namespace };
}

test("rejected final write preserves the draft and retry commits text, history and status together", async () => {
  const { db, api, $ } = await workspace();
  db.reject = true;
  await api.submit();
  assert.equal(db.writes.length, 0);
  assert.equal(db.revisions.length, 0);
  assert.equal(api.dirty(), true);
  assert.equal(db.editable, true);
  assert.equal(api.closed(), "");
  assert.doesNotMatch($("wsBanner").innerHTML, /Receipt/);
  db.reject = false;
  await api.submit();
  assert.equal(db.writes.length, 1);
  assert.equal(db.writes[0]["answers.q"], "unsaved words");
  assert.equal(db.writes[0].status, "submitted");
  assert.equal(db.revisions[0].html, "unsaved words");
  assert.equal(api.closed(), "submitted");
  assert.match($("wsBanner").innerHTML, /Receipt .+test-123456789/);
});

test("submit waits for an outstanding save and stops if that save fails", async () => {
  const { db, api } = await workspace();
  const block = db.block = { started: deferred(), commit: deferred() };
  const saving = api.save();
  await block.started.promise;
  const submit = api.submit();
  assert.equal(db.editable, false);
  block.commit.reject(new Error("save refused"));
  assert.equal(await saving, false);
  await submit;
  assert.equal(db.writes.length, 0);
  assert.equal(api.dirty(), true);
  assert.equal(db.editable, true);
  await api.submit();
  assert.equal(db.data.status, "submitted");
});

test("edits made during an earlier save reach the final transaction", async () => {
  const { db, api } = await workspace();
  const block = db.block = { started: deferred(), commit: deferred() };
  const saving = api.save();
  await block.started.promise;
  db.text = "newer text";
  const submit = api.submit();
  block.commit.resolve();
  assert.equal(await saving, true);
  await submit;
  assert.equal(db.writes[0]["answers.q"], "unsaved words");
  assert.equal(db.writes[1]["answers.q"], "newer text");
  assert.equal(db.data.answers.q, "newer text");
});

test("Done editing keeps a failed section editable until a successful retry", async () => {
  const { db, api } = await workspace();
  db.reject = true;
  assert.equal(await api.release(), false);
  assert.equal(db.editable, true);
  assert.equal(api.dirty(), true);
  assert.equal(db.data.locks.q.sap, "A");
  db.reject = false;
  assert.equal(await api.release(), true);
  assert.equal(db.data.locks.q, undefined);
  assert.equal(db.data.answers.q, "unsaved words");
  assert.equal(db.data.status, "draft");
});

test("a teammate acquiring a lock after confirmation blocks the entire submit", async () => {
  const { db, api } = await workspace();
  db.data.locks.other = { sap: "B", dev: "other", at: Date.now() };
  await api.submit();
  assert.equal(db.writes.length, 0);
  assert.equal(db.data.status, "draft");
  assert.equal(api.dirty(), true);
});

test("a takeover never overwrites another editor and retains a local recovery copy", async () => {
  const { db, api } = await workspace();
  db.data.locks.q = { sap: "B", dev: "other", at: Date.now() };
  db.data.answers.q = "teammate's answer";
  await api.save();
  assert.equal(db.writes.length, 0);
  assert.equal(api.recovery(), "unsaved words");
  assert.equal(db.text, "teammate's answer");
});

test("a remote closure shows the saved version and keeps unsaved text separately", async () => {
  const { db, api } = await workspace();
  api.snapshot({ data: () => ({ ...db.data, status: "submitted", submittedAt: 123, locks: {} }) });
  assert.equal(api.closed(), "submitted");
  assert.equal(api.recovery(), "unsaved words");
  assert.equal(db.text, "old");
  assert.equal(db.editable, false);
});

test("only a stale lock may be cleared when submitting from another tab", async () => {
  const { db, api, common } = await workspace();
  db.data.locks.other = { sap: "A", dev: "other", at: Date.now() - common.LOCK_STALE_MS - 100 };
  await api.submit();
  assert.equal(db.data.status, "submitted");
  assert.equal(Object.keys(db.data.locks).length, 0);
});

test("no receipt for pending or cached snapshots", async () => {
  const { helpers } = await workspace();
  for (const metadata of [{ fromCache: true }, { hasPendingWrites: true }]) {
    assert.equal(helpers.confirmedSnapshot({ metadata }), false);
  }
});

test("missing or ambiguous word data never adjusts marks and saved factors survive", async () => {
  const { common } = await workspace();
  for (const member of ["A", "B", "C"]) {
    const ids = ["A", "B", "C"];
    for (const counts of [{}, { A: 500 }]) {
      const share = common.authorshipShares(counts, ids)[member];
      assert.equal(common.suggestedFactor(common.peerSummary({}, ids)[member].share, share, 3), 1);
    }
  }
  assert.equal(common.initialFactor(), 1);
  assert.equal(common.initialFactor({ factor: 0 }), 0);
  assert.equal(common.initialFactor({ factor: 0.85 }), 0.85);
});

test("external sign-out keeps edits private to this tab, account and submission", async () => {
  const { db, api, $ } = await workspace();
  $("sections").innerHTML = "unsaved words";
  await db.authChange(null);
  assert.equal(db.editorCleared, true);
  assert.equal($("sections").innerHTML, "");
  assert.equal(api.recovery(), undefined);
  assert($("recoveryNotice").classList.values.has("hidden"));
  api.returnTo("different", "test");
  assert.equal(api.recovery(), undefined);
  await db.authChange(null);
  api.returnTo("first", "different-submission");
  assert.equal(api.recovery(), undefined);
  await db.authChange(null);
  api.returnTo("first", "test", { fromCache: true });
  assert.equal(api.recovery(), undefined);
  api.returnTo("first", "test");
  assert.equal(api.recovery(), "unsaved words");
  assert.equal(db.text, "old");
  assert(!$("recoveryNotice").classList.values.has("hidden"));
  assert.equal(db.writes.length, 0);
});

test("external sign-out retains an existing recovery copy after lock loss", async () => {
  const { db, api } = await workspace();
  db.data.locks.q = { sap: "B", dev: "other", at: Date.now() };
  api.snapshot({ data: () => db.data });
  assert.equal(api.recovery(), "unsaved words");
  await db.authChange(null);
  api.returnTo("first", "test");
  assert.equal(api.recovery(), "unsaved words");
});

test("reopening a draft after a failed receipt read clears the wait without a receipt", async () => {
  const { db, api, $ } = await workspace();
  db.readFailure = true;
  await api.submit();
  assert.equal(db.data.status, "submitted");
  assert.equal(api.waiting(), true);
  assert.equal($("submitBtn").disabled, true);
  db.data.status = "draft";
  delete db.data.submittedAt;
  delete db.data.submittedBy;
  api.snapshot({ metadata: { fromCache: true }, data: () => db.data });
  assert.equal(api.waiting(), true);
  api.snapshot({ data: () => db.data });
  assert.equal(api.waiting(), false);
  assert.equal(api.unsaved(), false);
  assert.equal(api.canFinish(), true);
  assert.equal($("submitBtn").disabled, false);
  assert.equal($("submitBtn2").disabled, false);
  assert.match($("lb_q").innerHTML, /data-act="edit"/);
  assert.doesNotMatch($("saveState").textContent, /Confirming/);
  assert.doesNotMatch($("wsBanner").innerHTML, /Receipt/);
});

test("a slower receipt read cannot replace a newer faculty-reopened draft", async () => {
  const { db, api, $ } = await workspace();
  db.readBlock = deferred();
  const submission = api.submit();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(api.waiting(), true);
  const old = structuredClone(db.data);
  api.snapshot({ data: () => ({ ...db.data, status: "draft", submittedAt: null }) });
  db.readBlock.resolve({ exists: () => true, metadata: {}, data: () => old });
  await submission;
  assert.equal(api.waiting(), false);
  assert.equal(api.closed(), "");
  assert.equal($("submitBtn").disabled, false);
  assert.doesNotMatch($("wsBanner").innerHTML, /Receipt/);
});
