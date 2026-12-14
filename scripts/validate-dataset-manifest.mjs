#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

const [manifestPath, sourceRegistryPath] = process.argv.slice(2);
if (!manifestPath || !sourceRegistryPath) {
  console.error('Usage: node scripts/validate-dataset-manifest.mjs <manifest.json> <source-registry.json>');
  process.exit(2);
}
const fail = (message) => { console.error(`ERROR: ${message}`); process.exitCode = 1; };
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
let manifest, registry;
try { manifest = readJson(manifestPath); registry = readJson(sourceRegistryPath); }
catch (error) { console.error(`Cannot read JSON: ${error.message}`); process.exit(2); }
if (manifest.schema_version !== '1.0' || !manifest.manifest_id || !Array.isArray(manifest.datasets)) fail('Invalid manifest header or datasets array');
const sources = new Set((registry.sources || []).map((source) => source.source_id));
const ids = new Set();
const sha = /^[a-f0-9]{64}$/i;
const iso = /^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}(?:\\.\\d+)?Z$/;
for (const [index, item] of (manifest.datasets || []).entries()) {
  const at = `datasets[${index}]`;
  if (!item || typeof item !== 'object' || Array.isArray(item)) { fail(`${at} must be an object`); continue; }
  for (const key of ['dataset_id','title','source_id','source_url','source_geography','file_path','file_format','extracted_at','sha256','license_review','verification_status']) {
    if (typeof item[key] !== 'string' || !item[key].trim()) fail(`${at} missing ${key}`);
  }
  if (item.dataset_id) {
    if (ids.has(item.dataset_id)) fail(`duplicate dataset_id: ${item.dataset_id}`);
    ids.add(item.dataset_id);
  }
  if (item.source_id && !sources.has(item.source_id)) fail(`${at} references unknown source_id ${item.source_id}`);
  try { if (item.source_url && new URL(item.source_url).protocol !== 'https:') fail(`${at} source_url must use HTTPS`); }
  catch { if (item.source_url) fail(`${at} source_url is invalid`); }
  if (item.file_path && (path.isAbsolute(item.file_path) || item.file_path.split(/[\\\\/]/).includes('..'))) fail(`${at} file_path must be a safe repository-relative path`);
  if (item.sha256 && !sha.test(item.sha256)) fail(`${at} sha256 must be 64 hexadecimal characters`);
  if (item.extracted_at && !iso.test(item.extracted_at)) fail(`${at} extracted_at must be an ISO-8601 UTC timestamp`);
  if (!['CSV','XLSX','XLS','PDF','JSON','GEOJSON','GPKG','SHP','GEOTIFF','HTML','API','OTHER'].includes(item.file_format)) fail(`${at} has unsupported file_format`);
  if (!['required','passed','denied'].includes(item.license_review)) fail(`${at} has invalid license_review`);
  if (!['acquired','verified'].includes(item.verification_status)) fail(`${at} has invalid verification_status`);
  if (!item.reference_period || !Number.isInteger(item.reference_period.start_year) || !Number.isInteger(item.reference_period.end_year) || item.reference_period.start_year > item.reference_period.end_year) fail(`${at} has invalid reference_period`);
  if (item.verification_status === 'verified') {
    for (const key of ['verified_at','reviewed_by','source_evidence']) if (typeof item[key] !== 'string' || !item[key].trim()) fail(`${at} verified record requires ${key}`);
    if (item.license_review !== 'passed') fail(`${at} verified record requires license_review=passed`);
  }
}
if (process.exitCode) process.exit(1);
console.log(`Dataset evidence manifest valid: ${manifest.datasets.length} registered dataset(s).`);
