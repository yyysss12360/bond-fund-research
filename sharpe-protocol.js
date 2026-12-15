import {readJSON} from './resources.js';
let wealth,sharpeMethod,inflight;
export {sharpeMethod};
export async function prepareRiskFree(){
 const payload=await readJSON('data/risk_free.json');
 const next=new Map(payload.wealth),method=payload.metadata.method;
 if(!next.size||!method)throw Error('无风险利率数据尚未就绪');
 return ()=>{
   wealth=next;sharpeMethod=method;
   inflight=Promise.resolve();
 };
}
export function loadRiskFree(){
 if(!inflight){
   const task=prepareRiskFree().then(commit=>{if(inflight===task)commit()})
     .catch(error=>{if(inflight===task)inflight=null;throw error});
   inflight=task;
 }
 return inflight;
}
export function sharpeFromPairs(returns,pairs,periods=52){
 const excess=[];
 for(let i=0;i<returns.length;i++){
  if(!Number.isFinite(returns[i]))continue;
  const [start,end]=pairs[i],a=wealth.get(start),b=wealth.get(end);
  if(!Number.isFinite(a)||!Number.isFinite(b)||end<=start)return null;
  excess.push(returns[i]-(b/a-1));
 }
 if(excess.length<Math.ceil(periods/4))return null;
 const mean=excess.reduce((a,b)=>a+b,0)/excess.length;
 const sd=Math.sqrt(excess.reduce((a,b)=>a+(b-mean)**2,0)/(excess.length-1));
 return sd>1e-12?mean/sd*Math.sqrt(periods):null;
}
