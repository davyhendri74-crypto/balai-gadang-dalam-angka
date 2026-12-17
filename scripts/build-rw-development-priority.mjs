#!/usr/bin/env node
/**
 * Build a transparent RW development-priority report from verified observations.
 * Input CSV columns: rw, housing_score, sanitation_score, access_score,
 * reference_period, verification_status, source_names.
 * Scores are normalized 0..100 where higher means greater need.
 * Missing or unverified domains suppress the overall rank.
 */
import fs from "node:fs";
const [input="data/rw-priority-observations.csv", output="artifacts/rw-development-priority.json", modelPath="data/development-priority-model.json"] = process.argv.slice(2);
const model=JSON.parse(fs.readFileSync(modelPath,"utf8"));
if(!fs.existsSync(input)){console.error("Input belum tersedia:",input);process.exit(2);}
const lines=fs.readFileSync(input,"utf8").replace(/^\uFEFF/,"").trim().split(/\r?\n/);
const parse=line=>{const a=[];let s="",q=false;for(let i=0;i<line.length;i++){const c=line[i];if(c==='"'&&q&&line[i+1]==='"'){s+='"';i++;}else if(c==='"')q=!q;else if(c===","&&!q){a.push(s);s="";}else s+=c;}a.push(s);return a;};
const headers=parse(lines.shift()).map(x=>x.trim());
const required=["rw","housing_score","sanitation_score","access_score","reference_period","verification_status","source_names"];
const ix=Object.fromEntries(headers.map((h,i)=>[h,i]));
const missing=required.filter(k=>ix[k]===undefined);
if(missing.length){console.error("Kolom wajib hilang:",missing.join(", "));process.exit(1);}
const rows=lines.filter(x=>x.trim()).map((line,i)=>{const a=parse(line);if(a.length!==headers.length)throw new Error("Lebar baris CSV tidak konsisten pada baris "+(i+2));const o={};headers.forEach((h,j)=>o[h]=a[j].trim());o.rw=Number(o.rw);return o;});
const errors=[];
if(rows.length!==14)errors.push("Input harus memuat 14 RW.");
if(new Set(rows.map(x=>x.rw)).size!==rows.length)errors.push("Kode RW duplikat.");
if(rows.some(x=>!Number.isInteger(x.rw)||x.rw<1||x.rw>14))errors.push("Kode RW harus 1–14.");
for(const r of rows)for(const k of ["housing_score","sanitation_score","access_score"]){if(r[k]!==""&&(!Number.isFinite(Number(r[k]))||Number(r[k])<0||Number(r[k])>100))errors.push("Skor "+k+" RW "+r.rw+" harus 0–100.");}
if(errors.length){errors.forEach(console.error);process.exit(1);}
const weights={housing:0.4,sanitation:0.35,access:0.25};
const outputRows=rows.sort((a,b)=>a.rw-b.rw).map(r=>{
 const complete=["housing_score","sanitation_score","access_score"].every(k=>r[k]!==""&&Number.isFinite(Number(r[k])));
 const verified=r.verification_status==="verified";
 const samePeriod=Boolean(r.reference_period);
 const eligible=complete&&verified&&samePeriod;
 const score=eligible?Number((Number(r.housing_score)*weights.housing+Number(r.sanitation_score)*weights.sanitation+Number(r.access_score)*weights.access).toFixed(2)):null;
 return {rw:r.rw,domains:{housing:r.housing_score===""?null:Number(r.housing_score),sanitation:r.sanitation_score===""?null:Number(r.sanitation_score),access:r.access_score===""?null:Number(r.access_score)},priority_score:score,rank:null,eligible,verification_status:r.verification_status,reference_period:r.reference_period||null,source_names:r.source_names||null,exclusion_reason:eligible?null:(!complete?"domain data incomplete":!verified?"not verified":"reference period missing")};
});
const comparablePeriods=new Set(outputRows.filter(x=>x.eligible).map(x=>x.reference_period));
const allComparable=outputRows.every(x=>x.eligible)&&comparablePeriods.size===1;
if(allComparable)outputRows.slice().sort((a,b)=>b.priority_score-a.priority_score||a.rw-b.rw).forEach((x,i)=>{outputRows.find(y=>y.rw===x.rw).rank=i+1;});
const report={schema_version:"1.0",model_id:model.model_id,generated_at:new Date().toISOString(),status:allComparable?"ranked_verified_input":"ranking_withheld_incomplete_or_noncomparable_data",geography:"RW Kelurahan Balai Gadang",weights,scale:"0–100; higher means greater development need",ranking_published:allComparable,ranking_suppression_reason:allComparable?null:"Ranking keseluruhan ditahan: semua 14 RW harus memiliki tiga domain terverifikasi pada periode yang sama.",rw_count:outputRows.length,ranked_count:outputRows.filter(x=>x.rank!==null).length,rows:outputRows,methodology:"Weighted sum of housing (40%), sanitation (35%), and network access (25%). These are provisional policy weights, not empirically estimated parameters.",limitations:["Skor domain harus sudah dinormalisasi 0–100 dengan arah higher=greater need.","Akses harus dihitung pada jaringan jalan yang dapat dilalui, bukan jarak Euclidean.","Output tidak menentukan alokasi anggaran otomatis.","Tidak ada skor atau ranking yang diterbitkan dari data kosong/simulasi."]};
fs.mkdirSync(output.split("/").slice(0,-1).join("/")||".",{recursive:true});
fs.writeFileSync(output,JSON.stringify(report,null,2)+"\n");
console.log("RW Development Priority Report:",report.status,"| ranked:",report.ranked_count,"/14");
