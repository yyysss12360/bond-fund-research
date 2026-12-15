import {matchesFund, exactShare, matchedShareLabel} from './fund-match.js';
// Local product lookup. A selected share maps to its existing representative product.
const escapeHTML=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function bindFundSearch({root,funds,getQuery,onQuery,getSelected,onSelect,getVisibleCount}){
 const input=root.querySelector('input'),list=root.querySelector('[role=listbox]'),status=root.querySelector('[role=status]'),clear=root.querySelector('#clear-search');
 let matches=[],active=-1,composing=false,previousQuery;
 const close=()=>{list.hidden=true;input.setAttribute('aria-expanded','false');input.removeAttribute('aria-activedescendant');active=-1;};
 function feedback(){
  const q=getQuery().trim(),chosen=getSelected();clear.hidden=!q;
  status.hidden=!q;
  status.textContent=chosen?`已选基金：${chosen.name} · ${chosen.code}${getVisibleCount()===0?' · 当前筛选条件下无结果':''}`:`匹配 ${matches.length} 个产品 · 当前显示 ${getVisibleCount()} 个`;
 }
 function update(open=false){
  const q=getQuery().trim().toLowerCase();
  if(q===previousQuery){
    list.hidden=!(open&&q);input.setAttribute('aria-expanded',String(!list.hidden));feedback();return;
  }
  previousQuery=q;
  const ranks=new Map();
  const rank=f=>{
   if(!ranks.has(f))ranks.set(f,f.code===q?0:exactShare(f,q)?1:f.name.toLowerCase().startsWith(q)?2:3);
   return ranks.get(f);
  };
  matches=q?funds.filter(f=>matchesFund(f,q,[f.manager,f.company])).sort((a,b)=>{
   return rank(a)-rank(b)||a.code.localeCompare(b.code);
  }):[];
  active=-1;
  list.innerHTML=matches.length?matches.slice(0,8).map((f,i)=>{
   const share=matchedShareLabel(f,q);
   return `<div id="fund-suggestion-${i}" role="option" aria-selected="false" data-index="${i}"><span><strong>${escapeHTML(f.name)}</strong><small>${escapeHTML(f.code)} · ${escapeHTML(f.type)} · ${escapeHTML(f.style)}${share?` · 匹配份额 ${escapeHTML(share)}`:''}</small></span><span class="sv3-search-select">选择</span></div>`;
  }).join('')+(matches.length>8?`<div class="sv3-search-more">共 ${matches.length} 个匹配，继续输入可缩小范围</div>`:''):'<div class="sv3-search-empty">未找到匹配基金，请检查代码或名称</div>';
  list.hidden=!(open&&q);input.setAttribute('aria-expanded',String(!list.hidden));input.removeAttribute('aria-activedescendant');feedback();
 }
 function select(index){const f=matches[index];if(!f)return;onSelect(f);input.value=f.code;close();feedback();input.focus();}
 input.addEventListener('compositionstart',()=>{composing=true;});
 input.addEventListener('compositionend',()=>{composing=false;onQuery(input.value);update(true);});
 input.addEventListener('input',()=>{if(!composing){onQuery(input.value);update(true);}});
 input.addEventListener('focus',()=>{if(!getSelected())update(true);});
 input.addEventListener('keydown',event=>{
  if(event.isComposing||composing)return;
  if(event.key==='Escape'){close();event.preventDefault();return;}
  if(['ArrowDown','ArrowUp'].includes(event.key)){
   event.preventDefault();if(list.hidden)update(true);const count=Math.min(8,matches.length);if(!count)return;
   active=(active+(event.key==='ArrowDown'?1:-1)+count)%count;
   list.querySelectorAll('[role=option]').forEach((option,i)=>option.setAttribute('aria-selected',String(i===active)));
   input.setAttribute('aria-activedescendant',`fund-suggestion-${active}`);list.querySelector(`[data-index="${active}"]`)?.scrollIntoView({block:'nearest'});
  }else if(event.key==='Enter'&&!list.hidden&&matches.length){event.preventDefault();select(active<0?0:active);}
 });
 list.addEventListener('mousedown',event=>event.preventDefault());
 list.addEventListener('click',event=>{const option=event.target.closest('[data-index]');if(option)select(+option.dataset.index);});
 root.addEventListener('focusout',event=>{if(!root.contains(event.relatedTarget))close();});
 clear.onclick=()=>{onQuery('');input.value='';update(false);input.focus();};
 update(false);return {refresh:()=>update(false)};
}
