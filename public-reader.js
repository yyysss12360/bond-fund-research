// The public edition reads dated data files only. Account, filter and portfolio state stay on this device.
const root = new URL('./', import.meta.url);
const version = '20261215_151448_516619';
const nativeFetch = globalThis.fetch.bind(globalThis);
const reply = (data, status=200) => new Response(JSON.stringify(data), {
  status, headers:{'Content-Type':'application/json; charset=utf-8', 'X-Snapshot':version}
});
let candidates;
export async function readPack(key, options={}){
  if (!/^[a-zA-Z0-9_./-]+$/.test(key)||key.split('/').includes('..')) throw Error('资料名无效');
  const file = new URL(key.replace(/\.json$/,'.bin'),root);
  file.searchParams.set('rev',version);
  const r=await nativeFetch(file,{signal:options.signal});
  if(!r.ok)return r;
  const headers={'Content-Type':'application/json; charset=utf-8','X-Snapshot':version};
  if(globalThis.DecompressionStream&&r.body){
    return new Response(r.body.pipeThrough(new DecompressionStream('gzip')),{headers});
  }
  const {ungzip}=await import('./vendor/pako.esm.mjs');
  return new Response(ungzip(new Uint8Array(await r.arrayBuffer())),{headers});
}
async function json(key,options){
  const r=await readPack(key,options);
  if(!r.ok)throw Error('部分数据未能载入，请刷新后重试。');
  return r.json();
}
export async function inBatches(ids,load,limit=6){
  const rows=Array(ids.length);let n=0;
  await Promise.all(Array.from({length:Math.min(ids.length,limit)},async()=>{
    while(n<ids.length){const index=n++;rows[index]=await load(ids[index]);}
  }));
  return rows;
}
async function comparePeriods(params,options){
  const scope=params.get('scope'),dates=[params.get('current'),params.get('previous')].filter(Boolean);
  const n=params.get('count'),snapshots={};
  if(!['30','60','100','all'].includes(n)||!dates.length||!/^\w+$/.test(scope)||!dates.every(d=>/^\d{4}-\d{2}-\d{2}$/.test(d)))return reply({},400);
  await Promise.all(dates.map(async day=>{
    snapshots[day]=await json('pro-data/selection/'+scope+'/'+day+'.json',options);
  }));
  if(n!=='all'){
    const ids=new Set(Object.values(snapshots).flatMap(rows=>rows.slice(0,+n).map(row=>row[0])));
    for (const d of dates) snapshots[d]=snapshots[d].flatMap((row,i)=>ids.has(row[0])?[[...row,i+1]]:[]);
  }
  return reply({snapshots});
}
export async function portalFetch(input,options={}){
  const url=new URL(input,root),q=url.searchParams;
  if(url.origin!==root.origin)throw Error('数据地址无效');
  const path=decodeURIComponent(url.pathname.startsWith(root.pathname)?url.pathname.slice(root.pathname.length):url.pathname.slice(1));
  if(path==='api/portal/status')return reply({run_id:version,catalog_version:version,monitor_version:version,presentation_ready:true});
  if(path==='api/portfolio/candidates'){
    const ids=[...new Set((q.get('ids')||'').split(','))];
    candidates??=json('pro-data/candidates.json',options).catch(e=>{candidates=null;throw e});
    const data=await candidates;
    return reply({funds:ids.filter(id=>Object.hasOwn(data,id)).map(id=>data[id]),missing:ids.filter(id=>!Object.hasOwn(data,id))});
  }
  if(path==='pro-data/selection/pair.json')return comparePeriods(q,options);
  if(path.startsWith('api/'))return reply({error:'该操作需在研究工作台运行。'},405);
  return readPack(path,options);
}

