// Shared by the student workspace and its offline regression tests.
import { toMillis, LOCK_STALE_MS } from "./common.js";

// Serialize writes to this submission. A finish operation queued behind a
// failed save must stop. A deliberate retry starts a new barrier.
export function createWriteQueue() {
  let tail = Promise.resolve();
  let failures = 0;
  return function enqueue(operation, finish = false) {
    const before = failures;
    const result = tail.then(() => {
      if (finish && failures !== before) throw new Error("previous-save");
      return operation();
    });
    tail = result.catch(() => { failures += 1; });
    return result;
  };
}

export function ownsLock(lock, sap, device) {
  return !!lock && lock.sap === sap && lock.dev === device;
}

export function otherEditor(data, sap, device, now) {
  return Object.values(data.locks || {}).find((lock) => {
    if (!lock?.sap || ownsLock(lock, sap, device)) return false;
    const at = toMillis(lock.at);
    return !at || now - at <= LOCK_STALE_MS;
  });
}

// Called within a Firestore transaction, including each transaction retry.
// Only write this tab's sections. The transaction reads the latest document,
// so a takeover, competing submit or new group lock is checked at commit.
export function sectionUpdate(data, sections, { sap, device, now, timestamp, remove, submit, release }) {
  if (data?.status !== "draft" || !data.confirmed) throw new Error("closed");
  if (submit && otherEditor(data, sap, device, now)) throw new Error("other-editor");
  const fields = { actor: sap };
  for (const { qid, html, words, dirty } of sections) {
    if (!ownsLock(data.locks?.[qid], sap, device)) throw new Error("lost-lock");
    if (dirty) {
      fields[`answers.${qid}`] = html;
      fields[`wordCounts.${qid}`] = words;
      fields.lastEditAt = timestamp;
      fields.lastEditBy = sap;
    }
    if (!submit) {
      if (release) fields[`locks.${qid}`] = remove;
      else fields[`locks.${qid}.at`] = timestamp;
    }
  }
  if (submit) Object.assign(fields, {
    status: "submitted", submittedBy: sap, submittedAt: timestamp, locks: {},
  });
  return fields;
}

export function confirmedSnapshot(snap) {
  return !snap.metadata.hasPendingWrites && !snap.metadata.fromCache;
}
