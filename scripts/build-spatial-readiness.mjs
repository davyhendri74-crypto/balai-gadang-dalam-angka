#!/usr/bin/env node
/**
 * Build a transparent spatial-data readiness report from the layer catalog.
 * This measures registry completeness, not real-world geographic coverage.
 * Usage: node scripts/build-spatial-readiness.mjs [catalog.json] [output-directory]
 */
import fs from "node:fs";
import path from "node:path";

const catalogPath = process.argv[2] || "data/spatial-layer-catalog.json";
const outputDir = process.argv[3] || "artifacts/spatial-readiness";
const fail = message => { console.error("FAIL:", message); process.exit(1); };
if (!fs.existsSync(catalogPath)) fail("Catalog tidak ditemukan: " + catalogPath);
let catalog;
try { catalog = JSON.parse(fs.readFileSync(catalogPath, "utf8")); }
catch (error) { fail("JSON catalog tidak valid: " + error.message); }
if (catalog.schema_version !== "1.0" || !Array.isArray(catalog.layers)) fail("Catalog harus memiliki schema_version 1.0 dan array layers.");

const errors = [], warnings = [], ids = new Set();
const allowedAvailability = ["planned", "registered", "available"];
const allowedVerification = ["draft", "in_review", "verified", "rejected"];
const allowedPublication = ["private", "internal", "public"];
const allowedSensitivity = ["public", "internal", "confidential", "personal"];
const exists = value => typeof value === "string" && fs.existsSync(path.resolve(value));
for (const [index, layer] of catalog.layers.entries()) {
  const label = "layers[" + index + "]";
  if (!layer || typeof layer !== "object") { errors.push(label + " harus berupa objek."); continue; }
  for (const key of ["layer_id", "name", "theme", "availability_status", "verification_status", "publication_status", "sensitivity", "required_evidence"]) {
    if (layer[key] === undefined || layer[key] === null || layer[key] === "") errors.push(label + ": " + key + " wajib diisi.");
  }
  if (typeof layer.layer_id === "string") {
    if (!/^[a-z0-9][a-z0-9-]+$/.test(layer.layer_id)) errors.push(label + ": layer_id harus slug huruf kecil/angka/hyphen.");
    if (ids.has(layer.layer_id)) errors.push(label + ": layer_id duplikat " + layer.layer_id);
    ids.add(layer.layer_id);
  }
  if (!allowedAvailability.includes(layer.availability_status)) errors.push(label + ": availability_status tidak dikenal.");
  if (!allowedVerification.includes(layer.verification_status)) errors.push(label + ": verification_status tidak dikenal.");
  if (!allowedPublication.includes(layer.publication_status)) errors.push(label + ": publication_status tidak dikenal.");
  if (!allowedSensitivity.includes(layer.sensitivity)) errors.push(label + ": sensitivity tidak dikenal.");
  if (!Array.isArray(layer.target_geography) || !layer.target_geography.length) errors.push(label + ": target_geography wajib berupa array nonkosong.");
  if (!Array.isArray(layer.required_evidence) || !layer.required_evidence.length || layer.required_evidence.some(x => typeof x !== "string" || !x.trim())) errors.push(label + ": required_evidence wajib berupa daftar bukti.");
  if (layer.availability_status === "available") {
    if (!exists(layer.data_file)) errors.push(label + ": layer available harus menunjuk data_file yang ada.");
    if (!exists(layer.metadata_file)) errors.push(label + ": layer available harus menunjuk metadata_file yang ada.");
    if (layer.verification_status !== "verified") errors.push(label + ": layer available harus berstatus verified.");
  }
  if (layer.publication_status === "public" && (layer.availability_status !== "available" || layer.verification_status !== "verified" || layer.sensitivity !== "public")) {
    errors.push(label + ": publikasi public mensyaratkan data tersedia, verified, dan sensitivity public.");
  }
  if (layer.availability_status === "planned") warnings.push(layer.layer_id + ": kebutuhan layer masih planned; belum ada data produksi yang diregistrasi.");
  if (layer.availability_status === "registered" && layer.verification_status !== "verified") warnings.push(layer.layer_id + ": metadata/layer terdaftar tetapi belum terverifikasi.");
}

const total = catalog.layers.length;
const available = catalog.layers.filter(x => x.availability_status === "available").length;
const verified = catalog.layers.filter(x => x.verification_status === "verified").length;
const publicLayers = catalog.layers.filter(x => x.publication_status === "public").length;
const ready = catalog.layers.filter(x => x.availability_status === "available" && x.verification_status === "verified" && x.publication_status === "public" && x.sensitivity === "public").length;
const report = {
  report_version: "1.0",
  catalog_id: catalog.catalog_id || null,
  generated_at: new Date().toISOString(),
  interpretation: "Readiness mengukur status registrasi layer dalam katalog ini, bukan kelengkapan cakupan wilayah atau kualitas spasial lapangan.",
  totals: { layers: total, planned: catalog.layers.filter(x => x.availability_status === "planned").length, registered: catalog.layers.filter(x => x.availability_status === "registered").length, available: available, verified, public: publicLayers, publication_ready: ready, errors: errors.length, warnings: warnings.length },
  readiness_percent: total ? Math.round(ready / total * 10000) / 100 : 0,
  layers: catalog.layers.map(x => ({
    layer_id: x.layer_id, name: x.name, theme: x.theme, target_geography: x.target_geography,
    availability_status: x.availability_status, verification_status: x.verification_status,
    publication_status: x.publication_status, sensitivity: x.sensitivity,
    required_evidence: x.required_evidence,
    data_file_registered: typeof x.data_file === "string" && x.data_file.length > 0,
    metadata_file_registered: typeof x.metadata_file === "string" && x.metadata_file.length > 0
  })),
  errors, warnings
};
fs.mkdirSync(outputDir, { recursive: true });
fs.writeFileSync(path.join(outputDir, "spatial-readiness.json"), JSON.stringify(report, null, 2) + "\n");
const lines = [
  "# Spatial Data Readiness",
  "",
  "> " + report.interpretation,
  "",
  "- Katalog: " + (report.catalog_id || "tidak ditentukan"),
  "- Dibuat: " + report.generated_at,
  "- Total layer terdaftar: " + total,
  "- Planned / registered / available: " + report.totals.planned + " / " + report.totals.registered + " / " + report.totals.available,
  "- Verified: " + verified,
  "- Public: " + publicLayers,
  "- Publication-ready: " + ready + " (" + report.readiness_percent + "%)",
  "- Errors / warnings: " + errors.length + " / " + warnings.length,
  "",
  "## Layer inventory",
  "",
  "| Layer | Tema | Ketersediaan | Verifikasi | Publikasi | Sensitivitas |",
  "|---|---|---|---|---|---|",
  ...catalog.layers.map(x => "| " + x.layer_id + " | " + x.theme + " | " + x.availability_status + " | " + x.verification_status + " | " + x.publication_status + " | " + x.sensitivity + " |"),
  "",
  "## Required evidence gaps",
  "",
  ...catalog.layers.flatMap(x => ["### " + x.name, ...x.required_evidence.map(e => "- [ ] " + e), ""]),
  "## Validation findings",
  "",
  ...(errors.length ? errors.map(x => "- ERROR: " + x) : ["- Tidak ada kesalahan struktur katalog."]),
  ...(warnings.length ? warnings.map(x => "- WARNING: " + x) : ["- Tidak ada peringatan."]),
  "",
  "Readiness 0% berarti belum ada layer yang memenuhi seluruh syarat publikasi dalam katalog; angka ini bukan penilaian bahwa wilayah tidak memiliki data."
];
fs.writeFileSync(path.join(outputDir, "spatial-readiness.md"), lines.join("\n") + "\n");
console.log("Spatial Readiness report generated");
console.log(JSON.stringify(report.totals));
if (errors.length) process.exit(1);
