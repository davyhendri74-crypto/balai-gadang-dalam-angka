#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
const input=process.argv[2] ?? "data/acquisition-backlog.json";
const outDir=process.argv[3] ?? "artifacts/acquisition";
const errors=[],warnings=[];
let doc;
try { doc=JSON.parse(fs.readFileSync(input,"utf8")); }
catch(e) { console.error("ERROR: Cannot read valid JSON: "+e.message); process.exit(1); }
const priorities=["P1","P2","P3"];
const statuses=["discovery_pending","dataset_identified","acquired","in_review","verified","blocked"];
const ids=new Set();
if(doc.schema_version!=="1.0" || !Array.isArray(doc.items)) errors.push("schema_version 1.0 and items array are required");
for(const [n,item] of (doc.items??[]).entries()) {
 const p="items["+n+"]";
 for(const k of ["task_id","source_id","dataset_target","theme","target_geography","priority","status","output_target","geographic_rule"]) if(typeof item[k]!=="string" || !item[k].trim()) errors.push(p+": missing "+k);
 if(item.task_id && ids.has(item.task_id)) errors.push(p+": duplicate task_id "+item.task_id);
 if(item.task_id) ids.add(item.task_id);
 if(!priorities.includes(item.priority)) errors.push(p+": invalid priority");
 if(!statuses.includes(item.status)) errors.push(p+": invalid status");
 const r=item.required_period;
 if(!r || !Number.isInteger(r.start_year) || !Number.isInteger(r.end_year) || r.start_year<1900 || r.end_year>2100 || r.start_year>r.end_year) errors.push(p+": invalid required_period");
 if(!Array.isArray(item.expected_format)||!item.expected_format.length) errors.push(p+": expected_format must be non-empty");
 if(!Array.isArray(item.required_evidence)||!item.required_evidence.length) errors.push(p+": required_evidence must be non-empty");
 if(item.exact_dataset_url!==null && item.exact_dataset_url!==undefined) {
  try { if(new URL(item.exact_dataset_url).protocol!=="https:") errors.push(p+": exact_dataset_url must use HTTPS"); }
  catch { errors.push(p+": exact_dataset_url must be a valid URL or null"); }
 }
 if(["dataset_identified","acquired","in_review","verified"].includes(item.status) && !item.exact_dataset_url && !item.dataset_identifier) errors.push(p+": promoted status requires exact_dataset_url or dataset_identifier");
 if(item.status==="verified" && (!item.extraction_date || item.license_review!=="passed" || !item.file_sha256)) errors.push(p+": verified requires extraction_date, passed license_review and file_sha256");
 if(item.status==="acquired" && !item.file_sha256) warnings.push(p+": acquired item has no file_sha256 recorded yet");
}
if(errors.length) { for(const e of errors) console.error("ERROR:",e); process.exit(1); }
const rank={P1:1,P2:2,P3:3};
const sorted=[...doc.items].sort((a,b)=>rank[a.priority]-rank[b.priority]||a.task_id.localeCompare(b.task_id));
const counts=Object.fromEntries(statuses.map(s=>[s,doc.items.filter(i=>i.status===s).length]));
const report={schema_version:"1.0",generated_at:new Date().toISOString(),input_file:path.basename(input),policy:"Work queue only. This report does not establish dataset availability, acquisition, verification or publication readiness.",totals:{items:doc.items.length,by_priority:Object.fromEntries(priorities.map(p=>[p,doc.items.filter(i=>i.priority===p).length])),by_status:counts},warnings,prioritized_items:sorted.map((item,index)=>({rank:index+1,...item}))};
fs.mkdirSync(outDir,{recursive:true});
fs.writeFileSync(path.join(outDir,"acquisition-priorities.json"),JSON.stringify(report,null,2)+"\n");
const lines=["# Balai Gadang — Acquisition Priorities",""," > Work queue only. This report is not evidence that datasets have been found or downloaded.","","- Total tasks: **"+report.totals.items+"**","- P1 critical: **"+report.totals.by_priority.P1+"**","- P2 high: **"+report.totals.by_priority.P2+"**","- P3 normal: **"+report.totals.by_priority.P3+"**","","| Rank | Priority | Task | Source | Geography | Period | Status |","|---:|---|---|---|---|---|---|",...report.prioritized_items.map(i=>"| "+i.rank+" | "+i.priority+" | "+i.task_id+" | "+i.source_id+" | "+i.target_geography+" | "+i.required_period.start_year+"–"+i.required_period.end_year+" | "+i.status+" |"),"","## Acquisition controls","","- Preserve the source's original geographic level; do not downscale aggregate values without a validated method.","- Record exact dataset identity, extraction date, license review and SHA-256 before promotion.","- Verified requires human-reviewed source, passed license review, extraction date and file checksum.","- Empty or missing observations are not zero.","","## Warnings","",...(warnings.length?warnings.map(w=>"- "+w):["- No structural warnings."]),""]; 
fs.writeFileSync(path.join(outDir,"acquisition-priorities.md"),lines.join("\n"));
console.log(JSON.stringify({ok:true,items:report.totals.items,by_priority:report.totals.by_priority,by_status:counts,output:outDir,warnings:warnings.length},null,2));
