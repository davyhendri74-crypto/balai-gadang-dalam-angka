#!/usr/bin/env node
/**
 * Quality gate for Balai Gadang indicator CSV.
 * Usage: node scripts/validate-indicators.mjs path/to/indicators.csv
 * Required CSV headers are defined in data/indicator-registry.json.
 * This validates structure and consistency; it does not certify source truth.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const registryPath = path.join(root, "data", "indicator-registry.json");
const registry = JSON.parse(fs.readFileSync(registryPath, "utf8"));
const input = process.argv[2];

function parseCsv(text) {
  const rows = [];
  let row = [], cell = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n") { row.push(cell.replace(/\r$/, "")); if (row.some(v => v !== "")) rows.push(row); row = []; cell = ""; }
    else cell += c;
  }
  if (quoted) throw new Error("CSV memiliki kutip yang tidak ditutup.");
  if (cell.length || row.length) { row.push(cell.replace(/\r$/, "")); if (row.some(v => v !== "")) rows.push(row); }
  if (!rows.length) throw new Error("CSV kosong.");
  const headers = rows.shift().map(h => h.trim());
  if (new Set(headers).size !== headers.length) throw new Error("Nama kolom duplikat.");
  return rows.map((values, i) => Object.fromEntries(headers.map((h, j) => [h, (values[j] ?? "").trim()])));
}

function fail(message) { console.error("FAIL:", message); }
if (!input) {
  console.error("Gunakan: node scripts/validate-indicators.mjs path/to/indicators.csv");
  process.exit(2);
}
const file = path.resolve(process.cwd(), input);
if (!fs.existsSync(file)) { console.error("File tidak ditemukan:", file); process.exit(2); }

const records = parseCsv(fs.readFileSync(file, "utf8"));
const required = registry.record_contract.required_columns;
const headers = new Set(Object.keys(records[0] ?? {}));
const missingHeaders = required.filter(h => !headers.has(h));
if (missingHeaders.length) {
  fail("Kolom wajib tidak tersedia: " + missingHeaders.join(", "));
  process.exit(1);
}

const known = new Map(registry.indicators.map(item => [item.code, item]));
const seen = new Set();
const errors = [];
const warnings = [];
const keyOf = r => [r.indicator_code, r.year, r.geography_code, r.reference_period].join("|");

records.forEach((r, i) => {
  const line = i + 2;
  const add = msg => errors.push("Baris " + line + ": " + msg);
  const warn = msg => warnings.push("Baris " + line + ": " + msg);
  const spec = known.get(r.indicator_code);
  if (!spec) add("indicator_code tidak terdaftar: " + r.indicator_code);
  if (!/^\\d{4}$/.test(r.year)) add("year harus empat digit.");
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
  if (!r.extracted_at || Number.isNaN(Date.parse(r.extracted_at))) add("extracted_at wajib berupa tanggal/waktu yang valid.");
  if (["official", "administrative", "survey"].includes(r.data_type) && !r.source_url) warn("source_url kosong; lengkapi tautan atau referensi dokumen sumber.");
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
console.log("PASS: struktur dan konsistensi dasar lolos. Validitas sumber tetap memerlukan pemeriksaan manusia.");
