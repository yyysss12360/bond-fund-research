import {portfolioPages} from './portfolio-report-layout.mjs';
import {briefPages} from './fund-brief-layout.mjs';
// Both writers use the same sections and typed values as the active view.
const vendors=new Map();
function vendor(src,globalName) {
  if(!vendors.has(src)) vendors.set(src,new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    script.src=new URL('./vendor/'+src,import.meta.url).href;
    script.onload=()=>resolve(window[globalName]);
    script.onerror=()=>{vendors.delete(src);reject(Error('导出组件读取失败，请重试。'));};
    document.head.append(script);
  }));
  return vendors.get(src);
}
function download(blob,name) {
  const url=URL.createObjectURL(blob),a=document.createElement('a');
  a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);
}
function cellText(v,fmt) {
  if(v===null||v===undefined)return '—';
  if(typeof v==='number')return fmt==='%'?(100*v).toFixed(2)+'%':Number(v.toFixed(3)).toString();
  return String(v);
}
function chart(section) {
  const rows=section.rows,values=rows.flatMap(r=>r.slice(1,3)).filter(Number.isFinite);
  if(rows.length<2||!values.length)return {text:'暂无共同区间',color:'#637383'};
  const lo=Math.min(0,...values),hi=Math.max(0,...values),span=hi-lo||.01;
  const x=i=>55+650*i/(rows.length-1),y=v=>105-90*(v-lo)/span;
  const colors=['#296ca4','#ac753e'];
  let svg='<svg xmlns="http://www.w3.org/2000/svg" width="730" height="132" viewBox="0 0 730 132">';
  for(let i=0;i<4;i++){
    const val=lo+span*i/3,line=y(val);
    svg+='<path d="M55 '+line+' H705" stroke="#dce5ed" fill="none"/><text x="0" y="'+(line+3)+'" font-size="9">'+(100*val).toFixed(2)+'%</text>';
  }
  for(let k=1;k<=2;k++){
    let d='',on=false;
    rows.forEach((r,i)=>{if(!Number.isFinite(r[k])){on=false;return;}d+=(on?'L':'M')+x(i).toFixed(2)+' '+y(r[k]).toFixed(2)+' ';on=true;});
    if(d)svg+='<path d="'+d+'" stroke="'+colors[k-1]+'" stroke-width="1.6" fill="none"/>';
  }
  svg+='<text x="55" y="125" font-size="9">'+rows[0][0]+'</text><text x="647" y="125" font-size="9">'+rows.at(-1)[0]+'</text></svg>';
  return {stack:[{text:[{text:'━ '+section.head[1]+'     ',color:colors[0]},{text:'━ '+section.head[2],color:colors[1]}],fontSize:9},{svg,width:720}]};
}
function pdfTables(s) {
  if(s.chart)return [chart(s)];
  if(!s.rows.length)return [{text:'暂无记录',color:'#526e83'}];
  const blocks=[];
  for(let start=1;start<Math.max(2,s.head.length);start+=7) {
    const idx=[0,...s.head.map((_,i)=>i).slice(start,start+7)];
    const body=[idx.map(i=>({text:s.head[i],color:'#ffffff',fontSize:9})),...s.rows.map(row=>idx.map(i=>({text:cellText(row[i],s.formats?.[i]),fontSize:8.5})))];
    blocks.push({table:{headerRows:1,widths:idx.map((_,i)=>i===0&&idx.length>1?145:'*'),body},margin:[0,0,0,6],
      layout:{hLineWidth:()=>0,vLineWidth:()=>0,fillColor:r=>r===0?'#294f6c':r%2===0?'#f0f5f8':'#ffffff',paddingTop:()=>4,paddingBottom:()=>4}});
  }
  return blocks;
}
export async function downloadReport(doc,format) {
  const filename=doc.title.replace(/[\\/:*?"<>|]/g,'-')+'.'+format;
  if(format==='pdf'){
    const lib=await vendor('pdfmake-0.2.20.min.js','pdfMake');
    const font=new URL('./vendor/NotoSansSC-Regular.otf',import.meta.url).href;
    const boldFont=new URL('./vendor/NotoSansSC-ReportBold.otf',import.meta.url).href;
    const fonts={Report:{normal:font,bold:boldFont,italics:font,bolditalics:font}};
    const def={pageSize:'A4',pageOrientation:'landscape',pageMargins:[32,26,32,32],info:{title:doc.title},defaultStyle:{font:'Report',fontSize:10,color:'#19384e'},
      footer:(page,total)=>({text:page+' / '+total,alignment:'right',fontSize:8,margin:[0,7,32,0]}),
      content:[{text:doc.title,fontSize:20,margin:[0,0,0,5]},{text:doc.subtitle,color:'#496679',fontSize:10},
        ...doc.sections.flatMap(s=>[{text:s.title,fontSize:13,margin:[0,12,0,5],headlineLevel:1},...pdfTables(s)])],
      pageBreakBefore:(node,following)=>node.headlineLevel===1&&following.length===0};
    if(doc.brief){
      def.pageMargins=[26,18,26,22];
      def.defaultStyle.fontSize=9;
      def.content=briefPages(doc);
      def.footer=(page,total)=>({columns:[{text:'债券基金研究与评价　 /　'+doc.brief.profile.code},{text:page+' / '+total,alignment:'right'}],fontSize:7.6,color:'#61758d',margin:[26,4,26,0]});
    }
    if(doc.portfolio){
      def.pageMargins=[26,20,26,24];def.content=portfolioPages(doc);
      def.footer=(page,total)=>({columns:[{text:doc.title},{text:page+' / '+total,alignment:'right'}],fontSize:7.8,color:'#63788b',margin:[26,5,26,0]});
    }
    const report=lib.createPdf(def,undefined,fonts);
    // getBuffer returns a Promise in the bundled 0.2 writer when given a callback.
    const data=await new Promise((resolve,reject)=>{try{const task=report.getBuffer(resolve);task?.catch?.(reject);}catch(e){reject(e);}});
    download(new Blob([data],{type:'application/pdf'}),filename);
  }else{
    const Excel=await vendor('exceljs-4.4.0.min.js','ExcelJS'),wb=new Excel.Workbook();
    for(const s of doc.sections){
      const ws=wb.addWorksheet(s.title.replace(/[\\/:*?\[\]]/g,'·').slice(0,31));
      ws.addRow([doc.title]);ws.addRow([doc.subtitle]);ws.addRow(s.head);
      ws.getRow(1).font={size:14,bold:true,color:{argb:'FF19384E'}};
      ws.getRow(3).eachCell(c=>{c.font={bold:true,color:{argb:'FFFFFFFF'}};c.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF294F6C'}};});
      for(const [idx,row] of s.rows.entries()){
        const line=ws.addRow(row.map(v=>v??null));
        for(const [col,fmt] of Object.entries(s.rowFormats?.[idx]||{}))if(fmt==='%')line.getCell(+col+1).numFmt='0.00%';
      }
      for(let i=0;i<s.head.length;i++){
        const col=ws.getColumn(i+1);
        col.width=Math.max(16,Math.min(54,2+Math.max(s.head[i].length,...s.rows.slice(0,100).map(r=>typeof r[i]==='string'?r[i].length:0))*1.8));
        if(s.formats?.[i]==='%')col.numFmt='0.00%';
      }
      ws.views=[{state:'frozen',xSplit:1,ySplit:3}];
      ws.autoFilter={from:{row:3,column:1},to:{row:3,column:s.head.length}};
    }
    download(new Blob([await wb.xlsx.writeBuffer()],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}),filename);
  }
}
