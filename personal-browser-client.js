import {readJSON} from './resources.js';
let worker,serial=0,manifest;
const pending=new Map(),running=new Map(),recent=new Map();
function reset(reason){
 for(const task of pending.values()){clearTimeout(task.timer);task.reject(Error(reason))}
 pending.clear();running.clear();recent.clear();
 worker?.terminate();worker=null;
}
globalThis.addEventListener?.('portal-catalog-updated',()=>{
 manifest=null;reset('数据已更新，请重新计算。');
});
export async function browserStatus(){
 if(!globalThis.Worker)throw Error('请使用支持网页计算的浏览器');
 manifest??=readJSON('browser-data/manifest.json').catch(e=>{manifest=null;throw e});
 return (await manifest).status;
}
export async function browserBacktest(request){
 await browserStatus();
 const version=(await manifest).source_signature;
 const key=JSON.stringify([version,request]);
 if(recent.has(key))return recent.get(key);
 if(running.has(key))return running.get(key);
 if(!worker){
   worker=new Worker(new URL('./personal-browser-worker.js',import.meta.url),{type:'module'});
   worker.onmessage=({data})=>{
      const task=pending.get(data.id);if(!task)return;
      clearTimeout(task.timer);pending.delete(data.id);
      if(data.error){task.reject(Error(data.error));return}
      if(recent.size>=5)recent.delete(recent.keys().next().value);
      recent.set(task.key,data);task.resolve(data);
   };
   worker.onerror=worker.onmessageerror=()=>reset('组合计算中断，请重试。');
 }
 const id=++serial;
 const result=new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>reset('组合计算超时，请重试。'),60000);
   pending.set(id,{key,resolve,reject,timer});
   worker.postMessage({id,request,version});
 }).finally(()=>{if(running.get(key)===result)running.delete(key)});
 running.set(key,result);
 return result;
}
