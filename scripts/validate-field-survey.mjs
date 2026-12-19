#!/usr/bin/env node
import fs from "node:fs";
const [input="data/field-survey-submissions.csv", instrument="data/field-survey-instrument.json", output="artifacts/field-survey-quality.json"]=process.argv.slice(2);
const spec=JSON.parse(fs.readFileSync(instrument,"utf8"));
if(!fs.existsSync(input)){console.error("Survey input file not found:",input);process.exit(2);}
const lines=fs.readFileSync(input,"utf8").replace(/^\uFEFF/,"").trim().split(/\r?\n/);
const parse=line=>{const a=[];let s="",q=false;for(let i=0;i<line.length;i++){const c=line[i];if(c==='"'&&q&&line[i+1]==='"'){s+='"';i++;}else if(c==='"')q=!q;else if(c===","&&!q){a.push(s);s="";}else s+=c;}a.push(s);return a;};
const headers=parse(lines.shift()).map(x=>x.trim()), ix=Object.fromEntries(headers.map((h,i)=>[h,i]));
const fields=spec.fields, required=["survey_id",...fields.filter(f=>f.required).map(f=>f.name)];
const errors=[],warnings=[], seen=new Set(), rows=[];
for(const k of required)if(ix[k]===undefined)errors.push("Missing required column: "+k);
if(errors.length){console.error(errors.join("\n"));process.exit(1);}
for(const [i,line] of lines.entries()){
 if(!line.trim())continue;const a=parse(line);if(a.length!==headers.length){errors.push("Row "+(i+2)+": CSV width mismatch");continue;}
 const o={};headers.forEach((h,j)=>o[h]=a[j].trim());
 const fail=m=>errors.push("Row "+(i+2)+": "+m);
 if(!o.survey_id)fail("survey_id is required");
 if(seen.has(o.survey_id))fail("duplicate survey_id");seen.add(o.survey_id);
 for(const f of fields){const v=o[f.name]??"";if(f.required&&!v){fail(f.name+" is required");continue;}if(!v)continue;
  if(f.type==="integer"||f.type==="number"){const n=Number(v);if(!Number.isFinite(n)||n<(f.min??-Infinity)||n>(f.max??Infinity)||(f.type==="integer"&&!Number.isInteger(n)))fail(f.name+" outside valid numeric range");}
  if(f.type==="enum"&&!f.values.includes(v))fail(f.name+" has unsupported value");
  if(f.type==="date"&&!/^\d{4}-\d{2}-\d{2}$/.test(v))fail(f.name+" must use YYYY-MM-DD");
 }
 if(o.rw&&!/^(?:[1-9]|1[0-4])$/.test(o.rw))fail("RW must be 1–14");
 if(o.verification_status==="verified"&&!o.enumerator_code)fail("verified record requires enumerator_code");
 rows.push(o);
}
const summary={schema_version:"1.0",generated_at:new Date().toISOString(),instrument_id:spec.instrument_id,rows_received:rows.length,unique_survey_ids:seen.size,validation_errors:errors.length,errors,warnings,verified_records:rows.filter(x=>x.verification_status==="verified").length,submitted_records:rows.filter(x=>x.verification_status==="submitted").length,privacy_notice:"This quality report contains counts only. Do not publish row-level survey submissions."};
fs.mkdirSync(output.split("/").slice(0,-1).join("/")||".",{recursive:true});fs.writeFileSync(output,JSON.stringify(summary,null,2)+"\n");
console.log("Survey validation:",errors.length?"FAIL":"PASS","| rows:",rows.length,"| errors:",errors.length);
if(errors.length)process.exit(1);
