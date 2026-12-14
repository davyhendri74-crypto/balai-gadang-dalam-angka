(function(){
 "use strict";
 const root=document.getElementById("data-trust-center");
 if(!root)return;
 const status=document.getElementById("trust-status");
 const totals=document.getElementById("trust-totals");
 const sourcesEl=document.getElementById("trust-sources");
 const tasksEl=document.getElementById("trust-tasks");
 const searchEl=document.getElementById("trust-search");
 const priorityEl=document.getElementById("trust-priority");
 const state={tasks:[],sources:[]};
 const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=String(text);return n;};
 const cell=(row,value)=>row.appendChild(el("td","",value??"—"));
 function renderTotals(){
  totals.replaceChildren();
  const counts={P1:0,P2:0,P3:0};
  state.tasks.forEach(t=>{if(counts[t.priority]!==undefined)counts[t.priority]++;});
  const metrics=[
   ["Sumber kandidat",state.sources.length],
   ["Pekerjaan akuisisi",state.tasks.length],
   ["Prioritas kritis",counts.P1],
   ["Dataset terverifikasi",state.tasks.filter(t=>t.status==="verified").length]
  ];
  metrics.forEach(([label,value])=>{const card=el("div","card trust-metric");card.append(el("div","metric-label",label),el("div","metric",value));totals.append(card);});
 }
 function renderSources(){
  sourcesEl.replaceChildren();
  state.sources.forEach(s=>{
   const card=el("article","card trust-source");
   const head=el("div","trust-source-head");
   head.append(el("h3","",s.publisher),el("span","trust-tag",s.status));
   card.append(head,el("p","sub",s.geographic_caution||"Periksa cakupan geografis dataset."));
   const a=el("a","", "Buka portal sumber");a.href=s.portal_url;a.target="_blank";a.rel="noopener noreferrer";card.append(a);
   const meta=el("p","trust-meta","Tema: "+(s.themes||[]).join(", ")+" · Lisensi: "+(s.license_review||"belum diperiksa"));
   card.append(meta);sourcesEl.append(card);
  });
 }
 function renderTasks(){
  const q=(searchEl.value||"").trim().toLowerCase(),p=priorityEl.value;
  const filtered=state.tasks.filter(t=>(p==="all"||t.priority===p)&&[t.task_id,t.dataset_target,t.source_id,t.theme,t.target_geography].join(" ").toLowerCase().includes(q));
  tasksEl.replaceChildren();
  if(!filtered.length){const row=el("tr");const td=el("td","muted","Tidak ada pekerjaan yang cocok dengan filter.");td.colSpan=6;row.append(td);tasksEl.append(row);return;}
  filtered.forEach(t=>{
   const row=el("tr");cell(row,t.priority);cell(row,t.dataset_target);cell(row,t.target_geography);
   cell(row,(t.required_period?.start_year??"—")+"–"+(t.required_period?.end_year??"—"));
   const statusCell=el("td");statusCell.append(el("span","trust-tag",t.status));row.append(statusCell);
   const evidence=el("td");evidence.textContent=(t.required_evidence||[]).length+" bukti wajib";row.append(evidence);
   tasksEl.append(row);
  });
 }
 async function load(){
  status.textContent="Memuat registri sumber dan daftar akuisisi…";
  try{
   const [s,b]=await Promise.all([
    fetch("data/source-registry.json",{cache:"no-store"}),
    fetch("data/acquisition-backlog.json",{cache:"no-store"})
   ]);
   if(!s.ok||!b.ok)throw new Error("Berkas registri tidak dapat diakses ("+s.status+"/"+b.status+").");
   const sourceDoc=await s.json(),backlog=await b.json();
   if(!Array.isArray(sourceDoc.sources)||!Array.isArray(backlog.items))throw new Error("Struktur registri tidak sesuai kontrak.");
   state.sources=sourceDoc.sources;state.tasks=backlog.items;
   renderTotals();renderSources();renderTasks();
   const verified=state.tasks.filter(t=>t.status==="verified").length;
   status.textContent="Registri dimuat. "+state.sources.length+" sumber kandidat dan "+state.tasks.length+" pekerjaan tercatat. Dataset terverifikasi dalam backlog: "+verified+". Status kandidat bukan bukti dataset telah diunduh.";
  }catch(error){
   status.textContent="Pusat transparansi belum dapat memuat registri: "+error.message+" Pastikan portal dijalankan melalui web server dan berkas data tersedia.";
  }
 }
 searchEl.addEventListener("input",renderTasks);
 priorityEl.addEventListener("change",renderTasks);
 document.getElementById("trust-reload")?.addEventListener("click",load);
 load();
})();