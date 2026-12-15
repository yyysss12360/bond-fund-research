const esc=v=>String(v??'—').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const names={government:'国债',local_government:'地方政府债',financial:'金融债',policy_financial_bonds:'其中：政策性金融债',corporate:'企业债',short_financing:'短期融资券',medium_notes:'中期票据',convertible:'可转债',ncd:'同业存单',bank_notes:'央行票据',other_bond:'其他债券',undisclosed:'未分项'};
const keys=Object.keys(names).filter(k=>k!=='policy_financial_bonds');
const colors=['#438cce','#83b6e3','#29a999','#e8b34e','#8c7bb5','#dd8b67','#b77491','#87ad65','#7f9da7','#bda58c','#d9e1e8'];
const pct=v=>v==null?'—':(v*100).toFixed(2)+'%';
export function mountBondHistory(host,history=[]){
 if(!history.length){host.innerHTML='<p class="v3-empty">暂无券种配置记录</p>';return;}
 let months=36,selected=history.at(-1).date;
 function draw(){
  const last=history.at(-1),from=new Date(last.date+'T00:00:00Z');from.setUTCMonth(from.getUTCMonth()-months);
  const rows=history.filter(r=>r.date>from.toISOString().slice(0,10));if(!rows.some(r=>r.date===selected))selected=last.date;
  const current=history.find(r=>r.date===selected),index=history.indexOf(current),prev=history[index-1];
  const active=keys.filter(k=>k==='undisclosed'?rows.some(r=>r.coverage<.999):rows.some(r=>r.weights[k]>0));
  const W=700,H=330,L=48,R=15,T=18,B=40,plotW=W-L-R,plotH=H-T-B,step=plotW/rows.length,bw=Math.min(38,step*.66);
  const rects=rows.map((row,i)=>{
   const x=L+i*step+step/2;let y=H-B;
   const bars=row.conflict?`<text x="${x}" y="${y-14}" text-anchor="middle" fill="#a67834">—</text>`:active.map(k=>{const v=k==='undisclosed'?Math.max(0,1-row.coverage):row.weights[k]??0,h=v*plotH;y-=h;return `<rect x="${x-bw/2}" y="${y}" width="${bw}" height="${h}" fill="${colors[keys.indexOf(k)]}"><title>${row.date} · ${names[k]} ${pct(v)}</title></rect>`}).join('');
   return `<g tabindex="0" role="button" aria-label="查看 ${row.date} 配置" data-bond-date="${row.date}">${row.date===selected?`<rect x="${x-step*.46}" y="8" width="${step*.92}" height="${plotH+18}" fill="#eaf3fa" rx="4"/>`:''}${bars}<text x="${x}" y="${H-17}" text-anchor="middle" fill="#526d87" font-size="12">${row.date.slice(2,4)}Q${Math.ceil(Number(row.date.slice(5,7))/3)}</text></g>`;
  }).join('');
  const visibleKeys=Object.keys(names).filter(k=>k!=='undisclosed'&&current.weights[k]!=null&&current.weights[k]>0);
  const allocationBars=`<div class="bond-current-bars">${visibleKeys.map(k=>{const value=current.weights[k],parent=k==='policy_financial_bonds',color=colors[keys.indexOf(parent?'financial':k)];return `<div class="bond-current-row ${parent?'bond-current-sub':''}"><span>${esc(parent?'↳ 政策性金融债':names[k])}</span><div class="bond-current-track"><i style="width:${Math.min(100,Math.max(0,value*100))}%;background:${color}"></i></div><strong>${pct(value)}</strong></div>`}).join('')}</div>`;
  host.innerHTML=`<div class="bond-history-head"><h3>券种配置</h3><div class="v3-periods"><button data-bond-months="12" class="${months===12?'active':''}">近1年</button><button data-bond-months="36" class="${months===36?'active':''}">近3年</button></div></div><div class="bond-history-layout"><div><div class="bond-table-heading"><strong>${selected}</strong><span>占债券市值</span></div>${allocationBars}<div class="v3-tablewrap"><table><thead><tr><th>券种</th><th>占比</th><th>较上期</th><th>市值 / 万元</th></tr></thead><tbody>${Object.entries(names).filter(([k])=>k!=='undisclosed'&&(current.weights[k]!=null||rows.some(r=>r.weights[k]>0))).map(([k,name])=>{const value=current.weights[k],before=prev?.weights[k],delta=value!=null&&before!=null?value-before:null;return `<tr class="${k==='policy_financial_bonds'?'bond-subcategory':''}"><td>${esc(name)}</td><td>${pct(value)}</td><td class="${delta>0?'bond-increase':delta<0?'bond-decrease':''}">${delta==null?'—':(delta>0?'+':'')+(delta*100).toFixed(2)+' pp'}</td><td>${current.amounts[k]==null?'—':(current.amounts[k]/1e4).toFixed(2)}</td></tr>`}).join('')}</tbody></table></div></div><div class="bond-history-plot"><div class="bond-table-heading"><strong>季度配置变化</strong><span>占债券市值 / %</span></div><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="近${months/12}年券种配置变化">${[0,.25,.5,.75,1].map(v=>`<line x1="${L}" x2="${W-R}" y1="${H-B-v*plotH}" y2="${H-B-v*plotH}" stroke="#e2eaf1"/><text x="${L-8}" y="${H-B-v*plotH+4}" text-anchor="end" font-size="12" fill="#617a90">${v*100}</text>`).join('')}${rects}</svg><div class="bond-history-legend">${active.map(k=>`<span><i style="background:${colors[keys.indexOf(k)]}"></i>${names[k]}</span>`).join('')}</div></div></div>`;
  host.querySelectorAll('[data-bond-months]').forEach(b=>b.onclick=()=>{months=+b.dataset.bondMonths;draw()});
  host.querySelectorAll('[data-bond-date]').forEach(b=>{b.onclick=()=>{selected=b.dataset.bondDate;draw()};b.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();selected=b.dataset.bondDate;draw()}}});
 }
 draw();
}
