import {portalFetch as fetch} from './public-reader.js';
// Share only in-flight reads and a small set of explicitly requested, immutable snapshots.
const pending = new Map();
const memo = new Map();
let generation = 0;
export function clearResources(){
  generation += 1;
  memo.clear(); pending.clear();
}
export function resource(url,{retain=false,optional=false,timeout=20000,snapshot=''}={}){
  const key = generation+'|'+snapshot+'|'+url+'|'+optional;
  if(retain && memo.has(key)) return Promise.resolve(memo.get(key));
  if(pending.has(key)) return pending.get(key);
  const current = generation;
  const task = (async()=>{
    for(let attempt=0; attempt<2; attempt++){
      const abort = new AbortController();
      const timer = setTimeout(()=>abort.abort(),timeout);
      try{
        const headers=snapshot?{'X-Portal-Generation':snapshot}:undefined;
        const res = await fetch(url,{signal:abort.signal,headers});
        if(res.status===404 && optional) return {data:null,version:null};
        if(!res.ok){
          if(attempt===0 && [408,502,503,504].includes(res.status)){
            await new Promise(resolve=>setTimeout(resolve,280));continue;
          }
          throw Error(res.status===409?'数据版本已更新，请重新打开本页。':'数据读取失败 · HTTP '+res.status);
        }
        const payload = {data:await res.json(),version:res.headers.get('X-Snapshot')};
        if(retain && current===generation){
          if(memo.size>=16) memo.delete(memo.keys().next().value);
          memo.set(key,payload);
        }
        return payload;
      }catch(error){
        if(attempt===0 && error instanceof TypeError) continue;
        if(error.name==='AbortError')throw Error('数据读取超时，请重试。');
        throw error;
      }finally{clearTimeout(timer)}
    }
  })().finally(()=>pending.delete(key));
  pending.set(key,task);
  return task;
}
export async function readJSON(url,options){return (await resource(url,options)).data}
export function saveLocal(key,value){
  try{localStorage.setItem(key,JSON.stringify(value));return true}
  catch{window.dispatchEvent(new CustomEvent('portal-storage-error'));return false}
}
export function readLocal(key,fallback){
  try{const value=localStorage.getItem(key);return value===null?fallback:JSON.parse(value)}
  catch{return fallback}
}
export function showFailure(host,error,retry){
  if(!host?.isConnected)return;
  const box=document.createElement('section');
  box.className='panel pro-error';
  box.setAttribute('role','alert');
  const message=document.createElement('span');
  message.textContent=error?.message||'当前数据暂时无法读取。';
  const button=document.createElement('button');
  button.textContent='重新加载';
  button.onclick=()=>{button.disabled=true; retry()};
  box.append(message,button);host.replaceChildren(box);
}
