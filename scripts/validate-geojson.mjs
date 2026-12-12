#!/usr/bin/env node
/**
 * Validate GeoJSON against practical RFC 7946 publication safeguards.
 * Coordinates must be WGS 84 longitude, latitude (x, y).
 * This checks structure and coordinate plausibility, not boundary authority or topology.
 * Usage: node scripts/validate-geojson.mjs path/to/layer.geojson
 */
import fs from "node:fs";
import path from "node:path";

const input = process.argv[2];
if (!input) { console.error("Gunakan: node scripts/validate-geojson.mjs path/to/layer.geojson"); process.exit(2); }
const file = path.resolve(process.cwd(), input);
if (!fs.existsSync(file)) { console.error("File tidak ditemukan:", file); process.exit(2); }

let data;
try { data = JSON.parse(fs.readFileSync(file, "utf8")); }
catch (error) { console.error("FAIL: JSON tidak valid:", error.message); process.exit(1); }

const errors = [], warnings = [];
const add = (message, level = "error") => (level === "error" ? errors : warnings).push(message);
const finite = value => typeof value === "number" && Number.isFinite(value);
const position = (p, where) => {
  if (!Array.isArray(p) || p.length < 2 || !finite(p[0]) || !finite(p[1])) {
    add(where + ": posisi harus [longitude, latitude] numerik.");
    return false;
  }
  if (p[0] < -180 || p[0] > 180 || p[1] < -90 || p[1] > 90) add(where + ": koordinat di luar rentang WGS 84.");
  if (p.length > 3) add(where + ": posisi GeoJSON maksimal tiga ordinat (z opsional).");
  if (p.length === 3 && !finite(p[2])) add(where + ": ordinat elevasi harus numerik.");
  return true;
};
const line = (coords, where, ring = false) => {
  if (!Array.isArray(coords) || coords.length < (ring ? 4 : 2)) { add(where + ": jumlah posisi tidak mencukupi."); return; }
  coords.forEach((p, i) => position(p, where + "[" + i + "]"));
  if (ring && JSON.stringify(coords[0]) !== JSON.stringify(coords.at(-1))) add(where + ": ring Polygon harus tertutup (posisi awal = akhir).");
};
const geometry = (g, where) => {
  if (!g || typeof g !== "object") { add(where + ": geometry wajib berupa objek."); return; }
  switch (g.type) {
    case "Point": position(g.coordinates, where + ".coordinates"); break;
    case "MultiPoint":
      if (!Array.isArray(g.coordinates) || !g.coordinates.length) add(where + ": MultiPoint kosong.");
      else g.coordinates.forEach((p, i) => position(p, where + ".coordinates[" + i + "]"));
      break;
    case "LineString": line(g.coordinates, where + ".coordinates"); break;
    case "MultiLineString":
      if (!Array.isArray(g.coordinates) || !g.coordinates.length) add(where + ": MultiLineString kosong.");
      else g.coordinates.forEach((v, i) => line(v, where + ".coordinates[" + i + "]"));
      break;
    case "Polygon":
      if (!Array.isArray(g.coordinates) || !g.coordinates.length) add(where + ": Polygon harus memiliki exterior ring.");
      else g.coordinates.forEach((v, i) => line(v, where + ".coordinates[" + i + "]", true));
      break;
    case "MultiPolygon":
      if (!Array.isArray(g.coordinates) || !g.coordinates.length) add(where + ": MultiPolygon kosong.");
      else g.coordinates.forEach((poly, i) => {
        if (!Array.isArray(poly) || !poly.length) add(where + ".coordinates[" + i + "]: polygon kosong.");
        else poly.forEach((v, j) => line(v, where + ".coordinates[" + i + "][" + j + "]", true));
      });
      break;
    case "GeometryCollection":
      if (!Array.isArray(g.geometries)) add(where + ": geometries harus berupa array.");
      else g.geometries.forEach((child, i) => geometry(child, where + ".geometries[" + i + "]"));
      break;
    default: add(where + ": tipe geometry tidak dikenal: " + String(g.type));
  }
};
if (data.crs) add("Properti crs lama tidak diperbolehkan pada GeoJSON RFC 7946; koordinat harus WGS 84.", "error");
if (data.type === "FeatureCollection") {
  if (!Array.isArray(data.features) || !data.features.length) add("FeatureCollection harus memiliki minimal satu feature.");
  else {
    const ids = new Set();
    data.features.forEach((feature, i) => {
      const where = "features[" + i + "]";
      if (!feature || feature.type !== "Feature") { add(where + ": objek harus bertipe Feature."); return; }
      if (feature.id !== undefined) {
        const id = String(feature.id);
        if (ids.has(id)) add(where + ": feature id duplikat: " + id);
        ids.add(id);
      }
      if (feature.properties !== null && (typeof feature.properties !== "object" || Array.isArray(feature.properties))) add(where + ": properties harus objek atau null.");
      geometry(feature.geometry, where + ".geometry");
    });
  }
} else if (data.type === "Feature") {
  geometry(data.geometry, "geometry");
} else if (data.type === "GeometryCollection") {
  if (!Array.isArray(data.geometries)) add("geometries harus berupa array.");
  else data.geometries.forEach((g, i) => geometry(g, "geometries[" + i + "]"));
} else add("Root harus FeatureCollection, Feature, atau GeometryCollection.");

if (data.bbox !== undefined) {
  if (!Array.isArray(data.bbox) || ![4, 6].includes(data.bbox.length) || !data.bbox.every(finite)) add("bbox harus array 4 atau 6 angka finite.");
  else if (data.bbox[0] > data.bbox[data.bbox.length / 2] || data.bbox[1] > data.bbox[data.bbox.length / 2 + 1]) add("bbox memiliki batas minimum lebih besar dari maksimum.");
}
const featureCount = data.type === "FeatureCollection" && Array.isArray(data.features) ? data.features.length : data.type === "Feature" ? 1 : 0;
if (!data.name && !data.title) warnings.push("Tambahkan name/title agar layer mudah dikenali.");
if (!data.metadata && !data.name && !data.title) warnings.push("Metadata sumber, tanggal, skala/resolusi, dan lisensi sebaiknya dicatat dalam dokumentasi layer.");
console.log("Balai Gadang GeoJSON Quality Gate");
console.log("Feature count:", featureCount);
console.log("Errors:", errors.length, "| Warnings:", warnings.length);
warnings.forEach(x => console.warn("WARN:", x));
errors.forEach(x => console.error("FAIL:", x));
if (errors.length) process.exit(1);
console.log("PASS: struktur dasar dan rentang koordinat GeoJSON lolos.");
console.log("NOTE: pemeriksaan ini tidak mengesahkan batas administrasi, topologi, akurasi posisi, sumber, atau lisensi.");
