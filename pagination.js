const escapeText=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

export function pageNumbers(page,totalPages){
 const total=Math.max(1,Math.trunc(totalPages)||1),current=Math.max(1,Math.min(total,Math.trunc(page)||1));
 if(total<=8)return Array.from({length:total},(_,i)=>i+1);
 const chosen=new Set([1,2,3,total-2,total-1,total,current-1,current,current+1]);
 const sorted=[...chosen].filter(n=>n>=1&&n<=total).sort((a,b)=>a-b),result=[];
 for(const n of sorted){const last=result.at(-1);if(last&&n-last===2)result.push(last+1);else if(last&&n-last>2)result.push(null);result.push(n)}
 return result;
}

export function renderPagination(container,{page,totalPages,summary,onChange,label='表格分页',empty=false}){
 const total=Math.max(1,Math.trunc(totalPages)||1),current=Math.max(1,Math.min(total,Math.trunc(page)||1));
 container.classList.add('page-navigation');container.setAttribute('role','navigation');container.setAttribute('aria-label',label);
 container.innerHTML=`<div class="page-summary" aria-live="polite">${escapeText(summary)}<span>第 ${current} / ${total} 页</span></div><div class="page-controls"><button type="button" class="page-previous" data-page="${current-1}" ${current===1||empty?'disabled':''}>上一页</button><div class="page-numbers">${pageNumbers(current,total).map(n=>n==null?'<span class="page-ellipsis" aria-hidden="true">…</span>':`<button type="button" data-page="${n}" aria-label="第 ${n} 页" ${n===current?'aria-current="page"':''} ${empty?'disabled':''}>${n}</button>`).join('')}</div><button type="button" class="page-next" data-page="${current+1}" ${current===total||empty?'disabled':''}>下一页</button><form class="page-jump" novalidate><label>跳至 <input type="text" inputmode="numeric" pattern="[0-9]*" value="${current}" aria-label="跳转页码" title="输入1至${total}的页码" ${empty?'disabled':''}> 页</label><button type="submit" ${empty?'disabled':''}>前往</button></form></div>`;
 const go=requested=>{
  const value=Number(requested),next=Number.isFinite(value)?Math.max(1,Math.min(total,Math.trunc(value))):current;
  if(next!==current&&!empty){onChange(next);container.querySelector('[aria-current="page"]')?.focus({preventScroll:true})}
  else container.querySelector('.page-jump input').value=String(current);
 };
 container.querySelectorAll('[data-page]').forEach(button=>button.onclick=()=>go(button.dataset.page));
 container.querySelector('form').onsubmit=event=>{event.preventDefault();const input=container.querySelector('input');go(input.value.trim()===''?current:input.value)};
}
