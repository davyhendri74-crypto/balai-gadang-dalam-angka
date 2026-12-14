#!/usr/bin/env node
/**
 * Validate source-discovery registry. It does not test live availability,
 * authenticate publisher identity, or certify dataset contents/licensing.
 * Usage: node scripts/validate-source-registry.mjs [registry.json]
 */
import fs from "node:fs";

const file = process.argv[2] || "data/source-registry.json";
const errors = [], warnings = [], ids = new Set();
const fail = message => { console.error("FAIL:", message); process.exit(1); };
if (!fs.existsSync(file)) fail("Registry tidak ditemukan: " + file);
let registry;
try { registry = JSON.parse(fs.readFileSync(file, "utf8")); }
catch (e) { fail("JSON tidak valid: " + e.message); }
if (registry.schema_version !== "1.0" || !Array.isArray(registry.sources)) fail("schema_version 1.0 dan array sources wajib ada.");
const dateOk = value => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y,m,d] = value.split("-").map(Number);
  const dt = new Date(Date.UTC(y,m-1,d));
  return dt.getUTCFullYear()===y && dt.getUTCMonth()===m-1 && dt.getUTCDate()===d;
};
for (const [i, source] of registry.sources.entries()) {
  const p = "sources[" + i + "]";
  if (!source || typeof source !== "object" || Array.isArray(source)) { errors.push(p + " harus objek."); continue; }
  for (const key of ["source_id","publisher","source_class","portal_url","discovery_url","themes","expected_products","geographic_caution","access_mode","status","license_review"]) {
    if (source[key] === undefined || source[key] === null || source[key] === "") errors.push(p + ": " + key + " wajib diisi.");
  }
  if (typeof source.source_id === "string") {
    if (!/^[a-z0-9][a-z0-9-]+$/.test(source.source_id)) errors.push(p + ": source_id harus slug.");
    if (ids.has(source.source_id)) errors.push(p + ": source_id duplikat " + source.source_id);
    ids.add(source.source_id);
  }
  for (const key of ["portal_url","discovery_url"]) {
    try { const u = new URL(source[key]); if (u.protocol !== "https:") errors.push(p + ": " + key + " wajib HTTPS."); }
    catch { errors.push(p + ": " + key + " bukan URL valid."); }
  }
  for (const key of ["themes","expected_products"]) if (!Array.isArray(source[key]) || source[key].length === 0 || source[key].some(v => typeof v !== "string" || !v.trim())) errors.push(p + ": " + key + " harus array teks nonkosong.");
  if (!["candidate","dataset-identified","acquired","verified","retired"].includes(source.status)) errors.push(p + ": status tidak dikenal.");
  if (source.status === "candidate" && source.last_dataset_verified !== null) warnings.push(source.source_id + ": candidate sebaiknya tidak mengklaim verifikasi dataset.");
  if (["dataset-identified","acquired","verified"].includes(source.status) && !dateOk(source.last_dataset_verified)) errors.push(p + ": status " + source.status + " wajib memiliki last_dataset_verified tanggal valid.");
  if (source.status === "verified" && source.license_review !== "passed") errors.push(p + ": status verified mensyaratkan license_review passed.");
  if (source.license_review === "passed" && source.status !== "verified") warnings.push(source.source_id + ": lisensi passed tetapi sumber belum verified.");
  if (!source.geographic_caution || !source.access_mode) errors.push(p + ": geographic_caution dan access_mode wajib menjelaskan batas pemanfaatan.");
}
if (!dateOk(registry.last_reviewed)) errors.push("last_reviewed harus tanggal kalender YYYY-MM-DD.");
console.log("Official Source Registry Quality Gate");
console.log("Sources:", Array.isArray(registry.sources) ? registry.sources.length : 0);
console.log("Errors:", errors.length, "| Warnings:", warnings.length);
warnings.forEach(x => console.warn("WARN:", x));
errors.forEach(x => console.error("FAIL:", x));
if (errors.length) process.exit(1);
console.log("PASS: struktur source registry valid.");
console.log("NOTE: kelulusan tidak memeriksa ketersediaan URL secara live, otoritas penerbit, isi dataset, cakupan wilayah, atau lisensi.");
