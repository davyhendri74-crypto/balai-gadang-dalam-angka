#!/usr/bin/env node
/**
 * Build a source-traceable evidence ledger with deterministic record fingerprints.
 * Hashes support integrity checks; they do not prove that a source is truthful.
 * Usage: node scripts/build-evidence-registry.mjs input.csv [output.json]
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const registry = JSON.parse(fs.readFileSync(path.join(root, "data", "indicator-registry.json"), "utf8"));
const input = process.argv[2];
const output = path.resolve(process.cwd(), process.argv[3] ?? "data/observatory/evidence-registry.json");
const sha256 = value => crypto.createHash("sha256").update(value).digest("hex");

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
    if (closedQuote && ![",", "\n", "\r", " ", "\t"].includes(c)) throw new Error("Karakter tidak valid setelah kutip penutup CSV.");
    if (c === '"' && cell.length === 0 && !closedQuote) quoted = true;
    else if (c === '"') throw new Error("Kutip CSV hanya boleh membuka nilai di awal kolom.");
    else if (c === ",") { row.push(cell); cell = ""; closedQuote = false; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      if (row.some(v => v.trim() !== "")) rows.push(row);
      row = []; cell = ""; closedQuote = false;
    } else if (!closedQuote) cell += c;
  }
  if (quoted) throw new Error("CSV memiliki kutip yang tidak ditutup.");
  if (cell.length || row.length || closedQuote) { row.push(cell); if (row.some(v => v.trim() !== "")) rows.push(row); }
  if (!rows.length) throw new Error("CSV kosong.");
  const headers = rows.shift().map(v => v.trim());
  if (headers.some(v => !v) || new Set(headers).size !== headers.length) throw new Error("Header kosong atau duplikat.");
  return rows.map((values, i) => {
    if (values.length !== headers.length) throw new Error("Jumlah kolom tidak konsisten pada baris " + (i + 2) + ".");
    return Object.fromEntries(headers.map((h, j) => [h, values[j].trim()]));
  });
}
if (!input) { console.error("Gunakan: node scripts/build-evidence-registry.mjs input.csv [output.json]"); process.exit(2); }
const inputPath = path.resolve(process.cwd(), input);
if (!fs.existsSync(inputPath)) { console.error("File tidak ditemukan:", inputPath); process.exit(2); }
const raw = fs.readFileSync(inputPath);
let records;
try { records = parseCsv(raw.toString("utf8")); }
catch (error) { console.error("FAIL:", error.message); process.exit(1); }
const required = registry.record_contract.required_columns;
const missing = required.filter(h => !Object.hasOwn(records[0] ?? {}, h));
if (missing.length) { console.error("Kolom wajib tidak tersedia:", missing.join(", ")); process.exit(1); }

const evidence = records.map(record => {
  const spec = registry.indicators.find(item => item.code === record.indicator_code);
  if (!spec) throw new Error("Indikator tidak terdaftar: " + record.indicator_code);
  const canonical = Object.fromEntries(Object.keys(record).sort().map(key => [key, record[key]]));
  return {
    evidence_id: "sha256:" + sha256(JSON.stringify(canonical)),
    indicator_code: record.indicator_code,
    indicator_name: spec.name,
    year: record.year,
    geography_code: record.geography_code,
    geography_level: record.geography_level,
    reference_period: record.reference_period,
    source: {
      source_class: record.source_class,
      source_name: record.source_name,
      source_url: record.source_url || null,
      extracted_at: record.extracted_at
    },
    data_type: record.data_type,
    verification_status: record.verification_status,
    method: record.method || null
  };
}).sort((a, b) => a.evidence_id.localeCompare(b.evidence_id));

const ids = evidence.map(x => x.evidence_id);
if (new Set(ids).size !== ids.length) {
  console.error("FAIL: fingerprint duplikat ditemukan; periksa rekaman masukan.");
  process.exit(1);
}
const ledger = {
  schema_version: "1.0.0",
  ledger_type: "indicator_evidence_registry",
  generated_at: new Date().toISOString(),
  input: {
    file_name: path.basename(inputPath),
    sha256: sha256(raw)
  },
  record_count: evidence.length,
  integrity_note: "Fingerprint membantu mendeteksi perubahan rekaman. Hash tidak membuktikan kebenaran sumber, keaslian dokumen eksternal, atau validitas metodologi.",
  evidence
};
fs.mkdirSync(path.dirname(output), { recursive: true });
fs.writeFileSync(output, JSON.stringify(ledger, null, 2) + "\n");
console.log("PASS: Evidence Registry dibuat.");
console.log("Records:", ledger.record_count);
console.log("Input SHA-256:", ledger.input.sha256);
console.log("Output:", output);
