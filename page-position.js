// Keep page and nested table positions for module navigation in this tab.
const positions=new Map(), scrolled=new Set();
document.addEventListener('scroll',event=>{
 const target=event.target;
 if(target instanceof Element&&target.closest('#app')){
   if(scrolled.size>=80)scrolled.delete(scrolled.values().next().value);
   scrolled.add(target);
 }
},{capture:true,passive:true});
let activeKey=null,cancelRestore=null;
function pathFor(element,root){
 const parts=[];
 for(let node=element;node&&node!==root;node=node.parentElement){
  if(node.id){parts.unshift('#'+CSS.escape(node.id));break;}
  const siblings=[...node.parentElement.children].filter(x=>x.tagName===node.tagName);
  parts.unshift(node.tagName.toLowerCase()+`:nth-of-type(${siblings.indexOf(node)+1})`);
 }
 return parts.join(' > ');
}
export function rememberPage(){
 cancelRestore?.();
 const root=document.getElementById('app');if(!activeKey||!root)return;
 const scrolls=[...scrolled].filter(e=>root.contains(e)&&(e.scrollTop||e.scrollLeft))
  .map(e=>({path:pathFor(e,root),top:e.scrollTop,left:e.scrollLeft}));
 const details=[...root.querySelectorAll('details')].map(e=>({path:pathFor(e,root),open:e.open}));
 positions.delete(activeKey);
 if(positions.size>=48)positions.delete(positions.keys().next().value);
 positions.set(activeKey,{top:window.scrollY,left:window.scrollX,scrolls,details});
}
export function enterPage(key){scrolled.clear();activeKey=key;}
export function restorePage(key,isCurrent){
 cancelRestore?.();
 const saved=positions.get(key),root=document.getElementById('app');if(!saved||!root||!isCurrent())return;
 let stopped=false,frame=null;
 const stop=()=>{if(stopped)return;stopped=true;observer.disconnect();clearTimeout(timeout);if(frame!==null)cancelAnimationFrame(frame);for(const event of ['wheel','touchstart','pointerdown','keydown'])window.removeEventListener(event,stop,true);cancelRestore=null;};
 const apply=()=>{
  if(stopped||!isCurrent()){stop();return;}
  for(const item of saved.details){const node=root.querySelector(item.path);if(node&&node.open!==item.open)node.open=item.open;}
  for(const item of saved.scrolls){const node=root.querySelector(item.path);if(node){node.scrollTop=item.top;node.scrollLeft=item.left;}}
  window.scrollTo({top:saved.top,left:saved.left,behavior:'instant'});
 };
 const observer=new ResizeObserver(()=>{if(frame!==null)cancelAnimationFrame(frame);frame=requestAnimationFrame(()=>{frame=null;apply();});});
 const timeout=setTimeout(stop,2000);
 for(const event of ['wheel','touchstart','pointerdown','keydown'])window.addEventListener(event,stop,{capture:true,passive:true});
 observer.observe(root);cancelRestore=stop;apply();
}
