#!/usr/bin/env node
/**
 * Build a reproducible, descriptive coverage report from an indicator CSV.
 * This reports observed records only; it never infers that unobserved data are zero.
 * Usage: node scripts/build-observatory-report.mjs input.csv [output-directory]
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const registry = JSON.parse(fs.readFileSync(path.join(root, "data", "indicator-registry.json"), "utf8"));
const input = process.argv[2];
const outputDir = path.resolve(process.cwd(), process.argv[3] ?? "data/observatory");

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
      throw new Error("Karakter tidak valid setelah kutip penutup CSV.");
    }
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
  if (cell.length || row.length || closedQuote) {
    row.push(cell);
    if (row.some(v => v.trim() !== "")) rows.push(row);
  }
  if (!rows.length) throw new Error("CSV kosong.");
  const headers = rows.shift().map(v => v.trim());
  if (headers.some(v => !v) || new Set(headers).size !== headers.length) throw new Error("Header CSV kosong atau duplikat.");
  return rows.map((values, i) => {
    if (values.length !== headers.length) throw new Error("Jumlah kolom tidak konsisten pada baris " + (i + 2) + ".");
    return Object.fromEntries(headers.map((h, j) => [h, values[j].trim()]));
  });
}

if (!input) {
  console.error("Gunakan: node scripts/build-observatory-report.mjs input.csv [output-directory]");
  process.exit(2);
}
const inputPath = path.resolve(process.cwd(), input);
if (!fs.existsSync(inputPath)) { console.error("File tidak ditemukan:", inputPath); process.exit(2); }

let records;
try { records = parseCsv(fs.readFileSync(inputPath, "utf8")); }
catch (error) { console.error("FAIL:", error.message); process.exit(1); }
const required = registry.record_contract.required_columns;
const missing = required.filter(h => !Object.hasOwn(records[0] ?? {}, h));
if (missing.length) { console.error("Kolom wajib tidak tersedia:", missing.join(", ")); process.exit(1); }

const countBy = (items, key) => Object.fromEntries([...new Set(items.map(x => x[key] || "(kosong)"))].sort().map(k => [k, items.filter(x => (x[key] || "(kosong)") === k).length]));
const indicators = registry.indicators.map(spec => {
  const subset = records.filter(r => r.indicator_code === spec.code);
  const years = [...new Set(subset.map(r => r.year))].sort();
  return {
    code: spec.code, name: spec.name, domain: spec.domain, unit: spec.unit,
    record_count: subset.length,
    years_observed: years,
    geography_levels_observed: [...new Set(subset.map(r => r.geography_level))].sort(),
    geography_codes_observed: [...new Set(subset.map(r => r.geography_code))].sort(),
    populated_values: subset.filter(r => r.value !== "").length,
    missing_values: subset.filter(r => r.value === "").length,
    verification_status: countBy(subset, "verification_status"),
    data_types: countBy(subset, "data_type"),
    source_classes: countBy(subset, "source_class")
  };
});
const report = {
  report_schema_version: "1.0.0",
  report_type: "observed_indicator_coverage",
  generated_at: new Date().toISOString(),
  input_file: path.basename(inputPath),
  interpretation: "Ringkasan cakupan observasi yang ditemukan dalam berkas masukan. Tidak menyimpulkan bahwa indikator/tahun yang tidak muncul bernilai nol atau pasti wajib tersedia.",
  totals: {
    records: records.length,
    registered_indicators: registry.indicators.length,
    indicators_with_records: indicators.filter(x => x.record_count > 0).length,
    populated_values: records.filter(r => r.value !== "").length,
    missing_values: records.filter(r => r.value === "").length,
    verified_records: records.filter(r => r.verification_status === "verified").length,
    distinct_years: [...new Set(records.map(r => r.year))].sort(),
    distinct_geographies: [...new Set(records.map(r => r.geography_code))].sort().length,
    distinct_sources: [...new Set(records.map(r => r.source_name).filter(Boolean))].sort().length
  },
  record_counts_by_verification_status: countBy(records, "verification_status"),
  record_counts_by_data_type: countBy(records, "data_type"),
  indicators
};
const escapeMd = value => String(value).replaceAll("|", "\\|").replaceAll("\n", " ");
const lines = [
  "# Balai Gadang Data Observatory",
  "",
  "- Dibuat: " + report.generated_at,
  "- Berkas masukan: `" + report.input_file + "`",
  "- Rekaman: **" + report.totals.records + "**",
  "- Indikator terdaftar: **" + report.totals.registered_indicators + "**",
  "- Indikator dengan observasi: **" + report.totals.indicators_with_records + "**",
  "- Nilai terisi: **" + report.totals.populated_values + "**",
  "- Nilai kosong: **" + report.totals.missing_values + "**",
  "- Rekaman berstatus verified: **" + report.totals.verified_records + "**",
  "- Kode wilayah teramati: **" + report.totals.distinct_geographies + "**",
  "- Sumber berbeda: **" + report.totals.distinct_sources + "**",
  "",
  "> " + report.interpretation,
  "",
  "## Cakupan indikator teramati",
  "",
  "| Kode | Indikator | Rekaman | Tahun teramati | Nilai terisi | Kosong |",
  "|---|---|---:|---|---:|---:|"
];
for (const item of indicators) {
  lines.push("| " + [item.code, escapeMd(item.name), item.record_count, item.years_observed.join(", ") || "—", item.populated_values, item.missing_values].join(" | ") + " |");
}
lines.push("", "## Status verifikasi", "", ...Object.entries(report.record_counts_by_verification_status).map(([k, v]) => "- " + k + ": " + v));
lines.push("", "## Jenis data", "", ...Object.entries(report.record_counts_by_data_type).map(([k, v]) => "- " + k + ": " + v));
lines.push("", "## Catatan", "", "- Laporan bersifat deskriptif dan hanya merangkum rekaman pada berkas masukan.", "- Tahun atau wilayah yang tidak muncul tidak otomatis berarti bernilai nol.", "- Status verifikasi berasal dari berkas sumber; laporan ini tidak mengesahkan kebenaran angka.", "- Gunakan validator indikator sebelum proses publikasi.", "");
fs.mkdirSync(outputDir, { recursive: true });
fs.writeFileSync(path.join(outputDir, "observatory-report.json"), JSON.stringify(report, null, 2) + "\n");
fs.writeFileSync(path.join(outputDir, "observatory-report.md"), lines.join("\n"));
console.log("PASS: laporan observatory dibuat.");
console.log("Records:", report.totals.records, "| indicators with records:", report.totals.indicators_with_records);
console.log("JSON:", path.join(outputDir, "observatory-report.json"));
console.log("Markdown:", path.join(outputDir, "observatory-report.md"));
