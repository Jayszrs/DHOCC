import {unzipSync,zipSync,strToU8,strFromU8} from 'fflate';
import {reportWorkbook} from './report-workbook.js';
import {DHSM_HEADERS,groupDhsmTickets} from './dhsm.js';

const xml=value=>String(value??'').replace(/[^\u0009\u000a\u000d\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu,'').replace(/[<>&"']/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&apos;'}[c]));
const declaration='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const main='http://schemas.openxmlformats.org/spreadsheetml/2006/main',rels='http://schemas.openxmlformats.org/package/2006/relationships',office='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const drawing='http://schemas.openxmlformats.org/drawingml/2006/main',charts='http://schemas.openxmlformats.org/drawingml/2006/chart';
const serial=day=>(Date.parse(day+'T00:00:00Z')-Date.parse('1899-12-30T00:00:00Z'))/86400000;
const formula=(expression,value)=>({formula:expression,value});
const cell=(ref,value,style=0)=>{
 if(value&&typeof value==='object'&&Object.hasOwn(value,'formula'))return `<c r="${ref}" s="${style}"${typeof value.value==='number'?'':' t="str"'}><f>${xml(value.formula)}</f><v>${xml(value.value)}</v></c>`;
 return typeof value==='number'?`<c r="${ref}" s="${style}"><v>${value}</v></c>`:`<c r="${ref}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${xml(value)}</t></is></c>`;
};
const column=index=>{let result='';for(index++;index;index=Math.floor((index-1)/26))result=String.fromCharCode(65+(index-1)%26)+result;return result;};
function sheetBuilder(){
 const rows=new Map();
 return {set(row,col,value,style=0){if(!rows.has(row))rows.set(row,new Map());rows.get(row).set(col,cell(column(col)+row,value,style));},
  data(height=22){return [...rows.entries()].sort((a,b)=>a[0]-b[0]).map(([r,cells])=>`<row r="${r}" ht="${typeof height==='function'?height(r):height}" customHeight="1">${[...cells.entries()].sort((a,b)=>a[0]-b[0]).map(([,c])=>c).join('')}</row>`).join('');}};
}
function worksheet({data,columns,last='P69',merges=[],filter='',freeze=0,tab='1760B8',drawingId='',selection='A1',zoom=85,pageBreaks=[],formatting='',hyperlinks=''}){
 return `<worksheet xmlns="${main}" xmlns:r="${office}"><sheetPr><tabColor rgb="FF${tab}"/><pageSetUpPr fitToPage="1"/></sheetPr><dimension ref="A1:${last}"/><sheetViews><sheetView workbookViewId="0" showGridLines="0" zoomScale="${zoom}">${freeze?`<pane ySplit="${freeze}" topLeftCell="A${freeze+1}" activePane="bottomLeft" state="frozen"/>`:''}<selection${freeze?' pane="bottomLeft"':''} activeCell="${selection}" sqref="${selection}"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="22"/><cols>${columns.map((c,i)=>`<col min="${i+1}" max="${i+1}" width="${typeof c==='object'?c.width:c}" customWidth="1"${typeof c==='object'&&c.hidden?' hidden="1"':''}/>`).join('')}</cols><sheetData>${data}</sheetData>${filter?`<autoFilter ref="${filter}"/>`:''}${merges.length?`<mergeCells count="${merges.length}">${merges.map(r=>`<mergeCell ref="${r}"/>`).join('')}</mergeCells>`:''}${formatting}${hyperlinks}<printOptions horizontalCentered="1"/><pageMargins left="0.25" right="0.25" top="0.4" bottom="0.4" header="0.15" footer="0.15"/><pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/>${pageBreaks.length?`<rowBreaks count="${pageBreaks.length}" manualBreakCount="${pageBreaks.length}">${pageBreaks.map(id=>`<brk id="${id}" max="16383" man="1"/>`).join('')}</rowBreaks>`:''}${drawingId?`<drawing r:id="${drawingId}"/>`:''}</worksheet>`;
}
const titleText=title=>`<c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="en-US" sz="1400" b="1"><a:solidFill><a:srgbClr val="203442"/></a:solidFill><a:latin typeface="Calibri"/></a:rPr><a:t>${xml(title)}</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title>`;
const chartText='<a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="1000"><a:solidFill><a:srgbClr val="53677A"/></a:solidFill><a:latin typeface="Calibri"/></a:defRPr></a:pPr><a:endParaRPr lang="en-US"/></a:p>';
const shape=color=>`<c:spPr><a:solidFill><a:srgbClr val="${color}"/></a:solidFill><a:ln><a:noFill/></a:ln></c:spPr>`;
function stringRef(ref,values){return `<c:strRef><c:f>${xml(ref)}</c:f><c:strCache><c:ptCount val="${values.length}"/>${values.map((v,i)=>`<c:pt idx="${i}"><c:v>${xml(v)}</c:v></c:pt>`).join('')}</c:strCache></c:strRef>`;}
function numberRef(ref,values,format='0'){return `<c:numRef><c:f>${xml(ref)}</c:f><c:numCache><c:formatCode>${format}</c:formatCode><c:ptCount val="${values.length}"/>${values.map((v,i)=>`<c:pt idx="${i}"><c:v>${v}</c:v></c:pt>`).join('')}</c:numCache></c:numRef>`;}
function series({index=0,name,color,catRef,categories,valRef,values,line=false,format='0',dashed=false,points=[]}){
 const paint=line?`<c:spPr><a:ln w="25400"><a:solidFill><a:srgbClr val="${color}"/></a:solidFill>${dashed?'<a:prstDash val="dash"/>':''}</a:ln></c:spPr><c:marker><c:symbol val="${dashed?'none':'circle'}"/>${dashed?'':'<c:size val="4"/>'}</c:marker>`:shape(color);
 return `<c:ser><c:idx val="${index}"/><c:order val="${index}"/><c:tx><c:v>${xml(name)}</c:v></c:tx>${paint}${points.map((c,i)=>`<c:dPt><c:idx val="${i}"/>${shape(c)}</c:dPt>`).join('')}<c:cat>${stringRef(catRef,categories)}</c:cat><c:val>${numberRef(valRef,values,format)}</c:val>${line?'<c:smooth val="0"/>':''}</c:ser>`;
}
function axes(cat,val,{horizontal=false,secondary=false}={}){
 return `<c:catAx><c:axId val="${cat}"/><c:scaling><c:orientation val="${horizontal?'maxMin':'minMax'}"/></c:scaling><c:delete val="${secondary?1:0}"/><c:axPos val="${horizontal?'l':'b'}"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:txPr>${chartText}</c:txPr><c:crossAx val="${val}"/><c:crosses val="autoZero"/><c:auto val="1"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/></c:catAx><c:valAx><c:axId val="${val}"/><c:scaling><c:orientation val="minMax"/>${secondary?'<c:max val="1"/>':''}<c:min val="0"/></c:scaling><c:delete val="0"/><c:axPos val="${secondary?'r':horizontal?'b':'l'}"/>${secondary?'':'<c:majorGridlines><c:spPr><a:ln w="6350"><a:solidFill><a:srgbClr val="E4EAF0"/></a:solidFill></a:ln></c:spPr></c:majorGridlines>'}<c:numFmt formatCode="${secondary?'0%':'0'}" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:txPr>${chartText}</c:txPr><c:crossAx val="${cat}"/><c:crosses val="${secondary?'max':'autoZero'}"/><c:crossBetween val="between"/></c:valAx>`;
}
function chart(title,plot,{legend=true}={}){return `<c:chartSpace xmlns:c="${charts}" xmlns:a="${drawing}" xmlns:r="${office}"><c:lang val="en-US"/><c:roundedCorners val="0"/><c:chart>${titleText(title)}<c:autoTitleDeleted val="0"/><c:plotArea><c:layout/>${plot}</c:plotArea>${legend?`<c:legend><c:legendPos val="b"/><c:layout/><c:overlay val="0"/><c:txPr>${chartText}</c:txPr></c:legend>`:''}<c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/><c:showDLblsOverMax val="0"/></c:chart><c:spPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:ln w="9525"><a:solidFill><a:srgbClr val="DCE4EC"/></a:solidFill></a:ln></c:spPr><c:txPr>${chartText}</c:txPr></c:chartSpace>`;}
const labels='<c:dLbls><c:dLblPos val="outEnd"/><c:showLegendKey val="0"/><c:showVal val="1"/><c:showCatName val="0"/><c:showSerName val="0"/><c:showPercent val="0"/><c:showBubbleSize val="0"/></c:dLbls>';
function barChart(title,groups,catCol,valCol,{horizontal=true,id=100}={}){
 const data=groups.length?groups:[{label:'Tidak ada tiket',count:0}],end=data.length+5;
 const s=series({name:'Jumlah tiket',color:'1760B8',catRef:`'Rekap'!$${catCol}$6:$${catCol}$${end}`,categories:data.map(r=>r.label),valRef:`'Rekap'!$${valCol}$6:$${valCol}$${end}`,values:data.map(r=>r.count)});
 return chart(title,`<c:barChart><c:barDir val="${horizontal?'bar':'col'}"/><c:grouping val="clustered"/><c:varyColors val="0"/>${s}${labels}<c:gapWidth val="85"/><c:axId val="${id}"/><c:axId val="${id+1}"/></c:barChart>${axes(id,id+1,{horizontal})}`,{legend:false});
}
const safeCriteria=ref=>`"="&SUBSTITUTE(SUBSTITUTE(SUBSTITUTE(${ref},"~","~~"),"*","~*"),"?","~?")`;
const stripeText=20,stripeCount=21,stripeDate=22,totalLabel=23,totalCount=24,dailyLink=25,sectionHeading=26;
const ticketTypes=new Map([['INC','Incident'],['REQ','Request']]);

function ticketSheet(rows){
 const widths=[23,10,58,10,25,28,31,28,22,18,21,15];
 const required=new Set(['ticket','ticket_type','title','site','status']);
 const normalized=new Set([...required,'priority','category','sla']);
 const source=DHSM_HEADERS.map((header,i)=>({header,field:header.toLowerCase(),width:widths[i]}));
 source.splice(1,0,{header:'Jenis Tiket',field:'ticket_type',width:19});
 const values=rows.map(ticket=>source.map(({field})=>{
  if(field==='ticket_type'){
   const prefix=String(ticket.ticket??'').trim().slice(0,3).toUpperCase();
   return ticketTypes.get(prefix)??'Tidak diketahui';
  }
  const value=normalized.has(field)?ticket[field]:ticket.raw?.[field]??ticket[field];
  // Older snapshots retain the placeholders originally exported for unassigned tickets.
  if(['group','engineer'].includes(field)&&/^[\s\u2013\u2014\ufffd-]*$/.test(String(value??'')))return '';
  return String(value??'').trim()?value:'';
 }));
 const visible=source.map((field,index)=>({...field,index})).filter(({field,index})=>required.has(field)||values.some(row=>row[index]!==''));
 const refs=Object.fromEntries(visible.map(({field},i)=>[field,column(i)]));
 refs.created_date=column(visible.length);
 const raw=sheetBuilder(),heights=new Map();
 visible.forEach(({header},i)=>raw.set(1,i,header,12));
 raw.set(1,visible.length,'Created Date',12);
 for(const [i,ticket] of rows.entries()){
  const row=i+2;
  let lines=1;
  visible.forEach(({index,width},col)=>{
   const value=values[i][index];
   raw.set(row,col,value,i%2?stripeText:0);
   const wrapped=String(value).split(/\r?\n/).reduce((count,line)=>count+Math.max(1,Math.ceil(line.length/(width-3))),0);
   lines=Math.max(lines,wrapped);
  });
  heights.set(row,Math.min(180,Math.max(28,lines*15+10)));
  raw.set(row,visible.length,serial(ticket.created_date),19);
 }
 const end=rows.length+1;
 const formatting=field=>{
  const col=refs[field],first=`${col}2`;
  if(!col||!rows.length)return '';
  const closed=`OR(${first}="Closed",${first}="Resolved")`;
  const rules=field==='status'
   ?[[0,closed],[1,`AND(${first}<>"",NOT(${closed}))`]]
   :[[0,`${first}="Met"`],[2,`${first}="Breached"`]];
  return `<conditionalFormatting sqref="${first}:${col}${end}">${rules.map(([id,expression],i)=>`<cfRule type="expression" dxfId="${id}" priority="${(field==='status'?1:3)+i}"><formula>${xml(expression)}</formula></cfRule>`).join('')}</conditionalFormatting>`;
 };
 return {refs,xml:worksheet({
  data:raw.data(row=>row===1?32:heights.get(row)),
  columns:[...visible.map(({width})=>width),{width:16,hidden:true}],
  last:`${refs.created_date}${end}`,filter:`A1:${column(visible.length-1)}${end}`,
  freeze:1,selection:'A2',tab:'7A8A99',formatting:formatting('status')+formatting('sla'),
 })};
}

function dailySheet({rows,summary,scope,range}){
 const daily=sheetBuilder();
 const columns=[18,16,20,15,18,24,14],merges=['A2:G2','A3:G3','A4:G4','A5:D5','E5:G5'];
 daily.set(2,0,'Status Daily DHSM',13);
 daily.set(3,0,scope,6);
 daily.set(4,0,'Tanggal mengikuti Created Date. Status mengikuti laporan aktif. Selesai mencakup Closed dan Resolved.',6);
 daily.set(5,0,'Ringkasan per hari',sectionHeading);
 daily.set(5,4,'Rincian per status',sectionHeading);
 ['Tanggal','Tiket masuk','Masih terbuka','Selesai','Tanggal','Status tiket','Jumlah'].forEach((label,i)=>daily.set(6,i,label,12));
 daily.set(7,0,'Total periode',totalLabel);
 const totals=[['O6',summary.total],['O7',summary.open],['O8',summary.closed]];
 totals.forEach(([ref,value],i)=>daily.set(7,i+1,formula(`'Rekap'!${ref}`,value),totalCount));

 const ticketsByDay=new Map();
 for(const ticket of rows){
  if(!ticketsByDay.has(ticket.created_date))ticketsByDay.set(ticket.created_date,[]);
  ticketsByDay.get(ticket.created_date).push(ticket);
 }
 let detailRow=8;
 const heights=new Map();
 for(const [i,day] of summary.trend.entries()){
  const r=i+8,recapRow=i+6,numberStyle=i%2?stripeCount:3,dateStyle=i%2?stripeDate:19;
  daily.set(r,0,serial(day.date),dateStyle);
  daily.set(r,1,formula(`'Rekap'!B${recapRow}`,day.total),numberStyle);
  daily.set(r,2,formula(`'Rekap'!C${recapRow}`,day.open),numberStyle);
  daily.set(r,3,formula(`B${r}-C${r}`,day.total-day.open),numberStyle);
  for(const item of groupDhsmTickets(ticketsByDay.get(day.date),'status')){
   daily.set(detailRow,4,serial(day.date),dateStyle);
   daily.set(detailRow,5,item.label,i%2?stripeText:0);
   daily.set(detailRow,6,formula(`COUNTIFS(${range('created_date')},E${detailRow},${range('status')},${safeCriteria('F'+detailRow)})`,item.count),numberStyle);
   heights.set(detailRow,Math.min(160,Math.max(24,Math.ceil(item.label.length/(columns[5]-3))*15+8)));
   detailRow++;
  }
 }
 if(!rows.length){
  daily.set(8,0,'Tidak ada tiket pada filter ini.',6);
  merges.push('A8:G8');
 }
 return worksheet({
  data:daily.data(r=>r===2?34:r===3?Math.max(32,Math.ceil(scope.length/100)*15+8):r===6?30:heights.get(r)||26),
  columns,last:`G${Math.max(8,detailRow-1)}`,merges,freeze:7,selection:'A8',tab:'247A91',zoom:95,
 });
}

export function dhsmWorkbook({rows,summary:s,selectedImport=null},filters={}){
 const names=['Dashboard DHSM','Pareto Analysis','Rekap','Incidents Management','Status Daily'];
 const files=unzipSync(reportWorkbook(names.map(name=>({name,rows:[['']]}))));
 const put=(path,body)=>files[path]=strToU8(declaration+body),read=path=>strFromU8(files[path]);
 const source=ticketSheet(rows),last=Math.max(2,rows.length+1);
 const range=field=>`'Incidents Management'!$${source.refs[field]}$2:$${source.refs[field]}$${last}`;
 const from=filters.from||s.coverage.from,to=filters.to||s.coverage.to;
 const scope=[from&&to?`${from} s.d. ${to}`:from?`Mulai ${from}`:to?`Sampai ${to}`:'Tidak ada tiket',...['site','status','category','priority','issue','search'].filter(k=>filters[k]).map(k=>`${k}: ${filters[k]}`)].join(' · ');
 put('xl/worksheets/sheet4.xml',source.xml);
 put('xl/worksheets/sheet5.xml',dailySheet({rows,summary:s,scope,range}));

 const recap=sheetBuilder();recap.set(2,0,'Rekap DHSM',13);recap.set(3,0,scope,6);
 const headerMap={0:'Tanggal',1:'Tiket masuk',2:'Masih terbuka',3:'Label tanggal',4:'Status',5:'Jumlah',7:'Site',8:'Jumlah',10:'Kategori',11:'Jumlah',13:'Indikator',14:'Nilai',16:'Label status'};
 for(const[c,label]of Object.entries(headerMap))recap.set(5,Number(c),label,12);
 const trend=s.trend.length?s.trend:[{date:from||'1900-01-01',total:0,open:0}],dateLabels=[];
 for(const[i,d]of trend.entries()){
  const row=i+6,label=s.total?new Intl.DateTimeFormat('en-GB',{day:'2-digit',month:'short',timeZone:'UTC'}).format(new Date(d.date+'T00:00:00Z')):'Tidak ada tiket';dateLabels.push(label);
  recap.set(row,0,s.total?serial(d.date):'',19);recap.set(row,1,formula(`IF($O$6=0,0,COUNTIF(${range('created_date')},A${row}))`,d.total),3);
  recap.set(row,2,formula(`IF($O$6=0,0,COUNTIFS(${range('created_date')},A${row},${range('status')},"<>Closed",${range('status')},"<>Resolved"))`,d.open),3);
  recap.set(row,3,s.total?formula(`TEXT(A${row},"dd mmm")`,label):label);
 }
 const groups=(data,nameCol,countCol,field)=>{
  for(const[i,item]of (data.length?data:[{label:'Tidak ada tiket',count:0}]).entries()){
   const row=i+6,ref=column(nameCol)+row;recap.set(row,nameCol,item.label);
   let expression='0';
   if(data.length&&source.refs[field]){
    expression=`COUNTIF(${range(field)},${safeCriteria(ref)})`;
    if(item.label.toLowerCase()==='belum diisi')expression+=`+COUNTBLANK(${range(field)})`;
   }else if(data.length&&item.label==='Belum diisi')expression='$O$6';
   recap.set(row,countCol,formula(expression,item.count),3);
  }
 };
 groups(s.statuses,4,5,'status');groups(s.sites,7,8,'site');groups(s.categories,10,11,'category');
 const statusLabels=(s.statuses.length?s.statuses:[{label:'Tidak ada tiket',count:0}]).map((item,i)=>{const r=i+6,label=s.total?`${item.label} (${new Intl.NumberFormat('id-ID',{maximumFractionDigits:1}).format(item.count/s.total*100)}%)`:item.label;recap.set(r,16,formula(`IF($O$6=0,E${r},E${r}&" ("&ROUND(F${r}/$O$6*100,1)&"%)")`,label));return label;});
 const slaCount=value=>source.refs.sla?`COUNTIF(${range('sla')},"${value}")`:'0';
 const stats=[['Total tiket',`COUNTA(${range('ticket')})`,s.total],['Tiket terbuka','O6-O8',s.open],['Tiket selesai',`COUNTIF(${range('status')},"Closed")+COUNTIF(${range('status')},"Resolved")`,s.closed],['SLA Met',slaCount('Met'),s.met],['SLA Breached',slaCount('Breached'),s.breached],['SLA dinilai','SUM(O9:O10)',s.assessed],['SLA terpenuhi','IF(O11=0,"",O9/O11)',s.sla===null?'':s.sla/100]];
 stats.forEach(([label,expression,value],i)=>{recap.set(i+6,13,label);recap.set(i+6,14,formula(expression,value),i===6?4:3);});
 const noteRow=Math.max(17,s.statuses.length+7);
 recap.set(noteRow,13,'SLA dinilai = Met + Breached.',6);recap.set(noteRow+1,13,'Aging adalah usia saat ekspor, bukan waktu selesai.',6);
 put('xl/worksheets/sheet3.xml',worksheet({data:recap.data(r=>r===2?34:r===3?Math.max(26,Math.ceil(scope.length/220)*16+8):24),columns:[17,15,18,17,18,13,3,13,13,3,28,13,3,38,18,3,30],last:`Q${Math.max(noteRow+1,trend.length+5,s.categories.length+5,s.sites.length+5)}`,merges:['A2:O2','A3:O3',`N${noteRow}:Q${noteRow}`,`N${noteRow+1}:Q${noteRow+1}`],freeze:5,selection:'A6',tab:'7691A5'}));

 const pareto=sheetBuilder();pareto.set(2,0,'Pareto gangguan DHSM',13);pareto.set(3,0,scope,6);
 pareto.set(2,7,'Start Date');pareto.set(2,8,from?serial(from):'',19);pareto.set(3,7,'End Date');pareto.set(3,8,to?serial(to):'',19);pareto.set(4,7,'Status');pareto.set(4,8,filters.status||'All');pareto.set(2,10,'Total Incidents');pareto.set(2,11,formula("'Rekap'!O6",s.total),3);pareto.set(3,10,'Top Issue Share');pareto.set(3,11,formula("IF('Rekap'!O6=0,0,B6/'Rekap'!O6)",(s.issues[0]?.count||0)/(s.total||1)),4);
 ['Incident Title','Count','Cumulative','Cumulative %','80% Reference','Label grafik'].forEach((h,i)=>pareto.set(5,i,h,12));
 const issues=s.issues.length?s.issues:[{label:'Tidak ada tiket',count:0,cumulative:0,percent:0}],shortLabels=[];
 issues.forEach((item,i)=>{const r=i+6,short=item.label.length>27?item.label.slice(0,24)+'…':item.label;shortLabels.push(short);pareto.set(r,0,item.label);pareto.set(r,1,formula(`COUNTIF(${range('title')},${safeCriteria('A'+r)})`,item.count),3);pareto.set(r,2,formula(i?`C${r-1}+B${r}`:`B${r}`,item.cumulative),3);pareto.set(r,3,formula(`IF('Rekap'!$O$6=0,0,C${r}/'Rekap'!$O$6)`,item.percent/100),4);pareto.set(r,4,.8,4);pareto.set(r,5,formula(`IF(LEN(A${r})>27,LEFT(A${r},24)&"…",A${r})`,short));});
 pareto.set(issues.length+8,0,'Urutan gangguan mengikuti hasil filter saat ekspor. Setelah menambah judul baru, ekspor ulang laporan.',6);
 put('xl/worksheets/sheet2.xml',worksheet({data:pareto.data(r=>r===2?34:r===3?Math.max(26,Math.ceil(scope.length/140)*16+8):r>=6&&r<issues.length+6?Math.max(24,Math.ceil(issues[r-6].label.length/56)*15+8):24),columns:[60,13,16,18,18,32,3,18,18,3,22,20],last:`L${issues.length+8}`,merges:['A2:F2','A3:F3',`A${issues.length+8}:F${issues.length+8}`],filter:`A5:F${issues.length+5}`,freeze:5,selection:'A6',tab:'C16A25'}));

 const dashboard=sheetBuilder(),merges=['A2:P2','A3:P3','A4:L4','M4:P4'];dashboard.set(2,0,'DHSM · Laporan ticketing',13);dashboard.set(3,0,scope,6);dashboard.set(4,0,selectedImport?.filename||'Gabungan laporan · status terbaru per nomor tiket',6);
 dashboard.set(4,12,'Buka Status Daily →',dailyLink);
 const metrics=[['Total tiket','O6',s.total,14],['Tiket terbuka','O7',s.open,17],['Tiket selesai','O8',s.closed,16],['SLA terpenuhi','O12',s.sla===null?'':s.sla/100,18]];
 metrics.forEach(([label,ref,value,style],i)=>{const col=i*4,a=column(col),b=column(col+3);dashboard.set(6,col,label,15);dashboard.set(7,col,formula(`'Rekap'!${ref}`,value),style);dashboard.set(9,col,i===3?`${s.met} Met / ${s.assessed} dinilai`:['Nomor tiket unik','Selain Closed / Resolved','Closed + Resolved'][i],6);merges.push(`${a}6:${b}6`,`${a}7:${b}8`,`${a}9:${b}9`);});
 dashboard.set(70,0,'Incidents Management menampilkan kolom yang terisi. Created Date tersimpan sebagai kolom bantu untuk ringkasan harian.',6);merges.push('A70:P70');
 const hyperlinks='<hyperlinks><hyperlink ref="M4" location="&apos;Status Daily&apos;!A1" display="Buka Status Daily"/></hyperlinks>';
 put('xl/worksheets/sheet1.xml',worksheet({data:dashboard.data(r=>r===2?34:r===3?Math.max(26,Math.ceil(scope.length/155)*15+8):r===4?26:22),columns:new Array(16).fill(10.5),last:'P70',merges,drawingId:'rIdDrawing',zoom:80,pageBreaks:[31],hyperlinks}));

 const first=issues.slice(0,10),end=first.length+5,catRef=`'Pareto Analysis'!$F$6:$F$${end}`,categories=shortLabels.slice(0,10);
 const count=series({name:'Jumlah tiket',color:'1760B8',catRef,categories,valRef:`'Pareto Analysis'!$B$6:$B$${end}`,values:first.map(r=>r.count)});
 const cumulative=series({index:1,name:'Kumulatif',color:'C16A25',catRef,categories,valRef:`'Pareto Analysis'!$D$6:$D$${end}`,values:first.map(r=>r.percent/100),line:true,format:'0.0%'});
 const reference=series({index:2,name:'Acuan 80%',color:'8B98A5',catRef,categories,valRef:`'Pareto Analysis'!$E$6:$E$${end}`,values:first.map(()=>.8),line:true,format:'0%',dashed:true});
 const paretoChart=chart('Pareto gangguan · 10 terbesar',`<c:barChart><c:barDir val="col"/><c:grouping val="clustered"/><c:varyColors val="0"/>${count}${labels}<c:gapWidth val="60"/><c:axId val="100"/><c:axId val="101"/></c:barChart><c:lineChart><c:grouping val="standard"/><c:varyColors val="0"/>${cumulative}${reference}<c:axId val="102"/><c:axId val="103"/></c:lineChart>${axes(100,101)}${axes(102,103,{secondary:true})}`);
 const statuses=s.statuses.length?s.statuses:[{label:'Tidak ada tiket',count:0}],colors={Closed:'29875E',Resolved:'247A91',Assigned:'367BD0',New:'C57519',Pending:'8D6A29'};
 const statusSeries=series({name:'Tiket',color:'1760B8',catRef:`'Rekap'!$Q$6:$Q${statuses.length+5}`,categories:statusLabels,valRef:`'Rekap'!$F$6:$F$${statuses.length+5}`,values:statuses.map(r=>r.count),points:statuses.map(r=>colors[r.label]||'64748B')});
 const statusChart=chart('Status tiket',`<c:doughnutChart><c:varyColors val="1"/>${statusSeries}<c:dLbls><c:showLegendKey val="0"/><c:showVal val="0"/><c:showCatName val="0"/><c:showSerName val="0"/><c:showPercent val="0"/></c:dLbls><c:firstSliceAng val="270"/><c:holeSize val="65"/></c:doughnutChart>`);
 const trendSeries=[['Tiket masuk','B','1760B8','total'],['Masih terbuka','C','C16A25','open']].map(([name,col,color,field],i)=>series({index:i,name,color,catRef:`'Rekap'!$D$6:$D$${trend.length+5}`,categories:dateLabels,valRef:`'Rekap'!$${col}$6:$${col}$${trend.length+5}`,values:trend.map(d=>d[field]),line:true})).join('');
 const trendChart=chart('Tren tiket masuk per hari',`<c:lineChart><c:grouping val="standard"/><c:varyColors val="0"/>${trendSeries}<c:axId val="200"/><c:axId val="201"/></c:lineChart>${axes(200,201)}`);
 const specs=[{xml:paretoChart,from:[0,10],to:[10,30]},{xml:statusChart,from:[10,10],to:[16,30]},{xml:trendChart,from:[0,31],to:[10,49]},{xml:barChart('Tiket per site',s.sites,'H','I',{id:300}),from:[10,31],to:[16,49]},{xml:barChart('Kategori gangguan',s.categories,'K','L',{id:400}),from:[0,50],to:[16,68]}];
 const marker=(tag,[col,row])=>`<xdr:${tag}><xdr:col>${col}</xdr:col><xdr:colOff>95250</xdr:colOff><xdr:row>${row}</xdr:row><xdr:rowOff>95250</xdr:rowOff></xdr:${tag}>`;
 put('xl/drawings/drawing1.xml',`<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="${drawing}" xmlns:r="${office}">${specs.map((spec,i)=>`<xdr:twoCellAnchor editAs="oneCell">${marker('from',spec.from)}${marker('to',spec.to)}<xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="${i+2}" name="DHSM Chart ${i+1}"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr><xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm><a:graphic><a:graphicData uri="${charts}"><c:chart xmlns:c="${charts}" r:id="rId${i+1}"/></a:graphicData></a:graphic></xdr:graphicFrame><xdr:clientData/></xdr:twoCellAnchor>`).join('')}</xdr:wsDr>`);
 put('xl/worksheets/_rels/sheet1.xml.rels',`<Relationships xmlns="${rels}"><Relationship Id="rIdDrawing" Type="${office}/drawing" Target="../drawings/drawing1.xml"/></Relationships>`);
 put('xl/drawings/_rels/drawing1.xml.rels',`<Relationships xmlns="${rels}">${specs.map((_,i)=>`<Relationship Id="rId${i+1}" Type="${office}/chart" Target="../charts/chart${i+1}.xml"/>`).join('')}</Relationships>`);
 specs.forEach((spec,i)=>put(`xl/charts/chart${i+1}.xml`,spec.xml));

 let styles=read('xl/styles.xml');
 styles=styles.replace('<numFmts count="2">','<numFmts count="3">').replace('</numFmts>','<numFmt numFmtId="166" formatCode="dd mmm yyyy"/></numFmts>');
 const font=(size,color,bold=false,underline=false)=>`<font>${bold?'<b/>':''}${underline?'<u/>':''}<sz val="${size}"/><color rgb="FF${color}"/><name val="Calibri"/></font>`;
 styles=styles.replace('<fonts count="4">','<fonts count="10">').replace('</fonts>',font(24,'203442',true)+font(28,'1760B8',true)+font(11,'53677A')+font(28,'147455',true)+font(28,'AD541E',true)+font(11,'1760B8',true,true)+'</fonts>');
 const fill=color=>`<fill><patternFill patternType="solid"><fgColor rgb="FF${color}"/><bgColor indexed="64"/></patternFill></fill>`;
 styles=styles.replace('<fills count="4">','<fills count="6">').replace('</fills>',fill('1760B8')+fill('EDF4FB')+'</fills>');
 const style=(fontId,fillId=0,numFmtId=0,horizontal='left')=>`<xf numFmtId="${numFmtId}" fontId="${fontId}" fillId="${fillId}" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="${horizontal}" vertical="center" wrapText="1"/></xf>`;
 const extraStyles=[
  style(1,4),style(4),style(5),style(6),style(7),style(8),style(5,0,165),style(0,0,166),
  style(0,5),style(0,5,3,'right'),style(0,5,166),style(1,4),style(1,4,3,'right'),style(9),style(6,5),
 ];
 const highlights=[['147455','DEF2E8'],['874C0A','FFF0D7'],['A02D35','FBE5E8']];
 const dxfs=highlights.map(([color,background])=>`<dxf><font><b/><color rgb="FF${color}"/></font><fill><patternFill><bgColor rgb="FF${background}"/></patternFill></fill></dxf>`).join('');
 styles=styles.replace('<cellXfs count="12">',`<cellXfs count="${12+extraStyles.length}">`).replace('</cellXfs>',extraStyles.join('')+'</cellXfs>').replace('</styleSheet>',`<dxfs count="${highlights.length}">${dxfs}</dxfs></styleSheet>`);
 files['xl/styles.xml']=strToU8(styles);
 const printNames=[
  ['Print_Area',0,"'Dashboard DHSM'!$A$1:$P$70"],
  ['Print_Titles',3,"'Incidents Management'!$1:$1"],
  ['Print_Titles',4,"'Status Daily'!$5:$6"],
 ].map(([name,id,ref])=>`<definedName name="_xlnm.${name}" localSheetId="${id}">${xml(ref)}</definedName>`).join('');
 files['xl/workbook.xml']=strToU8(read('xl/workbook.xml').replace('<workbookView/>','<workbookView activeTab="0"/>').replace(/<definedNames>[\s\S]*?<\/definedNames>/,`<definedNames>${printNames}</definedNames>`).replace('</workbook>','<calcPr calcId="191029" fullCalcOnLoad="1" forceFullCalc="1"/></workbook>'));
 files['[Content_Types].xml']=strToU8(read('[Content_Types].xml').replace('</Types>',`<Override PartName="/xl/drawings/drawing1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>${specs.map((_,i)=>`<Override PartName="/xl/charts/chart${i+1}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>`).join('')}</Types>`));
 return Buffer.from(zipSync(files));
}
