#!/usr/bin/env node
/**
 * Validate a GeoJSON layer together with its provenance/publication sidecar.
 * This is a metadata contract check, not proof of source authenticity or spatial accuracy.
 * Usage: node scripts/validate-spatial-package.mjs layer.geojson layer.metadata.json
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const [geoPath, metaPath] = process.argv.slice(2);
if (!geoPath || !metaPath) {
  console.error("Gunakan: node scripts/validate-spatial-package.mjs layer.geojson layer.metadata.json");
  process.exit(2);
}
for (const file of [geoPath, metaPath]) {
  if (!fs.existsSync(path.resolve(file))) { console.error("File tidak ditemukan:", file); process.exit(2); }
}
let meta, geo;
try {
  meta = JSON.parse(fs.readFileSync(metaPath, "utf8"));
  geo = JSON.parse(fs.readFileSync(geoPath, "utf8"));
} catch (e) { console.error("FAIL: JSON tidak valid:", e.message); process.exit(1); }

const errors = [], warnings = [];
const required = [
  "schema_version", "layer_id", "name", "theme", "geographic_coverage",
  "geometry_type", "crs", "publisher", "source", "extracted_at",
  "temporal_validity", "scale_or_resolution", "license", "verification_status",
  "publication_status", "sensitivity", "method", "data_file"
];
for (const key of required) if (meta[key] === undefined || meta[key] === null || meta[key] === "") errors.push("Metadata wajib belum diisi: " + key);
const nonempty = (v) => typeof v === "string" && v.trim().length > 0;
if (meta.schema_version !== "1.0") errors.push("schema_version harus 1.0.");
if (!nonempty(meta.layer_id) || !/^[a-z0-9][a-z0-9._-]+$/.test(meta.layer_id || "")) errors.push("layer_id harus berupa slug unik huruf kecil/angka.");
if (!meta.geographic_coverage || !nonempty(meta.geographic_coverage.admin_level) || !nonempty(meta.geographic_coverage.name)) errors.push("geographic_coverage wajib memuat admin_level dan name.");
if (meta.crs !== "OGC:CRS84") errors.push("crs harus OGC:CRS84 untuk GeoJSON RFC 7946 (longitude, latitude).");
if (!meta.source || !nonempty(meta.source.name) || !nonempty(meta.source.url)) errors.push("source wajib memuat name dan url.");
else { try { const u = new URL(meta.source.url); if (!["https:", "http:"].includes(u.protocol)) errors.push("source.url harus HTTP(S)."); } catch { errors.push("source.url bukan URL valid."); } }
if (!meta.publisher || !nonempty(meta.publisher.name)) errors.push("publisher.name wajib diisi.");
if (!meta.temporal_validity || !nonempty(meta.temporal_validity.valid_from)) errors.push("temporal_validity.valid_from wajib diisi; gunakan 'unknown' jika tidak diketahui.");
const dateFields = [meta.extracted_at, meta.temporal_validity?.valid_from, meta.temporal_validity?.valid_to].filter(v => v && v !== "unknown");
for (const value of dateFields) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) { errors.push("Tanggal harus berformat YYYY-MM-DD: " + value); continue; }
  const [, year, month, day] = match;
  const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  if (date.getUTCFullYear() !== Number(year) || date.getUTCMonth() !== Number(month) - 1 || date.getUTCDate() !== Number(day)) errors.push("Tanggal kalender tidak valid: " + value);
}
if (!["draft","in_review","verified","rejected"].includes(meta.verification_status)) errors.push("verification_status tidak dikenal.");
if (!["private","internal","public"].includes(meta.publication_status)) errors.push("publication_status harus private/internal/public.");
if (!["public","internal","confidential","personal"].includes(meta.sensitivity)) errors.push("sensitivity tidak dikenal.");
if (meta.publication_status === "public" && (meta.verification_status !== "verified" || ["confidential","personal"].includes(meta.sensitivity))) errors.push("Layer public harus verified dan tidak boleh bersifat confidential/personal.");
if (meta.data_file !== path.basename(geoPath)) errors.push("data_file harus sama dengan nama file GeoJSON yang diuji.");
if (!nonempty(meta.geometry_type)) errors.push("geometry_type wajib diisi.");
if (!nonempty(meta.theme)) errors.push("theme wajib berupa teks yang bermakna.");
if (!nonempty(meta.scale_or_resolution)) errors.push("scale_or_resolution wajib dijelaskan; gunakan 'unknown' bila belum diketahui.");
if (!nonempty(meta.license)) errors.push("license wajib dicatat; gunakan 'unknown' bila belum diketahui.");
if (!nonempty(meta.method)) errors.push("method wajib menjelaskan metode atau alasan data belum diketahui.");
if (!meta.temporal_validity || typeof meta.temporal_validity !== "object") errors.push("temporal_validity wajib berupa objek.");
if (!meta.geographic_coverage || typeof meta.geographic_coverage !== "object") errors.push("geographic_coverage wajib berupa objek.");
if (!meta.source || typeof meta.source !== "object") errors.push("source wajib berupa objek.");
if (!meta.publisher || typeof meta.publisher !== "object") errors.push("publisher wajib berupa objek.");
if (geo.type !== "FeatureCollection" && geo.type !== "Feature" && geo.type !== "GeometryCollection") errors.push("GeoJSON root tidak dikenali.");
if (meta.geometry_type && geo.type === "FeatureCollection" && Array.isArray(geo.features)) {
  const types = [...new Set(geo.features.map(f => f?.geometry?.type).filter(Boolean))].sort();
  if (meta.geometry_type !== "mixed" && (types.length !== 1 || types[0] !== meta.geometry_type)) errors.push("geometry_type metadata tidak cocok dengan isi GeoJSON: " + types.join(", "));
  if (meta.geometry_type === "mixed" && types.length < 2) warnings.push("geometry_type mixed tetapi hanya satu tipe ditemukan.");
}
if (meta.verification_status !== "verified") warnings.push("Layer belum berstatus verified; jangan publikasikan sebagai data resmi.");
if (meta.license === "unknown" || meta.license === "unspecified") warnings.push("Lisensi belum jelas; distribusi ulang perlu ditahan sampai hak penggunaan dipastikan.");
if (meta.temporal_validity?.valid_to && meta.temporal_validity.valid_to !== "unknown" && meta.temporal_validity.valid_from > meta.temporal_validity.valid_to) errors.push("valid_from tidak boleh setelah valid_to.");

const hash = crypto.createHash("sha256").update(fs.readFileSync(geoPath)).digest("hex");
if (meta.sha256 && meta.sha256 !== hash) errors.push("SHA-256 metadata tidak cocok dengan file GeoJSON.");
console.log("Balai Gadang Spatial Package Gate");
console.log("Layer:", meta.layer_id || "(tanpa ID)");
console.log("SHA-256:", hash);
console.log("Errors:", errors.length, "| Warnings:", warnings.length);
warnings.forEach(x => console.warn("WARN:", x));
errors.forEach(x => console.error("FAIL:", x));
if (errors.length) process.exit(1);
console.log("PASS: kontrak metadata dan paket spasial lolos pemeriksaan.");
console.log("NOTE: kelulusan tidak mengesahkan keaslian sumber, batas administrasi, topologi, akurasi, atau hak lisensi.");
