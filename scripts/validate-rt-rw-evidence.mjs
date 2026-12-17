#!/usr/bin/env node
/**
 * Cross-checks the RT/RW source snapshot and its evidence register.
 * This validates internal consistency only; it does not certify an official register.
 */
import fs from "node:fs";
const [comparisonPath="data/rt-rw-source-comparison.json", evidencePath="data/rt-rw-official-evidence.json"] = process.argv.slice(2);
const errors=[];
function read(path){try{return JSON.parse(fs.readFileSync(path,"utf8"));}catch(e){errors.push(path+": "+e.message);return null;}}
const d=read(comparisonPath), e=read(evidencePath);
if(d){
 if(d.status!=="provisional_requires_official_reconciliation")errors.push("Comparison must remain provisional until official reconciliation.");
 if(!Array.isArray(d.dlh_rw_summary)||d.dlh_rw_summary.length!==14)errors.push("Expected exactly 14 DLH RW rows.");
 else{
  const ids=d.dlh_rw_summary.map(x=>x.rw);
  if(new Set(ids).size!==14||ids.some((x,i)=>x!==i+1))errors.push("RW identifiers must be unique and consecutive 1–14.");
  const total=d.dlh_rw_summary.reduce((n,x)=>n+Number(x.rt_registered),0);
  if(total!==d.totals?.dlh_rt_registered||total!==59)errors.push("DLH RT row sum must match the source snapshot total (59).");
  if(d.dlh_rw_summary.some(x=>!Number.isInteger(x.rt_registered)||x.rt_registered<1))errors.push("Every RW must have a positive integer RT count.");
 }
 if(d.totals?.dlh_rw!==14)errors.push("DLH RW total must be 14.");
 if(d.totals?.dasawisma_rw!==5||d.totals?.dasawisma_rt!==25)errors.push("Dasawisma figures must remain separate (5 RW / 25 RT).");
 if(!Array.isArray(d.sources)||d.sources.length<2)errors.push("At least two distinct source records are required.");
}
if(e){
 if(e.status!=="partial_evidence_not_a_complete_administrative_register")errors.push("Evidence register must not be labelled a complete official register.");
 if(!Array.isArray(e.evidence)||e.evidence.length<4)errors.push("At least four evidence records expected.");
 for(const s of e.evidence||[]){try{const u=new URL(s.url);if(u.protocol!=="https:")errors.push("Non-HTTPS source URL: "+s.source_id);}catch{errors.push("Invalid source URL: "+s.source_id);}}
 if(e.current_working_position?.unresolved_item?.indexOf("RW XI")<0)errors.push("RW XI discrepancy must remain explicitly documented.");
}
console.log("RT/RW Evidence Quality Gate");
console.log("Errors:",errors.length);
errors.forEach(x=>console.error("FAIL:",x));
if(errors.length)process.exit(1);
console.log("PASS: arithmetic, source separation, and provisional status are internally consistent.");
console.log("LIMIT: this check does not establish legal administrative validity or currentness.");
