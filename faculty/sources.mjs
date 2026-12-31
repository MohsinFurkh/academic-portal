// Isolate the dashboard and its linked editors from the assessment sessions.
// The named app uses only this tab's session. Firestore rules enforce access.
import { app as sharedApp, isAdminUser } from "../assets/firebase-config.js";
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
import {
  initializeAuth, browserSessionPersistence, signInWithEmailAndPassword,
  signOut, onAuthStateChanged,
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";
import {
  getFirestore, collection, doc, query, where, getDocFromServer, getDocsFromServer,
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";
import { summary, normalizeAssessment } from "./normalize.mjs";

const app = initializeApp(sharedApp.options, "faculty");
const auth = initializeAuth(app, {persistence: browserSessionPersistence});
export const db = getFirestore(app);
export { isAdminUser };

// A browser can restore an entire dashboard from history with a frozen auth
// object. Invalidate those views on a sign-in, sign-out or account switch in
// this tab, keeping only a counter in storage. Never persist an ID or a report.
const generationKey = "portal-faculty-generation";
function readGeneration() {
  try { return sessionStorage.getItem(generationKey) || "0"; }
  catch { return null; }
}
let generation = readGeneration();
let previousUid;
export const onUser = callback => onAuthStateChanged(auth, user => {
  const uid = user?.uid ?? null;
  if (previousUid !== undefined && uid !== previousUid) {
    generation = String(Number(readGeneration()) + 1);
    try {
      sessionStorage.removeItem("portal-faculty-term");
      sessionStorage.setItem(generationKey, generation);
    }
    catch { generation = null; }
    if (previousUid && uid) {
      document.documentElement.style.visibility = "hidden";
      location.reload();
      return;
    }
  }
  previousUid = uid;
  callback(user);
});
window.addEventListener("pagehide", event => {
  if (event.persisted) document.documentElement.style.visibility = "hidden";
});
window.addEventListener("pageshow", event => {
  if (!event.persisted) return;
  if (generation === null || readGeneration() !== generation) location.reload();
  else document.documentElement.style.visibility = "";
});
export const login = async (email, password) =>
  (await signInWithEmailAndPassword(auth, email.trim(), password)).user;
export const logout = () => signOut(auth);

function checkAccess(expected = auth.currentUser) {
  if (!isAdminUser(auth.currentUser) || auth.currentUser !== expected)
    throw new Error("Sign in with your faculty account to load assessments.");
  return auth.currentUser;
}

async function list(ref) {
  const snap = await getDocsFromServer(ref);
  return snap.docs.map(d => ({...d.data(), id: d.id}));
}

async function read(name, id) {
  const snap = await getDocFromServer(doc(db, name, id));
  if (!snap.exists()) throw new Error("The selected assessment or its roster is unavailable. Refresh the assessment list.");
  return {...snap.data(), id: snap.id};
}

export async function listAssessments() {
  const user = checkAccess();
  const [exams, assignments] = await Promise.all([
    list(collection(db, "exams")), list(collection(db, "assignments")),
  ]);
  checkAccess(user);
  const created = item => item.createdAt?.toMillis?.() ?? item.createdAt ?? 0;
  return [
    ...exams.map(p => ({paper: p, kind: "exam"})),
    ...assignments.map(p => ({paper: p, kind: "assignment"})),
  ].sort((a, b) => created(b.paper) - created(a.paper))
    .map(({paper, kind}) => summary(kind, paper));
}

export async function loadAssessment(key) {
  const user = checkAccess();
  const match = /^(exam|assignment):([^/]+)$/.exec(key);
  if (!match) throw new Error("Choose an exam or assignment from the assessment list.");
  const [, kind, id] = match;
  const exam = kind === "exam";
  const related = name => list(query(collection(db, name), where(exam ? "examId" : "aid", "==", id)));
  const [paper, roster, entries, claims, evaluations] = await Promise.all([
    read(kind + "s", id), read(kind + "Keys", id),
    related(exam ? "examAttempts" : "assignSubs"),
    exam ? [] : related("assignStudents"),
    exam ? [] : related("assignEvals"),
  ]);
  checkAccess(user);
  return normalizeAssessment(kind, paper, roster, entries, claims, evaluations);
}
