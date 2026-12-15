import {computePersonal} from './personal-browser-engine.mjs';
let lastDataset=null,lastData=null;
async function readDataset(dataset,version){
 if(lastDataset===dataset&&lastData?.source_signature===version)return lastData;
 const response=await fetch(`browser-data/${dataset}.pack?v=${encodeURIComponent(version)}`);if(!response.ok)throw Error('历史数据读取失败，请重试');
 let data;
 if(globalThis.DecompressionStream){const stream=response.body.pipeThrough(new DecompressionStream('gzip'));data=await new Response(stream).json();}
 else{const {ungzip}=await import('./vendor/pako.esm.mjs');data=JSON.parse(ungzip(new Uint8Array(await response.arrayBuffer()),{to:'string'}));}
 if(data.source_signature!==version)throw Error('历史数据版本已更新，请刷新页面');
 lastDataset=dataset;lastData=data;return data;
}
self.onmessage=async({data:{id,request,version}})=>{
 const started=performance.now();
 try{const data=await readDataset(request.dataset,version);const loaded=performance.now();const result=computePersonal(data,request);self.postMessage({id,result,timing:{load_ms:loaded-started,compute_ms:performance.now()-loaded}});}
 catch(e){self.postMessage({id,error:e.message});}
};
