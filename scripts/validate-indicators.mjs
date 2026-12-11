#!/usr/bin/env node
/**
 * Quality gate for Balai Gadang indicator CSV.
 * Usage: node scripts/validate-indicators.mjs path/to/indicators.csv
 * Validates CSV syntax, registry rules and provenance; it cannot certify source truth.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const registry = JSON.parse(fs.readFileSync(path.join(root, "data", "indicator-registry.json"), "utf8"));
const input = process.argv[2];

function parseCsv(source) {
  const text = source.replace(/^\uFEFF/, "");
  const rows = [];
  let row = [], cell = "", quoted = false, closedQuote = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') { quoted = false; closedQuote = true; }
      else cell += c;
      continue;
    }
    if (closedQuote && c !== "," && c !== "\n" && c !== "\r" && c !== " " && c !== "\t") {
      throw new Error("Karakter tidak valid setelah kutip penutup pada posisi " + (i + 1) + ".");
    }
    if (c === '"' && cell.length === 0 && !closedQuote) quoted = true;
    else if (c === ",") { row.push(cell); cell = ""; closedQuote = false; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      if (row.some(v => v.trim() !== "")) rows.push(row);
      row = []; cell = ""; closedQuote = false;
    } else if (!closedQuote) cell += c;
  }
  if (quoted) throw new Error("CSV memiliki kutip yang tidak ditutup.");
  if (cell.length || row.length || closedQuote) {
    row.push(cell);
    if (row.some(v => v.trim() !== "")) rows.push(row);
  }
  if (!rows.length) throw new Error("CSV kosong.");
  const headers = rows.shift().map(h => h.trim());
  if (headers.some(h => !h)) throw new Error("Nama kolom tidak boleh kosong.");
  if (new Set(headers).size !== headers.length) throw new Error("Nama kolom duplikat.");
  return rows.map((values, i) => {
    if (values.length !== headers.length) {
      throw new Error("Baris " + (i + 2) + " memiliki " + values.length + " kolom; seharusnya " + headers.length + ".");
    }
    return Object.fromEntries(headers.map((h, j) => [h, values[j].trim()]));
  });
}

function isIsoDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/.test(value)) return false;
  const [year, month, day] = value.slice(0, 10).split("-").map(Number);
  const calendarDate = new Date(Date.UTC(year, month - 1, day));
  if (calendarDate.getUTCFullYear() !== year || calendarDate.getUTCMonth() !== month - 1 || calendarDate.getUTCDate() !== day) return false;
  return !value.includes("T") || !Number.isNaN(new Date(value).getTime());
}
function fail(message) { console.error("FAIL:", message); }
if (!input) {
  console.error("Gunakan: node scripts/validate-indicators.mjs path/to/indicators.csv");
  process.exit(2);
}
const file = path.resolve(process.cwd(), input);
if (!fs.existsSync(file)) { console.error("File tidak ditemukan:", file); process.exit(2); }

let records;
try { records = parseCsv(fs.readFileSync(file, "utf8")); }
catch (error) { fail(error.message); process.exit(1); }

const required = registry.record_contract.required_columns;
const headers = new Set(Object.keys(records[0] ?? {}));
const missingHeaders = required.filter(h => !headers.has(h));
if (missingHeaders.length) {
  fail("Kolom wajib tidak tersedia: " + missingHeaders.join(", "));
  process.exit(1);
}
const known = new Map(registry.indicators.map(item => [item.code, item]));
const seen = new Set(), errors = [], warnings = [];
const keyOf = r => [r.indicator_code, r.year, r.geography_code, r.reference_period].join("|");

records.forEach((r, i) => {
  const line = i + 2;
  const add = msg => errors.push("Baris " + line + ": " + msg);
  const warn = msg => warnings.push("Baris " + line + ": " + msg);
  const spec = known.get(r.indicator_code);
  if (!spec) add("indicator_code tidak terdaftar: " + r.indicator_code);
  if (!/^\d{4}$/.test(r.year) || Number(r.year) < 1900 || Number(r.year) > 2100) add("year harus empat digit dalam rentang 1900–2100.");
  if (r.value === "") warn("value kosong; dipertahankan sebagai missing, bukan nol.");
  else if (!Number.isFinite(Number(r.value))) add("value harus numerik atau kosong.");
  if (spec && r.unit !== spec.unit) add("unit tidak sesuai registry; seharusnya " + spec.unit + ".");
  if (!registry.geography_levels.includes(r.geography_level)) add("geography_level tidak dikenal.");
  if (spec && !spec.allowed_geography.includes(r.geography_level)) add("level wilayah tidak diizinkan untuk indikator ini.");
  if (!registry.source_classes.includes(r.source_class)) add("source_class tidak dikenal.");
  if (!registry.data_types.includes(r.data_type)) add("data_type tidak dikenal.");
  if (!registry.verification_statuses.includes(r.verification_status)) add("verification_status tidak dikenal.");
  if (!r.geography_code) add("geography_code wajib.");
  if (!r.source_name) add("source_name wajib.");
  if (!r.reference_period) add("reference_period wajib.");
  if (!isIsoDate(r.extracted_at)) add("extracted_at harus tanggal ISO yang valid (YYYY-MM-DD atau timestamp ISO).");
  if (r.source_url) {
    try { const url = new URL(r.source_url); if (!["http:", "https:"].includes(url.protocol)) add("source_url harus menggunakan HTTP atau HTTPS."); }
    catch { add("source_url bukan URL yang valid."); }
  }
  if (spec) {
    for (const field of spec.minimum_provenance ?? []) {
      if (!r[field]) add("metadata minimum indikator belum lengkap: " + field + ".");
    }
  }
  if (["derived", "estimate", "projection"].includes(r.data_type) && !r.method) add("method wajib untuk data turunan/estimasi/proyeksi.");
  if (r.data_type === "projection" && !/model|proyeksi|projection/i.test(r.method)) warn("method sebaiknya menjelaskan model proyeksi.");
  if (r.verification_status === "verified" && !r.source_name) add("data verified harus memiliki sumber.");
  const key = keyOf(r);
  if (seen.has(key)) add("duplikasi kunci indikator-tahun-wilayah-periode.");
  seen.add(key);
});
console.log("Balai Gadang Data Quality Gate");
console.log("Records:", records.length);
console.log("Indicators registered:", registry.indicators.length);
console.log("Errors:", errors.length, "| Warnings:", warnings.length);
warnings.forEach(w => console.warn("WARN:", w));
errors.forEach(fail);
if (errors.length) process.exit(1);
console.log("PASS: sintaks CSV, struktur dan konsistensi metadata lolos. Validitas sumber tetap memerlukan pemeriksaan manusia.");
