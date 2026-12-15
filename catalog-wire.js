// Keep the same fund objects when extra peer metrics arrive, including active filters and PK selections.
function fill(rows,block){
  for(const [key,column] of Object.entries(block.data)){
    if(column.length!==rows.length)throw Error('基金目录长度有变化，请刷新。');
    for(let i=0;i<rows.length;i++)rows[i][key]=column[i];
  }
  for(const [key,missing] of Object.entries(block.absent)){
    for(const i of missing)delete rows[i][key];
  }
}
export function unpackCatalog(wire){
  const items=wire.base.data.id.map(()=>({metrics:{}}));
  fill(items,wire.base);
  for(const [period,block] of Object.entries(wire.periods)){
    fill(items.map(f=>f.metrics[period]={}),block);
  }
  for(const [key,[period,field]] of Object.entries(wire.alias)){
    for(const f of items)f[key]=f.metrics[period][field];
  }
  return {...wire.meta,funds:items};
}
export function addPeerMetrics(catalog,extra){
  const rows=catalog.funds;
  if(extra.run_id!==catalog.run_id||extra.ids.length!==rows.length||
     extra.ids.some((key,i)=>key!==rows[i].id))throw Error('基金目录已更新，请刷新。');
  for(const [period,block] of Object.entries(extra.periods)){
    fill(rows.map(f=>f.metrics[period]),block);
  }
}
