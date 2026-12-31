// The report engine and offline imports never write to the assessment paths.
// Only explicit faculty actions commit a private term or a public notice.
import {collection, doc, getDocsFromServer, getDocFromServer, runTransaction, serverTimestamp}
  from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";
import {db} from "./sources.mjs";
import {termId} from "./data.mjs";

const terms = uid => collection(db,"facultyWorkspaces",uid,"terms");
const notice = course => doc(db,"courseNotices",course);
export async function listTerms(uid) {
  const snapshot = await getDocsFromServer(terms(uid));
  return snapshot.docs.map(d => d.data());
}

export async function saveTerm(uid, current, changes) {
  const ref = doc(terms(uid),termId(current.course,current.term));
  const next = {...current,...changes,version:current.version + 1};
  await runTransaction(db, async tx => {
    const prev = await tx.get(ref);
    if ((prev.data()?.version ?? 0) !== current.version)
      throw Error("This semester changed in another tab. Copy any edits, then reload before saving.");
    tx.set(ref,next);
  });
  return next;
}

export async function readNotice(course) {
  return (await getDocFromServer(notice(course))).data();
}

export async function publish(course, term, message, previous) {
  const ref = notice(course);
  await runTransaction(db, async tx => {
    const latest = (await tx.get(ref)).data();
    if (previous ? !previous.postedAt.isEqual(latest?.postedAt) : !!latest)
      throw Error("The public announcement changed. Reopen Announcements to check it first.");
    if (message) tx.set(ref,{term,message,postedAt:serverTimestamp()});
    else tx.delete(ref);
  });
}
