const escape=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));

export function tagHintAttributes(tag,description,fund){
 const evidence=fund?.detail_v3?.tag_evidence?.find(item=>item.tag===tag);
 const date=['短久期','中长久期'].includes(tag)?fund?.duration_date:evidence?.metric_date;
 return ` data-tag-hint="${escape(description)}" data-tag-title="${escape(tag)}"${date?` data-tag-date="${escape(date)}"`:''} aria-label="${escape(tag+'：'+description)}"`;
}

// One delegated tooltip serves dynamically rendered filter, detail and PK tags.
export function installTagHints(){
 if(document.getElementById('fund-tag-hint'))return;
 const tip=document.createElement('div');
 tip.id='fund-tag-hint';tip.className='fund-tag-hint';tip.role='tooltip';tip.hidden=true;
 document.body.append(tip);
 let active=null,showTimer,hideTimer,pinned=false;
 const trigger=node=>node instanceof Element?node.closest('[data-tag-hint]'):null;
 function hide(){
  clearTimeout(showTimer);clearTimeout(hideTimer);
  if(active){const ids=(active.getAttribute('aria-describedby')||'').split(/\s+/).filter(id=>id&&id!==tip.id);if(ids.length)active.setAttribute('aria-describedby',ids.join(' '));else active.removeAttribute('aria-describedby');}
  active=null;pinned=false;tip.hidden=true;
 }
 function position(){
  if(!active?.isConnected){hide();return;}
  const box=active.getBoundingClientRect(),gap=9,edge=12;
  tip.style.left='0px';tip.style.top='0px';
  const size=tip.getBoundingClientRect();
  const left=Math.max(edge,Math.min(box.left,innerWidth-size.width-edge));
  const below=box.bottom+gap+size.height<=innerHeight-edge;
  const top=below?box.bottom+gap:Math.max(edge,box.top-gap-size.height);
  tip.style.left=left+'px';tip.style.top=top+'px';
  tip.dataset.side=below?'below':'above';
 }
 function show(element){
  if(!element.isConnected||!element.dataset.tagHint)return;
  hide();active=element;
  const parts=element.dataset.tagHint.match(/[^。]+。?/g)||[];
  const lead=parts.shift()||'',rest=parts.join('').trim();
  tip.innerHTML=`<div class="fund-tag-hint-head"><span>标签说明</span><strong>${escape(element.dataset.tagTitle)}</strong></div><p class="fund-tag-hint-rule">${escape(lead)}</p>${rest?`<p class="fund-tag-hint-detail">${escape(rest)}</p>`:''}${element.dataset.tagDate?`<div class="fund-tag-hint-date">指标日期 <b>${escape(element.dataset.tagDate)}</b></div>`:''}`;
  tip.classList.toggle('invest-hint',!!element.dataset.investChecks);
  if(element.dataset.investChecks){
   const checks=JSON.parse(element.dataset.investChecks);
   tip.innerHTML=`<div class="fund-tag-hint-head"><span>可投条件</span><strong>${escape(element.dataset.tagTitle)}</strong></div><div class="invest-hint-grid">${checks.map(c=>`<div class="invest-hint-row"><div><b>${escape(c.label)}</b><span class="invest-hint-rule">${escape(c.rule)}</span><div class="invest-hint-observation">${c.value.length>16?'':'当前 '}${escape(c.value)}</div></div><span class="invest-check-result ${escape(c.kind)}">${escape(c.status)}</span></div>`).join('')||'<p>当前未设置门槛</p>'}</div>`;
  }
  const ids=(element.getAttribute('aria-describedby')||'').split(/\s+/).filter(Boolean);ids.push(tip.id);element.setAttribute('aria-describedby',[...new Set(ids)].join(' '));
  tip.hidden=false;position();
 }
 function scheduleHide(){if(pinned)return;clearTimeout(showTimer);clearTimeout(hideTimer);hideTimer=setTimeout(hide,160);}
 document.addEventListener('pointerover',event=>{
  if(pinned)return;
  if(tip.contains(event.target)){clearTimeout(hideTimer);return;}
  const element=trigger(event.target);if(!element)return;
  clearTimeout(hideTimer);if(element===active)return;
  clearTimeout(showTimer);showTimer=setTimeout(()=>show(element),140);
 });
 document.addEventListener('pointerout',event=>{
  const element=trigger(event.target);if(!element&&!tip.contains(event.target))return;
  if(element?.contains(event.relatedTarget)||tip.contains(event.relatedTarget))return;
  if(trigger(event.relatedTarget)===active&&active)return;
  scheduleHide();
 });
 document.addEventListener('focusin',event=>{const element=trigger(event.target);if(element)show(element);else if(!tip.contains(event.target))hide();});
 document.addEventListener('focusout',event=>{if(trigger(event.target)&&!tip.contains(event.relatedTarget))scheduleHide();});
 document.addEventListener('keydown',event=>{if(event.key==='Escape')hide();});
 document.addEventListener('click',event=>{const element=trigger(event.target);if(element?.hasAttribute('data-hint-toggle')){show(element);pinned=true;return;}if(!tip.contains(event.target))hide();});
 document.addEventListener('scroll',event=>{if(pinned){position();return;}if(!tip.contains(event.target))hide();},true);
 window.addEventListener('resize',()=>{if(active)position();});
 window.addEventListener('hashchange',hide);
}
