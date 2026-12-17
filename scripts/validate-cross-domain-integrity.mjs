#!/usr/bin/env node
/**
 * Cross-domain indicator integrity gate for Balai Gadang.
 * Validates schema, geography, provenance, unique keys and RT/RW structure.
 * Passing this gate is not substantive verification of source values.
 */
import fs from "node:fs";
const [registryPath="data/indicator-registry.json", rwPath="data/rt-rw-source-comparison.json", csvPath] = process.argv.slice(2);
const errors=[], warnings=[];
const read=(p)=>JSON.parse(fs.readFileSync(p,"utf8"));
let registry,rw;
try{registry=read(registryPath);rw=read(rwPath);}catch(e){console.error("FAIL:",e.message);process.exit(1);}
if(!Array.isArray(registry.indicators)||!registry.indicators.length)errors.push("Indicator registry is empty.");
const codes=new Set();
for(const [i,x] of registry.indicators.entries()){
 if(!x.code||codes.has(x.code))errors.push("Missing/duplicate indicator code at index "+i);
 codes.add(x.code);
 if(!x.unit||!x.domain||!Array.isArray(x.allowed_geography)||!x.allowed_geography.length)errors.push("Incomplete indicator metadata: "+(x.code||i));
}
const rows=rw.dlh_rw_summary||[];
if(rows.length!==14)errors.push("Expected exactly 14 RW rows.");
if(new Set(rows.map(x=>x.rw)).size!==14||rows.some((x,i)=>x.rw!==i+1))errors.push("RW codes must be unique and consecutive 1–14.");
const sum=rows.reduce((n,x)=>n+Number(x.rt_registered),0);
if(sum!==rw.totals?.dlh_rt_registered)errors.push("RT sum does not equal declared DLH total.");
if(rw.status!=="provisional_requires_official_reconciliation")errors.push("RT/RW data must remain provisional.");
if(csvPath){
 const raw=fs.readFileSync(csvPath,"utf8").replace(/^\uFEFF/,"").trim().split(/\r?\n/);
 const parse=line=>{const a=[];let s="",q=false;for(let i=0;i<line.length;i++){const c=line[i];if(c==='"'&&q&&line[i+1]==='"'){s+='"';i++;}else if(c==='"')q=!q;else if(c===","&&!q){a.push(s);s="";}else s+=c;}a.push(s);return a;};
 const h=parse(raw.shift()).map(x=>x.trim());
 const idx=Object.fromEntries(h.map((x,i)=>[x,i]));
 const required=registry.record_contract.required_columns;
 for(const k of required)if(idx[k]===undefined)errors.push("CSV missing required column: "+k);
 const seen=new Set();
 for(const [i,line] of raw.entries()){
  if(!line.trim())continue;
  const a=parse(line);if(a.length!==h.length){errors.push("CSV row "+(i+2)+" has wrong column count.");continue;}
  const v=k=>a[idx[k]]?.trim()??"";
  const code=v("indicator_code"), level=v("geography_level"), value=v("value");
  if(!codes.has(code))errors.push("Unknown indicator_code at row "+(i+2)+": "+code);
  const spec=registry.indicators.find(x=>x.code===code);
  if(spec&&!spec.allowed_geography.includes(level))errors.push("Geography level not allowed for "+code+" at row "+(i+2));
  if(!/^\d{4}$/.test(v("year")))errors.push("Invalid year at row "+(i+2));
  if(value!==""&&!Number.isFinite(Number(value)))errors.push("Non-numeric value at row "+(i+2));
  if(!v("unit")||!v("geography_code")||!v("source_name")||!v("reference_period")||!v("extracted_at"))errors.push("Missing provenance/geography at row "+(i+2));
  if(!["official","administrative","survey","derived","estimate","projection"].includes(v("data_type")))errors.push("Unknown data_type at row "+(i+2));
  if(!["draft","in_review","verified","rejected"].includes(v("verification_status")))errors.push("Unknown verification_status at row "+(i+2));
  const key=["indicator_code","year","geography_code","reference_period"].map(v).join("|");
  if(seen.has(key))errors.push("Duplicate indicator-period-geography key at row "+(i+2));seen.add(key);
 }
 if(raw.length===0)warnings.push("CSV has headers but no observations.");
}
console.log("Balai Gadang Cross-Domain Integrity Gate");
console.log("Indicators:",codes.size,"| RW rows:",rows.length,"| RT total:",sum);
console.log("Errors:",errors.length,"| Warnings:",warnings.length);
warnings.forEach(x=>console.warn("WARN:",x));errors.forEach(x=>console.error("FAIL:",x));
if(errors.length)process.exit(1);
console.log("PASS: structural consistency only; this does not certify source truth or field accuracy.");
