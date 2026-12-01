// Rule-based extraction of warehouse data from OCR text.
// Everything returned here is a suggestion for the user to review.

const MONTHS = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12,
  januari: 1, februari: 2, mac: 3, april: 4, mei: 5, julai: 7, ogos: 8, okt: 10, disember: 12,
};

const pad = (n) => String(n).padStart(2, "0");
const lastDay = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const fullYear = (y) => (String(y).length === 2 ? 2000 + Number(y) : Number(y));

function validDate(y, m, d) {
  if (!(y >= 2000 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= lastDay(y, m))) return null;
  return `${y}-${pad(m)}-${pad(d)}`;
}

// Fixes letters OCR commonly confuses with digits, inside number-like tokens.
const digitize = (s) => s.replace(/[Oo]/g, "0").replace(/[Il|]/g, "1").replace(/S/g, "5").replace(/B/g, "8");

// Finds dates in a string. Month-only dates (e.g. "03/2027", "MAR 2027") mean
// the last day of that month, as is usual for expiry dates.
export function findDates(text) {
  const found = [];
  const add = (index, iso, length) => iso && found.push({ index, iso, end: index + length });
  const s = String(text);
  let m;

  const ymd = /\b(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})\b/g;
  while ((m = ymd.exec(s))) add(m.index, validDate(+m[1], +m[2], +m[3]), m[0].length);

  const dmy = /\b(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})\b/g;
  while ((m = dmy.exec(s))) add(m.index, validDate(fullYear(m[3]), +m[2], +m[1]), m[0].length);

  const dMonY = /\b(\d{1,2})[\s-]*([A-Za-z]{3,9})[\s,-]*(\d{4}|\d{2})\b/g;
  while ((m = dMonY.exec(s))) {
    const month = MONTHS[m[2].toLowerCase()];
    if (month) add(m.index, validDate(fullYear(m[3]), month, +m[1]), m[0].length);
  }

  const monY = /\b([A-Za-z]{3,9})[\s.,-]*(\d{4}|\d{2})\b/g;
  while ((m = monY.exec(s))) {
    const month = MONTHS[m[1].toLowerCase()];
    if (month) {
      const y = fullYear(m[2]);
      add(m.index, validDate(y, month, lastDay(y, month)), m[0].length);
    }
  }

  const my = /(?<![\d/.-])(\d{1,2})[/.-](20\d{2})\b/g;
  while ((m = my.exec(s))) {
    const y = +m[2];
    add(m.index, validDate(y, +m[1], lastDay(y, +m[1])), m[0].length);
  }

  const compact = /\b(20\d{2})(\d{2})(\d{2})\b/g;
  while ((m = compact.exec(s))) add(m.index, validDate(+m[1], +m[2], +m[3]), m[0].length);

  // Keep the longest match and drop any that overlap it.
  const kept = [];
  for (const d of found.sort((a, b) => b.end - b.index - (a.end - a.index))) {
    if (!kept.some((k) => d.index < k.end && k.index < d.end)) kept.push(d);
  }
  return kept.sort((a, b) => a.index - b.index);
}

const EXPIRY_KEYS = /(exp(?:iry|ire|ired)?(?:\s*date)?|e\.?x\.?p\.?|use\s*by|best\s*before|b\.?b\.?e?|tarikh\s*luput|luput)/i;
const MFG_KEYS = /(mfg|mfd|manufactur\w*|prod(?:uction)?\s*date|tarikh\s*(?:buat|pengeluaran)|made\s*on|packed)/i;
const LOT_KEYS = /(?:lot|batch|b\/n|l\/n|bn|ln)\s*(?:no|number|num|#)?\.?\s*[:#.\-]?\s*/i;

// Lot / batch number following a label such as "LOT NO:" or "BATCH".
export function findLot(text) {
  for (const line of String(text).split(/\n/)) {
    const m = line.match(
      new RegExp(`(?:^|[^A-Za-z])${LOT_KEYS.source}([A-Z0-9][A-Z0-9\\-/.]{0,40})(?:\\s([0-9][A-Z0-9\\-/.]{1,20}))?`, "i")
    );
    if (m) {
      // OCR often splits a lot number ("RB 7781"): join a letters-only prefix.
      const joined = !/\d/.test(m[1]) && m[2] ? m[1] + m[2] : m[1];
      const value = joined.replace(/[.\-/]+$/, "").toUpperCase();
      if (/\d/.test(value) && !/^(NO|NUMBER)$/i.test(value)) return value;
    }
  }
  return null;
}

// Expiry date: a date on a line labelled EXP/expiry (or the next line);
// otherwise the latest date that isn't labelled as manufacturing date.
export function findExpiry(text) {
  const lines = String(text).split(/\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const key = line.match(EXPIRY_KEYS);
    if (!key) continue;
    const after = line.slice(key.index + key[0].length);
    const dates = findDates(after);
    if (dates.length) return dates[0].iso;
    const next = findDates(lines[i + 1] ?? "");
    if (next.length && !MFG_KEYS.test(lines[i + 1])) return next[0].iso;
  }
  const candidates = lines
    .filter((line) => !MFG_KEYS.test(line))
    .flatMap((line) => findDates(line).map((d) => d.iso));
  return candidates.sort().at(-1) ?? null;
}

const normalizeCode = (s) => String(s).toUpperCase().replace(/[^A-Z0-9]/g, "");

// Finds known items mentioned in a line: by code (tolerating spaces/dashes and
// O/0 confusion) or by full item name.
export function matchItems(line, items) {
  const compact = normalizeCode(line);
  const compactDigits = digitize(compact);
  const lower = String(line).toLowerCase();
  const hits = [];
  for (const item of items) {
    const code = normalizeCode(item.item_code);
    if (code.length < 2) continue;
    const pos = compact.indexOf(code) >= 0 ? compact.indexOf(code) : compactDigits.indexOf(digitize(code));
    const nameHit = item.item_name && item.item_name.length >= 4 && lower.includes(item.item_name.toLowerCase());
    if (pos >= 0 || nameHit) hits.push({ item, score: (pos >= 0 ? 2 : 0) + (nameHit ? 1 : 0) + code.length / 100 });
  }
  return hits.sort((a, b) => b.score - a.score).map((h) => h.item);
}

const UNIT_WORDS = "kg|kgs|g|gm|l|ltr|litre|liter|ml|pcs|pc|unit|units|box|boxes|ctn|carton|bag|bags|drum|drums|set|sets|roll|rolls|pack|packs|pkt|m|mtr|ea|nos|tin|tins|pail|pails";

// Quantity in a line: a number next to a unit, or after QTY, else the last
// plain number that isn't part of a date, code or lot.
export function findQuantity(line, { exclude = [] } = {}) {
  let s = String(line);
  for (const token of exclude.filter(Boolean)) s = s.split(token).join(" ");
  for (const d of findDates(s)) s = s.slice(0, d.index) + " ".repeat(10) + s.slice(d.index + 10);
  const qtyKey = s.match(/\b(?:qty|quantity|kuantiti|net\s*(?:wt|weight)?)\s*[:.]?\s*([\d.,]+)/i);
  if (qtyKey) return parseNumber(qtyKey[1]);
  const withUnit = [...s.matchAll(new RegExp(`(?<![A-Za-z0-9-])(\\d[\\d,]*(?:\\.\\d+)?)\\s*(?:${UNIT_WORDS})\\b`, "gi"))];
  if (withUnit.length) return parseNumber(withUnit.at(-1)[1]);
  const plain = [...s.matchAll(/(?<![A-Za-z0-9\-/.])(\d[\d,]*(?:\.\d+)?)(?![A-Za-z0-9\-/])/g)].map((m) => parseNumber(m[1]));
  const sensible = plain.filter((n) => n > 0 && n < 1e7);
  return sensible.length ? sensible.at(-1) : null;
}

function parseNumber(raw) {
  const s = String(raw).replace(/,(?=\d{3}\b)/g, "").replace(/,/g, ".");
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

// ---------------------------------------------------------------------------

// Product / batch label: lot, expiry and (if printed) a known item.
export function parseLabel(text, items = []) {
  const lines = String(text).split(/\n/).filter((l) => l.trim());
  const item = lines.map((l) => matchItems(l, items)[0]).find(Boolean) ?? null;
  return { lot_no: findLot(text), expiry_date: findExpiry(text), item };
}

const COMPANY = /\b(sdn\.?\s*bhd|bhd|berhad|enterprise|trading|ltd|limited|inc|corp|co\.|industries|industry|resources|supplies|supply)\b/i;
const DOC_NO = /(?:d\s*[/.]?\s*o\.?|delivery\s*order|invoice|inv|p\.?\s*o\.?|purchase\s*order|ref(?:erence)?|doc(?:ument)?)\s*(?:no|number|#)?\.?\s*[:#.]?\s*([A-Z0-9][A-Z0-9\-/]{2,30})/i;

// Supplier delivery order / invoice: header plus one line per known item.
export function parseDocument(text, items = [], { ownName = "samwoo" } = {}) {
  const lines = String(text).split(/\n/).map((l) => l.trim()).filter(Boolean);
  const supplierLine = lines.find((l) => COMPANY.test(l) && !l.toLowerCase().includes(ownName));
  const refMatch = lines.map((l) => l.match(DOC_NO)).find((m) => m && /\d/.test(m[1]));

  const out = [];
  lines.forEach((line, i) => {
    const matched = matchItems(line, items);
    if (!matched.length) return;
    const item = matched[0];
    const nearby = [line, lines[i + 1] ?? ""].join("\n");
    const lot = findLot(line) ?? (matchItems(lines[i + 1] ?? "", items).length ? null : findLot(lines[i + 1] ?? ""));
    const expiry = findDates(line).length ? findExpiry(line) : EXPIRY_KEYS.test(lines[i + 1] ?? "") ? findExpiry(nearby) : null;
    out.push({
      item_id: item.id,
      quantity: findQuantity(line, { exclude: [item.item_code, lot] }),
      lot_no: lot ?? "",
      expiry_date: expiry ?? "",
      raw: line,
    });
  });

  return {
    supplier: supplierLine ? supplierLine.replace(/\s{2,}/g, " ") : "",
    reference: refMatch ? refMatch[1].toUpperCase() : "",
    lines: out,
  };
}

// Unlabelled lot number in a table row: a token mixing letters and digits
// (or with a dash), that isn't the item code, a date, a unit or a quantity.
export function findLooseLot(line, item) {
  const skip = new Set([normalizeCode(item?.item_code ?? "")]);
  for (const word of String(item?.item_name ?? "").split(/\s+/)) skip.add(normalizeCode(word));
  const dateSpans = findDates(line);
  for (const m of String(line).matchAll(/[A-Za-z0-9][A-Za-z0-9\-/]{2,30}/g)) {
    const token = m[0].replace(/[-/]+$/, "");
    if (dateSpans.some((d) => m.index >= d.index && m.index < d.end)) continue;
    if (skip.has(normalizeCode(token))) continue;
    const hasDigit = /\d/.test(token);
    const hasLetter = /[A-Za-z]/.test(token);
    if (!hasDigit || (!hasLetter && !token.includes("-"))) continue;
    if (new RegExp(`^\\d+(?:${UNIT_WORDS})$`, "i").test(token)) continue;
    return token.toUpperCase();
  }
  return null;
}

// Paper stock list / count sheet: one row per line that names a known item.
// Department headings (e.g. "PIG WH") apply to the lines below them.
export function parseStockList(text, items = [], warehouses = []) {
  const lines = String(text).split(/\n/).map((l) => l.trim()).filter(Boolean);
  let department = "";
  const rows = [];
  for (const line of lines) {
    const dept = warehouses.find((w) => new RegExp(`\\b${w.name.replace(/\s+/g, "\\s*")}\\b`, "i").test(line));
    const matched = matchItems(line, items);
    if (dept && !matched.length) {
      department = dept.code;
      continue;
    }
    if (!matched.length) continue;
    const item = matched[0];
    const lot = findLot(line) ?? findLooseLot(line, item);
    rows.push({
      item_id: item.id,
      warehouse: dept?.code ?? department,
      lot_no: lot ?? "",
      expiry_date: findDates(line).length ? findExpiry(line) ?? "" : "",
      quantity: findQuantity(line, { exclude: [item.item_code, lot] }),
      raw: line,
    });
  }
  return { rows };
}
