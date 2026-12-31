// The roster and outcomes are independent of permissions in the assessment apps.
export function termId(course, term) {
  const name = term.trim();
  if (!name || name.length > 64) throw Error("Enter a semester of up to 64 characters.");
  return course + "-" + encodeURIComponent(name.toLowerCase());
}

export function emptyTerm(course, term = course.period) {
  return {course:course.id, term:term.trim(), covered:[], roster:[], links:[], mappings:{},
    threshold:null, poWeights:[], version:0};
}

// Commas in quoted names and doubled quotation marks are valid. A pasted
// tab-separated range is also accepted. Reject malformed rows atomically.
function triples(text, headings) {
  if (!text.trim()) return [];
  const input = text.replace(/^\uFEFF/, "").replace(/\r\n?/g,"\n");
  // Ignore delimiters inside a quoted first field. Pasted tabular data can
  // have commas in names, and an exported CSV name can contain a tab.
  const first = input.trimStart().split("\n")[0].replace(/"(?:[^"]|"")*"/g, "");
  const delim = first.includes("\t") ? "\t" : ",";
  const result = [];
  let row = [], value = "", quoted = false, closed = false;
  for (let i = 0; i <= input.length; i++) {
    const ch = input[i] ?? "\n";
    if (ch === "\n" && quoted) throw Error("Close quotes on the same line.");
    if (quoted) {
      if (ch !== '"') value += ch;
      else if (input[i+1] === '"') { value += '"'; i++; }
      else { quoted = false; closed = true; }
    } else if (ch === delim || ch === "\n") {
      row.push(value.trim());
      value = "";
      closed = false;
      if (ch === "\n") {
        if (row.some(Boolean)) {
          if (row.length !== 3) throw Error("Use three columns on row " + (result.length+1) + ".");
          result.push(row);
        }
        row = [];
      }
    } else if (ch === '"' && !value && !closed) quoted = true;
    else if (ch === '"' || closed) throw Error("Check the quotation marks on row " + (result.length+1) + ".");
    else value += ch;
  }
  if (result[0]?.map(s => s.toLowerCase().replace(/\s/g,"")).join(",") === headings) result.shift();
  return result;
}

export function rosterFrom(text) {
  const seen = new Set();
  return triples(text, "sapid,name,batch").map(([sap,name,batch],i) => {
    if (sap.startsWith("'-")) sap=sap.slice(1); // Spreadsheet-safe export.
    if (!/^[a-zA-Z0-9_-]{1,40}$/.test(sap) || name.length > 120 || batch.length > 50)
      throw Error("Check the SAP ID, name or batch on row " + (i+1) + ".");
    if (seen.has(sap)) throw Error("Duplicate SAP ID on row " + (i+1) + ".");
    seen.add(sap);
    return {sap,name,batch};
  });
}

export function policyFrom(target, text) {
  const threshold = target.trim() === "" ? null : Number(target);
  if (threshold !== null && (!Number.isFinite(threshold) || threshold < 0 || threshold > 100))
    throw Error("Use a percentage from 0 to 100 or leave the target blank.");
  const seen = new Set();
  const poWeights = triples(text,"co,po,weight").map(([co,po,n],i) => {
    const weight = Number(n);
    if (!co || !po || co.length > 64 || po.length > 64 || !Number.isFinite(weight) || weight <= 0)
      throw Error("Enter an outcome, programme outcome and positive weight on row " + (i+1) + ".");
    const pair = JSON.stringify([co,po]);
    if (seen.has(pair)) throw Error("Each CO and PO pair should appear once.");
    seen.add(pair);
    return {co,po,weight};
  });
  return {threshold,poWeights};
}

// Keep the editable text a lossless round trip. For downloads treat user-
// supplied strings as text even when they resemble spreadsheet formulas.
export function csv(rows, download = true) {
  const cell = v => {
    if (Number.isFinite(v)) return String(v);
    let s = String(v ?? "");
    if (download && /^[\s\p{Cf}\p{Cc}]*[=+@\-＝＋＠－]/u.test(s)) s = "'" + s;
    return '"' + s.replaceAll('"','""') + '"';
  };
  return rows.map(row => row.map(cell).join(",")).join("\r\n");
}
