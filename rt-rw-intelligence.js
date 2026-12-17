(function(){
 "use strict";
 const root=document.getElementById("rt-rw-intelligence");
 if(!root)return;
 const status=document.getElementById("rt-rw-status");
 const metrics=document.getElementById("rt-rw-metrics");
 const table=document.getElementById("rt-rw-table");
 const note=document.getElementById("rt-rw-reconciliation");
 const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=String(text);return n;};
 function metric(label,value){const c=el("div","card trust-metric");c.append(el("div","metric-label",label),el("div","metric",value));metrics.append(c);}
 async function load(){
  status.textContent="Memuat perbandingan struktur RT/RW dan bukti silang…";
  try{
   const [comparisonResponse,evidenceResponse]=await Promise.all([
    fetch("data/rt-rw-source-comparison.json",{cache:"no-store"}),
    fetch("data/rt-rw-official-evidence.json",{cache:"no-store"})
   ]);
   if(!comparisonResponse.ok)throw new Error("Snapshot perbandingan HTTP "+comparisonResponse.status);
   const d=await comparisonResponse.json();
   const evidence=evidenceResponse.ok?await evidenceResponse.json():null;
   if(!Array.isArray(d.dlh_rw_summary)||!d.totals||!d.reconciliation)throw new Error("Kontrak data RT/RW tidak lengkap.");
   metrics.replaceChildren();
   metric("RW menurut DLH",d.totals.dlh_rw);
   metric("RT terdaftar DLH",d.totals.dlh_rt_registered);
   metric("RW menurut Dasawisma",d.totals.dasawisma_rw);
   metric("RT pada Dasawisma",d.totals.dasawisma_rt);
   table.replaceChildren();
   const head=el("tr");
   ["RW","RT terdaftar DLH","Total RT","Progres"].forEach(x=>head.append(el("th","",x)));
   table.append(head);
   d.dlh_rw_summary.forEach(item=>{
    const row=el("tr");
    [String(item.rw).padStart(2,"0"),item.rt_registered,item.rt_total,item.progress_percent+"%"].forEach(v=>row.append(el("td","",v)));
    table.append(row);
   });
   const total=el("tr");
   ["TOTAL",d.totals.dlh_rt_registered,d.totals.dlh_rt_total,"100%"].forEach(v=>total.append(el("th","",v)));
   table.append(total);
   note.replaceChildren(el("strong","", "PERLU REKONSILIASI ADMINISTRATIF"));
   note.append(el("p","",d.reconciliation.decision));
   (d.reconciliation.caveats||[]).forEach(item=>note.append(el("p","", "• "+item)));
   const links=el("div","actions");
   d.sources.forEach(source=>{const a=el("a","btn secondary","Buka "+source.publisher);a.href=source.url;a.target="_blank";a.rel="noopener noreferrer";links.append(a);});
   if(evidence&&Array.isArray(evidence.evidence)){
    note.append(el("hr",""));
    note.append(el("strong","","BUKTI SILANG DOKUMEN"));
    evidence.evidence.forEach(source=>{
     const p=el("p","");
     p.append(document.createTextNode(source.publisher+": "+source.evidence+" "));
     const a=el("a","","Lihat sumber");a.href=source.url;a.target="_blank";a.rel="noopener noreferrer";p.append(a);
     note.append(p);
    });
    note.append(el("p","", "Status: "+evidence.status+". Bukti alamat parsial tidak dapat digunakan untuk menghitung total RT seluruh kelurahan."));
   }
   note.append(links);
   status.textContent="Snapshot sumber dimuat ("+d.observation_date+"). Bukti silang dokumen ditampilkan terpisah; register administrasi final tetap menunggu konfirmasi kelurahan.";
  }catch(error){status.textContent="Gagal memuat data RT/RW: "+error.message;}
 }
 load();
})();
