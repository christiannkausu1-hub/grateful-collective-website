window.gcPaymentPencilIcon="<svg width=\"16\" height=\"16\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"m15 5 4 4M4 20l4-1 12-12a2.8 2.8 0 0 0-4-4L4 15z\"/></svg>";
/* GC bundle script 01: unnamed */
function themedConfirm(message){
 return new Promise(resolve=>{
  const overlay=document.getElementById('gcConfirmOverlay');
  const ok=document.getElementById('gcConfirmOK');
  const cancel=document.getElementById('gcConfirmCancel');
  const title=document.getElementById('gcConfirmTitle');
  let msg=document.getElementById('gcConfirmMessage');
  const text=String(message||'Are you sure you want to continue?');
  // Defensive fallback for older cached markup: create the message node rather than
  // throwing a TypeError and silently preventing every confirmed action.
  if(overlay&&!msg){
   msg=document.createElement('p');msg.id='gcConfirmMessage';msg.className='gc-confirm-message';
   const actions=overlay.querySelector('.gc-confirm-actions');
   (actions?.parentElement||overlay).insertBefore(msg,actions||null);
  }
  if(!overlay||!ok||!cancel||!title||!msg){resolve(window.confirm(text));return;}
  msg.textContent=text;
  const isDelete=/delete|remove|archive/i.test(text);
  title.textContent=isDelete?'CONFIRM DELETION':'CONFIRM ACTION';
  ok.textContent=isDelete?'DELETE':'CONFIRM';
  ok.className=isDelete?'gc-confirm-delete':'primary';
  overlay.classList.add('open');
  ok.focus();
  let finished=false;
  function done(value){
   if(finished)return;finished=true;overlay.classList.remove('open');
   ok.removeEventListener('click',yes);cancel.removeEventListener('click',no);
   overlay.removeEventListener('click',outside);document.removeEventListener('keydown',key);
   resolve(value);
  }
  function yes(){done(true)}
  function no(){done(false)}
  function outside(e){if(e.target===overlay)no()}
  function key(e){if(e.key==='Escape')no();if(e.key==='Enter'&&overlay.classList.contains('open')){e.preventDefault();yes()}}
  ok.addEventListener('click',yes);cancel.addEventListener('click',no);
  overlay.addEventListener('click',outside);document.addEventListener('keydown',key);
 });
}

/* Fill these two values after creating your Supabase project. Never put a service_role key here. */
const SUPABASE_URL="https://zoqcymmdodcwhxjnvpfp.supabase.co";
const SUPABASE_ANON_KEY="sb_publishable_FwnEGEsNaxWyMuSmmBx0pw_smfPqGin";
let gcShowInactiveWorkers=false;let editingPupilId=null,sb=null,user=null,userRole=null,transactions=[],tenants=[],rentPayments=[],suppliers=[],payables=[],payablePayments=[],workers=[],payrollRecords=[],pupils=[],schoolTests=[],testPayments=[],gradeFees=[],reportData=[],gcPupilArrears=[],gcPupilArrearsError='';
const $=id=>document.getElementById(id),today=new Date(Date.now()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,10);
function money(n){return new Intl.NumberFormat('en-ZM',{style:'currency',currency:'ZMW',minimumFractionDigits:0,maximumFractionDigits:0}).format(Number(n)||0)}
function esc(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function gcAreaLabel(value){return String(value??'').replace(/\bTUCK SHOP\b/gi,'GROCERY STORE')}
/* Invoice compatibility: older Supabase trade_payables tables may not yet have
   the newer split-amount and repayment columns. Keep the complete invoice form
   data in the existing notes column as a recoverable fallback. */
const GC_INVOICE_META_MARKER='[[GC_INVOICE_META_V1]]';
const GC_INVOICE_META_KEYS=['business_area','subtotal','discount_amount','tax_amount','credit_terms_days','repayment_type','repayment_amount','repayment_date','repayment_channel','repayment_channel_start_date','daily_rate_percent','accrual_start_date','accrual_days','accrual_method'];
function gcInvoiceMetadataNotes(meta){return GC_INVOICE_META_MARKER+JSON.stringify(meta||{})}
function gcReadInvoiceMetadata(record){const notes=String(record?.notes||'');const at=notes.lastIndexOf(GC_INVOICE_META_MARKER);if(at<0)return{};try{const value=JSON.parse(notes.slice(at+GC_INVOICE_META_MARKER.length));return value&&typeof value==='object'&&!Array.isArray(value)?value:{}}catch{return{}}}
function gcHydrateInvoice(record){const result={...record},meta=gcReadInvoiceMetadata(record);for(const key of GC_INVOICE_META_KEYS){if((result[key]===undefined||result[key]===null||result[key]==='')&&meta[key]!==undefined)result[key]=meta[key]}return result}
function gcInvoiceMissingColumn(error){const code=String(error?.code||'');const message=[error?.message,error?.details,error?.hint].filter(Boolean).join(' ');return code==='PGRST204'||code==='42703'||/PGRST204|column .* does not exist|could not find the .* column .*schema cache|schema cache.*column/i.test(message)}
function gcDisplayHtml(value){const html=String(value??'');return html.replace(/(^|>)([^<>]*)(?=<|$)/g,(_,prefix,text)=>prefix+gcAreaLabel(text))}
function toast(s){$('toast').textContent=s;$('toast').style.display='block';setTimeout(()=>$('toast').style.display='none',2500)}
function total(rows,type,area){return rows.filter(t=>(!type||t.type===type)&&(!area||t.area===area)).reduce((a,t)=>a+Number(t.amount||0),0)}
function buildRentScheduleRows(){
 const rows=[['Property / tenant','Period start','Rent due date','Rent due','Paid','Balance','Status','Action']];
 (tenants||[]).forEach(t=>{
  let deleteActionAdded=false;
  (rentalPeriods(t)||[]).forEach(p=>{
   const isOverdue=Number(p.balance)>0&&String(p.dueDate||'')<String(today);
   const actions=[];
   if(Number(p.balance)>0){
    actions.push(`<button class="primary small" type="button" onclick="openRentPayment('${String(t.id).replace(/'/g,'&#39;')}','${String(p.start||'').replace(/'/g,'&#39;')}',${Number(p.balance)})">Record payment</button>`);
   }
   if(isOverdue&&!deleteActionAdded){
    actions.push(`<button class="danger small gc-rent-delete-unit" type="button" title="Delete this rental unit and its calculated arrears" onclick="delTenant('${String(t.id).replace(/'/g,'&#39;')}')">DELETE UNIT</button>`);
    deleteActionAdded=true;
   }
   rows.push([
    esc(`${t.building||''} / ${t.tenant_name||''}`),
    esc(p.start||'—'),esc(p.dueDate||'—'),money(p.due),money(p.paid),money(p.balance),
    `<span class="pill">${esc(p.status||'—')}</span>`,
    actions.length?`<div class="gc-rent-schedule-actions">${actions.join('')}</div>`:'—'
   ]);
  });
 });
 return rows;
}
function renderRentalTables(){
 try{
  const unitRows=[['Property / building','Tenant','Monthly rent (ZMW)','Rent due day','Rental start date','Actions'],...(tenants||[]).map(t=>[
   esc(t.building||'—'),esc(t.tenant_name||'—'),money(t.monthly_rent),
   esc(t.due_day||String(t.rent_start_date||'').slice(-2)||'—'),esc(t.rent_start_date||'—'),
   `<span class="gc-rental-row-actions"><button class="soft small gc-rental-edit-icon" type="button" aria-label="Edit all rental details" title="Edit all rental details" onclick="editRentalUnit('${String(t.id).replace(/'/g,'&#39;')}')">✎</button> <button class="danger small" type="button" onclick="delTenant('${String(t.id).replace(/'/g,'&#39;')}')">DELETE UNIT</button></span>`
  ])];
  const unitEl=$('tenantRows');if(unitEl){unitEl.innerHTML=tbl(unitRows,'No rental units entered yet.');unitEl.dataset.gcLoadedClients=String((tenants||[]).length);unitEl.setAttribute('aria-label',`Rental register, ${(tenants||[]).length} clients`)}
  const countEl=$('tenantCount');if(countEl){const loaded=(tenants||[]).length,totalCount=window.gcRentalUnitsTotalCount;countEl.textContent=Number.isFinite(totalCount)&&totalCount>loaded?`${loaded} of ${totalCount} clients loaded`:`${loaded} client${loaded===1?'':'s'}`;}
  const dueEl=$('rentSchedule');if(dueEl)dueEl.innerHTML=tbl(buildRentScheduleRows(),'No rental periods due yet. Add a rental unit with its actual start date.');
  const payEl=$('rentPaymentRows');if(payEl)payEl.innerHTML=tbl([['Payment date','Property / tenant','Period start','Amount','Method','Action'],...(rentPayments||[]).slice(0,100).map(p=>{
   const t=(tenants||[]).find(x=>String(x.id)===String(p.rental_unit_id));
   return [esc(p.payment_date||'—'),esc(t?`${t.building||''} / ${t.tenant_name||''}`:'Deleted rental unit'),esc(p.period_start||'—'),money(p.amount),esc(p.method||'—'),`${window.gcPaymentEditButton('rent',p.id)} <button class="danger small" type="button" onclick="delRentPayment('${String(p.id).replace(/'/g,'&#39;')}')">Delete</button>`]
  })],'No rent payments recorded yet.');
 }catch(e){console.error('Rental tables render error:',e)}
}
/* Independent administrator refresh for the full rental register.
   Uses only the signed-in user's normal Supabase permissions and a stable ID order.
   A failed/incomplete fetch never replaces the last complete list with partial data. */
window.gcRefreshRentalRegister=async function(){
 const button=$('gcRentalRegisterRefresh');
 if(!sb||!user||userRole!=='administrator'){
  appAlert('The rental register can only be refreshed by a signed-in administrator.');return;
 }
 if(button){button.disabled=true;button.textContent='LOADING…';}
 try{
  const pageSize=500,maxRows=25000;let offset=0,expected=null;const all=[];const ids=new Set();
  while(offset<maxRows){
   const result=await sb.from('rental_units').select('*',{count:'exact'})
    .order('id',{ascending:true}).range(offset,offset+pageSize-1);
   if(result.error)throw new Error(result.error.message||'Supabase could not read the rental register.');
   if(expected===null&&result.count!==null&&result.count!==undefined&&Number.isFinite(Number(result.count)))expected=Number(result.count);
   if(expected!==null&&expected>maxRows)throw new Error(`The rental register contains ${expected} records, above the current safe loading limit. No partial list was displayed.`);
   const page=Array.isArray(result.data)?result.data:[];
   if(!page.length)break;
   for(const row of page){
    const key=row?.id===undefined||row?.id===null?null:String(row.id);
    if(key!==null&&!ids.has(key)){ids.add(key);all.push(row);}
    else if(key===null)all.push(row);
   }
   offset+=page.length;
   if(expected!==null&&all.length>=expected)break;
   if(expected===null&&page.length<pageSize)break;
  }
  if(expected!==null&&all.length!==expected)throw new Error(`Supabase reported ${expected} rental records, but only ${all.length} were loaded. The existing register was kept unchanged.`);
  all.sort((a,b)=>String(a.tenant_name||'').localeCompare(String(b.tenant_name||''),undefined,{sensitivity:'base'})||String(a.id||'').localeCompare(String(b.id||'')));
  tenants=all;window.gcRentalUnitsTotalCount=expected===null?all.length:expected;
  renderRentalTables();
  if(typeof render==='function')render();
  toast(`Rental register refreshed: ${all.length} client${all.length===1?'':'s'}.`);
 }catch(error){
  console.error('Full rental register refresh failed:',error);
  appAlert('The rental register could not load the complete client list. No rental records were deleted or changed. '+(error?.message||String(error)));
 }finally{
  if(button){button.disabled=false;button.textContent='REFRESH REGISTER';}
 }
};
let gcTableCounter=0;
function gcLaptopGroupedTable(rows){
 if(!Array.isArray(rows)||!rows.length)return {rows,kind:''};
 const headers=(rows[0]||[]).map(v=>gcTableDecodeSearchText(v).trim().toLowerCase());
 const body=rows.slice(1);const index=(...names)=>headers.findIndex(h=>names.some(n=>h===n||h.includes(n)));
 const make=(kind,groups)=>({kind,rows:[groups.map(g=>g.label),...body.map(row=>groups.map(g=>{
  if(g.indices.length===1)return row[g.indices[0]]??'—';
  return `<div class="gc-table-stack">${g.indices.map(i=>{const original=gcTableDecodeSearchText(rows[0][i]).trim();const pupilShortLabels={'Tuition paid':'PAID','Form fee':'FORM','Total received':'TOTAL','Tuition fees due':'DUE','Tuition balance':'BALANCE'};const shortLabel=kind==='pupils'&&(g.label==='PAYMENT RECEIVED'||g.label==='TUITION POSITION')?(pupilShortLabels[original]||original):original;return `<div class="gc-table-stack-item"><span class="gc-table-stack-label">${esc(shortLabel)}</span><span class="gc-table-stack-value">${row[i]??'—'}</span></div>`}).join('')}</div>`;
 }))]});
 const has=(...names)=>names.every(n=>headers.some(h=>h===n||h.includes(n)));
 /* Pupil register: keep one pupil per row; group the three fee figures and the
    pupil-type/requirements fields so every value stays readable on laptops. */
 if(headers.length>=10&&has('pupil name','class / grade','tuition paid','form fee','total received','tuition fees due','tuition balance','pupil type','requirements received')&&index('date / school term / year')>=0){
  return make('pupils',[
   {label:'PUPIL / CLASS',indices:[index('pupil name'),index('class / grade')]},
   {label:'PAYMENT RECEIVED',indices:[index('tuition paid'),index('form fee'),index('requirement fees paid'),index('total received')]},
   {label:'TUITION POSITION',indices:[index('tuition fees due'),index('tuition balance')]},
   {label:'PHONE',indices:[index('phone')]},
   {label:'TYPE / REQUIREMENTS',indices:[index('pupil type'),index('requirements received')]},
   {label:'ACTIONS',indices:[index('action')]}
  ]);
 }
 /* Rental register: show every client as one row with related lease information grouped. */
 if(headers.length>=6&&has('property / building','tenant','monthly rent (zmw)','rent due day','rental start date','actions')){
  return make('rentals',[
   {label:'PROPERTY / TENANT',indices:[index('property / building'),index('tenant')]},
   {label:'MONTHLY RENT',indices:[index('monthly rent')]},
   {label:'RENT DUE / START DATE',indices:[index('rent due day'),index('rental start date')]},
   {label:'ACTIONS',indices:[index('actions')]}
  ]);
 }
 /* Worker register: related employment data is paired in the same row. */
 if(headers.length>=10&&headers[0]==='worker'&&has('job title','department','employment','frequency','basic salary','contact','status','added','actions')){
  return make('workers',[
   {label:'WORKER / CONTACT',indices:[index('worker'),index('contact')]},
   {label:'ROLE / DEPARTMENT',indices:[index('job title'),index('department')]},
   {label:'EMPLOYMENT DETAILS',indices:[index('employment'),index('frequency'),index('status'),index('added')]},
   {label:'BASIC SALARY',indices:[index('basic salary')]},
   {label:'ACTIONS',indices:[index('actions')]}
  ]);
 }
 /* Trade receivables: keep the customer and financial position readable on laptop widths. */
 if(headers.length>=10&&has('customer','reference','invoice date','due date','original amount','paid','daily increase','balance','status','actions')){
  return make('receivables',[
   {label:'CUSTOMER / REFERENCE',indices:[index('customer'),index('reference')]},
   {label:'INVOICE / DUE DATES',indices:[index('invoice date'),index('due date')]},
   {label:'FINANCIAL POSITION',indices:[index('original amount'),index('paid'),index('balance')]},
   {label:'DAILY INCREASE',indices:[index('daily increase')]},
   {label:'STATUS',indices:[index('status')]},
   {label:'ACTIONS',indices:[index('actions')]}
  ]);
 }
 /* Supplier invoices: group reference, dates and the three financial values. */
 if(headers.length>=11&&has('supplier','reference','invoice date','due date','payment terms','amount','paid','balance','status','action')){
  return make('payables',[
   {label:'SUPPLIER / REFERENCE / AREA',indices:[index('supplier'),index('reference'),index('area')]},
   {label:'INVOICE / DUE DATES / TERMS',indices:[index('invoice date'),index('due date'),index('payment terms')]},
   {label:'FINANCIAL POSITION',indices:[index('amount'),index('paid'),index('balance')]},
   {label:'STATUS',indices:[index('status')]},
   {label:'ACTIONS',indices:[index('action')]}
  ]);
 }
 /* Rental arrears: retain the full period and due/paid/balance information. */
 if(headers.length>=8&&has('property / tenant','period start','rent due date','rent due','paid','balance','status','action')){
  return make('rents',[
   {label:'PROPERTY / TENANT',indices:[index('property / tenant')]},
   {label:'RENT PERIOD',indices:[index('period start'),index('rent due date')]},
   {label:'RENT POSITION',indices:[index('rent due'),index('paid'),index('balance')]},
   {label:'STATUS',indices:[index('status')]},
   {label:'ACTIONS',indices:[index('action')]}
  ]);
 }
 /* Stock register: combine product identity, alert level and pricing detail. */
 if(headers.length>=11&&has('shop','product / code','category / supplier','quantity','alert at','unit cost','selling price','stock value','last movement','last sale','actions')){
  return make('stock',[
   {label:'PRODUCT / SHOP',indices:[index('shop'),index('product / code')]},
   {label:'CATEGORY / SUPPLIER',indices:[index('category / supplier')]},
   {label:'STOCK POSITION',indices:[index('quantity'),index('alert at')]},
   {label:'PRICING',indices:[index('unit cost'),index('selling price'),index('stock value')]},
   {label:'MOVEMENT / SALE DATES',indices:[index('last movement'),index('last sale')]},
   {label:'ACTIONS',indices:[index('actions')]}
  ]);
 }
 /* Payroll register: show the gross-to-net figures together without dropping any value. */
 if(headers.length>=10&&has('pay period','worker','gross pay','napsa','advance','other deductions','net pay','method','status','actions')){
  return make('payroll',[
   {label:'PAY PERIOD / WORKER',indices:[index('pay period'),index('worker')]},
   {label:'PAY BREAKDOWN',indices:[index('gross pay'),index('napsa'),index('advance'),index('other deductions'),index('net pay')]},
   {label:'METHOD / STATUS',indices:[index('method'),index('status')]},
   {label:'ACTIONS',indices:[index('actions')]}
  ]);
 }
 return {rows,kind:''};
}
function gcTableDecodeSearchText(value){
 const parsed=new DOMParser().parseFromString(String(value??''),'text/html');
 parsed.querySelectorAll('script,style,template').forEach(node=>node.remove());
 parsed.querySelectorAll('br').forEach(node=>node.replaceWith(parsed.createTextNode(' ')));
 return String(parsed.body?.textContent??'').replace(/\s+/g,' ').trim();
}
function gcTableRowSearchText(values){
 const parts=[];
 for(const value of (Array.isArray(values)?values:[values])){
  const html=String(value??'');
  parts.push(gcTableDecodeSearchText(html));
  const attrs=[...html.matchAll(/\b(?:aria-label|title|alt|data-sort-value)\s*=\s*(["'])(.*?)\1/gi)].map(match=>match[2]);
  if(attrs.length)parts.push(...attrs.map(gcTableDecodeSearchText));
 }
 return parts.join(' ').replace(/\s+/g,' ').trim();
}
function gcSearchNormalize(value){
 return String(value??'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase().replace(/[\u2010-\u2015]/g,'-').replace(/\s+/g,' ').trim();
}
function gcSearchMatches(values,query){
 const q=gcSearchNormalize(query);if(!q)return true;
 const text=gcSearchNormalize((Array.isArray(values)?values:[values]).filter(v=>v!==null&&v!==undefined).join(' '));
 const compact=text.replace(/[^\p{L}\p{N}]+/gu,'');
 return q.split(/\s+/).filter(Boolean).every(token=>text.includes(token)||compact.includes(token.replace(/[^\p{L}\p{N}]+/gu,'')));
}
function gcSetSearchFeedback(inputId,query,matched,total,label='records'){
 const input=document.getElementById(inputId);if(!input)return;
 let status=document.getElementById(inputId+'Feedback');
 if(!status){status=document.createElement('span');status.id=inputId+'Feedback';status.className='gc-search-feedback';status.setAttribute('role','status');status.setAttribute('aria-live','polite');input.insertAdjacentElement('afterend',status)}
 const q=String(query??'').trim();
 if(!q){status.textContent='';status.hidden=true;return}
 status.hidden=false;status.textContent=`SEARCHED FOR “${q}” · ${Number(matched)||0} MATCHING ${label.toUpperCase()} · ${Number(total)||0} CHECKED`;
}
function tbl(rows,empty='No records yet.'){
 if(!Array.isArray(rows)||!rows.length)return `<div class="empty">${esc(empty)}</div>`;
 const originalRows=rows;
 const originalBody=originalRows.slice(1);
 const isLaptop=document.documentElement.dataset.gcDevice==='laptop'||!!window.gcDeviceContext?.isLaptop;
 /* Pupils Register always uses the same single-record-per-row grouped layout as
    Worker Register. Do not make it depend on device detection: laptop browser
    modes and responsive breakpoints have previously bypassed the grouping. */
 const groupedCandidate=gcLaptopGroupedTable(rows);
 const grouped=(isLaptop||groupedCandidate.kind==='pupils')?groupedCandidate:{rows,kind:''};rows=grouped.rows;
 const headers=Array.isArray(rows[0])?rows[0]:[],body=rows.slice(1),tableId='gcTable'+(++gcTableCounter);
 const labels=headers.map(v=>gcTableDecodeSearchText(v??'Details').trim()||'Details');
 const colRole=label=>{const x=String(label||'').toLowerCase().replace(/\s+/g,' ').trim();if(/^(actions?|action|go to|view|record details|details action|manage|select|tools|options)$/.test(x))return 'actions';if(/date|period|month|year|time|created|updated|due date|paid on|payment date|sale date|invoice date|enrol?ment date|birth date|registered on|start date|end date/.test(x))return 'date';if(/phone|mobile|telephone|barcode|code|reference|invoice no|receipt no|account no|nrc|national id|\bid\b|email/.test(x))return 'description';if(/amount|balance|rent due|paid|outstanding|total|cost|price|salary|value|difference|income|expense|fee|arrears|payable|receivable|profit|loss|net pay|gross pay|opening balance|closing balance|revenue|expenditure|discount|tax|commission|rate|percentage|debit|credit|turnover|wage|stipend/.test(x))return 'amount';if(/status|state/.test(x))return 'status';if(/(?:quantity|qty|count|number of|days|stock|units|items|pupils|workers|records|visits|hours|age|attendance|duration|no\.?)$/.test(x))return 'quantity';if(/notes|previous values|new values|narrative|comments|remarks/.test(x))return 'notes';if(/description|particulars|details|information|address|contact|reason|purpose|account|person|tenant|supplier|property|pupil|worker|product|name|record|reference|shop|class|grade|category|method|type|term|period name/.test(x))return 'description';return 'compact'};
 const colRoles=labels.map(colRole);
 const colWeights={description:2.5,notes:1.45,actions:1.3,date:1.05,amount:1.4,status:1,quantity:.85,compact:1.1};
 const totalColWeight=colRoles.reduce((sum,role)=>sum+(colWeights[role]||.85),0)||1;
 const colGroup=`<colgroup>${colRoles.map(role=>`<col style="width:${((colWeights[role]||.85)/totalColWeight*100).toFixed(3)}%">`).join('')}</colgroup>`;
 const showFilter=body.length>=1,showSort=body.length>=2,hasTools=showFilter||showSort;
 const sortGroups=[{label:'DATES',roles:['date'],directions:[['descending','Newest first'],['ascending','Oldest first']]},{label:'AMOUNTS AND QUANTITIES',roles:['amount','quantity'],directions:[['descending','Highest to lowest'],['ascending','Lowest to highest']]},{label:'NAMES AND OTHER FIELDS',roles:['description','status','notes','compact'],directions:[['ascending','A–Z'],['descending','Z–A']]}];
 const sortOptions=sortGroups.map(group=>{const options=headers.map((_,i)=>{if(!group.roles.includes(colRoles[i]))return '';return group.directions.map(([direction,caption])=>`<option value="${i}|${direction}">${esc(labels[i])} — ${caption}</option>`).join('')}).join('');return options?`<optgroup label="${group.label}">${options}</optgroup>`:''}).join('');
 const tools=hasTools?`<div class="gc-table-tools">${showFilter?`<label class="gc-table-search-label" for="${tableId}Filter">FILTER THIS TABLE</label><input id="${tableId}Filter" type="search" autocomplete="off" placeholder="Search name, phone, reference or any field…" data-gc-table-filter="${tableId}" aria-controls="${tableId}" aria-label="Search all fields in this table">`:''}${showSort?`<div class="gc-table-sort-controls"><label class="gc-table-sort-control" for="${tableId}Sort"><span>SORT RECORDS</span><select id="${tableId}Sort" class="gc-table-sort-select" data-gc-table-sort-option="${tableId}" aria-label="Choose how to sort this table"><option value="default">Default order (no sorting)</option>${sortOptions}</select></label></div>`:''}${showFilter?`<span class="gc-table-count" data-gc-table-count="${tableId}">Showing ${body.length} of ${body.length} records</span>`:''}</div>`:'';
 const head=headers.map((v,i)=>{const label=labels[i],isAction=colRoles[i]==='actions';return `<th scope="col" data-gc-col-role="${colRoles[i]}" aria-sort="none"${isAction?' class="gc-no-sort"':''}>${isAction?esc(label):`<button class="gc-sort-btn" type="button" data-gc-sort-col="${i}" aria-label="Sort by ${esc(label)}">${esc(label)}<span class="gc-sort-indicator" aria-hidden="true">↕</span></button>`}</th>`}).join('');
 const bodyHtml=body.length?body.map((r,rowIndex)=>{const searchText=gcTableRowSearchText(originalBody[rowIndex]??r);return `<tr data-gc-original-order="${rowIndex}" data-gc-search-text="${esc(searchText)}">${headers.map((_,i)=>`<td data-label="${esc(labels[i]||'Details')}" data-gc-col-role="${colRoles[i]}">${gcDisplayHtml(r?.[i]??'')}</td>`).join('')}</tr>`}).join(''):`<tr class="gc-empty-row"><td colspan="${headers.length}" class="empty-cell">${esc(empty)}</td></tr>`;
 return `<div class="gc-table-shell" data-gc-table-shell="${tableId}">${tools}<div class="tablewrap gc-laptop-fit-tablewrap"><table id="${tableId}" data-gc-table="${tableId}" data-gc-laptop-fit-table="true" data-gc-col-count="${headers.length}" data-gc-layout-kind="${grouped.kind}">${colGroup}<thead><tr>${head}</tr></thead><tbody>${bodyHtml}</tbody></table></div></div>`;
}
/* Shared table controls: client-side filtering and sorting never change stored records. */
if(!window.gcTableControlsInstalled){
 window.gcTableControlsInstalled=true;
 function gcNormalizeTableSearch(value){
  return String(value??'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase().replace(/[\u2010-\u2015]/g,'-').replace(/\s+/g,' ').trim();
 }
 function gcApplyTableFilter(field){
  if(!field)return;
  const shell=field.closest('.gc-table-shell');
  const table=shell?.querySelector('table[data-gc-table]');
  const body=table?.tBodies?.[0];
  if(!shell||!table||!body)return;
  const rawQuery=String(field.value||'').trim();
  const term=gcNormalizeTableSearch(rawQuery);
  const tokens=term.split(/\s+/).filter(Boolean);
  const rows=[...body.rows].filter(row=>!row.classList.contains('gc-empty-row')&&!row.classList.contains('gc-filter-empty-row')&&!row.matches('.gc-row-detail,.gc-record-detail-row,.gc-table-detail-row,[data-gc-detail-row]'));
  let visible=0;
  rows.forEach(row=>{
   const controls=[...row.querySelectorAll('input,select,textarea')].map(control=>{
    const selected=control.tagName==='SELECT'?control.selectedOptions?.[0]?.textContent||'':'';
    return [control.value||'',selected,control.getAttribute('aria-label')||'',control.getAttribute('title')||''].join(' ');
   }).join(' ');
   const labels=[...row.querySelectorAll('[aria-label],[title],[alt],[data-sort-value]')].map(el=>[
    el.getAttribute('aria-label')||'',el.getAttribute('title')||'',el.getAttribute('alt')||'',el.getAttribute('data-sort-value')||''
   ].join(' ')).join(' ');
   const raw=gcNormalizeTableSearch([row.dataset.gcSearchText||'',row.textContent||'',controls,labels].join(' '));
   const compact=raw.replace(/[^\p{L}\p{N}]+/gu,'');
   const show=!tokens.length||tokens.every(token=>raw.includes(token)||compact.includes(token.replace(/[^\p{L}\p{N}]+/gu,'')));
   row.hidden=!show;
   if(show){row.removeAttribute('data-gc-filter-hidden');visible++;}
   else row.setAttribute('data-gc-filter-hidden','true');
  });
  let empty=body.querySelector(':scope > tr.gc-filter-empty-row');
  if(tokens.length&&rows.length&&visible===0){
   if(!empty){empty=document.createElement('tr');empty.className='gc-empty-row gc-filter-empty-row';const cell=document.createElement('td');cell.className='empty-cell';cell.colSpan=Math.max(1,table.tHead?.rows?.[0]?.cells?.length||1);empty.appendChild(cell);body.appendChild(empty);}
   const cell=empty.querySelector('td');if(cell)cell.textContent=`No records match “${rawQuery}”. Search checks all fields in each record.`;
  }else empty?.remove();
  const count=shell.querySelector('.gc-table-count');
  if(count){
   count.setAttribute('role','status');count.setAttribute('aria-live','polite');
   count.textContent=tokens.length?`Search “${rawQuery}”: ${visible} matching record${visible===1?'':'s'} · ${rows.length} checked`:`Showing ${visible} of ${rows.length} records`;
  }
 }
 function gcSortCellValue(row,col){
  const cell=row.cells?.[col];if(!cell)return '';
  const control=cell.querySelector('input,select,textarea');
  const explicit=cell.getAttribute('data-sort-value')||cell.dataset?.sortValue;
  return String(explicit??(control?control.value:(cell.textContent||''))).replace(/\s+/g,' ').trim();
 }
 function gcDateSortValue(value){
  const raw=String(value||'').trim();if(!raw||raw==='—'||raw==='-')return null;
  let m=raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if(m)return Date.UTC(Number(m[1]),Number(m[2])-1,Number(m[3]));
  m=raw.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})$/);
  if(m){let y=Number(m[3]);if(y<100)y+=y<50?2000:1900;return Date.UTC(y,Number(m[2])-1,Number(m[1]));}
  const parsed=Date.parse(raw);return Number.isFinite(parsed)?parsed:null;
 }
 function gcNumericSortValue(value){
  let raw=String(value||'').replace(/[\u00a0\u202f]/g,' ').trim();if(!raw||raw==='—'||raw==='-')return null;
  const negative=/^\(.*\)$/.test(raw);raw=raw.replace(/[()]/g,'').replace(/[−–]/g,'-').replace(/^([+\-]?)(?:ZMW|ZK|USD|GBP|K|[$£€])\s*/i,'$1').replace(/\b(?:ZMW|ZK|USD|GBP)\b/gi,'').replace(/[$£€]/g,'').replace(/,/g,'').replace(/[\s]/g,'').replace(/%$/,'');
  if(!/^[+\-]?\d+(?:\.\d+)?$/.test(raw))return null;
  const n=Number(raw);return Number.isFinite(n)?(negative?-Math.abs(n):n):null;
 }
 function gcSortTable(table,col,direction){
  const body=table?.tBodies?.[0];if(!table||!body||!Number.isInteger(col))return;
  const th=table.tHead?.rows?.[0]?.cells?.[col];if(!th)return;
  const role=th.dataset.gcColRole||'compact';
  const rows=[...body.rows].filter(row=>!row.classList.contains('gc-empty-row')&&!row.classList.contains('gc-filter-empty-row'));
  rows.forEach((row,index)=>{if(!row.hasAttribute('data-gc-original-order'))row.dataset.gcOriginalOrder=String(index)});
  if(direction==='default'){
   rows.sort((a,b)=>Number(a.dataset.gcOriginalOrder)-Number(b.dataset.gcOriginalOrder));
   rows.forEach(row=>body.appendChild(row));
   table.querySelectorAll('thead th').forEach(h=>h.setAttribute('aria-sort','none'));
   table.querySelectorAll('.gc-sort-indicator').forEach(i=>i.textContent='↕');
   const shell=table.closest('.gc-table-shell'),sortSelect=shell?.querySelector('[data-gc-table-sort-option]');if(sortSelect)sortSelect.value='default';
   return;
  }
  const collator=new Intl.Collator(undefined,{numeric:true,sensitivity:'base'}),sign=direction==='descending'?-1:1;
  rows.sort((a,b)=>{
   const av=gcSortCellValue(a,col),bv=gcSortCellValue(b,col);let result=0,an=null,bn=null;
   if(role==='date'){an=gcDateSortValue(av);bn=gcDateSortValue(bv)}
   else if(role==='amount'||role==='quantity'){an=gcNumericSortValue(av);bn=gcNumericSortValue(bv)}
   if(role==='date'||role==='amount'||role==='quantity'){
    if(an===null&&bn!==null)return 1;
    if(an!==null&&bn===null)return -1;
    result=an!==null&&bn!==null?an-bn:collator.compare(av,bv);
   }else result=collator.compare(av,bv);
   if(result===0)return Number(a.dataset.gcOriginalOrder)-Number(b.dataset.gcOriginalOrder);
   return result*sign;
  });
  rows.forEach(row=>body.appendChild(row));
  table.querySelectorAll('thead th').forEach(h=>h.setAttribute('aria-sort','none'));
  th.setAttribute('aria-sort',direction);
  table.querySelectorAll('.gc-sort-indicator').forEach(i=>i.textContent='↕');
  const button=th.querySelector('[data-gc-sort-col]'),icon=button?.querySelector('.gc-sort-indicator');if(icon)icon.textContent=direction==='ascending'?'↑':'↓';
 }
 function gcEnhanceCustomTable(table){
  if(!table||table.dataset.gcCustomSortReady==='true'||table.closest('.gc-table-shell')||!table.tHead?.rows?.[0]||!table.tBodies?.[0])return;
  const rows=[...table.tBodies[0].rows].filter(row=>!row.classList.contains('gc-empty-row'));
  if(rows.length<2)return;
  const shell=table.closest('.gc-term-table-scroll')||table.parentElement;if(!shell)return;
  const tableId=table.id||`gcCustomTable${++gcTableCounter}`;if(!table.id)table.id=tableId;
  shell.classList.add('gc-table-shell');shell.dataset.gcTableShell=tableId;
  table.dataset.gcTable=tableId;
  const headers=[...table.tHead.rows[0].cells];
  const headerLabels=headers.map(th=>String(th.textContent||'').replace(/\s+/g,' ').trim());
  const roles=headers.map((th,index)=>{
   const x=String(headerLabels[index]||'').toLowerCase().replace(/\s+/g,' ').trim();
   if(/^(actions?|action|view|go to|record details|details action|manage|select|tools|options)$/.test(x))return 'actions';
   if(/date|period|month|year|time|created|updated|due date|paid on|payment date|sale date|invoice date|enrol?ment date|birth date|registered on|start date|end date/.test(x))return 'date';
   if(/phone|mobile|telephone|barcode|code|reference|invoice no|receipt no|account no|nrc|national id|\bid\b|email/.test(x))return 'description';
   if(/amount|balance|positive|negative|net|total|income|expense|fee|cost|price|paid|outstanding|profit|loss|value|revenue|expenditure|discount|tax|commission|rate|percentage|debit|credit|turnover|wage|stipend/.test(x))return 'amount';
   if(/quantity|qty|count|number of|records|days|stock|units|items|pupils|workers|visits|hours|age|attendance|duration/.test(x))return 'quantity';
   if(/status|state|type|method|category|class|grade|term/.test(x))return 'status';
   if(/notes|previous values|new values|narrative|comments|remarks/.test(x))return 'notes';
   return 'description';
  });
  headers.forEach((th,index)=>{
   th.dataset.gcColRole=roles[index];
   if(roles[index]==='actions')return;
   const label=headerLabels[index];
   if(!th.querySelector('[data-gc-sort-col]')){const button=document.createElement('button');button.type='button';button.className='gc-sort-btn';button.dataset.gcSortCol=String(index);button.setAttribute('aria-label',`Sort by ${label}`);button.append(document.createTextNode(label));const indicator=document.createElement('span');indicator.className='gc-sort-indicator';indicator.setAttribute('aria-hidden','true');indicator.textContent='↕';button.append(indicator);th.textContent='';th.append(button);}
  });
  rows.forEach((row,rowIndex)=>{if(!row.hasAttribute('data-gc-original-order'))row.dataset.gcOriginalOrder=String(rowIndex);[...row.cells].forEach((cell,index)=>{cell.dataset.gcColRole=roles[index]||'compact';if(!cell.dataset.label)cell.dataset.label=headerLabels[index]||'Details';});});
  const tools=document.createElement('div');tools.className='gc-table-tools gc-custom-sort-tools';
  const controls=document.createElement('div');controls.className='gc-table-sort-controls';
  const label=document.createElement('label');label.className='gc-table-sort-control';
  const labelText=document.createElement('span');labelText.textContent='SORT RECORDS';
  const select=document.createElement('select');select.className='gc-table-sort-select';select.dataset.gcTableSortOption=tableId;select.setAttribute('aria-label','Choose how to sort this table');
  select.add(new Option('Default order (no sorting)','default'));
  const groups=[{label:'DATES',roles:['date'],directions:[['descending','Newest first'],['ascending','Oldest first']]},{label:'AMOUNTS AND QUANTITIES',roles:['amount','quantity'],directions:[['descending','Highest to lowest'],['ascending','Lowest to highest']]},{label:'NAMES AND OTHER FIELDS',roles:['description','status','notes','compact'],directions:[['ascending','A–Z'],['descending','Z–A']]}];
  groups.forEach(group=>{
   const eligible=headers.map((th,index)=>({th,index})).filter(item=>group.roles.includes(roles[item.index]));
   if(!eligible.length)return;
   const optgroup=document.createElement('optgroup');optgroup.label=group.label;
   eligible.forEach(({th,index})=>group.directions.forEach(([direction,caption])=>{
    optgroup.append(new Option(`${headerLabels[index]} — ${caption}`,`${index}|${direction}`));
   }));
   select.append(optgroup);
  });
  label.append(labelText,select);controls.append(label);tools.append(controls);
  shell.insertBefore(tools,table);
  table.dataset.gcCustomSortReady='true';
 }
 function gcEnhanceCustomTables(root=document.getElementById('app')){
  root?.querySelectorAll?.('table:not([data-gc-table]):not(.gc-print-table)').forEach(gcEnhanceCustomTable);
 }
 gcEnhanceCustomTables();
 const gcCustomTableObserverRoot=document.getElementById('app');
 if(gcCustomTableObserverRoot&&window.MutationObserver){
  const gcCustomTableObserver=new MutationObserver(records=>{
   for(const record of records)for(const node of [...(record.addedNodes||[])]){
    if(node.nodeType!==1)continue;
    if(node.matches?.('table:not([data-gc-table]):not(.gc-print-table)'))gcEnhanceCustomTable(node);
    const parentTable=node.closest?.('table:not([data-gc-table]):not(.gc-print-table)');
    if(parentTable)gcEnhanceCustomTable(parentTable);
    node.querySelectorAll?.('table:not([data-gc-table]):not(.gc-print-table)').forEach(gcEnhanceCustomTable);
   }
  });
  gcCustomTableObserver.observe(gcCustomTableObserverRoot,{childList:true,subtree:true});
 }
 function gcHandleTableFilterEvent(e){
  const field=e.target instanceof Element?e.target.closest('[data-gc-table-filter]'):null;
  if(field)gcApplyTableFilter(field);
 }
 document.addEventListener('input',gcHandleTableFilterEvent,true);
 document.addEventListener('search',gcHandleTableFilterEvent,true);
 document.addEventListener('change',e=>{
  const select=e.target instanceof Element?e.target.closest('[data-gc-table-sort-option]'):null;
  if(!select)return;
  const shell=select.closest('.gc-table-shell'),table=shell?.querySelector('table[data-gc-table]');
  if(select.value==='default'){gcSortTable(table,0,'default');return;}
  const parts=String(select.value).split('|'),col=Number(parts[0]),direction=parts[1];
  if(Number.isInteger(col)&&(direction==='ascending'||direction==='descending'))gcSortTable(table,col,direction);
 });
 document.addEventListener('click',e=>{
  const button=e.target instanceof Element?e.target.closest('[data-gc-sort-col]'):null;if(!button)return;
  const table=button.closest('table[data-gc-table]');if(!table||!table.tBodies[0])return;
  const col=Number(button.dataset.gcSortCol),th=button.closest('th'),current=th.getAttribute('aria-sort'),direction=current==='ascending'?'descending':'ascending';
  const shell=table.closest('.gc-table-shell'),sortSelect=shell?.querySelector('[data-gc-table-sort-option]');
  if(sortSelect)sortSelect.value=`${col}|${direction}`;
  gcSortTable(table,col,direction);
 });
}
function txTable(rows,actions=true){return [['Date','Area','Description','Type','Amount','Method','Frequency',...(actions?['Action']:[])],...rows.slice().sort((a,b)=>b.date.localeCompare(a.date)).map(t=>[esc(t.date),`<span class="pill">${esc(gcAreaLabel(t.area))}</span>`,esc(t.description)+(t.notes?`<div class="small muted">${esc(t.notes)}</div>`:''),esc(t.type),`<span class="${t.type==='Income'?'in':'out'}">${t.type==='Income'?'+':'−'}${money(t.amount)}</span>`,esc(t.method||''),esc(t.expense_frequency||'One-time'),...(actions?[`<button class="danger small" onclick="delTx('${t.id}')">Delete</button>`]:[])])]}
window.delTx=async id=>{
 const tx=transactions.find(row=>String(row.id)===String(id));if(!tx){appAlert('This transaction is no longer in the loaded register. Refresh and try again.');return}
 if(userRole!=='administrator'||!user?.id){appAlert('Administrator access required to delete a company transaction.');return}
 if((rentPayments||[]).some(row=>String(row.transaction_id||'')===String(id))){appAlert('This transaction is linked to a rent payment. Delete it from the Rent Payments register so both records stay in sync.');return}
 if((typeof gcShopSales!=='undefined'?gcShopSales:[]).some(row=>String(row.transaction_id||'')===String(id))){appAlert('This transaction is linked to a shop sale. Manage it from the Shop Sales register so the sale and stock history remain consistent.');return}
 try{const linkedExpense=await sb.from('gc_expense_management').select('id').eq('transaction_id',id).limit(1);if(linkedExpense.error){appAlert('Could not verify whether this transaction is linked to a company expense. No deletion was made. '+linkedExpense.error.message);return}if((linkedExpense.data||[]).length){appAlert('This transaction is linked to a company expense. Change or delete it from Company Expenses so the source record and company accounts stay in sync.');return}}catch(error){appAlert('Could not verify linked company records. No deletion was made. '+(error?.message||String(error)));return}
 if(!await themedConfirm(`Delete this ${String(tx.type||'').toLowerCase()} transaction for ${money(tx.amount)}? This removes the selected company-ledger entry. This cannot be undone.`))return;
 try{
  const {data,error}=await sb.from('transactions').delete().eq('id',id).eq('user_id',user.id).select('id').maybeSingle();
  if(error){appAlert('Transaction could not be deleted: '+error.message);return}
  if(!data){appAlert('Supabase did not confirm a deleted transaction. It may already be gone or your account may not have delete permission.');return}
  await loadRecords();toast('Transaction deleted');
 }catch(error){appAlert('Transaction could not be deleted: '+(error?.message||String(error)))}
};

function setAuthError(s){$('authError').textContent=s}
async function start(){if(SUPABASE_URL.startsWith('PASTE_')||SUPABASE_ANON_KEY.startsWith('PASTE_')){setAuthError('Setup required: enter your Supabase Project URL and publishable key.');$('authSubmit').disabled=true;return}
try{if(!window.supabase?.createClient)throw new Error('The Supabase library did not load. Check your internet connection and reload the page.');sb=window.supabase.createClient(SUPABASE_URL,SUPABASE_ANON_KEY);
// Attach login controls before awaiting session restoration, so a stale/broken session cannot block Sign in.
$('showLoginPassword').addEventListener('change',e=>$('password').type=e.target.checked?'text':'password');
$('authForm').addEventListener('submit',async e=>{e.preventDefault();const form=e.currentTarget;if(form.dataset.saving==='true')return;form.dataset.saving='true';setAuthError('');$('authSubmit').disabled=true;try{const {data,error}=await sb.auth.signInWithPassword({email:$('email').value.trim(),password:$('password').value});if(error)throw error;await enter(data.user)}catch(error){setAuthError(/failed to fetch|networkerror|load failed/i.test(error?.message||'')?'Cannot reach Supabase. Check the Project URL and publishable key in Supabase Project Settings → API, confirm the project is active, and try again on a working internet connection.':(error?.message||'Login failed. Please try again.'))}finally{form.dataset.saving='false';$('authSubmit').disabled=false}});
$('resetPassword').onclick=async()=>{if(!$('email').value){setAuthError('Enter your email first.');return}try{const {error}=await sb.auth.resetPasswordForEmail($('email').value.trim(),{redirectTo:location.origin});setAuthError(error?error.message:'If the email is registered, a password reset link will be sent.')}catch(error){setAuthError('Cannot reach Supabase. Check the Project URL, publishable key, project status and internet connection.')}};
sb.auth.onAuthStateChange((event,session)=>{if(event==='SIGNED_OUT')leave()});
try{const {data:{session},error:sessionError}=await sb.auth.getSession();if(sessionError)throw sessionError;if(session)await enter(session.user)}catch(sessionError){setAuthError('Could not restore your previous session. You can still sign in below. '+(sessionError?.message||''))}
}catch(error){setAuthError('Cannot connect to Supabase. Check your internet connection and verify the Project URL and publishable key in Supabase Project Settings → API. '+(error?.message||''))}}
function setupMobileNavigation(){
 const laptopMode=(window.gcDeviceContext&&window.gcDeviceContext.isLaptop)||document.documentElement.dataset.gcDevice==='laptop';
 if(laptopMode){
  $('gcBottomNav')?.remove();
  $('mobileNavBackdrop')?.remove();
  return;
 }
 let backdrop=$('mobileNavBackdrop');if(!backdrop){backdrop=document.createElement('div');backdrop.id='mobileNavBackdrop';backdrop.className='mobile-nav-backdrop';backdrop.setAttribute('aria-hidden','true');document.body.appendChild(backdrop);backdrop.addEventListener('click',closeMobileMenu)}
 let nav=$('gcBottomNav');if(!nav){nav=document.createElement('nav');nav.id='gcBottomNav';nav.className='gc-bottom-nav';nav.setAttribute('aria-label','Quick navigation');nav.innerHTML='<button type="button" data-quick-page="home" aria-label="Dashboard"><span class="gc-nav-icon" aria-hidden="true">⌂</span><span>Home</span></button><button type="button" data-quick-page="menu" aria-label="Open menu" aria-expanded="false"><span class="gc-nav-icon" aria-hidden="true">☰</span><span>Menu</span></button>';nav.style.gridTemplateColumns='repeat(2,minmax(0,1fr))';document.body.appendChild(nav);nav.querySelector('[data-quick-page="home"]').onclick=()=>page('dashboard');nav.querySelector('[data-quick-page="menu"]').onclick=toggleMobileMenu;}
 updateMobileNavigation();
}
function closeMobileMenu(){
 const layout=document.querySelector('.layout');
 const side=$('side');
 const laptopMode=(window.gcDeviceContext&&window.gcDeviceContext.isLaptop)||document.documentElement.dataset.gcDevice==='laptop';
 if(laptopMode){
  if(layout){layout.classList.remove('nav-only','sidebar-collapsed');layout.classList.add('section-only')}
  if(side){side.classList.remove('open');side.setAttribute('aria-hidden','false')}
  const desktopToggle=$('sideToggle');
  if(desktopToggle){const expanded=!(layout&&layout.classList.contains('sidebar-compact'));desktopToggle.setAttribute('aria-expanded',String(expanded));desktopToggle.title=expanded?'Collapse navigation':'Expand navigation'}
  updateMobileNavigation();
  return;
 }
 if(layout){layout.classList.remove('nav-only','sidebar-collapsed');layout.classList.add('section-only')}
 if(side){side.classList.remove('open');side.setAttribute('aria-hidden',String((window.gcDeviceContext ? !!window.gcDeviceContext.isMobile : window.matchMedia('(max-width: 650px)').matches)))}
 const back=$('mobileNavBackdrop');if(back)back.classList.remove('open');
 const trigger=document.querySelector('[data-quick-page="menu"]');if(trigger)trigger.setAttribute('aria-expanded','false');
 const toggle=$('sideToggle');if(toggle)toggle.setAttribute('aria-expanded','false');
 updateMobileNavigation();
}
function toggleMobileMenu(){
 const layout=document.querySelector('.layout');if(!layout)return;
 const mobile=(window.gcDeviceContext ? !!window.gcDeviceContext.isMobile : window.matchMedia('(max-width: 650px)').matches);
 if(!mobile)return;
 const opening=!layout.classList.contains('nav-only');
 layout.classList.toggle('nav-only',opening);
 layout.classList.toggle('section-only',!opening);
 layout.classList.remove('sidebar-collapsed');
 const side=$('side');
 if(side){side.classList.toggle('open',opening);side.setAttribute('aria-hidden',String(!opening))}
 const back=$('mobileNavBackdrop');if(back)back.classList.remove('open');
 const trigger=document.querySelector('[data-quick-page="menu"]');if(trigger)trigger.setAttribute('aria-expanded',String(opening));
 const toggle=$('sideToggle');if(toggle)toggle.setAttribute('aria-expanded',String(opening));
 if(opening){const active=side?.querySelector('button[data-page]:not(.hidden)');active?.focus({preventScroll:true})}
 updateMobileNavigation();
}
function updateMobileNavigation(){
 const nav=$('gcBottomNav');if(!nav)return;
 nav.hidden=!userRole;
 const current=document.querySelector('.page:not(.hidden)');
 const home=nav.querySelector('[data-quick-page="home"]');
 const menu=nav.querySelector('[data-quick-page="menu"]');
 if(home)home.classList.toggle('active',!current||current.id==='page-dashboard');
 if(menu){const open=!!document.querySelector('.layout')?.classList.contains('nav-only');menu.classList.toggle('active',open);menu.setAttribute('aria-expanded',String(open))}
 nav.querySelectorAll('[data-quick-page]').forEach(b=>b.disabled=!userRole);
}

async function enter(u){
 const roleResult=await sb.from('gc_user_roles').select('role').eq('user_id',u.id).maybeSingle();
 if(roleResult.error||roleResult.data?.role!=='administrator'){
  user=null;userRole=null;await sb.auth.signOut();
  setAuthError('This site is restricted to its owner account.');return;
 }
 user=u;userRole='administrator';
 if($('gcDashPeriod'))$('gcDashPeriod').value='all';
 if($('gcDashFrom'))$('gcDashFrom').value='';
 if($('gcDashTo'))$('gcDashTo').value='';
 $('auth').style.display='none';$('app').style.display='block';
 $('who').textContent='ADMINISTRATOR';
 applyRoleNavigation();setupMobileNavigation();
 // Show the dashboard shell before any remote data request can hold up navigation.
 await page('dashboard');
 await loadRecords();
 if(typeof window.gcRefreshPhase3Notifications==='function')window.gcRefreshPhase3Notifications();
 if($('gcDashPeriod'))$('gcDashPeriod').dispatchEvent(new Event('change',{bubbles:true}));
 if(typeof window.gcRefreshDashboardFinancials==='function')window.gcRefreshDashboardFinancials();
}
function leave(){gcRecordsLoadGeneration++;gcRecordsLoadedOnce=false;window.gcRecordsInitialLoadComplete=false;gcRecordsRefreshPromise=null;gcRecordsRefreshAgain=false;window.gcPupilArrearsSyncQueued=false;closeMobileMenu();$('app').style.display='none';$('auth').style.display='grid';user=null;userRole=null;transactions=[];tenants=[];rentPayments=[];suppliers=[];payables=[];payablePayments=[];workers=[];payrollRecords=[];pupils=[];schoolTests=[];testPayments=[];gradeFees=[];gcPupilArrears=[];gcPupilArrearsError='';document.querySelectorAll('[data-page]').forEach(b=>b.classList.remove('hidden'));const transferForm=$('transferForm');if(transferForm){const panel=transferForm.closest('.panel');if(panel)panel.classList.remove('hidden');}}
function allowedPages(){return userRole==='administrator'?new Set(['dashboard','pupils','tests','school-expenses','payroll','transactions','rentals','shops','payables','fixed-assets','reports']):new Set()}
function applyRoleNavigation(){const allowed=allowedPages();document.querySelectorAll('[data-page]').forEach(b=>{b.classList.toggle('hidden',!allowed.has(b.dataset.page));});const schoolGroup=document.querySelector('.navgroup');if(schoolGroup)schoolGroup.classList.toggle('hidden',userRole!=='administrator');const transferForm=$('transferForm');if(transferForm){const transferPanel=transferForm.closest('.panel');if(transferPanel)transferPanel.classList.toggle('hidden',userRole!=='administrator');}const layout=document.querySelector('.layout');if(layout){layout.classList.remove('sidebar-collapsed','nav-only');layout.classList.add('section-only');}}
$('signout').onclick=async()=>{if(sb)await sb.auth.signOut();leave()};
let gcRecordsLoadedOnce=false,gcRecordsRefreshPromise=null,gcRecordsRefreshAgain=false,gcRecordsLoadGeneration=0;window.gcRecordsInitialLoadComplete=false;
async function loadRecords(){
 if(!sb||!user)return;
 if(gcRecordsRefreshPromise){gcRecordsRefreshAgain=true;return}
 const initial=!gcRecordsLoadedOnce;
 window.gcLastRefreshErrors=[];
 window.gcSupplierLoadError='';
 const pending=gcPerformRecordsRefresh(initial);
 gcRecordsRefreshPromise=pending;
 const finish=()=>{
  if(gcRecordsRefreshPromise!==pending)return;
  gcRecordsRefreshPromise=null;
  if(initial){gcRecordsLoadedOnce=true;window.gcRecordsInitialLoadComplete=true;}
  if(gcRecordsRefreshAgain&&sb&&user){
   gcRecordsRefreshAgain=false;
   void loadRecords();
  }
 };
 if(initial){try{await pending}finally{finish()}return}
 pending.catch(error=>{
  console.error('Background records refresh failed:',error);
  appAlert('The saved action is complete, but some registers could not refresh automatically. Refresh the page before repeating any action.');
 }).finally(finish);
}
async function gcPerformRecordsRefresh(progressivePaint=true){
 if(!sb||!user)return;
 const requestGeneration=gcRecordsLoadGeneration;
 // Load only tables permitted for the signed-in role. Fetching unrelated tables
 // makes Supabase RLS return permission errors and can block the whole screen.
 const get=(table,order,ascending=false)=>{let q=sb.from(table).select('*');if(order)q=q.order(order,{ascending});return q};
 const getAll=async(table,order,ascending=false)=>{
  const pageSize=1000,maxRows=25000;let offset=0,allRows=[];
  while(offset<maxRows){
   let q=sb.from(table).select('*');
   if(order)q=q.order(order,{ascending});
   q=q.order('id',{ascending:true}).range(offset,Math.min(offset+pageSize,maxRows)-1);
   const result=await q;
   if(result.error)return result;
   const page=Array.isArray(result.data)?result.data:[];
   if(!page.length)break;
   allRows.push(...page);offset+=page.length;
   if(page.length<pageSize)break;
  }
  if(allRows.length===maxRows){
   let probe=sb.from(table).select('id');
   if(order)probe=probe.order(order,{ascending});
   probe=probe.order('id',{ascending:true}).range(maxRows,maxRows);
   const result=await probe;
   if(result.error)return result;
   if(Array.isArray(result.data)&&result.data.length)return {data:null,error:{message:table+' exceeds the safe loading limit of '+maxRows+' rows. No partial totals were accepted.'},count:null};
  }
  return {data:allRows,error:null,count:allRows.length};
 };;
 if(userRole!=='administrator')return;
 const isPageVisible=id=>{const el=$(id);return !!el&&!el.classList.contains('hidden')};
 const safeProgressPaint=(label,fn)=>{try{fn()}catch(error){console.error('Progressive '+label+' refresh failed:',error)}};
 const refreshMainViews=()=>{
  safeProgressPaint('dashboard',render);
  if(isPageVisible('page-reports'))safeProgressPaint('reports',runReport);
  if(isPageVisible('page-school-expenses'))safeProgressPaint('school expenses',renderSchoolExpenses);
 };
 const refreshVisible=(id,label,fn)=>{if(isPageVisible(id))safeProgressPaint(label,fn)};
 const progressive=(promise,assign,refresh)=>promise.then(result=>{
  if(requestGeneration!==gcRecordsLoadGeneration)return result;
  if(!result.error&&Array.isArray(result.data)){
   assign(result);
   if(progressivePaint&&refresh)refresh();
  }
  return result;
 });
 const [a,b,c,d,e,f,g,h,i,k,l,gf]=await Promise.all([
  progressive(getAll('transactions','date'),r=>{transactions=r.data},refreshMainViews),
  progressive(getAll('rental_units','id',true),r=>{tenants=r.data;window.gcRentalUnitsTotalCount=(r.count!==null&&r.count!==undefined&&Number.isFinite(Number(r.count)))?Number(r.count):r.data.length},refreshMainViews),
  progressive(getAll('rental_payments','payment_date'),r=>{rentPayments=r.data},refreshMainViews),
  progressive(getAll('suppliers','name',true),r=>{suppliers=r.data},()=>{safeProgressPaint('supplier register',renderSupplierRegister);refreshMainViews()}),
  progressive(getAll('trade_payables','due_date'),r=>{payables=r.data.map(gcHydrateInvoice)},refreshMainViews),
  progressive(getAll('trade_payable_payments','payment_date'),r=>{payablePayments=r.data},refreshMainViews),
  progressive(getAll('workers','full_name',true),r=>{workers=r.data},()=>refreshVisible('page-payroll','payroll',renderPayroll)),
  progressive(getAll('payroll_records','pay_period'),r=>{payrollRecords=r.data},()=>{refreshVisible('page-payroll','payroll',renderPayroll);refreshMainViews()}),
  progressive(getAll('pupils','full_name',true),r=>{pupils=r.data},()=>refreshVisible('page-pupils','pupils',renderPupils)),
  progressive(getAll('school_tests','test_date'),r=>{schoolTests=r.data},()=>refreshVisible('page-tests','tests',renderTests)),
  progressive(getAll('test_payments','payment_date'),r=>{testPayments=r.data.map(r=>({...r,amount:r.amount??r.amount_paid}))},()=>{refreshVisible('page-tests','tests',renderTests);refreshMainViews()}),
  progressive(get('school_grade_fees','grade_name',true),r=>{gradeFees=r.data},()=>refreshVisible('page-pupils','pupils',renderPupils))
 ]);
 if(requestGeneration!==gcRecordsLoadGeneration)return;
 const results=[['transactions',a],['rental units',b],['rental payments',c],['suppliers',d],['trade payables',e],['trade payable payments',f],['workers',g],['payroll records',h],['pupils',i],['school tests',k],['test payments',l]];
 const failed=results.filter(([,r])=>r.error);window.gcSupplierLoadError=d.error?.message||'';
 // Keep the last known-good module data when a refresh fails; never disguise a query error as an empty register.
 for(const [name,r] of failed) console.error('Could not refresh '+name+'; retaining previous data:',r.error);
 const assignIfOk=(target,result)=>{if(!result.error&&Array.isArray(result.data))return result.data;return target};
 if(gf.error||!Array.isArray(gf.data))console.error('Could not refresh school grade fees; retaining previous data:',gf.error);
 transactions=assignIfOk(transactions,a);tenants=assignIfOk(tenants,b);window.gcRentalUnitsTotalCount=(b.count!==null&&b.count!==undefined&&Number.isFinite(Number(b.count)))?Number(b.count):(Array.isArray(tenants)?tenants.length:null);rentPayments=assignIfOk(rentPayments,c);suppliers=assignIfOk(suppliers,d);payables=assignIfOk(payables,e).map(gcHydrateInvoice);payablePayments=assignIfOk(payablePayments,f);workers=assignIfOk(workers,g);payrollRecords=assignIfOk(payrollRecords,h);pupils=assignIfOk(pupils,i);schoolTests=assignIfOk(schoolTests,k);testPayments=assignIfOk(testPayments,l).map(r=>({...r,amount:r.amount??r.amount_paid}));
 if(failed.length||gf.error){const names=failed.map(([name])=>name);if(gf.error)names.push('school grade fees');window.gcLastRefreshErrors=names;}else window.gcLastRefreshErrors=[];if(window.gcLastRefreshErrors.length)console.warn('Some records could not be refreshed; last successfully loaded data remains visible:',window.gcLastRefreshErrors.join(', '));
 renderRentalTables();
 // Keep supplier register independent from other dashboard renderers.
 try{renderSupplierRegister();}catch(supplierRenderError){console.error('Supplier register rendering failed:',supplierRenderError);const node=$('supplierRows');if(node)node.textContent='Supplier register could not be displayed: '+supplierRenderError.message;}
 render();renderPayroll();renderPupils();renderPupilArrears();renderTests();
 if(isPageVisible('page-reports'))safeProgressPaint('reports',runReport);
 if(isPageVisible('page-school-expenses'))safeProgressPaint('school expenses',renderSchoolExpenses);
 if(isPageVisible('page-pupils'))schedulePupilArrearsSync();
 // Refresh dashboard positives, negatives, chart and outstanding obligations from the same loaded company records.
 if(typeof renderDashExtras==='function'){try{renderDashExtras()}catch(dashError){console.error('Dashboard totals refresh failed:',dashError)}}
 if(failed.length) appAlert('Some records could not refresh. '+failed.map(([name,r])=>name+': '+r.error.message).join(' | '));
 if(typeof window.gcRefreshPhase3Notifications==='function')window.gcRefreshPhase3Notifications();
}
/* Safe base hook: the enhanced channel-balance module below supplies the live values. */
function renderMoneyChannels(){['channelBank','channelCash','channelAirtel','channelMtn'].forEach(id=>{const el=$(id);if(el&&!el.textContent.trim())el.textContent='—'})}
function render(){const positiveTransactions=total(transactions.filter(t=>!['Rent','Shop','School'].includes(String(t.area||''))),'Income');const rentIncome=rentPayments.reduce((a,r)=>a+Number(r.amount||0),0);const shopIncome=total(transactions,'Income','Shop');const schoolIncome=testPayments.filter(r=>String(r.payment_status||'Paid').toLowerCase()==='paid').reduce((a,r)=>a+Number(r.amount||0),0)+total(transactions,'Income','School');const positives=positiveTransactions+rentIncome+shopIncome+schoolIncome;const totalTradePayables=payables.reduce((a,p)=>a+payableBalance(p),0);const totalExpenses=total(transactions,'Expense');const totalPayablesPaid=payablePayments.reduce((a,p)=>a+Number(p.amount||0),0);const totalPayroll=payrollRecords.filter(r=>String(r.payment_status||'').toLowerCase()==='paid').reduce((a,r)=>a+Number(r.net_pay||0),0);const negatives=totalExpenses+totalPayablesPaid+totalPayroll;$('income').textContent=money(positives);$('expenses').textContent=money(negatives);$('net').textContent=money(positives-negatives);const monthlyRentEl=$('monthlyRent');if(monthlyRentEl)monthlyRentEl.textContent=money(tenants.reduce((s,t)=>s+Number(t.monthly_rent||0),0));renderMoneyChannels();const recentAll=[...transactions.map(t=>({date:t.date||'',area:t.area||'Other',description:t.description||t.category||'Transaction',type:t.type||'Change',amount:Number(t.amount||0),method:t.method||'',notes:t.notes||''})),...rentPayments.map(r=>({date:r.payment_date||'',area:'Rentals',description:'Rent payment',type:'Income',amount:Number(r.amount||0),method:r.method||'',notes:''})),...testPayments.map(r=>({date:r.payment_date||'',area:'School',description:'Test payment',type:'Income',amount:Number(r.amount||0),method:r.payment_method||'',notes:''})),...payrollRecords.map(r=>({date:r.pay_period||'',area:'Payroll',description:'Payroll record',type:'Expense',amount:Number(r.net_pay||0),method:r.payment_method||'',notes:r.payment_status||''}))].sort((a,b)=>String(b.date).localeCompare(String(a.date))).slice(0,10);$('recent').innerHTML=tbl(txTable(recentAll,false));const schoolTotal=schoolIncome;const expenseTotal=total(transactions,'Expense');const payrollTotal=totalPayroll;const rentalsTotal=rentIncome;const payablesTotal=totalTradePayables;const shopsTotal=shopIncome;$('areas').innerHTML=[['School',schoolTotal],['Expenses',expenseTotal],['Workers & Payroll',payrollTotal],['Rentals',rentalsTotal],['Trade Payables',payablesTotal],['Shops',shopsTotal]].map(([a,v])=>`<div class="total-area"><span>${a.toUpperCase()}</span><b>${money(v)}</b></div>`).join('');let q=($('search').value||'').trim();const allExpenseTransactions=transactions.filter(t=>t.type==='Expense');const filtered=allExpenseTransactions.filter(t=>!q||gcSearchMatches([t.description,t.category,t.area,t.notes,t.date,t.method,t.amount,t.type],q));$('allTx').innerHTML=tbl(txTable(filtered));gcSetSearchFeedback('search',q,filtered.length,allExpenseTransactions.length,'transactions');const shopNames=['TUCK SHOP','SALOON','GROCERY'];const shopNet={};shopNames.forEach(n=>{const rows=transactions.filter(t=>t.area==='Shop'&&String(t.category||'').toUpperCase().startsWith(n+' |'));shopNet[n]=rows.reduce((sum,t)=>sum+(String(t.type).toLowerCase()==='income'?1:-1)*Number(t.amount||0),0)});$('tuckTotal').textContent=money(shopNet['TUCK SHOP']);$('saloonTotal').textContent=money(shopNet['SALOON']);$('groceryTotal').textContent=money(shopNet['GROCERY']);const shopsNet=shopNet['TUCK SHOP']+shopNet['SALOON']+shopNet['GROCERY'];$('shopsNet').textContent=money(shopsNet);$('shopsBreakdown').textContent=shopNames.map(n=>gcAreaLabel(n)+': '+money(shopNet[n])).join(' · ');$('shopTx').innerHTML=tbl(txTable(transactions.filter(t=>t.area==='Shop'),false));renderRentalTables();renderPayables()}
window.delTenant=async id=>{
 if(userRole!=='administrator'){appAlert('Only an administrator can delete a rental unit.');return}
 const unit=tenants.find(t=>String(t.id)===String(id));if(!unit)return;
 const periodCount=rentalPeriods(unit).filter(p=>Number(p.balance)>0).length;
 const linkedPaymentCount=(rentPayments||[]).filter(p=>String(p.rental_unit_id)===String(id)).length;
 const label=[unit.building,unit.tenant_name].filter(Boolean).join(' / ')||('Rental unit #'+id);
 const message=`DELETE RENTAL UNIT\n\n${label}\n\nThis removes the rental unit and its calculated rent periods and arrears (${periodCount} unpaid period(s)). ${linkedPaymentCount} linked rent-payment record(s) were found. The app will not separately delete payment history; the database foreign-key rule will decide whether this unit can be deleted or whether linked payments block it. Existing separate accounting transactions are not deliberately deleted.\n\nContinue?`;
 if(!await themedConfirm(message))return;
 try{
  const {data,error}=await sb.from('rental_units').delete().eq('id',id).eq('user_id',user.id).select('id').maybeSingle();
  if(error){appAlert('Rental unit was not deleted: '+error.message+'\n\nNo linked rent-payment rows were manually deleted. If the database foreign key restricts deletion, preserve the payment history and review the relationship before trying again.');return}
  if(!data){appAlert('Supabase did not confirm a deleted rental unit. The record may already be gone or the current account may not have delete permission.');return}
  await loadRecords();
  toast('Rental unit deleted; its calculated arrears are removed.');
 }catch(err){appAlert('Rental unit could not be deleted: '+(err?.message||String(err)))}
};
window.editRentalUnit=id=>{
 const t=tenants.find(x=>String(x.id)===String(id));if(!t)return;
 $('gcRentalEditId').value=String(t.id);
 $('gcRentalEditBuilding').value=t.building||'';
 $('gcRentalEditTenant').value=t.tenant_name||'';
 $('gcRentalEditRent').value=Number(t.monthly_rent||0);
 $('gcRentalEditDueDay').value=Number(t.due_day||String(t.rent_start_date||'').slice(-2)||1);
 $('gcRentalEditStart').value=t.rent_start_date||'';
 $('gcRentalEditOverlay').classList.add('open');
 $('gcRentalEditBuilding').focus();
};
window.closeRentalEdit=()=>{$('gcRentalEditOverlay').classList.remove('open')};
$('gcRentalEditCancel').addEventListener('click',closeRentalEdit);
$('gcRentalEditOverlay').addEventListener('click',e=>{if(e.target===$('gcRentalEditOverlay'))closeRentalEdit()});
$('gcRentalEditForm').addEventListener('submit',async e=>{
 e.preventDefault();const form=e.currentTarget;if(form.dataset.saving==='true')return;form.dataset.saving='true';
 const id=$('gcRentalEditId').value,building=$('gcRentalEditBuilding').value.trim(),tenant_name=$('gcRentalEditTenant').value.trim();
 const monthly_rent=Number($('gcRentalEditRent').value),due_day=Number($('gcRentalEditDueDay').value),rent_start_date=$('gcRentalEditStart').value;
 if(!building||!tenant_name||!(monthly_rent>0)||!Number.isInteger(due_day)||due_day<1||due_day>31||!/^\d{4}-\d{2}-\d{2}$/.test(rent_start_date)){
  appAlert('Please complete every field with valid details.');return;
 }
 const save=$('gcRentalEditSave');if(save.disabled)return;save.disabled=true;save.textContent='Saving…';
 try{
  const {data,error}=await sb.from('rental_units').update({building,tenant_name,monthly_rent,due_day,rent_start_date}).eq('id',id).eq('user_id',user.id).select('id,building,tenant_name,monthly_rent,due_day,rent_start_date').maybeSingle();
  if(error)throw error;
  if(!data)throw new Error('No rental unit was updated. Refresh the register and check your account permissions.');
  // Close as soon as Supabase confirms the update. A later refresh failure must
  // never leave the editor open or report a successful update as a failed save.
  tenants=tenants.map(t=>String(t.id)===String(data.id)?{...t,...data}:t);
  closeRentalEdit();renderRentalTables();toast('Rental details updated');
  try{await loadRecords()}catch(refreshError){console.error('Rental was saved, but the register refresh failed:',refreshError);toast('Rental saved. Register refresh will retry when you refresh the page.')}
 }catch(err){appAlert('Rental details were not updated: '+(err.message||String(err)))}
 finally{form.dataset.saving='false';save.disabled=false;save.textContent='Save changes'}
});
function plusMonthsClamped(iso,n){const [y,m,d]=iso.split('-').map(Number);const targetMonth=m-1+n;const ty=y+Math.floor(targetMonth/12),tm=((targetMonth%12)+12)%12;const last=new Date(Date.UTC(ty,tm+1,0)).getUTCDate();return `${ty}-${String(tm+1).padStart(2,'0')}-${String(Math.min(d,last)).padStart(2,'0')}`}
function rentalPeriods(t){
 if(!t.rent_start_date)return[];
 const out=[],now=today;let n=0;
 const dueDay=Math.min(31,Math.max(1,Number(t.due_day||String(t.rent_start_date).slice(-2)||1)));
 while(n<1200){
  const start=plusMonthsClamped(t.rent_start_date,n);if(start>now)break;
  const end=plusMonthsClamped(t.rent_start_date,n+1);
  const startParts=start.split('-').map(Number);let year=startParts[0],month=startParts[1],day=startParts[2];
  if(dueDay<day){month++;if(month>12){month=1;year++}}
  const lastDay=new Date(year,month,0).getDate();
  const dueDate=year+'-'+String(month).padStart(2,'0')+'-'+String(Math.min(dueDay,lastDay)).padStart(2,'0');
  const paid=rentPayments.filter(p=>String(p.rental_unit_id)===String(t.id)&&p.period_start===start).reduce((sum,p)=>sum+Number(p.amount||0),0);
  const due=Number(t.monthly_rent||0),balance=Math.max(0,due-paid),overdue=balance>0&&dueDate<now;
  out.push({start,end,dueDate,due,paid,balance,status:balance<=0?'Paid':overdue?'Overdue':paid>0?'Part-paid':'Due'});n++;
 }
 return out.reverse();
}
function renderRentSchedule(){const el=$('rentSchedule');if(el)el.innerHTML=tbl(buildRentScheduleRows(),'No rental periods due yet. Add a rental unit with its actual start date.');}
window.openRentPayment=(id,period,remaining)=>{const t=tenants.find(x=>String(x.id)===String(id));if(!t)return;$('payTenant').innerHTML=tenants.map(x=>`<option value="${x.id}">${esc(x.building)} — ${esc(x.tenant_name)}</option>`).join('');$('payTenant').value=id;$('rentPeriodStart').value=period;$('payDate').value=today;$('payAmount').value=Number(remaining).toFixed(2);$('payMethod').value='Cash';$('payNotes').value='';$('rentPayModal').classList.remove('hidden');$('rentPayModal').style.display='grid'};
function closeRentPayment(){$('rentPayModal').classList.add('hidden');$('rentPayModal').style.display='none'}
$('rentPayClose').onclick=$('rentPayCancel').onclick=closeRentPayment;
window.gcRentPaymentLocksV98=window.gcRentPaymentLocksV98||new Set();
$('rentPayForm').addEventListener('submit',async e=>{
 e.preventDefault();
 const form=e.currentTarget;
 if(form.dataset.saving==='true')return;
 const tenantId=$('payTenant').value,period=$('rentPeriodStart').value,key=String(tenantId)+':'+String(period);
 if(window.gcRentPaymentLocksV98.has(key))return;
 const t=tenants.find(x=>String(x.id)===String(tenantId));
 if(!t){appAlert('Select a valid rental unit.');return}
 const amount=Number($('payAmount').value),amountCents=Math.round((amount+Number.EPSILON)*100),paymentDate=$('payDate').value,notes=$('payNotes').value.trim(),method=$('payMethod').value;
 if(!Number.isFinite(amount)||amountCents<=0||Math.abs(amount*100-amountCents)>1e-7){appAlert('Enter a positive rent payment with no more than two decimal places.');return}
 if(!window.gcIsValidIsoDateV98(paymentDate)||paymentDate>today||!window.gcIsValidIsoDateV98(period)){appAlert('Enter a valid rental payment date no later than today and a valid rental period.');return}
 if(!user?.id||!sb){appAlert('Your session has expired. Sign in again.');return}
 form.dataset.saving='true';window.gcRentPaymentLocksV98.add(key);
 const button=form.querySelector('button[type=submit],button:not([type])');
 if(button){button.disabled=true;button.dataset.oldText=button.textContent;button.textContent='Saving…'}
 let saved=false,transactionId=null;
 try{
  // Re-read the period balance immediately before saving so stale screens cannot over-collect rent.
  const {data:latestPayments,error:latestError}=await sb.from('rental_payments').select('amount').eq('user_id',user.id).eq('rental_unit_id',tenantId).eq('period_start',period);
  if(latestError)throw new Error('Could not refresh the rental period balance. No payment was saved. '+latestError.message);
  const dueCents=Math.round((Number(t.monthly_rent||0)+Number.EPSILON)*100),paidCents=(latestPayments||[]).reduce((sum,r)=>sum+Math.round((Number(r.amount||0)+Number.EPSILON)*100),0),remainingCents=Math.max(0,dueCents-paidCents);
  if(remainingCents<=0){appAlert('This rental period is already fully paid. Refresh the rental register before recording another payment.');return}
  if(amountCents>remainingCents){appAlert('The payment exceeds the remaining rent for this period ('+money(remainingCents/100)+'). Split payments across the correct rental periods.');return}

  // Save the accounting entry and rental receipt directly. This uses the existing table
  // structure and does not depend on an uninstalled gc_record_rent_payment RPC migration.
  const description=`Rent — ${t.tenant_name} (${t.building}) — period ${period}`;
  const txPayload={user_id:user.id,date:paymentDate,type:'Income',area:'Rent',category:'Rent received',description,amount:amountCents/100,method,notes:notes||`Rental period start: ${period}`};
  const txDuplicate=await window.gcAskDuplicatePaymentV107('transactions',txPayload,'rent income entry');if(!txDuplicate.proceed)return;
  const txResult=await sb.from('transactions').insert(txPayload).select('id').maybeSingle();
  if(txResult.error){
   const after=await window.gcPaymentExactCountV107('transactions',txPayload);
   if(after<=txDuplicate.beforeCount)throw new Error('The accounting income entry could not be saved: '+txResult.error.message);
   const confirmed=await sb.from('transactions').select('id').eq('user_id',user.id).eq('date',paymentDate).eq('type','Income').eq('area','Rent').eq('category','Rent received').eq('description',description).eq('amount',amountCents/100).eq('method',method).eq('notes',txPayload.notes).order('created_at',{ascending:false}).limit(1).maybeSingle();
   if(confirmed.error||!confirmed.data?.id)throw new Error('The transaction save response was uncertain. Do not record this rent payment again yet. Refresh Transactions and Rent Payments to check. '+(confirmed.error?.message||txResult.error.message));
   transactionId=confirmed.data.id;
  }else transactionId=txResult.data?.id;
  if(!transactionId)throw new Error('Supabase did not confirm the accounting income entry. Check the transaction register before trying again.');

  const paymentPayload={user_id:user.id,rental_unit_id:tenantId,period_start:period,payment_date:paymentDate,amount:amountCents/100,method,notes:notes||null,transaction_id:transactionId};
  const paymentResult=await sb.from('rental_payments').insert(paymentPayload);
  if(paymentResult.error){
   // A connection can fail after the server commits. Check the link before attempting cleanup.
   const confirmation=await sb.from('rental_payments').select('id').eq('user_id',user.id).eq('transaction_id',transactionId).maybeSingle();
   if(confirmation.error){
    // The payment outcome is uncertain. Keep the linked income row and block blind retries.
    throw new Error('Supabase could not confirm whether the rent receipt was saved. Do not record it again yet. Refresh the Rent Payments register and check for this payment. Original error: '+paymentResult.error.message+'; confirmation error: '+confirmation.error.message);
   }
   if(confirmation.data?.id){saved=true;}
   else{
    // If the receipt truly did not arrive, remove the income mirror to avoid false income.
    const cleanup=await sb.from('transactions').delete().eq('id',transactionId).eq('user_id',user.id).select('id').maybeSingle();
    if(cleanup.error||!cleanup.data?.id){
     throw new Error('The rent receipt was not found and its linked accounting entry could not be removed automatically. Do not retry yet. Payment error: '+paymentResult.error.message+'. Cleanup error: '+(cleanup.error?.message||'The income row may still exist')+'.');
    }
    throw new Error('The rent payment was not saved. The temporary accounting entry was removed. '+paymentResult.error.message);
   }
  }else{saved=true;}
  closeRentPayment();form.reset();
  toast('Rent payment saved and added to accounting income');
  loadRecords().catch(refreshError=>appAlert('Rent payment was saved, but the register did not refresh. Do not record it again; refresh the page. '+(refreshError?.message||'')))
 }catch(err){
  appAlert(saved?'Rent payment was saved, but the screen could not refresh. Do not record it again.':'Could not save rent payment: '+(err?.message||'Unknown error'));
 }finally{
  form.dataset.saving='false';window.gcRentPaymentLocksV98.delete(key);
  if(button){button.disabled=false;button.textContent=button.dataset.oldText||'Save rent payment'}
 }
});
window.delRentPayment=async id=>{
 if(userRole!=='administrator'||!user?.id){appAlert('Administrator access is required to delete a rent payment.');return}
 const p=rentPayments.find(x=>String(x.id)===String(id));
 if(!p){appAlert('This rent payment is no longer in the loaded register. Refresh and try again.');return}
 if(!await themedConfirm('Delete this rent payment and its linked income transaction? This removes both records together.'))return;
 let txSnapshot=null,txWasDeleted=false;
 try{
  if(p.transaction_id){
   const loaded=transactions.find(x=>String(x.id)===String(p.transaction_id));
   if(loaded)txSnapshot=loaded;
   else{
    const lookup=await sb.from('transactions').select('*').eq('id',p.transaction_id).eq('user_id',user.id).maybeSingle();
    if(lookup.error){appAlert('Could not verify the linked income transaction. No records were deleted. '+lookup.error.message);return}
    if(!lookup.data){appAlert('The linked income transaction could not be found under this account. No records were deleted; refresh and reconcile the rent payment first.');return}
    txSnapshot=lookup.data;
   }
   const txDelete=await sb.from('transactions').delete().eq('id',p.transaction_id).eq('user_id',user.id).select('id').maybeSingle();
   if(txDelete.error){appAlert('Could not remove the linked income transaction. The rent payment was left unchanged. '+txDelete.error.message);return}
   if(!txDelete.data){appAlert('Supabase did not confirm deletion of the linked income transaction. The rent payment was left unchanged.');return}
   txWasDeleted=true;
  }
  const paymentDelete=await sb.from('rental_payments').delete().eq('id',id).eq('user_id',user.id).select('id').maybeSingle();
  if(paymentDelete.error||!paymentDelete.data){
   const reason=paymentDelete.error?.message||'Supabase did not confirm deletion of the rent payment.';
   if(txWasDeleted&&txSnapshot){
    const restorePayload={user_id:user.id,date:txSnapshot.date,type:txSnapshot.type,area:txSnapshot.area,category:txSnapshot.category,description:txSnapshot.description,amount:txSnapshot.amount,method:txSnapshot.method,notes:txSnapshot.notes};
    const restore=await sb.from('transactions').insert(restorePayload).select('id').single();
    if(restore.error||!restore.data?.id){appAlert('Rent payment was not deleted. The linked income row was removed but could not be restored automatically. Reconcile these records manually. '+(restore.error?.message||''));return}
    const relink=await sb.from('rental_payments').update({transaction_id:restore.data.id}).eq('id',id).eq('user_id',user.id).select('id').maybeSingle();
    if(relink.error||!relink.data){appAlert('Rent payment was not deleted. The linked income was restored, but the rent-payment link could not be refreshed. Reconcile manually. '+(relink.error?.message||''));return}
   }
   appAlert('Rent payment could not be deleted: '+reason);
   return;
  }
  await loadRecords();toast('Rent payment and linked income deleted');
 }catch(error){appAlert('Rent payment could not be deleted: '+(error?.message||String(error)))}
};
async function page(p){if(!allowedPages().has(p)){appAlert('Your account does not have access to this section.');return}window.gcOpenSchoolNavigation?.(p);document.querySelectorAll('.page').forEach(x=>x.classList.add('hidden'));$('page-'+p).classList.remove('hidden');document.querySelectorAll('[data-page]').forEach(x=>x.classList.toggle('active',x.dataset.page===p));document.querySelector('.layout')?.classList.remove('nav-only','sidebar-collapsed');document.querySelector('.layout')?.classList.add('section-only');$('pageTitle').textContent=({dashboard:'Dashboard',transactions:'Expenses',rentals:'Rentals',shops:'Shops',payables:'TRADE PAYABLES',receivables:'TRADE RECEIVABLES',payroll:'Workers & payroll',pupils:'Pupils',tests:'Tests & test payments','school-expenses':'School expenses',reports:'Reports','fixed-assets':'Fixed assets'})[p];closeMobileMenu();if(p==='reports')runReport();if(p==='payroll')renderPayroll();if(p==='pupils'){renderPupils();renderPupilArrears();schedulePupilArrearsSync();}if(p==='tests')renderTests();if(p==='school-expenses')renderSchoolExpenses();if(p==='fixed-assets'&&typeof gcRenderFixedAssets==='function')gcRenderFixedAssets(true);updateMobileNavigation()}
document.querySelectorAll('[data-page]').forEach(b=>b.onclick=()=>page(b.dataset.page));$('sideToggle').setAttribute('aria-expanded','false');$('sideToggle').onclick=()=>{const layout=document.querySelector('.layout');if(!layout)return;const opening=!layout.classList.contains('nav-only');layout.classList.toggle('nav-only',opening);layout.classList.toggle('section-only',!opening);layout.classList.remove('sidebar-collapsed');$('sideToggle').setAttribute('aria-expanded',String(opening));const quick=document.querySelector('[data-quick-page="menu"]');if(quick)quick.setAttribute('aria-expanded',String(opening));if(opening){const active=$('side')?.querySelector('button[data-page]:not(.hidden)');active?.focus({preventScroll:true})}};document.addEventListener('keydown',e=>{if(e.key==='Escape')closeMobileMenu()});
function openModal(area='School'){$('txForm').reset();if($('txFrequency'))$('txFrequency').value='';$('txDate').value=today;const expensePage=!$('page-transactions').classList.contains('hidden');if(expensePage){area='Other';$('txType').value='Expense';}if($('txFrequencyWrap'))$('txFrequencyWrap').style.display=(expensePage||area==='School')?'':'none';$('txArea').value=area;$('txCat').value=expensePage?'Other':area==='Rent'?'Rent received':area==='Shop'?'Sales':'School fees';const areaField=$('txArea').closest('div');if(areaField)areaField.style.display=area==='Shop'?'none':'';$('shopTypeWrap').style.display=area==='Shop'?'':'none';if(area==='Shop')$('txType').value='Income';$('modal').classList.remove('hidden');$('modal').style.display='grid'}
function closeModal(){$('modal').classList.add('hidden');$('modal').style.display='none';const areaField=$('txArea').closest('div');if(areaField)areaField.style.display=''}
$('newTx').onclick=()=>openModal();if($('newSchoolExpense'))$('newSchoolExpense').onclick=()=>{openModal('School');$('txFrequencyWrap').style.display='';$('txType').value='Expense';$('txFrequencyWrap').style.display='';$('txCat').value='Teaching materials';$('txDesc').placeholder='e.g. chalk, pens, crayons, exercise books';};document.querySelectorAll('[data-area]').forEach(b=>b.onclick=()=>openModal(b.dataset.area));$('close').onclick=$('cancel').onclick=closeModal;
$('txForm').addEventListener('submit',async e=>{
 e.preventDefault();
 const form=e.currentTarget;
 if(form.dataset.saving==='true')return;
 form.dataset.saving='true';
 const button=form.querySelector('button[type=submit],button:not([type])');
 if(button){button.disabled=true;button.dataset.oldText=button.textContent;button.textContent='Saving…'}
 try{
  const area=$('txArea').value,shopCategory=area==='Shop'?$('shopType').value+' | '+$('txCat').value:$('txCat').value;
  const isExpensePage=!$('page-transactions').classList.contains('hidden'),isSchoolExpense=!$('page-school-expenses').classList.contains('hidden');
  const saved=await saveTx({date:$('txDate').value,type:(isExpensePage||isSchoolExpense)?'Expense':$('txType').value,area,category:shopCategory,description:$('txDesc').value.trim(),amount:Number($('txAmount').value),method:$('txMethod').value,notes:$('txNotes').value.trim(),expense_frequency:$('txFrequency')?.value||'One-time'});
  if(!saved)return;
  closeModal();toast('Transaction saved');
  loadRecords().catch(refreshError=>appAlert('Transaction was saved, but the register did not refresh. Do not save it again; refresh the page. '+(refreshError?.message||'')))
 }catch(err){appAlert('Could not save transaction: '+(err?.message||String(err)))}
 finally{form.dataset.saving='false';if(button){button.disabled=false;button.textContent=button.dataset.oldText||'Save transaction'}}
});
$('search').oninput=render;$('filter').onchange=render;
$('tenantForm').addEventListener('submit',async e=>{
 e.preventDefault();const form=e.currentTarget;if(form.dataset.saving==='true')return;form.dataset.saving='true';
 const saveButton=e.submitter||form.querySelector('button[type=submit],button:not([type])');if(saveButton){saveButton.disabled=true;saveButton.dataset.oldText=saveButton.textContent;saveButton.textContent='Saving…'}
 let saved=false;
 try{
  if(!user?.id)throw new Error('Your session has expired. Sign in again.');
  const start=$('rentStart').value;if(!window.gcIsValidIsoDateV98(start)||start>today)throw new Error('Enter a valid rental start date no later than today.');
  const row={user_id:user.id,building:$('building').value.trim(),tenant_name:$('tenant').value.trim(),monthly_rent:Number($('rent').value),due_day:Number(start.slice(-2)),rent_start_date:start};
  if(!row.building||!row.tenant_name||!Number.isFinite(row.monthly_rent)||row.monthly_rent<=0||Math.round(row.monthly_rent*100)!==row.monthly_rent*100)throw new Error('Enter the property, tenant name and a rent amount greater than zero to two decimal places.');
  const {data,error}=await sb.from('rental_units').insert(row).select('*').single();
  if(error)throw error;if(!data?.id)throw new Error('Supabase did not confirm the rental unit.');
  saved=true;tenants=[...tenants,data];form.reset();$('rentStart').value=today;render();
  try{await loadRecords();toast('Rental unit saved')}
  catch(refreshError){appAlert('Rental unit was saved, but the register could not refresh. Do not add it again; refresh the page. '+(refreshError?.message||''))}
 }catch(err){appAlert(saved?'Rental unit was saved, but the screen could not refresh. Do not add it again; refresh the page.':'Rental unit was not confirmed as saved: '+(err?.message||String(err)))}
 finally{form.dataset.saving='false';if(saveButton){saveButton.disabled=false;saveButton.textContent=saveButton.dataset.oldText||'Save rental unit'}}
});
$('rentStart').value=today;
function runReport(){const from=$('from').value,to=$('to').value;const inRange=d=>(!from||String(d||'')>=from)&&(!to||String(d||'')<=to);reportData=transactions.filter(t=>inRange(t.date));const rentRange=rentPayments.filter(r=>inRange(r.payment_date));const testsAll=testPayments.filter(r=>inRange(r.payment_date)&&String(r.payment_status||'Paid').toLowerCase()==='paid');const payrollAll=payrollRecords.filter(r=>inRange(r.pay_period)&&String(r.payment_status||'').toLowerCase()==='paid');const payablePaidRange=payablePayments.filter(r=>inRange(r.payment_date));const periodIncome=total(reportData,'Income')+rentRange.reduce((a,r)=>a+Number(r.amount||0),0)+testsAll.reduce((a,r)=>a+Number(r.amount||0),0);const periodExpenses=total(reportData,'Expense')+payablePaidRange.reduce((a,r)=>a+Number(r.amount||0),0)+payrollAll.reduce((a,r)=>a+Number(r.net_pay||0),0);$('rIn').textContent=money(periodIncome);$('rOut').textContent=money(periodExpenses);$('rNet').textContent=money(periodIncome-periodExpenses);$('rExpensesSummary').textContent=money(total(reportData,'Expense'));$('rSchoolExpenses').textContent=money(reportData.filter(t=>t.area==='School'&&String(t.type).toLowerCase()==='expense').reduce((a,t)=>a+Number(t.amount||0),0));if($('rSchoolExpensesOps'))$('rSchoolExpensesOps').textContent=money(reportData.filter(t=>t.area==='School'&&String(t.type).toLowerCase()==='expense').reduce((a,t)=>a+Number(t.amount||0),0));$('rRentalsSummary').textContent=money(rentRange.reduce((a,r)=>a+Number(r.amount||0),0));$('rShopsSummary').textContent=money(reportData.filter(t=>t.area==='Shop'&&String(t.type).toLowerCase()==='income').reduce((a,t)=>a+Number(t.amount||0),0));$('rPayablesSummary').textContent=money(payables.reduce((a,p)=>a+payableBalance(p),0));$('reportRows').innerHTML=tbl(txTable(reportData,false),'No transactions for this period.');const tests=testsAll,payroll=payrollRecords.filter(r=>inRange(r.pay_period));$('rTestFees').textContent=money(tests.reduce((a,r)=>a+Number(r.amount||0),0));$('rPayroll').textContent=money(payroll.reduce((a,r)=>a+Number(r.net_pay||0),0));$('rPeople').textContent=pupils.length+' / '+workers.length;const schoolRows=[['Type','Date','Name / description','Amount (ZMW)','Status']];tests.forEach(r=>{const t=schoolTests.find(x=>String(x.id)===String(r.test_id)),p=pupils.find(x=>String(x.id)===String(r.pupil_id));schoolRows.push(['Test fee',r.payment_date,(p?.full_name||('Pupil #'+r.pupil_id))+' — '+(t?.test_name||('Test #'+r.test_id)),Number(r.amount||0),'Paid'])});payroll.forEach(r=>{const w=workers.find(x=>String(x.id)===String(r.worker_id));schoolRows.push(['Payroll',r.pay_period,w?.full_name||('Worker #'+r.worker_id),Number(r.net_pay||0),r.payment_status||'Pending'])});$('schoolReportRows').innerHTML=tbl(schoolRows,'No school records for this period.')}
$('run').onclick=runReport;$('from').value=new Date(new Date().getFullYear(),new Date().getMonth(),1).toISOString().slice(0,10);$('to').value=today;
function csv(items){const keys=['date','type','area','category','description','amount','method','expense_frequency','notes'];return [keys.join(','),...items.map(t=>keys.map(k=>'"'+String(t[k]??'').replace(/"/g,'""')+'"').join(','))].join('\r\n')}
$('csv').onclick=()=>{const from=$('from').value,to=$('to').value,inRange=d=>(!from||String(d||'')>=from)&&(!to||String(d||'')<=to);const rows=[['Record type','Date','Area / category','Description','Amount ZMW','Status','Frequency']];reportData.forEach(t=>rows.push(['Accounting',t.date,t.area||t.category||'',t.description||'',t.amount,t.type,t.expense_frequency||'One-time']));testPayments.filter(r=>inRange(r.payment_date)).forEach(r=>{const t=schoolTests.find(x=>String(x.id)===String(r.test_id)),p=pupils.find(x=>String(x.id)===String(r.pupil_id));rows.push(['Test fee',r.payment_date,'Test fees',(p?.full_name||'Pupil')+' — '+(t?.test_name||'Test'),r.amount,r.payment_status||'Paid',''])});payrollRecords.filter(r=>inRange(r.pay_period)).forEach(r=>{const w=workers.find(x=>String(x.id)===String(r.worker_id));rows.push(['Payroll',r.pay_period,'Payroll',w?.full_name||('Worker #'+r.worker_id),r.net_pay,r.payment_status||'Pending',''])});const data=rows.map(row=>row.map(v=>'"'+String(v??'').replace(/"/g,'""')+'"').join(',')).join('\r\n');const blob=new Blob(['\ufeff'+data],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='grateful-collective-combined-report.csv';void 0;URL.revokeObjectURL(url)};

function payablePaid(p){return payablePayments.filter(x=>String(x.payable_id)===String(p.id)).reduce((sum,x)=>sum+Number(x.amount||0),0)}
function payableBalance(p){return Math.max(0,Number(p.amount||0)-payablePaid(p))}
function supplierDisplayName(s){return String(s?.name??s?.supplier_name??s?.business_name??s?.company_name??'').trim()||'Unnamed supplier'}
function gcSupplierIsNonImmediate(s){return String(s?.payment_priority||'IMMEDIATE').trim().toUpperCase().replace(/[_-]+/g,' ')==='NON IMMEDIATE'}
function renderSupplierRegister(){
 const target=$('supplierRows');if(!target)return;
 const rows=[['Supplier','Contact person','Phone','Payment priority','Opening balance','Lifetime balance','Actions'],...suppliers.slice().sort((a,b)=>supplierDisplayName(a).localeCompare(supplierDisplayName(b))).map(s=>[esc(supplierDisplayName(s)),esc(s.contact_person||s.contact_name||'—'),esc(s.phone||s.phone_number||'—'),esc(String(s.payment_priority||'IMMEDIATE').toUpperCase()),money(s.opening_balance||0),money(Number(s.opening_balance||0)+payables.filter(p=>String(p.supplier_id)===String(s.id)).reduce((a,p)=>a+payableBalance(p),0)),`<button class="soft small" type="button" onclick="editSupplier('${s.id}')">Edit details / balance</button> <button class="danger small" type="button" onclick="deleteSupplier('${s.id}')">Delete</button>`])];
 if(window.gcSupplierLoadError)rows.push([`Could not load supplier records: ${esc(window.gcSupplierLoadError)}`,'','','','','']);
 target.innerHTML=tbl(rows,'No suppliers saved yet.');
}
function renderPayables(){
 renderSupplierRegister();
 $('invoiceSupplier').innerHTML='<option value="">Select supplier</option>'+suppliers.filter(s=>s.is_active!==false).map(s=>`<option value="${s.id}">${esc(supplierDisplayName(s))}</option>`).join('');
 const outstanding=payables.reduce((a,p)=>a+payableBalance(p),0), overdue=payables.filter(p=>p.due_date<today&&payableBalance(p)>0).reduce((a,p)=>a+payableBalance(p),0);
 const realOutstanding=payables.filter(p=>!gcSupplierIsNonImmediate(suppliers.find(s=>String(s.id)===String(p.supplier_id)))).reduce((a,p)=>a+payableBalance(p),0)+suppliers.filter(s=>!gcSupplierIsNonImmediate(s)).reduce((a,s)=>a+Number(s.opening_balance||0),0);
 $('payTotal').textContent=money(payables.reduce((a,p)=>a+Number(p.amount||0),0)+suppliers.reduce((a,s)=>a+Number(s.opening_balance||0),0));$('payRealOutstanding').textContent=money(realOutstanding);$('payOutstanding').textContent=money(outstanding+suppliers.reduce((a,s)=>a+Number(s.opening_balance||0),0));$('payOverdue').textContent=money(overdue);$('payCount').textContent=payables.filter(p=>payableBalance(p)>0).length;const month=today.slice(0,7);$('payPaidMonth').textContent=money(payablePayments.filter(p=>String(p.payment_date||'').slice(0,7)===month).reduce((a,p)=>a+Number(p.amount||0),0));const in7=new Date(Date.now()+7*86400000).toISOString().slice(0,10);$('payDueSoon').textContent=money(payables.filter(p=>p.due_date>=today&&p.due_date<=in7&&payableBalance(p)>0).reduce((a,p)=>a+payableBalance(p),0));
 const q=($('payableSearch').value||'').toLowerCase(),area=$('payableAreaFilter')?.value||'',statusFilter=$('payableStatusFilter')?.value||'';const rows=[['Supplier','Reference','Area','Invoice date','Due date','Payment terms','Amount','Paid','Balance','Status','Action']];const visible=payables.filter(p=>{const sup=suppliers.find(x=>x.id===p.supplier_id),st=payableBalance(p)<=0?'Paid':p.due_date<today?'Overdue':payablePaid(p)>0?'Part-paid':'Unpaid';return (!q||gcSearchMatches([sup?.name,sup?.phone,p.invoice_number,p.description,p.business_area,p.invoice_date,p.due_date,p.repayment_type,p.repayment_channel,p.repayment_date,p.repayment_amount,p.amount,p.notes],q))&&(!area||(p.business_area||'Administration')===area)&&(!statusFilter||st===statusFilter)});visible.forEach(p=>{const sup=suppliers.find(x=>x.id===p.supplier_id),paid=payablePaid(p),bal=payableBalance(p),status=bal<=0?'Paid':p.due_date<today?'Overdue':paid>0?'Part-paid':'Unpaid';rows.push([esc(sup?.name||'Supplier unavailable'),esc(p.invoice_number||'—'),esc(p.business_area||'Administration'),esc(p.invoice_date),esc(p.due_date),esc((p.repayment_type==='daily'?`${money(p.repayment_amount||0)} daily from ${p.repayment_date||'—'} · ${p.repayment_channel||'MONEY ACCOUNT NOT SET'}`:p.repayment_type==='lump_sum'?`${money(p.repayment_amount||0)} on ${p.due_date||'—'}`:'Not set')+(window.gcPayableAccrualText?.(p)||'')),money(p.amount),money(paid),money(bal),`<span class="pill">${status}</span>`,`<button class="soft small" onclick="editPayableInvoice('${p.id}')">Edit invoice</button> ${bal>0?`<button class="primary small" onclick="recordPayablePayment('${p.id}')">Record payment</button> `:''}<button class="soft small" onclick="viewPayablePayments('${p.id}')">Payments</button>`])});$('payableRows').innerHTML=tbl(rows,'No supplier invoices match these filters.');gcSetSearchFeedback('payableSearch',q,visible.length,payables.length,'invoices');const buckets=[['Current',p=>p.due_date>=today],['1–30 days',p=>p.due_date<today&&Math.floor((Date.parse(today)-Date.parse(p.due_date))/86400000)<=30],['31–60 days',p=>{const d=Math.floor((Date.parse(today)-Date.parse(p.due_date))/86400000);return d>=31&&d<=60}],['61–90 days',p=>{const d=Math.floor((Date.parse(today)-Date.parse(p.due_date))/86400000);return d>=61&&d<=90}],['90+ days',p=>Math.floor((Date.parse(today)-Date.parse(p.due_date))/86400000)>90]];$('payableAgingRows').innerHTML=tbl([['Ageing bucket','Invoices','Outstanding (ZMW)'],...buckets.map(([label,test])=>{const list=payables.filter(p=>payableBalance(p)>0&&test(p));return [label,list.length,money(list.reduce((a,p)=>a+payableBalance(p),0))]})],'No outstanding invoices.');
}
window.gcPayablePaymentLocksV98=window.gcPayablePaymentLocksV98||new Set();
window.recordPayablePayment=async id=>{
 const key=String(id);if(window.gcPayablePaymentLocksV98.has(key))return;window.gcPayablePaymentLocksV98.add(key);
 try{
  const p=payables.find(x=>String(x.id)===key);if(!p){appAlert('Invoice not found. Refresh the register and try again.');return}
  if(!user?.id||!sb){appAlert('Your session has expired. Sign in again.');return}
  const {data:latestInvoice,error:invoiceError}=await sb.from('trade_payables').select('id,amount').eq('id',p.id).eq('user_id',user.id).maybeSingle();if(invoiceError)throw invoiceError;if(!latestInvoice){appAlert('This invoice could not be found in the current account. Refresh the register.');return}
  const {data:latestPayments,error:paymentsError}=await sb.from('trade_payable_payments').select('amount').eq('user_id',user.id).eq('payable_id',p.id);if(paymentsError)throw paymentsError;
  const invoiceCents=Math.round((Number(latestInvoice.amount||0)+Number.EPSILON)*100),paidCents=(latestPayments||[]).reduce((sum,r)=>sum+Math.round((Number(r.amount||0)+Number.EPSILON)*100),0),remainingCents=invoiceCents-paidCents;
  if(remainingCents<0){appAlert('This invoice has recorded payments exceeding its invoice amount by '+money(Math.abs(remainingCents)/100)+'. Do not add another payment; reconcile the existing entries.');return}
  if(remainingCents===0){appAlert('This invoice has no outstanding balance.');return}
  const allowedMethods=['Bank','Cash','Airtel Money','MTN MoMo','Other'];
  const entry=await window.gcThemedForm({title:'RECORD SUPPLIER PAYMENT',description:`Invoice ${p.invoice_number||''} · Outstanding ${money(remainingCents/100)}`,submitText:'RECORD PAYMENT',fields:[
   {id:'date',label:'PAYMENT DATE',type:'date',value:today,max:today,required:true,hint:'Enter the actual date the supplier was paid.'},
   {id:'amount',label:'PAYMENT AMOUNT (ZMW)',type:'number',value:(remainingCents/100).toFixed(2),min:'0.01',max:(remainingCents/100).toFixed(2),step:'0.01',required:true,hint:'Cannot exceed the current outstanding balance.'},
   {id:'method',label:'MONEY ACCOUNT / CHANNEL',type:'select',value:'Bank',options:allowedMethods.map(v=>({value:v,label:v})),required:true},
   {id:'reference',label:'PAYMENT REFERENCE (OPTIONAL)',type:'text',value:'',required:false,placeholder:'Receipt or transaction reference'}
  ]});
  if(!entry)return;
  const date=entry.date;if(!window.gcIsValidIsoDateV98(date)||date>today){appAlert('Enter a valid actual payment date no later than today.');return}
  const amount=Number(entry.amount),amountCents=Math.round((amount+Number.EPSILON)*100);if(!Number.isFinite(amount)||amountCents<=0||Math.abs(amount*100-amountCents)>1e-7||amountCents>remainingCents){appAlert('Enter an amount to two decimal places, greater than zero and no more than the current outstanding balance.');return}
  const method=allowedMethods.find(v=>v===entry.method);if(!method){appAlert('Choose a valid money account or payment channel.');return}
  const reference=(entry.reference||'').trim();
  const paymentRow={user_id:user.id,payable_id:p.id,payment_date:date,amount:amountCents/100,method,reference};
  const duplicate=await window.gcAskDuplicatePaymentV107('trade_payable_payments',paymentRow,'supplier invoice payment');if(!duplicate.proceed)return;
  const {error}=await sb.from('trade_payable_payments').insert(paymentRow);
  if(error){const after=await window.gcPaymentExactCountV107('trade_payable_payments',paymentRow);if(after<=duplicate.beforeCount)throw error;}
  try{await loadRecords();toast('Supplier payment saved')}catch(refreshError){appAlert('Supplier payment was saved, but the register did not refresh. Do not record it again; refresh the page. '+(refreshError?.message||''))}
 }catch(error){appAlert('Supplier payment could not be saved or confirmed: '+(error?.message||String(error)))}
 finally{window.gcPayablePaymentLocksV98.delete(key)}
};
window.viewPayablePayments=id=>{const p=payables.find(x=>String(x.id)===String(id));if(!p)return;const list=payablePayments.filter(x=>String(x.payable_id)===String(id));appAlert(`Invoice ${p.invoice_number}\nRecorded payments:\n${list.length?list.map(x=>`${x.payment_date} — ${money(x.amount)} — ${x.method}${x.reference?' ('+x.reference+')':''}`).join('\n'):'No payments recorded.'}\n\nOutstanding: ${money(payableBalance(p))}`)};
let editingSupplierId=null;
window.editSupplier=function(id){const x=suppliers.find(v=>String(v.id)===String(id));if(!x)return;editingSupplierId=x.id;$('supplierName').value=supplierDisplayName(x);$('supplierContact').value=x.contact_person||x.contact_name||'';$('supplierPhone').value=x.phone||x.phone_number||'';$('supplierPriority').value=gcSupplierIsNonImmediate(x)?'NON IMMEDIATE':'IMMEDIATE';$('supplierOpening').value=Number(x.opening_balance||0);const b=$('supplierForm').querySelector('button[type=submit]');if(b)b.textContent='Update supplier / balance';$('supplierForm').scrollIntoView({behavior:'smooth',block:'center'});};
window.deleteSupplier=async function(id){const x=suppliers.find(v=>String(v.id)===String(id));if(!x)return;const linked=payables.some(p=>String(p.supplier_id)===String(id));if(linked){appAlert('This supplier has invoices or payment history. It cannot be deleted without breaking those records.');return}if(!await themedConfirm('Delete supplier '+supplierDisplayName(x)+'? This cannot be undone.'))return;try{const {data,error}=await sb.from('suppliers').delete().eq('id',id).eq('user_id',user.id).select('id').maybeSingle();if(error){appAlert('Supplier could not be deleted: '+error.message);return}if(!data){appAlert('No supplier record was deleted. Refresh the register and check your account permissions.');return}await loadRecords();toast('Supplier deleted')}catch(error){appAlert('Supplier could not be deleted: '+(error?.message||String(error)))}};
$('supplierForm').addEventListener('submit',async e=>{e.preventDefault();const form=e.currentTarget;if(form.dataset.saving==='true')return;const name=$('supplierName').value.trim(),opening=Number($('supplierOpening').value||0);if(!name||name.length>160||!Number.isFinite(opening)||opening<0){appAlert('Enter a supplier name and a valid non-negative opening balance.');return}const duplicate=suppliers.some(x=>String(x.id)!==String(editingSupplierId)&&supplierDisplayName(x).toLowerCase()===name.toLowerCase());if(duplicate){appAlert('This supplier is already registered.');return}const paymentPriority=$('supplierPriority').value==='NON IMMEDIATE'?'NON IMMEDIATE':'IMMEDIATE';const row={name,contact_person:$('supplierContact').value.trim()||null,phone:$('supplierPhone').value.trim()||null,opening_balance:opening,payment_priority:paymentPriority};const save=form.querySelector('button[type=submit]');form.dataset.saving='true';if(save){save.disabled=true;save.textContent='Saving supplier…'}try{let result=editingSupplierId?await sb.from('suppliers').update(row).eq('id',editingSupplierId).eq('user_id',user.id).select('id').maybeSingle():await sb.from('suppliers').insert({...row,user_id:user.id}).select('id').maybeSingle();if(result.error&&/contact_person|phone/i.test(result.error.message)){const minimal={name,opening_balance:opening,payment_priority:paymentPriority};result=editingSupplierId?await sb.from('suppliers').update(minimal).eq('id',editingSupplierId).eq('user_id',user.id).select('id').maybeSingle():await sb.from('suppliers').insert({...minimal,user_id:user.id}).select('id').maybeSingle()}if(result.error)throw result.error;if(!result.data)throw new Error('The database did not confirm the supplier save. Refresh the register before trying again.');const wasEditing=!!editingSupplierId;editingSupplierId=null;e.target.reset();$('supplierOpening').value='0';$('supplierPriority').value='IMMEDIATE';if(save)save.textContent='Save supplier';window.gcSupplierLoadError='';await loadRecords();renderSupplierRegister();if(window.gcSupplierLoadError)appAlert('Supplier was saved, but the register could not refresh: '+window.gcSupplierLoadError);else toast(wasEditing?'Supplier and opening balance updated':'Supplier saved')}catch(error){appAlert('Supplier could not be saved: '+(error?.message||String(error)))}finally{form.dataset.saving='false';if(save){save.disabled=false;if(!editingSupplierId)save.textContent='Save supplier'}}});
function invoiceMoneyCents(value){return Math.round((Number(value)+Number.EPSILON)*100)}
function updateRepaymentChannelVisibility(){const daily=$('repaymentType').value==='daily',wrap=$('repaymentChannelWrap'),select=$('repaymentChannel');if(wrap)wrap.style.display=daily?'block':'none';/* Use the form's explicit validator so historical plans with no stored channel show a useful message instead of silently failing native validation. */if(select)select.required=false;}
function syncLumpSumRepaymentDate(){const daily=$('repaymentType').value==='daily',due=$('invoiceDue'),date=$('repaymentDate');if(!date)return;date.readOnly=!daily;if(!daily&&due?.value)date.value=due.value;}
function updateRepaymentLabels(){const daily=$('repaymentType').value==='daily';$('repaymentAmountLabel').textContent=daily?'Amount to pay each day (ZMW)':'Lump-sum amount (ZMW)';$('repaymentDateLabel').textContent=daily?'First payment date':'Lump-sum payment date (same as due date)';syncLumpSumRepaymentDate();updateRepaymentChannelVisibility();}
function calcInvoiceTotal(){const sub=Number($('invoiceSubtotal').value||0),disc=Number($('invoiceDiscount').value||0),tax=Number($('invoiceTax').value||0);const valid=[sub,disc,tax].every(Number.isFinite)&&sub>=0&&disc>=0&&tax>=0;const totalCents=valid?Math.max(0,invoiceMoneyCents(sub)-invoiceMoneyCents(disc)+invoiceMoneyCents(tax)):0;$('invoiceAmount').value=(totalCents/100).toFixed(2);if(typeof updateRepaymentPreview==='function')updateRepaymentPreview()}
const updateRepaymentPreview=()=>{const total=Number($('invoiceAmount').value||0),part=Number($('repaymentAmount').value||0),date=$('repaymentDate').value,daily=$('repaymentType').value==='daily',channel=$('repaymentChannel')?.value||'';if(!(total>0)||!(part>0)||!date){$('repaymentPreview').textContent='';return}if(part>total){$('repaymentPreview').textContent='The payment amount cannot exceed the total invoice amount.';return}if(daily){const totalCents=invoiceMoneyCents(total),partCents=invoiceMoneyCents(part),days=Math.ceil(totalCents/partCents),lastCents=totalCents-partCents*(days-1);$('repaymentPreview').textContent=`Payment plan: ${money(part)} each day for ${days} day(s), starting ${date}; final payment ${money(lastCents/100)}. Money account: ${channel||'NOT SELECTED'}.`;}else{$('repaymentPreview').textContent=`Payment plan: one lump-sum payment of ${money(part)} on ${date}${part<total?`; remaining balance after this payment: ${money(total-part)}.`:'.'}`;}};
let editingPayableId=null;
function resetInvoiceEditor(){const form=$('payableForm');editingPayableId=null;form.dataset.editingId='';const notice=$('invoiceEditNotice');if(notice)notice.remove();form.reset();form.dataset.saving='false';$('invoiceDate').value=today;$('invoiceDue').value=today;$('invoiceSubtotal').value='0';$('invoiceDiscount').value='0';$('invoiceTax').value='0';$('repaymentAmount').value='';$('repaymentDate').value=today;$('repaymentChannel').value='';$('payableDailyRate').value='0';$('payableAccrualStart').value='';$('payableAccrualDays').value='0';$('payableAccrualMethod').value='simple';$('invoiceSupplier').disabled=false;const save=form.querySelector('button[type=submit]');if(save){save.textContent='Save invoice';save.disabled=false}const cancel=$('cancelInvoiceEdit');if(cancel)cancel.style.display='none';updateRepaymentLabels();calcInvoiceTotal();updateRepaymentPreview()}
$('cancelInvoiceEdit').onclick=()=>{resetInvoiceEditor();toast('Invoice edit cancelled')};
window.editPayableInvoice=function(id){const p=payables.find(x=>String(x.id)===String(id));if(!p){appAlert('Invoice not found. Refresh the invoice register and try again.');return}const hydrated=gcHydrateInvoice(p),paid=payablePaid(p),supplier=suppliers.find(x=>String(x.id)===String(p.supplier_id));if(!supplier){appAlert('The supplier linked to this invoice is unavailable. Restore or refresh the supplier record before editing this invoice.');return}const form=$('payableForm');if(form.dataset.saving==='true')return;editingPayableId=String(p.id);form.dataset.editingId=String(p.id);$('invoiceSupplier').disabled=false;$('invoiceSupplier').value=String(p.supplier_id);if($('invoiceSupplier').value!==String(p.supplier_id)){const option=document.createElement('option');option.value=String(p.supplier_id);option.textContent=supplierDisplayName(supplier);$('invoiceSupplier').appendChild(option);$('invoiceSupplier').value=String(p.supplier_id)}$('invoiceArea').value=hydrated.business_area||'Administration';$('invoiceDate').value=p.invoice_date||today;$('invoiceDue').value=p.due_date||today;const sub=Number(hydrated.subtotal??p.amount??0),discount=Number(hydrated.discount_amount??0),tax=Number(hydrated.tax_amount??0);$('invoiceSubtotal').value=sub.toFixed(2);$('invoiceDiscount').value=discount.toFixed(2);$('invoiceTax').value=tax.toFixed(2);calcInvoiceTotal();$('invoiceAmount').value=Number(p.amount||0).toFixed(2);$('repaymentType').value=['daily','lump_sum'].includes(hydrated.repayment_type)?hydrated.repayment_type:'lump_sum';$('repaymentAmount').value=Number(hydrated.repayment_amount??p.amount??0).toFixed(2);$('repaymentDate').value=hydrated.repayment_date||p.due_date||today;$('repaymentChannel').value=hydrated.repayment_channel||'';$('payableDailyRate').value=Number(hydrated.daily_rate_percent||0).toString();$('payableAccrualStart').value=hydrated.accrual_start_date||'';$('payableAccrualDays').value=Number(hydrated.accrual_days||0).toString();$('payableAccrualMethod').value=hydrated.accrual_method==='compound'?'compound':'simple';$('invoiceDescription').value=p.description||'';const gcInvoiceEditValues={invoiceSupplier:$('invoiceSupplier').value,invoiceArea:$('invoiceArea').value,invoiceDate:$('invoiceDate').value,invoiceDue:$('invoiceDue').value,invoiceSubtotal:$('invoiceSubtotal').value,invoiceDiscount:$('invoiceDiscount').value,invoiceTax:$('invoiceTax').value,invoiceAmount:$('invoiceAmount').value,repaymentType:$('repaymentType').value,repaymentAmount:$('repaymentAmount').value,repaymentDate:$('repaymentDate').value,repaymentChannel:$('repaymentChannel').value,payableDailyRate:$('payableDailyRate').value,payableAccrualStart:$('payableAccrualStart').value,payableAccrualDays:$('payableAccrualDays').value,payableAccrualMethod:$('payableAccrualMethod').value,invoiceDescription:$('invoiceDescription').value};updateRepaymentLabels();updateRepaymentPreview();Object.entries(gcInvoiceEditValues).forEach(([field,value])=>{const el=$(field);if(el&&field!=='invoiceSupplier')el.value=value});$('invoiceSupplier').disabled=paid>0;const save=form.querySelector('button[type=submit]');if(save){save.textContent='Update invoice';save.disabled=false}form.dataset.saving='false';$('cancelInvoiceEdit').style.display='inline-flex';const existingNotice=$('invoiceEditNotice');if(existingNotice)existingNotice.remove();const notice=document.createElement('p');notice.id='invoiceEditNotice';notice.className='hint';notice.textContent=paid>0?`Editing ${p.invoice_number||'invoice'}. Supplier is locked because ${money(paid)} in payments are already linked. The new invoice total cannot be lower than payments already recorded.`:`Editing ${p.invoice_number||'invoice'}. The invoice balance will recalculate from the revised total minus payments already recorded.`;form.insertBefore(notice,form.querySelector('.actions'));form.scrollIntoView({behavior:'smooth',block:'center'});};
$('payableForm').addEventListener('submit',async e=>{
 e.preventDefault();
 const form=e.currentTarget;
 if(form.dataset.saving==='true')return;
 const editingId=String(form.dataset.editingId||editingPayableId||'')||null;
 const existing=editingId?payables.find(x=>String(x.id)===editingId):null;
 let subtotal=Number($('invoiceSubtotal').value),discount=Number($('invoiceDiscount').value),tax=Number($('invoiceTax').value);
 const inv=$('invoiceDate').value;
 let due=$('invoiceDue').value;
 const supplierId=$('invoiceSupplier').value;
 const repaymentType=$('repaymentType').value;
 let repaymentAmount=Number($('repaymentAmount').value);
 let repaymentDate=$('repaymentDate').value;
 const repaymentChannel=$('repaymentChannel').value;
 const description=$('invoiceDescription').value.trim();
 const businessArea=$('invoiceArea').value;
 const supplier=suppliers.find(x=>String(x.id)===String(supplierId));
 const validDate=value=>/^\d{4}-\d{2}-\d{2}$/.test(value)&&!Number.isNaN(Date.parse(value))&&new Date(value+'T00:00:00Z').toISOString().slice(0,10)===value;
 if(!sb||!user?.id){appAlert('Your session has expired. Sign in again before saving this invoice.');return}
 if(editingId&&!existing){appAlert('The invoice being edited is no longer in the register. Refresh and try again.');return}
 if(!supplier||(!editingId&&supplier.is_active===false)){appAlert('Choose a valid supplier from the supplier list before saving the invoice.');return}
 if(![subtotal,discount,tax,repaymentAmount].every(Number.isFinite)||subtotal<0||discount<0||tax<0){appAlert('Enter valid non-negative amounts for subtotal, discount and tax.');return}
 const subtotalCents=invoiceMoneyCents(subtotal),discountCents=invoiceMoneyCents(discount),taxCents=invoiceMoneyCents(tax),totalCents=subtotalCents-discountCents+taxCents;
 if(discountCents>subtotalCents){appAlert('The discount cannot be greater than the invoice subtotal.');return}
 if(totalCents<=0){appAlert('The total invoice amount must be greater than zero.');return}
 if(!validDate(inv)||!validDate(due)||due<inv){appAlert('Enter a valid invoice date and a due date that is on or after the invoice date.');return}
 if(repaymentType==='lump_sum'){repaymentDate=due;$('repaymentDate').value=due;}
 if(!validDate(repaymentDate)){appAlert('Enter a valid planned payment date.');return}
 if(repaymentType==='daily'&&!['Cash','Bank','Airtel Money','MTN MoMo'].includes(repaymentChannel)){appAlert('Choose the money account / channel that will be used for automatic daily supplier repayments.');$('repaymentChannel').focus();return}
 // When the invoice date is moved forward, keep the existing planned payment date valid.
 if(editingId&&repaymentDate<inv){const prior=gcHydrateInvoice(existing).repayment_date||existing.due_date||'';if(repaymentDate===prior&&inv>(existing.invoice_date||'')){repaymentDate=inv;$('repaymentDate').value=inv}else{appAlert('The planned payment date cannot be earlier than the invoice date.');return}}
 let repaymentCents=invoiceMoneyCents(repaymentAmount);
 // A prior full-invoice repayment plan should not prevent a legitimate invoice reduction.
 // Clamp the scheduled instalment to the revised invoice total; actual payments remain unchanged.
 if(editingId&&repaymentCents>totalCents){repaymentCents=totalCents;repaymentAmount=totalCents/100;$('repaymentAmount').value=repaymentAmount.toFixed(2)}
 if(!['daily','lump_sum'].includes(repaymentType)||repaymentCents<=0||repaymentCents>totalCents){appAlert('Enter a planned payment amount greater than zero and no greater than the total invoice amount.');return}
 if(!description){appAlert('Enter a description of the goods or services on this invoice.');return}
 const amount=totalCents/100;
 const invoiceNo=editingId?existing.invoice_number:('AUTO-'+inv.replace(/-/g,'')+'-'+Date.now().toString(36).toUpperCase()+'-'+Math.random().toString(36).slice(2,7).toUpperCase());
 const dailyRate=Number($('payableDailyRate').value||0),accrualDays=Math.floor(Number($('payableAccrualDays').value||0)),accrualStart=$('payableAccrualStart').value||inv,accrualMethod=$('payableAccrualMethod').value;
 if(!Number.isFinite(dailyRate)||dailyRate<0||dailyRate>100||!Number.isInteger(accrualDays)||accrualDays<0||accrualDays>3650||!['simple','compound'].includes(accrualMethod)){appAlert('Enter a valid daily increase rate, period and calculation method.');return}
 if(dailyRate>0&&(accrualDays<1||!validDate(accrualStart)||accrualStart<inv)){appAlert('For a daily increase, enter a start date on or after the invoice date and a period of at least one day.');return}
 if(dailyRate>0&&!Number.isFinite(window.gcAccrualProjection?.(amount,dailyRate,accrualDays,accrualMethod))){appAlert('This daily increase would exceed the maximum balance supported by the accounts database. Reduce the rate or the number of days.');return}
 const priorRepaymentMeta=editingId?gcReadInvoiceMetadata(existing):{};const priorChannel=String(priorRepaymentMeta.repayment_channel||existing?.repayment_channel||'');const priorChannelStart=String(priorRepaymentMeta.repayment_channel_start_date||existing?.repayment_channel_start_date||'');const repaymentChannelStartDate=repaymentType==='daily'?(editingId&&priorChannel===repaymentChannel&&validDate(priorChannelStart)?priorChannelStart:(editingId?today:(repaymentDate>today?repaymentDate:today))):null;
 const meta={business_area:businessArea,subtotal:subtotalCents/100,discount_amount:discountCents/100,tax_amount:taxCents/100,credit_terms_days:Math.max(0,Math.floor((Date.parse(due)-Date.parse(inv))/86400000)),repayment_type:repaymentType,repayment_amount:repaymentCents/100,repayment_date:repaymentDate,repayment_channel:repaymentType==='daily'?repaymentChannel:null,repayment_channel_start_date:repaymentChannelStartDate,daily_rate_percent:dailyRate,accrual_start_date:dailyRate>0?accrualStart:null,accrual_days:dailyRate>0?accrualDays:0,accrual_method:accrualMethod};
 const dbRow={user_id:user.id,supplier_id:supplierId,invoice_number:invoiceNo,invoice_date:inv,due_date:due,amount,business_area:businessArea,subtotal:meta.subtotal,discount_amount:meta.discount_amount,tax_amount:meta.tax_amount,credit_terms_days:meta.credit_terms_days,description,notes:gcInvoiceMetadataNotes(meta)};
 // Repayment and accrual settings are kept in notes metadata. Do not send optional
 // repayment_* columns that are absent from this project's verified table schema.
 const baseRow={user_id:user.id,supplier_id:supplierId,invoice_number:invoiceNo,invoice_date:inv,due_date:due,amount,description,notes:gcInvoiceMetadataNotes(meta)};
 const saveButton=form.querySelector('button[type=submit]');
 form.dataset.saving='true';if(saveButton){saveButton.disabled=true;saveButton.textContent=editingId?'Updating invoice…':'Saving invoice…'}
 try{
  let result,confirmed;
  if(editingId){
   const {data:latestInvoice,error:invoiceError}=await sb.from('trade_payables').select('id,amount,supplier_id,invoice_number,notes').eq('id',editingId).eq('user_id',user.id).maybeSingle();
   if(invoiceError)throw invoiceError;
   if(!latestInvoice)throw new Error('This invoice could not be found in the current account. Refresh the register and try again.');
   const {data:latestPayments,error:paymentsError}=await sb.from('trade_payable_payments').select('amount').eq('user_id',user.id).eq('payable_id',editingId);
   if(paymentsError)throw paymentsError;
   const paidCents=(latestPayments||[]).reduce((sum,r)=>sum+invoiceMoneyCents(r.amount||0),0);
   if(totalCents<paidCents)throw new Error('The revised invoice total cannot be less than the '+money(paidCents/100)+' already paid. The payment history has been kept unchanged.');
   const savedMeta=gcReadInvoiceMetadata({notes:latestInvoice.notes??existing?.notes});
   const savedRate=Number(savedMeta.daily_rate_percent||0),savedDays=Number(savedMeta.accrual_days||0),savedStart=savedRate>0?(savedMeta.accrual_start_date||''):'',savedMethod=savedMeta.accrual_method==='compound'?'compound':'simple';
   const proposedStart=dailyRate>0?accrualStart:'',proposedDays=dailyRate>0?accrualDays:0,proposedRate=dailyRate>0?dailyRate:0;
   if(paidCents>0&&(savedRate!==proposedRate||savedDays!==proposedDays||savedStart!==proposedStart||savedMethod!==accrualMethod))throw new Error('Daily increase terms cannot be changed after a payment has been recorded. This protects the agreed calculation and payment history.');
   if(paidCents>0&&String(latestInvoice.supplier_id)!==String(supplierId))throw new Error('The supplier cannot be changed after payments have been recorded against this invoice.');
   result=await sb.from('trade_payables').update(dbRow).eq('id',editingId).eq('user_id',user.id);
   if(result.error&&gcInvoiceMissingColumn(result.error))result=await sb.from('trade_payables').update(baseRow).eq('id',editingId).eq('user_id',user.id);
   if(result.error)throw result.error;
   // Confirm by reading the saved row. This avoids relying on an UPDATE ... RETURNING
   // response, which can be suppressed by Supabase row-level security settings.
   const check=await sb.from('trade_payables').select('id,invoice_number,amount,supplier_id,invoice_date,due_date,description').eq('id',editingId).eq('user_id',user.id).maybeSingle();
   if(check.error)throw check.error;
   confirmed=check.data;
   const matches=confirmed&&String(confirmed.supplier_id)===String(supplierId)&&invoiceMoneyCents(confirmed.amount)===totalCents&&String(confirmed.invoice_date||'')===inv&&String(confirmed.due_date||'')===due&&String(confirmed.description||'')===description;
   if(!matches)throw new Error('Supabase did not confirm that this invoice row was updated. The update may be blocked by row-level security, or the account may not be allowed to update this invoice. No payment records were changed. Run GC_V119_INVOICE_UPDATE_PERMISSION.sql in Supabase SQL Editor, then refresh the website and try again.');
  }else{
   result=await sb.from('trade_payables').insert(dbRow).select('id,invoice_number').maybeSingle();
   if(result.error&&gcInvoiceMissingColumn(result.error))result=await sb.from('trade_payables').insert(baseRow).select('id,invoice_number').maybeSingle();
   if(result.error)throw result.error;
   if(!result.data)throw new Error('The database did not confirm the new invoice. Check the invoice register before trying again to avoid creating a duplicate.');
   confirmed=result.data;
  }
  resetInvoiceEditor();
  let refreshFailed=false;try{await loadRecords();refreshFailed=(window.gcLastRefreshErrors||[]).includes('trade payables')}catch(refreshError){refreshFailed=true;console.error('Invoice saved, but invoice register refresh failed:',refreshError)}
  if(refreshFailed)appAlert('Invoice '+(confirmed.invoice_number||invoiceNo)+' was '+(editingId?'updated':'saved')+', but the register could not refresh. Do not submit it again; refresh or reload the page.');
  else toast(editingId?'Invoice and outstanding balance updated':'Supplier invoice saved');
 }catch(error){
  const raw=String(error?.message||error||'Unknown error');
  const permissionDenied=String(error?.code||'')==='42501'||/permission denied|row.level security|violates row.level security|not allowed/i.test(raw);
  appAlert('Invoice could not be '+(editingId?'updated':'saved')+': '+raw+(editingId&&permissionDenied?'\n\nThe current Supabase account does not have UPDATE permission for this invoice. Run GC_TRADE_PAYABLES_INVOICE_EDIT.sql from the ZIP in Supabase SQL Editor.':''));
 }finally{
  form.dataset.saving='false';
  if(saveButton){saveButton.disabled=false;saveButton.textContent=(form.dataset.editingId||editingPayableId)?'Update invoice':'Save invoice'}
 }
});
$('payableSearch').oninput=renderPayables;$('payableAreaFilter').onchange=renderPayables;$('payableStatusFilter').onchange=renderPayables;
['invoiceSubtotal','invoiceDiscount','invoiceTax'].forEach(id=>$(id).addEventListener('input',calcInvoiceTotal));
$('repaymentType').addEventListener('change',()=>{updateRepaymentLabels();updateRepaymentPreview()});
['input','change'].forEach(evt=>$('invoiceDue').addEventListener(evt,()=>{syncLumpSumRepaymentDate();updateRepaymentPreview()}));
['repaymentAmount','repaymentDate'].forEach(id=>$(id).addEventListener('input',updateRepaymentPreview));$('repaymentChannel').addEventListener('change',updateRepaymentPreview);$('exportPayablesAging').onclick=()=>{const buckets=[['Current',p=>p.due_date>=today],['1-30 days',p=>p.due_date<today&&Math.floor((Date.parse(today)-Date.parse(p.due_date))/86400000)<=30],['31-60 days',p=>{const d=Math.floor((Date.parse(today)-Date.parse(p.due_date))/86400000);return d>=31&&d<=60}],['61-90 days',p=>{const d=Math.floor((Date.parse(today)-Date.parse(p.due_date))/86400000);return d>=61&&d<=90}],['90+ days',p=>Math.floor((Date.parse(today)-Date.parse(p.due_date))/86400000)>90]];const out=[['Supplier','Invoice','Area','Due date','Outstanding ZMW','Ageing']];payables.filter(p=>payableBalance(p)>0).forEach(p=>{const age=Math.max(0,Math.floor((Date.parse(today)-Date.parse(p.due_date))/86400000)),bucket=buckets.find(([n,test])=>test(p))?.[0]||'Current';out.push([suppliers.find(s=>String(s.id)===String(p.supplier_id))?.name||'',p.invoice_number,gcAreaLabel(p.business_area||'Administration'),p.due_date,payableBalance(p),bucket])});const data=out.map(row=>row.map(value=>'\"'+String(value??'').replace(/\"/g,'\"\"')+'\"').join(',')).join('\r\n');const blob=new Blob(['\ufeff'+data],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='grateful-collective-payables-ageing.csv';void 0;setTimeout(()=>URL.revokeObjectURL(url),1000)};$('exportPayables').onclick=()=>{const rows=[['Supplier','Invoice number','Business area','Invoice date','Due date','Description','Subtotal ZMW','Discount ZMW','Tax ZMW','Invoice amount ZMW','Paid ZMW','Outstanding ZMW','Payment terms','Payment amount ZMW','Payment date','Automatic repayment account','Daily increase %','Increase start date','Increase days','Calculation method','Status'],...payables.map(p=>{const sup=suppliers.find(x=>x.id===p.supplier_id),paid=payablePaid(p),bal=payableBalance(p),terms=gcHydrateInvoice(p);return [sup?.name||'',p.invoice_number,gcAreaLabel(p.business_area||'Administration'),p.invoice_date,p.due_date,p.description,p.subtotal??p.amount,p.discount_amount||0,p.tax_amount||0,p.amount,paid,bal,p.repayment_type||'',p.repayment_amount||0,(p.repayment_type==='lump_sum'?p.due_date:(p.repayment_date||'')),terms.repayment_channel||'',terms.daily_rate_percent||0,terms.accrual_start_date||'',terms.accrual_days||0,terms.accrual_method||'simple',bal<=0?'Paid':p.due_date<today?'Overdue':paid>0?'Part-paid':'Unpaid']})];const data=rows.map(r=>r.map(v=>'"'+String(v??'').replace(/"/g,'""')+'"').join(',')).join('\r\n');const blob=new Blob(['\ufeff'+data],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='trade-payables.csv';void 0;URL.revokeObjectURL(url)};
$('invoiceDate').value=today;$('invoiceDue').value=today;$('invoiceSubtotal').value='0';$('repaymentDate').value=today;updateRepaymentLabels();calcInvoiceTotal();if($('repaymentPreview'))$('repaymentPreview').textContent='';


const newcomerRequirements=['School fees in full','Ream of paper','Uniform','Form','Two big tissue','Soap'];
function gcSchoolTermNumberForMonth(month){return month>=1&&month<=4?1:month>=5&&month<=8?2:month>=9&&month<=12?3:0;}
function gcSchoolTermDisplay(value){const match=String(value||'').trim().toUpperCase().match(/(?:SCHOOL\s*|FINANCIAL\s*)?TERM\s*([123])/);return match?`SCHOOL TERM ${match[1]}`:(value||'—');}
function gcPupilTermInfo(p){
 const enrollment=String(p?.enrollment_date||p?.created_at||'').slice(0,10);
 const enrollmentYear=Number(enrollment.slice(0,4));
 const explicitYear=Number(p?.school_year||0);
 const year=explicitYear>=2000&&explicitYear<=2100?explicitYear:enrollmentYear;
 if(!Number.isInteger(year)||year<2000||year>2100)return null;
 const rawTerm=String(p?.term||'').trim().toUpperCase();
 const match=rawTerm.match(/(?:SCHOOL\s*|FINANCIAL\s*)?TERM\s*([123])/);
 let termNo=match?Number(match[1]):0;
 // The SCHOOL TERMS are Jan–Mar, May–Jul and Sep–Nov.
 // Break months (April, August and December) roll into the term that just ended.
 // Imported legacy pupil records without an explicit school year use the
 // enrollment month rather than trusting a default term value.
 if(!(explicitYear>=2000&&explicitYear<=2100)||!termNo){
  const month=Number(enrollment.slice(5,7));
  termNo=gcSchoolTermNumberForMonth(month);
 }
 if(![1,2,3].includes(termNo))return null;
 const endMonth=termNo===1?3:termNo===2?7:11;
 const end=new Date(Date.UTC(year,endMonth,0)).toISOString().slice(0,10);
 return {year,termNo,term:`SCHOOL TERM ${termNo}`,termEndDate:end};
}
function gcBuildClosedPupilArrearsRows(manual=false){
 if(userRole!=='administrator'||!Array.isArray(pupils)||!Array.isArray(gradeFees))return [];
 const captured=[];
 for(const p of pupils){
  if(!p?.id||!p.full_name)continue;
  const term=gcPupilTermInfo(p);if(!term)continue;
  // Automatic capture happens after a term has ended. Manual capture may be
  // run on the official final day after the register has been reconciled.
  if(manual?today<term.termEndDate:today<=term.termEndDate)continue;
  const feeRow=gradeFees.find(f=>String(f.grade_name||'').trim().toLowerCase()===String(p.class_name||'').trim().toLowerCase());
  if(!feeRow)continue;
  const feeSummary=typeof window.gcGetSchoolFeeArrearsForPupil==='function'?window.gcGetSchoolFeeArrearsForPupil(p,term.termEndDate):null;
  const fee=Number(feeSummary?.fee??feeRow.fee_amount??0),paid=Number(feeSummary?.paid??(p.amount_paid||0)),balance=Number(feeSummary?.balance??Math.max(0,fee-paid));
  if(!Number.isFinite(fee)||!Number.isFinite(paid)||!Number.isFinite(balance)||balance<=0)continue;
  captured.push({
   user_id:user.id,
   source_pupil_id:String(p.id),
   pupil_name:String(p.full_name).slice(0,160),
   class_name:String(p.class_name||'').slice(0,80),
   guardian_phone:p.guardian_phone?String(p.guardian_phone).slice(0,50):null,
   financial_term:term.term,
   school_year:term.year,
   term_end_date:term.termEndDate,
   fees_due:Number(fee.toFixed(2)),
   amount_paid:Number(paid.toFixed(2)),
   arrears_amount:Number(balance.toFixed(2)),
   enrollment_date:p.enrollment_date||null
  });
 }
 return captured;
}
function schedulePupilArrearsSync(){
 if(window.gcPupilArrearsSyncQueued)return;
 window.gcPupilArrearsSyncQueued=true;
 const run=()=>{
  window.gcPupilArrearsSyncQueued=false;
  if(!$('page-pupils')||$('page-pupils').classList.contains('hidden')||!sb||!user)return;
  Promise.resolve(gcSyncPupilTermArrears(false)).catch(error=>console.warn('Pupil term arrears background refresh failed:',error));
 };
 if(typeof window.requestIdleCallback==='function')window.requestIdleCallback(run,{timeout:900});
 else setTimeout(run,0);
}
async function gcSyncPupilTermArrears(manual=false){
 const status=$('gcPupilArrearsStatus');
 if(!sb||!user){gcPupilArrearsError='Sign in to view pupil arrears.';if(status)status.textContent=gcPupilArrearsError;return}
 gcPupilArrearsError='';
 if(userRole==='administrator'){
  const candidates=gcBuildClosedPupilArrearsRows(manual);
  if(candidates.length){
   const {error}=await sb.from('gc_pupil_term_arrears').upsert(candidates,{onConflict:'user_id,source_pupil_id,financial_term,school_year',ignoreDuplicates:true});
   if(error)gcPupilArrearsError='Could not capture term arrears: '+error.message;
  }
 }
 const {data,error}=await sb.from('gc_pupil_term_arrears').select('*').is('deleted_at',null).order('term_end_date',{ascending:false}).order('pupil_name',{ascending:true});
 if(error){gcPupilArrearsError='PUPIL ARREARS STORAGE NOT READY. Run GC_PUPIL_SCHOOL_TERMS_UPDATE.sql in Supabase. '+error.message;gcPupilArrears=[];}
 else gcPupilArrears=Array.isArray(data)?data:[];
 renderPupilArrears();
 if(status)status.textContent=gcPupilArrearsError||`${gcPupilArrears.length} RETAINED ARREARS RECORD${gcPupilArrears.length===1?'':'S'}`;
 if(manual&&!gcPupilArrearsError){toast('Closed school-term arrears checked. Existing records were retained until you delete them.');}
}
function gcPupilArrearsTermLabel(record){
 const value=String(record?.financial_term||'').trim().toUpperCase();
 if(value.startsWith('SCHOOL TERM '))return value;
 const match=value.match(/TERM\s*([123])/);
 return match?`LEGACY FINANCIAL TERM ${match[1]}`:value;
}
function renderPupilArrears(){
 const root=$('gcPupilArrearsRows');if(!root)return;
 const captureButton=$('gcCapturePupilArrears');if(captureButton)captureButton.hidden=userRole!=='administrator';
 const yearSel=$('gcPupilArrearsYear'),termSel=$('gcPupilArrearsTerm'),search=String($('gcPupilArrearsSearch')?.value||'').trim().toLowerCase();
 if(yearSel){const old=yearSel.value;const years=[...new Set((gcPupilArrears||[]).map(r=>Number(r.school_year)).filter(y=>Number.isInteger(y)))].sort((a,b)=>b-a);yearSel.innerHTML='<option value="">ALL YEARS</option>'+years.map(y=>`<option value="${y}">${y}</option>`).join('');yearSel.value=years.includes(Number(old))?old:'';}
 const year=yearSel?.value||'',term=termSel?.value||'';
 const rows=[['PUPIL','CLASS','SCHOOL / LEGACY TERM','YEAR','FEES DUE','PAID BY TERM END','ARREARS AT TERM END','TERM CLOSED','ACTION']];
 const filteredArrears=(gcPupilArrears||[]).filter(r=>(!year||String(r.school_year)===String(year))&&(!term||r.financial_term===term)&&(!search||gcSearchMatches([r.pupil_name,r.class_name,r.guardian_phone,r.financial_term,r.school_year,r.term_end_date,r.fees_due,r.amount_paid,r.arrears_amount],search)));
 filteredArrears.forEach(r=>{
  const action=userRole==='administrator'?`<button class="danger small" type="button" onclick="window.gcDeletePupilArrears('${String(r.id).replace(/'/g,'&#39;')}')">DELETE</button>`:'—';
  rows.push([esc(r.pupil_name),esc(r.class_name||'—'),esc(gcPupilArrearsTermLabel(r)),String(r.school_year),money(r.fees_due),money(r.amount_paid),`<strong>${money(r.arrears_amount)}</strong>`,esc(r.term_end_date||'—'),action]);
 });
 root.innerHTML=tbl(rows,'No pupils have recorded arrears at the end of a closed school term.');
 gcSetSearchFeedback('gcPupilArrearsSearch',search,filteredArrears.length,(gcPupilArrears||[]).length,'arrears records');
}
window.gcDeletePupilArrears=async function(id){
 if(userRole!=='administrator'){appAlert('Administrator access is required to remove a pupil arrears record.');return}
 const record=(gcPupilArrears||[]).find(r=>String(r.id)===String(id));if(!record)return;
 if(!await themedConfirm(`REMOVE ${record.pupil_name} FROM PUPIL ARREARS?\n\n${gcPupilArrearsTermLabel(record)} · ${record.school_year}\nArrears at term end: ${money(record.arrears_amount)}\n\nThis record will not be added again automatically.`))return;
 const {data,error}=await sb.from('gc_pupil_term_arrears').update({deleted_at:new Date().toISOString()}).eq('id',id).is('deleted_at',null).select('id');
 if(error){appAlert('Pupil arrears record could not be removed: '+error.message);return}
 if(!data?.length){appAlert('No record was changed. Refresh the Pupil Arrears card and try again.');return}
 gcPupilArrears=gcPupilArrears.filter(r=>String(r.id)!==String(id));renderPupilArrears();if($('gcPupilArrearsStatus'))$('gcPupilArrearsStatus').textContent=`${gcPupilArrears.length} RETAINED ARREARS RECORD${gcPupilArrears.length===1?'':'S'}`;toast('Pupil arrears record removed from the active list');
};
$('gcCapturePupilArrears')?.addEventListener('click',()=>gcSyncPupilTermArrears(true));
$('gcPupilArrearsSearch')?.addEventListener('input',renderPupilArrears);
$('gcPupilArrearsYear')?.addEventListener('change',renderPupilArrears);
$('gcPupilArrearsTerm')?.addEventListener('change',renderPupilArrears);
function gcPupilFormFeeFromRow(p){return gcPupilRequirementAmount(p,'Form');}
function gcPupilRequirementPayments(p){const value=p?.requirements_paid;return value&&typeof value==='object'&&!Array.isArray(value)?value:{}}
function gcPupilRequirementAmount(p,name){const amount=Number(gcPupilRequirementPayments(p)[name]||0);return Number.isFinite(amount)&&amount>0?Math.round(amount*100)/100:0}
function gcPupilRequirementFeesFromRow(p){return Object.entries(gcPupilRequirementPayments(p)).reduce((sum,[name,value])=>{if(name==='Form')return sum;const amount=Number(value||0);return sum+(Number.isFinite(amount)&&amount>0?Math.round(amount*100)/100:0)},0)}
function gcPupilRequirementSatisfied(p,name){const checks=Array.isArray(p?.requirements_checklist)?p.requirements_checklist:[];return checks.includes(name)||gcPupilRequirementAmount(p,name)>0}
function gcPupilRequirementSummary(p){const checks=Array.isArray(p?.requirements_checklist)?p.requirements_checklist:[];const names=Array.isArray(newcomerRequirements)?newcomerRequirements:['School fees in full','Ream of paper','Uniform','Form','Two big tissue','Soap'];return names.filter(name=>checks.includes(name)||gcPupilRequirementAmount(p,name)>0).map(name=>checks.includes(name)?name:`${name} (paid instead ${money(gcPupilRequirementAmount(p,name))})`).join('; ')||'—'}

function gcUpdatePupilPaymentBreakdown(){const amount=Number($('pupilAmountPaid')?.value||0);const isNew=['NEW','NEWCOMER'].includes(String($('pupilType')?.value||'').trim().toUpperCase());const tuition=Number.isFinite(amount)?Math.max(0,amount):0;const inputs=isNew?[...document.querySelectorAll('.new-pupil-requirement-amount')]:[];const formFee=Math.max(0,Number(inputs.find(x=>x.dataset.requirementPaid==='Form')?.value||0));const requirementFees=inputs.filter(x=>x.dataset.requirementPaid!=='Form').reduce((sum,x)=>sum+Math.max(0,Number(x.value||0)),0);const totalReceived=tuition+formFee+requirementFees;const host=$('gcPupilPaymentBreakdown');if(host)host.innerHTML=`Tuition <strong>${money(tuition)}</strong> · Form payment <strong>${money(formFee)}</strong> · Other requirement payments <strong>${money(requirementFees)}</strong> · Total received <strong>${money(totalReceived)}</strong>`;return {tuition,formFee,requirementFees,totalReceived};}
$('pupilForm')?.addEventListener('input',e=>{if(e.target?.id==='pupilAmountPaid')gcUpdatePupilPaymentBreakdown();if(e.target?.classList?.contains('new-pupil-requirement-amount')&&Number(e.target.value)>0){const name=e.target.dataset.requirementPaid;Array.from(document.querySelectorAll('.new-pupil-requirement')).find(c=>c.value===name)?.checked&&(Array.from(document.querySelectorAll('.new-pupil-requirement')).find(c=>c.value===name).checked=false)}});
$('pupilForm')?.addEventListener('change',e=>{if(e.target?.id==='pupilType'||e.target?.matches?.('.new-pupil-requirement[value="Form"]'))gcUpdatePupilPaymentBreakdown();if(e.target?.classList?.contains('new-pupil-requirement')&&e.target.checked){const amount=Array.from(document.querySelectorAll('.new-pupil-requirement-amount')).find(input=>input.dataset.requirementPaid===e.target.value);if(amount)amount.value=''}});
gcUpdatePupilPaymentBreakdown();
function renderPupils(){if(!$('pupilRows'))return;const schoolFeeSummaries=new Map((typeof window.gcGetSchoolFeeArrearsByPupil==='function'?window.gcGetSchoolFeeArrearsByPupil():[]).map(row=>[String(row.id),row]));const schoolFeePaid=p=>Number(schoolFeeSummaries.get(String(p.id))?.paid??p.amount_paid??0);const schoolFeeBalance=p=>Number(schoolFeeSummaries.get(String(p.id))?.balance??Math.max(0,Number(gradeFees.find(f=>String(f.grade_name||'').toLowerCase()===String(p.class_name||'').toLowerCase())?.fee_amount||0)-Number(p.amount_paid||0)));const q=($('pupilSearch').value||'').trim();$('pupilCount').textContent=pupils.length;const classNames=['Baby','Middle','Reception','Grade 1','Grade 2','Grade 3','Grade 4','Grade 5','Grade 6','Grade 7'];$('pupilClassCount').textContent=classNames.filter(c=>pupils.some(p=>String(p.class_name||'').trim().toLowerCase()===c.toLowerCase())).length;document.querySelectorAll('[data-class-count]').forEach(el=>{const cls=el.getAttribute('data-class-count');el.textContent=pupils.filter(p=>String(p.class_name||'').trim().toLowerCase()===cls.toLowerCase()).length});const gradeSel=$('classListGrade');if(gradeSel){const old=gradeSel.value;gradeSel.innerHTML='<option value="">Choose grade for class list</option>'+classNames.map(g=>`<option value="${g}">${g}</option>`).join('');gradeSel.value=classNames.includes(old)?old:'';}renderTransfers();renderGradeFees();const rows=[['Pupil name','Class / grade','Tuition paid','Form fee','Requirement fees paid','Total received','Tuition fees due','Tuition balance','Phone number','Requirements received','Pupil type','DATE / SCHOOL TERM / YEAR','Action']];pupils.filter(p=>!transactions.some(t=>String(t.category||'').toLowerCase()==='transfer'&&String(t.description||'').trim().toLowerCase()===String(p.full_name||'').trim().toLowerCase()&&String(t.notes||'').trim().toLowerCase()===String(p.class_name||'').trim().toLowerCase())).filter(p=>!q||gcSearchMatches([p.full_name,p.class_name,p.guardian_phone,p.admission_number,p.guardian_name,p.guardian_email,p.home_address,p.emergency_contact_phone,p.date_of_birth,p.pupil_type,p.school_year,p.term],q)).sort((a,b)=>{const mode=$('pupilSort')?.value||'name-asc';const name=String(a.full_name||'').localeCompare(String(b.full_name||''));const bal=schoolFeeBalance;const date=p=>String(p.enrollment_date||p.created_at||'');if(mode==='name-desc')return -name;if(mode==='class-asc')return String(a.class_name||'').localeCompare(String(b.class_name||''))||name;if(mode==='balance-desc')return bal(b)-bal(a)||name;if(mode==='paid-desc')return schoolFeePaid(b)-schoolFeePaid(a)||name;if(mode==='date-desc')return date(b).localeCompare(date(a));if(mode==='date-asc')return date(a).localeCompare(date(b));return name}).forEach(p=>{const tests=testPayments.filter(r=>String(r.pupil_id)===String(p.id)&&String(r.payment_status||'Paid').toLowerCase()==='paid').reduce((sum,r)=>sum+Number(r.amount||0),0);const checks=Array.isArray(p.requirements_checklist)?p.requirements_checklist:[];const fee=Number(gradeFees.find(f=>String(f.grade_name||'').toLowerCase()===String(p.class_name||'').toLowerCase())?.fee_amount||0);const paid=schoolFeePaid(p);const balance=schoolFeeBalance(p);const isNew=['NEW','NEWCOMER'].includes(String(p.pupil_type||'').toUpperCase());const formFee=gcPupilFormFeeFromRow(p);const requirementFees=gcPupilRequirementFeesFromRow(p);const totalReceived=paid+formFee+requirementFees;const complete=isNew&&newcomerRequirements.every(name=>gcPupilRequirementSatisfied(p,name));const reqStatus=isNew?(complete?'<span style="color:#137b56;font-weight:900;font-size:18px" title="All requirements received">✓</span>':'<span style="color:#b93838;font-weight:900;font-size:18px" title="Requirements incomplete">✗</span>'):'—';rows.push([esc(p.full_name),esc(p.class_name||''),`<input data-pupil-paid="${p.id}" type="number" min="0" step="0.01" value="${paid}" style="width:100px">`,money(formFee),money(requirementFees),money(totalReceived),money(fee),money(balance),esc(p.guardian_phone||''),reqStatus,`<select data-pupil-type="${p.id}" style="width:100%;min-width:0;max-width:100%"><option ${!['NEW','NEWCOMER'].includes(p.pupil_type)?'selected':''}>NOT NEW</option><option ${['NEW','NEWCOMER'].includes(p.pupil_type)?'selected':''}>NEW</option></select>`,esc(String(p.enrollment_date||p.created_at||'').slice(0,10)+' / '+gcSchoolTermDisplay(p.term)+' / '+(p.school_year||'')),`<button class="soft small pupil-edit-button" type="button" title="Edit pupil profile" aria-label="Edit pupil profile" onclick="event.preventDefault();event.stopPropagation();window.editPupil('${p.id}')"><svg aria-hidden="true" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L8 18l-4 1 1-4Z"/></svg></button> <button class="pupil-delete-x" type="button" title="Delete pupil" aria-label="Delete pupil" onclick="deletePupil('${p.id}')">×</button>`])});$('pupilRows').innerHTML=tbl(rows,'No pupils match your search.');gcSetSearchFeedback('pupilSearch',q,Math.max(0,rows.length-1),pupils.length,'pupils');if(window.gcApplyPupilRegisterViewport)window.gcApplyPupilRegisterViewport();}
$('pupilRows').addEventListener('change',async e=>{const typeId=e.target.dataset.pupilType,reqId=e.target.dataset.pupilReq,paidId=e.target.dataset.pupilPaid;if(paidId){const input=e.target;if(input.dataset.saving==='true')return;input.dataset.saving='true';input.disabled=true;try{const amount=Number(input.value),amountCents=Math.round((amount+Number.EPSILON)*100);if(!Number.isFinite(amount)||amountCents<0||Math.abs(amount*100-amountCents)>1e-7){appAlert('Enter a non-negative amount to two decimal places.');return}const {data,error}=await sb.from('pupils').update({amount_paid:amountCents/100}).eq('id',paidId).eq('user_id',user.id).select('id').maybeSingle();if(error)throw error;if(!data?.id)throw new Error('No pupil payment total was updated. Refresh the pupil register and check your permissions.');try{await loadRecords();toast('Pupil payment total updated')}catch(refreshError){appAlert('Pupil payment total was updated, but the register did not refresh. Refresh the page. '+(refreshError?.message||''))}}catch(error){appAlert('Pupil payment total could not be updated: '+(error?.message||String(error)))}finally{input.dataset.saving='false';input.disabled=false}}else if(typeId){const pupil=pupils.find(p=>String(p.id)===String(typeId));const preservedChecks=Array.isArray(pupil?.requirements_checklist)?pupil.requirements_checklist:[];const {error}=await sb.from('pupils').update({pupil_type:e.target.value,requirements_checklist:preservedChecks}).eq('id',typeId).eq('user_id',user.id);if(error){appAlert('Pupil type could not be updated: '+error.message);return}await loadRecords();toast('Pupil type updated')}else if(reqId!==undefined){const pupil=pupils.find(p=>String(p.id)===String(reqId));if(!pupil)return;let checks=Array.isArray(pupil.requirements_checklist)?[...pupil.requirements_checklist]:[];const name=newcomerRequirements[Number(e.target.dataset.reqIndex)];checks=e.target.checked?[...new Set([...checks,name])]:checks.filter(x=>x!==name);const {error}=await sb.from('pupils').update({requirements_checklist:checks}).eq('id',reqId).eq('user_id',user.id);if(error){appAlert('Requirement could not be updated: '+error.message);return}pupil.requirements_checklist=checks;toast('Requirement updated')}});
window.editPupil=function(id){const p=pupils.find(x=>String(x.id)===String(id));if(!p)return;editingPupilId=p.id;const set=(id,v)=>{const el=$(id);if(el)el.value=v??''};const isNew=['NEW','NEWCOMER'].includes(String(p.pupil_type||'').trim().toUpperCase());set('pupilName',p.full_name);set('pupilClass',p.class_name);set('guardianPhone',p.guardian_phone);set('pupilAdmissionNo',p.admission_number);set('pupilGuardianEmail',p.guardian_email);set('pupilEmergencyName',p.emergency_contact_name);set('pupilAmountPaid',p.amount_paid??0);set('pupilPaymentStatus',p.payment_status||'Paid');set('pupilPaymentMethod',p.payment_method||'Cash');set('pupilEnrollmentDate',String(p.enrollment_date||'').slice(0,10));set('pupilTerm',p.term||'');set('pupilYear',p.school_year||new Date().getFullYear());set('pupilType',isNew?'NEW':'NOT NEW');set('pupilDob',String(p.date_of_birth||'').slice(0,10));set('pupilGuardianName',p.guardian_name);set('pupilAddress',p.home_address);set('pupilEmergencyPhone',p.emergency_contact_phone);set('pupilWelfareNotes',p.welfare_notes);const checks=Array.isArray(p.requirements_checklist)?p.requirements_checklist:[];document.querySelectorAll('.new-pupil-requirement').forEach(c=>c.checked=checks.includes(c.value));document.querySelectorAll('.new-pupil-requirement-amount').forEach(input=>{input.value=gcPupilRequirementAmount(p,input.dataset.requirementPaid)||''});$('newPupilRequirementsWrap').hidden=!isNew;gcUpdatePupilPaymentBreakdown();$('pupilSaveBtn').textContent='UPDATE PUPIL';const formPanel=$('pupilForm')?.closest('.pupil-form-panel');if(formPanel){formPanel.hidden=false;formPanel.style.display='block'}$('pupilForm')?.scrollIntoView({behavior:'smooth',block:'start'});$('pupilName')?.focus({preventScroll:true});};
$('pupilForm').addEventListener('submit',async e=>{
 e.preventDefault();const form=e.currentTarget;if(form.dataset.saving==='true')return;form.dataset.saving='true';const button=$('pupilSaveBtn')||form.querySelector('button[type=submit],button:not([type])');if(button){button.disabled=true;button.dataset.originalText=button.textContent;button.textContent='SAVING…'}
 try{
  if(!user?.id||!sb)throw new Error('Your session has expired. Sign in again.');
  const amountPaid=Number($('pupilAmountPaid').value||0),amountCents=Math.round((amountPaid+Number.EPSILON)*100),enrollmentDate=$('pupilEnrollmentDate').value,schoolYear=Number($('pupilYear').value);
  const requirementPaid={};
  document.querySelectorAll('.new-pupil-requirement-amount').forEach(input=>{const raw=String(input.value||'').trim();if(!raw)return;const amount=Number(raw),cents=Math.round((amount+Number.EPSILON)*100);if(!Number.isFinite(amount)||cents<=0||Math.abs(amount*100-cents)>1e-7)throw new Error('Enter a positive amount to two decimal places for '+input.dataset.requirementPaid+'.');requirementPaid[input.dataset.requirementPaid]=cents/100;});
  const requirementReceived=Array.from(document.querySelectorAll('.new-pupil-requirement:checked')).map(el=>el.value);
  const conflict=requirementReceived.find(name=>Object.prototype.hasOwnProperty.call(requirementPaid,name));if(conflict)throw new Error('Choose either received or paid instead for '+conflict+', not both.');
  const row={user_id:user.id,full_name:$('pupilName').value.trim(),class_name:$('pupilClass').value.trim(),guardian_phone:$('guardianPhone').value.trim()||null,admission_number:$('pupilAdmissionNo')?.value.trim()||null,date_of_birth:$('pupilDob').value||null,guardian_name:$('pupilGuardianName').value.trim()||null,guardian_email:$('pupilGuardianEmail')?.value.trim()||null,home_address:$('pupilAddress').value.trim()||null,emergency_contact_name:$('pupilEmergencyName')?.value.trim()||null,emergency_contact_phone:$('pupilEmergencyPhone').value.trim()||null,welfare_notes:$('pupilWelfareNotes').value.trim()||null,amount_paid:amountCents/100,payment_status:$('pupilPaymentStatus').value,payment_method:$('pupilPaymentMethod').value,enrollment_date:enrollmentDate,term:$('pupilTerm').value,school_year:schoolYear,pupil_type:$('pupilType').value,requirements_checklist:requirementReceived,requirements_paid:requirementPaid};
  if(!row.full_name||!row.class_name||!row.term)throw new Error('Enter the pupil name, class and school term.');
  if(!window.gcIsValidIsoDateV98(enrollmentDate))throw new Error('Enter a valid enrolment date.');
  if(!Number.isInteger(schoolYear)||schoolYear<2000||schoolYear>2100)throw new Error('Enter a valid school year.');
  if(!Number.isFinite(amountPaid)||amountCents<0||Math.abs(amountPaid*100-amountCents)>1e-7)throw new Error('Enter a non-negative amount paid to two decimal places.');
  let result,duplicate={beforeCount:0,proceed:true};
  if(editingPupilId){
   result=await sb.from('pupils').update(row).eq('id',editingPupilId).eq('user_id',user.id).select('id').maybeSingle();
   if(result.error)throw result.error;if(!result.data?.id)throw new Error('No pupil profile was updated. Refresh the pupil register and check your permissions.');
  }else{
   const identity={user_id:user.id,full_name:row.full_name,class_name:row.class_name,enrollment_date:row.enrollment_date,term:row.term,school_year:row.school_year};
   duplicate=await window.gcAskDuplicatePaymentV107('pupils',identity,'pupil registration with an opening amount-paid value');if(!duplicate.proceed)return;
   result=await sb.from('pupils').insert(row).select('id').maybeSingle();
   if(result.error){const after=await window.gcPaymentExactCountV107('pupils',identity);if(after<=duplicate.beforeCount)throw result.error;}
   if(!result.error&&!result.data?.id)throw new Error('The database did not confirm the pupil registration. Check the pupil register before trying again.');
  }
  toast(editingPupilId?'Pupil profile updated':'Pupil saved');editingPupilId=null;form.reset();$('pupilSaveBtn').textContent='SAVE PUPIL';document.querySelectorAll('.new-pupil-requirement').forEach(el=>el.checked=false);document.querySelectorAll('.new-pupil-requirement-amount').forEach(el=>el.value='');gcUpdatePupilPaymentBreakdown();$('pupilEnrollmentDate').value=today;$('pupilYear').value=new Date().getFullYear();
  try{await loadRecords()}catch(refreshError){appAlert('Pupil record was saved, but the register did not refresh. Do not submit it again; refresh the page. '+(refreshError?.message||''))}
 }catch(err){appAlert('Pupil could not be saved or confirmed. Your entries have been kept. '+(err?.message||String(err)))}
 finally{form.dataset.saving='false';if(button){button.disabled=false;button.textContent=button.dataset.originalText||'SAVE PUPIL'}}
});

function renderGradeFees(){if(!$('gradeFeeRows'))return;$('gradeFeeRows').innerHTML=tbl([['GRADE','FULL FEES','ACTION'],...gradeFees.map(f=>[esc(f.grade_name),money(f.fee_amount),`<button class="danger small" onclick="deleteGradeFee('${f.id}')">DELETE</button>`])],'No grade fees set yet.');}
$('gradeFeeForm').addEventListener('submit',async e=>{
 e.preventDefault();const form=e.currentTarget;if(form.dataset.saving==='true')return;form.dataset.saving='true';
 const button=form.querySelector('button[type=submit],button:not([type])');if(button){button.disabled=true;button.dataset.oldText=button.textContent;button.textContent='SAVING…'}
 try{
  if(!user?.id||!sb)throw new Error('Your session has expired. Sign in again.');
  const grade=$('feeGrade').value.trim(),amount=Number($('feeAmount').value);
  if(!grade||!Number.isFinite(amount)||amount<0||Math.round(amount*100)!==amount*100)throw new Error('Choose a grade and enter a non-negative fee amount to two decimal places.');
  const {data,error}=await sb.from('school_grade_fees').upsert({user_id:user.id,grade_name:grade,fee_amount:amount},{onConflict:'user_id,grade_name'}).select('id').maybeSingle();
  if(error)throw error;if(!data?.id)throw new Error('Supabase did not confirm the grade-fee record.');
  form.reset();
  try{await loadRecords();toast('Grade fees saved')}
  catch(refreshError){appAlert('Grade fees were saved, but the register could not refresh. Do not submit again; refresh the page. '+(refreshError?.message||''))}
 }catch(err){appAlert('Grade fees could not be saved: '+(err?.message||String(err)))}
 finally{form.dataset.saving='false';if(button){button.disabled=false;button.textContent=button.dataset.oldText||'SAVE GRADE FEES'}}
});
window.deleteGradeFee=async id=>{if(!await themedConfirm('Delete these grade fees?'))return;try{const {data,error}=await sb.from('school_grade_fees').delete().eq('id',id).eq('user_id',user.id).select('id').maybeSingle();if(error){appAlert('Grade fees could not be deleted: '+error.message);return}if(!data){appAlert('No grade-fee record was deleted. Refresh and check your account permissions.');return}await loadRecords();toast('Grade fees deleted')}catch(error){appAlert('Grade fees could not be deleted: '+(error?.message||String(error)))}};
window.deletePupil=async id=>{if(!await themedConfirm('Delete this pupil and their register record?'))return;try{const {data,error}=await sb.from('pupils').delete().eq('id',id).eq('user_id',user.id).select('id').maybeSingle();if(error){appAlert('Pupil could not be deleted: '+error.message);return}if(!data){appAlert('No pupil record was deleted. It may already be removed or your account may not have delete permission.');return}await loadRecords();toast('Pupil deleted')}catch(error){appAlert('Pupil could not be deleted: '+(error?.message||String(error)))}};
function renderTransfers(){const rows=[['DATE','PUPIL','CLASS','AMOUNT','METHOD'],...transactions.filter(t=>t.type==='Income'&&t.area==='School'&&String(t.category||'').toLowerCase()==='transfer').map(t=>[esc(t.date),esc(t.description),esc(t.notes||''),money(t.amount),esc(t.method||'')])];if($('transferRows'))$('transferRows').innerHTML=tbl(rows,'No transfers recorded yet.');}
$('transferForm').addEventListener('submit',async e=>{
 e.preventDefault();const form=e.currentTarget;if(form.dataset.saving==='true')return;form.dataset.saving='true';const button=form.querySelector('button[type=submit],button:not([type])');if(button){button.disabled=true;button.dataset.oldText=button.textContent;button.textContent='Saving…'}
 try{
  if(!user?.id||!sb)throw new Error('Your session has expired. Sign in again.');
  const pupilName=$('transferPupil').value.trim(),className=$('transferClass').value.trim(),amount=Number($('transferAmount').value),amountCents=Math.round((amount+Number.EPSILON)*100),date=$('transferDate').value,method=$('transferMethod').value;
  if(!pupilName||!className)throw new Error('Enter the pupil name and class / grade.');
  if(!Number.isFinite(amount)||amountCents<=0||Math.abs(amount*100-amountCents)>1e-7)throw new Error('Enter a positive transfer payment to two decimal places.');
  if(!window.gcIsValidIsoDateV98(date)||date>today)throw new Error('Enter a valid date received no later than today.');
  const row={user_id:user.id,date,area:'School',category:'Transfer',description:pupilName,notes:className,type:'Income',amount:amountCents/100,method};
  const duplicate=await window.gcAskDuplicatePaymentV107('transactions',row,'school transfer receipt');if(!duplicate.proceed)return;
  const {data,error}=await sb.from('transactions').insert(row).select('id').maybeSingle();
  if(error){const after=await window.gcPaymentExactCountV107('transactions',row);if(after<=duplicate.beforeCount)throw error;}
  if(!error&&!data?.id)throw new Error('The database did not return confirmation. Check the Transactions register before trying again.');
  form.reset();$('transferDate').value=today;
  try{await loadRecords();toast('Transfer saved and added to school income')}catch(refreshError){appAlert('Transfer was saved, but the register did not refresh. Do not record it again; refresh the page. '+(refreshError?.message||''))}
 }catch(error){appAlert('Transfer could not be saved or confirmed: '+(error?.message||String(error)))}
 finally{form.dataset.saving='false';if(button){button.disabled=false;button.textContent=button.dataset.oldText||'SAVE TRANSFER'}}
});$('transferDate').value=today;
$('classListImage').onclick=(event)=>{event.preventDefault();event.stopPropagation();const grade=$('classListGrade').value;if(!grade){appAlert('Choose a grade first.');return}const list=pupils.filter(p=>String(p.class_name||'').trim()===grade&&!transactions.some(t=>String(t.category||'').toLowerCase()==='transfer'&&String(t.description||'').trim().toLowerCase()===String(p.full_name||'').trim().toLowerCase()&&String(t.notes||'').trim().toLowerCase()===String(p.class_name||'').trim().toLowerCase())).sort((a,b)=>String(a.full_name||'').localeCompare(String(b.full_name||'')));if(!list.length){appAlert('There are no pupils registered in this grade yet.');return}const schoolFeeSummaries=new Map((typeof window.gcGetSchoolFeeArrearsByPupil==='function'?window.gcGetSchoolFeeArrearsByPupil():[]).map(row=>[String(row.id),row]));const rows=list.map((p,i)=>{const summary=schoolFeeSummaries.get(String(p.id));const fee=Number(summary?.fee??gradeFees.find(f=>String(f.grade_name||'').toLowerCase()===String(p.class_name||'').toLowerCase())?.fee_amount??0);const paid=Number(summary?.paid??p.amount_paid??0);const requirements=['NEW','NEWCOMER'].includes(String(p.pupil_type||'').toUpperCase())?(Array.isArray(p.requirements_checklist)?p.requirements_checklist:[]):[];const formFee=gcPupilFormFeeFromRow(p);const requirementFees=gcPupilRequirementFeesFromRow(p);const due=Number(summary?.balance??Math.max(0,fee-paid));return `<tr><td>${i+1}</td><td>${esc(p.full_name||'')}</td><td>${esc(p.pupil_type||'NOT NEW')}</td><td>${esc(gcPupilRequirementSummary(p))}</td><td>${money(paid)}</td><td>${money(formFee)}</td><td>${money(requirementFees)}</td><td>${money(paid+formFee+requirementFees)}</td><td>${money(due)}</td></tr>`}).join('');const doc=`<!doctype html><html><head><meta charset="utf-8"><title>Class List - ${esc(grade)}</title><style>body{font-family:Arial,sans-serif;color:#16283d;padding:28px}header{text-align:center;border-bottom:3px solid #003366;padding-bottom:14px;margin-bottom:20px}h1{color:#003366;margin:0}h2{margin:8px 0}p{color:#526982}table{width:100%;border-collapse:collapse;margin-top:20px}th{background:#003366;color:white;text-align:left}th,td{border:1px solid #cbd8e7;padding:10px}tr:nth-child(even){background:#f3f7fc}.actions{margin:16px 0}@media print{.actions{display:none}body{padding:0}}
/* Grateful Collective mobile navigation and information visibility pass */
:root{--focus:#0b69c7;--surface:#fff;--soft-surface:#f4f8ff}
button,a,input,select,textarea{ -webkit-tap-highlight-color:transparent }
button:focus-visible,input:focus-visible,select:focus-visible,textarea:focus-visible{outline:3px solid #80b7ff;outline-offset:2px}
button:disabled{opacity:.58;cursor:not-allowed}
.mobile-nav-backdrop{display:none}
.gc-bottom-nav{display:none}
.gc-bottom-nav[hidden]{display:none!important}
@media(max-width:650px){
  body{padding-bottom:calc(72px + env(safe-area-inset-bottom))}
  .mobile-nav-backdrop{display:block;position:fixed;inset:0;background:rgba(4,20,39,.48);z-index:25;opacity:0;visibility:hidden;transition:opacity .2s ease,visibility .2s}
  .mobile-nav-backdrop.open{opacity:1;visibility:visible}
  .side{z-index:30}
  .side.open{transform:translateX(0);visibility:visible}
  .gc-bottom-nav{position:fixed;z-index:20;left:0;right:0;bottom:0;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:2px;padding:6px 7px calc(6px + env(safe-area-inset-bottom));background:rgba(255,255,255,.98);border-top:1px solid #c4d7ed;box-shadow:0 -5px 20px rgba(0,30,70,.08);backdrop-filter:blur(12px)}
  .gc-bottom-nav button{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;min-width:0;min-height:52px;padding:5px 3px;background:transparent;color:#31516f;border-radius:10px;font-size:11px;line-height:1.2;font-weight:750}
  .gc-bottom-nav button .gc-nav-icon{font-size:19px;line-height:1.2}
  .gc-bottom-nav button.active{background:#e7f2ff;color:#004f96}
  .gc-bottom-nav button.add-action{background:#006fc9;color:#fff}
  .content{padding-bottom:18px}
  .cards.money-channel-grid{grid-template-columns:repeat(2,minmax(0,1fr))!important}
  .money-channel-grid .card{padding:12px!important}
  .money-channel-grid .statlabel{font-size:11px!important}
  .money-channel-grid .statvalue{font-size:clamp(17px,5vw,22px)!important}
  .pupil-summary-grid{grid-template-columns:repeat(2,minmax(0,1fr))!important}
  .pupil-summary-grid .card{padding:10px!important}
  .pupil-summary-grid .statvalue{font-size:clamp(17px,5vw,22px)!important}
  .class-count-grid{grid-template-columns:repeat(3,minmax(0,1fr))!important;gap:6px!important}
  .class-count-box{padding:12px 7px!important;min-height:76px}.class-count-box strong{font-size:13px!important}.class-count-box span{font-size:20px!important}
  .class-count-box strong{font-size:12px!important;overflow-wrap:anywhere}
  .class-count-box span{font-size:18px!important}
  /* Tables become readable labelled cards instead of requiring sideways scrolling. */
  .tablewrap{overflow:visible!important;width:100%!important;margin:0!important;padding:0!important}
  .tablewrap table{display:block;min-width:0!important;width:100%;white-space:normal!important;font-size:13px}
  .tablewrap table thead{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
  .tablewrap table tbody{display:grid;gap:9px;width:100%}
  .tablewrap table tr{display:grid;grid-template-columns:minmax(0,1fr);gap:0;background:#fff;border:1px solid #d5e3f3;border-radius:11px;padding:7px 11px;box-shadow:0 2px 5px rgba(0,35,80,.035);min-width:0}
  .tablewrap table td{display:grid;grid-template-columns:minmax(86px,.78fr) minmax(0,1.5fr);gap:10px;align-items:start;padding:8px 0;border-bottom:1px solid #edf2f8;white-space:normal;overflow-wrap:anywhere;min-width:0}
  .tablewrap table td:last-child{border-bottom:0}
  .tablewrap table td:before{content:attr(data-label);font-size:10px;font-weight:850;letter-spacing:.035em;text-transform:uppercase;color:#486581;line-height:1.45}
  .tablewrap table td button{max-width:100%;min-height:40px;padding:8px 10px;font-size:12px}
  .tablewrap table td pre{white-space:pre-wrap;overflow-wrap:anywhere;max-width:100%;font-size:11px}
  .bar{display:flex;flex-direction:column;align-items:stretch}
  .bar>*{max-width:none!important;width:100%!important}
  .panel > h3{padding-right:0!important;min-height:0!important;margin-bottom:10px!important}
  .panel > h3 + button,.panel > h3 + .actions{position:static!important;margin:0 0 10px!important;max-width:100%;width:100%;justify-content:stretch}
  .panel > h3 + .actions button{flex:1}
  .panel > form > .actions{position:static!important;display:grid!important;grid-template-columns:1fr!important;margin-top:14px!important}
  .panel:has(> form > .actions),.panel:has(> h3 + button),.panel:has(> h3 + .actions){padding-top:13px!important}
  .panel > div[style*="display:flex"][style*="justify-content:space-between"]:has(> h3){display:flex;flex-direction:column;align-items:stretch!important;gap:8px}
  .panel > div[style*="display:flex"][style*="justify-content:space-between"]:has(> h3) button{width:100%}
  .formgrid>div{min-width:0}
  label{font-size:14px;line-height:1.4}
  input,select,textarea{min-height:46px}
  .actions{grid-template-columns:1fr!important}
  .actions button{width:100%;min-height:46px}
  .top #who{font-size:11px}
}
@media(max-width:380px){
 .gc-bottom-nav button{font-size:10px}
 .tablewrap table td{grid-template-columns:minmax(74px,.72fr) minmax(0,1.4fr);gap:7px}
 .statlabel{font-size:11px}
}
@media(prefers-reduced-motion:reduce){html{scroll-behavior:auto}.side,.mobile-nav-backdrop,.gc-bottom-nav{transition:none!important}}

</style>
<style id="gc-copy-free-card-first-v61">
@media screen and (min-width:651px) {
  html[data-gc-device="laptop"] #app .content {padding-top:10px!important;}
  html[data-gc-device="laptop"] #app .page > .head.gc-page-actions-only {
    display:flex!important;align-items:center!important;justify-content:flex-end!important;
    gap:10px!important;margin:0 0 12px!important;padding:0!important;
    border:0!important;min-height:0!important;
  }
  html[data-gc-device="laptop"] #app .page > .head.gc-page-actions-only > button,
  html[data-gc-device="laptop"] #app .page > .head.gc-page-actions-only > .actions,
  html[data-gc-device="laptop"] #app .page > .head.gc-page-actions-only > .gc-report-head-actions {
    margin:0!important;max-width:100%!important;min-width:0!important;
  }
}
</style>

</head><body><header><h1>C.B GRATEFUL PRIVATE SCHOOL</h1><h2>CLASS LIST — ${esc(grade).toUpperCase()}</h2><p>TOTAL PUPILS: ${list.length}</p></header><div class="actions"><button onclick="window.print()">PRINT / SAVE AS PDF</button></div><table><thead><tr><th>NO.</th><th>PUPIL NAME</th><th>PUPIL TYPE</th><th>REQUIREMENTS (RECEIVED / PAID INSTEAD)</th><th>TUITION PAID (ZMW)</th><th>FORM FEE (ZMW)</th><th>REQUIREMENT FEES PAID (ZMW)</th><th>TOTAL RECEIVED (ZMW)</th><th>TUITION DUE (ZMW)</th></tr></thead><tbody>${rows}</tbody></table><p style="text-align:center;margin-top:24px">THE GRATEFUL COLLECTIVE • SCHOOL REGISTER</p>
<\/body></html>`;const w=window.open('','_blank');if(!w){appAlert('Allow pop-ups to print the class list.');return}w.document.open();w.document.write(doc);w.document.close();w.focus();w.print();};
;
/* GC bundle script 02: gc-related-section-panel */
(function(){
 const groups={
  dashboard:[['Pupils','pupils'],['Tests & fees','tests'],['School expenses','school-expenses'],['Reports','reports']],
  pupils:[['Tests & fees','tests'],['School expenses','school-expenses']],
  tests:[['Pupils','pupils'],['School expenses','school-expenses']],
  'school-expenses':[['Pupils','pupils'],['Workers & payroll','payroll'],['Expenses','transactions'],['Reports','reports']],
  payroll:[['School expenses','school-expenses'],['Expenses','transactions'],['Reports','reports']],
  transactions:[['School expenses','school-expenses'],['Shops','shops'],['Rentals','rentals'],['Trade payables','payables'],['Reports','reports']],
  rentals:[['Expenses','transactions'],['Trade payables','payables'],['Reports','reports']],
  shops:[['Expenses','transactions'],['Trade payables','payables'],['Reports','reports']],
  payables:[['Expenses','transactions'],['Shops','shops'],['Reports','reports']],
  reports:[['Dashboard','dashboard'],['School expenses','school-expenses'],['Expenses','transactions'],['Rentals','rentals'],['Shops','shops']]
 };
 function currentPage(){const el=document.querySelector('.page:not(.hidden)');return el?el.id.replace(/^page-/,''):''}
 function draw(){const id=currentPage(),page=document.getElementById('page-'+id);if(!page)return;if(document.documentElement.dataset.gcDevice==='laptop'){page.querySelector(':scope > .gc-related-panel')?.remove();return;}let panel=page.querySelector(':scope > .gc-related-panel');const items=(groups[id]||[]).filter(x=>typeof allowedPages!=='function'||allowedPages().has(x[1]));if(!items.length){panel?.remove();return}if(!panel){panel=document.createElement('div');panel.className='gc-related-panel';panel.innerHTML='<h3>GO TO RELATED SECTION</h3><div class="gc-related-links"></div>';const head=page.querySelector(':scope > .head');if(head)head.insertAdjacentElement('afterend',panel);else page.insertAdjacentElement('afterbegin',panel)}const links=panel.querySelector('.gc-related-links');links.replaceChildren();items.forEach(([label,target])=>{const b=document.createElement('button');b.type='button';b.textContent=label;b.addEventListener('click',()=>{if(typeof window.page==='function')window.page(target);else document.querySelector('[data-page="'+target+'"]')?.click()});links.appendChild(b)});}
 const old=window.page;if(typeof old==='function'&&!old.__gcRelatedPanelWrapped){const wrapped=async function(...args){const result=await old.apply(this,args);draw();return result};wrapped.__gcRelatedPanelWrapped=true;window.page=wrapped}
 document.addEventListener('DOMContentLoaded',draw);setTimeout(draw,0);
})();
;
/* GC bundle script 03: gc-dashboard-upgrades-js */
(function(){
 const $=id=>document.getElementById(id);let dashFrom='',dashTo='',dashMode='all';
 function isoToday(){return typeof today==='string'?today:new Date().toISOString().slice(0,10)}
 function inRange(date){const d=String(date||'');return (!dashFrom||d>=dashFrom)&&(!dashTo||d<=dashTo)}
 function gcSchoolTestPaymentMatchesTransaction(payment,transaction,pupil,test){
  if(!payment||!transaction)return false;
  if(payment.transaction_id&&String(payment.transaction_id)===String(transaction.id))return true;
  if(!pupil?.full_name)return false;
  const norm=value=>String(value??'').trim().toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
  if(String(transaction.type||'').trim().toLowerCase()!=='income')return false;
  if(!['school','tests'].includes(norm(transaction.area)))return false;
  if(String(transaction.date||'').slice(0,10)!==String(payment.payment_date||'').slice(0,10))return false;
  const paymentCents=Math.round((Number(payment.amount||0)+Number.EPSILON)*100);
  const transactionCents=Math.round((Number(transaction.amount||0)+Number.EPSILON)*100);
  if(!Number.isFinite(paymentCents)||paymentCents<=0||paymentCents!==transactionCents)return false;
  const paymentMethod=norm(payment.payment_method),transactionMethod=norm(transaction.method);
  if(paymentMethod&&transactionMethod&&paymentMethod!==transactionMethod)return false;
  const detail=norm([transaction.description,transaction.category,transaction.notes].filter(Boolean).join(' '));
  const pupilName=norm(pupil.full_name),testName=norm(test?.test_name);
  const identifiesPupil=pupilName.length>=3&&detail.includes(pupilName);
  const identifiesTest=/\b(test|tests|exam|exams|assessment)\b/.test(detail)||(testName.length>=4&&detail.includes(testName));
  return identifiesPupil&&identifiesTest;
 }
 window.gcSchoolTestPaymentMatchesTransaction=gcSchoolTestPaymentMatchesTransaction;
 function gcShopLedgerTransactionMatchesTransaction(source,sale,transaction,kind,amountOverride=null){
  if(!source||!transaction)return false;
  const linkedId=source.transaction_id||source.accounting_transaction_id;
  if(linkedId)return String(linkedId)===String(transaction.id);
  const saleRow=sale||(kind==='sale'?source:null);
  if(!saleRow)return false;
  const norm=value=>String(value??'').trim().toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
  const receipt=norm(saleRow.receipt_number);
  if(receipt.length<4)return false;
  const date=kind==='sale'?(saleRow.sale_date||saleRow.created_at):kind==='credit-payment'?(source.payment_date||source.created_at):(source.refund_date||source.created_at);
  if(String(transaction.date||'').slice(0,10)!==String(date||'').slice(0,10))return false;
  const type=kind==='refund'?'expense':'income';
  if(String(transaction.type||'').trim().toLowerCase()!==type||norm(transaction.area)!=='shop')return false;
  const amount=amountOverride!==null?amountOverride:kind==='sale'?(saleRow.amount_paid??source.amount_paid):kind==='credit-payment'?source.amount:(source.amount??source.refund_amount);
  const amountCents=Math.round((Number(amount||0)+Number.EPSILON)*100);
  const transactionCents=Math.round((Number(transaction.amount||0)+Number.EPSILON)*100);
  if(!Number.isFinite(amountCents)||amountCents<=0||amountCents!==transactionCents)return false;
  const expectedMethod=kind==='sale'&&String(saleRow.payment_method||'').toLowerCase()==='credit'?'Other':(kind==='sale'?saleRow.payment_method:(source.payment_method||source.refund_method||source.method));
  if(norm(expectedMethod)!==norm(transaction.method))return false;
  const description=norm(transaction.description);
  const category=norm(transaction.category);
  const receiptPattern=kind==='sale'?'shop sale '+receipt:kind==='credit-payment'?'credit payment for '+receipt:'';
  if(kind==='sale')return description.startsWith(receiptPattern+' ')&&/\bsales\b/.test(category);
  if(kind==='credit-payment')return description.startsWith(receiptPattern+' ')&&category.includes('credit sale payment');
  if(kind==='refund'){
   const saleRefund=description.startsWith('refund for cancelled receipt '+receipt);
   const creditRefund=description.startsWith('refund of credit payment for receipt '+receipt);
   return (saleRefund||creditRefund)&&category.includes('refund');
  }
  return false;
 }
 window.gcShopLedgerTransactionMatchesTransaction=gcShopLedgerTransactionMatchesTransaction;
 function gcPayrollLedgerMatchesTransaction(payment,worker,transaction){
  if(!payment||!transaction)return false;
  const linkedId=payment.transaction_id||payment.accounting_transaction_id;
  if(linkedId)return String(linkedId)===String(transaction.id);
  const norm=value=>String(value??'').trim().toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
  if(String(transaction.type||'').trim().toLowerCase()!=='expense')return false;
  if(!['payroll','workers payroll','workers and payroll'].includes(norm(transaction.area)))return false;
  const date=payment.payment_date||payment.paid_date||payment.pay_date||payment.pay_period;
  if(String(transaction.date||'').slice(0,10)!==String(date||'').slice(0,10))return false;
  const amountCents=Math.round((Number(payment.net_pay||0)+Number.EPSILON)*100);
  const transactionCents=Math.round((Number(transaction.amount||0)+Number.EPSILON)*100);
  if(!Number.isFinite(amountCents)||amountCents<=0||amountCents!==transactionCents)return false;
  const method=norm(payment.payment_method);
  if(method&&method!==norm(transaction.method))return false;
  const detail=norm([transaction.description,transaction.category,transaction.notes].filter(Boolean).join(' '));
  const workerName=norm(worker?.full_name);
  const reference=norm(payment.payment_reference);
  const genericReferences=new Set(['automatic daily repayment','automatic repayment','daily repayment','cash','bank','cash payment','bank transfer','payment','payroll']);
  const identifiesReference=reference.length>=4&&!genericReferences.has(reference)&&detail.includes(reference)&&(!workerName||detail.includes(workerName));
  const identifiesWorker=workerName.length>=3&&detail.includes(workerName);
  return identifiesReference||( !reference||genericReferences.has(reference) ? identifiesWorker : false);
 }
 window.gcPayrollLedgerMatchesTransaction=gcPayrollLedgerMatchesTransaction;
 function gcPayableLedgerMatchesTransaction(payment,payable,supplier,transaction,methodOverride=null){
  if(!payment||!transaction)return false;
  const linkedId=payment.transaction_id||payment.accounting_transaction_id;
  if(linkedId)return String(linkedId)===String(transaction.id);
  const norm=value=>String(value??'').trim().toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
  if(String(transaction.type||'').trim().toLowerCase()!=='expense')return false;
  if(!['trade payables','payables','supplier','suppliers'].includes(norm(transaction.area)))return false;
  const date=payment.payment_date||payment.scheduled_date||payment.created_at;
  if(String(transaction.date||'').slice(0,10)!==String(date||'').slice(0,10))return false;
  const amountCents=Math.round((Number(payment.amount||0)+Number.EPSILON)*100);
  const transactionCents=Math.round((Number(transaction.amount||0)+Number.EPSILON)*100);
  if(!Number.isFinite(amountCents)||amountCents<=0||amountCents!==transactionCents)return false;
  const expectedMethod=methodOverride||payment.method||payment.payment_method;
  if(norm(expectedMethod)!==norm(transaction.method))return false;
  const detail=norm([transaction.description,transaction.category,transaction.notes].filter(Boolean).join(' '));
  const reference=norm(payment.reference);
  const genericReferences=new Set(['automatic daily repayment','automatic repayment','daily repayment','cash','bank','cash payment','bank transfer','payment','supplier payment','invoice payment','airtel money','mtn momo']);
  const identifiesReference=reference.length>=4&&!genericReferences.has(reference)&&detail.includes(reference);
  const invoiceNumber=norm(payable?.invoice_number);
  const supplierName=norm(supplier?.name||supplier?.supplier_name||supplier?.business_name);
  const identifiesInvoice=invoiceNumber.length>=3&&detail.includes(invoiceNumber)&&(!supplierName||detail.includes(supplierName));
  return identifiesReference||identifiesInvoice;
 }
 window.gcPayableLedgerMatchesTransaction=gcPayableLedgerMatchesTransaction;
 function gcRentalPaymentMatchesTransaction(payment,tenant,transaction){
  if(!payment||!transaction)return false;
  const linkedId=payment.transaction_id||payment.accounting_transaction_id;
  if(linkedId)return String(linkedId)===String(transaction.id);
  if(!tenant?.tenant_name||!payment.period_start)return false;
  const norm=value=>String(value??'').trim().toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
  if(String(transaction.type||'').trim().toLowerCase()!=='income')return false;
  if(!['rent','rentals'].includes(norm(transaction.area))||norm(transaction.category)!=='rent received')return false;
  const date=payment.payment_date||payment.paid_at||payment.created_at;
  if(String(transaction.date||'').slice(0,10)!==String(date||'').slice(0,10))return false;
  const amountCents=Math.round((Number(payment.amount||0)+Number.EPSILON)*100);
  const transactionCents=Math.round((Number(transaction.amount||0)+Number.EPSILON)*100);
  if(!Number.isFinite(amountCents)||amountCents<=0||amountCents!==transactionCents)return false;
  if(norm(payment.method||payment.payment_method)!==norm(transaction.method))return false;
  const detail=norm([transaction.description,transaction.notes].filter(Boolean).join(' '));
  const tenantName=norm(tenant.tenant_name),building=norm(tenant.building);
  const period='period '+norm(payment.period_start);
  return tenantName.length>=3&&detail.includes(tenantName)&&(!building||detail.includes(building))&&detail.includes(period);
 }
 window.gcRentalPaymentMatchesTransaction=gcRentalPaymentMatchesTransaction;
 function dashboardMovements(){
  const out=[],txRows=Array.isArray(transactions)?transactions:[],matched=new Set();
  const norm=v=>String(v||'').trim().toLowerCase().replace(/[^a-z0-9]+/g,' ');
  const txDate=t=>String(t.date||'').slice(0,10),txIds=new Set(txRows.map(t=>String(t.id)));
  function hasMirror(areas,date,amount,type){
   const wanted=new Set((Array.isArray(areas)?areas:[areas]).map(norm));
   const idx=txRows.findIndex((t,i)=>!matched.has(i)&&String(t.type||'').toLowerCase()===String(type||'Income').toLowerCase()&&wanted.has(norm(t.area))&&txDate(t)===String(date||'').slice(0,10)&&Math.abs(Number(t.amount||0)-Number(amount||0))<0.005);
   if(idx>=0){matched.add(idx);return true}return false;
  }
  txRows.forEach(t=>out.push({date:t.date||'',type:String(t.type||''),amount:Number(t.amount||0),area:t.area||'Other',description:t.description||t.category||'Transaction'}));
  const add=(row,type,area,date,amount,description,aliases,customMirror=null)=>{
   const value=Number(amount||0),linkedTransactionId=row?.transaction_id||row?.accounting_transaction_id;if(!(value>0)||!Number.isFinite(value)||(linkedTransactionId&&txIds.has(String(linkedTransactionId))))return;
   if(customMirror?customMirror(row):hasMirror(aliases||area,date,value,type))return;
   out.push({date:date||'',type,amount:value,area,description});
  };
  const hasRentMirror=payment=>{
   const tenant=(tenants||[]).find(t=>String(t.id)===String(payment.rental_unit_id));
   const idx=txRows.findIndex((tx,i)=>!matched.has(i)&&window.gcRentalPaymentMatchesTransaction(payment,tenant,tx));
   if(idx>=0){matched.add(idx);return true}
   return false;
  };
  (rentPayments||[]).forEach(r=>add(r,'Income','Rentals',r.payment_date||r.created_at,r.amount,'Rent payment',[],hasRentMirror));
  
  const hasTestMirror=payment=>{
   const pupil=(pupils||[]).find(p=>String(p.id)===String(payment.pupil_id));
   const test=(schoolTests||[]).find(t=>String(t.id)===String(payment.test_id));
   const idx=txRows.findIndex((tx,i)=>!matched.has(i)&&window.gcSchoolTestPaymentMatchesTransaction(payment,tx,pupil,test));
   if(idx>=0){matched.add(idx);return true}
   return false;
  };
  (testPayments||[]).filter(r=>String(r.payment_status||'Paid').toLowerCase()==='paid').forEach(r=>add(r,'Income','School',r.payment_date||r.created_at,r.amount,'Test payment',['school','tests'],hasTestMirror));
  (pupils||[]).filter(r=>Number(r.amount_paid||0)>0).forEach(r=>{
   const pupilName=norm(r.full_name),feeTx=txRows.filter((t,i)=>!matched.has(i)&&String(t.type||'').toLowerCase()==='income'&&['school','school fees'].includes(norm(t.area))&&pupilName&&norm([t.description,t.category,t.notes].join(' ')).includes(pupilName)&&/fee|fees|tuition/i.test([t.description,t.category,t.notes].join(' ')));
   const covered=feeTx.reduce((sum,t)=>sum+Math.max(0,Number(t.amount||0)),0);feeTx.forEach(t=>{const idx=txRows.indexOf(t);if(idx>=0)matched.add(idx)});
   const residualDate=String(r.updated_at||r.created_at||isoToday()).slice(0,10);const residual=Math.max(0,Number(r.amount_paid||0)-covered);if(residual>0)add(r,'Income','School fees',residualDate,residual,'School fees — '+(r.full_name||'Pupil'),[],()=>false);
  });
  const hasPayrollMirror=payment=>{
   const worker=(workers||[]).find(w=>String(w.id)===String(payment.worker_id));
   const idx=txRows.findIndex((tx,i)=>!matched.has(i)&&window.gcPayrollLedgerMatchesTransaction(payment,worker,tx));
   if(idx>=0){matched.add(idx);return true}
   return false;
  };
  (payrollRecords||[]).filter(r=>String(r.payment_status||'').trim().toLowerCase()==='paid').forEach(r=>add(r,'Expense','Workers & Payroll',r.payment_date||r.pay_period,r.net_pay,'Paid payroll',[],hasPayrollMirror));
  const hasPayableMirror=payment=>{
   const payable=(payables||[]).find(p=>String(p.id)===String(payment.payable_id));
   const supplier=(suppliers||[]).find(s=>String(s.id)===String(payable?.supplier_id));
   const idx=txRows.findIndex((tx,i)=>!matched.has(i)&&window.gcPayableLedgerMatchesTransaction(payment,payable,supplier,tx));
   if(idx>=0){matched.add(idx);return true}
   return false;
  };
  (payablePayments||[]).forEach(r=>add(r,'Expense','Trade Payables',r.payment_date||r.created_at,r.amount,'Supplier / trade payable payment',[],hasPayableMirror));
  const sales=typeof gcShopSales!=='undefined'&&Array.isArray(gcShopSales)?gcShopSales:[];
  const creditPayments=typeof gcShopCustomerPayments!=='undefined'&&Array.isArray(gcShopCustomerPayments)?gcShopCustomerPayments:[];
  const completed=sales.filter(x=>String(x.status||'').toUpperCase()==='COMPLETED');
  const hasShopSaleMirror=(sale,amount=sale.amount_paid)=> {
   const idx=txRows.findIndex((tx,i)=>!matched.has(i)&&window.gcShopLedgerTransactionMatchesTransaction(sale,sale,tx,'sale',amount));
   if(idx>=0){matched.add(idx);return true}
   return false;
  };
  const hasShopCreditMirror=(payment,sale)=>{
   const idx=txRows.findIndex((tx,i)=>!matched.has(i)&&window.gcShopLedgerTransactionMatchesTransaction(payment,sale,tx,'credit-payment'));
   if(idx>=0){matched.add(idx);return true}
   return false;
  };
  const refunds=Array.isArray(window.gcShopRefunds)?window.gcShopRefunds:[];
  const hasShopRefundMirror=refund=>{
   const sale=sales.find(row=>String(row.id)===String(refund.sale_id));
   const idx=txRows.findIndex((tx,i)=>!matched.has(i)&&window.gcShopLedgerTransactionMatchesTransaction(refund,sale,tx,'refund'));
   if(idx>=0){matched.add(idx);return true}
   return false;
  };
  completed.forEach(s=>{
   const date=s.sale_date||s.created_at,method=String(s.payment_method||'').toLowerCase();
   if(method==='credit'){
    const related=creditPayments.filter(p=>String(p.sale_id)===String(s.id));
    if(related.length){related.forEach(p=>add(p,'Income','Shops',p.payment_date||p.created_at,p.amount,'Shop credit payment '+(s.receipt_number||s.id),[],row=>hasShopCreditMirror(row,s)));}
    else add(s,'Income','Shops',date,s.amount_paid,'Shop sale payment '+(s.receipt_number||s.id),[],row=>hasShopSaleMirror(row));
   }else{
    add(s,'Income','Shops',date,s.amount_paid,'Shop sale '+(s.receipt_number||s.id),[],row=>hasShopSaleMirror(row));
   }
  });
  refunds.forEach(r=>add(r,'Expense','Shops',r.refund_date||r.created_at,r.amount??r.refund_amount,'Shop refund '+(r.reference||r.sale_id||''),[],hasShopRefundMirror));
  // Credit sales with an initial deposit: amount_paid includes all instalments, while
  // linked payment rows normally contain only the later instalments. Include the
  // initial deposit separately so the cash/receivable split reconciles exactly.
  completed.filter(s=>String(s.payment_method||'').toLowerCase()==='credit').forEach(s=>{
   const related=creditPayments.filter(p=>String(p.sale_id)===String(s.id));
   const linkedTotal=related.reduce((sum,p)=>sum+Math.max(0,Number(p.amount||0)),0);
   const initialPaid=Math.max(0,Number(s.amount_paid||0)-linkedTotal);
   if(related.length&&initialPaid>0)add(s,'Income','Shops',s.sale_date||s.created_at,initialPaid,'Initial shop credit-sale payment '+(s.receipt_number||s.id),[],row=>hasShopSaleMirror(row,initialPaid));
  });
  if(typeof window.gcBuildWorkingCapitalMovements==='function'){
   try{out.push(...window.gcBuildWorkingCapitalMovements())}catch(error){console.error('Working-capital adjustments could not be built:',error);window.gcWorkingCapitalBuildError=error?.message||String(error)}
  }
  const clean=out.filter(r=>Number.isFinite(Number(r.amount))&&Number(r.amount)>0&&['income','expense'].includes(String(r.type||'').toLowerCase()));
  window.gcCompanyMovements=clean;
  window.dispatchEvent(new Event('gcCompanyMovementsUpdated'));
  return clean;
 }
 function companyTermRange(dateValue){const d=String(dateValue||isoToday());const y=Number(d.slice(0,4)),m=Number(d.slice(5,7));const startMonth=m<=4?1:m<=8?5:9,endMonth=startMonth+3;const lastDay=new Date(y,endMonth,0).getDate();return{from:`${y}-${String(startMonth).padStart(2,'0')}-01`,to:`${y}-${String(endMonth).padStart(2,'0')}-${String(lastDay).padStart(2,'0')}`}}
 function applyRange(){const period=$('gcDashPeriod')?.value||'all',now=isoToday();dashMode=period;if(period==='month'){dashFrom=now.slice(0,7)+'-01';dashTo=now}else if(period==='year'){dashFrom=now.slice(0,4)+'-01-01';dashTo=now}else if(period==='term'){const r=companyTermRange(now);dashFrom=r.from;dashTo=r.to;$('gcDashFrom').value=dashFrom;$('gcDashTo').value=dashTo}else if(period==='custom'){dashFrom=$('gcDashFrom').value||'';dashTo=$('gcDashTo').value||''}else{dashFrom='';dashTo=''}if(dashFrom&&dashTo&&dashFrom>dashTo){appAlert('The start date must be on or before the end date.');return}renderDashExtras()}
 function renderTermPerformance(allRows){
  const chart=$('gcDashTermChart'),netChart=$('gcDashTermNetChart'),yearSelect=$('gcDashTermYear');if(!chart||!netChart||!yearSelect)return;
  const valid=(Array.isArray(allRows)?allRows:[]).filter(r=>/^\d{4}-\d{2}-\d{2}/.test(String(r.date||''))&&Number(r.amount)>0&&['income','expense'].includes(String(r.type||'').toLowerCase()));
  const availableYears=[...new Set(valid.map(r=>Number(String(r.date).slice(0,4))).filter(Number.isFinite))].sort((a,b)=>b-a);
  const currentYear=Number(isoToday().slice(0,4));if(!availableYears.includes(currentYear))availableYears.unshift(currentYear);
  const previous=Number(yearSelect.value);yearSelect.innerHTML=availableYears.map(y=>`<option value="${y}">${y}</option>`).join('');
  const selected=availableYears.includes(previous)?previous:(availableYears.includes(currentYear)?currentYear:availableYears[0]);yearSelect.value=String(selected);
  const terms=[
   {key:1,label:'FINANCIAL TERM 1',period:'JANUARY – APRIL',start:1,end:4,positive:0,negative:0,count:0},
   {key:2,label:'FINANCIAL TERM 2',period:'MAY – AUGUST',start:5,end:8,positive:0,negative:0,count:0},
   {key:3,label:'FINANCIAL TERM 3',period:'SEPTEMBER – DECEMBER',start:9,end:12,positive:0,negative:0,count:0}
  ];
  valid.forEach(r=>{const date=String(r.date),y=Number(date.slice(0,4)),month=Number(date.slice(5,7));if(y!==selected||month<1||month>12)return;const term=terms[month<=4?0:month<=8?1:2];const amount=Number(r.amount)||0;if(String(r.type).toLowerCase()==='income')term.positive+=amount;else term.negative+=amount;term.count++});
  const max=Math.max(1,...terms.flatMap(t=>[t.positive,t.negative]));
  chart.innerHTML=terms.map(t=>{const pos=t.positive/max*100,neg=t.negative/max*100,net=t.positive-t.negative;return `<section class="gc-term-chart-group"><div class="gc-term-chart-title">${t.label}</div><div class="gc-term-chart-period">${t.period}</div><div class="gc-term-chart-plot"><div class="gc-term-chart-bar-wrap"><div class="gc-term-chart-bar gc-term-positive-bar" style="height:${pos}%;" title="Positives ${money(t.positive)}"></div></div><div class="gc-term-chart-bar-wrap"><div class="gc-term-chart-bar gc-term-negative-bar" style="height:${neg}%;" title="Negatives ${money(t.negative)}"></div></div></div><div class="gc-term-chart-series-values"><div><span><i class="gc-term-series-dot positive"></i>POSITIVES</span><strong>${money(t.positive)}</strong></div><div><span><i class="gc-term-series-dot negative"></i>NEGATIVES</span><strong>${money(t.negative)}</strong></div></div><div class="gc-term-chart-net"><span>NET POSITION</span><strong class="${net<0?'negative':'positive'}">${money(net)}</strong></div><div class="gc-term-chart-count">${t.count} RECORDED MOVEMENTS</div></section>`}).join('');
  const maxNet=Math.max(1,...terms.map(t=>Math.abs(t.positive-t.negative)));
  netChart.innerHTML=terms.map(t=>{const net=t.positive-t.negative,pct=Math.abs(net)/maxNet*50,side=net>=0?`left:50%;width:${pct}%`:`right:50%;width:${pct}%`;return `<div class="gc-term-net-row"><div class="gc-term-net-label"><strong>TERM ${t.key}</strong><span>${['JAN–APR','MAY–AUG','SEP–DEC'][t.key-1]}</span></div><div class="gc-term-net-track" role="img" aria-label="Financial Term ${t.key} net position ${money(net)}"><span class="gc-term-net-zero"></span><span class="gc-term-net-bar ${net<0?'negative':'positive'}" style="${side}"></span></div><strong class="gc-term-net-value ${net<0?'negative':'positive'}">${money(net)}</strong></div>`}).join('');
  const noData=terms.every(t=>t.count===0);if(noData){chart.insertAdjacentHTML('beforeend',`<div class="gc-term-chart-empty">No dated financial movements recorded for ${selected}.</div>`);netChart.setAttribute('aria-label',`No financial movements recorded for ${selected}`)}else{netChart.setAttribute('aria-label',`Net position by financial term for ${selected}`)}
 }

 function feeBalance(p){
  const grade=gradeFees.find(f=>String(f.grade_name||'').trim().toLowerCase()===String(p.class_name||'').trim().toLowerCase());
  return Math.max(0,Number(grade?.fee_amount||0)-Number(p.amount_paid||0));
 }
 function overdueRentPeriods(){
  const result=[];(tenants||[]).forEach(t=>rentalPeriods(t).filter(p=>p.balance>0&&p.dueDate<=isoToday()).forEach(p=>result.push({tenant:t,period:p})));
  return result;
 }
 function renderAttention(){
  const el=$('gcDashAttention');if(!el)return;const items=[];
  const wc=typeof window.gcGetWorkingCapitalSnapshot==='function'?window.gcGetWorkingCapitalSnapshot():null;
  const schoolDue=wc?Number(wc.schoolFees||0):(pupils||[]).reduce((sum,p)=>sum+feeBalance(p),0);
  const rentDue=wc?Number(wc.rentArrears||0):overdueRentPeriods().reduce((sum,x)=>sum+x.period.balance,0);
  const payableDue=wc?Number(wc.tradePayables||0)+Number(wc.supplierOpening||0):(payables||[]).reduce((sum,p)=>sum+Number(payableBalance(p)||0),0)+(suppliers||[]).reduce((sum,s)=>sum+Math.max(0,Number(s.opening_balance||0)),0);
  const shopDue=wc?Number(wc.shopCredit||0):(typeof gcShopSales!=='undefined'?gcShopSales:[]).filter(s=>String(s.status||'').toUpperCase()==='COMPLETED'&&String(s.payment_method||'').toLowerCase()==='credit').reduce((sum,s)=>sum+Math.max(0,Number(s.total||0)-Number(s.amount_paid||0)),0);
  const receivableDue=wc&&wc.tradeReceivables!==null?Number(wc.tradeReceivables||0):0;
  if(receivableDue>0)items.push(['TRADE RECEIVABLES','Outstanding customer invoices',money(receivableDue),'receivables']);
  if(schoolDue>0)items.push(['SCHOOL','Outstanding school fees',money(schoolDue),'pupils']);
  if(rentDue>0)items.push(['RENTALS','Overdue rental payments',money(rentDue),'rentals']);
  if(payableDue>0)items.push(['TRADE PAYABLES','Outstanding supplier invoices / trade payables',money(payableDue),'payables']);
  if(shopDue>0)items.push(['SHOPS','Unpaid shop credit sales',money(shopDue),'shops']);
  if(!items.length){el.innerHTML='<div class="gc-attention-empty">No outstanding arrears were found in the loaded records.</div>';return}
  el.innerHTML=items.map(([section,title,amount,target])=>`<div class="gc-attention-item"><span class="gc-att-icon">${section==='SCHOOL'?'S':section==='RENTALS'?'R':section==='TRADE PAYABLES'?'T':'SH'}</span><div><b>${title}</b><span>${amount} · ${section}</span></div><button type="button" class="soft small" data-gc-attend="${target}">View</button></div>`).join('');
  el.querySelectorAll('[data-gc-attend]').forEach(b=>b.onclick=()=>page(b.dataset.gcAttend));
 }
 function renderDashExtras(){
  const all=dashboardMovements(),rows=all.filter(r=>inRange(r.date));
  const income=rows.filter(r=>String(r.type).toLowerCase()==='income').reduce((sum,r)=>sum+Number(r.amount||0),0);
  const expenses=rows.filter(r=>String(r.type).toLowerCase()==='expense').reduce((sum,r)=>sum+Number(r.amount||0),0);
  if($('income'))$('income').textContent=money(income);
  if($('expenses'))$('expenses').textContent=money(expenses);
  if($('net'))$('net').textContent=money(income-expenses);
  if($('pupilCount'))$('pupilCount').textContent=String((pupils||[]).length);
  const unpaidPayroll=(payrollRecords||[]).filter(r=>!['paid','cancelled','void'].includes(String(r.payment_status||'').trim().toLowerCase())).reduce((sum,r)=>sum+Math.max(0,Number(r.net_pay||0)),0);
  if($('gcDashLeftToPay'))$('gcDashLeftToPay').textContent=money(unpaidPayroll);
  const wc=typeof window.gcGetWorkingCapitalSnapshot==='function'?window.gcGetWorkingCapitalSnapshot():null;
  const schoolOutstanding=wc?Number(wc.schoolFees||0):(pupils||[]).reduce((sum,p)=>sum+feeBalance(p),0);
  const rentOutstanding=wc?Number(wc.rentArrears||0):overdueRentPeriods().reduce((sum,x)=>sum+x.period.balance,0);
  if($('gcDashOutstanding'))$('gcDashOutstanding').textContent=money(schoolOutstanding);
  if($('gcDashRentOutstanding'))$('gcDashRentOutstanding').textContent=money(rentOutstanding);
  const areaKey=v=>String(v||'').trim().toLowerCase().replace(/&/g,' and ').replace(/[^a-z0-9]+/g,' ').trim().replace(/\s+/g,' ');
  const inArea=(type,areas)=>{const wanted=new Set(areas.map(areaKey));return rows.filter(r=>String(r.type).toLowerCase()===type&&wanted.has(areaKey(r.area))).reduce((sum,r)=>sum+Number(r.amount||0),0)};
  const schoolReceived=inArea('income',['school','school fees','tests','school requirements']);
  const nonExpenseAreas=new Set(['payroll','workers payroll','workers and payroll','trade payables','payables','supplier','suppliers'].map(areaKey));
  const expensePaid=rows.filter(r=>String(r.type).toLowerCase()==='expense'&&!nonExpenseAreas.has(areaKey(r.area))&&!areaKey(r.area).startsWith('working capital ')).reduce((sum,r)=>sum+Number(r.amount||0),0);
  const payrollPaid=inArea('expense',['payroll','workers payroll','workers and payroll']);
  const rentalReceived=inArea('income',['rent','rentals']);
  const supplierOutstanding=wc?Number(wc.tradePayables||0)+Number(wc.supplierOpening||0):(payables||[]).reduce((sum,p)=>sum+Number(payableBalance(p)||0),0)+(suppliers||[]).reduce((sum,s)=>sum+Math.max(0,Number(s.opening_balance||0)),0);
  const supplierPaid=inArea('expense',['trade payables','payables','supplier','suppliers']);
  const shopReceived=inArea('income',['shop','shops']);
  const receivablesOutstanding=wc&&wc.tradeReceivables!==null?Number(wc.tradeReceivables||0):0;
  const areas=[['SCHOOL & REQUIREMENTS · RECEIVED',schoolReceived,''],['OTHER EXPENSES & STOCK COSTS',expensePaid,'Excludes accrued liabilities'],['WORKERS & PAYROLL · PAID',payrollPaid,'OUTSTANDING: '+money(wc?.approvedPayroll||0)],['RENTALS · RECEIVED',rentalReceived,'OUTSTANDING: '+money(wc?.rentArrears||rentOutstanding)],['TRADE RECEIVABLES · OUTSTANDING',receivablesOutstanding,'Unpaid customer invoices · not cash'],['TRADE PAYABLES · PAID',supplierPaid,'OUTSTANDING: '+money(supplierOutstanding)],['SHOPS · RECEIVED',shopReceived,'CREDIT OUTSTANDING: '+money(wc?.shopCredit||0)]];
  if($('areas'))$('areas').innerHTML=areas.map(([name,value,detail])=>`<div class="total-area"><span>${name}</span><b>${money(value)}</b>${detail?`<small class="gc-total-detail">${detail}</small>`:''}</div>`).join('');
  renderTermPerformance(all);
  renderAttention();
 }
 window.gcRefreshDashboardFinancials=renderDashExtras;
 document.addEventListener('DOMContentLoaded',()=>{if(!$('gcDashPeriod'))return;$('gcDashFrom').value='';$('gcDashTo').value='';$('gcDashPeriod').value='all';$('gcDashPeriod').addEventListener('change',()=>{const period=$('gcDashPeriod').value,custom=period==='custom';$('gcDashFrom').disabled=$('gcDashTo').disabled=!custom;if(period==='term')applyRange();else if(!custom)applyRange()});$('gcDashApply').addEventListener('click',applyRange);$('gcDashTermYear')?.addEventListener('change',()=>renderTermPerformance(dashboardMovements()));$('gcDashFrom').disabled=$('gcDashTo').disabled=true;document.addEventListener('click',e=>{const b=e.target.closest('[data-gc-attend]');if(b)page(b.dataset.gcAttend)});const oldRender=window.render;if(typeof oldRender==='function'){window.render=function(...args){const result=oldRender.apply(this,args);renderDashExtras();return result}}const oldLoad=window.loadRecords;if(typeof oldLoad==='function'){window.loadRecords=async function(...args){const result=await oldLoad.apply(this,args);renderDashExtras();return result}}});
 // Functions are also called after login/page transitions; safe no-op until data exists.
 const wait=()=>{if($('gcDashTermChart'))renderDashExtras()};setTimeout(wait,0);
})();
;
/* GC bundle script 04: gc-company-report-enhancements-script */
(()=>{
 const $=id=>document.getElementById(id);
 const escv=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const dateOk=(d,from,to)=>(!from||String(d||'')>=from)&&(!to||String(d||'')<=to);
 const rowsFor=()=>{const q=($('gcReportSearch')?.value||'').trim(),area=$('gcReportArea')?.value||'',kind=$('gcReportType')?.value||'',from=$('from')?.value||'',to=$('to')?.value||'';return (typeof transactions!=='undefined'&&Array.isArray(transactions)?transactions:[]).filter(t=>dateOk(t.date,from,to)&&(!area||t.area===area)&&(!kind||String(t.type).toLowerCase()===kind.toLowerCase())&&(!q||gcSearchMatches([t.description,t.category,t.notes,t.area,t.type,t.method,t.expense_frequency,t.date,t.amount],q)))};
 const csvCell=v=>'"'+String(v??'').replace(/"/g,'""')+'"';
 function download(name,rows){const csv=rows.map(r=>r.map(csvCell).join(',')).join('\r\n'),a=document.createElement('a'),u=URL.createObjectURL(new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8'}));a.href=u;a.download=name;void 0;setTimeout(()=>URL.revokeObjectURL(u),1000)}
 function render(){if(!$('gcReportDetailRows'))return;const companyRows=Array.isArray(window.gcCompanyMovements)?window.gcCompanyMovements:[];const fromCompany=$('from')?.value||'',toCompany=$('to')?.value||'';const companyPeriod=companyRows.filter(r=>dateOk(r.date,fromCompany,toCompany));const companyPos=companyPeriod.filter(r=>String(r.type).toLowerCase()==='income').reduce((a,r)=>a+Number(r.amount||0),0),companyNeg=companyPeriod.filter(r=>String(r.type).toLowerCase()==='expense').reduce((a,r)=>a+Number(r.amount||0),0);if($('gcCompanyReportPositives'))$('gcCompanyReportPositives').textContent=money(companyPos);if($('gcCompanyReportNegatives'))$('gcCompanyReportNegatives').textContent=money(companyNeg);if($('gcCompanyReportNet'))$('gcCompanyReportNet').textContent=money(companyPos-companyNeg);const adjustments=companyPeriod.filter(r=>r.workingCapitalAdjustment||r.shopCostAdjustment||r.requirementReceiptWithoutChannel||r.pettyCashExpense);if($('gcCompanyAdjustmentRows'))$('gcCompanyAdjustmentRows').innerHTML=typeof tbl==='function'?tbl([['Date','Area','Description','Type','Amount'],...adjustments.slice().sort((a,b)=>String(b.date).localeCompare(String(a.date))).map(r=>[escv(r.date),escv(r.area),escv(r.description),escv(r.type),money(r.amount)])],'No working-capital or non-ledger adjustments in this date range.'):'No adjustment detail available.';const rows=rowsFor();const reportTotal=(typeof transactions!=='undefined'&&Array.isArray(transactions)?transactions:[]).filter(t=>dateOk(t.date,$('from')?.value||'',$('to')?.value||'')&&(!$('gcReportArea')?.value||t.area===$('gcReportArea').value)&&(!$('gcReportType')?.value||String(t.type).toLowerCase()===$('gcReportType').value.toLowerCase())).length;gcSetSearchFeedback('gcReportSearch',$('gcReportSearch')?.value||'',rows.length,reportTotal,'transactions');const inc=rows.filter(t=>String(t.type).toLowerCase()==='income').reduce((a,t)=>a+Number(t.amount||0),0),out=rows.filter(t=>String(t.type).toLowerCase()==='expense').reduce((a,t)=>a+Number(t.amount||0),0);$('gcReportDetailCount').textContent=rows.length;$('gcReportDetailIncome').textContent=money(inc);$('gcReportDetailExpenses').textContent=money(out);$('gcReportDetailNet').textContent=money(inc-out);$('gcReportDetailRows').innerHTML=typeof tbl==='function'?tbl([['Date','Area','Category','Description','Type','Amount','Method','Frequency'],...rows.slice().sort((a,b)=>String(b.date).localeCompare(String(a.date))).map(t=>[escv(t.date),escv(t.area),escv(t.category||''),escv(t.description||''),escv(t.type),money(t.amount),escv(t.method||''),escv(t.expense_frequency||'One-time')])],'No transactions match these filters.'):'';
 const categories={};rows.filter(t=>String(t.type).toLowerCase()==='expense').forEach(t=>{const k=t.category||t.area||'Uncategorised';categories[k]=(categories[k]||0)+Number(t.amount||0)});const catRows=Object.entries(categories).sort((a,b)=>b[1]-a[1]);$('gcReportCategoryRows').innerHTML=typeof tbl==='function'?tbl([['Expense category','Total'],...catRows.map(([k,v])=>[escv(k),money(v)])],'No expenses in this period.'):'';
 }
 function mount(){const page=$('page-reports');if(!page||$('gcReportTools'))return;const panel=document.createElement('section');panel.className='gc-report-tools';panel.id='gcReportTools';panel.innerHTML=`<h3>Company transaction analysis</h3><p class="hint">Filter company transactions, inspect category totals and export the underlying records. The company totals above include receipts and payments from all connected sections. The filtered detail below shows ordinary transaction records only.</p><div class="gc-report-filters"><div><label for="gcReportSearch">Search records</label><input id="gcReportSearch" placeholder="Description, category, reference…"></div><div><label for="gcReportArea">Business area</label><select id="gcReportArea"><option value="">All areas</option><option>School</option><option>Shop</option><option>Rentals</option><option>Company</option></select></div><div><label for="gcReportType">Transaction type</label><select id="gcReportType"><option value="">Income and expenses</option><option value="Income">Income</option><option value="Expense">Expense</option></select></div><div><label>Matching records</label><div class="statvalue" id="gcReportDetailCount">0</div></div></div><div class="cards" style="margin-top:12px"><div class="card"><div class="statlabel">FILTERED INCOME</div><div class="statvalue" id="gcReportDetailIncome">K0.00</div></div><div class="card"><div class="statlabel">FILTERED EXPENSES</div><div class="statvalue" id="gcReportDetailExpenses">K0.00</div></div><div class="card"><div class="statlabel">FILTERED NET</div><div class="statvalue" id="gcReportDetailNet">K0.00</div></div></div><div class="gc-report-actions"><span id="gcReportExport" data-gc-csv-removed="true" hidden></span><button type="button" class="soft" id="gcReportPrint">Print reports</button><button type="button" class="soft" id="gcReportReset">Clear filters</button></div><div class="gc-report-breakdown"><div class="panel"><h3>Expense category breakdown</h3><div class="tablewrap" id="gcReportCategoryRows"></div></div><div class="panel"><h3>Filtered transaction details</h3><div class="tablewrap" id="gcReportDetailRows"></div></div></div>`;
 const company=document.createElement('section');company.className='gc-report-tools';company.id='gcCompanyTotalsReport';company.innerHTML='<h3>COMPANY TOTAL POSITIVES &amp; NEGATIVES</h3><p class="hint">Accrual-adjusted company totals: recorded cash movements plus changes in trade, school, rental and shop receivables and supplier/payroll liabilities. Shop cost of goods sold and stock losses are included. Bank, Cash and mobile-money balances remain cash-only.</p><div class="cards"><div class="card"><div class="statlabel">TOTAL POSITIVES</div><div class="statvalue" id="gcCompanyReportPositives">K0.00</div></div><div class="card"><div class="statlabel">TOTAL NEGATIVES</div><div class="statvalue" id="gcCompanyReportNegatives">K0.00</div></div><div class="card"><div class="statlabel">NET COMPANY POSITION</div><div class="statvalue" id="gcCompanyReportNet">K0.00</div></div></div><div class="gc-report-actions"><span id="gcCompanyMovementsExport" data-gc-csv-removed="true" hidden></span></div><h4>Working-capital and non-ledger adjustments in this date range</h4><div class="tablewrap" id="gcCompanyAdjustmentRows"></div>';const anchor=page.querySelector('#reportRows')?.closest('.panel');if(anchor){anchor.insertAdjacentElement('afterend',company);company.insertAdjacentElement('afterend',panel)}else{page.appendChild(company);page.appendChild(panel)}
 ['gcReportSearch','gcReportArea','gcReportType','from','to'].forEach(id=>$(id)?.addEventListener(id==='gcReportSearch'?'input':'change',render));$('gcCompanyMovementsExport').onclick=()=>{const rows=Array.isArray(window.gcCompanyMovements)?window.gcCompanyMovements.filter(r=>dateOk(r.date,$('from')?.value||'',$('to')?.value||'')):[];download('grateful-collective-accrual-adjusted-company-movements.csv',[['Date','Area','Description','Type','Amount','Movement class'],...rows.map(r=>[r.date,r.area,r.description,r.type,r.amount,r.workingCapitalAdjustment?'Working-capital adjustment':r.shopCostAdjustment?'Stock cost / loss':r.pettyCashExpense?'Petty cash expense':r.requirementReceiptWithoutChannel?'Requirement receipt (no receipt date/channel in source)':'Cash / ledger movement'])]);};$('gcReportExport').onclick=()=>{const rows=rowsFor();download('grateful-collective-filtered-transactions.csv',[['Date','Area','Category','Description','Type','Amount','Method','Frequency','Notes'],...rows.map(t=>[t.date,t.area,t.category,t.description,t.type,t.amount,t.method,t.expense_frequency||'One-time',t.notes])])};$('gcReportPrint').onclick=()=>window.print();$('gcReportReset').onclick=()=>{['gcReportSearch','gcReportArea','gcReportType','from','to'].forEach(id=>{if($(id))$(id).value=''});render()};render();}
 const oldPage=window.page;if(typeof oldPage==='function'&&!oldPage.__gcReportEnh){const wrapped=async function(...args){const r=await oldPage.apply(this,args);if(args[0]==='reports'){mount();render()}return r};wrapped.__gcReportEnh=true;window.page=wrapped;}
 document.addEventListener('input',e=>{if(e.target?.id==='gcReportSearch')render()});document.addEventListener('change',e=>{if(['gcReportArea','gcReportType','from','to'].includes(e.target?.id))render()});window.addEventListener('gcCompanyMovementsUpdated',()=>{if($('gcReportTools'))render()});
 const obs=new MutationObserver(()=>{if(!$('gcReportTools'))mount()});obs.observe(document.body,{childList:true,subtree:true});
})();
;
/* GC bundle script 05: gc-expenses-upgrade */
/* GC Expenses management: approvals, budgets, recurring templates, petty cash and reports. */
(()=>{
 const $=id=>document.getElementById(id);
 const escv=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 let rows=[],recurring=[],petty=[],budgets=[];window.gcExpenseManagementRows=[];window.gcPettyCashRows=[];window.gcPettyCashLoaded=false;const areas=['School','TUCK SHOP','SALOON','GROCERY','Rentals','Administration'];
 const cats=['Utilities','Rent','Stock / supplies','Salaries / wages','Transport','Repairs / maintenance','Stationery','Teaching materials','Cleaning supplies','Equipment','Internet / phone','Insurance','Other'];
 const opts=(arr,all=false)=>`${all?'<option value="">All areas</option>':''}`+arr.map(x=>`<option value="${escv(x)}">${escv(areaName(x))}</option>`).join('');
 const areaName=x=>x==='TUCK SHOP'?'GROCERY STORE':x;
 const today=()=>new Date().toISOString().slice(0,10);const month=()=>today().slice(0,7)+'-01';
 const safeMoney=n=>money(Number(n||0));
 function csv(name,headers,data){const out=[headers,...data].map(r=>r.map(v=>'"'+String(v??'').replace(/"/g,'""')+'"').join(',')).join('\r\n');const u=URL.createObjectURL(new Blob(['\ufeff'+out],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=u;a.download=name;void 0;setTimeout(()=>URL.revokeObjectURL(u),1000)}
 function mount(){const root=$('page-transactions');if(!root||$('gcExpensesWorkspace'))return;const s=document.createElement('section');s.id='gcExpensesWorkspace';s.innerHTML=`<style>
 #gcExpensesWorkspace{color:var(--text,#123)}#gcExpensesWorkspace .gc-exp-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin:12px 0 16px}#gcExpensesWorkspace .gc-exp-tabs{display:flex;gap:7px;flex-wrap:wrap;margin:10px 0 14px}#gcExpensesWorkspace .gc-exp-tabs button{background:#edf5ff;border:1px solid #c7def8;color:#084477;border-radius:9px;padding:9px 12px;font-weight:700}#gcExpensesWorkspace .gc-exp-tabs button.active{background:#126ac2;color:#fff}#gcExpensesWorkspace .gc-exp-pane{display:none}#gcExpensesWorkspace .gc-exp-pane.active{display:block}#gcExpensesWorkspace .gc-exp-note{font-size:12px;color:var(--muted,#68798b)}#gcExpensesWorkspace .gc-exp-kpi{border:1px solid var(--line,#d9e5f2);border-radius:12px;padding:14px;background:linear-gradient(145deg,#fff,#f2f8ff);min-width:0}#gcExpensesWorkspace .gc-exp-kpi span{font-size:11px;color:#42617f;font-weight:800;letter-spacing:.04em}#gcExpensesWorkspace .gc-exp-kpi strong{display:block;font-size:20px;color:#0c4d8a;margin-top:7px;overflow-wrap:anywhere}#gcExpensesWorkspace .gc-exp-form{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}#gcExpensesWorkspace .gc-exp-form>div{min-width:0}#gcExpensesWorkspace .gc-exp-form label{display:block;font-size:12px;font-weight:700;margin-bottom:5px}#gcExpensesWorkspace .gc-exp-form input,#gcExpensesWorkspace .gc-exp-form select,#gcExpensesWorkspace .gc-exp-form textarea{width:100%;min-width:0}#gcExpensesWorkspace .gc-span-2{grid-column:span 2}#gcExpensesWorkspace .gc-span-3{grid-column:1/-1}#gcExpensesWorkspace .gc-exp-tools{display:flex;gap:8px;flex-wrap:wrap;margin:12px 0}#gcExpensesWorkspace .gc-exp-tools>*{flex:1;min-width:140px}#gcExpensesWorkspace .gc-status{display:inline-block;border-radius:20px;padding:3px 8px;background:#edf5ff;color:#084477;font-size:11px;font-weight:800}#gcExpensesWorkspace .gc-status.Paid,#gcExpensesWorkspace .gc-status.Approved{background:#e8f7ed;color:#176638}#gcExpensesWorkspace .gc-status.Rejected{background:#fff0f0;color:#a12323}#gcExpensesWorkspace .gc-status.Pending{background:#fff5df;color:#855200}@media(max-width:760px){#gcExpensesWorkspace .gc-exp-grid{grid-template-columns:repeat(2,minmax(0,1fr))}#gcExpensesWorkspace .gc-exp-form{grid-template-columns:repeat(2,minmax(0,1fr))}#gcExpensesWorkspace .gc-span-3{grid-column:1/-1}}@media(max-width:420px){#gcExpensesWorkspace .gc-exp-form{grid-template-columns:1fr}#gcExpensesWorkspace .gc-span-2,#gcExpensesWorkspace .gc-span-3{grid-column:auto}}
 </style><div class="panel"><div class="gc-panel-heading"><div><h3>Expenses management centre</h3><p class="gc-exp-note">Company-wide expense register. Items remain pending until approved; approved items post to company transactions once, and only paid items count as paid cash outflow.</p></div><button type="button" class="soft" id="gcExpenseRefresh">Refresh</button></div><div class="gc-exp-grid"><div class="gc-exp-kpi"><span>THIS MONTH · APPROVED</span><strong id="gcExpMonth">K0.00</strong></div><div class="gc-exp-kpi"><span>PENDING APPROVAL</span><strong id="gcExpPending">K0.00</strong></div><div class="gc-exp-kpi"><span>OVERDUE / UNPAID</span><strong id="gcExpOverdue">K0.00</strong></div><div class="gc-exp-kpi"><span>PAID THIS MONTH</span><strong id="gcExpPaid">K0.00</strong></div></div><div class="gc-exp-note" style="padding:10px 12px;background:#edf5ff;border-radius:10px;margin-bottom:14px;color:#124879">Connected company modules: <button type="button" class="soft small" id="gcExpGoPayables">Open Trade Payables</button> <button type="button" class="soft small" id="gcExpGoPayroll">Open Workers &amp; Payroll</button><br>Supplier invoices should be managed in Trade Payables, and payroll in Workers &amp; Payroll. Avoid entering the same invoice or payroll run again here to prevent double counting.</div><div class="gc-exp-tabs"><button type="button" class="active" data-exp-tab="register">Expense register</button><button type="button" data-exp-tab="recurring">Recurring</button><button type="button" data-exp-tab="petty">Petty cash</button><button type="button" data-exp-tab="budgets">Budgets</button><button type="button" data-exp-tab="reports">Reports</button></div>
 <div class="gc-exp-pane active" id="gcExpPane-register"><h3>Record company expense</h3><form id="gcExpenseForm"><div class="gc-exp-form"><div><label>Date</label><input id="gcExpDate" type="date" required></div><div><label>Business area</label><select id="gcExpArea">${opts(areas)}</select></div><div><label>Category</label><select id="gcExpCategory">${opts(cats)}</select></div><div class="gc-span-2"><label>Description</label><input id="gcExpDescription" required maxlength="220" placeholder="What was purchased or paid for?"></div><div><label>Amount (ZMW)</label><input id="gcExpAmount" type="number" min="0.01" step=".01" required></div><div><label>Supplier / payee</label><input id="gcExpSupplier" maxlength="160"></div><div><label>Invoice / receipt reference</label><input id="gcExpInvoice" maxlength="100" placeholder="Optional, but helps prevent duplicates"></div><div><label>Payment method</label><select id="gcExpMethod"><option>Cash</option><option>Bank</option><option>Airtel Money</option><option>MTN MoMo</option><option>Cheque</option><option>Other</option></select></div><div><label>Due date</label><input id="gcExpDue" type="date"></div><div><label>Frequency (classification only)</label><select id="gcExpFrequency"><option value="">One-time</option><option>Daily</option><option>Weekly</option><option>Monthly</option><option>Yearly</option></select></div><div class="gc-span-3 gc-exp-note">This form records one expense only. To schedule future entries, create a template in the Recurring tab.</div><div><label>Payment plan (tracking only)</label><select id="gcExpAutoPay"><option value="false">Manual payment</option><option value="true">Automatic payment planned — not executed</option></select></div><div class="gc-span-3"><label>Notes</label><textarea id="gcExpNotes" rows="2" maxlength="1000"></textarea></div><div class="gc-span-2"><label>Receipt / invoice file (PDF, JPG, PNG, WebP; max 10 MB)</label><input id="gcExpFile" type="file" accept="application/pdf,image/jpeg,image/png,image/webp"></div></div><div class="actions"><button class="primary">Save as pending for approval</button></div></form><div class="gc-exp-tools"><input id="gcExpSearch" placeholder="Search description, supplier or reference"><select id="gcExpFilterArea">${opts(areas,true)}</select><select id="gcExpFilterStatus"><option value="">All statuses</option><option>Pending</option><option>Approved</option><option>Rejected</option><option>Paid</option></select><span id="gcExpExport" data-gc-csv-removed="true" hidden></span><button type="button" class="soft" id="gcExpPrint">Print</button></div><div class="tablewrap" id="gcExpRows"></div></div>
 <div class="gc-exp-pane" id="gcExpPane-recurring"><h3>Recurring expense templates</h3><p class="gc-exp-note">Active templates create pending expense entries on their scheduled dates. This does not move money. Each generated expense must be reviewed, approved and then manually marked as paid.</p><form id="gcRecurringForm"><div class="gc-exp-form"><div><label>Business area</label><select id="gcRecArea">${opts(areas)}</select></div><div><label>Category</label><select id="gcRecCategory">${opts(cats)}</select></div><div><label>Description</label><input id="gcRecDescription" required></div><div><label>Amount (ZMW)</label><input id="gcRecAmount" type="number" min=".01" step=".01" required></div><div><label>Supplier</label><input id="gcRecSupplier"></div><div><label>Frequency</label><select id="gcRecFrequency"><option>Daily</option><option>Weekly</option><option selected>Monthly</option><option>Quarterly</option><option>Yearly</option></select></div><div><label>Next due date</label><input id="gcRecNext" type="date" required></div><div><label>End date (optional)</label><input id="gcRecEnd" type="date"></div><div><label>Payment plan (tracking only)</label><select id="gcRecAutoPay"><option value="false">Manual payment after approval</option><option value="true">Automatic payment planned — not executed</option></select></div><div><label>Payment method</label><select id="gcRecMethod"><option>Cash</option><option>Bank</option><option>Airtel Money</option><option>MTN MoMo</option><option>Other</option></select></div><div><label>Notes</label><input id="gcRecNotes"></div></div><div class="actions"><button class="primary">Save recurring template</button><button type="button" class="soft" id="gcRecGenerate">Generate due items</button></div></form><div class="tablewrap" id="gcRecRows"></div></div>
 <div class="gc-exp-pane" id="gcExpPane-petty"><h3>Petty cash book</h3><p class="gc-exp-note">Record opening cash, top-ups, expenses and adjustments. Expense entries reduce the petty cash balance.</p><form id="gcPettyForm"><div class="gc-exp-form"><div><label>Date</label><input id="gcPettyDate" type="date" required></div><div><label>Entry type</label><select id="gcPettyType"><option>Opening balance</option><option>Cash added</option><option>Expense</option><option>Adjustment</option></select></div><div><label>Business area</label><select id="gcPettyArea">${opts(areas)}</select></div><div class="gc-span-2"><label>Description</label><input id="gcPettyDescription" required></div><div><label>Amount (ZMW)</label><input id="gcPettyAmount" type="number" min=".01" step=".01" required></div><div class="gc-span-2"><label>Reference</label><input id="gcPettyReference"></div></div><div class="actions"><button class="primary">Add petty cash entry</button></div></form><div class="gc-exp-grid"><div class="gc-exp-kpi"><span>RUNNING PETTY CASH BALANCE</span><strong id="gcPettyBalance">K0.00</strong></div></div><div class="tablewrap" id="gcPettyRows"></div></div>
 <div class="gc-exp-pane" id="gcExpPane-budgets"><h3>Department budgets</h3><form id="gcBudgetForm"><div class="gc-exp-form"><div><label>Business area</label><select id="gcBudgetArea">${opts(areas)}</select></div><div><label>Category</label><select id="gcBudgetCategory"><option>All categories</option>${opts(cats)}</select></div><div><label>Budget month</label><input id="gcBudgetMonth" type="month" required></div><div><label>Budget amount (ZMW)</label><input id="gcBudgetAmount" type="number" min="0" step=".01" required></div></div><div class="actions"><button class="primary">Save budget</button></div></form><div class="tablewrap" id="gcBudgetRows"></div></div>
 <div class="gc-exp-pane" id="gcExpPane-reports"><h3>Expense analysis</h3><div class="gc-exp-tools"><label>From <input id="gcExpFrom" type="date"></label><label>To <input id="gcExpTo" type="date"></label><select id="gcExpReportArea">${opts(areas,true)}</select><button type="button" class="primary" id="gcExpReportRun">Run report</button></div><div class="cards"><div class="card"><div class="statlabel">APPROVED EXPENSES</div><div class="statvalue" id="gcExpReportTotal">K0.00</div></div><div class="card"><div class="statlabel">RECORDS</div><div class="statvalue" id="gcExpReportCount">0</div></div></div><div class="tablewrap" id="gcExpReportRows"></div></div>
 </div></div>`;root.appendChild(s);
 s.querySelectorAll('[data-exp-tab]').forEach(b=>b.onclick=()=>{s.querySelectorAll('[data-exp-tab]').forEach(x=>x.classList.toggle('active',x===b));s.querySelectorAll('.gc-exp-pane').forEach(p=>p.classList.toggle('active',p.id==='gcExpPane-'+b.dataset.expTab))});
 $('gcExpDate').value=today();$('gcPettyDate').value=today();$('gcRecNext').value=today();$('gcBudgetMonth').value=month().slice(0,7);$('gcExpFrom').value=month();$('gcExpTo').value=today();
 $('gcExpenseForm').onsubmit=async e=>{
 e.preventDefault();const form=e.currentTarget;if(form.dataset.saving==='true')return;
 if(userRole!=='administrator')return appAlert('Only an administrator can submit company expenses for approval.');
 form.dataset.saving='true';const button=form.querySelector('button[type=submit],button:not([type])');if(button){button.disabled=true;button.dataset.oldText=button.textContent;button.textContent='Saving expense…'}
 let saved=false,attachment_path=form.dataset.gcPendingAttachmentPath||null;
 const expenseId=form.dataset.gcPendingExpenseId||(crypto.randomUUID?crypto.randomUUID():(()=>{const bytes=new Uint8Array(16);crypto.getRandomValues(bytes);bytes[6]=(bytes[6]&15)|64;bytes[8]=(bytes[8]&63)|128;const h=[...bytes].map(v=>v.toString(16).padStart(2,'0')).join('');return h.slice(0,8)+'-'+h.slice(8,12)+'-'+h.slice(12,16)+'-'+h.slice(16,20)+'-'+h.slice(20)})());
 form.dataset.gcPendingExpenseId=expenseId;
 try{
  if(!user?.id||!sb)throw new Error('Your session has expired. Sign in again.');
  const amount=Number($('gcExpAmount').value),ref=$('gcExpInvoice').value.trim();
  if(!Number.isFinite(amount)||amount<=0||Math.round(amount*100)!==amount*100)throw new Error('Enter an amount greater than zero with no more than two decimal places.');
  if(ref&&rows.some(r=>String(r.invoice_reference||'').trim().toLowerCase()===ref.toLowerCase()))throw new Error('That invoice/receipt reference already exists. Check the existing record before adding it again.');
  const file=$('gcExpFile').files[0],allowedTypes=['image/jpeg','image/png','image/webp','application/pdf'];
  if(file&&file.size>10*1024*1024)throw new Error('Attachment exceeds 10 MB.');
  if(file&&!allowedTypes.includes(file.type))throw new Error('Use a JPG, PNG, WEBP or PDF attachment.');
  if(file&&!attachment_path){
   const ext=(file.name.split('.').pop()||'file').toLowerCase(),path=`${user.id}/${expenseId}-${crypto.randomUUID?crypto.randomUUID():Date.now()}.${ext}`;
   const up=await sb.storage.from('gc-expense-attachments').upload(path,file,{contentType:file.type,upsert:false});
   if(up.error)throw new Error('Receipt upload failed. Check the expense migration and storage permissions. '+up.error.message);
   attachment_path=path;form.dataset.gcPendingAttachmentPath=path;
  }
  const payload={id:expenseId,user_id:user.id,expense_date:$('gcExpDate').value,business_area:$('gcExpArea').value,category:$('gcExpCategory').value,description:$('gcExpDescription').value.trim(),amount,supplier:$('gcExpSupplier').value.trim()||null,invoice_reference:ref||null,payment_method:$('gcExpMethod').value,due_date:$('gcExpDue').value||null,frequency:$('gcExpFrequency').value||'One-time',auto_pay:$('gcExpAutoPay').value==='true',status:'Pending',notes:$('gcExpNotes').value.trim()||null,attachment_path};
  const result=await sb.from('gc_expense_management').insert(payload).select('id').maybeSingle();
  if(result.error){
   const check=await sb.from('gc_expense_management').select('id').eq('id',expenseId).eq('user_id',user.id).maybeSingle();
   if(check.error)throw new Error('Expense save outcome is uncertain. Do not submit a new expense; retry this form or check the register. Original error: '+result.error.message+'; confirmation error: '+check.error.message);
   if(!check.data?.id)throw new Error('Expense was not confirmed: '+result.error.message);
  }else if(!result.data?.id){
   const check=await sb.from('gc_expense_management').select('id').eq('id',expenseId).eq('user_id',user.id).maybeSingle();
   if(check.error||!check.data?.id)throw new Error('Supabase did not confirm the expense. Check the register before trying again. '+(check.error?.message||''));
  }
  saved=true;form.reset();form.dataset.gcPendingExpenseId='';form.dataset.gcPendingAttachmentPath='';$('gcExpDate').value=today();
  try{await refresh();toast('Expense saved as pending approval')}
  catch(refreshError){appAlert('Expense was saved, but the register could not refresh. Do not submit it again; refresh the page. '+(refreshError?.message||''))}
 }catch(error){appAlert(saved?'Expense was saved, but the register could not refresh. Do not submit it again; refresh the page.':'Expense could not be saved or confirmed: '+(error?.message||String(error)))}
 finally{form.dataset.saving='false';if(button){button.disabled=false;button.textContent=button.dataset.oldText||'Submit expense'}}
};
  function gcParseIsoDateV150(value){const m=String(value||'').match(/^(\d{4})-(\d{2})-(\d{2})$/);if(!m)return null;try{const d=new Date(Date.UTC(Number(m[1]),Number(m[2])-1,Number(m[3])));return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===value?d:null}catch(_){return null}}
  function gcTodayZambiaV150(){const parts=new Intl.DateTimeFormat('en',{timeZone:'Africa/Lusaka',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());const values=Object.fromEntries(parts.map(part=>[part.type,part.value]));return `${values.year}-${values.month}-${values.day}`}
  function gcIsoDateV150(d){return `${d.getUTCFullYear()}-${String(d.getUTCMonth()+1).padStart(2,'0')}-${String(d.getUTCDate()).padStart(2,'0')}`}
  function gcNextRecurringDateV150(frequency,currentDue,anchorDate){
  const current=gcParseIsoDateV150(currentDue);if(!current)return null;
  const next=new Date(current.getTime());
  if(frequency==='Daily')next.setUTCDate(next.getUTCDate()+1);
  else if(frequency==='Weekly')next.setUTCDate(next.getUTCDate()+7);
  else if(['Monthly','Quarterly','Yearly'].includes(frequency)){
   const anchor=gcParseIsoDateV150(anchorDate);if(!anchor)return null;
   let year,month;
   if(frequency==='Yearly'){year=current.getUTCFullYear()+1;month=anchor.getUTCMonth();}
   else{
    const increment=frequency==='Quarterly'?3:1,total=current.getUTCFullYear()*12+current.getUTCMonth()+increment;
    year=Math.floor(total/12);month=total%12;
   }
   const lastDay=new Date(Date.UTC(year,month+1,0)).getUTCDate();
   next.setUTCFullYear(year,month,Math.min(anchor.getUTCDate(),lastDay));
  }else return null;
  return gcIsoDateV150(next);
 }
  function gcMissingAnchorColumnV150(error){const code=String(error?.code||'');const message=String(error?.message||'');return code==='PGRST204'||code==='42703'||/recurrence_anchor_date.*(does not exist|schema cache|column)/i.test(message)}
  $('gcRecurringForm').onsubmit=async e=>{
 e.preventDefault();const form=e.currentTarget;if(form.dataset.saving==='true')return;form.dataset.saving='true';
 const button=form.querySelector('button[type=submit],button:not([type])');if(button){button.disabled=true;button.dataset.oldText=button.textContent;button.textContent='Saving template…'}
 try{
  if(!user?.id||!sb)throw new Error('Your session has expired. Sign in again.');
  const anchor=$('gcRecNext').value,amount=Number($('gcRecAmount').value);
  if(!gcParseIsoDateV150(anchor)||!Number.isFinite(amount)||amount<=0||Math.round(amount*100)!==amount*100)throw new Error('Enter a valid next due date and a positive amount to two decimal places.');
  const payload={user_id:user.id,business_area:$('gcRecArea').value,category:$('gcRecCategory').value,description:$('gcRecDescription').value.trim(),amount,supplier:$('gcRecSupplier').value.trim()||null,frequency:$('gcRecFrequency').value,next_due_date:anchor,...(['Monthly','Quarterly','Yearly'].includes($('gcRecFrequency').value)?{recurrence_anchor_date:anchor}:{}),end_date:$('gcRecEnd').value||null,auto_pay:$('gcRecAutoPay').value==='true',payment_method:$('gcRecMethod').value,notes:$('gcRecNotes').value.trim()||null};
  const {data,error}=await sb.from('gc_expense_recurring').insert(payload).select('id').maybeSingle();
  if(error)throw new Error(gcMissingAnchorColumnV150(error)?'Recurring date-anchor support is not installed. No template was saved. Apply the targeted recurrence-anchor SQL before creating new monthly or yearly templates. '+error.message:error.message);
  if(!data?.id)throw new Error('Supabase did not confirm the recurring template.');
  form.reset();$('gcRecNext').value=today();
  try{await refresh();toast('Recurring template saved')}
  catch(refreshError){appAlert('Recurring template was saved, but the register did not refresh. Do not submit it again; refresh the page. '+(refreshError?.message||''))}
 }catch(error){appAlert('Could not save recurring template: '+(error?.message||String(error)))}
 finally{form.dataset.saving='false';if(button){button.disabled=false;button.textContent=button.dataset.oldText||'Save recurring template'}}
};
  $('gcRecGenerate').onclick=async()=>{
    const button=$('gcRecGenerate');
    if(button.dataset.busy==='true')return;
    const todayZambia=gcTodayZambiaV150();
    const due=recurring.filter(r=>r.active&&r.next_due_date<=todayZambia&&(!r.end_date||r.next_due_date<=r.end_date));
    if(!due.length)return appAlert('No active recurring templates are due within their end dates.');
    const invalidDue=due.find(r=>!gcParseIsoDateV150(r.next_due_date));
    if(invalidDue)return appAlert(`Cannot generate “${invalidDue.description}”: its next due date is invalid. No items were generated.`);
    const missingAnchor=due.find(r=>['Monthly','Quarterly','Yearly'].includes(r.frequency)&&!gcParseIsoDateV150(r.recurrence_anchor_date));
    if(missingAnchor)return appAlert(`Cannot safely generate ${missingAnchor.frequency.toLowerCase()} occurrence(s) for “${missingAnchor.description}”: the original recurrence anchor is not present. No items were generated. Verify the recurrence-anchor database correction first.`);
    button.dataset.busy='true';
    button.disabled=true;
    const oldText=button.textContent;
    button.textContent='CATCHING UP…';
    let made=0,alreadyPresent=0,processed=0;
    const failed=[];
    try{
      for(const r of due){
        let occurrenceDate=r.next_due_date;
        let iterations=0;
        while(occurrenceDate<=todayZambia&&(!r.end_date||occurrenceDate<=r.end_date)){
          if(++iterations>1000){failed.push(`${r.description}: catch-up stopped after 1,000 occurrences; review the template before continuing.`);break}
          const existing=await sb.from('gc_expense_management')
            .select('id').eq('user_id',user.id).eq('recurring_id',r.id)
            .eq('expense_date',occurrenceDate).maybeSingle();
          if(existing.error){failed.push(`${r.description} (${occurrenceDate}): could not check for an existing occurrence (${existing.error.message})`);break}
          if(existing.data?.id){
            alreadyPresent++;
          }else{
            const payload={user_id:user.id,expense_date:occurrenceDate,business_area:r.business_area,category:r.category,description:r.description,amount:r.amount,supplier:r.supplier,invoice_reference:r.invoice_reference_prefix?`${r.invoice_reference_prefix}-${occurrenceDate}`:null,payment_method:r.payment_method,due_date:occurrenceDate,frequency:r.frequency,auto_pay:!!r.auto_pay,status:'Pending',notes:r.notes,recurring_id:r.id};
            const inserted=await sb.from('gc_expense_management').insert(payload).select('id').maybeSingle();
            if(inserted.error){
              if(String(inserted.error.code||'')==='23505'){
                const retry=await sb.from('gc_expense_management').select('id').eq('user_id',user.id).eq('recurring_id',r.id).eq('expense_date',occurrenceDate).maybeSingle();
                if(retry.error||!retry.data?.id){failed.push(`${r.description} (${occurrenceDate}): duplicate conflict could not be confirmed (${retry.error?.message||inserted.error.message})`);break}
                alreadyPresent++;
              }else{failed.push(`${r.description} (${occurrenceDate}): ${inserted.error.message}`);break}
            }else if(!inserted.data?.id){failed.push(`${r.description} (${occurrenceDate}): Supabase did not confirm the generated occurrence`);break}
            else made++;
          }
          const next=gcNextRecurringDateV150(r.frequency,occurrenceDate,r.recurrence_anchor_date||occurrenceDate);
          if(!next||next<=occurrenceDate){failed.push(`${r.description}: unsupported frequency or invalid recurrence date; schedule was not advanced`);break}
          const stillActive=!r.end_date||next<=r.end_date;
          const update=await sb.from('gc_expense_recurring')
            .update({next_due_date:next,active:stillActive})
            .eq('id',r.id).eq('user_id',user.id).eq('next_due_date',occurrenceDate).select('id').maybeSingle();
          if(update.error||!update.data?.id){failed.push(`${r.description}: occurrence ${occurrenceDate} exists, but the template schedule was not advanced because it changed or could not be confirmed (${update.error?.message||'no matching due date row updated'})`);break}
          r.next_due_date=next;
          r.active=stillActive;
          processed++;
          occurrenceDate=next;
        }
      }
      await refresh();
      const parts=[`${made} new recurring expense(s) generated as pending items.`,`${alreadyPresent} existing occurrence(s) were not duplicated.`,`${processed} due schedule date(s) processed.`];
      if(failed.length)parts.push(`${failed.length} template(s) need attention: ${failed.slice(0,4).join('; ')}.`);
      parts.push('Review pending items in the register before approval.');
      appAlert(parts.join(' '));
    }catch(error){appAlert('Recurring generation stopped: '+(error?.message||String(error))+' Check the register before retrying.')}
    finally{button.dataset.busy='false';button.disabled=false;button.textContent=oldText}
  };
 $('gcPettyForm').onsubmit=async e=>{
 e.preventDefault();const form=e.currentTarget;if(form.dataset.saving==='true')return;form.dataset.saving='true';
 const button=form.querySelector('button[type=submit],button:not([type])');if(button){button.disabled=true;button.dataset.oldText=button.textContent;button.textContent='Saving entry…'}
 try{
  if(!user?.id||!sb)throw new Error('Your session has expired. Sign in again.');
  const amount=Number($('gcPettyAmount').value);
  if(!Number.isFinite(amount)||amount<=0||Math.round(amount*100)!==amount*100)throw new Error('Enter an amount greater than zero to two decimal places.');
  const payload={user_id:user.id,entry_date:$('gcPettyDate').value,entry_type:$('gcPettyType').value,business_area:$('gcPettyArea').value,description:$('gcPettyDescription').value.trim(),amount,reference:$('gcPettyReference').value.trim()||null};
  const {data,error}=await sb.from('gc_petty_cash').insert(payload).select('id').maybeSingle();
  if(error)throw error;if(!data?.id)throw new Error('Supabase did not confirm the petty cash entry.');
  form.reset();$('gcPettyDate').value=today();
  try{await refresh();toast('Petty cash entry saved')}
  catch(refreshError){appAlert('Petty cash entry was saved, but the register did not refresh. Do not submit it again; refresh the page. '+(refreshError?.message||''))}
 }catch(error){appAlert('Could not save petty cash entry: '+(error?.message||String(error)))}
 finally{form.dataset.saving='false';if(button){button.disabled=false;button.textContent=button.dataset.oldText||'Save entry'}}
};
 $('gcBudgetForm').onsubmit=async e=>{
 e.preventDefault();const form=e.currentTarget;if(form.dataset.saving==='true')return;form.dataset.saving='true';
 const button=form.querySelector('button[type=submit],button:not([type])');if(button){button.disabled=true;button.dataset.oldText=button.textContent;button.textContent='Saving budget…'}
 try{
  if(!user?.id||!sb)throw new Error('Your session has expired. Sign in again.');
  const monthValue=$('gcBudgetMonth').value,amount=Number($('gcBudgetAmount').value);
  if(!/^\d{4}-\d{2}$/.test(monthValue)||!gcParseIsoDateV150(monthValue+'-01')||!Number.isFinite(amount)||amount<0||Math.round(amount*100)!==amount*100)throw new Error('Choose a valid month and a non-negative budget amount to two decimal places.');
  const payload={user_id:user.id,business_area:$('gcBudgetArea').value,category:$('gcBudgetCategory').value,period_month:monthValue+'-01',budget_amount:amount};
  const {data,error}=await sb.from('gc_expense_budgets').upsert(payload,{onConflict:'user_id,business_area,category,period_month'}).select('id').maybeSingle();
  if(error)throw error;if(!data?.id)throw new Error('Supabase did not confirm the budget record.');
  try{await refresh();toast('Department budget saved')}
  catch(refreshError){appAlert('Budget was saved, but the budget register could not refresh. Do not submit it again. '+(refreshError?.message||''))}
 }catch(error){appAlert('Could not save budget: '+(error?.message||String(error)))}
 finally{form.dataset.saving='false';if(button){button.disabled=false;button.textContent=button.dataset.oldText||'Save budget'}}
};
 $('gcExpenseRefresh').onclick=refresh;$('gcExpGoPayables').onclick=()=>window.page('payables');$('gcExpGoPayroll').onclick=()=>window.page('payroll');['gcExpSearch','gcExpFilterArea','gcExpFilterStatus'].forEach(id=>$(id).addEventListener(id==='gcExpSearch'?'input':'change',renderRows));$('gcExpExport').onclick=()=>{const data=filteredRows();csv('grateful-collective-expenses.csv',['Date','Business area','Category','Description','Amount','Supplier','Invoice reference','Method','Frequency','Due date','Payment plan (tracking only)','Status','Notes'],data.map(r=>[r.expense_date,gcAreaLabel(r.business_area),r.category,r.description,r.amount,r.supplier,r.invoice_reference,r.payment_method,r.frequency||'One-time',r.due_date,r.auto_pay?'Yes':'No',r.status,r.notes]))};$('gcExpPrint').onclick=()=>window.print();$('gcExpReportRun').onclick=renderReport;
 function filteredRows(){const q=($('gcExpSearch')?.value||'').trim(),a=$('gcExpFilterArea')?.value||'',st=$('gcExpFilterStatus')?.value||'';return rows.filter(r=>(!q||gcSearchMatches([r.expense_date,r.business_area,r.description,r.supplier,r.invoice_reference,r.category,r.notes,r.payment_method,r.due_date,r.amount,r.status],q))&&(!a||r.business_area===a)&&(!st||r.status===st))}
 function renderRows(){if(!$('gcExpRows'))return;const data=filteredRows();gcSetSearchFeedback('gcExpSearch',$('gcExpSearch')?.value||'',data.length,rows.length,'expenses');$('gcExpRows').innerHTML=tbl([['Date','Area / category','Description / supplier','Amount','Frequency','Due date','Payment plan','Status','Receipt','Action'],...data.map(r=>{const att=r.attachment_path?`<button class="soft small" onclick="gcExpenseOpenFile('${r.id}')">View file</button>`:'—';let actions='—';if(userRole==='administrator'){actions=r.status==='Pending'?`<button class="primary small" onclick="gcExpenseStatus('${r.id}','Approved')">Approve</button> <button class="soft small" onclick="gcExpenseStatus('${r.id}','Rejected')">Reject</button>`:r.status==='Approved'?`<button class="soft small" onclick="gcExpenseStatus('${r.id}','Paid')">Mark paid</button>`:'—';actions=(actions==='—'?'':actions+' ')+`<button type="button" class="danger small" onclick="gcDeleteExpense('${r.id}')">Delete</button>`}return [esc(r.expense_date),esc(r.business_area)+'<div class="gc-exp-note">'+esc(r.category)+'</div>',esc(r.description)+'<div class="gc-exp-note">'+esc(r.supplier||'')+(r.invoice_reference?' · Ref '+esc(r.invoice_reference):'')+'</div>',safeMoney(r.amount),esc(r.frequency||'One-time'),esc(r.due_date||'—'),r.auto_pay?'Yes':'No',`<span class="gc-status ${esc(r.status)}">${esc(r.status)}</span>`,att,actions]})],'No expenses match your filters.')}
 function render(){if(!rows)return;const ym=today().slice(0,7),monthRows=rows.filter(r=>(r.expense_date||'').slice(0,7)===ym&&['Approved','Paid'].includes(r.status));$('gcExpMonth').textContent=safeMoney(monthRows.reduce((s,r)=>s+Number(r.amount),0));$('gcExpPending').textContent=safeMoney(rows.filter(r=>r.status==='Pending').reduce((s,r)=>s+Number(r.amount),0));$('gcExpOverdue').textContent=safeMoney(rows.filter(r=>r.status!=='Paid'&&r.due_date&&r.due_date<today()).reduce((s,r)=>s+Number(r.amount),0));$('gcExpPaid').textContent=safeMoney(rows.filter(r=>r.status==='Paid'&&String(r.paid_at||'').slice(0,7)===ym).reduce((s,r)=>s+Number(r.amount),0));renderRows();$('gcRecRows').innerHTML=tbl([['Next due','Area','Description','Amount','Frequency','End date','Auto pay','Status'],...recurring.map(r=>[esc(r.next_due_date),esc(r.business_area),esc(r.description),safeMoney(r.amount),esc(r.frequency),esc(r.end_date||'—'),r.auto_pay?'Yes':'No',r.active?'Active':'Inactive'])],'No recurring templates.');const sign=r=>r.entry_type==='Expense'?-1:1;const balance=petty.reduce((s,r)=>s+sign(r)*Number(r.amount),0);$('gcPettyBalance').textContent=safeMoney(balance);$('gcPettyRows').innerHTML=tbl([['Date','Type','Area','Description','Amount','Balance effect','Reference'],...petty.map(r=>[esc(r.entry_date),esc(r.entry_type),esc(r.business_area),esc(r.description),safeMoney(r.amount),(sign(r)<0?'−':' +')+safeMoney(r.amount),esc(r.reference||'')])],'No petty cash entries yet.');$('gcBudgetRows').innerHTML=tbl([['Month','Area','Category','Budget','Actual approved','Remaining','Status'],...budgets.map(b=>{const start=String(b.period_month).slice(0,7),actual=rows.filter(r=>(r.expense_date||'').slice(0,7)===start&&['Approved','Paid'].includes(r.status)&&r.business_area===b.business_area&&(b.category==='All categories'||r.category===b.category)).reduce((s,r)=>s+Number(r.amount),0),remaining=Number(b.budget_amount)-actual;return [start,esc(b.business_area),esc(b.category),safeMoney(b.budget_amount),safeMoney(actual),safeMoney(remaining),remaining<0?'<span class="gc-status Rejected">Over budget</span>':'<span class="gc-status Approved">Within budget</span>']})],'No budgets set.');renderReport()}
 function renderReport(){if(!$('gcExpReportRows'))return;const from=$('gcExpFrom').value||'0000-01-01',to=$('gcExpTo').value||'9999-12-31',area=$('gcExpReportArea').value;const data=rows.filter(r=>r.expense_date>=from&&r.expense_date<=to&&(!area||r.business_area===area)&&['Approved','Paid'].includes(r.status));$('gcExpReportTotal').textContent=safeMoney(data.reduce((s,r)=>s+Number(r.amount),0));$('gcExpReportCount').textContent=String(data.length);$('gcExpReportRows').innerHTML=tbl([['Date','Area','Category','Description','Supplier','Amount','Frequency','Due date','Payment plan','Status'],...data.map(r=>[esc(r.expense_date),esc(r.business_area),esc(r.category),esc(r.description),esc(r.supplier||''),safeMoney(r.amount),esc(r.frequency||'One-time'),esc(r.due_date||'—'),r.auto_pay?'Yes':'No',esc(r.status)])],'No approved expenses in this period.')}
 window.gcExpenseOpenFile=async id=>{const r=rows.find(x=>String(x.id)===String(id));if(!r?.attachment_path)return appAlert('No attachment is available for this expense.');const popup=window.open('about:blank','_blank');if(!popup)return appAlert('Your browser blocked the attachment window. Allow pop-ups for this website and try again.');try{const {data,error}=await sb.storage.from('gc-expense-attachments').createSignedUrl(r.attachment_path,60);if(error||!data?.signedUrl)throw error||new Error('A secure attachment link could not be created.');popup.location.href=data.signedUrl}catch(error){try{popup.close()}catch(_){}appAlert('Could not open attachment: '+(error?.message||String(error)))}};
 window.gcDeleteExpense=async id=>{
  if(userRole!=='administrator'||!sb||!user?.id)return;
  const r=rows.find(x=>String(x.id)===String(id));if(!r)return;
  const locks=window.gcExpenseDeleteLocks=window.gcExpenseDeleteLocks||new Set();
  if(locks.has(id))return;locks.add(id);
  try{
   if(!await themedConfirm('Delete this expense permanently? Any linked accounting entry will also be removed.'))return;
   const result=await sb.rpc('gc_delete_expense_v1',{p_id:id});
   if(result.error)throw result.error;if(result.data!==true)throw new Error('Deletion was not confirmed. Refresh before retrying.');
   try{await refresh();await loadRecords();toast('Expense deleted')}catch(error){appAlert('Expense was deleted. Refresh the page to update the register.')}
  }catch(error){appAlert('Expense could not be deleted or confirmed: '+(error?.message||String(error))+'. Refresh before retrying.')}
  finally{locks.delete(id)}
 };
 window.gcExpenseStatusLocksV150=window.gcExpenseStatusLocksV150||new Set();
 window.gcExpenseStatus=async(id,status)=>{
  const key=String(id);if(window.gcExpenseStatusLocksV150.has(key))return;
  window.gcExpenseStatusLocksV150.add(key);
  let createdTransactionId=null,transactionLinked=false,transactionOutcomeUncertain=false;
  try{
   if(userRole!=='administrator'||!user?.id)throw new Error('Administrator approval required.');
   if(!['Approved','Rejected','Paid'].includes(status))throw new Error('Invalid expense status change.');
   const latest=await sb.from('gc_expense_management').select('*').eq('id',id).eq('user_id',user.id).maybeSingle();
   if(latest.error)throw latest.error;
   if(!latest.data)throw new Error('This expense is no longer available in your account. Refresh the register.');
   const r=latest.data;
   if(status==='Paid'&&r.status!=='Approved')throw new Error('Approve the expense before marking it paid.');
   if(['Approved','Rejected'].includes(status)&&r.status!=='Pending')throw new Error('This expense is no longer pending. Refresh the register before taking another action.');
   if(status===r.status)throw new Error('This expense already has that status.');
   if(status==='Approved'&&r.transaction_id)throw new Error('An accounting entry is already linked to this expense. Refresh and reconcile the record before approving again.');
   const patch={status,approved_by:user.id,approved_at:status==='Approved'?new Date().toISOString():null,updated_at:new Date().toISOString()};
   if(status==='Paid')patch.paid_at=new Date().toISOString();
   if(status==='Approved'){
    const tx=await sb.from('transactions').insert({user_id:user.id,date:r.expense_date,type:'Expense',area:areaToTx(r.business_area),category:['TUCK SHOP','SALOON','GROCERY'].includes(r.business_area)?`${r.business_area} | ${r.category}`:r.category,description:r.description,amount:Number(r.amount),method:r.payment_method,notes:[r.invoice_reference?'Invoice '+r.invoice_reference:'',r.supplier?'Supplier '+r.supplier:'',r.notes||''].filter(Boolean).join(' | ')}).select('id').single();
    if(tx.error||!tx.data?.id)throw new Error('Approval could not post to company accounts. '+(tx.error?.message||'No transaction was returned.'));
    createdTransactionId=String(tx.data.id);patch.transaction_id=createdTransactionId;
   }
   const update=await sb.from('gc_expense_management').update(patch).eq('id',id).eq('user_id',user.id).eq('status',r.status).select('id,status,transaction_id').maybeSingle();
   if(update.error){
    const check=await sb.from('gc_expense_management').select('id,status,transaction_id').eq('id',id).eq('user_id',user.id).maybeSingle();
    if(check.error){transactionOutcomeUncertain=!!createdTransactionId;throw new Error('The expense status update is uncertain. Refresh and check the expense before trying again. '+update.error.message+'; '+check.error.message);}
    const matches=check.data?.status===status&&(!createdTransactionId||String(check.data?.transaction_id)===createdTransactionId);
    if(!matches)throw update.error;
   }else if(!update.data?.id||update.data.status!==status||(createdTransactionId&&String(update.data.transaction_id)!==createdTransactionId)){
    throw new Error('The expense status was not changed by this request. Another update may have happened; refresh the register.');
   }
   transactionLinked=!!createdTransactionId;
   try{await refresh();toast('Expense '+status.toLowerCase())}
   catch(refreshError){appAlert('Expense status was updated, but the register did not refresh. Do not repeat the action; refresh the page. '+(refreshError?.message||''))}
  }catch(error){
   if(createdTransactionId&&!transactionLinked&&!transactionOutcomeUncertain){
    const rollback=await sb.from('transactions').delete().eq('id',createdTransactionId).eq('user_id',user.id).select('id').maybeSingle();
    if(rollback.error||!rollback.data?.id)appAlert('Expense status was not confirmed, and its temporary accounting entry could not be removed automatically. Reconcile this entry manually. '+(rollback.error?.message||''));
   }else if(createdTransactionId&&!transactionLinked&&transactionOutcomeUncertain){
    appAlert('The status update outcome is uncertain, so the new accounting entry was deliberately retained. Check the expense record and its transaction link before retrying.');
   }
   appAlert('Expense status could not be updated: '+(error?.message||String(error)));
  }finally{window.gcExpenseStatusLocksV150.delete(key)}
 };
 function areaToTx(a){return a==='School'?'School':a==='Rentals'?'Rent':(['TUCK SHOP','SALOON','GROCERY'].includes(a)?'Shop':'Other')}
 async function refresh(){if(!sb||!user||!$('gcExpensesWorkspace'))return;const [a,b,c,d]=await Promise.all([sb.from('gc_expense_management').select('*').order('expense_date',{ascending:false}),sb.from('gc_expense_recurring').select('*').order('next_due_date'),sb.from('gc_petty_cash').select('*').order('entry_date',{ascending:false}),sb.from('gc_expense_budgets').select('*').order('period_month',{ascending:false})]);const bad=[a,b,c,d].find(x=>x.error);if(bad){$('gcExpRows').innerHTML='<div class="empty">Expense management tables are not available yet. Back up the database, run GC_EXPENSES_UPGRADE.sql in Supabase SQL Editor, then refresh. '+esc(bad.error.message)+'</div>';return}rows=a.data||[];recurring=b.data||[];petty=c.data||[];budgets=d.data||[];window.gcExpenseManagementRows=rows;window.gcPettyCashRows=petty;window.gcPettyCashLoaded=true;window.dispatchEvent(new Event('gcWorkingCapitalSourcesUpdated'));render()}
 const oldPage=window.page;window.page=async function(p){const out=await oldPage(p);if(p==='transactions'&&userRole==='administrator')refresh();return out};
 const expensePage=$('page-transactions');let expenseVisible=!!expensePage&&!expensePage.classList.contains('hidden');if(expensePage)new MutationObserver(()=>{const visible=!expensePage.classList.contains('hidden');if(visible&&!expenseVisible&&userRole==='administrator')refresh().catch(error=>appAlert('Could not refresh expenses: '+(error?.message||String(error))));expenseVisible=visible}).observe(expensePage,{attributes:true,attributeFilter:['class']});
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount);else mount();
})();
;
/* GC bundle script 06: unnamed */
$('pupilEnrollmentDate').value=today;$('pupilSearch').addEventListener('input',renderPupils);$('pupilSort')?.addEventListener('change',renderPupils);$('exportPupils').onclick=()=>{const schoolFeeSummaries=new Map((typeof window.gcGetSchoolFeeArrearsByPupil==='function'?window.gcGetSchoolFeeArrearsByPupil():[]).map(row=>[String(row.id),row]));const rows=[['Pupil name','Class / grade','Pupil type','Requirements received','Requirements paid instead','Requirement fees paid ZMW','Test fees paid ZMW','Tuition fees paid ZMW','Form fee ZMW','Total received ZMW','Phone','Added'],...pupils.map(p=>{const tests=testPayments.filter(r=>String(r.pupil_id)===String(p.id)&&String(r.payment_status||'Paid').toLowerCase()==='paid').reduce((sum,r)=>sum+Number(r.amount||0),0);const tuition=Number(schoolFeeSummaries.get(String(p.id))?.paid??p.amount_paid??0),formFee=gcPupilFormFeeFromRow(p),requirementFees=gcPupilRequirementFeesFromRow(p),paidDetails=Object.entries(gcPupilRequirementPayments(p)).filter(([,v])=>Number(v)>0).map(([name,value])=>`${name}: ${Number(value).toFixed(2)}`).join('; ');return [p.full_name,p.class_name,p.pupil_type||'NOT A NEWCOMER',(p.requirements_checklist||[]).join('; '),paidDetails,requirementFees,tests,tuition,formFee,tuition+formFee+requirementFees,p.guardian_phone,String(p.created_at||'').slice(0,10)]})];const data=rows.map(r=>r.map(v=>'"'+String(v??'').replace(/"/g,'""')+'"').join(',')).join('\r\n');const blob=new Blob(['\ufeff'+data],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='grateful-collective-pupils.csv';void 0;URL.revokeObjectURL(url)};
window.gcPaymentExactCountV107=async function(table,filters){
 if(!sb||!user?.id)throw new Error('Your session has expired. Sign in again.');
 let query=sb.from(table).select('id',{count:'exact',head:true});
 for(const [column,value] of Object.entries(filters||{}))query=value===null?query.is(column,null):query.eq(column,value);
 const {count,error}=await query;
 if(error)throw new Error('Could not check for an existing matching payment in '+table+': '+error.message);
 return Number(count||0);
};
window.gcAskDuplicatePaymentV107=async function(table,filters,label){
 const count=await window.gcPaymentExactCountV107(table,filters);
 if(count>0){
  const proceed=await themedConfirm('A matching '+label+' already exists ('+count+' matching record(s)).\n\nTo avoid an accidental duplicate, choose Cancel unless you are deliberately recording another identical payment. Continue with another payment?');
  if(!proceed)return {proceed:false,beforeCount:count};
 }
 return {proceed:true,beforeCount:count};
};
function renderTests(){const testPupilSelect=$('testPaymentPupil');if(!testPupilSelect)return;const selectedPupilId=testPupilSelect.value;if($('testCount'))$('testCount').textContent=schoolTests.length;$('testPaymentCount').textContent=testPayments.length;$('testPaymentTotal').textContent=money(testPayments.filter(r=>String(r.payment_status||'Paid').toLowerCase()==='paid').reduce((sum,r)=>sum+Number(r.amount||0),0));$('testPaymentTest').innerHTML='<option value="">Select test</option>'+schoolTests.map(t=>`<option value="${t.id}">${esc(t.test_name)} — ${esc(t.class_name||'')}</option>`).join('');testPupilSelect.innerHTML='<option value="">Select pupil</option>'+pupils.map(p=>`<option value="${p.id}">${esc(p.full_name)}${p.class_name?' — '+esc(p.class_name):''}</option>`).join('');if(selectedPupilId&&pupils.some(p=>String(p.id)===String(selectedPupilId)))testPupilSelect.value=selectedPupilId;const autoLinkTest=()=>{const p=pupils.find(x=>String(x.id)===$('testPaymentPupil').value);const matches=schoolTests.filter(t=>!p||!p.class_name||String(t.class_name||'').trim().toLowerCase()===String(p.class_name).trim().toLowerCase());const chosen=matches.slice().sort((a,b)=>String(b.test_date||b.created_at||'').localeCompare(String(a.test_date||a.created_at||'')))[0]||schoolTests.slice().sort((a,b)=>String(b.test_date||b.created_at||'').localeCompare(String(a.test_date||a.created_at||'')))[0];$('testPaymentTest').value=chosen?String(chosen.id):'';};autoLinkTest();const pq=($('testPaymentSearch').value||'').trim(),status=$('testPaymentStatusFilter').value;const prows=[['Date','Test','Pupil','Class','Amount (ZMW)','Method / reference','Status','Action']];testPayments.filter(r=>{const t=schoolTests.find(x=>String(x.id)===String(r.test_id)),p=pupils.find(x=>String(x.id)===String(r.pupil_id));return (!pq||gcSearchMatches([t?.test_name,t?.class_name,p?.full_name,p?.class_name,p?.guardian_phone,r.payment_date,r.payment_method,r.reference,r.amount,r.payment_status],pq))&&(!status||String(r.payment_status||'Paid')===status)}).forEach(r=>{const t=schoolTests.find(x=>String(x.id)===String(r.test_id)),p=pupils.find(x=>String(x.id)===String(r.pupil_id));prows.push([esc(r.payment_date||''),esc(t?.test_name||`Test #${r.test_id}`),esc(p?.full_name||`Pupil #${r.pupil_id}`),esc(p?.class_name||''),money(r.amount),esc(r.payment_method||''),esc(r.payment_status||'Paid'),userRole==='administrator'?`${window.gcPaymentEditButton('test',r.id)} <button type="button" class="danger small" onclick="gcDeletePaymentRecord('test_payments','${String(r.id).replace(/'/g,'&#39;')}')">Delete</button>`:'—'])});$('testPaymentRows').innerHTML=tbl(prows,'No test payments match your search.');gcSetSearchFeedback('testPaymentSearch',pq,Math.max(0,prows.length-1),testPayments.length,'payments')}
$('testPaymentForm').addEventListener('submit',async e=>{
 e.preventDefault();const form=e.currentTarget;if(form.dataset.saving==='true')return;
 const button=form.querySelector('button[type="submit"],button:not([type])');form.dataset.saving='true';if(button){button.disabled=true;button.dataset.oldText=button.textContent;button.textContent='Saving…'}
 let saved=false;
 try{
  if(!user?.id||!sb)throw new Error('Your session has expired. Sign in again.');
  const amount=Number($('testPaymentAmount').value),amountCents=Math.round((amount+Number.EPSILON)*100),testId=Number($('testPaymentTest').value),pupilId=Number($('testPaymentPupil').value),paymentDate=$('testPaymentDate').value,status=$('testPaymentStatus').value;
  const test=schoolTests.find(t=>Number(t.id)===testId),pupil=pupils.find(p=>Number(p.id)===pupilId);
  if(!test)throw new Error('Create or select a valid school test first.');
  if(!pupil||!Number.isFinite(amount)||amountCents<=0||Math.abs(amount*100-amountCents)>1e-7)throw new Error('Select a valid pupil and enter a positive payment to two decimal places.');
  if(test.class_name&&pupil.class_name&&String(test.class_name).trim().toLowerCase()!==String(pupil.class_name).trim().toLowerCase())throw new Error('The selected test belongs to a different class from this pupil. Choose the correct class test.');
  if(!window.gcIsValidIsoDateV98(paymentDate))throw new Error('Enter a valid test payment date.');
  if(String(status).toLowerCase()==='paid'&&paymentDate>today)throw new Error('A payment marked Paid cannot have a future payment date.');
  const row={user_id:user.id,test_id:testId,pupil_id:pupilId,payment_date:paymentDate,amount:amountCents/100,payment_status:status,payment_method:$('testPaymentMethod').value};
  const duplicate=await window.gcAskDuplicatePaymentV107('test_payments',row,'test-fee payment');if(!duplicate.proceed)return;
  const {error}=await sb.from('test_payments').insert(row);
  if(error){const after=await window.gcPaymentExactCountV107('test_payments',row);if(after<=duplicate.beforeCount)throw error;}
  saved=true;form.reset();$('testPaymentDate').value=today;
  try{await loadRecords();toast('Test payment saved')}catch(refreshError){appAlert('Test payment was saved, but the register did not refresh. Do not record it again; refresh the page. '+(refreshError?.message||''))}
 }catch(error){appAlert(saved?'Test payment was saved, but the screen could not refresh. Do not record it again.':'Test payment could not be saved or confirmed: '+(error?.message||String(error)))}
 finally{form.dataset.saving='false';if(button){button.disabled=false;button.textContent=button.dataset.oldText||'Save test payment'}}
});$('testPaymentPupil').addEventListener('change',()=>{renderTests();});$('testPaymentSearch').addEventListener('input',renderTests);$('testPaymentStatusFilter').addEventListener('change',renderTests);$('testPaymentDate').value=today;$('testPaymentTest').addEventListener('change',()=>{const t=schoolTests.find(x=>String(x.id)===$('testPaymentTest').value);if(t&&Number(t.test_fee)>0)$('testPaymentAmount').value=Number(t.test_fee).toFixed(2)});$('testPaymentPupil').addEventListener('change',()=>{const p=pupils.find(x=>String(x.id)===$('testPaymentPupil').value);const matches=schoolTests.filter(t=>!p||!p.class_name||String(t.class_name||'').trim().toLowerCase()===String(p.class_name).trim().toLowerCase());const t=matches.slice().sort((a,b)=>String(b.test_date||b.created_at||'').localeCompare(String(a.test_date||a.created_at||'')))[0]||schoolTests.slice().sort((a,b)=>String(b.test_date||b.created_at||'').localeCompare(String(a.test_date||a.created_at||'')))[0];$('testPaymentTest').value=t?String(t.id):'';if(t&&Number(t.test_fee)>0)$('testPaymentAmount').value=Number(t.test_fee).toFixed(2)});
$('exportTests').onclick=()=>{const rows=[['Record type','Date','Test','Class','Pupil','Total marks','Fee per pupil','Amount','Method/reference','Status'],...schoolTests.map(t=>['Test',t.test_date,t.test_name,t.class_name,'',t.total_marks,t.test_fee,'','','']),...testPayments.map(r=>{const t=schoolTests.find(x=>String(x.id)===String(r.test_id)),p=pupils.find(x=>String(x.id)===String(r.pupil_id));return ['Payment',r.payment_date,t?.test_name||'',t?.class_name||'',p?.full_name||'',t?.total_marks,t?.test_fee,r.amount,r.payment_method,r.payment_status||'Paid']})];const data=rows.map(row=>row.map(v=>'"'+String(v??'').replace(/"/g,'""')+'"').join(',')).join('\r\n');const blob=new Blob(['\ufeff'+data],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='grateful-collective-tests-and-payments.csv';void 0;URL.revokeObjectURL(url)};
function renderPayroll(){
 if(!$('workerRows'))return;
 const inactiveToggle=$('toggleInactiveWorkers');
 if(inactiveToggle&&!inactiveToggle.dataset.bound){inactiveToggle.dataset.bound='1';inactiveToggle.addEventListener('click',()=>{gcShowInactiveWorkers=!gcShowInactiveWorkers;renderPayroll()})}
 const inactiveWorkerCount=workers.filter(w=>w.is_active===false).length;
 if(inactiveToggle){inactiveToggle.textContent=gcShowInactiveWorkers?`Show active workers (${workers.filter(w=>w.is_active!==false).length})`:`Show inactive workers (${inactiveWorkerCount})`;inactiveToggle.setAttribute('aria-pressed',String(gcShowInactiveWorkers))}
 $('workerCount').textContent=workers.length;
 // NAPSA is handled in the separate Teacher Returns register, not ordinary payroll.
 // Do not estimate statutory deductions here or infer eligibility from job-title text.
 if($('napsaCompanyTotal'))$('napsaCompanyTotal').textContent='—';
 if($('napsaEmployeeTotal'))$('napsaEmployeeTotal').textContent='—';
 if($('napsaOtherTotal'))$('napsaOtherTotal').textContent='—';
 const selectedPeriod=$('payPeriod')?.value||today,periodKey=selectedPeriod.slice(0,7);
 const current=payrollRecords.filter(r=>String(r.pay_period||'').slice(0,7)===periodKey);
 const leftToPay=current.filter(r=>!['paid','cancelled','void'].includes(String(r.payment_status||'').trim().toLowerCase())).reduce((a,r)=>a+Math.max(0,Number(r.net_pay||0)),0);$('payrollTotal').textContent=money(leftToPay);if($('gcDashLeftToPay'))$('gcDashLeftToPay').textContent=money(leftToPay);
 $('payrollPaid').textContent=money(current.filter(r=>String(r.payment_status||'').toLowerCase()==='paid').reduce((a,r)=>a+Number(r.net_pay||0),0));
 $('payrollPending').textContent=current.filter(r=>!['paid','cancelled','void'].includes(String(r.payment_status||'').trim().toLowerCase())).length;
 $('payrollWorker').innerHTML='<option value="">Select worker</option>'+workers.filter(w=>w.is_active!==false).map(w=>`<option value="${w.id}">${esc(w.full_name)}${w.job_title?' — '+esc(w.job_title):''}${w.department?' ('+esc(gcAreaLabel(w.department))+')':''}</option>`).join('');
 const visibleWorkers=workers.filter(w=>gcShowInactiveWorkers?w.is_active===false:w.is_active!==false);
 $('workerRows').innerHTML=tbl([['Worker','Job title','Department','Employment','Frequency','Basic salary (ZMW)','Contact','Status','Added','Actions'],...visibleWorkers.map(w=>[esc(w.full_name),esc(w.job_title||''),esc(w.department||'Administration'),esc(w.employment_type||'Permanent'),esc(w.pay_frequency||'Monthly'),money(w.basic_salary),esc(w.phone||''),w.is_active===false?'Inactive':'Active',esc(String(w.created_at||'').slice(0,10)),`<span class="gc-worker-row-actions"><button type="button" class="worker-edit-icon" title="Edit worker" aria-label="Edit ${esc(w.full_name)}" onclick="editWorker('${w.id}')">✎</button><button type="button" class="gc-worker-delete" title="${w.is_active===false?'Restore worker':'Delete worker from active register'}" aria-label="${w.is_active===false?'Restore':'Delete'} ${esc(w.full_name)}" onclick="${w.is_active===false?'toggleWorkerActive':'deleteWorker'}('${w.id}')">${w.is_active===false?'Restore':'Delete'}</button></span>`])],gcShowInactiveWorkers?'No inactive workers.':'No active workers added yet.');
 const q=($('payrollSearch').value||'').trim(),status=$('payrollStatusFilter').value;
 const rows=[['Pay period','Worker','Gross pay','NAPSA','Advance','Other deductions','Net pay','Method','Status','Actions']];
 const filteredPayroll=payrollRecords.filter(r=>{const w=workers.find(x=>String(x.id)===String(r.worker_id));return (!q||gcSearchMatches([w?.full_name,w?.job_title,w?.department,w?.phone,r.pay_period,r.payment_status,r.payment_method,r.net_pay,r.basic_pay,r.notes],q))&&(!status||r.payment_status===status)});
 filteredPayroll.forEach(r=>{const w=workers.find(x=>String(x.id)===String(r.worker_id));rows.push([esc(r.pay_period||''),esc(w?.full_name||`Worker #${r.worker_id}`),money(r.gross_pay??(Number(r.basic_pay||0)+Number(r.allowances||0)+Number(r.overtime_pay||0)+Number(r.bonus_pay||0)+Number(r.commission_pay||0))),money(r.napsa_amount),money(r.advance_deduction),money(r.other_deductions),`<b>${money(r.net_pay)}</b>`,esc(r.payment_method||''),`<button class="${r.payment_status==='Paid'?'soft':'primary'} small" onclick="togglePayrollStatus('${r.id}')">${esc(r.payment_status||'Pending Review')}</button>`,`<button type="button" class="worker-edit-icon" title="Edit payroll record" aria-label="Edit payroll record" onclick="editPayrollRecord('${r.id}')">✎</button> <button type="button" class="danger small payroll-delete-x" title="Delete payment record" aria-label="Delete payment record" onclick="deletePayrollRecord('${r.id}')">×</button>`])});
 $('payrollRows').innerHTML=tbl(rows,'No payroll records match your search.');gcSetSearchFeedback('payrollSearch',q,filteredPayroll.length,payrollRecords.length,'payroll records');
}
window.deletePayrollRecord=async id=>{const r=payrollRecords.find(x=>String(x.id)===String(id));if(!r)return;if(userRole!=='administrator'){appAlert('Administrator access required to delete a payroll record.');return}if(!await themedConfirm('Delete this payroll payment record? This cannot be undone.'))return;try{const {data,error}=await sb.from('payroll_records').delete().eq('id',id).eq('user_id',user.id).select('id').maybeSingle();if(error){appAlert('Could not delete payroll record: '+error.message);return}if(!data){appAlert('No payroll record was deleted. Refresh the register and check your permissions.');return}await loadRecords();toast('Payroll payment record deleted')}catch(error){appAlert('Could not delete payroll record: '+(error?.message||String(error)))}};
window.toggleWorkerActive=async id=>{
 const w=workers.find(x=>String(x.id)===String(id));if(!w)return;
 if(userRole!=='administrator'||!user?.id){appAlert('Administrator access is required to change worker status.');return}
 const active=w.is_active===false;
 if(!await themedConfirm(`${active?'Reactivate':'Mark'} ${w.full_name} ${active?'as active':'as inactive'}? Historical payroll records will be preserved.`))return;
 try{
  const {data,error}=await sb.from('workers').update({is_active:active}).eq('id',id).eq('user_id',user.id).select('id,is_active').maybeSingle();
  if(error){appAlert('Could not update worker status: '+error.message);return}
  if(!data||Boolean(data.is_active)!==active){appAlert('No worker record was changed. Refresh the register and check that your account has permission to update this worker.');return}
  workers=workers.map(row=>String(row.id)===String(id)?{...row,is_active:active}:row);
  gcShowInactiveWorkers=false;renderPayroll();await loadRecords();
  toast(active?'Worker reactivated':'Worker marked inactive');
 }catch(error){appAlert('Worker status could not be updated: '+(error?.message||String(error)))}
};
window.deleteWorker=async id=>{
 const w=workers.find(x=>String(x.id)===String(id));if(!w)return;
 if(userRole!=='administrator'||!user?.id){appAlert('Administrator access required to remove a worker.');return}
 if(w.is_active===false){appAlert('This worker is already inactive. Open Show inactive workers to restore them if needed.');return}
 const linkedPayroll=payrollRecords.filter(r=>String(r.worker_id)===String(id)).length;
 const detail=linkedPayroll?`\n\n${linkedPayroll} existing payroll record(s) are linked to this worker and will be preserved.`:'\n\nAny related payroll, NAPSA, advance, attendance and audit history will be preserved.';
 if(!await themedConfirm(`Delete ${w.full_name} from the active worker register?${detail}\n\nThe worker will be archived as inactive, removed from the active register and excluded from new payroll selection. You can restore the worker later.`))return;
 try{
  const {data,error}=await sb.from('workers').update({is_active:false}).eq('id',id).eq('user_id',user.id).select('id,is_active').maybeSingle();
  if(error){appAlert('Could not remove worker: '+error.message);return}
  if(!data||data.is_active!==false){appAlert('No worker record was changed. The worker may already be removed, or the current account may not have permission to update this record. Refresh and try again.');return}
  workers=workers.map(row=>String(row.id)===String(id)?{...row,is_active:false}:row);
  gcShowInactiveWorkers=false;renderPayroll();await loadRecords();
  toast('Worker removed from active register. Historical records preserved.');
 }catch(error){appAlert('Worker could not be removed: '+(error?.message||String(error)))}
};
function calcNetPay(){const val=id=>Number($(id)?.value)||0;const gross=val('basicPay')+val('allowances')+val('overtimePay')+val('bonusPay')+val('commissionPay');const selected=workers.find(w=>String(w.id)===String($('payrollWorker')?.value));const isTeacher=String(selected?.job_title||'').trim().toLowerCase().includes('teacher');const napsa=isTeacher?Math.round(val('basicPay')*0.05*100)/100:0;const deductions=napsa+val('advanceDeduction')+val('otherDeductions');$('grossPay').value=gross.toFixed(2);if($('payrollNapsa'))$('payrollNapsa').value=napsa.toFixed(2);$('netPay').value=Math.max(0,gross-deductions).toFixed(2)}
$('workerForm').addEventListener('submit',async e=>{
 e.preventDefault();const form=e.currentTarget;if(form.dataset.saving==='true')return;form.dataset.saving='true';
 const button=form.querySelector('button[type=submit],button:not([type])');if(button){button.disabled=true;button.dataset.oldText=button.textContent;button.textContent='Saving worker…'}
 try{
  if(!user?.id||!sb)throw new Error('Your session has expired. Sign in again.');
  const row={user_id:user.id,full_name:$('workerName').value.trim(),job_title:$('workerTitle').value.trim()||null,basic_salary:Number($('workerSalary').value),department:$('workerDepartment').value,employment_type:$('workerEmployment').value,pay_frequency:$('workerFrequency').value,phone:$('workerPhone').value.trim()||null,start_date:$('workerStart').value||null,bank_name:$('workerBank').value.trim()||null,payment_account:$('workerAccount').value.trim()||null,is_active:true};
  if(!row.full_name||!Number.isFinite(row.basic_salary)||row.basic_salary<0||Math.round(row.basic_salary*100)!==row.basic_salary*100)throw new Error('Enter a worker name and a non-negative basic salary to two decimal places.');
  const {data,error}=await sb.from('workers').insert(row).select('id').maybeSingle();
  if(error)throw error;if(!data?.id)throw new Error('Supabase did not confirm the worker record.');
  form.reset();$('workerSalary').value='0';
  try{await loadRecords();toast('Worker saved')}
  catch(refreshError){appAlert('Worker was saved, but the register could not refresh. Do not add the worker again; refresh the page. '+(refreshError?.message||''))}
 }catch(error){appAlert('Worker could not be saved: '+(error?.message||String(error)))}
 finally{form.dataset.saving='false';if(button){button.disabled=false;button.textContent=button.dataset.oldText||'Save worker'}}
});
$('payrollWorker').addEventListener('change',()=>{const w=workers.find(x=>String(x.id)===$('payrollWorker').value);if(w)$('basicPay').value=Number(w.basic_salary||0).toFixed(2);calcNetPay()});
['basicPay','allowances','overtimePay','bonusPay','commissionPay','advanceDeduction','otherDeductions'].forEach(id=>$(id).addEventListener('input',calcNetPay)); $('payPeriod').value=today;$('payrollPaymentDate').value=today;
$('payPeriod').addEventListener('change',()=>{renderPayroll();if(typeof renderDashExtras==='function')renderDashExtras()});$('payrollSearch').addEventListener('input',renderPayroll);$('payrollStatusFilter').addEventListener('change',renderPayroll);
$('payrollForm').addEventListener('submit',async e=>{
 e.preventDefault();const form=e.currentTarget;if(form.dataset.saving==='true')return;form.dataset.saving='true';const button=form.querySelector('button[type="submit"],button:not([type])');if(button){button.disabled=true;button.dataset.oldText=button.textContent;button.textContent='Saving payroll…'}
 try{
  const workerId=$('payrollWorker').value,selectedWorker=workers.find(w=>String(w.id)===String(workerId));if(!selectedWorker)throw new Error('Please select a worker.');
  const period=$('payPeriod').value;if(!window.gcIsValidIsoDateV98(period))throw new Error('Enter a valid pay period date.');
  const isTeacher=String(selectedWorker.job_title||'').toLowerCase().includes('teacher'),periodMonth=Number(period.slice(5,7));
  if(isTeacher&&[4,8,12].includes(periodMonth))throw new Error('Teachers are not paid in April, August, or December. Record the applicable term-end pay under March, July or November.');
  const val=id=>{const raw=$(id).value.trim();return raw===''?0:Number(raw)};
  const amounts={basic:val('basicPay'),allow:val('allowances'),overtime:val('overtimePay'),bonus:val('bonusPay'),commission:val('commissionPay'),advance:val('advanceDeduction'),other:val('otherDeductions')};
  if(Object.values(amounts).some(n=>!Number.isFinite(n)||n<0||Math.abs(n*100-Math.round(n*100))>1e-7))throw new Error('All payroll amounts must be non-negative and no more than two decimal places.');
  const basicC=Math.round(amounts.basic*100),grossC=basicC+Math.round(amounts.allow*100)+Math.round(amounts.overtime*100)+Math.round(amounts.bonus*100)+Math.round(amounts.commission*100),napsaC=isTeacher?Math.round(basicC*0.05):0,advanceC=Math.round(amounts.advance*100),otherC=Math.round(amounts.other*100),netC=grossC-napsaC-advanceC-otherC;
  if(netC<0)throw new Error('Deductions cannot exceed gross pay.');
  const status=$('paymentStatus').value,paymentDate=$('payrollPaymentDate').value||null;
  if(paymentDate&&!window.gcIsValidIsoDateV98(paymentDate))throw new Error('Enter a valid payroll payment date.');
  if(status==='Paid'&&!paymentDate)throw new Error('Enter the actual payment date before marking payroll as Paid.');
  if(paymentDate&&paymentDate<period)throw new Error('Payment date cannot be earlier than the pay period date.');
  if(status==='Paid'&&paymentDate>today)throw new Error('A payroll record marked Paid cannot have a future payment date.');
  const dueMonth=({3:5,7:9,11:1})[periodMonth],dueYear=Number(period.slice(0,4))+(periodMonth===11?1:0);if(isTeacher&&dueMonth&&paymentDate&&(Number(paymentDate.slice(5,7))!==dueMonth||Number(paymentDate.slice(0,4))!==dueYear))throw new Error('Teacher contract: March pay is paid in May, July pay in September, and November pay in January of the following year.');
  const existingPayroll=await sb.from('payroll_records').select('id').eq('user_id',user.id).eq('worker_id',Number(workerId)).eq('pay_period',period).limit(1);
  if(existingPayroll.error)throw new Error('Could not check for an existing payroll record: '+existingPayroll.error.message);
  if((existingPayroll.data||[]).length)throw new Error('A payroll record already exists for this worker and pay period. Edit the existing record instead of adding a duplicate.');
  const row={user_id:user.id,worker_id:Number(workerId),pay_period:period,basic_pay:basicC/100,allowances:Math.round(amounts.allow*100)/100,overtime_pay:Math.round(amounts.overtime*100)/100,bonus_pay:Math.round(amounts.bonus*100)/100,commission_pay:Math.round(amounts.commission*100)/100,gross_pay:grossC/100,paye_amount:0,napsa_rate:isTeacher?5:0,napsa_amount:napsaC/100,nhima_amount:0,advance_deduction:advanceC/100,other_deductions:otherC/100,net_pay:netC/100,payment_status:status,payment_method:$('payrollMethod').value,payment_date:paymentDate,payment_reference:$('payrollReference').value.trim()||null,approved_at:status==='Approved'||status==='Paid'?new Date().toISOString():null};
  const {error}=await sb.from('payroll_records').insert(row);if(error)throw error;
  form.reset();$('payPeriod').value=today;$('payrollPaymentDate').value=today;['allowances','overtimePay','bonusPay','commissionPay','advanceDeduction','otherDeductions'].forEach(id=>$(id).value='0');calcNetPay();
  try{await loadRecords();toast('Payroll record saved')}catch(refreshError){appAlert('Payroll record was saved, but the register did not refresh. Do not add it again; refresh the page. '+(refreshError?.message||''))}
 }catch(error){appAlert('Payroll record could not be saved: '+(error?.message||String(error)))}
 finally{form.dataset.saving='false';if(button){button.disabled=false;button.textContent=button.dataset.oldText||'Save payroll record'}}
});
window.gcPayrollStatusLocksV107=window.gcPayrollStatusLocksV107||new Set();
window.togglePayrollStatus=async id=>{
 const key=String(id);if(window.gcPayrollStatusLocksV107.has(key))return;window.gcPayrollStatusLocksV107.add(key);
 try{
  if(userRole!=='administrator'||!user?.id)throw new Error('Administrator access is required to change payroll status.');
  const latest=await sb.from('payroll_records').select('id,worker_id,pay_period,payment_status,payment_date').eq('id',id).eq('user_id',user.id).maybeSingle();if(latest.error)throw latest.error;if(!latest.data)throw new Error('Payroll record not found. Refresh the register.');
  const r=latest.data,current=String(r.payment_status||'Pending Review'),next=current==='Pending Review'?'Approved':current==='Approved'?'Paid':'Pending Review',w=workers.find(x=>String(x.id)===String(r.worker_id));
  if(next==='Paid'&&String(w?.job_title||'').toLowerCase().includes('teacher')&&[4,8,12].includes(Number(String(r.pay_period||'').slice(5,7))))throw new Error('Teachers are not paid in April, August, or December.');
  const dueMonth=({3:5,7:9,11:1})[Number(String(r.pay_period||'').slice(5,7))];
  if(next==='Paid'&&String(w?.job_title||'').toLowerCase().includes('teacher')&&dueMonth&&Number(String(r.payment_date||today).slice(5,7))!==dueMonth)throw new Error('Teacher contract: March pay is paid in May, July pay in September, and November pay in January. Update the payment date first.');
  if(!await themedConfirm(`Move this payroll record to ${next}?`))return;
  const payload={payment_status:next,approved_at:next==='Approved'||next==='Paid'?new Date().toISOString():null,payment_date:next==='Paid'?(r.payment_date||today):r.payment_date};
  const update=await sb.from('payroll_records').update(payload).eq('id',id).eq('user_id',user.id).eq('payment_status',current).select('id,payment_status').maybeSingle();
  if(update.error){const check=await sb.from('payroll_records').select('id,payment_status').eq('id',id).eq('user_id',user.id).maybeSingle();if(check.error)throw new Error('The status update response was uncertain. Refresh payroll and check before trying again. '+update.error.message+'; '+check.error.message);if(check.data?.payment_status!==next)throw update.error;}
  else if(!update.data||update.data.payment_status!==next)throw new Error('The payroll status was not changed. Another update may have happened; refresh the register.');
  try{await loadRecords();toast(`Payroll marked ${next.toLowerCase()}`)}catch(refreshError){appAlert(`Payroll was marked ${next.toLowerCase()}, but the register did not refresh. Do not change it again; refresh the page. ${refreshError?.message||''}`)}
 }catch(error){appAlert('Payroll status could not be updated or confirmed: '+(error?.message||String(error)))}
 finally{window.gcPayrollStatusLocksV107.delete(key)}
};

window.printPayrollSlip=id=>{const r=payrollRecords.find(x=>String(x.id)===String(id));if(!r)return;const w=workers.find(x=>String(x.id)===String(r.worker_id))||{};const lines=[['Basic pay',r.basic_pay],['Allowances',r.allowances],['Overtime',r.overtime_pay],['Bonus',r.bonus_pay],['Commission',r.commission_pay],['Gross pay',r.gross_pay],['Teacher NAPSA (5% of basic pay)',r.napsa_amount],['Advance / loan deduction',-Number(r.advance_deduction||0)],['Other deductions',-Number(r.other_deductions||0)],['NET PAY',r.net_pay]];const win=window.open('','_blank','width=720,height=850');if(!win){appAlert('Allow pop-ups to print the payslip.');return}win.document.write(`<html><head><title>Payslip</title><style>body{font:14px Arial;color:#17324d;padding:28px}h1{color:#064b87}table{width:100%;border-collapse:collapse;margin-top:20px}td,th{padding:10px;border-bottom:1px solid #d6e1ec;text-align:left}td:last-child{text-align:right}.net{font-weight:bold;background:#edf5ff}@media print{button{display:none}}</style>
<style id="gc-copy-free-card-first-v61">
@media screen and (min-width:651px) {
  html[data-gc-device="laptop"] #app .content {padding-top:10px!important;}
  html[data-gc-device="laptop"] #app .page > .head.gc-page-actions-only {
    display:flex!important;align-items:center!important;justify-content:flex-end!important;
    gap:10px!important;margin:0 0 12px!important;padding:0!important;
    border:0!important;min-height:0!important;
  }
  html[data-gc-device="laptop"] #app .page > .head.gc-page-actions-only > button,
  html[data-gc-device="laptop"] #app .page > .head.gc-page-actions-only > .actions,
  html[data-gc-device="laptop"] #app .page > .head.gc-page-actions-only > .gc-report-head-actions {
    margin:0!important;max-width:100%!important;min-width:0!important;
  }
}
</style>

</head><body><h1>THE GRATEFUL COLLECTIVE</h1><h2>Employee Payslip</h2><p><b>Employee:</b> ${esc(w.full_name||'Worker')} &nbsp; <b>Job title:</b> ${esc(w.job_title||'')}</p><p><b>Department:</b> ${esc(gcAreaLabel(w.department||''))} &nbsp; <b>Period:</b> ${esc(r.pay_period||'')}</p><p><b>Status:</b> ${esc(r.payment_status||'Pending Review')} &nbsp; <b>Payment reference:</b> ${esc(r.payment_reference||'—')}</p><table><thead><tr><th>Pay item</th><th>Amount (ZMW)</th></tr></thead><tbody>${lines.map(([label,amount])=>`<tr class="${label==='NET PAY'?'net':''}"><td>${esc(label)}</td><td>${money(Math.abs(Number(amount||0)))}</td></tr>`).join('')}</tbody></table><p>Statutory amounts must be checked against current requirements. Keep this document confidential.</p><button onclick="window.print()">Print / Save as PDF</button>

<\/body></html>`);win.document.close()};
$('exportPayroll').onclick=()=>{const rows=[['Pay period','Worker','Job title','Department','Basic pay ZMW','Allowances ZMW','Overtime ZMW','Bonus ZMW','Commission ZMW','Gross pay ZMW','NAPSA deduction ZMW','Advance deduction ZMW','Other deductions ZMW','Net pay ZMW','Payment method','Payment date','Payment reference','Payment status'],...payrollRecords.map(r=>{const w=workers.find(x=>String(x.id)===String(r.worker_id));return [r.pay_period,w?.full_name||`Worker #${r.worker_id}`,w?.job_title||'',gcAreaLabel(w?.department||''),r.basic_pay,r.allowances,r.overtime_pay,r.bonus_pay,r.commission_pay,r.gross_pay,r.napsa_amount,r.advance_deduction,r.other_deductions,r.net_pay,r.payment_method,r.payment_date,r.payment_reference,r.payment_status]})];const data=rows.map(row=>row.map(v=>'"'+String(v??'').replace(/"/g,'""')+'"').join(',')).join('\r\n');const blob=new Blob(['\ufeff'+data],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='grateful-collective-payroll.csv';void 0;URL.revokeObjectURL(url)};

start();
if('serviceWorker' in navigator){window.addEventListener('load',async()=>{try{const reg=await navigator.serviceWorker.register(new URL('./service-worker.js',document.baseURI),{updateViaCache:'none'});await reg.update();/* Avoid automatic page reload when the service worker takes control; this was clearing the login form. */document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')reg.update().catch(()=>{})});window.addEventListener('focus',()=>reg.update().catch(()=>{}))}catch(e){console.warn('App update check unavailable',e)}})}
// Period report replacement: date-scoped summaries, with transfer records excluded.
function runReport(){
 const from=$('from').value,to=$('to').value,inRange=d=>(!from||String(d||'')>=from)&&(!to||String(d||'')<=to);
 reportData=transactions.filter(t=>inRange(t.date));
 const rentRange=rentPayments.filter(r=>inRange(r.payment_date));
 
 const tests=testPayments.filter(r=>inRange(r.payment_date)&&String(r.payment_status||'Paid').toLowerCase()==='paid');
 const payroll=payrollRecords.filter(r=>String(r.payment_status||'').toLowerCase()==='paid'&&inRange(r.payment_date||r.pay_period));
 const payrollPaid=payroll.filter(r=>String(r.payment_status||'').toLowerCase()==='paid');
 const payablePaidRange=payablePayments.filter(r=>inRange(r.payment_date));
 const shopSalesRange=(typeof gcShopSales!=='undefined'?gcShopSales:[]).filter(x=>x.status==='COMPLETED'&&inRange(x.sale_date)&&!x.transaction_id);
 const shopItemsRange=(typeof gcShopSaleItems!=='undefined'?gcShopSaleItems:[]).filter(i=>shopSalesRange.some(x=>String(x.id)===String(i.sale_id)));
 const shopCogs=shopItemsRange.reduce((sum,i)=>sum+Number(i.quantity||0)*Number(i.unit_cost||0),0);
 const shopLosses=(typeof gcMovements!=='undefined'?gcMovements:[]).filter(m=>['EXPENSE','DAMAGE','EXPIRED'].includes(String(m.movement_type||'').toUpperCase())&&inRange(m.movement_date)).reduce((sum,m)=>sum+Number(m.amount||0),0);
 const schoolTx=reportData.filter(t=>t.area==='School'&&String(t.type).toLowerCase()==='income');
 const periodIncome=total(reportData,'Income')+rentRange.reduce((a,r)=>a+Number(r.amount||0),0)+tests.reduce((a,r)=>a+Number(r.amount||0),0)+shopSalesRange.reduce((a,r)=>a+Number(r.total||0),0);
 const periodExpenses=total(reportData,'Expense')+payablePaidRange.reduce((a,r)=>a+Number(r.amount||0),0)+payrollPaid.reduce((a,r)=>a+Number(r.net_pay||0),0)+shopCogs+shopLosses;
 $('rIn').textContent=money(periodIncome);$('rOut').textContent=money(periodExpenses);$('rNet').textContent=money(periodIncome-periodExpenses);
 $('rExpensesSummary').textContent=money(total(reportData,'Expense'));$('rSchoolExpenses').textContent=money(reportData.filter(t=>t.area==='School'&&String(t.type).toLowerCase()==='expense').reduce((a,t)=>a+Number(t.amount||0),0));if($('rSchoolExpensesOps'))$('rSchoolExpensesOps').textContent=money(reportData.filter(t=>t.area==='School'&&String(t.type).toLowerCase()==='expense').reduce((a,t)=>a+Number(t.amount||0),0));
 $('rRentalsSummary').textContent=money(rentRange.reduce((a,r)=>a+Number(r.amount||0),0));
 $('rShopsSummary').textContent=money(reportData.filter(t=>t.area==='Shop'&&String(t.type).toLowerCase()==='income').reduce((a,t)=>a+Number(t.amount||0),0));
 $('rPayablesSummary').textContent=money(payables.filter(p=>inRange(p.due_date)).reduce((a,p)=>a+payableBalance(p),0));
 $('reportRows').innerHTML=tbl(txTable(reportData,false),'No transactions for this period.');
 $('rTestFees').textContent=money(tests.reduce((a,r)=>a+Number(r.amount||0),0));$('rPayroll').textContent=money(payroll.reduce((a,r)=>a+Number(r.net_pay||0),0));$('rPeople').textContent=pupils.length+' / '+workers.length;
 const schoolRows=[['Type','Date','Name / description','Amount (ZMW)','Status']];
 schoolTx.forEach(r=>schoolRows.push(['School payment',r.date,esc(r.description||r.category||'School receipt'),Number(r.amount||0),esc(r.type||'Income')]));
 reportData.filter(r=>r.area==='School'&&String(r.type).toLowerCase()==='expense').forEach(r=>schoolRows.push(['School expense',r.date,esc((r.category||'School expense')+' — '+(r.description||'')),-Number(r.amount||0),'Paid / recorded']));
 
 tests.forEach(r=>{const t=schoolTests.find(x=>String(x.id)===String(r.test_id)),p=pupils.find(x=>String(x.id)===String(r.pupil_id));schoolRows.push(['Test fee',r.payment_date,esc((p?.full_name||('Pupil #'+r.pupil_id))+' — '+(t?.test_name||('Test #'+r.test_id))),Number(r.amount||0),'Paid'])});
 payroll.forEach(r=>{const w=workers.find(x=>String(x.id)===String(r.worker_id));schoolRows.push(['Payroll',r.payment_date||r.pay_period,esc(w?.full_name||('Worker #'+r.worker_id)),Number(r.net_pay||0),'Paid'])});
 payablePaidRange.forEach(r=>{const p=payables.find(x=>String(x.id)===String(r.payable_id)),s=suppliers.find(x=>String(x.id)===String(p?.supplier_id));schoolRows.push(['Supplier payment',r.payment_date,esc((s?.name||'Supplier')+' — '+(p?.invoice_number||'')),Number(r.amount||0),'Paid'])});
 shopSalesRange.forEach(r=>schoolRows.push(['Shop sale',r.sale_date,esc((r.shop||'Shop')+' — '+(r.receipt_number||r.customer_name||'Sale')),Number(r.total||0),'Completed']));
 shopItemsRange.forEach(i=>{const sale=shopSalesRange.find(x=>String(x.id)===String(i.sale_id));if(sale)schoolRows.push(['Shop cost of goods sold',sale.sale_date,esc(sale.receipt_number||sale.shop||'Shop sale'),-Number(i.quantity||0)*Number(i.unit_cost||0),'Recorded'])});
 $('schoolReportRows').innerHTML=tbl(schoolRows,'No school records for this period.');
}
$('run').onclick=runReport;
;
/* GC bundle script 07: unnamed */
// Additive GC financial controls. Requires GC_ENHANCEMENTS.sql to be applied first.
let gcTransfers=[],gcReconciliations=[],gcProducts=[],gcMovements=[],gcAudit=[],gcProductCostHistory=[],gcShopSales=[],gcShopSaleItems=[],gcShopCustomers=[],gcShopCustomerPayments=[];
const gcChannels=['Bank','Cash','Airtel Money','MTN MoMo'];
const gcOrigLoadRecords=loadRecords;
loadRecords=async function(){
 if(!sb||!user){await gcOrigLoadRecords();return;}
 // Main registers and the independent Shop/stock/audit datasets do not depend on
 // one another. Start both groups together so neither group adds a full network wait.
 const coreLoad=gcOrigLoadRecords();
 const extraLoad=gcLoadExtra();
 const [coreResult,extraResult]=await Promise.allSettled([coreLoad,extraLoad]);
 if(coreResult.status==='rejected')throw coreResult.reason;
 if(extraResult.status==='rejected')throw extraResult.reason;
 gcRenderExtra();renderMoneyChannels();
 window.dispatchEvent(new Event('gcWorkingCapitalSourcesUpdated'));
};
async function gcSelectAll(table, orderColumn, pageSize=1000){
 const rows=[]; for(let from=0; ; from+=pageSize){let q=sb.from(table).select('*');if(orderColumn)q=q.order(orderColumn,{ascending:false});q=q.order('id',{ascending:true});const {data,error}=await q.range(from,from+pageSize-1);if(error)throw new Error(`${table}: ${error.message}`);const batch=data||[];rows.push(...batch);if(batch.length<pageSize)break;}return rows;
}
async function gcLoadExtra(){
 const specs=userRole==='administrator'?[['gc_transfers','transfer_date'],['gc_reconciliation','as_of_date'],['gc_shop_products','product_name'],['gc_shop_movements','movement_date'],['gc_audit_log','changed_at']]:[];
 let vals=[];
 try{
  const [,extraRows]=await Promise.all([
   gcLoadShopAdvanced(),
   Promise.all(specs.map(([t,o])=>gcSelectAll(t,o)))
  ]);
  vals=extraRows;
 }catch(err){appAlert('Some shop/finance records could not be loaded: '+err.message);throw err;}
 gcTransfers=[];gcReconciliations=[];gcProducts=[];gcMovements=[];gcAudit=[];gcProductCostHistory=[];
 if(userRole==='administrator'){[gcTransfers,gcReconciliations,gcProducts,gcMovements,gcAudit,gcProductCostHistory]=vals;}
}
function gcChannelKey(m){let s=String(m||'').toLowerCase();if(s.includes('airtel'))return 'Airtel Money';if(s.includes('mtn'))return 'MTN MoMo';if(s.includes('cash'))return 'Cash';if(s.includes('bank'))return 'Bank';return null}
function gcTransferImpact(channel,sinceDate,throughDate){return gcTransfers.filter(t=>(!sinceDate||String(t.transfer_date||'')>=sinceDate)&&(!throughDate||String(t.transfer_date||'')<=throughDate)).reduce((sum,t)=>sum+(t.from_channel===channel?-Number(t.amount):t.to_channel===channel?Number(t.amount):0),0)}
function gcAutomaticPayableChannelV121(payment){
 const allowed=['Cash','Bank','Airtel Money','MTN MoMo'];
 if(allowed.includes(String(payment?.method||'')))return payment.method;
 if(String(payment?.payment_source||'').toLowerCase()!=='scheduled_daily')return null;
 const invoice=(payables||[]).find(p=>String(p.id)===String(payment.payable_id));
 if(!invoice||typeof gcReadInvoiceMetadata!=='function')return null;
 const meta=gcReadInvoiceMetadata(invoice),channel=String(meta.repayment_channel||'');
 const effectiveDate=String(payment.scheduled_date||payment.payment_date||'').slice(0,10);
 const startDate=String(meta.repayment_channel_start_date||'').slice(0,10);
 // Only infer the account where the saved invoice metadata proves the channel
 // was selected and effective on the scheduled repayment date.
 return allowed.includes(channel)&&/^\d{4}-\d{2}-\d{2}$/.test(startDate)&&effectiveDate>=startDate?channel:null;
}
function gcRecordedBalance(channel,sinceDate,throughDate){
 let n=0;const txRows=Array.isArray(transactions)?transactions:[],txIds=new Set(txRows.map(row=>String(row.id))),matched=new Set();
 const rows=name=>{try{return Array.isArray(window[name])?window[name]:[]}catch(_){return []}};
 const norm=v=>String(v||'').trim().toLowerCase().replace(/[^a-z0-9]+/g,' ');
 const amt=(r,keys)=>{for(const k of keys){if(r&&r[k]!==undefined&&r[k]!==null&&r[k]!==''){const v=Number(r[k]);return Number.isFinite(v)?v:0}}return 0};
 const meth=r=>r?.payment_method||r?.refund_method||r?.method||r?.paid_via||r?.channel||'';
 const date=(r,keys)=>{for(const k of keys){if(r&&r[k])return String(r[k]).slice(0,10)}return ''};
 const inRange=d=>(!sinceDate||String(d||'').slice(0,10)>=String(sinceDate).slice(0,10))&&(!throughDate||String(d||'').slice(0,10)<=String(throughDate).slice(0,10));
 const aliasesMatch=(t,aliases)=>new Set(aliases.map(norm)).has(norm(t.area));
 function mirrored(aliases,type,d,amount){
  const keyDate=String(d||'').slice(0,10);
  const idx=txRows.findIndex((t,i)=>!matched.has(i)&&String(t.type||'').toLowerCase()===String(type).toLowerCase()&&aliasesMatch(t,aliases)&&String(t.date||'').slice(0,10)===keyDate&&gcChannelKey(t.method)===channel&&Math.abs(Number(t.amount||0)-Number(amount||0))<0.005);
  if(idx>=0){matched.add(idx);return true}return false;
 }
 function add(row,type,aliases,amount,d,sign=1,customMirror=null){
  const value=Number(amount||0),when=String(d||'').slice(0,10);
  if(!(value>0)||!Number.isFinite(value)||!inRange(when)||gcChannelKey(meth(row))!==channel)return;
  // An explicit source link is authoritative when its accounting row is loaded.
  const linkedTransactionId=row?.transaction_id||row?.accounting_transaction_id;
  if(linkedTransactionId&&txIds.has(String(linkedTransactionId)))return;
  if(customMirror?customMirror(row):mirrored(aliases,type,when,value))return;
  n+=value*sign;
 }
 // The general ledger is the primary source. Section records are added only when no linked
 // or equivalent ledger transaction exists, so the same receipt/payment cannot be counted twice.
 txRows.forEach(t=>{const kind=String(t.type||'').toLowerCase(),value=Number(t.amount||0);if(inRange(t.date)&&gcChannelKey(t.method)===channel&&value>0){if(kind==='income')n+=value;else if(kind==='expense')n-=value}});
 const hasRentPaymentMirror=payment=>{
  const tenant=(tenants||[]).find(t=>String(t.id)===String(payment.rental_unit_id));
  const idx=txRows.findIndex((tx,i)=>!matched.has(i)&&window.gcRentalPaymentMatchesTransaction(payment,tenant,tx));
  if(idx>=0){matched.add(idx);return true}
  return false;
 };
 (rentPayments||[]).forEach(r=>add(r,'Income',['rent','rental','rentals'],amt(r,['amount','amount_paid','paid_amount']),date(r,['payment_date','paid_at','created_at']),1,hasRentPaymentMirror));
 
 function hasTestPaymentMirror(payment){
  const pupil=(pupils||[]).find(p=>String(p.id)===String(payment.pupil_id));
  const test=(schoolTests||[]).find(t=>String(t.id)===String(payment.test_id));
  const idx=txRows.findIndex((tx,i)=>!matched.has(i)&&window.gcSchoolTestPaymentMatchesTransaction(payment,tx,pupil,test));
  if(idx>=0){matched.add(idx);return true}
  return false;
 }
 (testPayments||[]).filter(r=>String(r.payment_status||'Paid').trim().toLowerCase()==='paid').forEach(r=>add(r,'Income',['school','tests','test fees'],amt(r,['amount','amount_paid']),date(r,['payment_date','paid_at','created_at']),1,hasTestPaymentMirror));
 const hasPayrollMirror=payment=>{
  const worker=(workers||[]).find(w=>String(w.id)===String(payment.worker_id));
  const idx=txRows.findIndex((tx,i)=>!matched.has(i)&&window.gcPayrollLedgerMatchesTransaction(payment,worker,tx));
  if(idx>=0){matched.add(idx);return true}
  return false;
 };
 (payrollRecords||[]).filter(r=>/^(paid|complete|completed)$/i.test(String(r.payment_status||r.status||'').trim())).forEach(r=>add(r,'Expense',['payroll','workers payroll','workers and payroll'],amt(r,['net_pay','amount_paid','amount']),date(r,['payment_date','paid_date','pay_date','pay_period']),-1,hasPayrollMirror));
 const hasPayableMirror=(payment,methodOverride)=>{
  const payable=(payables||[]).find(p=>String(p.id)===String(payment.payable_id));
  const supplier=(suppliers||[]).find(s=>String(s.id)===String(payable?.supplier_id));
  const idx=txRows.findIndex((tx,i)=>!matched.has(i)&&window.gcPayableLedgerMatchesTransaction(payment,payable,supplier,tx,methodOverride));
  if(idx>=0){matched.add(idx);return true}
  return false;
 };
 (payablePayments||[]).forEach(r=>{
  const effectiveChannel=gcAutomaticPayableChannelV121(r);
  const accountRow=effectiveChannel&&gcChannelKey(meth(r))!==effectiveChannel?{...r,method:effectiveChannel}:r;
  // Manual and scheduled supplier payments each reduce their actual selected channel once.
  add(accountRow,'Expense',['trade payables','payables','supplier','suppliers'],amt(r,['amount','amount_paid','paid_amount']),date(r,['scheduled_date','payment_date','paid_at','created_at']),-1,row=>hasPayableMirror(row,effectiveChannel));
 });
 const sales=rows('gcShopSales'),creditPayments=rows('gcShopCustomerPayments'),refunds=rows('gcShopRefunds');
 const hasShopSaleMirror=(sale,amount=amt(sale,['amount_paid','paid_amount']))=>{
  const idx=txRows.findIndex((tx,i)=>!matched.has(i)&&window.gcShopLedgerTransactionMatchesTransaction(sale,sale,tx,'sale',amount));
  if(idx>=0){matched.add(idx);return true}
  return false;
 };
 const hasShopCreditMirror=(payment,sale)=>{
  const idx=txRows.findIndex((tx,i)=>!matched.has(i)&&window.gcShopLedgerTransactionMatchesTransaction(payment,sale,tx,'credit-payment'));
  if(idx>=0){matched.add(idx);return true}
  return false;
 };
 const hasShopRefundMirror=refund=>{
  const sale=sales.find(row=>String(row.id)===String(refund.sale_id));
  const idx=txRows.findIndex((tx,i)=>!matched.has(i)&&window.gcShopLedgerTransactionMatchesTransaction(refund,sale,tx,'refund'));
  if(idx>=0){matched.add(idx);return true}
  return false;
 };
 sales.filter(r=>String(r.status||'').toUpperCase()==='COMPLETED').forEach(s=>{
  if(String(s.payment_method||'').trim().toLowerCase()==='credit'){
   const related=creditPayments.filter(p=>String(p.sale_id)===String(s.id));
   if(related.length)related.forEach(r=>add(r,'Income',['shop','shops'],amt(r,['amount','amount_paid','payment_amount']),date(r,['payment_date','created_at']),1,p=>hasShopCreditMirror(p,s)));
   else add(s,'Income',['shop','shops'],amt(s,['amount_paid','paid_amount']),date(s,['sale_date','created_at']),1,row=>hasShopSaleMirror(row));
  }else add(s,'Income',['shop','shops'],amt(s,['amount_paid','paid_amount']),date(s,['sale_date','created_at']),1,row=>hasShopSaleMirror(row));
 });
 refunds.forEach(r=>add(r,'Expense',['shop','shops'],amt(r,['amount','refund_amount']),date(r,['refund_date','created_at']),-1,hasShopRefundMirror));
 // Transfers alter the balance of individual channels, but are not company income or expenses.
 return n+gcTransferImpact(channel,sinceDate,throughDate);
}
window.gcRecordedBalance=gcRecordedBalance;
function gcRenderExtra(){
 const recon=[['Channel','Movement dated on/after opening date','Opening balance','Recorded balance','Actual balance','Difference','Opening date']];gcChannels.forEach(c=>{const r=gcReconciliations.filter(x=>x.channel===c&&String(x.as_of_date||'')<=today).sort((a,b)=>String(b.as_of_date).localeCompare(String(a.as_of_date)))[0];const movement=gcRecordedBalance(c,r?.as_of_date||null),opening=Number(r?.opening_balance||0),actual=r?Number(r.actual_balance||0):null,recorded=opening+movement;recon.push([c,money(movement),money(opening),money(recorded),r?money(actual):'Not entered',r?money(actual-recorded):'—',r?.as_of_date||'—'])});$('gcReconcileRows').innerHTML=tbl(recon);
 $('gcTransferRows').innerHTML=tbl([['Date','From','To','Amount','Reference / notes','Action'],...gcTransfers.map(t=>[esc(t.transfer_date),esc(t.from_channel),esc(t.to_channel),money(t.amount),esc(t.reference||t.notes||''),`<button class="danger small" onclick="gcDeleteTransfer(${t.id})">Delete</button>`])],'No transfers recorded.');
 const arrears=[];
 const todayKey=String(today||new Date().toISOString().slice(0,10));
 const schoolArrears=typeof window.gcGetSchoolFeeArrearsByPupil==='function'?window.gcGetSchoolFeeArrearsByPupil():[];
 schoolArrears.filter(row=>Number(row.balance)>0).forEach(row=>arrears.push(['SCHOOL FEES',`${row.name||'Pupil'} — ${row.className||'No grade'}`,'—',money(row.balance),'PUPILS','—']));
 // Group overdue periods by rental unit so the destructive unit-level action is shown once, not once per month.
 tenants.forEach(t=>{const overduePeriods=rentalPeriods(t).filter(p=>p.balance>0&&p.dueDate<=todayKey);if(!overduePeriods.length)return;const overdueTotal=overduePeriods.reduce((sum,p)=>sum+Number(p.balance||0),0),firstDue=overduePeriods.map(p=>p.dueDate).sort()[0];arrears.push(['RENTAL ARREARS',`${t.building||'Property'} / ${t.tenant_name||'Tenant'} · ${overduePeriods.length} overdue period(s)`,firstDue,money(overdueTotal),'RENTALS',`<button class="danger small" type="button" onclick="delTenant('${String(t.id).replace(/'/g, '&#39;')}')">Delete unit</button>`])});
 payables.filter(p=>payableBalance(p)>0).forEach(p=>{const supplier=suppliers.find(x=>String(x.id)===String(p.supplier_id)),due=String(p.due_date||''),status=due&&due<todayKey?'OVERDUE':due&&due===todayKey?'DUE TODAY':'OPEN';arrears.push([`TRADE PAYABLE · ${status}`,`${supplierDisplayName(supplier)} / ${p.invoice_number||('Invoice #'+p.id)}`,due||'—',money(payableBalance(p)),'TRADE PAYABLES','—'])});
 suppliers.filter(s=>Number(s.opening_balance||0)>0).forEach(s=>arrears.push(['SUPPLIER OPENING BALANCE',supplierDisplayName(s),'—',money(s.opening_balance),'TRADE PAYABLES','—']));
 gcShopSales.filter(s=>String(s.status||'').toUpperCase()==='COMPLETED'&&String(s.payment_method||'').toLowerCase()==='credit').forEach(s=>{const balance=Math.max(0,Number(s.total||0)-Number(s.amount_paid||0));if(balance>0)arrears.push(['SHOP CREDIT',`${s.customer_name||'Customer'} — ${s.receipt_number||s.id}`,s.sale_date||'—',money(balance),'SHOPS','—'])});
 const receivableSnapshot=typeof window.gcGetWorkingCapitalSnapshot==='function'?window.gcGetWorkingCapitalSnapshot():null;
 if(receivableSnapshot&&receivableSnapshot.tradeReceivables!==null&&Number(receivableSnapshot.tradeReceivables)>0){
  arrears.push(['TRADE RECEIVABLES','Outstanding customer invoices','—',money(receivableSnapshot.tradeReceivables),'RECEIVABLES','—']);
 }
 $('gcArrearsRows').innerHTML=tbl([['Section / status','Person / reference','Due date','Outstanding','Go to','Action'],...arrears],'No outstanding balances were found in school fees, overdue rent, supplier invoices, shop credit or trade receivables.');
 if(typeof window.gcRefreshDashboardFinancials==='function')window.gcRefreshDashboardFinancials();
 $('gcAuditRows').innerHTML=tbl([['Timestamp','Table','Record','Action','Changed by','Previous values','New values'],...gcAudit.map(a=>[esc(String(a.changed_at||'').replace('T',' ').slice(0,19)),esc(a.table_name),esc(a.record_id||''),esc(a.action),esc(a.changed_by||''),`<details><summary>View old</summary><pre>${esc(JSON.stringify(a.old_values,null,2)||'—')}</pre></details>`,`<details><summary>View new</summary><pre>${esc(JSON.stringify(a.new_values,null,2)||'—')}</pre></details>`])],'No audit events yet.');
 const oldProd=$('gcMovementProduct').value;$('gcMovementProduct').innerHTML='<option value="">Select product</option>'+gcProducts.filter(p=>p.is_active!==false).map(p=>`<option value="${p.id}">${esc(gcAreaLabel(p.shop))} — ${esc(p.product_name)} (qty ${p.quantity})</option>`).join('');if(gcProducts.some(p=>String(p.id)===oldProd))$('gcMovementProduct').value=oldProd;
 const stockQ=($('gcStockSearch')?.value||'').toLowerCase().trim(),stockShop=$('gcStockShopFilter')?.value||'',stockStatus=$('gcStockStatusFilter')?.value||'';const filteredProducts=gcProducts.filter(p=>(!stockShop||p.shop===stockShop)&&(!stockStatus||(stockStatus==='out'?Number(p.quantity)<=0:Number(p.quantity)>0&&Number(p.quantity)<=Number(p.reorder_level||0)))&&(!stockQ||gcSearchMatches([p.product_name,p.product_code,p.barcode,p.category,p.supplier_name,p.shop,p.quantity,p.reorder_level,p.unit_cost,p.selling_price,p.is_active],stockQ)));$('gcStockRows').innerHTML=tbl([['Shop','Product / code','Category / supplier','Quantity','Alert at','Unit cost','Selling price','Stock value','Last movement','Last sale','Actions'],...filteredProducts.map(p=>[esc(p.shop),esc(p.product_name)+(p.product_code?`<div class="small muted">${esc(p.product_code)} ${p.barcode?'· '+esc(p.barcode):''}</div>`:''),esc(p.category||'—')+'<div class="small muted">'+esc(p.supplier_name||'')+'</div>',Number(p.quantity),Number(p.reorder_level||0),money(p.unit_cost),money(p.selling_price),money(Number(p.quantity)*Number(p.unit_cost)),esc(gcMovements.filter(m=>String(m.product_id)===String(p.id)).map(m=>m.movement_date).sort().slice(-1)[0]||'—'),esc(gcShopSales.filter(s=>s.status==='COMPLETED'&&gcShopSaleItems.some(i=>String(i.sale_id)===String(s.id)&&String(i.product_id)===String(p.id))).map(s=>s.sale_date).sort().slice(-1)[0]||'—'),`<button class="soft small" onclick="gcEditProduct(${p.id})">Edit</button> <button class="danger small" onclick="gcDeleteProduct(${p.id})">Delete</button> <button class="soft small" onclick="gcAdjustStock(${p.id},'DAMAGE')">Damage</button> <button class="soft small" onclick="gcAdjustStock(${p.id},'EXPIRED')">Expired</button>`])],'No stock items match this filter.');gcSetSearchFeedback('gcStockSearch',stockQ,filteredProducts.length,gcProducts.length,'products');const low=gcProducts.filter(p=>Number(p.quantity)<=Number(p.reorder_level||0));$('gcLowStockRows').innerHTML=tbl([['Shop','Product','In stock','Alert at','Replenishment cost','Status'],...low.map(p=>[esc(p.shop),esc(p.product_name),Number(p.quantity),Number(p.reorder_level||0),money(Math.max(0,Number(p.reorder_level||0)-Number(p.quantity))*Number(p.unit_cost||0)),Number(p.quantity)<=0?'OUT OF STOCK':'LOW STOCK'])],'All products are above their low-stock threshold.');
 const movementRows=[['Date','Shop','Product','Type','Quantity','Unit price / cost','Amount','Notes']];const mFrom=$('gcMovementFrom')?.value||'',mTo=$('gcMovementTo')?.value||'';if(mFrom&&mTo&&mFrom>mTo){$('gcMovementRows').innerHTML='<p class="hint">Start date must be on or before end date.</p>';return}gcMovements.filter(m=>(!mFrom||m.movement_date>=mFrom)&&(!mTo||m.movement_date<=mTo)).forEach(m=>{const p=gcProducts.find(x=>String(x.id)===String(m.product_id));movementRows.push([esc(m.movement_date),esc(m.shop),esc(p?.product_name||'Deleted product'),esc(m.movement_type),Number(m.quantity||0),money(m.unit_price),money(m.amount),esc(m.description||'')])});$('gcMovementRows').innerHTML=tbl(movementRows,'No stock movements recorded.');
 const activeStockValue=gcProducts.filter(p=>p.is_active!==false).reduce((n,p)=>n+Number(p.quantity||0)*Number(p.unit_cost||0),0),archivedStockValue=gcProducts.filter(p=>p.is_active===false).reduce((n,p)=>n+Number(p.quantity||0)*Number(p.unit_cost||0),0);const completedSales=gcShopSales.filter(s=>s.status==='COMPLETED');const sales=completedSales.reduce((a,s)=>a+Number(s.total||0),0),cost=gcShopSaleItems.filter(i=>completedSales.some(s=>String(s.id)===String(i.sale_id))).reduce((a,i)=>a+Number(i.quantity||0)*Number(i.unit_cost||0),0),shopExpenses=gcMovements.filter(m=>m.movement_type==='EXPENSE').reduce((a,m)=>a+Number(m.amount||0),0),stockLoss=gcMovements.filter(m=>['DAMAGE','EXPIRED'].includes(m.movement_type)).reduce((a,m)=>a+Number(m.amount||0),0);if($('gcProfitSummary'))$('gcProfitSummary').textContent=`Recorded completed-sale revenue: ${money(sales)} · Historical cost of goods sold: ${money(cost)} · Item-linked expenses: ${money(shopExpenses)} · Damage/expiry stock loss: ${money(stockLoss)} · Estimated gross profit after listed expenses and stock losses: ${money(sales-cost-shopExpenses-stockLoss)}. Cancelled sales are excluded. Active stock value: ${money(activeStockValue)} · Archived stock value: ${money(archivedStockValue)}.`;gcRenderShopAdvanced();
}
// Trade receivables are loaded by a later module in the loadRecords chain.
// Re-render the arrears table when that module has refreshed working-capital data.
window.addEventListener('gcWorkingCapitalSourcesUpdated',()=>{
 if(userRole==='administrator'&&typeof gcRenderExtra==='function'){
  setTimeout(()=>{try{gcRenderExtra()}catch(err){console.warn('Arrears table refresh failed:',err)}},0);
 }
});
async function gcLoadShopAdvanced(){
 if(!sb||!user||userRole!=='administrator')return;
 const specs=[['gc_shop_sales','sale_date'],['gc_shop_sale_items','id'],['gc_shop_customers','customer_name'],['gc_shop_customer_payments','payment_date']];
 const [rs,refunds]=await Promise.all([Promise.all(specs.map(([t,o])=>gcSelectAll(t,o))),gcSelectAll('gc_shop_refunds','refund_date').catch(err=>{console.warn('Optional shop refund register unavailable:',err.message);return []})]);
 const names=['gcShopSales','gcShopSaleItems','gcShopCustomers','gcShopCustomerPayments'];
 rs.forEach((rows,i)=>{window[names[i]]=rows||[]});window.gcShopRefunds=refunds||[];
 gcShopSales=window.gcShopSales||[];gcShopSaleItems=window.gcShopSaleItems||[];gcShopCustomers=window.gcShopCustomers||[];gcShopCustomerPayments=window.gcShopCustomerPayments||[];
}
function gcShopReceipt(s){const items=gcShopSaleItems.filter(i=>String(i.sale_id)===String(s.id));const lines=items.map(i=>`<p>${esc(i.product_name||'Product')} × ${Number(i.quantity||0)} @ ${money(i.unit_price)} = ${money(i.line_total)}</p>`).join('');return `<div style="font-family:monospace;max-width:420px;margin:auto;padding:16px;background:white;color:#111"><h2 style="text-align:center">THE GRATEFUL COLLECTIVE</h2><h3 style="text-align:center">${esc(gcAreaLabel(s.shop))} RECEIPT</h3><p>Receipt: ${esc(s.receipt_number||s.id)}<br>Date: ${esc(s.sale_date)}<br>Status: ${esc(s.status||'COMPLETED')}<br>Customer: ${esc(s.customer_name||'Walk-in customer')}</p><hr>${lines||'<p>Item details unavailable</p>'}<hr><p>Subtotal: ${money(s.subtotal)}<br>Discount: ${money(s.discount)}<br><b>Total: ${money(s.total)}</b><br>Paid: ${money(s.amount_paid)}<br>Balance: ${money(Math.max(0,Number(s.total||0)-Number(s.amount_paid||0)))}</p><p>Payment: ${esc(s.payment_method||'')}</p>${gcShopCustomerPayments.filter(p=>String(p.sale_id)===String(s.id)).map(p=>`<p>Credit payment: ${esc(p.payment_date)} · ${esc(p.payment_method)} · ${money(p.amount)}</p>`).join('')}<p style="text-align:center">Thank you!</p></div>`}
function gcRenderShopAdvanced(){
 if(!$('gcSalesRows'))return;
 const q=($('gcSalesSearch')?.value||'').toLowerCase().trim(),shop=$('gcSalesShopFilter')?.value||'';
 const sales=gcShopSales.filter(s=>(!shop||s.shop===shop)&&(!q||gcSearchMatches([s.receipt_number,s.shop,s.customer_name,s.customer_phone,s.sale_date,s.payment_method,s.status,s.cancellation_reason,s.notes,gcShopSaleItems.filter(i=>String(i.sale_id)===String(s.id)).map(i=>i.product_name).join(' ')],q)));
 $('gcSalesRows').innerHTML=tbl([['Date','Receipt','Shop','Customer','Total','Paid','Balance','Method','Status / cancellation','Actions'],...sales.map(s=>[esc(s.sale_date),esc(s.receipt_number||s.id),esc(s.shop),esc(s.customer_name||'Walk-in'),money(s.total),money(s.amount_paid),money(Math.max(0,Number(s.total||0)-Number(s.amount_paid||0))),esc(s.payment_method||''),esc(s.status==='CANCELLED'?(s.cancellation_reason?'CANCELLED — '+s.cancellation_reason:'CANCELLED'):(s.status||'COMPLETED')),`<button class="soft small" onclick="gcPrintReceipt(${s.id})">Receipt</button> ${s.status==='COMPLETED'?`<button class="soft small" onclick="gcCancelSale(${s.id})">Cancel</button>`:''}`])],'No sales recorded yet.');gcSetSearchFeedback('gcSalesSearch',q,sales.length,gcShopSales.length,'sales');
 $('gcCustomerRows').innerHTML=tbl([['Customer','Phone','Credit outstanding','Notes'],...gcShopCustomers.map(c=>{const due=gcShopSales.filter(s=>String(s.customer_id)===String(c.id)&&s.status==='COMPLETED'&&s.payment_method==='Credit').reduce((a,s)=>a+Math.max(0,Number(s.total||0)-Number(s.amount_paid||0)),0);return [esc(c.customer_name),esc(c.phone||''),money(due),esc(c.notes||'')]})],'No customers recorded.');
 const open=gcShopSales.filter(s=>s.status==='COMPLETED'&&s.payment_method==='Credit'&&Number(s.total||0)>Number(s.amount_paid||0));$('gcCreditSale').innerHTML='<option value="">Choose credit sale</option>'+open.map(s=>`<option value="${s.id}">${esc(s.receipt_number||s.id)} — ${esc(s.customer_name||'Customer')} — balance ${money(Number(s.total)-Number(s.amount_paid))}</option>`).join('');
 $('gcCreditRows').innerHTML=tbl([['Date','Customer','Receipt','Amount','Method','Sale status','Notes','Action'],...gcShopCustomerPayments.map(p=>{const s=gcShopSales.find(x=>String(x.id)===String(p.sale_id));return [esc(p.payment_date),esc(s?.customer_name||'Customer'),esc(s?.receipt_number||p.sale_id),money(p.amount),esc(p.payment_method||''),esc(s?.status==='CANCELLED'?'REFUNDED / CANCELLED':'COMPLETED'),esc(p.notes||''),userRole==='administrator'?`${window.gcPaymentEditButton('shop',p.id)} <button type="button" class="danger small" onclick="gcDeleteShopCreditPayment('${String(p.id).replace(/'/g,'&#39;')}')">Delete</button>`:'—']})],'No credit payments recorded.');
 const loss=gcMovements.filter(m=>['DAMAGE','EXPIRED','ADJUSTMENT'].includes(m.movement_type));$('gcLossRows').innerHTML=tbl([['Date','Shop','Product','Type','Quantity','Notes'],...loss.map(m=>[esc(m.movement_date),esc(m.shop),esc(gcProducts.find(p=>String(p.id)===String(m.product_id))?.product_name||''),esc(m.movement_type),Number(m.quantity||0),esc(m.description||'')])],'No damage/expiry adjustments recorded.');
 const saleProduct=$('gcSaleProduct'),old=saleProduct.value;saleProduct.innerHTML='<option value="">Choose product</option>'+gcProducts.filter(p=>p.is_active!==false&&p.shop===$('gcSaleShop').value&&Number(p.quantity)>0).map(p=>`<option value="${p.id}">${esc(p.product_name)} (stock ${p.quantity})</option>`).join('');if(gcProducts.some(p=>String(p.id)===old&&p.is_active!==false&&p.shop===$('gcSaleShop').value))saleProduct.value=old;gcSalePriceUpdate();
}
function gcSalePriceUpdate(){const p=gcProducts.find(x=>String(x.id)===$('gcSaleProduct')?.value);if(!p){if($('gcSalePreview'))$('gcSalePreview').textContent='';return}if(!$('gcSalePrice').dataset.manual)$('gcSalePrice').value=Number(p.selling_price).toFixed(2);const subtotal=Number($('gcSaleQty').value||0)*Number($('gcSalePrice').value||0),discount=Number($('gcSaleDiscount').value||0);$('gcSalePreview').textContent=`Available stock: ${p.quantity} · Subtotal: ${money(subtotal)} · Discount: ${money(discount)} · Total due: ${money(Math.max(0,subtotal-discount))}`;if(!$('gcSalePaid').dataset.manual)$('gcSalePaid').value=$('gcSaleMethod').value==='Credit'?'0':Math.max(0,subtotal-discount).toFixed(2)}
window.gcPrintReceipt=id=>{
 const sale=gcShopSales.find(x=>String(x.id)===String(id));
 if(!sale)return;
 const win=window.open('','_blank','width=620,height=760');
 if(!win){appAlert('Allow pop-ups to print the receipt.');return}
 win.document.open();
 win.document.write(`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>THE GRATEFUL COLLECTIVE RECEIPT</title><style>
 body{font:14px Arial,sans-serif;padding:18px;color:#0F172A;max-width:760px;margin:0 auto}
 h2,h3{text-align:center;text-transform:uppercase}
 table{width:100%;border-collapse:collapse;table-layout:fixed}
 th,td{padding:7px;border-bottom:1px solid #dbe3ee;text-align:left;overflow-wrap:anywhere}
 .print-actions{display:flex;justify-content:center;margin:18px 0}
 button{padding:9px 16px;border:0;border-radius:7px;background:#003366;color:#fff;font-weight:700;cursor:pointer}
 @media print{.print-actions{display:none}body{padding:0}}
 </style>
<style id="gc-copy-free-card-first-v61">
@media screen and (min-width:651px) {
  html[data-gc-device="laptop"] #app .content {padding-top:10px!important;}
  html[data-gc-device="laptop"] #app .page > .head.gc-page-actions-only {
    display:flex!important;align-items:center!important;justify-content:flex-end!important;
    gap:10px!important;margin:0 0 12px!important;padding:0!important;
    border:0!important;min-height:0!important;
  }
  html[data-gc-device="laptop"] #app .page > .head.gc-page-actions-only > button,
  html[data-gc-device="laptop"] #app .page > .head.gc-page-actions-only > .actions,
  html[data-gc-device="laptop"] #app .page > .head.gc-page-actions-only > .gc-report-head-actions {
    margin:0!important;max-width:100%!important;min-width:0!important;
  }
}
</style>

</head><body>${gcShopReceipt(sale)}<div class="print-actions"><button type="button" onclick="window.focus();window.print()">PRINT RECEIPT</button></div>

<style id="gc-v116-table-sort-controls">
/* V116: clear, per-table sorting controls; local-only and non-destructive. */
.gc-table-sort-controls{display:flex;align-items:center;gap:8px;flex:0 1 auto;min-width:0;flex-wrap:wrap}
.gc-table-sort-control{display:flex!important;align-items:center!important;gap:6px!important;margin:0!important;color:#475569!important;font-size:10px!important;font-weight:900!important;letter-spacing:.045em!important;white-space:nowrap!important}
.gc-table-sort-control>span{display:inline-block!important}
.gc-table-tools .gc-table-sort-select{width:auto!important;min-width:135px!important;max-width:min(250px,100%)!important;min-height:36px!important;padding:7px 9px!important;border:1px solid #9CA3AF!important;border-radius:7px!important;background:#FFFFFF!important;color:#0F172A!important;font-size:12px!important;font-weight:650!important;box-shadow:none!important}
.gc-table-tools .gc-table-sort-select:disabled{opacity:.55!important;cursor:not-allowed!important}
.gc-table-sort-select:focus-visible{outline:3px solid #94A3B8!important;outline-offset:2px!important}
@media(max-width:650px){
 .gc-table-sort-controls{display:grid!important;grid-template-columns:minmax(0,1fr) minmax(0,1fr)!important;width:100%!important;gap:7px!important}
 .gc-table-sort-control{display:grid!important;grid-template-columns:1fr!important;align-items:stretch!important;gap:4px!important;min-width:0!important}
 .gc-table-tools .gc-table-sort-select{width:100%!important;min-width:0!important;max-width:100%!important;min-height:40px!important}
}
</style>





<style id="gc-v121-automatic-daily-account-deductions">
.gc-auto-deduction-panel{margin-top:14px;padding:13px 14px;border:1px solid #D7E0EA;border-radius:10px;background:#F8FAFC}.gc-auto-deduction-panel h4{margin:0 0 6px;color:#003366;font-size:12px;font-weight:900;letter-spacing:.045em}.gc-auto-deduction-panel>p{margin:5px 0 10px}.gc-auto-deduction-summary{display:flex;gap:8px;flex-wrap:wrap;margin:8px 0}.gc-auto-deduction-chip{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:8px 10px;border:1px solid #D7E0EA;border-radius:8px;background:#fff;min-width:150px}.gc-auto-deduction-chip span{font-size:10px;font-weight:800;color:#475569}.gc-auto-deduction-chip strong{font-size:13px;color:#003366}.gc-auto-deduction-scheduler-note{padding-top:8px;border-top:1px solid #D7E0EA!important;margin-top:10px!important}
@media(max-width:650px){.gc-auto-deduction-panel{padding:10px}.gc-auto-deduction-chip{flex:1 1 145px}}
</style>


<style id="gc-v145-compact-all-register-tables">
/* Compact, consistent spacing for laptop/tablet registers across the application. */
@media screen and (min-width:651px) {
  html body #app .page:not(.hidden) .gc-table-shell,
  html body #app .page:not(.hidden) .gc-table-shell .tablewrap {
    min-width:0!important;
    max-width:100%!important;
  }
  html body #app .page:not(.hidden) .gc-table-shell .tablewrap thead th {
    padding:7px 8px!important;
    line-height:1.22!important;
    vertical-align:middle!important;
  }
  html body #app .page:not(.hidden) .gc-table-shell .tablewrap tbody td {
    padding:6px 8px!important;
    line-height:1.28!important;
    vertical-align:middle!important;
  }
  html body #app .page:not(.hidden) .gc-table-shell .tablewrap tbody tr {
    height:auto!important;
    min-height:0!important;
  }
  html body #app .page:not(.hidden) .gc-table-shell .tablewrap tbody td button {
    min-height:27px!important;
    height:auto!important;
    padding:4px 7px!important;
    margin:1px 2px 1px 0!important;
    font-size:10.5px!important;
    line-height:1.18!important;
  }
  html body #app .page:not(.hidden) .gc-table-shell .tablewrap .gc-table-stack {
    display:flex!important;
    flex-direction:column!important;
    align-items:stretch!important;
    gap:2px!important;
    min-width:0!important;
    max-width:100%!important;
  }
  html body #app .page:not(.hidden) .gc-table-shell .tablewrap .gc-table-stack-item {
    min-width:0!important;
    max-width:100%!important;
    margin:0!important;
    padding:2px 0!important;
    line-height:1.2!important;
  }
  html body #app .page:not(.hidden) .gc-table-shell .tablewrap .gc-table-stack-label {
    margin:0 0 1px!important;
    font-size:9px!important;
    line-height:1.15!important;
  }
  html body #app .page:not(.hidden) .gc-table-shell .tablewrap .gc-table-stack-value {
    font-size:11.5px!important;
    line-height:1.2!important;
  }
  html body #app .page:not(.hidden) .gc-table-shell .gc-v125-cell-preview {
    -webkit-line-clamp:2!important;
    max-height:2.6em!important;
    line-height:1.3!important;
  }
}
/* New pupil fee columns: grouped into compact, readable sections. */
html body #app #page-pupils #pupilRows .gc-table-shell .tablewrap > table[data-gc-layout-kind="pupils"] {
  width:100%!important;
  min-width:0!important;
  max-width:100%!important;
  table-layout:fixed!important;
  border-collapse:separate!important;
  border-spacing:0!important;
}
html body #app #page-pupils #pupilRows .gc-table-shell .tablewrap > table[data-gc-layout-kind="pupils"] colgroup col:nth-child(1){width:22%!important}
html body #app #page-pupils #pupilRows .gc-table-shell .tablewrap > table[data-gc-layout-kind="pupils"] colgroup col:nth-child(2){width:20%!important}
html body #app #page-pupils #pupilRows .gc-table-shell .tablewrap > table[data-gc-layout-kind="pupils"] colgroup col:nth-child(3){width:17%!important}
html body #app #page-pupils #pupilRows .gc-table-shell .tablewrap > table[data-gc-layout-kind="pupils"] colgroup col:nth-child(4){width:10%!important}
html body #app #page-pupils #pupilRows .gc-table-shell .tablewrap > table[data-gc-layout-kind="pupils"] colgroup col:nth-child(5){width:19%!important}
html body #app #page-pupils #pupilRows .gc-table-shell .tablewrap > table[data-gc-layout-kind="pupils"] colgroup col:nth-child(6){width:12%!important}
html body #app #page-pupils #pupilRows .gc-table-shell .tablewrap > table[data-gc-layout-kind="pupils"] tbody td:nth-child(2) .gc-table-stack-item,
html body #app #page-pupils #pupilRows .gc-table-shell .tablewrap > table[data-gc-layout-kind="pupils"] tbody td:nth-child(3) .gc-table-stack-item {
  display:grid!important;
  grid-template-columns:minmax(42px,.72fr) minmax(0,1.28fr)!important;
  align-items:center!important;
  gap:5px!important;
  padding:2px 0!important;
}
html body #app #page-pupils #pupilRows .gc-table-shell .tablewrap > table[data-gc-layout-kind="pupils"] tbody td:nth-child(2) .gc-table-stack-label,
html body #app #page-pupils #pupilRows .gc-table-shell .tablewrap > table[data-gc-layout-kind="pupils"] tbody td:nth-child(3) .gc-table-stack-label {
  margin:0!important;
  font-size:8.5px!important;
  line-height:1.12!important;
}
html body #app #page-pupils #pupilRows .gc-table-shell .tablewrap > table[data-gc-layout-kind="pupils"] tbody td:nth-child(2) .gc-table-stack-value,
html body #app #page-pupils #pupilRows .gc-table-shell .tablewrap > table[data-gc-layout-kind="pupils"] tbody td:nth-child(3) .gc-table-stack-value {
  font-size:11.5px!important;
  line-height:1.18!important;
  overflow-wrap:anywhere!important;
}
@media screen and (min-width:901px) {
  html[data-gc-device="laptop"] body #app #page-pupils #pupilRows .gc-table-shell.gc-pupil-scroll-shell > .tablewrap {
    overflow-x:hidden!important;
    overflow-y:scroll!important;
  }
}
</style>


<style id="gc-v146-pupil-profile-label-cleanup">
/* Remove the three redundant visible captions while retaining their input fields and data. */
#page-pupils .gc-pupil-profile-unlabelled {
  min-width:0!important;
  margin:0!important;
  padding:0!important;
}
#page-pupils .gc-pupil-profile-unlabelled input {
  width:100%!important;
  min-width:0!important;
}
</style>


<style id="gc-v151-pupils-header-and-profile-cleanup">
/* Keep the single CSV export control directly beside the PUPILS heading. */
#page-pupils .gc-pupils-title-row{
  display:flex!important;
  align-items:center!important;
  justify-content:flex-start!important;
  flex-wrap:wrap!important;
  gap:9px!important;
  min-width:0!important;
}
#page-pupils .gc-pupils-title-row h2{margin:0!important;}
#page-pupils .gc-pupils-export{
  flex:0 0 auto!important;
  min-height:27px!important;
  height:27px!important;
  padding:4px 8px!important;
  font-size:9px!important;
  line-height:1.15!important;
  font-weight:700!important;
  white-space:nowrap!important;
  border-radius:7px!important;
}
@media(max-width:650px){
  #page-pupils .gc-pupils-title-row{gap:7px!important;}
  #page-pupils .gc-pupils-export{
    min-height:25px!important;
    height:25px!important;
    padding:3px 7px!important;
    font-size:8px!important;
  }
}
/* Remove these optional fields from the visible form, not from the data model.
   The hidden controls stay present so editing an existing pupil preserves values. */
#page-pupils #pupilForm .gc-pupil-profile-unlabelled,
#page-pupils #pupilForm label[for="pupilAdmissionNo"],
#page-pupils #pupilForm label[for="pupilGuardianEmail"],
#page-pupils #pupilForm label[for="pupilEmergencyName"],
#page-pupils #pupilForm #pupilAdmissionNo,
#page-pupils #pupilForm #pupilGuardianEmail,
#page-pupils #pupilForm #pupilEmergencyName{
  display:none!important;
}
</style>




<script src="./search-bar-repair.js"><\/script>


</body></html>`);
 win.document.close();
 win.focus();
};

window.gcCancelSale=async id=>{if(window.gcCancellingSale)return;window.gcCancellingSale=true;try{const sale=gcShopSales.find(x=>String(x.id)===String(id));if(!sale||sale.status!=='COMPLETED')return;if(!await themedConfirm('Cancel this sale, restore its stock and record any refund?'))return;const suggested=['Cash','Bank','Airtel Money','MTN MoMo','Other'].includes(sale.payment_method)?sale.payment_method:'Other';const entry=await window.gcThemedForm({title:'CANCEL SHOP SALE',description:'Choose the refund channel. Leave it as “Preserve original channels” when each original payment channel should be retained.',submitText:'CANCEL SALE',fields:[{id:'refundMethod',label:'REFUND CHANNEL',type:'select',value:'',required:false,options:[{value:'',label:'Preserve original channels'},...['Cash','Bank','Airtel Money','MTN MoMo','Other'].map(v=>({value:v,label:v}))]},{id:'reason',label:'CANCELLATION REASON',type:'textarea',value:'',required:true,placeholder:'',hint:'A reason is required for the audit record.'}]});if(!entry)return;const refundMethod=entry.refundMethod;if(refundMethod!==''&&!['Cash','Bank','Airtel Money','MTN MoMo','Other'].includes(refundMethod)){appAlert('Choose a valid refund channel or preserve original channels.');return}if(!entry.reason.trim()){appAlert('Enter a cancellation reason.');return}const {data,error}=await sb.rpc('gc_cancel_shop_sale',{p_sale_id:Number(id),p_refund_date:today,p_refund_method:refundMethod||null,p_reason:entry.reason.trim()});if(error){appAlert('Sale cancellation was not completed: '+error.message+'. No partial cancellation should be committed.');return}try{await gcLoadExtra();await gcLoadShopAdvanced();gcRenderExtra();gcRenderShopAdvanced();toast('Sale cancelled; stock and refund accounting updated')}catch(refreshError){appAlert('Sale cancellation was completed, but the screen could not refresh: '+refreshError.message+'. Do not cancel it again; refresh the page.')}}finally{window.gcCancellingSale=false}};
$('gcStockSearch').addEventListener('input',gcRenderExtra);$('gcStockShopFilter').addEventListener('change',gcRenderExtra);$('gcStockStatusFilter').addEventListener('change',gcRenderExtra);$('gcMovementFrom').addEventListener('change',gcRenderExtra);$('gcMovementTo').addEventListener('change',gcRenderExtra);$('gcMovementFilterReset').onclick=()=>{$('gcMovementFrom').value='';$('gcMovementTo').value='';gcRenderExtra()};$('gcStockExport').onclick=()=>window.gcDownloadCsv('grateful-collective-stock.csv',[['Shop','Product','Code','Barcode','Category','Supplier','Quantity','Reorder level','Unit cost','Selling price','Stock value'],...gcProducts.map(p=>[gcAreaLabel(p.shop),p.product_name,p.product_code,p.barcode,p.category,p.supplier_name,p.quantity,p.reorder_level,p.unit_cost,p.selling_price,Number(p.quantity)*Number(p.unit_cost)])]);
['gcSaleProduct','gcSaleShop','gcSaleQty','gcSaleDiscount','gcSaleMethod'].forEach(id=>$(id).addEventListener(id==='gcSaleShop'||id==='gcSaleProduct'?'change':'input',()=>{if(id==='gcSaleShop'){ $('gcSaleProduct').value='';$('gcSalePrice').dataset.manual='';gcRenderShopAdvanced()}if(id==='gcSaleProduct')$('gcSalePrice').dataset.manual='';if(id==='gcSaleMethod')$('gcSalePaid').dataset.manual='';gcSalePriceUpdate()}));$('gcSalePrice').addEventListener('input',()=>{$('gcSalePrice').dataset.manual='1';gcSalePriceUpdate()});$('gcSalePaid').addEventListener('input',()=>$('gcSalePaid').dataset.manual='1');$('gcSalesSearch').addEventListener('input',gcRenderShopAdvanced);$('gcSalesShopFilter').addEventListener('change',gcRenderShopAdvanced);
$('gcSaleForm').addEventListener('submit',async e=>{
 e.preventDefault();const form=e.currentTarget;if(form.dataset.saving==='true')return;form.dataset.saving='true';const submit=form.querySelector('button[type=submit],button:not([type])');if(submit){submit.dataset.busy='1';submit.disabled=true;submit.dataset.oldText=submit.textContent;submit.textContent='Saving sale…'}
 let saved=false,saleId=null,receipt='';
 try{
  if(!user?.id||!sb)throw new Error('Your session has expired. Sign in again.');
  const p=gcProducts.find(x=>String(x.id)===$('gcSaleProduct').value),qty=Number($('gcSaleQty').value),price=Number($('gcSalePrice').value),discount=Number($('gcSaleDiscount').value||0),paid=Number($('gcSalePaid').value||0),method=$('gcSaleMethod').value,cname=$('gcSaleCustomer').value.trim(),phone=$('gcSalePhone').value.trim(),saleDate=$('gcSaleDate').value;
  const qtyMilli=Math.round((qty+Number.EPSILON)*1000),priceCents=Math.round((price+Number.EPSILON)*100),discountCents=Math.round((discount+Number.EPSILON)*100),paidCents=Math.round((paid+Number.EPSILON)*100),subtotalCents=Math.round(qtyMilli*priceCents/1000),totalCents=Math.max(0,subtotalCents-discountCents);
  if(!p||p.shop!==$('gcSaleShop').value)throw new Error('Choose a product that belongs to the selected shop.');
  if(!Number.isFinite(qty)||qtyMilli<=0||Math.abs(qty*1000-qtyMilli)>1e-7)throw new Error('Enter a positive quantity with no more than three decimal places.');
  if(!Number.isFinite(price)||priceCents<0||Math.abs(price*100-priceCents)>1e-7||!Number.isFinite(discount)||discountCents<0||Math.abs(discount*100-discountCents)>1e-7||discountCents>subtotalCents)throw new Error('Enter a valid unit price and discount to two decimal places. The discount cannot exceed the sale subtotal.');
  if(!Number.isFinite(paid)||paidCents<0||Math.abs(paid*100-paidCents)>1e-7||paidCents>totalCents)throw new Error('Enter a valid amount received to two decimal places, not exceeding the sale total.');
  if(!window.gcIsValidIsoDateV98(saleDate)||saleDate>today)throw new Error('Enter a valid sale date no later than today.');
  if(method==='Credit'&&(!cname||!phone))throw new Error('For a credit sale, enter the customer name and phone.');
  if(method==='Credit'&&paidCents!==0)throw new Error('For a credit sale, record the initial amount as zero. Record later payments in Credit Payments.');
  if(method!=='Credit'&&paidCents!==totalCents)throw new Error('For Cash, Bank, Airtel Money, MTN MoMo or Other, the full sale total must be received. Choose Credit for an unpaid sale.');
  receipt=form.dataset.gcPendingReceipt||('GC-'+p.shop.replace(/[^A-Z]/g,'').slice(0,3)+'-'+(crypto.randomUUID?crypto.randomUUID().replace(/-/g,'').slice(0,20).toUpperCase():Math.random().toString(36).slice(2,22).toUpperCase()));form.dataset.gcPendingReceipt=receipt;
  // The same receipt reference is retained after an uncertain network response. A retry first
  // checks that reference, so it can recognise a sale already committed by Supabase.
  const existing=await sb.from('gc_shop_sales').select('id,receipt_number').eq('user_id',user.id).eq('receipt_number',receipt).maybeSingle();if(existing.error)throw new Error('Could not check the sale receipt reference before saving: '+existing.error.message);
  if(existing.data){saleId=existing.data.id;saved=true;}
  else{
   const result=await sb.rpc('gc_record_shop_sale',{p_product_id:Number(p.id),p_quantity:qtyMilli/1000,p_unit_price:priceCents/100,p_discount:discountCents/100,p_amount_paid:paidCents/100,p_payment_method:method,p_sale_date:saleDate,p_customer_name:cname||null,p_customer_phone:phone||null,p_notes:$('gcSaleNotes').value.trim()||null,p_receipt_number:receipt});
   if(result.error){
    const check=await sb.from('gc_shop_sales').select('id,receipt_number').eq('user_id',user.id).eq('receipt_number',receipt).maybeSingle();
    if(check.error)throw new Error('Sale request returned an error and Supabase could not confirm its outcome. Do not submit again yet. Original error: '+result.error.message+'; confirmation error: '+check.error.message);
    if(!check.data)throw new Error('Sale was not recorded: '+result.error.message+'. Apply GC_SHOPS_ATOMIC_OPERATIONS.sql in Supabase first.');
    saleId=check.data.id;saved=true;
   }else{saleId=result.data;saved=true;}
  }
  if(!saved)throw new Error('Supabase did not confirm this sale. Check the sales register before trying again.');
  form.reset();form.dataset.gcPendingReceipt='';$('gcSaleDate').value=today;$('gcSaleQty').value='1';$('gcSaleDiscount').value='0';$('gcSalePaid').value='0';$('gcSalePrice').dataset.manual='';$('gcSalePaid').dataset.manual='';gcSalePriceUpdate();
  try{
   await gcLoadExtra();gcRenderExtra();gcRenderShopAdvanced();
   const savedSale=gcShopSales.find(x=>String(x.id)===String(saleId))||gcShopSales.find(x=>String(x.receipt_number)===String(receipt));
   if(savedSale){$('gcReceiptPreview').innerHTML=gcShopReceipt(savedSale)+'<div class="actions"><button type="button" class="primary" onclick="gcPrintReceipt('+savedSale.id+')">Print receipt</button></div>';$('gcReceiptPreview').classList.remove('hidden')}
   toast('Sale recorded; stock and accounting updated');
  }catch(refreshError){appAlert('Sale was saved successfully, but the screen could not refresh. Do not submit it again; refresh the page. '+(refreshError?.message||''))}
 }catch(error){appAlert(saved?'Sale was saved, but the screen could not refresh. Do not submit it again; refresh the page.':'Sale could not be saved or confirmed: '+(error?.message||String(error)))}
 finally{form.dataset.saving='false';if(submit){submit.dataset.busy='';submit.disabled=false;submit.textContent=submit.dataset.oldText||'Complete sale & generate receipt'}}
});
$('gcCustomerForm').addEventListener('submit',async e=>{
 e.preventDefault();const form=e.currentTarget;if(form.dataset.saving==='true')return;form.dataset.saving='true';
 const submit=form.querySelector('button[type=submit],button:not([type])');if(submit){submit.disabled=true;submit.dataset.oldText=submit.textContent;submit.textContent='Saving customer…'}
 try{
  if(!user?.id||!sb)throw new Error('Your session has expired. Sign in again.');
  const customerName=$('gcCustomerName').value.trim(),customerPhone=$('gcCustomerPhone').value.trim()||null;
  if(!customerName)throw new Error('Enter the customer name.');
  if(gcShopCustomers.some(c=>String(c.customer_name||'').trim().replace(/\\s+/g,' ').toLowerCase()===customerName.replace(/\\s+/g,' ').toLowerCase()&&String(c.phone||'').replace(/\\D/g,'')===String(customerPhone||'').replace(/\\D/g,'')))throw new Error('This customer name and phone are already registered.');
  const row={user_id:user.id,customer_name:customerName,phone:customerPhone,notes:$('gcCustomerNotes').value.trim()||null};
  const {data,error}=await sb.from('gc_shop_customers').insert(row).select('id').maybeSingle();
  if(error)throw error;if(!data?.id)throw new Error('Supabase did not confirm the customer record.');
  form.reset();
  try{await gcLoadExtra();gcRenderShopAdvanced();toast('Customer saved')}
  catch(refreshError){appAlert('Customer was saved, but the register could not refresh. Do not add the customer again; refresh the page. '+(refreshError?.message||''))}
 }catch(error){appAlert('Customer could not be saved: '+(error?.message||String(error)))}
 finally{form.dataset.saving='false';if(submit){submit.disabled=false;submit.textContent=submit.dataset.oldText||'Save customer'}}
});
$('gcCreditPaymentForm').addEventListener('submit',async e=>{
 e.preventDefault();const form=e.currentTarget;if(form.dataset.saving==='true')return;form.dataset.saving='true';const submit=form.querySelector('button[type=submit],button:not([type])');if(submit){submit.dataset.busy='1';submit.disabled=true;submit.dataset.oldText=submit.textContent;submit.textContent='Recording payment…'}
 let saved=false;
 try{
  if(!user?.id||!sb)throw new Error('Your session has expired. Sign in again.');
  const sale=gcShopSales.find(x=>String(x.id)===$('gcCreditSale').value),amount=Number($('gcCreditAmount').value),amountCents=Math.round((amount+Number.EPSILON)*100),date=$('gcCreditDate').value,method=$('gcCreditMethod').value,notes=$('gcCreditNotes').value.trim()||null;
  if(!sale||sale.status!=='COMPLETED'||String(sale.payment_method).toLowerCase()!=='credit')throw new Error('Choose an open, completed credit sale.');
  const outstandingCents=Math.max(0,Math.round((Number(sale.total||0)-Number(sale.amount_paid||0)+Number.EPSILON)*100));
  if(!Number.isFinite(amount)||amountCents<=0||Math.abs(amount*100-amountCents)>1e-7||amountCents>outstandingCents)throw new Error('Enter a positive payment to two decimal places, no greater than the current credit balance ('+money(outstandingCents/100)+').');
  if(!window.gcIsValidIsoDateV98(date)||date>today)throw new Error('Enter a valid payment date no later than today.');
  const paymentRow={user_id:user.id,sale_id:Number(sale.id),payment_date:date,amount:amountCents/100,payment_method:method,notes};
  const duplicate=await window.gcAskDuplicatePaymentV107('gc_shop_customer_payments',paymentRow,'shop credit payment');if(!duplicate.proceed)return;
  const result=await sb.rpc('gc_record_shop_credit_payment',{p_sale_id:Number(sale.id),p_payment_date:date,p_amount:amountCents/100,p_payment_method:method,p_notes:notes});
  if(result.error){
   const after=await window.gcPaymentExactCountV107('gc_shop_customer_payments',paymentRow);
   if(after<=duplicate.beforeCount)throw new Error(result.error.message+'. Apply GC_SHOPS_ATOMIC_OPERATIONS.sql in Supabase first, if that migration has not already been installed.');
  }
  saved=true;form.reset();$('gcCreditDate').value=today;
  try{await gcLoadExtra();gcRenderExtra();gcRenderShopAdvanced();toast('Credit payment and accounting income recorded')}
  catch(refreshError){appAlert('Credit payment was saved successfully, but the screen could not refresh. Do not submit it again; refresh the page. '+(refreshError?.message||''))}
 }catch(error){appAlert(saved?'Credit payment was saved, but the screen could not refresh. Do not submit it again.':'Credit payment could not be saved or confirmed: '+(error?.message||String(error)))}
 finally{form.dataset.saving='false';if(submit){submit.dataset.busy='';submit.disabled=false;submit.textContent=submit.dataset.oldText||'Record credit payment'}}
});
$('gcSalesExport').onclick=()=>window.gcDownloadCsv('grateful-collective-shop-sales.csv',[['Date','Receipt','Shop','Customer','Phone','Subtotal','Discount','Total','Paid','Balance','Method','Status'],...gcShopSales.map(s=>[s.sale_date,s.receipt_number,gcAreaLabel(s.shop),s.customer_name,s.customer_phone,s.subtotal,s.discount,s.total,s.amount_paid,Math.max(0,Number(s.total)-Number(s.amount_paid)),s.payment_method,s.status])]);
$('gcCustomerPhone').addEventListener('change',()=>{});$('gcCreditDate').value=today;$('gcSaleDate').value=today;
$('gcReconDate').value=today;$('gcTransferDate').value=today;$('gcMovementDate').value=today;
$('gcReconcileForm').addEventListener('submit',async e=>{e.preventDefault();if(!$('gcReconDate').value||$('gcReconDate').value>today||![Number($('gcReconOpening').value),Number($('gcReconActual').value)].every(n=>Number.isFinite(n)&&n>=0&&Math.round(n*100)===n*100)){appAlert('Use a date no later than today and non-negative balances with no more than two decimal places.');return}const row={user_id:user.id,channel:$('gcReconChannel').value,as_of_date:$('gcReconDate').value,opening_balance:Number($('gcReconOpening').value),actual_balance:Number($('gcReconActual').value),notes:$('gcReconNotes').value.trim()||null};const {error}=await sb.from('gc_reconciliation').upsert(row,{onConflict:'user_id,channel,as_of_date'});if(error){appAlert('Reconciliation could not be saved. Apply GC_ENHANCEMENTS.sql first. '+error.message);return}await gcLoadExtra();gcRenderExtra();toast('Reconciliation saved')});
$('gcTransferForm').addEventListener('submit',async e=>{
 e.preventDefault();const form=e.currentTarget;if(form.dataset.saving==='true')return;form.dataset.saving='true';const button=form.querySelector('button[type=submit],button:not([type])');if(button){button.disabled=true;button.dataset.oldText=button.textContent;button.textContent='Saving transfer…'}
 try{
  if(!user?.id||!sb)throw new Error('Your session has expired. Sign in again.');
  const date=$('gcTransferDate').value,from=$('gcTransferFrom').value,to=$('gcTransferTo').value,amount=Number($('gcTransferAmount').value),amountCents=Math.round((amount+Number.EPSILON)*100),notes=$('gcTransferNotes').value.trim()||null;
  if(!window.gcIsValidIsoDateV98(date)||date>today)throw new Error('Enter a valid transfer date no later than today.');
  if(!gcChannels.includes(from)||!gcChannels.includes(to)||from===to||!Number.isFinite(amount)||amountCents<=0||Math.abs(amount*100-amountCents)>1e-7)throw new Error('Choose two different valid channels and an amount above zero to two decimal places.');
  const row={user_id:user.id,transfer_date:date,from_channel:from,to_channel:to,amount:amountCents/100,notes};
  const duplicate=await window.gcAskDuplicatePaymentV107('gc_transfers',row,'account transfer');if(!duplicate.proceed)return;
  const {data,error}=await sb.from('gc_transfers').insert(row).select('id').maybeSingle();
  if(error){const after=await window.gcPaymentExactCountV107('gc_transfers',row);if(after<=duplicate.beforeCount)throw error;}
  if(!error&&!data?.id)throw new Error('The database did not return confirmation. Check the transfer register before trying again.');
  form.reset();$('gcTransferDate').value=today;
  try{await gcLoadExtra();gcRenderExtra();renderMoneyChannels();toast('Transfer saved; not counted as income or expense')}catch(refreshError){appAlert('Transfer was saved, but the balances did not refresh. Do not record it again; refresh the page. '+(refreshError?.message||''))}
 }catch(error){appAlert('Transfer could not be saved or confirmed: '+(error?.message||String(error)))}
 finally{form.dataset.saving='false';if(button){button.disabled=false;button.textContent=button.dataset.oldText||'Save transfer'}}
});$('gcTransferDate').value=today;
window.gcDeleteTransfer=async id=>{if(userRole!=='administrator'){appAlert('Administrator access required to delete a transfer.');return}if(!await themedConfirm('Delete this transfer? This changes both source and destination channel balances. Continue?'))return;try{const {data,error}=await sb.from('gc_transfers').delete().eq('id',id).eq('user_id',user.id).select('id').maybeSingle();if(error){appAlert('Transfer could not be deleted: '+error.message);return}if(!data){appAlert('No transfer was deleted. Refresh the register and check your permissions.');return}await gcLoadExtra();gcRenderExtra();renderMoneyChannels();toast('Transfer deleted')}catch(error){appAlert('Transfer could not be deleted: '+(error?.message||String(error)))}};
$('gcProductForm').addEventListener('submit',async e=>{
 e.preventDefault();const form=e.currentTarget;if(form.dataset.saving==='true')return;form.dataset.saving='true';
 const submit=form.querySelector('button[type=submit],button:not([type])');if(submit){submit.disabled=true;submit.dataset.oldText=submit.textContent;submit.textContent='Saving stock item…'}
 let saved=false;
 try{
  if(!user?.id||!sb)throw new Error('Your session has expired. Sign in again.');
  const row={shop:$('gcProductShop').value,product_name:$('gcProductName').value.trim(),product_code:$('gcProductCode').value.trim()||null,barcode:$('gcProductBarcode').value.trim()||null,category:$('gcProductCategory').value.trim()||null,supplier_name:$('gcProductSupplier').value.trim()||null,reorder_level:Number($('gcProductReorder').value||0),quantity:Number($('gcProductQty').value),unit_cost:Number($('gcProductCost').value),selling_price:Number($('gcProductPrice').value)};
  const openingDate=$('gcProductOpeningDate').value||today;
  if(!window.gcIsValidIsoDateV98(openingDate)||openingDate>today)throw new Error('Choose a valid opening stock date no later than today.');
  const {data,error}=await sb.rpc('gc_create_shop_product',{p_shop:row.shop,p_product_name:row.product_name,p_product_code:row.product_code,p_barcode:row.barcode,p_category:row.category,p_supplier_name:row.supplier_name,p_reorder_level:row.reorder_level,p_quantity:row.quantity,p_unit_cost:row.unit_cost,p_selling_price:row.selling_price,p_opening_stock_date:openingDate});
  if(error)throw new Error(error.message);
  if(data===null||data===undefined)throw new Error('Supabase did not confirm the new stock item.');
  saved=true;form.reset();$('gcProductOpeningDate').value=today;$('gcProductQty').value='0';$('gcProductCost').value='0';$('gcProductPrice').value='0';
  try{await gcLoadExtra();gcRenderExtra();toast('Stock item added')}
  catch(refreshError){appAlert('Stock item was saved, but the stock register could not refresh. Do not submit it again; refresh the page. '+(refreshError?.message||''))}
 }catch(error){appAlert(saved?'Stock item was saved, but the screen could not refresh. Do not submit it again; refresh the page.':'Stock item could not be saved or confirmed: '+(error?.message||String(error)))}
 finally{form.dataset.saving='false';if(submit){submit.disabled=false;submit.textContent=submit.dataset.oldText||'Add stock item'}}
});
$('gcMovementProduct').addEventListener('change',()=>{const p=gcProducts.find(x=>String(x.id)===$('gcMovementProduct').value);if(p){$('gcMovementPrice').value=Number(p.unit_cost||0).toFixed(2);if(typeof gcUpdateMovementValue==='function')gcUpdateMovementValue()}});$('gcMovementType').addEventListener('change',()=>{$('gcMovementProduct').dispatchEvent(new Event('change'))});const gcUpdateMovementValue=()=>{$('gcMovementAmount').value=(Math.round((Math.max(0,Number($('gcMovementQty').value)||0)*Math.max(0,Number($('gcMovementPrice').value)||0)+Number.EPSILON)*100)/100).toFixed(2)};$('gcMovementQty').addEventListener('input',gcUpdateMovementValue);$('gcMovementPrice').addEventListener('input',gcUpdateMovementValue);
$('gcMovementForm').addEventListener('submit',async e=>{
 e.preventDefault();const form=e.currentTarget;if(form.dataset.saving==='true')return;form.dataset.saving='true';
 const submit=form.querySelector('button[type=submit],button:not([type])');if(submit){submit.disabled=true;submit.dataset.oldText=submit.textContent;submit.textContent='Saving movement…'}
 let saved=false;
 try{
  const p=gcProducts.find(x=>String(x.id)===$('gcMovementProduct').value),type=$('gcMovementType').value,qty=Number($('gcMovementQty').value),price=Number($('gcMovementPrice').value),amount=Number($('gcMovementAmount').value||0),movementDate=$('gcMovementDate').value;
  if(!p||!['RESTOCK','DAMAGE','EXPIRED'].includes(type)||!Number.isFinite(qty)||qty<=0||!Number.isFinite(price)||price<0||!Number.isFinite(amount)||amount<0||!window.gcIsValidIsoDateV98(movementDate)||movementDate>today||Math.round(price*100)!==price*100||Math.round(amount*100)!==amount*100||Math.round(qty*1000)!==qty*1000)throw new Error('Choose a valid stock movement and a date no later than today. Quantity supports up to 3 decimals and money supports up to 2 decimals.');
  if(['DAMAGE','EXPIRED'].includes(type)&&qty>Number(p.quantity))throw new Error('Adjustment quantity exceeds available stock.');
  const saleAmount=Math.round((qty*price+Number.EPSILON)*100)/100;
  if(Math.round(amount*100)!==Math.round(saleAmount*100))throw new Error('Movement amount must equal quantity multiplied by unit cost, rounded to two decimal places.');
  const {data,error}=await sb.rpc('gc_record_stock_movement',{p_product_id:Number(p.id),p_movement_date:movementDate,p_movement_type:type,p_quantity:qty,p_unit_price:price,p_amount:saleAmount,p_description:$('gcMovementDesc').value.trim()||null});
  if(error)throw new Error(error.message);
  if(data===null||data===undefined)throw new Error('Supabase did not confirm the stock movement.');
  saved=true;form.reset();$('gcMovementDate').value=today;$('gcMovementQty').value='1';$('gcMovementAmount').value='0';
  try{await gcLoadExtra();gcRenderExtra();toast('Stock movement and quantity updated together')}
  catch(refreshError){appAlert('Stock movement was saved, but the stock register could not refresh. Do not submit it again; refresh the page. '+(refreshError?.message||''))}
 }catch(error){appAlert(saved?'Stock movement was saved, but the screen could not refresh. Do not submit it again; refresh the page.':'Stock movement could not be saved or confirmed: '+(error?.message||String(error)))}
 finally{form.dataset.saving='false';if(submit){submit.disabled=false;submit.textContent=submit.dataset.oldText||'Save movement'}}
});
window.gcEditProduct=id=>{
 const p=gcProducts.find(x=>String(x.id)===String(id));if(!p)return;
 const set=(field,value)=>{const el=$('gcProductEdit'+field);if(el)el.value=value??''};
 set('Id',p.id);set('Name',p.product_name||'');set('Code',p.product_code||'');set('Barcode',p.barcode||'');set('Category',p.category||'');set('Supplier',p.supplier_name||'');set('Cost',Number(p.unit_cost||0));set('Price',Number(p.selling_price||0));set('Reorder',Number(p.reorder_level??5));set('Active',p.is_active===false?'false':'true');
 $('gcProductStockNote').textContent=Number(p.quantity)>0?`Current stock: ${p.quantity} units · Current stock value: ${money(Number(p.quantity)*Number(p.unit_cost||0))}. Saving new cost or status changes does not alter stock quantity.`:'Current stock: 0 units.';
 $('gcProductEditOverlay').classList.add('open');$('gcProductEditName').focus();
};
window.gcCloseProductEdit=()=>{$('gcProductEditOverlay').classList.remove('open')};
$('gcProductEditClose').addEventListener('click',gcCloseProductEdit);
$('gcProductEditCancel').addEventListener('click',gcCloseProductEdit);
$('gcProductEditOverlay').addEventListener('click',e=>{if(e.target===$('gcProductEditOverlay'))gcCloseProductEdit()});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&$('gcProductEditOverlay')?.classList.contains('open'))gcCloseProductEdit()});
$('gcProductEditForm').addEventListener('submit',async e=>{
 e.preventDefault();const form=e.currentTarget;if(form.dataset.saving==='true')return;form.dataset.saving='true';
 const save=$('gcProductEditSave');if(save){save.disabled=true;save.dataset.oldText=save.textContent;save.textContent='Saving…'}
 try{
  const id=$('gcProductEditId').value,p=gcProducts.find(x=>String(x.id)===String(id));if(!p)throw new Error('The stock item is no longer available. Refresh the register.');
  const name=$('gcProductEditName').value.trim(),code=$('gcProductEditCode').value.trim(),barcode=$('gcProductEditBarcode').value.trim(),category=$('gcProductEditCategory').value.trim(),supplier=$('gcProductEditSupplier').value.trim(),nPrice=Number($('gcProductEditPrice').value),nCost=Number($('gcProductEditCost').value),nReorder=Number($('gcProductEditReorder').value),active=$('gcProductEditActive').value==='true';
  if(!name)throw new Error('Product name cannot be empty.');
  if(!Number.isFinite(nPrice)||!Number.isFinite(nCost)||!Number.isFinite(nReorder)||nPrice<0||nCost<0||nReorder<0||Math.round(nPrice*100)!==nPrice*100||Math.round(nCost*100)!==nCost*100||Math.round(nReorder*1000)!==nReorder*1000)throw new Error('Enter valid non-negative prices (2 decimals) and reorder quantity (3 decimals).');
  if(name.length>160||code.length>80||barcode.length>120||category.length>100||supplier.length>160)throw new Error('One or more product fields exceed the allowed length.');
  if(gcProducts.some(x=>String(x.id)!==String(id)&&x.shop===p.shop&&String(x.product_name||'').trim().replace(/\s+/g,' ').toLowerCase()===name.replace(/\s+/g,' ').toLowerCase()))throw new Error('A product with this name already exists in this shop.');
  if(code&&gcProducts.some(x=>String(x.id)!==String(id)&&String(x.product_code||'').trim().toLowerCase()===code.toLowerCase()))throw new Error('That product code is already in use.');
  if(barcode&&gcProducts.some(x=>String(x.id)!==String(id)&&String(x.barcode||'').trim()===barcode))throw new Error('That barcode is already in use.');
  if(Number(p.quantity)>0&&!await themedConfirm(`This item still has ${p.quantity} units (stock value ${money(Number(p.quantity)*Number(p.unit_cost||0))}). Continue editing its details?`))return;
  const {data,error}=await sb.from('gc_shop_products').update({product_name:name,product_code:code||null,barcode:barcode||null,category:category||null,supplier_name:supplier||null,selling_price:nPrice,unit_cost:nCost,reorder_level:nReorder,is_active:active,updated_at:new Date().toISOString()}).eq('id',id).eq('user_id',user.id).select('id').maybeSingle();
  if(error)throw error;if(!data?.id)throw new Error('Supabase did not confirm that the product was updated. It may have been removed or your account may not have update permission.');
  gcCloseProductEdit();
  try{await gcLoadExtra();gcRenderExtra();toast('Product details updated')}
  catch(refreshError){appAlert('Product details were saved, but the stock register could not refresh. Do not edit it again; refresh the page. '+(refreshError?.message||''))}
 }catch(err){appAlert('Product details could not be updated: '+(err?.message||String(err)))}
 finally{form.dataset.saving='false';if(save){save.disabled=false;save.textContent=save.dataset.oldText||'Save changes'}}
});
window.gcStockAdjustmentLocksV126=window.gcStockAdjustmentLocksV126||new Set();
window.gcAdjustStock=async(id,kind)=>{
 const lockKey=String(id)+':'+String(kind);if(window.gcStockAdjustmentLocksV126.has(lockKey))return;window.gcStockAdjustmentLocksV126.add(lockKey);
 try{
  const p=gcProducts.find(x=>String(x.id)===String(id));if(!p)return;
  const entry=await window.gcThemedForm({title:`RECORD STOCK ${String(kind).toUpperCase()}`,description:`${p.product_name} · Current quantity ${p.quantity}. Complete the quantity and reason in this single form.`,submitText:'CONTINUE',fields:[{id:'qty',label:'QUANTITY',type:'number',value:'1',min:'0.001',max:String(p.quantity),step:'0.001',required:true},{id:'note',label:'REASON / NOTES',type:'textarea',value:'',required:true,placeholder:'',hint:'A reason is required for this stock movement.'}],validate:v=>{const qty=Number(v.qty);if(!Number.isFinite(qty)||qty<=0||qty>Number(p.quantity))return 'Enter a quantity above zero and no greater than the current stock.';if(!String(v.note||'').trim())return 'A reason is required for this stock movement.';return true;}});
  if(!entry)return;const qty=Number(entry.qty),note=entry.note.trim(),estimatedLossCents=Math.round((qty*Number(p.unit_cost||0)+Number.EPSILON)*100),estimatedLoss=estimatedLossCents/100;
  if(!await themedConfirm(`This will remove ${qty} units valued at ${money(estimatedLoss)} from stock. Continue?`))return;
  const {error}=await sb.rpc('gc_record_stock_movement',{p_product_id:Number(id),p_movement_date:today,p_movement_type:kind,p_quantity:qty,p_unit_price:Number(p.unit_cost||0),p_amount:estimatedLoss,p_description:note});if(error)throw error;
  try{await gcLoadExtra();gcRenderExtra();toast(`${kind} adjustment and stock quantity updated together`)}catch(refreshError){appAlert('The stock adjustment was recorded, but the stock register did not refresh. Do not record it again; refresh the page. '+(refreshError?.message||''))}
 }catch(error){appAlert('Stock adjustment could not be saved or confirmed: '+(error?.message||String(error)))}finally{window.gcStockAdjustmentLocksV126.delete(lockKey)}
};
window.gcDeleteProduct=async id=>{if(userRole!=='administrator'){appAlert('Administrator access required to delete stock items.');return}if(!await themedConfirm('Delete this stock item? Items with movements cannot be deleted.'))return;try{const {data,error}=await sb.from('gc_shop_products').delete().eq('id',id).eq('user_id',user.id).select('id').maybeSingle();if(error){appAlert('Could not delete item: '+error.message);return}if(!data){appAlert('No stock item was deleted. It may have movements, may already be removed, or your account may not have permission.');return}await gcLoadExtra();gcRenderExtra();toast('Stock item deleted')}catch(error){appAlert('Could not delete item: '+(error?.message||String(error)))}};
$('run').onclick=runReport;
$('gcRefreshAudit').onclick=async()=>{await gcLoadExtra();gcRenderExtra();toast('Audit trail refreshed')};
$('gcBackup').onclick=async()=>{if(!sb||!user)return;const names=['transactions','rental_units','rental_payments','suppliers','trade_payables','trade_payable_payments','trade_receivables','trade_receivable_payments','workers','payroll_records','pupils','gc_pupil_term_arrears','school_tests','test_payments','school_grade_fees','gc_transfers','gc_reconciliation','gc_shop_products','gc_shop_movements','gc_shop_customers','gc_shop_sales','gc_shop_sale_items','gc_shop_customer_payments','gc_shop_refunds','gc_audit_log','gc_expense_management','gc_expense_recurring','gc_petty_cash','gc_expense_budgets','gc_fixed_assets','gc_teacher_napsa_returns','gc_payroll_advances','gc_payroll_leave','gc_payroll_attendance'];const required=['transactions','rental_units','rental_payments','workers','payroll_records','pupils'];const out={app:'THE GRATEFUL COLLECTIVE',format_version:3,exported_at:new Date().toISOString(),app_version:'2026.10.30',database_schema:'gc-backup-v3',user_id:user.id,tables:{},record_counts:{},unavailable_tables:[]};try{for(const name of names){try{out.tables[name]=await gcSelectAll(name,'id');out.record_counts[name]=out.tables[name].length;}catch(err){if(required.includes(name))throw err;out.unavailable_tables.push({table:name,error:String(err.message||err).slice(0,300)});}}}catch(err){appAlert('Backup stopped because a required table could not be exported: '+err.message+'. No backup was downloaded.');return}const json=JSON.stringify(out);JSON.parse(json);if(required.some(n=>!Array.isArray(out.tables[n])))throw new Error('Backup validation failed: one or more required tables are missing.');const blob=new Blob([json],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='grateful-collective-backup-'+today+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);if(out.unavailable_tables.length)appAlert('Backup exported, but these optional tables were unavailable and are listed inside the JSON file:\n'+out.unavailable_tables.map(x=>x.table+': '+x.error).join('\n'));toast(out.unavailable_tables.length?`Backup exported with ${out.unavailable_tables.length} unavailable optional table(s). Check the backup warning.`:'Backup exported successfully') }
// Keep transfer movements separate from income/expense totals; refresh extra records after auth completes.
function gcRenderAutomaticSupplierDeductionsV121(){
 const target=$('gcAutoSupplierDeductionsRows'),summary=$('gcAutoSupplierDeductionSummary');
 if(!target)return;
 const rows=(Array.isArray(payablePayments)?payablePayments:[])
  .filter(p=>String(p.payment_source||'').toLowerCase()==='scheduled_daily')
  .slice()
  .sort((a,b)=>String(b.scheduled_date||b.payment_date||'').localeCompare(String(a.scheduled_date||a.payment_date||''))||String(b.id||'').localeCompare(String(a.id||'')));
 const todayKey=String(today||new Date().toISOString().slice(0,10));
 const todays=rows.filter(p=>String(p.scheduled_date||p.payment_date||'').slice(0,10)===todayKey);
 if(summary){
  const sums=gcChannels.map(channel=>({channel,amount:todays.filter(p=>gcChannelKey(p.method)===channel).reduce((n,p)=>n+Number(p.amount||0),0)})).filter(x=>x.amount>0);
  summary.innerHTML=sums.length?sums.map(x=>`<div class="gc-auto-deduction-chip"><span>${esc(x.channel)} TODAY</span><strong>${money(x.amount)}</strong></div>`).join(''):'<span class="small muted">No automatic supplier deductions recorded today.</span>';
 }
 const recent=rows.slice(0,30);
 const data=[['Deduction date','Supplier','Invoice','Money account','Amount']];
 recent.forEach(payment=>{
  const invoice=(payables||[]).find(p=>String(p.id)===String(payment.payable_id));
  const supplier=(suppliers||[]).find(x=>String(x.id)===String(invoice?.supplier_id));
  const account=gcAutomaticPayableChannelV121(payment)||'ACCOUNT NOT SPECIFIED';
  data.push([
   esc(payment.scheduled_date||payment.payment_date||'—'),
   esc(supplierDisplayName(supplier)),
   esc(invoice?.invoice_number||'—'),
   esc(account),
   money(payment.amount)
  ]);
 });
 target.innerHTML=tbl(data,'No automatic daily supplier repayments have been recorded. Check that the invoice has a daily amount, start date and money account selected.');
}
const gcOldRenderMoneyChannels=renderMoneyChannels;
renderMoneyChannels=function(){
 gcOldRenderMoneyChannels();
 gcChannels.forEach(c=>{const id={'Bank':'channelBank','Cash':'channelCash','Airtel Money':'channelAirtel','MTN MoMo':'channelMtn'}[c];const el=$(id);if(el)el.textContent=money(gcRecordedBalance(c))});
 gcRenderAutomaticSupplierDeductionsV121();
};

$('gcRestoreButton').onclick=()=>{if(!confirm('Restore will upsert records from the selected backup and may overwrite matching record IDs. Export a fresh backup first. Continue?'))return;$('gcRestoreFile').click()};
$('gcRestoreFile').addEventListener('change',async e=>{const file=e.target.files?.[0];if(!file)return;try{const backup=JSON.parse(await file.text());if(backup.app!=='THE GRATEFUL COLLECTIVE'||![2,3].includes(backup.format_version)||!backup.tables||typeof backup.tables!=='object'||Array.isArray(backup.tables)||backup.user_id!==user.id){throw new Error('This backup is invalid, unsupported, or belongs to another account.')}if(!backup.exported_at||!Number.isFinite(Date.parse(backup.exported_at))||Date.parse(backup.exported_at)>Date.now()+300000)throw new Error('Backup export timestamp is missing or invalid.');const order=['school_grade_fees','suppliers','workers','pupils','gc_pupil_term_arrears','rental_units','school_tests','transactions','rental_payments','test_payments','payroll_records','trade_payables','trade_payable_payments','trade_receivables','trade_receivable_payments','gc_shop_products','gc_shop_customers','gc_shop_sales','gc_shop_sale_items','gc_shop_customer_payments','gc_shop_refunds','gc_shop_movements','gc_transfers','gc_reconciliation','gc_expense_management','gc_expense_recurring','gc_petty_cash','gc_expense_budgets','gc_fixed_assets','gc_teacher_napsa_returns','gc_payroll_advances','gc_payroll_leave','gc_payroll_attendance'];for(const [name,rows] of Object.entries(backup.tables)){if(!Array.isArray(rows))throw new Error(`Backup table ${name} is not an array.`);const ids=rows.map(r=>r?.id).filter(v=>v!==undefined&&v!==null).map(String);if(new Set(ids).size!==ids.length)throw new Error(`Backup table ${name} contains duplicate IDs.`);if(rows.some(r=>!r||typeof r!=='object'||Array.isArray(r)||r.user_id!==user.id))throw new Error(`Backup table ${name} contains an invalid or foreign-owned record.`);if(!['transactions','rental_units','rental_payments','suppliers','trade_payables','trade_payable_payments','trade_receivables','trade_receivable_payments','workers','payroll_records','pupils','gc_pupil_term_arrears','school_tests','test_payments','school_grade_fees','gc_transfers','gc_reconciliation','gc_shop_products','gc_shop_movements','gc_shop_customers','gc_shop_sales','gc_shop_sale_items','gc_shop_customer_payments','gc_shop_refunds','gc_audit_log','gc_expense_management','gc_expense_recurring','gc_petty_cash','gc_expense_budgets','gc_fixed_assets','gc_teacher_napsa_returns','gc_payroll_advances','gc_payroll_leave','gc_payroll_attendance'].includes(name))throw new Error(`Unknown backup table: ${name}`);}const requiredRestore=['transactions','rental_units','rental_payments','workers','payroll_records','pupils'];const missing=requiredRestore.filter(n=>!Array.isArray(backup.tables[n]));if(missing.length)throw new Error('Backup is missing required tables: '+missing.join(', '));const previewParts=[];for(const [n,rows] of Object.entries(backup.tables)){const ids=rows.map(r=>r.id).filter(v=>v!==undefined&&v!==null);let existing=[];if(ids.length){for(let i=0;i<ids.length;i+=500){const {data,error}=await sb.from(n).select('id').in('id',ids.slice(i,i+500));if(error)throw new Error(`Cannot preview ${n}: ${error.message}`);existing.push(...(data||[]).map(x=>String(x.id)));}}const existingSet=new Set(existing);const updates=rows.filter(r=>r.id!==undefined&&existingSet.has(String(r.id))).length;previewParts.push(`${n}: ${rows.length} total · ${rows.length-updates} new · ${updates} overwrite`);}const preview=previewParts.join('\n');if(!await themedConfirm('RESTORE PREVIEW\n'+preview+'\n\nExport a fresh backup first. Continue?'))return;let restored=0;const restoreReport=[];for(const table of order){const rows=backup.tables[table];if(!Array.isArray(rows)){restoreReport.push(`${table}: skipped (not included in this backup)`);continue}if(!rows.length){restoreReport.push(`${table}: 0 records`);continue}const safe=rows.filter(r=>r.user_id===user.id);if(safe.length!==rows.length)throw new Error(`Backup contains records not owned by the signed-in account in ${table}.`);const {error}=await sb.from(table).upsert(safe,{onConflict:'id'});if(error)throw new Error(`${table}: ${error.message}`);restored+=safe.length;restoreReport.push(`${table}: ${safe.length} restored`);}if(backup.tables.gc_audit_log?.length){const auditRestore=await sb.rpc('gc_restore_audit_log',{p_rows:backup.tables.gc_audit_log});if(auditRestore.error)throw new Error('Audit history restore failed: '+auditRestore.error.message);restored+=Number(auditRestore.data||0)}const seqFix=await sb.rpc('gc_sync_identity_sequences');if(seqFix.error)throw new Error('Records were restored, but identity sequence repair failed: '+seqFix.error.message+' Run GC_RESTORE_SEQUENCE_FIX.sql and retry.');await loadRecords();appAlert(`Restore finished: ${restored} records submitted.\n\nPer-table report:\n${restoreReport.join('\n')}\n\nRefresh and verify each section. Restore is table-by-table, not one database-wide transaction.`);}catch(err){appAlert('Restore stopped: '+err.message+' Some earlier tables may already have been restored.');}finally{e.target.value=''}});

$('gcRestoreButton').onclick=()=>{if(!confirm('Restore will upsert records from the selected backup and may overwrite matching record IDs. Export a fresh backup first. Continue?'))return;$('gcRestoreFile').click()};




/* Accessibility polish: announce the current section and label dynamically rendered tables. */
(function gcUsabilityPolish(){
 const side=document.getElementById('side');
 const isMobile=()=>window.gcDeviceContext ? !!window.gcDeviceContext.isMobile : window.matchMedia('(max-width:650px)').matches;
 const markCurrent=()=>{
  const active=document.querySelector('.page:not(.hidden)');const id=active?.id?.replace(/^page-/,'');
  document.querySelectorAll('[data-page]').forEach(b=>{if(b.dataset.page===id)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current')});
  document.querySelectorAll('[data-quick-page]').forEach(b=>{const q=b.dataset.quickPage;const current=(q==='home'&&id==='dashboard')||(q==='records'&&id==='transactions');if(current)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current')});
 };
 const labelTables=(root=document)=>{
  const tables=[];
  if(root.matches?.('.tablewrap table'))tables.push(root);
  root.querySelectorAll?.('.tablewrap table').forEach(table=>tables.push(table));
  tables.forEach(table=>{
   const headers=[...table.querySelectorAll('thead th')].map(th=>th.textContent.trim());
   table.querySelectorAll('tbody tr').forEach(row=>[...row.cells].forEach((cell,i)=>{if(!cell.hasAttribute('data-label')&&headers[i])cell.setAttribute('data-label',headers[i])}));
   if(!table.hasAttribute('aria-label')){const h=table.closest('.panel')?.querySelector('h3')?.textContent?.trim();if(h)table.setAttribute('aria-label',h)}
  });
 };
 const sideToggle=document.getElementById('sideToggle');if(sideToggle){sideToggle.setAttribute('aria-controls','side');sideToggle.setAttribute('aria-label','Toggle navigation');}
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&side?.classList.contains('open')){closeMobileMenu();sideToggle?.focus({preventScroll:true})}});
 document.querySelectorAll('#side [data-page]').forEach(b=>b.addEventListener('click',()=>{if(isMobile())closeMobileMenu()}));
 const originalPage=window.page;if(typeof originalPage==='function'&&!originalPage.__gcUsabilityWrapped){const wrapped=async function(...args){const result=await originalPage.apply(this,args);markCurrent();return result};wrapped.__gcUsabilityWrapped=true;window.page=wrapped}
 labelTables();markCurrent();
 const app=document.getElementById('app');
 if(app&&window.MutationObserver){
  let scheduled=false;const pendingRoots=new Set();
  const observer=new MutationObserver(records=>{
   for(const record of records){
    if(record.type!=='childList')continue;
    for(const node of record.addedNodes){
     if(node.nodeType!==1)continue;
     if(node.matches?.('.gc-table-shell'))pendingRoots.add(node);
     else if(!node.closest?.('.gc-table-shell')&&node.querySelector?.('.tablewrap table'))pendingRoots.add(node);
    }
   }
   if(pendingRoots.size&&!scheduled){scheduled=true;requestAnimationFrame(()=>{scheduled=false;const roots=[...pendingRoots];pendingRoots.clear();roots.forEach(labelTables)})}
  });
  observer.observe(app,{childList:true,subtree:true});
 }
 window.addEventListener('resize',()=>{if(!isMobile()&&side?.classList.contains('open'))closeMobileMenu()},{passive:true});
})();
;
/* GC bundle script 08: gc-trade-receivables-module */
(function(){
 'use strict';
 let tradeReceivables=[],tradeReceivablePayments=[],receivableTableReady=false,editingReceivableId=null;
 window.gcTradeReceivables=tradeReceivables;window.gcTradeReceivablePayments=tradeReceivablePayments;window.gcTradeReceivablesLoaded=false;
 const todayISO=()=>new Date(Date.now()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,10);
 const cents=v=>Math.round((Number(v||0)+Number.EPSILON)*100);
 const validDate=v=>/^\d{4}-\d{2}-\d{2}$/.test(String(v||''))&&!Number.isNaN(Date.parse(v))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
 const safeDateAdd=(iso,n)=>{const d=new Date(iso+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10)};
 const fmtRate=v=>Number(v||0).toLocaleString('en-ZM',{maximumFractionDigits:4})+'%';
 const blankBalance=()=>({principal:0,interest:0,total:0});
 const MAX_STORED_AMOUNT=999999999999.99;
 function projectedAccrualTotal(principal,rate,days,method){
  const p=Number(principal||0),r=Number(rate||0),d=Math.floor(Number(days||0));
  if(!(p>0)||!(r>0)||!(d>0))return p;
  const factor=method==='compound'?Math.pow(1+r/100,d):1+(r/100)*d;
  const total=p*factor;
  return Number.isFinite(total)&&total<=MAX_STORED_AMOUNT?total:Infinity;
 }
 window.gcAccrualProjection=projectedAccrualTotal;
 /* Calculate daily interest without posting synthetic daily transactions. Interest accrues
    once per calendar day, inclusive of the start date, for no more than the agreed period.
    Each recorded payment is applied to accrued interest first, then principal. */
 function accruedBreakdown(principal,terms,payments,asOf){
  const asDate=validDate(asOf)?asOf:todayISO();
  // Keep sub-cent accrual precision internally and round only the displayed/payable
  // result. Rounding every individual day's interest would erase small daily increases.
  let principalValue=Math.max(0,cents(principal))/100,interestValue=0;
  const rows=(Array.isArray(payments)?payments:[]).filter(x=>validDate(x.payment_date)&&x.payment_date<=asDate&&cents(x.amount)>0).slice().sort((a,b)=>String(a.payment_date).localeCompare(String(b.payment_date))||String(a.id||'').localeCompare(String(b.id||'')));
  const rate=Number(terms?.daily_rate_percent??terms?.dailyRatePercent??0),days=Math.floor(Number(terms?.accrual_days??terms?.accrualDays??0));
  const start=terms?.accrual_start_date??terms?.accrualStartDate??'';
  const method=(terms?.accrual_method??terms?.accrualMethod)==='compound'?'compound':'simple';
  const applyPayment=payment=>{let left=cents(payment.amount)/100;const toInterest=Math.min(interestValue,left);interestValue=Math.max(0,interestValue-toInterest);left=Math.max(0,left-toInterest);const toPrincipal=Math.min(principalValue,left);principalValue=Math.max(0,principalValue-toPrincipal);};
  let i=0;
  // Payments made before the agreed accrual start date reduce principal before interest begins.
  while(i<rows.length&&(!validDate(start)||rows[i].payment_date<start)){applyPayment(rows[i]);i++;}
  if(rate>0&&Number.isFinite(rate)&&rate<=100&&days>0&&validDate(start)&&asDate>=start){
   const last=safeDateAdd(start,Math.min(days-1,3650));
   let day=start,guard=0;
   while(day<=asDate&&day<=last&&guard++<=3651){
    const base=method==='compound'?principalValue+interestValue:principalValue;
    interestValue+=Math.max(0,base*rate/100);
    while(i<rows.length&&rows[i].payment_date<=day){applyPayment(rows[i]);i++;}
    day=safeDateAdd(day,1);
   }
  }
  // Apply payments after the accrual period, or where there is no active accrual.
  while(i<rows.length){applyPayment(rows[i]);i++;}
  const roundMoney=v=>Math.round((Math.max(0,v)+Number.EPSILON)*100)/100;
  const principalOut=roundMoney(principalValue),interestOut=roundMoney(interestValue);
  return {principal:principalOut,interest:interestOut,total:roundMoney(principalValue+interestValue)};
 }
 function invoiceTerms(record){
  if(record?.daily_rate_percent!==undefined)return {daily_rate_percent:Number(record.daily_rate_percent||0),accrual_start_date:record.accrual_start_date||'',accrual_days:Number(record.accrual_days||0),accrual_method:record.accrual_method||'simple'};
  if(typeof gcReadInvoiceMetadata==='function')return gcReadInvoiceMetadata(record);
  return {};
 }
 function gcPayableBreakdown(p,asOf=todayISO()){
  return accruedBreakdown(Number(p?.amount||0),invoiceTerms(p),payablePayments.filter(x=>String(x.payable_id)===String(p?.id)),asOf);
 }
 // Replace the legacy balance calculation so all existing payable summaries, ageing and supplier
 // balances use the live daily-increase amount while preserving payment history.
 payableBalance=function(p){return gcPayableBreakdown(p).total};
 window.gcPayableAccruedBreakdown=gcPayableBreakdown;
 function payableAccrualText(p){const t=invoiceTerms(p),r=Number(t.daily_rate_percent||0),d=Number(t.accrual_days||0),start=t.accrual_start_date||p.invoice_date||'—';return r>0&&d>0?` · Daily increase ${fmtRate(r)} from ${start} for ${d} days (${t.accrual_method==='compound'?'compound':'simple'})`:''}
 window.gcPayableAccrualText=payableAccrualText;
 // Wrap the existing editor so its saved metadata is restored on edits and reset safely.
 if(typeof resetInvoiceEditor==='function'&&!resetInvoiceEditor.__gcAccrualWrapped){const old=resetInvoiceEditor;const wrapped=function(...args){const out=old.apply(this,args);if($('payableDailyRate'))$('payableDailyRate').value='0';if($('payableAccrualStart'))$('payableAccrualStart').value=$('invoiceDate')?.value||todayISO();if($('payableAccrualDays'))$('payableAccrualDays').value='0';if($('payableAccrualMethod'))$('payableAccrualMethod').value='simple';return out};wrapped.__gcAccrualWrapped=true;resetInvoiceEditor=wrapped;}
 if(typeof window.editPayableInvoice==='function'&&!window.editPayableInvoice.__gcAccrualWrapped){const old=window.editPayableInvoice;const wrapped=function(id){old(id);const p=payables.find(x=>String(x.id)===String(id));if(!p)return;const t=invoiceTerms(p);$('payableDailyRate').value=Number(t.daily_rate_percent||0);$('payableAccrualStart').value=t.accrual_start_date||p.invoice_date||todayISO();$('payableAccrualDays').value=Number(t.accrual_days||0);$('payableAccrualMethod').value=t.accrual_method==='compound'?'compound':'simple'};wrapped.__gcAccrualWrapped=true;window.editPayableInvoice=wrapped;}
 if(typeof resetInvoiceEditor==='function'&&!resetInvoiceEditor.__gcAccrualPreviewWrapped){const resetWithPreview=resetInvoiceEditor;const resetPreview=function(...args){const result=resetWithPreview.apply(this,args);if(typeof updatePayableAccrualPreview==='function')updatePayableAccrualPreview();return result};resetPreview.__gcAccrualPreviewWrapped=true;resetInvoiceEditor=resetPreview;}
 if(typeof window.editPayableInvoice==='function'&&!window.editPayableInvoice.__gcAccrualPreviewWrapped){const editWithPreview=window.editPayableInvoice;const editPreview=function(...args){const result=editWithPreview.apply(this,args);if(typeof updatePayableAccrualPreview==='function')updatePayableAccrualPreview();return result};editPreview.__gcAccrualPreviewWrapped=true;window.editPayableInvoice=editPreview;}
 // Make the optional daily increase visible beside the existing repayment plan.
 const payableTermsCell=(p)=>{
  const repayment=p.repayment_type==='daily'?`${money(p.repayment_amount||0)} daily from ${p.repayment_date||'—'}`:p.repayment_type==='lump_sum'?`${money(p.repayment_amount||0)} on ${p.due_date||'—'}`:'Not set';
  return repayment+payableAccrualText(p);
 };
 window.gcPayableTermsCell=payableTermsCell;
 // Recalculate preview when the optional accrual settings change.
 function updatePayableAccrualPreview(){const n=$('invoiceAmount'),box=$('repaymentPreview');if(!n||!box)return;if(typeof updateRepaymentPreview==='function')updateRepaymentPreview();const principal=Number(n.value||0),rate=Number($('payableDailyRate')?.value||0),days=Math.floor(Number($('payableAccrualDays')?.value||0)),method=$('payableAccrualMethod')?.value||'simple';if(rate>0&&days>0&&Number.isFinite(principal)&&principal>0){const amount=projectedAccrualTotal(principal,rate,days,method);box.textContent+=(box.textContent?' ':'')+(Number.isFinite(amount)?`Estimated total after ${days} days: ${money(amount)} (increase ${money(amount-principal)}).`:'The selected daily increase exceeds the supported maximum balance. Reduce the rate or period.')}}
 ['payableDailyRate','payableAccrualDays','payableAccrualMethod','payableAccrualStart','invoiceSubtotal','invoiceDiscount','invoiceTax','invoiceDate'].forEach(id=>$(id)?.addEventListener('input',updatePayableAccrualPreview));

 // Receivables state and helpers.
 function recPaid(r){return tradeReceivablePayments.filter(x=>String(x.receivable_id)===String(r.id)).reduce((sum,x)=>sum+Number(x.amount||0),0)}
 function recBreakdown(r,asOf=todayISO()){return accruedBreakdown(r.amount, r, tradeReceivablePayments.filter(x=>String(x.receivable_id)===String(r.id)),asOf)}
 function recBalance(r,asOf=todayISO()){return recBreakdown(r,asOf).total}
 function setRecStatus(text,isError=false){const el=$('receivableSetupStatus');if(!el)return;el.textContent=text||'';el.classList.toggle('gc-receivable-status-error',!!isError)}
 function recEsc(v){return esc(v??'')}
 function recStatus(r){const b=recBalance(r);return b<=0?'Paid':String(r.due_date||'')<todayISO()?'Overdue':recPaid(r)>0?'Part-paid':'Unpaid'}
 function renderReceivables(){
  if(!$('receivableRows'))return;
  if(!receivableTableReady){$('receivableRows').innerHTML=tbl([['Status'],['Run the supplied GC_TRADE_RECEIVABLES_AND_DAILY_INCREASES.sql migration in Supabase, then refresh this section.']]);return}
  const month=todayISO().slice(0,7),paidMonth=tradeReceivablePayments.filter(p=>String(p.payment_date||'').slice(0,7)===month).reduce((s,p)=>s+Number(p.amount||0),0);
  const all=tradeReceivables.reduce((s,r)=>s+Number(r.amount||0),0),details=tradeReceivables.map(r=>recBreakdown(r)),outstanding=details.reduce((s,b)=>s+b.total,0),interest=details.reduce((s,b)=>s+b.interest,0),overdue=tradeReceivables.filter(r=>r.due_date<todayISO()&&recBalance(r)>0).reduce((s,r)=>s+recBalance(r),0);
  $('recTotal').textContent=money(all);$('recOutstanding').textContent=money(outstanding);$('recInterest').textContent=money(interest);$('recOverdue').textContent=money(overdue);$('recPaidMonth').textContent=money(paidMonth);
  const q=($('receivableSearch')?.value||'').trim(),statusFilter=$('receivableStatusFilter')?.value||'';
  const rows=[['Customer','Reference','Invoice date','Due date','Original amount','Paid','Daily increase','Balance','Status','Actions']];
  const filteredReceivables=tradeReceivables.slice().sort((a,b)=>String(b.invoice_date||'').localeCompare(String(a.invoice_date||''))).filter(r=>{const status=recStatus(r);return(!q||gcSearchMatches([r.customer_name,r.invoice_number,r.description,r.invoice_date,r.due_date,r.amount,r.notes,status,r.daily_rate_percent,r.accrual_start_date],q))&&(!statusFilter||status===statusFilter)});
  filteredReceivables.forEach(r=>{
   const t=r,rate=Number(t.daily_rate_percent||0),period=Number(t.accrual_days||0),b=recBreakdown(t);
   const interestLabel=rate>0&&period>0?`${fmtRate(rate)} / day · from ${t.accrual_start_date||t.invoice_date} · ${period} days · ${t.accrual_method==='compound'?'Compound':'Simple'}`:'None';
   const actions=`<button class="soft small" type="button" onclick="editTradeReceivable('${String(t.id).replace(/'/g,'')}')">Edit</button> ${b.total>0?`<button class="primary small" type="button" onclick="recordTradeReceivablePayment('${String(t.id).replace(/'/g,'')}')">Record payment</button>`:''} <button class="soft small" type="button" onclick="viewTradeReceivablePayments('${String(t.id).replace(/'/g,'')}')">Payments</button>`;
   rows.push([recEsc(t.customer_name),recEsc(t.invoice_number),recEsc(t.invoice_date),recEsc(t.due_date),money(t.amount),money(recPaid(t)),recEsc(interestLabel),money(b.total),`<span class="pill">${recStatus(t)}</span>`,actions]);
  });
  $('receivableRows').innerHTML=tbl(rows,'No trade receivables match these filters.');gcSetSearchFeedback('receivableSearch',q,filteredReceivables.length,tradeReceivables.length,'receivables');
  const recent=[['Date','Customer','Reference','Amount','Method','Reference / notes','Action'],...tradeReceivablePayments.slice().sort((a,b)=>String(b.payment_date||'').localeCompare(String(a.payment_date||''))).slice(0,100).map(p=>{const r=tradeReceivables.find(x=>String(x.id)===String(p.receivable_id));return [recEsc(p.payment_date),recEsc(r?.customer_name||'Customer unavailable'),recEsc(r?.invoice_number||''),money(p.amount),recEsc(p.method||''),recEsc(p.reference||'—'),userRole==='administrator'?`${window.gcPaymentEditButton('receivable',p.id)} <button type="button" class="danger small" onclick="gcDeleteReceivablePayment('${String(p.id).replace(/'/g,'&#39;')}')">Delete</button>`:'—']})];
  $('receivablePaymentRows').innerHTML=tbl(recent,'No receivable collections recorded yet.');
 }
 function updateReceivablePreview(){const box=$('receivablePreview');if(!box)return;const amount=Number($('receivableAmount')?.value||0),rate=Number($('receivableDailyRate')?.value||0),days=Math.floor(Number($('receivableAccrualDays')?.value||0)),method=$('receivableAccrualMethod')?.value||'simple';if(!(amount>0)||!(rate>0)||!(days>0)){box.textContent='';return}const total=method==='compound'?amount*Math.pow(1+rate/100,days):amount*(1+rate/100*days);box.textContent=`Estimated amount after ${days} days: ${money(total)} (daily increase ${fmtRate(rate)}; total increase ${money(total-amount)}). Actual balance will use payment dates and stop accruing after day ${days}.`}
 function resetReceivableForm(){editingReceivableId=null;$('receivableForm').reset();$('receivableInvoiceDate').value=todayISO();$('receivableDueDate').value=todayISO();$('receivableAccrualStart').value=todayISO();$('receivableDailyRate').value='0';$('receivableAccrualDays').value='0';$('receivableAccrualMethod').value='simple';$('receivableFormTitle').textContent='Record amount owed to the business';$('receivableSave').textContent='Save receivable';$('cancelReceivableEdit').style.display='none';$('receivablePreview').textContent='';$('receivableForm').dataset.saving='false'}
 window.editTradeReceivable=function(id){const r=tradeReceivables.find(x=>String(x.id)===String(id));if(!r)return;editingReceivableId=String(r.id);$('receivableCustomer').value=r.customer_name||'';$('receivableInvoiceNo').value=r.invoice_number||'';$('receivableInvoiceDate').value=r.invoice_date||todayISO();$('receivableDueDate').value=r.due_date||todayISO();$('receivableAmount').value=Number(r.amount||0).toFixed(2);$('receivableDescription').value=r.description||'';$('receivableDailyRate').value=Number(r.daily_rate_percent||0);$('receivableAccrualStart').value=r.accrual_start_date||r.invoice_date||todayISO();$('receivableAccrualDays').value=Number(r.accrual_days||0);$('receivableAccrualMethod').value=r.accrual_method==='compound'?'compound':'simple';$('receivableNotes').value=r.notes||'';$('receivableFormTitle').textContent='Update trade receivable';$('receivableSave').textContent='Update receivable';$('cancelReceivableEdit').style.display='inline-flex';updateReceivablePreview();$('receivableForm').scrollIntoView({behavior:'smooth',block:'center'})};
 window.viewTradeReceivablePayments=function(id){
  const r=tradeReceivables.find(x=>String(x.id)===String(id));if(!r)return;
  const list=tradeReceivablePayments.filter(x=>String(x.receivable_id)===String(id)).sort((a,b)=>String(b.payment_date||'').localeCompare(String(a.payment_date||'')));
  const balance=recBalance(r);
  window.gcShowPaymentHistoryModal('RECEIVABLE PAYMENTS · '+(r.invoice_number||r.customer_name)+' · Balance '+money(balance),
   ['Date','Amount (ZMW)','Method','Reference'],
   list.map(p=>({cells:[p.payment_date,money(p.amount),p.method||'—',p.reference||'—'],
    editAction:userRole==='administrator'?()=>window.gcEditRecordedPayment('receivable',p.id):null,
    action:userRole==='administrator'?()=>window.gcDeleteReceivablePayment(p.id):null,actionLabel:'DELETE'})),
   'No payments recorded.');
 };
 window.recordTradeReceivablePayment=async function(id){
  const r=tradeReceivables.find(x=>String(x.id)===String(id));if(!r)return;
  const lock=window.gcReceivablePaymentLocks||(window.gcReceivablePaymentLocks=new Set());if(lock.has(String(id)))return;lock.add(String(id));
  try{
   if(!sb||!user?.id)throw new Error('Your session has expired. Sign in again.');
   const {data:latest,error}=await sb.from('trade_receivables').select('*').eq('id',id).eq('user_id',user.id).maybeSingle();if(error)throw error;if(!latest)throw new Error('This receivable was not found in your account. Refresh the register.');
   const {data:payments,error:payErr}=await sb.from('trade_receivable_payments').select('*').eq('user_id',user.id).eq('receivable_id',id).order('payment_date',{ascending:true});if(payErr)throw payErr;
   const paymentRows=payments||[],methods=['Bank','Cash','Airtel Money','MTN MoMo','Other'],minDate=String(latest.invoice_date||''),todayDate=todayISO();
   const balanceOnDate=date=>accruedBreakdown(latest.amount,latest,paymentRows,date).total;
   const initialBalance=balanceOnDate(todayDate),initialLimit=cents(initialBalance);
   if(initialLimit<=0)throw new Error('This receivable has no outstanding balance today.');
   const entry=await window.gcThemedForm({
    title:'RECORD RECEIVABLE PAYMENT',
    description:`${latest.customer_name} · Invoice ${latest.invoice_number||'—'} · Current balance ${money(initialBalance)}. Complete all payment details below in one step.`,
    submitText:'RECORD RECEIPT',
    fields:[
     {id:'date',label:'PAYMENT DATE',type:'date',value:todayDate,min:minDate,max:todayDate,required:true,hint:'Enter the actual date money was received.'},
     {id:'amount',label:'AMOUNT RECEIVED (ZMW)',type:'number',value:(initialLimit/100).toFixed(2),min:'0.01',max:(initialLimit/100).toFixed(2),step:'0.01',required:true,hint:`Maximum on selected date: ${money(initialBalance)}.`},
     {id:'method',label:'MONEY ACCOUNT / CHANNEL',type:'select',value:'Bank',options:methods.map(v=>({value:v,label:v})),required:true},
     {id:'reference',label:'PAYMENT REFERENCE (OPTIONAL)',type:'text',value:'',required:false,placeholder:'Receipt or transaction reference'}
    ],
    onChange:values=>{if(!validDate(values.date))return null;const balance=Math.max(0,balanceOnDate(values.date)),limit=cents(balance);return {amount:{max:(limit/100).toFixed(2),hint:`Outstanding balance on ${values.date}: ${money(limit/100)}. The payment cannot exceed this amount.`}}},
    validate:values=>{
     const date=String(values.date||'');if(!validDate(date)||date>todayDate||date<minDate)return 'Enter a valid payment date on or after the invoice date and no later than today.';
     const limit=cents(balanceOnDate(date));if(limit<=0)return 'This receivable has no outstanding balance on the selected payment date.';
     const amount=Number(values.amount),amountCents=cents(amount);if(!Number.isFinite(amount)||amountCents<=0||Math.abs(amount*100-amountCents)>1e-7||amountCents>limit)return `Enter a positive amount to two decimal places, not exceeding ${money(limit/100)} on the selected date.`;
     if(!methods.includes(values.method))return 'Choose a valid money account or payment channel.';
     return true;
    }
   });
   if(!entry)return;
   const date=entry.date,limit=cents(balanceOnDate(date)),amount=Number(entry.amount),amountCents=cents(amount),method=methods.find(x=>x===entry.method),reference=(entry.reference||'').trim();
   if(!method||amountCents<=0||amountCents>limit)throw new Error('The payment details changed unexpectedly. Refresh the register and check the balance before trying again.');
   const transactionPayload={user_id:user.id,date,type:'Income',area:'Other',category:'Trade receivable collection',description:`Receivable collection — ${latest.customer_name} — ${latest.invoice_number}`,amount:amountCents/100,method,notes:reference||`Receivable ID: ${latest.id}`};
   const txDuplicate=await window.gcAskDuplicatePaymentV107('transactions',transactionPayload,'trade receivable collection');if(!txDuplicate.proceed)return;
   const txResult=await sb.from('transactions').insert(transactionPayload).select('id').maybeSingle();let transactionId=txResult.data?.id||null;
   if(txResult.error){const countAfter=await window.gcPaymentExactCountV107('transactions',transactionPayload);if(countAfter<=txDuplicate.beforeCount)throw txResult.error;const confirmed=await sb.from('transactions').select('id').eq('user_id',user.id).eq('date',date).eq('type','Income').eq('area','Other').eq('category','Trade receivable collection').eq('description',transactionPayload.description).eq('amount',amountCents/100).eq('method',method).eq('notes',transactionPayload.notes).order('created_at',{ascending:false}).limit(1).maybeSingle();if(confirmed.error||!confirmed.data?.id)throw new Error('The income entry may have saved but could not be confirmed. Check Transactions before retrying. '+(confirmed.error?.message||''));transactionId=confirmed.data.id;}
   if(!transactionId)throw new Error('The accounting income entry was not confirmed. Check Transactions before trying again.');
   const paymentPayload={user_id:user.id,receivable_id:id,payment_date:date,amount:amountCents/100,method,reference:reference||null,transaction_id:transactionId};
   const duplicate=await window.gcAskDuplicatePaymentV107('trade_receivable_payments',paymentPayload,'trade receivable payment');if(!duplicate.proceed){await sb.from('transactions').delete().eq('id',transactionId).eq('user_id',user.id);return;}
   const saved=await sb.from('trade_receivable_payments').insert(paymentPayload);
   if(saved.error){const check=await sb.from('trade_receivable_payments').select('id').eq('user_id',user.id).eq('transaction_id',transactionId).maybeSingle();if(check.error)throw new Error('Payment status is uncertain. Do not enter it again until you check the receivables register. '+saved.error.message);if(!check.data?.id){const cleanup=await sb.from('transactions').delete().eq('id',transactionId).eq('user_id',user.id).select('id').maybeSingle();if(cleanup.error||!cleanup.data?.id)throw new Error('The payment receipt failed and its temporary income entry could not be removed. Do not retry yet. '+saved.error.message);throw saved.error;}}
   try{await loadRecords();toast('Trade receivable payment saved')}catch(refreshError){appAlert('Trade receivable payment was saved, but the register did not refresh. Do not record it again; refresh the page. '+(refreshError?.message||''))}
  }catch(err){appAlert('Receivable payment could not be saved or confirmed: '+(err?.message||String(err)))}finally{lock.delete(String(id))}
 };

 // Save and update the receivable master record. Existing receipts are never rewritten.
 $('receivableForm').addEventListener('submit',async e=>{
  e.preventDefault();const form=e.currentTarget;if(form.dataset.saving==='true')return;
  if(form.dataset.saveUncertain==='true'){appAlert('The previous save could not be confirmed because the Supabase connection was interrupted. Refresh the page and check the Trade Receivables register before trying again. This protection prevents duplicate receivables.');return}
  if(!receivableTableReady){appAlert('Run GC_TRADE_RECEIVABLES_AND_DAILY_INCREASES.sql in Supabase before saving receivables.');return}
  const customer=$('receivableCustomer').value.trim(),invDate=$('receivableInvoiceDate').value,dueDate=$('receivableDueDate').value;
  const amount=Number($('receivableAmount').value),rate=Number($('receivableDailyRate').value||0),days=Number($('receivableAccrualDays').value||0),start=$('receivableAccrualStart').value||invDate,method=$('receivableAccrualMethod').value;
  const description=$('receivableDescription').value.trim(),notes=$('receivableNotes').value.trim();
  if(!customer||customer.length>160||!description) {appAlert('Enter the customer name and a description.');return}
  if(!validDate(invDate)||!validDate(dueDate)||dueDate<invDate){appAlert('Enter a valid invoice date and a due date on or after the invoice date.');return}
  if(!Number.isFinite(amount)||cents(amount)<=0||Math.abs(amount*100-cents(amount))>1e-7){appAlert('Enter a positive amount to two decimal places.');return}
  if(!Number.isFinite(rate)||rate<0||rate>100||!Number.isInteger(days)||days<0||days>3650||!['simple','compound'].includes(method)){appAlert('Enter a valid daily increase rate, period and calculation method.');return}
  if(rate>0&&(!validDate(start)||start<invDate||days<1)){appAlert('For a daily increase, set a start date on or after the invoice date and a period of at least one day.');return}
  if(rate>0&&!Number.isFinite(window.gcAccrualProjection?.(amount,rate,days,method))){appAlert('This daily increase would exceed the maximum balance supported by the accounts database. Reduce the rate or the number of days.');return}
  let invoiceNo=$('receivableInvoiceNo').value.trim();if(!invoiceNo)invoiceNo='TR-'+invDate.replace(/-/g,'')+'-'+Math.random().toString(36).slice(2,8).toUpperCase();
  if(tradeReceivables.some(x=>String(x.id)!==String(editingReceivableId)&&String(x.invoice_number||'').toLowerCase()===invoiceNo.toLowerCase())){appAlert('That receivable reference number is already in use.');return}
  const old=editingReceivableId?tradeReceivables.find(x=>String(x.id)===String(editingReceivableId)):null;
  if(editingReceivableId&&!old){appAlert('The receivable being edited is no longer in the register. Refresh and try again.');return}
  if(old){const list=tradeReceivablePayments.filter(x=>String(x.receivable_id)===String(old.id));const paid=sumPayments(list);if(cents(amount)<cents(paid)){appAlert('The revised original amount cannot be lower than payments already received. Existing receipts remain unchanged.');return}const oldRate=Number(old.daily_rate_percent||0),oldDays=oldRate>0?Number(old.accrual_days||0):0,oldStart=oldRate>0?(old.accrual_start_date||''):'',newDays=rate>0?days:0,newStart=rate>0?start:'';if(list.length&&(rate!==oldRate||newDays!==oldDays||newStart!==oldStart||method!==(old.accrual_method||'simple'))){appAlert('Daily increase terms cannot be changed after a payment has been recorded. This protects the agreed calculation and payment history.');return}}
  const row={customer_name:customer,invoice_number:invoiceNo,invoice_date:invDate,due_date:dueDate,amount:cents(amount)/100,description,daily_rate_percent:rate,accrual_start_date:rate>0?start:null,accrual_days:rate>0?days:0,accrual_method:method,notes:notes||null};
  form.dataset.saving='true';$('receivableSave').disabled=true;$('receivableSave').textContent=editingReceivableId?'Updating…':'Saving…';
  // Keep the generated reference in the form so a retry uses the same invoice identity.
  if(!$('receivableInvoiceNo').value.trim())$('receivableInvoiceNo').value=invoiceNo;
  const isNetworkFailure=err=>/failed to fetch|networkerror|load failed|fetch failed/i.test(String(err?.message||err||''));
  const payloadMatches=saved=>{
   if(!saved||String(saved.user_id)!==String(user.id))return false;
   return Object.entries(row).every(([key,value])=>{
    if(key==='amount')return Math.round(Number(saved[key]||0)*100)===Math.round(Number(value||0)*100);
    return String(saved[key]??'')===String(value??'');
   });
  };
  try{
   let savedId=null,saveError=null;
   try{
    let result;
    if(old){
     result=await sb.from('trade_receivables').update(row).eq('id',old.id).eq('user_id',user.id).select('id').maybeSingle();
    }else{
     result=await sb.from('trade_receivables').insert({...row,user_id:user.id}).select('id').maybeSingle();
    }
    if(result.error)throw result.error;
    savedId=result.data?.id||null;
    if(!savedId)saveError=new Error('Supabase returned no confirmation for this receivable.');
   }catch(err){saveError=err;}

   // A lost network response can happen after the database has committed.
   // Read back the exact record before telling the user to retry.
   if(!savedId&&saveError&&isNetworkFailure(saveError)){
    try{
     await new Promise(resolve=>setTimeout(resolve,450));
     let verify=sb.from('trade_receivables').select('*').eq('user_id',user.id);
     verify=old?verify.eq('id',old.id):verify.eq('invoice_number',invoiceNo);
     const checked=await verify.maybeSingle();
     if(checked.error)throw checked.error;
     if(payloadMatches(checked.data))savedId=checked.data.id;
     else if(checked.data){
      throw new Error('A record with this reference exists, but its saved details do not match this form. Refresh the register and edit the existing record instead of creating another.');
     }else{
      throw new Error('Supabase could not confirm a saved receivable. The record was not found during the confirmation check. Check the connection before retrying.');
     }
    }catch(verifyError){
     if(isNetworkFailure(verifyError)){
      form.dataset.saveUncertain='true';
      throw new Error('The Supabase connection was interrupted and the save status could not be confirmed. Do not submit again. Refresh the page and check the Trade Receivables register first.');
     }
     throw verifyError;
    }
   }
   if(!savedId)throw saveError||new Error('Supabase did not confirm the receivable save. Refresh the register before trying again.');

   // The database save is confirmed. A later page-refresh failure is not a save failure.
   const wasEdit=!!old;
   form.dataset.saveUncertain='false';
   resetReceivableForm();
   try{
    await loadRecords();
    toast(wasEdit?'Trade receivable updated':'Trade receivable saved');
   }catch(refreshError){
    appAlert('The trade receivable was saved successfully, but the register could not refresh because the connection failed. Do not record it again. Refresh the page to reload the saved record. '+(refreshError?.message||''));
   }
  }catch(err){
   appAlert('Trade receivable could not be confirmed: '+(err?.message||String(err)));
  }finally{
   form.dataset.saving='false';
   $('receivableSave').disabled=false;
   $('receivableSave').textContent=editingReceivableId?'Update receivable':'Save receivable';
  }
 });
 function sumPayments(list){return(list||[]).reduce((s,x)=>s+Number(x.amount||0),0)}
 $('cancelReceivableEdit').addEventListener('click',resetReceivableForm);
 ['receivableAmount','receivableDailyRate','receivableAccrualDays','receivableAccrualMethod','receivableAccrualStart'].forEach(id=>$(id)?.addEventListener('input',updateReceivablePreview));
 $('receivableSearch').addEventListener('input',renderReceivables);$('receivableStatusFilter').addEventListener('change',renderReceivables);
 $('exportReceivables').onclick=()=>{const rows=[['Customer','Invoice','Invoice date','Due date','Description','Original amount ZMW','Payments ZMW','Accrued increase outstanding ZMW','Balance ZMW','Daily rate %','Increase start date','Accrual days','Method','Status'],...tradeReceivables.map(r=>{const b=recBreakdown(r);return[r.customer_name,r.invoice_number,r.invoice_date,r.due_date,r.description,r.amount,recPaid(r),b.interest,b.total,r.daily_rate_percent,r.accrual_start_date||'',r.accrual_days,r.accrual_method,recStatus(r)]})];const data=rows.map(x=>x.map(v=>'"'+String(v??'').replace(/"/g,'""')+'"').join(',')).join('\r\n');const blob=new Blob(['\ufeff'+data],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='trade-receivables.csv';void 0;setTimeout(()=>URL.revokeObjectURL(url),1000)};
 // Load the new tables after the existing, long-established records have loaded.
 async function loadAll(table,order){let offset=0,all=[];while(offset<25000){let q=sb.from(table).select('*');if(order)q=q.order(order,{ascending:true});q=q.order('id',{ascending:true}).range(offset,offset+499);const {data,error}=await q;if(error)throw error;const batch=data||[];all.push(...batch);if(batch.length<500)break;offset+=batch.length;}if(all.length>=25000)throw new Error('The '+table+' table exceeded the safe loading limit.');return all}
 const oldLoad=loadRecords;
 loadRecords=async function(...args){const result=await oldLoad.apply(this,args);if(userRole!=='administrator'||!sb||!user?.id)return result;try{const [r,p]=await Promise.all([loadAll('trade_receivables','invoice_date'),loadAll('trade_receivable_payments','payment_date')]);tradeReceivables=r;tradeReceivablePayments=p;receivableTableReady=true;window.gcTradeReceivablesLoaded=true;setRecStatus('');renderReceivables();}catch(err){receivableTableReady=false;window.gcTradeReceivablesLoaded=false;setRecStatus('Receivables database setup is not complete. Run GC_TRADE_RECEIVABLES_AND_DAILY_INCREASES.sql in Supabase SQL Editor, then refresh. '+(err?.message||''),true);console.warn('Trade receivables could not load:',err);}window.gcTradeReceivables=tradeReceivables;window.gcTradeReceivablePayments=tradeReceivablePayments;return result};
 // Extend administrator navigation without changing staff or shop-manager permissions.
 const oldAllowed=allowedPages;allowedPages=function(){const pages=oldAllowed();if(userRole==='administrator')pages.add('receivables');return pages};
 const oldPage=window.page;window.page=async function(id,...args){const out=await oldPage.call(this,id,...args);if(id==='receivables'){$('pageTitle').textContent='TRADE RECEIVABLES';renderReceivables();}return out};
 const oldLeave=leave;leave=function(...args){const out=oldLeave.apply(this,args);tradeReceivables=[];tradeReceivablePayments=[];receivableTableReady=false;editingReceivableId=null;window.gcTradeReceivables=tradeReceivables;window.gcTradeReceivablePayments=tradeReceivablePayments;window.gcTradeReceivablesLoaded=false;return out};
 // Ensure supplier payment collection uses the accrued amount as at the chosen payment date.
 window.recordPayablePayment=async function(id){
  const key=String(id),locks=window.gcPayablePaymentLocksV98||(window.gcPayablePaymentLocksV98=new Set());if(locks.has(key))return;locks.add(key);
  try{
   const p=payables.find(x=>String(x.id)===key);if(!p)throw new Error('Invoice not found. Refresh the register.');if(!sb||!user?.id)throw new Error('Your session has expired. Sign in again.');
   const {data:latest,error}=await sb.from('trade_payables').select('id,amount,notes,invoice_date').eq('id',id).eq('user_id',user.id).maybeSingle();if(error)throw error;if(!latest)throw new Error('This invoice was not found in the current account.');
   const {data:payments,error:payErr}=await sb.from('trade_payable_payments').select('id,amount,payment_date,payment_source,scheduled_date,reference').eq('user_id',user.id).eq('payable_id',id).order('payment_date',{ascending:true});if(payErr)throw payErr;
   const paymentRows=payments||[],methods=['Bank','Cash','Airtel Money','MTN MoMo','Other'],todayDate=todayISO(),minDate=String(latest.invoice_date||p.invoice_date||'');
   const meta=typeof gcReadInvoiceMetadata==='function'?gcReadInvoiceMetadata({...p,notes:latest.notes||p.notes}):{};
   const balanceOnDate=date=>accruedBreakdown(latest.amount,meta,paymentRows,date).total;
   const initialBalance=balanceOnDate(todayDate),initialLimit=cents(initialBalance);if(initialLimit<=0)throw new Error('This invoice has no outstanding balance today.');
   const entry=await window.gcThemedForm({
    title:'RECORD SUPPLIER PAYMENT',
    description:`${p.invoice_number||'Supplier invoice'} · Outstanding today ${money(initialBalance)}. Complete all payment details below in one step.`,
    submitText:'RECORD PAYMENT',
    fields:[
     {id:'date',label:'PAYMENT DATE',type:'date',value:todayDate,min:minDate,max:todayDate,required:true,hint:'Enter the actual date the supplier was paid.'},
     {id:'amount',label:'PAYMENT AMOUNT (ZMW)',type:'number',value:(initialLimit/100).toFixed(2),min:'0.01',max:(initialLimit/100).toFixed(2),step:'0.01',required:true,hint:`Maximum on selected date: ${money(initialBalance)}.`},
     {id:'method',label:'MONEY ACCOUNT / CHANNEL',type:'select',value:'Bank',options:methods.map(v=>({value:v,label:v})),required:true},
     {id:'reference',label:'PAYMENT REFERENCE (OPTIONAL)',type:'text',value:'',required:false,placeholder:'Receipt or transaction reference'}
    ],
    onChange:values=>{if(!validDate(values.date))return null;const balance=Math.max(0,balanceOnDate(values.date)),limit=cents(balance);return {amount:{max:(limit/100).toFixed(2),hint:`Outstanding balance on ${values.date}: ${money(limit/100)}. The payment cannot exceed this amount.`}}},
    validate:values=>{
     const date=String(values.date||'');if(!validDate(date)||date>todayDate||(minDate&&date<minDate))return 'Enter a valid payment date on or after the invoice date and no later than today.';
     const limit=cents(balanceOnDate(date));if(limit<=0)return 'This invoice has no outstanding balance on the selected payment date.';
     const amount=Number(values.amount),amountCents=cents(amount);if(!Number.isFinite(amount)||amountCents<=0||Math.abs(amount*100-amountCents)>1e-7||amountCents>limit)return `Enter an amount to two decimal places, greater than zero and no more than ${money(limit/100)}.`;
     if(!methods.includes(values.method))return 'Choose a valid money account or payment channel.';
     return true;
    }
   });
   if(!entry)return;
   const date=entry.date,limit=cents(balanceOnDate(date)),amount=Number(entry.amount),amountCents=cents(amount),method=methods.find(v=>v===entry.method),reference=(entry.reference||'').trim();
   if(!method||amountCents<=0||amountCents>limit)throw new Error('The payment details changed unexpectedly. Refresh the invoice and check the balance before trying again.');
   const automaticOnDate=paymentRows.filter(x=>x.payment_source==='scheduled_daily'&&String(x.scheduled_date||x.payment_date)===date).reduce((sum,x)=>sum+Number(x.amount||0),0);
   if(automaticOnDate>0&&!await themedConfirm(`An automatic daily repayment of ${money(automaticOnDate)} is already recorded for ${date}. A manual payment on this date will be counted as an additional payment. Continue?`))return;
   const row={user_id:user.id,payable_id:id,payment_date:date,amount:amountCents/100,method,reference};
   const duplicate=await window.gcAskDuplicatePaymentV107('trade_payable_payments',row,'supplier invoice payment');if(!duplicate.proceed)return;
   const {error:saveError}=await sb.from('trade_payable_payments').insert(row);if(saveError){const count=await window.gcPaymentExactCountV107('trade_payable_payments',row);if(count<=duplicate.beforeCount)throw saveError;}
   try{await loadRecords();toast('Supplier payment saved')}catch(refreshError){appAlert('Supplier payment was saved, but the register did not refresh. Do not record it again; refresh the page. '+(refreshError?.message||''))}
  }catch(err){appAlert('Supplier payment could not be saved or confirmed: '+(err?.message||String(err)))}finally{locks.delete(key)}
 };
 // Keep live payable table rendering, with rate details shown in the existing terms column.
 const oldRenderPayables=renderPayables;renderPayables=function(){oldRenderPayables();const target=$('payableRows');if(!target||!target.querySelector('tbody'))return;const body=target.querySelector('tbody');[...body.rows].slice(1).forEach(row=>{const cells=row.cells;if(cells.length>=11){const label=cells[5].textContent.trim();const idButton=row.querySelector('[onclick*="editPayableInvoice"]');const match=idButton?.getAttribute('onclick')?.match(/editPayableInvoice\('([^']+)'\)/);const p=match?payables.find(x=>String(x.id)===match[1]):null;if(p&&payableAccrualText(p)&&!label.includes('Daily increase'))cells[5].textContent=label+payableAccrualText(p);}})};
 // Re-run the existing payable renderer after the new balance calculation is installed.
 try{if(typeof renderPayables==='function')renderPayables()}catch(err){console.warn('Payables refreshed after daily-increase setup:',err)}
 // Defaults and initial preview.
 resetReceivableForm();if($('payableAccrualStart')&&!$('payableAccrualStart').value)$('payableAccrualStart').value=$('invoiceDate')?.value||todayISO();
})();
;
/* GC bundle script 09: gc-school-expenses-functionality */
function renderSchoolExpenses(){if(!$('schoolExpenseRows'))return;const search=($('schoolExpenseSearch')?.value||'').trim(),cat=$('schoolExpenseCategory')?.value||'';const rows=transactions.filter(t=>t.area==='School'&&String(t.type).toLowerCase()==='expense'&&(!cat||t.category===cat)&&(!search||gcSearchMatches([t.description,t.category,t.notes,t.date,t.method,t.amount],search)));$('schoolExpenseTotal').textContent=money(rows.reduce((a,t)=>a+Number(t.amount||0),0));$('schoolExpenseCount').textContent=String(rows.length);gcSetSearchFeedback('schoolExpenseSearch',search,rows.length,transactions.filter(t=>t.area==='School'&&String(t.type).toLowerCase()==='expense').length,'expenses');$('schoolExpenseRows').innerHTML=tbl(txTable(rows,true),'No school expenses recorded yet. Use “Record school expense” to add chalk, pens, crayons, stationery, cleaning supplies and other costs.');}
if($('schoolExpenseSearch'))$('schoolExpenseSearch').addEventListener('input',renderSchoolExpenses);if($('schoolExpenseCategory'))$('schoolExpenseCategory').addEventListener('change',renderSchoolExpenses);if($('exportSchoolExpenses'))$('exportSchoolExpenses').onclick=()=>{const rows=transactions.filter(t=>t.area==='School'&&String(t.type).toLowerCase()==='expense');const keys=['date','category','description','amount','method','expense_frequency','notes'];const csv=[keys.join(','),...rows.map(t=>keys.map(k=>'"'+String(t[k]??'').replace(/"/g,'""')+'"').join(','))].join('\r\n');const blob=new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='grateful-academy-school-expenses.csv';void 0;setTimeout(()=>URL.revokeObjectURL(url),1000)};
const gcOldLoadForSchool=loadRecords;loadRecords=async function(){await gcOldLoadForSchool();renderSchoolExpenses()};
const gcOldPageForSchool=page;page=async function(p){if(p==='school-expenses'&&!allowedPages().has(p)){appAlert('Your account does not have access to this section.');return}const r=await gcOldPageForSchool(p);if(p==='school-expenses')renderSchoolExpenses();return r};
// School expenses are ordinary School-area Expense transactions, so dashboard net and period net naturally subtract them.
;
/* GC bundle script 10: gc-related-section-panel-school-actions */
(function(){
 const groups={
  dashboard:[['Pupils','pupils'],['Tests & fees','tests'],['School expenses','school-expenses'],['Reports','reports']],
  pupils:[['Tests & fees','tests'],['School expenses','school-expenses']],
  
  tests:[['Pupils','pupils'],['School expenses','school-expenses']],
  'school-expenses':[['Pupils','pupils'],['Workers & payroll','payroll'],['Expenses','transactions'],['Reports','reports']],
  payroll:[['School expenses','school-expenses'],['Expenses','transactions'],['Reports','reports']],
  transactions:[['School expenses','school-expenses'],['Shops','shops'],['Rentals','rentals'],['Trade payables','payables'],['Reports','reports']],
  rentals:[['Expenses','transactions'],['Trade payables','payables'],['Reports','reports']],
  shops:[['Expenses','transactions'],['Trade payables','payables'],['Reports','reports']],
  payables:[['Expenses','transactions'],['Shops','shops'],['Reports','reports']],
  reports:[['Dashboard','dashboard'],['School expenses','school-expenses'],['Expenses','transactions'],['Rentals','rentals'],['Shops','shops']]
 };
 function currentPage(){const el=document.querySelector('.page:not(.hidden)');return el?el.id.replace(/^page-/,''):''}
 function draw(){const id=currentPage(),page=document.getElementById('page-'+id);if(!page)return;if(document.documentElement.dataset.gcDevice==='laptop'){page.querySelector(':scope > .gc-related-panel')?.remove();return;}let panel=page.querySelector(':scope > .gc-related-panel');const items=(groups[id]||[]).filter(x=>typeof allowedPages!=='function'||allowedPages().has(x[1]));if(!items.length){panel?.remove();return}if(!panel){panel=document.createElement('div');panel.className='gc-related-panel';panel.innerHTML='<h3>GO TO RELATED SECTION</h3><div class="gc-related-links"></div>';const head=page.querySelector(':scope > .head');if(head)head.insertAdjacentElement('afterend',panel);else page.insertAdjacentElement('afterbegin',panel)}const links=panel.querySelector('.gc-related-links');links.replaceChildren();items.forEach(([label,target])=>{const b=document.createElement('button');b.type='button';b.textContent=label;b.addEventListener('click',()=>{if(typeof window.page==='function')window.page(target);else document.querySelector('[data-page="'+target+'"]')?.click()});links.appendChild(b)});}
 const old=window.page;if(typeof old==='function'&&!old.__gcRelatedPanelWrapped){const wrapped=async function(...args){const result=await old.apply(this,args);draw();return result};wrapped.__gcRelatedPanelWrapped=true;window.page=wrapped}
 document.addEventListener('DOMContentLoaded',draw);setTimeout(draw,0);
})();

// School-management add-ons: attendance, safe CSV import and fee-statement view.
let gcAttendanceDraft=[],gcImportRows=[],gcLastStatement=[];
function gcSchoolInit(){const d=$('gcAttendanceDate');if(d&&!d.value)d.value=today;const sel=$('gcFeeStatementPupil');if(sel){const old=sel.value;sel.innerHTML='<option value="">Choose pupil</option>'+pupils.filter(p=>!transactions.some(t=>String(t.category||'').toLowerCase()==='transfer'&&String(t.description||'').trim().toLowerCase()===String(p.full_name||'').trim().toLowerCase())).map(p=>`<option value="${p.id}">${esc(p.full_name)} — ${esc(p.class_name||'')}</option>`).join('');sel.value=old;}}
function gcAttendanceRender(){const cls=$('gcAttendanceClass')?.value||'';const list=pupils.filter(p=>!cls||p.class_name===cls);$('gcAttendanceRows').innerHTML=tbl([['Pupil','Class','Status'],...list.map(p=>[esc(p.full_name),esc(p.class_name||''),`<select data-gc-attendance="${p.id}" required><option value="" selected disabled>Select status</option><option>Present</option><option>Absent</option><option>Late</option><option>Excused</option></select>`])],'No pupils found for this class.');}
$('gcLoadAttendance')?.addEventListener('click',()=>{gcAttendanceDraft=[];gcAttendanceRender()});$('gcAttendanceClass')?.addEventListener('change',gcAttendanceRender);
$('gcSaveAttendance')?.addEventListener('click',async()=>{const date=$('gcAttendanceDate').value;if(!date){appAlert('Choose an attendance date.');return}const inputs=[...document.querySelectorAll('[data-gc-attendance]')];if(!inputs.length){appAlert('Load the attendance register first.');return}const unmarked=inputs.filter(i=>!['Present','Absent','Late','Excused'].includes(i.value));if(unmarked.length){appAlert(`Select an attendance status for all ${unmarked.length} unmarked pupil(s).`);unmarked[0].focus();return}const rows=inputs.map(i=>({user_id:user.id,pupil_id:Number(i.dataset.gcAttendance),attendance_date:date,status:i.value}));const saveButton=$('gcSaveAttendance');if(saveButton?.dataset.busy==='1')return;if(saveButton){saveButton.dataset.busy='1';saveButton.disabled=true}try{const {error}=await sb.from('school_attendance').upsert(rows,{onConflict:'user_id,pupil_id,attendance_date'});if(error){appAlert('Attendance could not be saved. '+error.message);return}toast(`Attendance saved for ${rows.length} pupil(s).`)}finally{if(saveButton){saveButton.dataset.busy='';saveButton.disabled=false}}});
let gcCsvText='';
function gcParseCsv(text){const rows=[];let row=[],field='',quoted=false;for(let i=0;i<text.length;i++){const c=text[i];if(quoted){if(c==='"'&&text[i+1]==='"'){field+='"';i++}else if(c==='"')quoted=false;else field+=c;}else if(c==='"'){if(field.length)throw new Error('Malformed CSV: quote found inside an unquoted field.');quoted=true;}else if(c===','){row.push(field.trim());field='';}else if(c==='\n'){row.push(field.trim());if(row.some(v=>v!==''))rows.push(row);row=[];field='';}else if(c==='\r'){if(text[i+1]==='\n')continue;row.push(field.trim());if(row.some(v=>v!==''))rows.push(row);row=[];field='';}else field+=c;}if(quoted)throw new Error('Malformed CSV: a quoted field was not closed.');row.push(field.trim());if(row.some(v=>v!==''))rows.push(row);return rows;}
const gcNormPupil=(name,cls)=>`${String(name||'').trim().replace(/\s+/g,' ').toLocaleLowerCase()}|${String(cls||'').trim().replace(/\s+/g,' ').toLocaleLowerCase()}`;
$('gcPreviewImport')?.addEventListener('click',async()=>{const f=$('gcPupilCsv').files?.[0];if(!f){appAlert('Choose a CSV file first.');return}try{gcCsvText=await f.text();const parsed=gcParseCsv(gcCsvText.replace(/^\uFEFF/,''));if(!parsed.length)throw new Error('The CSV file is empty.');const heads=parsed.shift().map(x=>x.trim().toLowerCase());if(!heads.includes('full_name')||!heads.includes('class_name'))throw new Error('CSV must contain full_name and class_name columns.');const seen=new Set(pupils.map(p=>gcNormPupil(p.full_name,p.class_name))),admissions=new Set(pupils.map(p=>String(p.admission_number||'').trim().toLowerCase()).filter(Boolean));gcImportRows=parsed.map(a=>{const o={};heads.forEach((h,i)=>o[h]=a[i]||'');return o}).filter(r=>r.full_name&&r.class_name).map(r=>{const key=gcNormPupil(r.full_name,r.class_name),adm=String(r.admission_number||'').trim().toLowerCase(),duplicate=seen.has(key)||!!(adm&&admissions.has(adm)),badDate=!!r.date_of_birth&&!/^\d{4}-\d{2}-\d{2}$/.test(r.date_of_birth),valid=!duplicate&&!badDate;if(!duplicate)seen.add(key);if(adm)admissions.add(adm);return {...r,_valid:valid,_reason:duplicate?'Duplicate pupil name/class or admission number':badDate?'Date of birth must use YYYY-MM-DD':''}});if(!gcImportRows.length)throw new Error('No rows with both full_name and class_name were found.');$('gcImportPreview').innerHTML=tbl([['Name','Class','Guardian phone','Validation'],...gcImportRows.slice(0,200).map(r=>[esc(r.full_name),esc(r.class_name),esc(r.guardian_phone||''),r._valid?'Ready':esc(r._reason)])], 'No import rows.');$('gcImportPreview').insertAdjacentHTML('beforeend',`<p class="hint">Showing up to 200 of ${gcImportRows.length} rows. ${gcImportRows.filter(r=>r._valid).length} ready; ${gcImportRows.filter(r=>!r._valid).length} skipped.</p>`);$('gcRunImport').disabled=!gcImportRows.some(r=>r._valid);}catch(err){gcImportRows=[];$('gcRunImport').disabled=true;appAlert('CSV preview failed: '+err.message);}});
$('gcRunImport')?.addEventListener('click',async()=>{const valid=gcImportRows.filter(r=>r._valid);if(!valid.length)return;if(!await themedConfirm(`Import ${valid.length} pupil records? This will add new records only.`))return;const rows=valid.map(r=>({user_id:user.id,full_name:r.full_name,class_name:r.class_name,guardian_phone:r.guardian_phone||null,admission_number:r.admission_number||null,guardian_name:r.guardian_name||null,guardian_email:r.guardian_email||null,date_of_birth:r.date_of_birth||null,home_address:r.address||null,amount_paid:0,payment_status:'Paid',enrollment_date:today,term:`TERM ${gcSchoolTermNumberForMonth(Number(String(today).slice(5,7)))||1}`,pupil_type:'NOT NEW',requirements_checklist:[]}));const {error}=await sb.from('pupils').insert(rows);if(error){appAlert('Import failed. Confirm profile columns exist in the migration. '+error.message);return}gcImportRows=[];$('gcRunImport').disabled=true;$('gcImportPreview').innerHTML='';$('gcPupilCsv').value='';await loadRecords();toast(`${rows.length} pupils imported`)});
$('gcBuildFeeStatement')?.addEventListener('click',()=>{const p=pupils.find(x=>String(x.id)===$('gcFeeStatementPupil').value);if(!p){appAlert('Choose a pupil.');return}const schoolFeeSummary=typeof window.gcGetSchoolFeeArrearsForPupil==='function'?window.gcGetSchoolFeeArrearsForPupil(p):null,fee=Number(schoolFeeSummary?.fee??gradeFees.find(f=>String(f.grade_name||'').toLowerCase()===String(p.class_name||'').toLowerCase())?.fee_amount??0),paid=Number(schoolFeeSummary?.paid??p.amount_paid??0),balance=Number(schoolFeeSummary?.balance??Math.max(0,fee-paid)),formFee=gcPupilFormFeeFromRow(p),requirementFees=gcPupilRequirementFeesFromRow(p),totalReceived=paid+formFee+requirementFees,tests=testPayments.filter(r=>String(r.pupil_id)===String(p.id)&&String(r.payment_status||'Paid').toLowerCase()==='paid').reduce((a,r)=>a+Number(r.amount||0),0);gcLastStatement=[['Pupil',p.full_name],['Class',p.class_name||''],['Configured tuition fee',fee],['Tuition fees paid',paid],['Form fee received (separate from tuition)',formFee],['Requirement payments received (separate from tuition)',requirementFees],...Object.entries(gcPupilRequirementPayments(p)).filter(([,v])=>Number(v)>0).map(([name,value])=>['Paid instead of '+name,Number(value)]),['Total amount received',totalReceived],['Outstanding tuition balance',balance],['Test payments recorded',tests]];$('gcFeeStatementRows').innerHTML=tbl([['Item','Value'],...gcLastStatement.map(([k,v])=>[esc(k),typeof v==='number'&&k!=='Class'?money(v):esc(v)])]);});
$('gcExportFeeStatement')?.addEventListener('click',()=>{if(!gcLastStatement.length){appAlert('View a pupil statement first.');return}const csv=gcLastStatement.map(r=>r.map(v=>'"'+String(v??'').replace(/"/g,'""')+'"').join(',')).join('\r\n');const a=document.createElement('a'),u=URL.createObjectURL(new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8'}));a.href=u;a.download='pupil-fee-statement.csv';void 0;setTimeout(()=>URL.revokeObjectURL(u),1000)});
const gcOldRenderPupils=renderPupils;renderPupils=function(){gcOldRenderPupils();gcSchoolInit()};
;
/* GC bundle script 11: unnamed */
// Payroll add-ons: staff advances, leave requests and attendance register.
(()=>{
 const $=id=>document.getElementById(id);let advanced=[],repayments=[],leaveRows=[],attendanceRows=[];window.gcPayrollAdvances=[];window.gcPayrollAdvancesLoaded=false;
 const add=()=>{const root=$('page-payroll');if(!root||$('gcPayrollExtras'))return;const section=document.createElement('section');section.id='gcPayrollExtras';section.innerHTML=`<div class="panel" style="margin-top:16px"><h3>Staff advances and loans</h3><p class="hint">Record advances and update repayments. Entered repayments are a register; ensure payroll deductions are recorded separately on the relevant payroll run.</p><form id="gcAdvanceForm"><div class="formgrid"><div><label>Worker</label><select id="gcAdvanceWorker" required></select></div><div><label>Date issued</label><input id="gcAdvanceDate" type="date" required></div><div><label>Amount (ZMW)</label><input id="gcAdvanceAmount" type="number" min="0.01" step=".01" required></div><div><label>Purpose</label><input id="gcAdvancePurpose" maxlength="180"></div><div class="full"><label>Notes</label><input id="gcAdvanceNotes" maxlength="300"></div></div><div class="actions"><button class="primary">Record advance</button><button type="button" class="soft" id="gcPayrollRefresh">Refresh payroll add-ons</button></div></form><div class="tablewrap" id="gcAdvanceRows"></div></div><div class="panel" style="margin-top:16px"><h3>Daily attendance and hours</h3><form id="gcAttendanceForm"><div class="formgrid"><div><label>Worker</label><select id="gcAttendanceWorker" required></select></div><div><label>Date</label><input id="gcPayrollAttendanceDate" type="date" required></div><div><label>Status</label><select id="gcAttendanceStatus"><option>Present</option><option>Absent</option><option>Late</option><option>Leave</option><option>Rest day</option></select></div><div><label>Hours worked</label><input id="gcAttendanceHours" type="number" min="0" step="0.25" value="0"></div><div><label>Overtime hours</label><input id="gcAttendanceOvertime" type="number" min="0" step="0.25" value="0"></div><div><label>Notes</label><input id="gcAttendanceNotes" maxlength="300"></div></div><div class="actions"><button class="primary">Save attendance</button></div></form><div class="tablewrap" id="gcPayrollAttendanceRows"></div></div>`;root.appendChild(section);
  const todayLocal=()=>{const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`};['gcAdvanceDate','gcPayrollAttendanceDate'].forEach(id=>$(id).value=todayLocal());
  const fillWorkers=()=>{const options='<option value="">Select worker</option>'+((workers||[]).filter(w=>w.is_active!==false).map(w=>`<option value="${w.id}">${esc(w.full_name)} — ${esc(gcAreaLabel(w.department||'Administration'))}</option>`).join(''));['gcAdvanceWorker','gcAttendanceWorker'].forEach(id=>{const select=$(id),selected=select.value;select.innerHTML=options;if([...select.options].some(o=>o.value===selected))select.value=selected})};
  const safeMoney=n=>money(Number(n||0));
  async function refresh(){if(!sb||!user)return;fillWorkers();const [a,t,h]=await Promise.all([sb.from('gc_payroll_advances').select('*').order('advance_date',{ascending:false}),sb.from('gc_payroll_attendance').select('*').order('attendance_date',{ascending:false}),sb.from('gc_staff_advance_repayments').select('*').order('payment_date',{ascending:false,nullsFirst:false})]);const bad=[a,t,h].find(x=>x.error);if(bad){$('gcPayrollExtras').dataset.error='1';$('gcAdvanceRows').innerHTML='<p class="hint">Payroll add-on tables are not available yet. Run the updated SUPABASE_MIGRATION.sql, then refresh. '+esc(bad.error.message)+'</p>';return}advanced=a.data||[];repayments=h.data||[];attendanceRows=t.data||[];window.gcPayrollAdvances=advanced;window.gcPayrollAdvancesLoaded=true;window.dispatchEvent(new Event('gcWorkingCapitalSourcesUpdated'));
  const workerName=id=>(workers||[]).find(w=>String(w.id)===String(id))?.full_name||('Worker #'+id);
  $('gcAdvanceRows').innerHTML=tbl([['Date','Worker','Purpose','Amount','Repaid','Balance','Status','Action'],...advanced.map(r=>[esc(r.advance_date),esc(workerName(r.worker_id)),esc(r.purpose||''),safeMoney(r.amount),safeMoney(r.amount_repaid),safeMoney(Number(r.amount)-Number(r.amount_repaid)),esc(r.status),`${userRole==='administrator'&&Number(r.amount_repaid)<Number(r.amount)?`<button class="soft small" onclick="gcPayrollRepay('${r.id}')">Record repayment</button>`:''} `])],'No staff advances recorded.');
  let history=$('gcAdvanceHistory');if(!history){history=document.createElement('div');history.id='gcAdvanceHistory';history.className='tablewrap';$('gcAdvanceRows').after(history)}
  history.innerHTML='<h4>Repayment history</h4>'+tbl([['Date','Worker','Advance date','Amount','Method','Notes','Action'],...repayments.map(r=>{const adv=advanced.find(x=>String(x.id)===String(r.advance_id));return [esc(r.legacy?'Previous total':r.payment_date||'—'),esc(workerName(adv?.worker_id)),esc(adv?.advance_date||'—'),safeMoney(r.amount),esc(r.method||'—'),esc(r.notes||'—'),userRole==='administrator'?`<button type="button" class="soft small" title="Edit repayment" aria-label="Edit repayment" onclick="gcEditStaffRepayment('${r.id}')">${window.gcPaymentPencilIcon}</button>`:'—']})],'No repayments recorded.');
  $('gcPayrollAttendanceRows').innerHTML=tbl([['Date','Worker','Status','Hours','Overtime','Notes'],...attendanceRows.slice(0,100).map(r=>[esc(r.attendance_date),esc(workerName(r.worker_id)),esc(r.status),esc(r.hours_worked),esc(r.overtime_hours),esc(r.notes||'')])],'No attendance records yet.');
  }
  $('gcAdvanceForm').addEventListener('submit',async e=>{
   e.preventDefault();const form=e.currentTarget;if(form.dataset.saving==='true')return;form.dataset.saving='true';const button=form.querySelector('button[type=submit],button:not([type])');if(button){button.disabled=true;button.dataset.oldText=button.textContent;button.textContent='Saving advance…'}
   try{
    if(!user?.id||!sb)throw new Error('Your session has expired. Sign in again.');
    const workerId=Number($('gcAdvanceWorker').value),worker=(workers||[]).find(w=>Number(w.id)===workerId&&w.is_active!==false),date=$('gcAdvanceDate').value,amount=Number($('gcAdvanceAmount').value),cents=Math.round((amount+Number.EPSILON)*100),purpose=$('gcAdvancePurpose').value.trim()||null,notes=$('gcAdvanceNotes').value.trim()||null;
    if(!worker)throw new Error('Select an active worker.');
    if(!window.gcIsValidIsoDateV98(date)||date>today)throw new Error('Enter a valid advance date no later than today.');
    if(!Number.isFinite(amount)||cents<=0||Math.abs(amount*100-cents)>1e-7)throw new Error('Enter an advance amount above zero to two decimal places.');
    const row={user_id:user.id,worker_id:workerId,advance_date:date,amount:cents/100,purpose,notes};
    const duplicate=await window.gcAskDuplicatePaymentV107('gc_payroll_advances',row,'staff advance');if(!duplicate.proceed)return;
    const {data,error}=await sb.from('gc_payroll_advances').insert(row).select('id').maybeSingle();
    if(error){const after=await window.gcPaymentExactCountV107('gc_payroll_advances',row);if(after<=duplicate.beforeCount)throw error;}
    if(!error&&!data?.id)throw new Error('The database did not confirm the advance. Check the advance register before trying again.');
    form.reset();$('gcAdvanceDate').value=todayLocal();
    try{await refresh();toast('Staff advance recorded')}catch(refreshError){appAlert('Staff advance was saved, but the register did not refresh. Do not record it again; refresh the page. '+(refreshError?.message||''))}
   }catch(error){appAlert('Staff advance could not be saved or confirmed: '+(error?.message||String(error)))}
   finally{form.dataset.saving='false';if(button){button.disabled=false;button.textContent=button.dataset.oldText||'Record advance'}}
  });
  $('gcAttendanceForm').addEventListener('submit',async e=>{e.preventDefault();const row={user_id:user.id,worker_id:Number($('gcAttendanceWorker').value),attendance_date:$('gcPayrollAttendanceDate').value,status:$('gcAttendanceStatus').value,hours_worked:Number($('gcAttendanceHours').value||0),overtime_hours:Number($('gcAttendanceOvertime').value||0),notes:$('gcAttendanceNotes').value.trim()||null};const {error}=await sb.from('gc_payroll_attendance').upsert(row,{onConflict:'user_id,worker_id,attendance_date'});if(error)return appAlert('Could not save attendance: '+error.message);await refresh();toast('Attendance saved')});
  $('gcPayrollRefresh').addEventListener('click',refresh);
  window.gcPayrollAdvanceRepayLocksV107=window.gcPayrollAdvanceRepayLocksV107||new Set();
  async function editRepayment(advanceId,paymentId=null){
   const key=String(advanceId);if(userRole!=='administrator'||window.gcPayrollAdvanceRepayLocksV107.has(key))return;
   window.gcPayrollAdvanceRepayLocksV107.add(key);
   try{
    if(!sb||!user?.id)throw new Error('Sign in again.');
    const advResult=await sb.from('gc_payroll_advances').select('*').eq('id',advanceId).eq('user_id',user.id).maybeSingle();
    if(advResult.error)throw advResult.error;if(!advResult.data)throw new Error('Advance not found.');
    const adv=advResult.data;let payment=null;
    if(paymentId){const result=await sb.from('gc_staff_advance_repayments').select('*').eq('id',paymentId).eq('advance_id',advanceId).eq('user_id',user.id).maybeSingle();if(result.error)throw result.error;if(!result.data)throw new Error('Repayment not found.');payment=result.data}
    const limit=Math.round((Number(adv.amount)-Number(adv.amount_repaid)+Number(payment?.amount||0))*100)/100;
    const fields=[{id:'amount',label:'AMOUNT (ZMW)',type:'number',value:payment?Number(payment.amount).toFixed(2):'',min:'0.01',max:limit.toFixed(2),step:'0.01',required:true}];
    if(!payment?.legacy)fields.push({id:'date',label:'PAYMENT DATE',type:'date',value:payment?.payment_date||todayLocal(),min:adv.advance_date,max:todayLocal(),required:true});
    fields.push({id:'method',label:'PAYMENT METHOD',type:'text',value:payment?.method||''},{id:'notes',label:'NOTES',type:'textarea',value:payment?.notes||'',maxlength:300});
    const entry=await window.gcThemedForm({title:payment?'EDIT STAFF ADVANCE REPAYMENT':'RECORD STAFF ADVANCE REPAYMENT',submitText:'SAVE REPAYMENT',fields,validate:v=>{
     const n=Number(v.amount);if(!Number.isFinite(n)||n<=0||n>limit||Math.abs(n*100-Math.round(n*100))>1e-7)return 'Enter a positive amount within the outstanding balance.';
     if(!payment?.legacy&&(!window.gcIsValidIsoDateV98(v.date)||v.date<adv.advance_date||v.date>todayLocal()))return 'Choose a payment date between the advance date and today.';
     return true;
    }});if(!entry)return;
    const result=await sb.rpc('gc_save_staff_advance_repayment_v1',{p_advance_id:Number(advanceId),p_id:paymentId?Number(paymentId):null,p_date:payment?.legacy?null:entry.date,p_amount:Number(entry.amount),p_method:entry.method||null,p_notes:entry.notes||null});
    if(result.error)throw result.error;if(!result.data)throw new Error('Save was not confirmed. Refresh the history before retrying.');
    try{await refresh();toast('Repayment saved')}catch(error){appAlert('Repayment saved. Refresh the page to see the updated history.')}
   }catch(error){appAlert('Repayment could not be confirmed: '+(error?.message||String(error))+'. Refresh the history before retrying.')}
   finally{window.gcPayrollAdvanceRepayLocksV107.delete(key)}
  }
  window.gcPayrollRepay=id=>editRepayment(id);
  window.gcEditStaffRepayment=async id=>{const payment=repayments.find(r=>String(r.id)===String(id));if(payment)await editRepayment(payment.advance_id,payment.id)};
  const payrollPage=$('page-payroll');let wasVisible=!!payrollPage&&!payrollPage.classList.contains('hidden');const onVisibility=()=>{const visible=!!payrollPage&&!payrollPage.classList.contains('hidden');if(visible&&!wasVisible&&sb&&user)refresh().catch(error=>appAlert('Could not load payroll add-ons: '+(error?.message||String(error))));wasVisible=visible};if(payrollPage){new MutationObserver(onVisibility).observe(payrollPage,{attributes:true,attributeFilter:['class']});if(wasVisible&&sb&&user)refresh().catch(error=>appAlert('Could not load payroll add-ons: '+(error?.message||String(error))))}
 };
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',add);else add();
})();
;
/* GC bundle script 12: gc-fixed-assets-functionality */
let gcFixedAssetRows=[];
let gcFixedAssetRowsLoaded=false;window.gcFixedAssetRows=gcFixedAssetRows;window.gcFixedAssetRowsLoaded=false;
async function gcRenderFixedAssets(forceRefresh=false){
 const host=document.getElementById('gcFixedAssetRows'); if(!host)return;
 if(!sb||!user||userRole!=='administrator'){host.innerHTML='<div class="empty">Administrator access required.</div>';return;}
 if(forceRefresh||!gcFixedAssetRowsLoaded){
  host.innerHTML='<div class="empty">Loading fixed assets…</div>';
  const {data,error}=await sb.from('gc_fixed_assets').select('*').order('purchase_date',{ascending:false});
  if(error){gcFixedAssetRowsLoaded=false;host.innerHTML='<div class="empty">Fixed-assets table is not ready. Run GC_FIXED_ASSETS.sql in Supabase SQL Editor, then refresh this section. '+esc(error.message)+'</div>';return;}
  gcFixedAssetRows=data||[];gcFixedAssetRowsLoaded=true;window.gcFixedAssetRows=gcFixedAssetRows;window.gcFixedAssetRowsLoaded=true;window.dispatchEvent(new Event('gcWorkingCapitalSourcesUpdated'));
 }
 const q=(document.getElementById('gcAssetSearch')?.value||'').trim().toLowerCase();
 const filtered=gcFixedAssetRows.filter(a=>gcSearchMatches([a.asset_name,a.category,a.location,a.condition,a.notes,a.purchase_date,a.purchase_cost,a.quantity],q));
 host.innerHTML=tbl([['Asset name','Category','Purchase date','Unit cost (ZMW)','Quantity','Total cost (ZMW)','Condition','Location','Notes','Action'],...filtered.map(a=>[esc(a.asset_name),esc(a.category),esc(a.purchase_date||''),money(a.purchase_cost),String(a.quantity),money(Number(a.purchase_cost||0)*Number(a.quantity||0)),esc(a.condition||''),esc(a.location||''),esc(a.notes||''),`<button class="danger small" type="button" onclick="gcDeleteFixedAsset('${a.id}')">Delete</button>`])],'No fixed assets match your search.');gcSetSearchFeedback('gcAssetSearch',q,filtered.length,gcFixedAssetRows.length,'assets');
}
document.getElementById('gcFixedAssetForm')?.addEventListener('submit',async e=>{
 e.preventDefault();const form=e.currentTarget;if(form.dataset.saving==='true')return;form.dataset.saving='true';
 const button=form.querySelector('button[type=submit],button:not([type])');if(button){button.disabled=true;button.dataset.oldText=button.textContent;button.textContent='Saving asset…'}
 try{
  if(userRole!=='administrator'||!sb||!user?.id)throw new Error('Administrator access required.');
  const row={user_id:user.id,asset_name:document.getElementById('gcAssetName').value.trim(),category:document.getElementById('gcAssetCategory').value,purchase_date:document.getElementById('gcAssetPurchaseDate').value,purchase_cost:Number(document.getElementById('gcAssetCost').value),quantity:Number(document.getElementById('gcAssetQuantity').value),condition:document.getElementById('gcAssetCondition').value,location:document.getElementById('gcAssetLocation').value.trim()||null,notes:document.getElementById('gcAssetNotes').value.trim()||null};
  if(!row.asset_name||!Number.isFinite(row.purchase_cost)||row.purchase_cost<0||Math.round(row.purchase_cost*100)!==row.purchase_cost*100||!Number.isInteger(row.quantity)||row.quantity<1||!window.gcIsValidIsoDateV98(row.purchase_date))throw new Error('Enter a valid asset name, purchase date, non-negative cost to two decimal places and whole-number quantity.');
  const {data,error}=await sb.from('gc_fixed_assets').insert(row).select('id').maybeSingle();
  if(error)throw error;if(!data?.id)throw new Error('Supabase did not confirm the fixed asset record.');
  form.reset();document.getElementById('gcAssetQuantity').value='1';document.getElementById('gcAssetPurchaseDate').value=typeof today==='string'?today:new Date().toISOString().slice(0,10);
  try{await gcRenderFixedAssets(true);window.dispatchEvent(new Event('gcWorkingCapitalSourcesUpdated'));toast('Fixed asset saved')}
  catch(refreshError){appAlert('Fixed asset was saved, but the register could not refresh. Do not add it again; refresh the page. '+(refreshError?.message||''))}
 }catch(error){appAlert('Fixed asset could not be saved: '+(error?.message||String(error)))}
 finally{form.dataset.saving='false';if(button){button.disabled=false;button.textContent=button.dataset.oldText||'Save fixed asset'}}
});
document.getElementById('gcAssetSearch')?.addEventListener('input',()=>gcRenderFixedAssets(false));
window.gcDeleteFixedAsset=async id=>{if(userRole!=='administrator')return appAlert('Administrator access required.');if(!await themedConfirm('Delete this fixed asset record?'))return;try{const {data,error}=await sb.from('gc_fixed_assets').delete().eq('id',id).eq('user_id',user.id).select('id').maybeSingle();if(error){appAlert('Fixed asset could not be deleted: '+error.message);return}if(!data){appAlert('No fixed asset was deleted. Refresh the register and check your permissions.');return}await gcRenderFixedAssets(true);window.dispatchEvent(new Event('gcWorkingCapitalSourcesUpdated'));toast('Fixed asset deleted')}catch(error){appAlert('Fixed asset could not be deleted: '+(error?.message||String(error)))}};
document.getElementById('gcAssetExport')?.addEventListener('click',()=>window.gcDownloadCsv('grateful-collective-fixed-assets.csv',[['Asset name','Category','Purchase date','Purchase cost ZMW','Quantity','Total cost ZMW','Condition','Location','Notes'],...gcFixedAssetRows.map(a=>[a.asset_name,a.category,a.purchase_date,a.purchase_cost,a.quantity,Number(a.purchase_cost||0)*Number(a.quantity||0),a.condition,a.location,a.notes])]));
(function(){const d=document.getElementById('gcAssetPurchaseDate');if(d&&!d.value)d.value=typeof today==='string'?today:new Date().toISOString().slice(0,10);const type=document.getElementById('pupilType'),wrap=document.getElementById('newPupilRequirementsWrap');const isNew=()=>['NEW','NEWCOMER'].includes(String(type?.value||'').trim().toUpperCase());const update=()=>{if(!type||!wrap)return;wrap.hidden=!isNew()};type?.addEventListener('change',update);document.getElementById('pupilForm')?.addEventListener('reset',()=>{if(wrap){wrap.hidden=true;wrap.querySelectorAll('input[type=checkbox]').forEach(c=>c.checked=false)}});update();})();
;
/* GC bundle script 13: unnamed */
window.editWorker=async function(id){
 const w=workers.find(x=>String(x.id)===String(id));if(!w)return;
 const departments=['Administration','School','TUCK SHOP','SALOON','GROCERY','Rentals','Other'];if(w.department&&!departments.includes(w.department))departments.push(w.department);
 const employments=['Permanent','Contract','Part-time','Casual','Hourly'],frequencies=['Monthly','Weekly','Daily','Hourly'];
 const entry=await window.gcThemedForm({title:'EDIT WORKER DETAILS',description:`Update the employment details for ${w.full_name||'this worker'}. All fields are on this single form.`,submitText:'SAVE CHANGES',fields:[
  {id:'name',label:'WORKER FULL NAME',type:'text',value:w.full_name||'',maxlength:'160',required:true},
  {id:'title',label:'JOB TITLE',type:'text',value:w.job_title||'',maxlength:'120'},
  {id:'salary',label:'BASIC SALARY (ZMW)',type:'number',value:Number(w.basic_salary||0).toFixed(2),min:'0',step:'0.01',required:true},
  {id:'phone',label:'MOBILE NUMBER / CONTACT',type:'tel',value:w.phone||'',maxlength:'40'},
  {id:'department',label:'DEPARTMENT / BUSINESS AREA',type:'select',value:w.department||'Administration',options:departments.map(v=>({value:v,label:gcAreaLabel(v)}))},
  {id:'employment',label:'EMPLOYMENT TYPE',type:'select',value:w.employment_type||'Permanent',options:employments},
  {id:'frequency',label:'PAY FREQUENCY',type:'select',value:w.pay_frequency||'Monthly',options:frequencies},
  {id:'start_date',label:'START DATE',type:'date',value:String(w.start_date||'').slice(0,10)},
  {id:'bank_name',label:'BANK / PAYMENT PROVIDER',type:'text',value:w.bank_name||''},
  {id:'payment_account',label:'ACCOUNT / MOBILE NUMBER',type:'text',value:w.payment_account||''}
 ],validate:v=>{const salary=Number(v.salary);if(!v.name.trim())return 'Worker full name is required.';if(!Number.isFinite(salary)||salary<0||Math.abs(salary*100-Math.round(salary*100))>1e-7)return 'Enter a non-negative salary with no more than two decimal places.';return true;}});
 if(!entry)return;
 try{const salary=Number(entry.salary);const {data,error}=await sb.from('workers').update({full_name:entry.name.trim(),job_title:entry.title.trim()||null,basic_salary:salary,phone:entry.phone.trim()||null,department:entry.department||'Administration',employment_type:entry.employment||'Permanent',pay_frequency:entry.frequency||'Monthly',start_date:entry.start_date||null,bank_name:entry.bank_name.trim()||null,payment_account:entry.payment_account.trim()||null}).eq('id',id).eq('user_id',user.id).select('id').maybeSingle();if(error)throw error;if(!data)throw new Error('No worker record was updated. Refresh the register and check your permissions.');try{await loadRecords();toast('Worker updated')}catch(refreshError){appAlert('Worker was updated, but the register did not refresh. Do not edit it again; refresh the page. '+(refreshError?.message||''))}}catch(error){appAlert('Worker could not be updated: '+(error?.message||String(error)))}
};
// Payroll editing is registered later through the shared V126 single-card form.
;
/* GC bundle script 14: gc-teacher-return-script */
(()=>{
 const $t=id=>document.getElementById(id); let teacherReturns=[];
 const teacherList=()=> (workers||[]).filter(w=>['teacher','owner'].includes(String(w.job_title||'').trim().toLowerCase()));
 const cents=n=>Math.round((Number(n)||0)*100)/100;
 const rateValue=id=>{const v=Number($t(id)?.value);return Number.isFinite(v)&&v>=0&&v<=100?v:null};const contribution=(gross,rate)=>cents(Math.max(0,Number(gross)||0)*rate/100);
 const escT=v=>typeof esc==='function'?esc(v):String(v??'');
 function updateShare(){if(!$t('gcTeacherGross'))return;const gross=Number($t('gcTeacherGross').value)||0,er=rateValue('gcTeacherEmployerRate'),ee=rateValue('gcTeacherEmployeeRate');$t('gcTeacherEmployerShare').value=er===null?'':contribution(gross,er).toFixed(2);$t('gcTeacherEmployeeShare').value=ee===null?'':contribution(gross,ee).toFixed(2)}
 function refreshTeacherChoices(){const sel=$t('gcTeacherWorker');if(!sel)return;const old=sel.value;sel.innerHTML='<option value="">Select teacher or owner</option>'+teacherList().map(w=>`<option value="${escT(w.id)}">${escT(w.full_name)} — ${escT(w.job_title)}</option>`).join('');if(old)sel.value=old}
 function renderTeacherReturns(){const el=$t('gcTeacherReturnRows');if(!el)return;const head=['SSN/NRC','Surname','Firstname','Other Name','Gross Wage','Employer Share','Employee Share','Actions'];const body=teacherReturns.map(r=>[escT([r.ssno,r.nrc_no].filter(Boolean).join(' / ')),escT(r.surname),escT(r.firstname),escT(r.other_name||''),money(r.gross_wage),money(r.employer_share),money(r.employee_share),`<span class="gc-return-actions"><button type="button" class="worker-edit-icon" title="Edit return details" aria-label="Edit return details" onclick="gcEditTeacherReturn('${r.id}')">✎</button><button type="button" class="gc-return-delete" title="Delete return details" aria-label="Delete return details" onclick="gcDeleteTeacherReturn('${r.id}')">×</button></span>`]);el.innerHTML=tbl([head,...body],'No teacher return details saved yet. Add each teacher above.');}
 async function loadTeacherReturns(){if(!sb||!user)return;const {data,error}=await sb.from('gc_teacher_napsa_returns').select('*').order('year',{ascending:false}).order('month',{ascending:false});if(error){if(!window.gcTeacherReturnTableWarned){window.gcTeacherReturnTableWarned=true;appAlert('Teacher return records could not be refreshed. Existing displayed records have been retained. Check the table and its RLS policies. '+error.message);}return}teacherReturns=data||[];window.gcTeacherReturnTableWarned=false;renderTeacherReturns();}
 function resetForm(){const f=$t('gcTeacherReturnForm');f.reset();$t('gcTeacherReturnId').value='';$t('gcTeacherAccount').value='';if($t('gcTeacherEmployerRate'))$t('gcTeacherEmployerRate').value='5';if($t('gcTeacherEmployeeRate'))$t('gcTeacherEmployeeRate').value='5';$t('gcTeacherYear').value=new Date().getFullYear();$t('gcTeacherMonth').value=String(new Date().getMonth()+1);if($t('gcTeacherSSNNRC'))$t('gcTeacherSSNNRC').value='';if($t('gcTeacherNRCNo'))$t('gcTeacherNRCNo').value='';$t('gcTeacherReturnSave').textContent='Save return details';$t('gcTeacherReturnCancel').hidden=true;refreshTeacherChoices();updateShare()}
 window.gcEditTeacherReturn=id=>{const r=teacherReturns.find(x=>String(x.id)===String(id));if(!r)return;const fields={gcTeacherReturnId:r.id,gcTeacherWorker:r.worker_id,gcTeacherAccount:r.account_number,gcTeacherYear:r.year,gcTeacherMonth:String(r.month),gcTeacherSSNNRC:r.ssno||'',gcTeacherNRCNo:r.nrc_no||'',gcTeacherSurname:r.surname||'',gcTeacherFirstname:r.firstname||'',gcTeacherOtherName:r.other_name||'',gcTeacherGross:r.gross_wage,gcTeacherEmployerRate:r.employer_rate??5,gcTeacherEmployeeRate:r.employee_rate??5};Object.entries(fields).forEach(([id,v])=>{if($t(id))$t(id).value=v});$t('gcTeacherReturnSave').textContent='Save changes';$t('gcTeacherReturnCancel').hidden=false;if($t('gcTeacherReturnContent'))$t('gcTeacherReturnContent').hidden=false;if($t('gcTeacherReturnToggle')){$t('gcTeacherReturnToggle').textContent='−';$t('gcTeacherReturnToggle').setAttribute('aria-expanded','true')}$t('gcTeacherWorker')?.focus({preventScroll:true});updateShare()};
 async function deleteTeacherReturn(id){
  const r=teacherReturns.find(x=>String(x.id)===String(id));if(!r)return;
  const overlay=document.createElement('div');overlay.className='gc-payroll-modal-overlay';
  overlay.innerHTML=`<div class="gc-payroll-modal"><h2>DELETE TEACHER RETURN</h2><p>Delete the return details for <strong>${escT([r.firstname,r.surname].filter(Boolean).join(' '))}</strong>?</p><div class="gc-payroll-modal-actions"><button type="button" class="soft" data-cancel>Cancel</button><button type="button" class="gc-return-confirm-delete" data-delete>Delete return</button></div></div>`;
  document.body.appendChild(overlay);overlay.querySelector('[data-cancel]').onclick=()=>overlay.remove();
  overlay.addEventListener('click',e=>{if(e.target===overlay)overlay.remove()});
  overlay.querySelector('[data-delete]').onclick=async()=>{
   const button=overlay.querySelector('[data-delete]');if(button){button.disabled=true;button.textContent='Deleting…'}
   try{
    const {data,error}=await sb.from('gc_teacher_napsa_returns').delete().eq('id',id).select('id').maybeSingle();
    if(error){appAlert('Teacher return details could not be deleted: '+error.message);return}
    if(!data){appAlert('No Teacher NAPSA return record was deleted. Refresh and check your permissions.');return}
    overlay.remove();await loadTeacherReturns();toast('Teacher return details deleted');
   }catch(error){appAlert('Teacher return details could not be deleted: '+(error?.message||String(error)))}
   finally{if(button){button.disabled=false;button.textContent='Delete return'}}
  };
 }
 window.gcDeleteTeacherReturn=id=>deleteTeacherReturn(id);
 function init(){if(!$t('gcTeacherReturnForm')||$t('gcTeacherReturnForm').dataset.ready)return;$t('gcTeacherReturnForm').dataset.ready='1';$t('gcTeacherGross').addEventListener('input',updateShare);$t('gcTeacherEmployerRate').addEventListener('input',updateShare);$t('gcTeacherEmployeeRate').addEventListener('input',updateShare);$t('gcTeacherWorker').addEventListener('change',()=>{const w=teacherList().find(x=>String(x.id)===String($t('gcTeacherWorker').value));if(!w)return;const parts=String(w.full_name||'').trim().split(/\s+/);$t('gcTeacherFirstname').value=parts.shift()||'';$t('gcTeacherSurname').value=parts.pop()||'';$t('gcTeacherOtherName').value=parts.join(' ')});$t('gcTeacherReturnCancel').onclick=()=>{resetForm();closeTeacherReturnForm()};const toggle=$t('gcTeacherReturnToggle'),content=$t('gcTeacherReturnContent'),closeButton=$t('gcTeacherReturnClose');const closeTeacherReturnForm=()=>{if(content)content.hidden=true;if(toggle){toggle.setAttribute('aria-expanded','false');toggle.textContent='＋';toggle.focus({preventScroll:true})}};if(toggle&&content){content.hidden=true;toggle.setAttribute('aria-expanded','false');toggle.textContent='＋';toggle.onclick=()=>{content.hidden=!content.hidden;toggle.setAttribute('aria-expanded',String(!content.hidden));toggle.textContent=content.hidden?'＋':'−';if(!content.hidden)$t('gcTeacherWorker')?.focus({preventScroll:true})};content.addEventListener('click',e=>{if(e.target===content)closeTeacherReturnForm()});closeButton?.addEventListener('click',closeTeacherReturnForm);document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!content.hidden)closeTeacherReturnForm()})}$t('gcTeacherReturnForm').addEventListener('submit',async e=>{e.preventDefault();const form=e.currentTarget;if(form.dataset.saving==='true')return;form.dataset.saving='true';const save=$t('gcTeacherReturnSave');if(save){save.disabled=true;save.dataset.oldText=save.textContent;save.textContent='Saving return…'}try{if(userRole!=='administrator')return appAlert('Administrator access required.');const wid=$t('gcTeacherWorker').value,w=teacherList().find(x=>String(x.id)===String(wid));if(!w)return appAlert('Select a worker whose job description is Teacher or Owner.');const nameParts=String(w.full_name||'').trim().split(/\s+/),surname=$t('gcTeacherSurname').value.trim(),firstname=$t('gcTeacherFirstname').value.trim();const account=$t('gcTeacherAccount').value.trim(),year=Number($t('gcTeacherYear').value),month=Number($t('gcTeacherMonth').value);if(!account||account.length>40||!Number.isInteger(year)||year<2000||year>2100||!Number.isInteger(month)||month<1||month>12)return appAlert('Enter a valid employer account number, return year and return month.');const gross=cents($t('gcTeacherGross').value),employerRate=rateValue('gcTeacherEmployerRate'),employeeRate=rateValue('gcTeacherEmployeeRate');if(!Number.isFinite(gross)||gross<=0)return appAlert('Enter a gross wage greater than zero.');if(employerRate===null||employeeRate===null)return appAlert('Contribution rates must be between 0 and 100 percent.');const payload={user_id:user.id,worker_id:wid,account_number:$t('gcTeacherAccount').value.trim(),year:Number($t('gcTeacherYear').value),month:Number($t('gcTeacherMonth').value),ssno:$t('gcTeacherSSNNRC').value.trim()||null,nrc_no:$t('gcTeacherNRCNo').value.trim()||null,surname,firstname,other_name:$t('gcTeacherOtherName').value.trim()||null,gross_wage:gross,employer_rate:employerRate,employee_rate:employeeRate,employer_share:contribution(gross,employerRate),employee_share:contribution(gross,employeeRate)};const id=$t('gcTeacherReturnId').value;const duplicate=teacherReturns.find(r=>String(r.id)!==String(id)&&String(r.worker_id)===String(wid)&&Number(r.year)===year&&Number(r.month)===month);if(duplicate)return appAlert('A Teacher NAPSA return already exists for this worker and month. Edit the existing return instead of adding another.');const result=id?await sb.from('gc_teacher_napsa_returns').update(payload).eq('id',id).eq('user_id',user.id).select('id').maybeSingle():await sb.from('gc_teacher_napsa_returns').insert(payload).select('id').maybeSingle();if(result.error)return appAlert('Teacher return details could not be saved: '+result.error.message);if(!result.data?.id)return appAlert('Supabase did not confirm the teacher return was saved.');await loadTeacherReturns();resetForm();closeTeacherReturnForm();toast(id?'Teacher return details updated':'Teacher return details saved')}catch(error){appAlert('Teacher return details could not be saved: '+(error?.message||String(error)))}finally{form.dataset.saving='false';if(save){save.disabled=false;save.textContent=save.dataset.oldText||'Save return details'}}});refreshTeacherChoices();resetForm();loadTeacherReturns();}
 const oldRenderPayroll=window.renderPayroll; if(typeof oldRenderPayroll==='function')window.renderPayroll=function(){oldRenderPayroll();refreshTeacherChoices();renderTeacherReturns()};
 const originalLoad=window.loadRecords; // loadRecords is lexical, so also refresh after page opens
 document.addEventListener('click',e=>{const b=e.target.closest('[data-page="payroll"]');if(b)setTimeout(()=>{init();loadTeacherReturns()},250)});
 const payrollPage=$t('page-payroll');if(payrollPage){const observer=new MutationObserver(()=>{if(!payrollPage.classList.contains('hidden')){init();refreshTeacherChoices()}});observer.observe(payrollPage,{attributes:true,attributeFilter:['class']});}
 const originalLoadRecords=window.loadRecords;if(typeof originalLoadRecords==='function'&&!window.gcTeacherLoadWrapped){window.gcTeacherLoadWrapped=true;window.loadRecords=async function(){const result=await originalLoadRecords.apply(this,arguments);refreshTeacherChoices();return result};}
 document.addEventListener('DOMContentLoaded',init);setTimeout(init,800);
})();
;
/* GC bundle script 15: unnamed */
/* Pupil action fixes: never intercept clicks in capture phase; keep buttons separate from card toggles. */
(function(){
 const originalEdit=window.editPupil;
 if(typeof originalEdit==='function')window.editPupil=function(id){
   const p=pupils.find(x=>String(x.id)===String(id));if(!p){appAlert('Pupil profile not found. Refresh the register and try again.');return;}
   const panel=document.querySelector('#page-pupils .pupil-form-panel');
   if(panel){panel.hidden=false;panel.style.display='block';const body=panel.querySelector(':scope > .school-collapsible-body');if(body){body.hidden=false;const toggle=panel.querySelector(':scope > .school-collapsible-heading .school-card-toggle');if(toggle){toggle.textContent='−';toggle.setAttribute('aria-expanded','true');}}}
   originalEdit(id);
   const save=document.getElementById('pupilSaveBtn');if(save)save.textContent='UPDATE PUPIL';
   const form=document.getElementById('pupilForm');if(form)form.scrollIntoView({behavior:'auto',block:'start'});
 };
})();
;
/* GC bundle script 16: gc-final-payroll-sync */
/* One source of truth for the selected payroll month's unpaid net pay. */
(function(){
 function rows(){try{return typeof payrollRecords!=='undefined'&&Array.isArray(payrollRecords)?payrollRecords:[]}catch(_){return []}}
 function month(){var el=document.getElementById('payPeriod');return String(el&&el.value||new Date().toISOString().slice(0,10)).slice(0,7)}
 function amount(){return rows().filter(function(r){return String(r.pay_period||'').slice(0,7)===month()&&!['paid','cancelled','void'].includes(String(r.payment_status||'').trim().toLowerCase())}).reduce(function(s,r){var n=Number(r.net_pay||0);return s+(Number.isFinite(n)?Math.max(0,n):0)},0)}
 function sync(){var payroll=amount(),v=typeof money==='function'?money(payroll):'K'+new Intl.NumberFormat('en-ZM',{maximumFractionDigits:0}).format(payroll);var dash=document.getElementById('gcDashLeftToPay'),pay=document.getElementById('payrollTotal');if(dash)dash.textContent=v;if(pay)pay.textContent=v;}
 window.gcCalculateLeftToPay=amount;window.gcSyncLeftToPay=sync;
 var rp=window.renderPayroll;if(typeof rp==='function')window.renderPayroll=function(){var r=rp.apply(this,arguments);sync();return r};
 var lr=window.loadRecords;if(typeof lr==='function')window.loadRecords=async function(){var r=await lr.apply(this,arguments);sync();if(typeof renderDashExtras==='function'){try{renderDashExtras()}catch(e){console.error('Dashboard refresh:',e)}}return r};
 document.addEventListener('change',function(e){if(e.target&&e.target.id==='payPeriod')sync()});
 document.addEventListener('DOMContentLoaded',sync);
 // Avoid a second observer (and never watch the whole document body) for payroll totals.
 window.addEventListener('focus',sync);
})();
;
/* GC bundle script 17: gc-unified-card-and-action-repair */
(function(){
 const SKIP='#__no-skip';
 function setup(){
  document.querySelectorAll('.panel').forEach(panel=>{
   if(panel.closest(SKIP)||panel.dataset.gcCardReady==='1')return;
   let head=panel.querySelector(':scope > .school-collapsible-heading');
   let body=panel.querySelector(':scope > .school-collapsible-body');
   if(!head){
    const heading=panel.querySelector(':scope > h3, :scope > .pupil-form-heading, :scope > .pupil-register-heading');
    if(!heading)return;
    head=document.createElement('div');head.className='school-collapsible-heading';
    body=document.createElement('div');body.className='school-collapsible-body';
    let node=heading.nextSibling;while(node){const next=node.nextSibling;body.appendChild(node);node=next;}
    heading.remove();head.appendChild(heading);panel.insertBefore(head,panel.firstChild);panel.appendChild(body);
   } else if(!body){
    body=document.createElement('div');body.className='school-collapsible-body';
    let node=head.nextSibling;while(node){const next=node.nextSibling;body.appendChild(node);node=next;}
    panel.appendChild(body);
   }
   if(!body)return;
   const initiallyOpen=panel.closest('#page-payables')?false:(panel.closest('#page-dashboard')?false:!panel.closest('#page-pupils,#page-payroll,#page-shops'));
   body.hidden=!initiallyOpen;
   head.setAttribute('role','button');head.setAttribute('tabindex','0');head.setAttribute('aria-expanded',String(initiallyOpen));
   const flip=()=>{body.hidden=!body.hidden;head.setAttribute('aria-expanded',String(!body.hidden));};
   head.addEventListener('click',e=>{if(e.target.closest('button,a,input,select,textarea,form,[data-no-card-toggle],label'))return;flip();});
   head.addEventListener('keydown',e=>{if(e.target!==head)return;if(e.key==='Enter'||e.key===' '){e.preventDefault();flip();}});
   panel.dataset.gcCardReady='1';
  });
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',setup,{once:true});else setup();
})();
;
/* GC bundle script 18: gc-phase1-laptop-navigation */
(function(){
  const layout=document.querySelector('.layout');
  const side=document.getElementById('side');
  const toggle=document.getElementById('sideToggle');
  if(!layout||!side||!toggle)return;
  const desktop=window.matchMedia('(min-width: 651px)');
  const isMobileMode=()=>window.gcDeviceContext ? !!window.gcDeviceContext.isMobile : !desktop.matches;
  let wasDesktop=!isMobileMode();
  function syncViewport(){
    const desktopMode=!isMobileMode();
    if(desktopMode){
      layout.classList.remove('nav-only');
      layout.classList.add('section-only');
      side.classList.remove('open');
      side.setAttribute('aria-hidden','false');
    }else{
      layout.classList.remove('sidebar-compact');
      // A phone must show either its selected section or its full-screen menu,
      // never both, and it must not retain a stale desktop sidebar state.
      if(wasDesktop || (!layout.classList.contains('nav-only') && !layout.classList.contains('section-only'))){
        if(typeof window.closeMobileMenu==='function')window.closeMobileMenu();
        else {layout.classList.remove('nav-only');layout.classList.add('section-only');side.classList.remove('open')}
      }
    }
    wasDesktop=desktopMode;
    toggle.setAttribute('aria-expanded',desktopMode?String(!layout.classList.contains('sidebar-compact')):String(layout.classList.contains('nav-only')));
    toggle.title=desktopMode?(layout.classList.contains('sidebar-compact')?'Expand navigation':'Collapse navigation'):'Open navigation';
  }
  toggle.onclick=function(){
    if(!isMobileMode()){
      layout.classList.remove('nav-only');
      layout.classList.add('section-only');
      const compact=layout.classList.toggle('sidebar-compact');
      toggle.setAttribute('aria-expanded',String(!compact));
      toggle.title=compact?'Expand navigation':'Collapse navigation';
    }else if(typeof window.toggleMobileMenu==='function'){
      window.toggleMobileMenu();
    }else{
      layout.classList.toggle('nav-only');
      layout.classList.toggle('section-only');
    }
  };
  if(desktop.addEventListener)desktop.addEventListener('change',syncViewport);else if(desktop.addListener)desktop.addListener(syncViewport);
  window.addEventListener('gc:device-mode-change',syncViewport);
  window.addEventListener('resize',syncViewport,{passive:true});
  syncViewport();
})();
;
/* GC bundle script 19: gc-phase3-search-notifications-reports-js */
(function(){
 'use strict';
 const byId=id=>document.getElementById(id);
 const GC_SEARCH_APP_SCOPE='the-grateful-collective';
 const GC_SEARCH_TARGETS=new Set(['pupils','payroll','rentals','transactions','payables','tests','receivables','fixed-assets','shops','liabilities']);
 const norm=value=>String(value??'').toLocaleLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
 const asArray=value=>Array.isArray(value)?value:[];
 const allowed=()=>{try{return typeof allowedPages==='function'?allowedPages():new Set()}catch(_){return new Set()}};
 const canOpen=target=>GC_SEARCH_TARGETS.has(target)&&allowed().has(target);
 const safeMoney=value=>{try{return typeof money==='function'?money(Number(value||0)):'K'+new Intl.NumberFormat('en-ZM',{maximumFractionDigits:0}).format(Number(value)||0)}catch(_){return 'K'+new Intl.NumberFormat('en-ZM',{maximumFractionDigits:0}).format(Number(value)||0)}};
 const addText=(el,tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;n.textContent=String(text??'');el.appendChild(n);return n};

 // Universal search indexes only data already loaded for the signed-in user's role.
 function buildSearchIndex(){
  const items=[];
  const push=(title,section,target,detail,needle,terms=[],metadata={})=>{
   if(!title||!canOpen(target))return;
   const haystack=[title,section,detail,...terms].filter(Boolean).join(' ');
   items.push({appScope:GC_SEARCH_APP_SCOPE,title:String(title),section,target,detail:String(detail||''),needle:String(needle||title),haystack,search: norm(haystack),...metadata});
  };
  asArray(typeof pupils!=='undefined'?pupils:[]).forEach(p=>push(p.full_name||('Pupil #'+p.id),'PUPIL','pupils',[p.class_name,p.grade,p.parent_name,p.guardian_name,p.phone,p.contact_number].filter(Boolean).join(' · '),p.full_name||('Pupil #'+p.id),[p.id,p.class_name,p.phone,p.parent_name,p.guardian_name]));
  asArray(typeof workers!=='undefined'?workers:[]).forEach(w=>push(w.full_name||('Worker #'+w.id),'WORKER','payroll',[w.job_title,gcAreaLabel(w.department),w.phone,w.employment_type].filter(Boolean).join(' · '),w.full_name||('Worker #'+w.id),[w.id,w.job_title,w.department,w.phone]));
  asArray(typeof tenants!=='undefined'?tenants:[]).forEach(t=>push(t.tenant_name||t.building||('Rental #'+t.id),'RENTAL','rentals',[t.building,t.phone,t.monthly_rent?safeMoney(t.monthly_rent)+'/month':''].filter(Boolean).join(' · '),t.tenant_name||t.building||('Rental #'+t.id),[t.id,t.building,t.tenant_name,t.phone]));
  asArray(typeof transactions!=='undefined'?transactions:[]).forEach(t=>push(t.description||t.category||('Transaction #'+t.id),'TRANSACTION','transactions',[t.date,t.area,t.type,safeMoney(t.amount),t.method].filter(Boolean).join(' · '),t.description||t.category||('Transaction #'+t.id),[t.id,t.date,t.area,t.type,t.amount,t.method,t.expense_frequency,t.notes,t.category]));
  asArray(typeof rentPayments!=='undefined'?rentPayments:[]).forEach(r=>{const t=asArray(typeof tenants!=='undefined'?tenants:[]).find(x=>String(x.id)===String(r.rental_unit_id));const title=t?.tenant_name||t?.building||'Rent payment';push(title,'RENT PAYMENT','rentals',[r.payment_date,safeMoney(r.amount),r.method,t?.building].filter(Boolean).join(' · '),title,[r.id,r.payment_date,r.period_start,r.amount,r.method,t?.tenant_name,t?.building])});
  asArray(typeof suppliers!=='undefined'?suppliers:[]).forEach(x=>push(x.name||x.supplier_name||('Supplier #'+x.id),'SUPPLIER','payables',[x.contact_person||x.contact_name,x.phone||x.phone_number].filter(Boolean).join(' · '),x.name||x.supplier_name||('Supplier #'+x.id),[x.id,x.phone,x.opening_balance]));
  asArray(typeof payables!=='undefined'?payables:[]).forEach(p=>{const supplier=asArray(typeof suppliers!=='undefined'?suppliers:[]).find(x=>String(x.id)===String(p.supplier_id));const title=p.invoice_number||('Invoice #'+p.id);push(title,'TRADE PAYABLE','payables',[supplier?.name,p.due_date,safeMoney(typeof payableBalance==='function'?payableBalance(p):p.amount)].filter(Boolean).join(' · '),title,[p.id,p.description,p.business_area,p.due_date,supplier?.name,supplier?.phone])});
  asArray(typeof payrollRecords!=='undefined'?payrollRecords:[]).forEach(r=>{const w=asArray(typeof workers!=='undefined'?workers:[]).find(x=>String(x.id)===String(r.worker_id));const title=w?.full_name||('Payroll #'+r.id);push(title,'PAYROLL','payroll',[r.pay_period,r.payment_status,safeMoney(r.net_pay),r.payment_date].filter(Boolean).join(' · '),title,[r.id,r.pay_period,r.payment_status,r.payment_reference,r.net_pay,w?.job_title])});
  
  asArray(typeof testPayments!=='undefined'?testPayments:[]).forEach(r=>{const p=asArray(typeof pupils!=='undefined'?pupils:[]).find(x=>String(x.id)===String(r.pupil_id));const test=asArray(typeof schoolTests!=='undefined'?schoolTests:[]).find(x=>String(x.id)===String(r.test_id));const title=p?.full_name||('Pupil #'+r.pupil_id);push(title,'TEST FEE','tests',[test?.test_name,r.payment_date,safeMoney(r.amount),r.payment_status].filter(Boolean).join(' · '),title,[r.id,r.payment_date,r.payment_status,r.amount,test?.test_name])});
  // Extend global search to finance registers introduced after the original search index.
  asArray(window.gcTradeReceivables).forEach(r=>{
   const customer=r.customer_name||'Customer';
   const title=r.invoice_number||customer||('Receivable #'+r.id);
   push(title,'TRADE RECEIVABLE','receivables',[customer,r.description,r.invoice_date,r.due_date,safeMoney(r.amount)].filter(Boolean).join(' · '),title,[r.id,customer,r.customer_phone,r.invoice_number,r.description,r.invoice_date,r.due_date,r.amount,r.notes]);
  });
  asArray(window.gcTradeReceivablePayments).forEach(p=>{
   const r=asArray(window.gcTradeReceivables).find(x=>String(x.id)===String(p.receivable_id));
   const title=p.reference||('Collection #'+p.id);
   push(title,'RECEIVABLE COLLECTION','receivables',[r?.customer_name,r?.invoice_number,p.payment_date,safeMoney(p.amount),p.method].filter(Boolean).join(' · '),title,[p.id,p.reference,p.payment_date,p.amount,p.method,r?.customer_name,r?.invoice_number]);
  });
  asArray(window.gcFixedAssetRows).forEach(a=>{
   const title=a.asset_name||('Asset #'+a.id);
   push(title,'FIXED ASSET','fixed-assets',[a.category,a.location,a.condition,a.purchase_date,safeMoney(a.purchase_cost),'Quantity '+a.quantity].filter(Boolean).join(' · '),title,[a.id,a.asset_name,a.category,a.location,a.condition,a.notes,a.purchase_date,a.purchase_cost,a.quantity]);
  });
  asArray(window.gcExpenseManagementRows).forEach(r=>{
   const title=r.description||r.invoice_reference||('Expense #'+r.id);
   push(title,'COMPANY EXPENSE','transactions',[gcAreaLabel(r.business_area),r.category,r.supplier,r.invoice_reference,r.expense_date,safeMoney(r.amount),r.status].filter(Boolean).join(' · '),title,[r.id,r.expense_date,r.business_area,r.category,r.description,r.supplier,r.invoice_reference,r.amount,r.status,r.notes]);
  });
  asArray(window.gcPettyCashRows).forEach(r=>{
   const title=r.description||r.reference||('Petty cash #'+r.id);
   push(title,'PETTY CASH','transactions',[r.entry_date,r.entry_type,r.business_area,r.reference,safeMoney(r.amount)].filter(Boolean).join(' · '),title,[r.id,r.entry_date,r.entry_type,r.business_area,r.reference,r.description,r.amount,r.notes]);
  });
  asArray(typeof gcProducts!=='undefined'?gcProducts:[]).forEach(p=>push(p.product_name||('Product #'+p.id),'SHOP PRODUCT','shops',[gcAreaLabel(p.shop),'Stock: '+p.quantity,'Price: '+safeMoney(p.selling_price)].filter(Boolean).join(' · '),p.product_name||('Product #'+p.id),[p.id,p.shop,p.barcode,p.sku,p.quantity]));
  asArray(typeof gcShopSales!=='undefined'?gcShopSales:[]).forEach(s=>push(s.receipt_number||('Sale #'+s.id),'SHOP SALE','shops',[gcAreaLabel(s.shop),s.customer_name,s.sale_date,s.status,safeMoney(s.total)].filter(Boolean).join(' · '),s.receipt_number||('Sale #'+s.id),[s.id,s.customer_name,s.customer_phone,s.shop,s.sale_date,s.status]));
  asArray(typeof gcShopCustomers!=='undefined'?gcShopCustomers:[]).forEach(c=>push(c.customer_name||('Customer #'+c.id),'SHOP CUSTOMER','shops',[c.phone,c.notes].filter(Boolean).join(' · '),c.customer_name||('Customer #'+c.id),[c.id,c.phone,c.notes]));
  // Keep the page discoverable even before any liability records have been entered.
  push('Liabilities register','LIABILITIES','liabilities','Company obligations including loans and borrowings, tax, rent and leases, utilities, insurance, accrued expenses, customer deposits, legal obligations and other debts. Includes repayments, interest and payment history.','Liabilities register',['liability','liabilities','loan','loans','borrowings','tax','rent','lease','utilities','insurance','accrued expenses','customer deposits','legal obligations','repayments'],{navigationEntry:true});
  if(window.gcLiabilitiesLoaded===true){
   const liabilityRecords=asArray(window.gcLiabilityRows);
   const liabilityPayments=asArray(window.gcLiabilityPaymentRows);
   liabilityRecords.forEach(record=>{
    const linkedPayments=liabilityPayments.filter(payment=>String(payment.liability_id)===String(record.id));
    const calculation=typeof window.gcLiabilityCalculateOutstandingV1==='function'?window.gcLiabilityCalculateOutstandingV1(record,linkedPayments):null;
    const balance=calculation?Number(calculation.balance||0):Math.max(0,Number(record.original_amount||0)-linkedPayments.reduce((sum,payment)=>sum+Number(payment.amount||0),0));
    const title=record.title||('Liability #'+record.id);
    const detail=[record.creditor_name,record.liability_category,gcAreaLabel(record.business_area),record.recognition_date,record.due_date?'Due '+record.due_date:'','Original '+safeMoney(record.original_amount),'Outstanding '+safeMoney(balance),record.annual_interest_rate_percent?record.annual_interest_rate_percent+'% p.a. '+record.interest_method+' interest':'',record.reference_number].filter(Boolean).join(' · ');
    push(title,'LIABILITY','liabilities',detail,title,[record.id,record.title,record.creditor_name,record.liability_category,record.business_area,record.recognition_date,record.due_date,record.original_amount,balance,record.annual_interest_rate_percent,record.interest_start_date,record.interest_days,record.interest_method,record.reference_number,record.repayment_terms,record.collateral_security,record.notes],{recordId:String(record.id)});
   });
   liabilityPayments.forEach(payment=>{
    const record=liabilityRecords.find(row=>String(row.id)===String(payment.liability_id));
    const title=payment.reference||('Liability payment #'+payment.id);
    const liabilityTitle=record?.title||record?.creditor_name||'Company liability';
    const detail=[liabilityTitle,record?.creditor_name,payment.payment_date,safeMoney(payment.amount),payment.method,payment.reference,payment.notes].filter(Boolean).join(' · ');
    push(title,'LIABILITY PAYMENT','liabilities',detail,liabilityTitle,[payment.id,payment.liability_id,payment.payment_date,payment.amount,payment.method,payment.reference,payment.notes,record?.title,record?.creditor_name,record?.liability_category],{recordId:String(payment.liability_id||''),paymentId:String(payment.id)});
   });
  }
  return items;
 }
 const searchInput=byId('gcGlobalSearchInput'),searchResults=byId('gcGlobalSearchResults');
 let searchItems=[],searchActive=-1,searchTimer=null;
 function closeSearch(){if(searchTimer!==null){clearTimeout(searchTimer);searchTimer=null;}if(searchResults)searchResults.hidden=true;if(searchInput)searchInput.setAttribute('aria-expanded','false');searchActive=-1;searchItems=[];}
 function selectSearchResult(item){
  if(!item||item.appScope!==GC_SEARCH_APP_SCOPE||!GC_SEARCH_TARGETS.has(item.target)||!canOpen(item.target))return;
  closeSearch();if(searchInput)searchInput.blur();
  if(typeof window.page!=='function'){if(typeof page==='function')page(item.target);return}
  Promise.resolve(window.page(item.target)).then(()=>{
   const section=byId('page-'+item.target);if(!section)return;
   section.querySelectorAll('[data-gc-table-filter]').forEach(f=>{f.value='';f.dispatchEvent(new Event('input',{bubbles:true}))});
   if(item.target==='liabilities'&&!item.recordId){
    const registerSearch=section.querySelector('#gcLiabilitySearch');
    registerSearch?.focus({preventScroll:true});
    return;
   }
   if(item.target==='liabilities'&&item.recordId){
    const card=[...section.querySelectorAll('.gc-liab-card')].find(node=>node.dataset.gcLiabilityRecord===String(item.recordId));
    if(card){
     let focusTarget=card;
     if(item.paymentId){
      const history=card.querySelector('details.gc-liab-history');
      if(history)history.open=true;
      const payment=[...card.querySelectorAll('[data-gc-liability-payment]')].find(node=>node.dataset.gcLiabilityPayment===String(item.paymentId));
      if(payment)focusTarget=payment;
     }
     focusTarget.classList.add('gc-search-highlight');
     focusTarget.scrollIntoView({behavior:'smooth',block:'center'});
     setTimeout(()=>focusTarget.classList.remove('gc-search-highlight'),2800);
     return;
    }
   }
   const needle=norm(item.needle);let row=null;
   const rows=[...section.querySelectorAll('.tablewrap tbody tr')].filter(r=>!r.classList.contains('gc-empty-row'));
   row=rows.find(r=>needle&&norm(r.textContent).includes(needle));
   if(!row){const words=norm(item.title).split(' ').filter(w=>w.length>2);row=rows.find(r=>words.length&&words.every(w=>norm(r.textContent).includes(w)))}
   if(row){row.classList.add('gc-search-highlight');row.scrollIntoView({behavior:'smooth',block:'center'});setTimeout(()=>row.classList.remove('gc-search-highlight'),2800)}
   else if(typeof toast==='function')toast('Opened '+item.section.toLowerCase()+' section. Use its table search to narrow the list.');
  }).catch(()=>{});
 }
 function showSearchResults(){
  if(!searchInput||!searchResults)return;
  if(searchInput.dataset.gcAppScope!==GC_SEARCH_APP_SCOPE||searchResults.dataset.gcAppScope!==GC_SEARCH_APP_SCOPE){closeSearch();return;}
  const query=searchInput.value.trim(),q=norm(query);
  searchResults.replaceChildren();searchActive=-1;
  if(!q){closeSearch();return}
  const index=buildSearchIndex();
  const matches=index.map(item=>{let score=0;if(item.search===q)score+=100;if(norm(item.title).startsWith(q))score+=35;if(item.search.includes(q))score+=20;const queryWords=q.split(' ').filter(Boolean);if(queryWords.length>1&&queryWords.every(w=>item.search.includes(w)))score+=10;return {...item,score}}).filter(x=>x.score>0&&(!x.navigationEntry||q.length>=2)).sort((a,b)=>b.score-a.score||a.title.localeCompare(b.title)).slice(0,10);
  searchItems=matches;
  if(!matches.length){addText(searchResults,'div','gc-search-no-results','No matching records in the sections available to your account.');searchResults.hidden=false;searchInput.setAttribute('aria-expanded','true');return}
  matches.forEach((item,i)=>{
   const b=document.createElement('button');b.type='button';b.className='gc-search-result';b.setAttribute('role','option');b.setAttribute('aria-selected','false');
   b.dataset.gcAppScope=GC_SEARCH_APP_SCOPE;
   const title=addText(b,'strong','',item.title);const section=addText(b,'span','gc-search-section',item.section);const detail=addText(b,'small','',item.detail||item.target);
   b.addEventListener('click',()=>selectSearchResult(item));searchResults.appendChild(b);
  });
  searchResults.hidden=false;searchInput.setAttribute('aria-expanded','true');
 }
 function refreshSearchAfterDataLoad(){
  if(!searchInput||!searchResults||!searchInput.value.trim())return;
  if(searchTimer!==null){clearTimeout(searchTimer);searchTimer=null;}
  showSearchResults();
 }
 window.gcRefreshGlobalSearch=refreshSearchAfterDataLoad;
 window.addEventListener('gcWorkingCapitalSourcesUpdated',refreshSearchAfterDataLoad);
 window.addEventListener('gcCompanyMovementsUpdated',refreshSearchAfterDataLoad);
 function moveSearchSelection(delta){if(!searchItems.length)return;searchActive=Math.max(0,Math.min(searchItems.length-1,searchActive+delta));const nodes=[...searchResults.querySelectorAll('.gc-search-result')];nodes.forEach((n,i)=>{n.setAttribute('aria-selected',String(i===searchActive));if(i===searchActive)n.scrollIntoView({block:'nearest'})})}
 if(searchInput){
  searchInput.addEventListener('input',()=>{clearTimeout(searchTimer);searchItems=[];searchActive=-1;if(searchResults)searchResults.hidden=true;searchInput.setAttribute('aria-expanded','false');searchTimer=setTimeout(()=>{searchTimer=null;showSearchResults()},90)});
  searchInput.addEventListener('keydown',e=>{if(e.key==='ArrowDown'){e.preventDefault();moveSearchSelection(1)}else if(e.key==='ArrowUp'){e.preventDefault();moveSearchSelection(-1)}else if(e.key==='Enter'&&searchItems.length){e.preventDefault();selectSearchResult(searchItems[searchActive>=0?searchActive:0])}else if(e.key==='Escape')closeSearch()});
  searchInput.addEventListener('focus',()=>{if(searchInput.value.trim().length>=1)showSearchResults()});
 }
 document.addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'&&searchInput){e.preventDefault();searchInput.focus();searchInput.select()}if(e.key==='Escape'){closeSearch();closeNotifications()}});
 document.addEventListener('click',e=>{if(!e.target.closest('#gcGlobalSearchWrap'))closeSearch();if(!e.target.closest('#gcNotificationWrap'))closeNotifications()});

 // In-app reminders are calculated from loaded data; no database table or remote notification service is used.
 function collectNotifications(){
  const out=[],has=target=>canOpen(target),push=(title,detail,target,icon,count=1)=>{if(has(target))out.push({title,detail,target,icon,count})};
  const payroll=asArray(typeof payrollRecords!=='undefined'?payrollRecords:[]);
  const pending=payroll.filter(r=>String(r.payment_status||'').trim().toLowerCase()==='pending review');
  const unpaid=payroll.filter(r=>!['paid','complete','completed','cancelled','void'].includes(String(r.payment_status||'').trim().toLowerCase()));
  const unpaidTotal=unpaid.reduce((sum,r)=>sum+Number(r.net_pay||0),0);
  if(pending.length||unpaidTotal>0)push(pending.length?'Payroll awaiting review':'Unpaid payroll',`${pending.length} pending review · ${unpaid.length} unpaid record(s) · ${safeMoney(unpaidTotal)} remaining`,'payroll','PAY',pending.length||unpaid.length);
  const wc=typeof window.gcGetWorkingCapitalSnapshot==='function'?window.gcGetWorkingCapitalSnapshot():null;
  const pupilRows=asArray(typeof pupils!=='undefined'?pupils:[]),feeRows=asArray(typeof gradeFees!=='undefined'?gradeFees:[]);
  const schoolDue=wc?Number(wc.schoolFees||0):pupilRows.reduce((sum,p)=>{const g=feeRows.find(x=>norm(x.grade_name)===norm(p.class_name));return sum+Math.max(0,Number(g?.fee_amount||0)-Number(p.amount_paid||0))},0);
  if(schoolDue>0)push('Outstanding school fees',`${safeMoney(schoolDue)} currently outstanding across pupils`,'pupils','SCH');
  let overdueRent=0,overdueRentCount=0;
  if(typeof rentalPeriods==='function')asArray(typeof tenants!=='undefined'?tenants:[]).forEach(t=>{try{rentalPeriods(t).forEach(p=>{if(Number(p.balance)>0&&String(p.dueDate||'')<=String(typeof today!=='undefined'?today:'')){overdueRent+=Number(p.balance);overdueRentCount++}})}catch(_){}});
  if(wc)overdueRent=Number(wc.rentArrears||0);
  if(overdueRent>0)push('Overdue rent',`${overdueRentCount} rental period(s) overdue · ${safeMoney(overdueRent)}`,'rentals','RENT',overdueRentCount);
  const inv=asArray(typeof payables!=='undefined'?payables:[]);const openInvoices=inv.filter(p=>{try{return typeof payableBalance==='function'&&payableBalance(p)>0}catch(_){return false}});
  const payableDue=wc?Number(wc.tradePayables||0)+Number(wc.supplierOpening||0):openInvoices.reduce((sum,p)=>sum+(typeof payableBalance==='function'?Number(payableBalance(p)||0):0),0)+asArray(typeof suppliers!=='undefined'?suppliers:[]).reduce((sum,s)=>sum+Math.max(0,Number(s.opening_balance||0)),0);
  const overdueInvoices=openInvoices.filter(p=>String(p.due_date||'')<(typeof today!=='undefined'?today:'')).length;
  if(payableDue>0)push('Supplier balances outstanding',`${openInvoices.length} open invoice(s), ${overdueInvoices} overdue · ${safeMoney(payableDue)}`,'payables','SUP',openInvoices.length);
  const stock=asArray(typeof gcProducts!=='undefined'?gcProducts:[]).filter(p=>p.is_active!==false&&Number(p.quantity||0)<=Number(p.reorder_level||0));
  if(stock.length)push('Low or out-of-stock items',`${stock.length} product(s) at or below their reorder level`,'shops','STK',stock.length);
  const credit=asArray(typeof gcShopSales!=='undefined'?gcShopSales:[]).filter(s=>String(s.status||'').toUpperCase()==='COMPLETED'&&String(s.payment_method||'').toLowerCase()==='credit'&&Number(s.total||0)>Number(s.amount_paid||0));
  const creditDue=wc?Number(wc.shopCredit||0):credit.reduce((sum,s)=>sum+Math.max(0,Number(s.total||0)-Number(s.amount_paid||0)),0);
  if(creditDue>0)push('Unpaid shop credit sales',`${credit.length} sale(s) with balances · ${safeMoney(creditDue)}`,'shops','CR',credit.length);
  if(wc&&wc.tradeReceivables!==null){const tradeDue=Number(wc.tradeReceivables||0);if(tradeDue>0)push('Trade receivables outstanding',`${safeMoney(tradeDue)} owed to the business · not cash yet`,'receivables','AR',1);}
  return out;
 }
 const notificationPanel=byId('gcNotificationPanel'),notificationList=byId('gcNotificationList'),notificationBadge=byId('gcNotificationBadge'),notificationToggle=byId('gcNotificationToggle');
 function renderNotifications(){
  if(!notificationList)return;const items=collectNotifications();notificationList.replaceChildren();
  if(notificationBadge){notificationBadge.textContent=String(items.length);notificationBadge.hidden=items.length===0;notificationToggle?.setAttribute('aria-label',items.length?`Notifications, ${items.length} items needing attention`:'Notifications, no outstanding alerts')}
  if(!items.length){addText(notificationList,'p','gc-notification-empty','NO ALERTS');return}
  items.forEach(item=>{
   const row=document.createElement('div');row.className='gc-notification-item';
   addText(row,'span','gc-notification-icon',item.icon);const copy=document.createElement('div');copy.className='gc-notification-copy';addText(copy,'b','',item.title);addText(copy,'span','',item.detail);row.appendChild(copy);
   const b=addText(row,'button','soft small','View');b.type='button';b.addEventListener('click',()=>{closeNotifications();if(typeof window.page==='function')window.page(item.target)});notificationList.appendChild(row);
  });
 }
 function closeNotifications(){if(notificationPanel)notificationPanel.hidden=true;if(notificationToggle)notificationToggle.setAttribute('aria-expanded','false')}
 window.gcRefreshPhase3Notifications=renderNotifications;
 if(notificationToggle)notificationToggle.addEventListener('click',()=>{const opening=!!notificationPanel?.hidden;if(notificationPanel)notificationPanel.hidden=!opening;notificationToggle.setAttribute('aria-expanded',String(opening));if(opening)renderNotifications()});
 byId('gcNotificationClose')?.addEventListener('click',closeNotifications);

 // Report visuals use the app's consolidated, duplicate-aware movement list from the dashboard.
 function renderReportAnalytics(){
  const trend=byId('gcReportTrend'),breakdown=byId('gcReportBreakdown');if(!trend||!breakdown)return;
  const from=byId('from')?.value||'',to=byId('to')?.value||'';
  const rows=asArray(window.gcCompanyMovements).filter(r=>(!from||String(r.date||'')>=from)&&(!to||String(r.date||'')<=to)&&Number(r.amount)>0);
  const end=new Date((to|| (typeof today!=='undefined'?today:new Date().toISOString().slice(0,10)))+'T12:00:00');
  const months=[];for(let i=5;i>=0;i--){const d=new Date(end.getFullYear(),end.getMonth()-i,1);months.push({key:d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0'),label:d.toLocaleDateString('en',{month:'short',year:'2-digit'}),income:0,expense:0})}
  rows.forEach(r=>{const m=months.find(x=>x.key===String(r.date||'').slice(0,7));if(!m)return;const type=String(r.type||'').toLowerCase();if(type==='income')m.income+=Number(r.amount||0);if(type==='expense')m.expense+=Number(r.amount||0)});
  const max=Math.max(1,...months.flatMap(m=>[m.income,m.expense]));
  trend.replaceChildren();
  if(!rows.length){addText(trend,'p','gc-report-breakdown-empty','No recorded movements match this date range.');}
  else months.forEach(m=>{const col=document.createElement('div');col.className='gc-report-month';const bars=document.createElement('div');bars.className='gc-report-bars';[['income',m.income],['expense',m.expense]].forEach(([type,value])=>{const bar=document.createElement('div');bar.className='gc-report-bar '+type;bar.style.height=Math.max(2,value/max*100)+'%';bar.title=(type==='income'?'Positives ':'Negatives ')+safeMoney(value);bar.setAttribute('aria-label',bar.title);bars.appendChild(bar)});col.appendChild(bars);addText(col,'span','gc-report-month-label',m.label);trend.appendChild(col)});
  const sections=new Map();rows.forEach(r=>{const name=String(r.area||'Other').trim()||'Other';if(!sections.has(name))sections.set(name,{income:0,expense:0});const x=sections.get(name);if(String(r.type).toLowerCase()==='income')x.income+=Number(r.amount||0);else if(String(r.type).toLowerCase()==='expense')x.expense+=Number(r.amount||0)});
  const ranked=[...sections.entries()].map(([name,x])=>({name,...x,net:x.income-x.expense,volume:x.income+x.expense})).sort((a,b)=>b.volume-a.volume).slice(0,8);
  const scale=Math.max(1,...ranked.flatMap(x=>[x.income,x.expense]));breakdown.replaceChildren();
  if(!ranked.length){addText(breakdown,'p','gc-report-breakdown-empty','No section activity is available for this date range.');return}
  ranked.forEach(x=>{const row=document.createElement('div');row.className='gc-report-breakdown-row';addText(row,'span','gc-report-breakdown-name',x.name);const bars=document.createElement('div');bars.className='gc-report-breakdown-bars';[['income',x.income],['expense',x.expense]].forEach(([type,value])=>{const track=document.createElement('div');track.className='gc-report-track';const fill=document.createElement('span');fill.className=type;fill.style.width=Math.max(0,value/scale*100)+'%';fill.title=(type==='income'?'Positives ':'Negatives ')+safeMoney(value);track.appendChild(fill);bars.appendChild(track)});row.appendChild(bars);addText(row,'span','gc-report-breakdown-net',(x.net<0?'−':'')+safeMoney(Math.abs(x.net)));breakdown.appendChild(row)});
 }
 const originalRunReport=window.runReport;
 if(typeof originalRunReport==='function'){
  const wrapped=function(...args){const result=originalRunReport.apply(this,args);renderReportAnalytics();return result};
  window.runReport=wrapped;
  if(byId('run'))byId('run').onclick=wrapped;
 }
 byId('gcPrintReport')?.addEventListener('click',()=>window.print());

 // Refresh reminders after every application data reload without changing save or database behaviour.
 const originalLoadRecords=window.loadRecords;
 if(typeof originalLoadRecords==='function'){
  window.loadRecords=async function(...args){const result=await originalLoadRecords.apply(this,args);renderNotifications();return result};
 }
 // Also refresh once on entry / after async sections finish their initial render.
 renderNotifications();
})();
;
/* GC bundle script 20: gc-phase4-keyboard-print-usability-js */
(function(){
 'use strict';
 const byId=id=>document.getElementById(id);
 const help=byId('gcShortcutHelp'),helpToggle=byId('gcShortcutHelpToggle'),helpClose=byId('gcShortcutHelpClose');
 const search=byId('gcGlobalSearchInput');
 let lastFocus=null;
 const isTyping=el=>!!el&&(/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)||el.isContentEditable);
 function openHelp(){if(!help)return;lastFocus=document.activeElement;help.hidden=false;document.body.classList.add('gc-shortcuts-open');helpClose?.focus({preventScroll:true})}
 function closeHelp(){if(!help||help.hidden)return;help.hidden=true;document.body.classList.remove('gc-shortcuts-open');(lastFocus&&lastFocus.isConnected?lastFocus:helpToggle)?.focus?.({preventScroll:true})}
 helpToggle?.addEventListener('click',openHelp);
 helpClose?.addEventListener('click',closeHelp);
 help?.addEventListener('click',e=>{if(e.target===help)closeHelp()});

 // Add a print action to every generated data table, including short tables.
 function addTablePrintActions(root=document){
  root.querySelectorAll('.gc-table-shell').forEach(shell=>{
   const table=shell.querySelector('table[data-gc-table]');if(!table)return;
   let tools=shell.querySelector('.gc-table-tools');
   if(!tools){tools=document.createElement('div');tools.className='gc-table-tools gc-table-tools-print-only';shell.insertBefore(tools,shell.firstChild)}
   if(tools.querySelector('[data-gc-print-table]'))return;
   const button=document.createElement('button');button.type='button';button.className='gc-table-print-btn';button.dataset.gcPrintTable=table.id||table.dataset.gcTable;button.textContent='Print table';button.setAttribute('aria-label','Print the visible records in this table');tools.appendChild(button);
  });
 }
 function escapeHTML(value){return String(value??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]))}
 function printTable(button){
  const shell=button.closest('.gc-table-shell');const table=shell?.querySelector('table[data-gc-table]');if(!table)return;
  const page=table.closest('.page');
  const pageTitle=page?.querySelector(':scope > .head h2, :scope > .head h3, :scope > h2')?.textContent?.trim()||document.getElementById('pageTitle')?.textContent?.trim()||'Records';
  const panelTitle=table.closest('.panel')?.querySelector('h3')?.textContent?.trim()||table.getAttribute('aria-label')||'Record details';
  const clone=table.cloneNode(true);
  clone.querySelectorAll('tbody tr[hidden]').forEach(row=>row.remove());
  clone.querySelectorAll('[hidden]').forEach(el=>el.remove());
  clone.querySelectorAll('thead button.gc-sort-btn').forEach(btn=>btn.replaceWith(document.createTextNode(btn.textContent.replace(/[↕↑↓]/g,'').trim())));
  clone.querySelectorAll('thead .gc-sort-indicator').forEach(el=>el.remove());
  const headerCells=clone.querySelectorAll('thead th');
  if(headerCells.length){const last=headerCells[headerCells.length-1];if(/^actions?$/i.test(last.textContent.trim())){const index=last.cellIndex;clone.querySelectorAll('tr').forEach(row=>row.cells[index]?.remove())}}
  clone.querySelectorAll('tr').forEach(row=>{[...row.cells].forEach(cell=>{cell.querySelectorAll('button').forEach(b=>b.remove());cell.querySelectorAll('[onclick]').forEach(n=>n.removeAttribute('onclick'))})});
  clone.querySelectorAll('*').forEach(el=>[...el.attributes].forEach(a=>{if(/^on/i.test(a.name))el.removeAttribute(a.name)}));
  const rows=clone.tBodies[0]?.rows?.length||0;
  const title=escapeHTML(pageTitle+' — '+panelTitle);
  const printWindow=window.open('','_blank','width=1100,height=800');
  if(!printWindow){if(typeof window.appAlert==='function')window.appAlert('Your browser blocked the table print window. Allow pop-ups for this site, then select Print table again.');else alert('Allow pop-ups for this site to print the table.');return}
  const style=`<style>
   @page{size:A4 landscape;margin:12mm}
   *{box-sizing:border-box}body{font:11px Arial,sans-serif;color:#111827;margin:0;padding:24px}
   .brand{font-size:10px;font-weight:900;letter-spacing:2px;color:#4B5563;margin-bottom:6px}
   h1{font-size:19px;margin:0 0 5px;color:#0F172A;text-transform:uppercase}
   p{font-size:10px;color:#4B5563;margin:0 0 15px}
   table{width:100%;border-collapse:collapse;table-layout:auto;font-size:9px}
   thead{display:table-header-group}th,td{padding:7px 8px;border:1px solid #CBD5E1;text-align:left;vertical-align:top;overflow-wrap:anywhere}
   th{background:#E5E7EB;color:#0F172A;font-weight:800}tr{break-inside:avoid;page-break-inside:avoid}
   tbody tr:nth-child(even){background:#F8FAFC}
   .footer{margin-top:16px;padding-top:8px;border-top:1px solid #CBD5E1;color:#64748B;font-size:9px}
   @media print{body{padding:0}}
  </style>`;
  printWindow.document.open();
  printWindow.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${title}</title>${style}
<style id="gc-copy-free-card-first-v61">
@media screen and (min-width:651px) {
  html[data-gc-device="laptop"] #app .content {padding-top:10px!important;}
  html[data-gc-device="laptop"] #app .page > .head.gc-page-actions-only {
    display:flex!important;align-items:center!important;justify-content:flex-end!important;
    gap:10px!important;margin:0 0 12px!important;padding:0!important;
    border:0!important;min-height:0!important;
  }
  html[data-gc-device="laptop"] #app .page > .head.gc-page-actions-only > button,
  html[data-gc-device="laptop"] #app .page > .head.gc-page-actions-only > .actions,
  html[data-gc-device="laptop"] #app .page > .head.gc-page-actions-only > .gc-report-head-actions {
    margin:0!important;max-width:100%!important;min-width:0!important;
  }
}
</style>

</head><body><div class="brand">THE GRATEFUL COLLECTIVE</div><h1>${title}</h1><p>${rows} record(s) shown · Printed ${escapeHTML(new Date().toLocaleString())}</p>${clone.outerHTML}<div class="footer">THE GRATEFUL COLLECTIVE · Confidential business records</div>
<style id="gc-laptop-contained-cards-v58">
/* V58: contain every panel/table inside its card and make record actions compact.
   Scoped only to detected laptop devices; phone/tablet layout is untouched. */
@media screen and (min-width:651px) {
  html[data-gc-device="laptop"] #app,
  html[data-gc-device="laptop"] #app .layout,
  html[data-gc-device="laptop"] #app .main,
  html[data-gc-device="laptop"] #app .content,
  html[data-gc-device="laptop"] #app .page:not(.hidden) {
    min-width:0!important;
    max-width:100%!important;
    box-sizing:border-box!important;
  }

  html[data-gc-device="laptop"] #app .page:not(.hidden) > *,
  html[data-gc-device="laptop"] #app .page:not(.hidden) .panel,
  html[data-gc-device="laptop"] #app .page:not(.hidden) .card,
  html[data-gc-device="laptop"] #app .page:not(.hidden) .gc-table-shell,
  html[data-gc-device="laptop"] #app .page:not(.hidden) .gc-report-analytics,
  html[data-gc-device="laptop"] #app .page:not(.hidden) .gc-related-panel {
    min-width:0!important;
    max-width:100%!important;
    box-sizing:border-box!important;
  }

  /* Grid and flex descendants must be allowed to shrink instead of overlapping. */
  html[data-gc-device="laptop"] #app .page:not(.hidden) .panel > *,
  html[data-gc-device="laptop"] #app .page:not(.hidden) .card > *,
  html[data-gc-device="laptop"] #app .page:not(.hidden) .grid2 > *,
  html[data-gc-device="laptop"] #app .page:not(.hidden) .formgrid > *,
  html[data-gc-device="laptop"] #app .page:not(.hidden) .gc-report-analytics > *,
  html[data-gc-device="laptop"] #app .page:not(.hidden) .gc-dash-filter > *,
  html[data-gc-device="laptop"] #app .page:not(.hidden) .gc-quick-grid > * {
    min-width:0!important;
    max-width:100%!important;
    box-sizing:border-box!important;
  }

  html[data-gc-device="laptop"] #app .page:not(.hidden) .panel h1,
  html[data-gc-device="laptop"] #app .page:not(.hidden) .panel h2,
  html[data-gc-device="laptop"] #app .page:not(.hidden) .panel h3,
  html[data-gc-device="laptop"] #app .page:not(.hidden) .card h1,
  html[data-gc-device="laptop"] #app .page:not(.hidden) .card h2,
  html[data-gc-device="laptop"] #app .page:not(.hidden) .card h3,
  html[data-gc-device="laptop"] #app .page:not(.hidden) .muted,
  html[data-gc-device="laptop"] #app .page:not(.hidden) .description,
  html[data-gc-device="laptop"] #app .page:not(.hidden) .empty,
  html[data-gc-device="laptop"] #app .page:not(.hidden) .hint {
    max-width:100%!important;
    white-space:normal!important;
    overflow-wrap:anywhere!important;
    word-break:normal!important;
  }

  /* Correct V57's full-width h3-adjacent button rule: controls stay compact. */
  html[data-gc-device="laptop"] #app .page:not(.hidden) .panel > h3 + button,
  html[data-gc-device="laptop"] #app .page:not(.hidden) .panel > h3 + a,
  html[data-gc-device="laptop"] #app .page:not(.hidden) .panel > h3 + .button {
    display:inline-flex!important;
    align-items:center!important;
    justify-content:center!important;
    width:auto!important;
    min-width:0!important;
    max-width:100%!important;
    min-height:32px!important;
    height:auto!important;
    flex:0 1 auto!important;
    padding:6px 10px!important;
    margin:0 0 12px auto!important;
    font-size:12px!important;
    line-height:1.25!important;
    white-space:normal!important;
    overflow-wrap:anywhere!important;
    box-sizing:border-box!important;
  }

  /* Toolbars and action groups wrap cleanly and never push outside their card. */
  html[data-gc-device="laptop"] #app .page:not(.hidden) .bar,
  html[data-gc-device="laptop"] #app .page:not(.hidden) .actions,
  html[data-gc-device="laptop"] #app .page:not(.hidden) .gc-panel-heading,
  html[data-gc-device="laptop"] #app .page:not(.hidden) .gc-table-tools,
  html[data-gc-device="laptop"] #app .page:not(.hidden) .gc-bulk-toolbar,
  html[data-gc-device="laptop"] #app .page:not(.hidden) .gc-report-tools,
  html[data-gc-device="laptop"] #app .page:not(.hidden) .gc-related-links,
  html[data-gc-device="laptop"] #app .page:not(.hidden) .gc-rent-schedule-actions,
  html[data-gc-device="laptop"] #app .page:not(.hidden) .gc-rental-row-actions {
    min-width:0!important;
    max-width:100%!important;
    flex-wrap:wrap!important;
    align-items:center!important;
    gap:7px!important;
    box-sizing:border-box!important;
  }

  html[data-gc-device="laptop"] #app .page:not(.hidden) .bar > *,
  html[data-gc-device="laptop"] #app .page:not(.hidden) .actions > *,
  html[data-gc-device="laptop"] #app .page:not(.hidden) .gc-table-tools > *,
  html[data-gc-device="laptop"] #app .page:not(.hidden) .gc-bulk-toolbar > * {
    min-width:0!important;
    max-width:100%!important;
  }

  html[data-gc-device="laptop"] #app .page:not(.hidden) .panel button,
  html[data-gc-device="laptop"] #app .page:not(.hidden) .card button,
  html[data-gc-device="laptop"] #app .page:not(.hidden) .actions button,
  html[data-gc-device="laptop"] #app .page:not(.hidden) .bar button {
    max-width:100%!important;
    min-width:0!important;
    min-height:32px!important;
    height:auto!important;
    flex:0 1 auto!important;
    padding:6px 9px!important;
    font-size:12px!important;
    line-height:1.25!important;
    white-space:normal!important;
    overflow-wrap:anywhere!important;
    box-sizing:border-box!important;
  }

  /* Convert each generated data row into a contained record card. Labels stay
     visible, all values wrap, and action buttons occupy a compact final row. */
  html[data-gc-device="laptop"] #app .page:not(.hidden) .gc-table-shell,
  html[data-gc-device="laptop"] #app .page:not(.hidden) .gc-table-shell .gc-laptop-fit-tablewrap,
  html[data-gc-device="laptop"] #app .page:not(.hidden) .gc-laptop-fit-tablewrap {
    display:block!important;
    width:100%!important;
    min-width:0!important;
    max-width:100%!important;
    overflow:hidden!important;
    padding:0!important;
    box-sizing:border-box!important;
  }

  html[data-gc-device="laptop"] #app .page:not(.hidden) .gc-laptop-fit-tablewrap > table[data-gc-laptop-fit-table] {
    display:block!important;
    width:100%!important;
    min-width:0!important;
    max-width:100%!important;
    margin:0!important;
    table-layout:auto!important;
    border:0!important;
    border-spacing:0!important;
    border-collapse:separate!important;
    white-space:normal!important;
    box-sizing:border-box!important;
  }

  html[data-gc-device="laptop"] #app .page:not(.hidden) .gc-laptop-fit-tablewrap > table > thead,
  html[data-gc-device="laptop"] #app .page:not(.hidden) .gc-laptop-fit-tablewrap > table > colgroup {
    display:none!important;
  }

  html[data-gc-device="laptop"] #app .page:not(.hidden) .gc-laptop-fit-tablewrap > table > tbody {
    display:grid!important;
    grid-template-columns:repeat(auto-fit,minmax(min(100%,360px),1fr))!important;
    align-items:stretch!important;
    gap:12px!important;
    width:100%!important;
    min-width:0!important;
    max-width:100%!important;
    padding:1px!important;
    margin:0!important;
    box-sizing:border-box!important;
  }

  html[data-gc-device="laptop"] #app .page:not(.hidden) .gc-laptop-fit-tablewrap > table > tbody > tr:not(.gc-empty-row) {
    display:grid!important;
    grid-template-columns:repeat(2,minmax(0,1fr))!important;
    align-content:start!important;
    align-items:start!important;
    gap:0!important;
    width:100%!important;
    min-width:0!important;
    max-width:100%!important;
    margin:0!important;
    padding:0!important;
    border:1px solid #CBD5E1!important;
    border-radius:10px!important;
    background:#FFFFFF!important;
    box-shadow:0 2px 7px rgba(15,35,60,.05)!important;
    overflow:hidden!important;
    box-sizing:border-box!important;
  }

  html[data-gc-device="laptop"] #app .page:not(.hidden) .gc-laptop-fit-tablewrap > table > tbody > tr:not(.gc-empty-row) > td {
    display:flex!important;
    flex-direction:column!important;
    align-items:flex-start!important;
    justify-content:flex-start!important;
    width:auto!important;
    min-width:0!important;
    max-width:100%!important;
    min-height:0!important;
    margin:0!important;
    padding:8px 10px!important;
    border:0!important;
    border-bottom:1px solid #E8EDF3!important;
    background:transparent!important;
    font-size:12px!important;
    line-height:1.35!important;
    white-space:normal!important;
    overflow-wrap:anywhere!important;
    word-break:normal!important;
    vertical-align:top!important;
    box-sizing:border-box!important;
  }

  html[data-gc-device="laptop"] #app .page:not(.hidden) .gc-laptop-fit-tablewrap > table > tbody > tr:not(.gc-empty-row) > td::before {
    content:attr(data-label)!important;
    display:block!important;
    width:100%!important;
    margin:0 0 4px!important;
    color:#64748B!important;
    font-size:9.5px!important;
    font-weight:800!important;
    line-height:1.2!important;
    letter-spacing:.035em!important;
    text-transform:uppercase!important;
    white-space:normal!important;
    overflow-wrap:anywhere!important;
  }

  html[data-gc-device="laptop"] #app .page:not(.hidden) .gc-laptop-fit-tablewrap > table > tbody > tr:not(.gc-empty-row) > td[data-gc-col-role="actions"] {
    grid-column:1/-1!important;
    display:flex!important;
    flex-direction:row!important;
    flex-wrap:wrap!important;
    align-items:center!important;
    justify-content:flex-start!important;
    gap:6px!important;
    min-width:0!important;
    max-width:100%!important;
    padding:8px 10px!important;
    border-top:1px solid #DCE4ED!important;
    border-bottom:0!important;
    background:#F8FAFC!important;
  }

  html[data-gc-device="laptop"] #app .page:not(.hidden) .gc-laptop-fit-tablewrap > table > tbody > tr:not(.gc-empty-row) > td[data-gc-col-role="actions"]::before {
    flex:0 0 100%!important;
    margin:0 0 2px!important;
  }

  html[data-gc-device="laptop"] #app .page:not(.hidden) .gc-laptop-fit-tablewrap > table > tbody > tr:not(.gc-empty-row) > td[data-gc-col-role="actions"] > *,
  html[data-gc-device="laptop"] #app .page:not(.hidden) .gc-laptop-fit-tablewrap > table > tbody > tr:not(.gc-empty-row) > td[data-gc-col-role="actions"] .gc-rent-schedule-actions,
  html[data-gc-device="laptop"] #app .page:not(.hidden) .gc-laptop-fit-tablewrap > table > tbody > tr:not(.gc-empty-row) > td[data-gc-col-role="actions"] .gc-rental-row-actions {
    display:inline-flex!important;
    flex:0 1 auto!important;
    flex-direction:row!important;
    flex-wrap:wrap!important;
    align-items:center!important;
    justify-content:flex-start!important;
    gap:5px!important;
    width:auto!important;
    min-width:0!important;
    max-width:100%!important;
    margin:0!important;
    box-sizing:border-box!important;
  }

  html[data-gc-device="laptop"] #app .page:not(.hidden) .gc-laptop-fit-tablewrap > table > tbody > tr:not(.gc-empty-row) > td[data-gc-col-role="actions"] button {
    display:inline-flex!important;
    flex:0 1 auto!important;
    align-items:center!important;
    justify-content:center!important;
    width:auto!important;
    min-width:0!important;
    max-width:100%!important;
    min-height:28px!important;
    height:auto!important;
    margin:0!important;
    padding:4px 7px!important;
    border-radius:6px!important;
    font-size:10.5px!important;
    font-weight:750!important;
    line-height:1.2!important;
    white-space:normal!important;
    overflow-wrap:anywhere!important;
    box-sizing:border-box!important;
  }

  html[data-gc-device="laptop"] #app .page:not(.hidden) .gc-laptop-fit-tablewrap > table > tbody > tr:not(.gc-empty-row) > td[data-gc-col-role="date"],
  html[data-gc-device="laptop"] #app .page:not(.hidden) .gc-laptop-fit-tablewrap > table > tbody > tr:not(.gc-empty-row) > td[data-gc-col-role="amount"] {
    white-space:normal!important;
    overflow-wrap:anywhere!important;
  }

  html[data-gc-device="laptop"] #app .page:not(.hidden) .gc-laptop-fit-tablewrap > table > tbody > tr.gc-empty-row {
    display:block!important;
    grid-column:1/-1!important;
    width:100%!important;
    min-width:0!important;
    max-width:100%!important;
    border:0!important;
    background:transparent!important;
  }

  html[data-gc-device="laptop"] #app .page:not(.hidden) .gc-laptop-fit-tablewrap > table > tbody > tr.gc-empty-row > td {
    display:block!important;
    width:100%!important;
    padding:14px!important;
    border:1px dashed #CBD5E1!important;
    border-radius:8px!important;
  }

  html[data-gc-device="laptop"] #app .page:not(.hidden) .gc-laptop-fit-tablewrap tr[hidden],
  html[data-gc-device="laptop"] #app .page:not(.hidden) .gc-laptop-fit-tablewrap td[hidden] {
    display:none!important;
  }

  /* Non-generated / older tables also stay within their containing card. */
  html[data-gc-device="laptop"] #app .page:not(.hidden) .panel .tablewrap:not(.gc-laptop-fit-tablewrap),
  html[data-gc-device="laptop"] #app .page:not(.hidden) .card .tablewrap:not(.gc-laptop-fit-tablewrap) {
    display:block!important;
    width:100%!important;
    min-width:0!important;
    max-width:100%!important;
    overflow:hidden!important;
    box-sizing:border-box!important;
  }

  html[data-gc-device="laptop"] #app .page:not(.hidden) .panel .tablewrap:not(.gc-laptop-fit-tablewrap) > table,
  html[data-gc-device="laptop"] #app .page:not(.hidden) .card .tablewrap:not(.gc-laptop-fit-tablewrap) > table {
    width:100%!important;
    min-width:0!important;
    max-width:100%!important;
    table-layout:fixed!important;
    white-space:normal!important;
    box-sizing:border-box!important;
  }

  html[data-gc-device="laptop"] #app .page:not(.hidden) .panel .tablewrap:not(.gc-laptop-fit-tablewrap) th,
  html[data-gc-device="laptop"] #app .page:not(.hidden) .panel .tablewrap:not(.gc-laptop-fit-tablewrap) td,
  html[data-gc-device="laptop"] #app .page:not(.hidden) .card .tablewrap:not(.gc-laptop-fit-tablewrap) th,
  html[data-gc-device="laptop"] #app .page:not(.hidden) .card .tablewrap:not(.gc-laptop-fit-tablewrap) td {
    min-width:0!important;
    max-width:100%!important;
    padding:7px 6px!important;
    font-size:11px!important;
    line-height:1.3!important;
    white-space:normal!important;
    overflow-wrap:anywhere!important;
    word-break:normal!important;
    box-sizing:border-box!important;
  }
}
@media screen and (min-width:651px) and (max-width:900px) {
  html[data-gc-device="laptop"] #app .page:not(.hidden) .gc-laptop-fit-tablewrap > table > tbody {
    grid-template-columns:minmax(0,1fr)!important;
  }
}
</style>



<style id="gc-v85-static-search-icon">
/* Static SVG magnifier; remove browser-native search glyphs to prevent duplicate/loading-looking icons. */
#gcGlobalSearchWrap .gc-search-symbol,
#gcGlobalSearchWrap .gc-search-symbol svg{animation:none!important;transition:none!important;transform:none!important;filter:none!important}
#gcGlobalSearchWrap .gc-search-symbol{display:grid!important;place-items:center!important;width:18px;height:18px;overflow:visible}
#gcGlobalSearchWrap .gc-search-symbol svg{display:block!important;width:18px;height:18px;opacity:1!important}
#gcGlobalSearchInput{-webkit-appearance:none!important;appearance:none!important;background-image:none!important}
#gcGlobalSearchInput::-webkit-search-decoration,
#gcGlobalSearchInput::-webkit-search-results-button,
#gcGlobalSearchInput::-webkit-search-results-decoration{display:none!important}
@media(max-width:650px){#gcGlobalSearchWrap .gc-search-symbol{width:15px;height:15px}#gcGlobalSearchWrap .gc-search-symbol svg{width:15px;height:15px}}
</style>

<style id="gc-v87-transaction-modal-payment-menu-monthly-performance-fix">
/* New Transaction: keep the close control in the heading and place Cancel/Save
   after the fields. Older global card rules positioned form actions over it. */
html body #modal:not(.hidden) > .panel {
  padding-top:20px!important;
  display:flex!important;flex-direction:column!important;
}
html body #modal:not(.hidden) > .panel > div:first-child {
  position:relative!important;inset:auto!important;float:none!important;
  display:flex!important;align-items:center!important;justify-content:space-between!important;
  gap:12px!important;width:100%!important;min-width:0!important;margin:0 0 14px!important;
}
html body #modal:not(.hidden) > .panel > div:first-child h3 {
  flex:1 1 auto!important;min-width:0!important;margin:0!important;padding:0!important;
  white-space:normal!important;overflow-wrap:anywhere!important;
}
html body #modal:not(.hidden) > .panel > div:first-child #close {
  position:static!important;inset:auto!important;flex:0 0 38px!important;
  width:38px!important;min-width:38px!important;height:38px!important;min-height:38px!important;
  margin:0!important;padding:0!important;display:inline-grid!important;place-items:center!important;
}
html body #modal:not(.hidden) > .panel > form#txForm {
  display:flex!important;flex-direction:column!important;min-width:0!important;width:100%!important;
}
html body #modal:not(.hidden) > .panel > form#txForm > .actions {
  position:relative!important;inset:auto!important;float:none!important;z-index:auto!important;
  display:flex!important;align-items:center!important;justify-content:flex-end!important;
  flex-wrap:wrap!important;gap:10px!important;width:100%!important;min-width:0!important;
  margin:20px 0 0!important;padding:14px 0 0!important;
  border-top:1px solid #DCE4EE!important;background:transparent!important;
}
html body #modal:not(.hidden) > .panel > form#txForm > .actions button {
  position:relative!important;inset:auto!important;flex:0 0 auto!important;
  width:auto!important;min-width:96px!important;max-width:100%!important;
  min-height:40px!important;padding:9px 15px!important;white-space:nowrap!important;
}
@media(max-width:650px){
 html body #modal:not(.hidden) > .panel{padding:16px!important}
 html body #modal:not(.hidden) > .panel > form#txForm > .actions{display:grid!important;grid-template-columns:1fr 1fr!important;}
 html body #modal:not(.hidden) > .panel > form#txForm > .actions button{width:100%!important;min-width:0!important;white-space:normal!important;}
}

/* The Record Payment menu is anchored to its trigger, not the viewport centre. */
html body #gcQuickPaymentMenu.gc-quick-payment-menu {
  position:fixed!important;left:auto!important;right:auto!important;top:auto!important;
  transform:none!important;z-index:100050!important;box-sizing:border-box!important;
  margin:0!important;overflow-x:hidden!important;overflow-y:auto!important;
  overscroll-behavior:contain!important;
}
html body #gcQuickPaymentMenu.gc-quick-payment-menu[hidden]{display:none!important}
html body #gcQuickPaymentMenu.gc-quick-payment-menu button {
  display:flex!important;width:100%!important;min-width:0!important;max-width:100%!important;
  white-space:normal!important;overflow-wrap:anywhere!important;
}

/* Give Monthly Performance the full report width so its six-month chart is
   readable; Performance by Section follows on its own full-width row. */
html[data-gc-device="laptop"] body #app #page-reports #gcReportAnalytics,
html[data-gc-device="tablet"] body #app #page-reports #gcReportAnalytics,
html[data-gc-device="mobile"] body #app #page-reports #gcReportAnalytics {
  display:grid!important;grid-template-columns:minmax(0,1fr)!important;
  grid-auto-flow:row!important;align-items:stretch!important;gap:14px!important;
  width:100%!important;max-width:100%!important;min-width:0!important;
}
html body #app #page-reports #gcReportAnalytics > .gc-report-trend-panel,
html body #app #page-reports #gcReportAnalytics > .gc-report-section-panel {
  grid-column:1/-1!important;width:100%!important;max-width:100%!important;min-width:0!important;
  box-sizing:border-box!important;
}
html body #app #page-reports #gcReportTrend.gc-report-trend {
  display:grid!important;grid-template-columns:repeat(6,minmax(0,1fr))!important;
  gap:clamp(8px,1.3vw,18px)!important;width:100%!important;min-width:0!important;
  min-height:190px!important;align-items:stretch!important;
}
html body #app #page-reports #gcReportTrend .gc-report-month {min-width:0!important;width:100%!important}
html body #app #page-reports #gcReportTrend .gc-report-bars {
  width:100%!important;height:145px!important;gap:clamp(5px,.9vw,12px)!important;
}
html body #app #page-reports #gcReportTrend .gc-report-bar {width:min(40px,42%)!important}
@media(max-width:650px){
 html body #app #page-reports #gcReportTrend.gc-report-trend {
   grid-template-columns:repeat(3,minmax(0,1fr))!important;gap:9px!important;min-height:0!important;
 }
 html body #app #page-reports #gcReportTrend .gc-report-bars {height:105px!important}
}
</style>





<style id="gc-v99-all-laptop-table-vertical-scroll">
/* V99: every long register table gets its own vertical scroll area on laptops.
   This intentionally overrides older laptop rules that set overflow-y:visible. */
html[data-gc-device="laptop"] body #app .page:not(.hidden) .tablewrap,
html[data-gc-device="laptop"] body #app .page:not(.hidden) .gc-term-table-scroll {
  max-height:min(58vh,440px)!important;
  min-height:0!important;
  height:auto!important;
  overflow-y:auto!important;
  scrollbar-width:thin!important;
  scrollbar-color:#526B84 #E4EBF3!important;
  scrollbar-gutter:stable!important;
  overscroll-behavior-y:contain!important;
  -webkit-overflow-scrolling:touch!important;
}
html[data-gc-device="laptop"] body #app .page:not(.hidden) .tablewrap::-webkit-scrollbar,
html[data-gc-device="laptop"] body #app .page:not(.hidden) .gc-term-table-scroll::-webkit-scrollbar {
  display:block!important;
  width:11px!important;
  height:9px!important;
}
html[data-gc-device="laptop"] body #app .page:not(.hidden) .tablewrap::-webkit-scrollbar-track,
html[data-gc-device="laptop"] body #app .page:not(.hidden) .gc-term-table-scroll::-webkit-scrollbar-track {
  background:#E4EBF3!important;
  border-radius:99px!important;
}
html[data-gc-device="laptop"] body #app .page:not(.hidden) .tablewrap::-webkit-scrollbar-thumb,
html[data-gc-device="laptop"] body #app .page:not(.hidden) .gc-term-table-scroll::-webkit-scrollbar-thumb {
  background:#526B84!important;
  border:2px solid #E4EBF3!important;
  border-radius:99px!important;
}
html[data-gc-device="laptop"] body #app .page:not(.hidden) .tablewrap > table > thead th,
html[data-gc-device="laptop"] body #app .page:not(.hidden) .gc-term-table-scroll > table > thead th {
  position:sticky!important;
  top:0!important;
  z-index:8!important;
}
</style>


<style id="gc-v116-table-sort-controls">
/* V116: clear, per-table sorting controls; local-only and non-destructive. */
.gc-table-sort-controls{display:flex;align-items:center;gap:8px;flex:0 1 auto;min-width:0;flex-wrap:wrap}
.gc-table-sort-control{display:flex!important;align-items:center!important;gap:6px!important;margin:0!important;color:#475569!important;font-size:10px!important;font-weight:900!important;letter-spacing:.045em!important;white-space:nowrap!important}
.gc-table-sort-control>span{display:inline-block!important}
.gc-table-tools .gc-table-sort-select{width:auto!important;min-width:135px!important;max-width:min(250px,100%)!important;min-height:36px!important;padding:7px 9px!important;border:1px solid #9CA3AF!important;border-radius:7px!important;background:#FFFFFF!important;color:#0F172A!important;font-size:12px!important;font-weight:650!important;box-shadow:none!important}
.gc-table-tools .gc-table-sort-select:disabled{opacity:.55!important;cursor:not-allowed!important}
.gc-table-sort-select:focus-visible{outline:3px solid #94A3B8!important;outline-offset:2px!important}
@media(max-width:650px){
 .gc-table-sort-controls{display:grid!important;grid-template-columns:minmax(0,1fr) minmax(0,1fr)!important;width:100%!important;gap:7px!important}
 .gc-table-sort-control{display:grid!important;grid-template-columns:1fr!important;align-items:stretch!important;gap:4px!important;min-width:0!important}
 .gc-table-tools .gc-table-sort-select{width:100%!important;min-width:0!important;max-width:100%!important;min-height:40px!important}
}
</style>




</body></html>`);
  printWindow.document.close();
  printWindow.focus();
  setTimeout(()=>{try{printWindow.print()}catch(_){}},350);
 }
 document.addEventListener('click',e=>{const button=e.target.closest('[data-gc-print-table]');if(button){e.preventDefault();printTable(button)}});
 addTablePrintActions();
 const app=byId('app');
 if(app&&window.MutationObserver){const observer=new MutationObserver(records=>{for(const record of records){for(const node of record.addedNodes){if(node.nodeType===1){if(node.matches?.('.gc-table-shell'))addTablePrintActions(node.parentNode||app);else if(node.querySelector?.('.gc-table-shell'))addTablePrintActions(node)}}}});observer.observe(app,{childList:true,subtree:true})}

 // Keyboard shortcuts. Avoid stealing keys while the user is entering data.
 document.addEventListener('keydown',e=>{
  const target=e.target,typing=isTyping(target),mod=e.ctrlKey||e.metaKey;
  if(help&&!help.hidden){
   if(e.key==='Escape'){e.preventDefault();closeHelp();return}
   if(e.key==='Tab'){
    const focusables=[...help.querySelectorAll('button,[href],input,select,textarea,[tabindex]:not([tabindex="-1"])')].filter(el=>!el.disabled);
    if(focusables.length){const first=focusables[0],last=focusables[focusables.length-1];if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus()}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus()}}
   }
   return;
  }
  if(e.key==='Escape'){closeHelp();return}
  if(mod&&e.shiftKey&&e.key.toLowerCase()==='f'){
   const active=document.querySelector('.page:not(.hidden)');const field=active?.querySelector('[data-gc-table-filter]');
   if(field){e.preventDefault();field.focus();field.select()}
   return;
  }
  if(!typing&&!e.altKey&&!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&e.key==='/'){
   if(search){e.preventDefault();search.focus();search.select()}
   return;
  }
  if(!typing&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&e.key==='?'){e.preventDefault();openHelp();return}
 });

 // Add a print heading and date-range summary while the browser print dialog is active.
 function beforePrint(){
  const page=document.querySelector('.page:not(.hidden)');if(!page)return;
  let meta=page.querySelector(':scope > .gc-print-meta');if(!meta){meta=document.createElement('p');meta.className='gc-print-meta';page.insertBefore(meta,page.firstChild)}
  let line='Printed '+new Date().toLocaleString();
  if(page.id==='page-reports'){
   const from=byId('from')?.value||'Any start date',to=byId('to')?.value||'Current date';
   line+=' · Report period: '+from+' to '+to;
  }
  meta.textContent=line;
 }
 function afterPrint(){document.querySelectorAll('.gc-print-meta').forEach(el=>el.remove())}
 if(window.addEventListener){window.addEventListener('beforeprint',beforePrint);window.addEventListener('afterprint',afterPrint)}
})();
;
/* GC bundle script 21: gc-phase5-column-customisation-js */
(function(){
 'use strict';
 if(window.gcPhase5ColumnCustomisationInstalled)return;
 window.gcPhase5ColumnCustomisationInstalled=true;
 const STORAGE_PREFIX='gc-table-column-layout-v1:';
 const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
 const cleanLabel=th=>String(th?.textContent||'').replace(/[↕↑↓]/g,'').replace(/\s+/g,' ').trim()||'Details';
 const hash=text=>{let h=2166136261;for(let i=0;i<text.length;i++){h^=text.charCodeAt(i);h=Math.imul(h,16777619)}return(h>>>0).toString(36)};
 function tableColumns(table){return [...(table.tHead?.rows?.[0]?.cells||[])].map((th,index)=>{if(!th.hasAttribute('data-gc-col-original'))th.dataset.gcColOriginal=String(index);return{index:Number(th.dataset.gcColOriginal),label:cleanLabel(th),action:/^actions?$/i.test(cleanLabel(th))}}).sort((a,b)=>a.index-b.index)}
 function stableKey(table,columns){
  const page=table.closest('.page')?.id||'workspace';
  let host=table.parentElement;while(host&&host!==document.body&&!host.id)host=host.parentElement;
  if(host===table||!host||host===document.body)host=null;
  const owner=host?.id||page;
  return STORAGE_PREFIX+hash(page+'|'+owner+'|'+columns.map(c=>c.label).join('|'));
 }
 function freshLayout(columns){return{order:columns.map(c=>c.index),hidden:[],widths:{},freeze:0}}
 function loadLayout(key,columns){
  let value=null;try{value=JSON.parse(localStorage.getItem(key)||'null')}catch(_){}
  const base=freshLayout(columns),valid=new Set(columns.map(c=>c.index));
  if(!value||typeof value!=='object')return base;
  const order=Array.isArray(value.order)?value.order.map(Number).filter((n,i,a)=>valid.has(n)&&a.indexOf(n)===i):base.order;
  columns.forEach(c=>{if(!order.includes(c.index))order.push(c.index)});
  const hidden=Array.isArray(value.hidden)?value.hidden.map(Number).filter(n=>valid.has(n)):[];
  const widths={};if(value.widths&&typeof value.widths==='object')columns.forEach(c=>{const w=Number(value.widths[c.index]);if(Number.isFinite(w)&&w>=78&&w<=1400)widths[c.index]=Math.round(w)});
  const freeze=[0,1,2].includes(Number(value.freeze))?Number(value.freeze):0;
  return{order,hidden:[...new Set(hidden)],widths,freeze};
 }
 function saveLayout(table){try{localStorage.setItem(table.dataset.gcColumnStorageKey,JSON.stringify(table._gcColumnLayout))}catch(_){} }
 function rowsFor(table){return [...table.querySelectorAll('tr')].filter(row=>!row.classList.contains('gc-empty-row'))}
 function ensureColgroup(table,columns){
  let group=table.querySelector(':scope > colgroup');
  if(!group){group=document.createElement('colgroup');table.insertBefore(group,table.tHead||table.firstChild)}
  const existing=new Map([...group.children].map((col,i)=>[Number(col.dataset.gcColOriginal??i),col]));
  columns.forEach(c=>{if(!existing.has(c.index)){const col=document.createElement('col');col.dataset.gcColOriginal=String(c.index);existing.set(c.index,col)}});
  return{group,existing};
 }
 function orderedCells(row,order){
  const cells=[...row.cells];const map=new Map(cells.map((cell,i)=>[Number(cell.dataset.gcColOriginal??i),cell]));
  order.forEach(index=>{const cell=map.get(index);if(cell)row.appendChild(cell)});
 }
 function visibleOrder(layout){return layout.order.filter(index=>!layout.hidden.includes(index))}
 function updateSorterIndexes(table){
  [...(table.tHead?.rows?.[0]?.cells||[])].forEach((th,index)=>{const btn=th.querySelector('[data-gc-sort-col]');if(btn)btn.dataset.gcSortCol=String(index)})
 }
 function applyFreeze(table,layout){
  const visible=visibleOrder(layout),count=Math.min(layout.freeze,visible.length);const widths=layout.widths||{};let left=0;
  table.querySelectorAll('.gc-frozen-col').forEach(el=>{el.classList.remove('gc-frozen-col');el.style.left=''});
  const head=table.tHead?.rows?.[0];if(!head)return;
  for(let n=0;n<count;n++){
   const original=visible[n],colWidth=Number(widths[original])||head.cells[[...head.cells].findIndex(c=>Number(c.dataset.gcColOriginal)===original)]?.getBoundingClientRect().width||120;
   [...table.rows].forEach(row=>{const cell=[...row.cells].find(c=>Number(c.dataset.gcColOriginal)===original);if(cell){cell.classList.add('gc-frozen-col');cell.style.left=Math.round(left)+'px'}});
   left+=colWidth;
  }
 }
 function applyLayout(table,columns){
  const layout=table._gcColumnLayout,order=layout.order;
  const {group,existing}=ensureColgroup(table,columns);
  rowsFor(table).forEach(row=>{
   [...row.cells].forEach((cell,i)=>{if(!cell.hasAttribute('data-gc-col-original'))cell.dataset.gcColOriginal=String(i)});
   if(row.cells.length===columns.length)orderedCells(row,order);
  });
  order.forEach(index=>{const col=existing.get(index);if(col)group.appendChild(col)});
  const hidden=new Set(layout.hidden);
  [...table.rows].forEach(row=>[...row.cells].forEach((cell,i)=>{const original=Number(cell.dataset.gcColOriginal??i);cell.hidden=hidden.has(original)}));
  [...group.children].forEach(col=>{const original=Number(col.dataset.gcColOriginal);col.hidden=hidden.has(original);const width=layout.widths[original];col.style.width=width?width+'px':''});
  const hasWidths=Object.keys(layout.widths).length>0;
  if(hasWidths){const total=order.reduce((sum,index)=>sum+(Number(layout.widths[index])||100),0);table.style.tableLayout='fixed';table.style.width=Math.max(total,600)+'px';table.style.minWidth=Math.max(total,600)+'px'}
  else{table.style.tableLayout='';table.style.width='';table.style.minWidth=''}
  updateSorterIndexes(table);applyFreeze(table,layout);
 }
 function addResizers(table,columns){
  const head=table.tHead?.rows?.[0];if(!head)return;
  [...head.cells].forEach(th=>{
   if(th.querySelector('.gc-col-resizer'))return;
   const original=Number(th.dataset.gcColOriginal),label=cleanLabel(th);
   const handle=document.createElement('span');handle.className='gc-col-resizer';handle.tabIndex=0;handle.setAttribute('role','separator');handle.setAttribute('aria-orientation','vertical');handle.setAttribute('aria-label','Resize '+label+' column');handle.title='Drag to resize column';handle.dataset.gcResizeColumn=String(original);th.appendChild(handle);
  });
 }
 function button(text,attrs={}){const el=document.createElement('button');el.type='button';el.textContent=text;Object.entries(attrs).forEach(([k,v])=>el.setAttribute(k,v));return el}
 function renderMenu(table,columns,details){
  const layout=table._gcColumnLayout;let panel=details.querySelector('.gc-column-panel');if(!panel){panel=document.createElement('div');panel.className='gc-column-panel';panel.setAttribute('role','group');panel.setAttribute('aria-label','Table column settings');details.appendChild(panel)}
  panel.replaceChildren();
  const top=document.createElement('div');top.className='gc-column-panel-head';const title=document.createElement('strong');title.textContent='CUSTOMISE COLUMNS';top.appendChild(title);const visibleCount=columns.length-layout.hidden.length;const count=document.createElement('span');count.className='small muted';count.textContent=visibleCount+' of '+columns.length+' visible';top.appendChild(count);panel.appendChild(top);
  const hint=document.createElement('p');hint.className='gc-column-panel-hint';hint.textContent='Show or hide columns, change their order, or drag a table heading edge to resize it. Changes are saved on this device.';panel.appendChild(hint);
  const list=document.createElement('div');list.className='gc-column-list';
  layout.order.forEach((original,position)=>{
   const col=columns.find(c=>c.index===original);if(!col)return;
   const row=document.createElement('div');row.className='gc-column-row';
   const label=document.createElement('label');const check=document.createElement('input');check.type='checkbox';check.checked=!layout.hidden.includes(original);check.dataset.gcColumnVisible=String(original);check.setAttribute('aria-label','Show '+col.label+' column');const text=document.createElement('span');text.textContent=col.label;label.append(check,text);row.appendChild(label);
   const controls=document.createElement('div');controls.className='gc-column-row-actions';
   const up=button('↑',{'class':'gc-column-move','data-gc-column-move':String(original),'data-gc-direction':'up','aria-label':'Move '+col.label+' earlier'});up.disabled=position===0;
   const down=button('↓',{'class':'gc-column-move','data-gc-column-move':String(original),'data-gc-direction':'down','aria-label':'Move '+col.label+' later'});down.disabled=position===layout.order.length-1;
   controls.append(up,down);row.appendChild(controls);list.appendChild(row);
  });
  panel.appendChild(list);
  const foot=document.createElement('div');foot.className='gc-column-panel-foot';
  const freezeWrap=document.createElement('label');freezeWrap.className='gc-column-freeze';freezeWrap.textContent='Freeze key columns';const select=document.createElement('select');select.dataset.gcFreezeColumns='';
  [['0','None'],['1','First visible column'],['2','First two visible columns']].forEach(([value,labelText])=>{const option=document.createElement('option');option.value=value;option.textContent=labelText;select.appendChild(option)});select.value=String(layout.freeze);freezeWrap.appendChild(select);
  const reset=button('Reset layout',{'class':'gc-column-reset','data-gc-column-reset':''});foot.append(freezeWrap,reset);panel.appendChild(foot);
 }
 function ensureToolbar(shell){
  let tools=shell.querySelector('.gc-table-tools');if(!tools){tools=document.createElement('div');tools.className='gc-table-tools';shell.insertBefore(tools,shell.firstChild)}
  let details=tools.querySelector('.gc-column-settings');if(!details){details=document.createElement('details');details.className='gc-column-settings';const summary=document.createElement('summary');summary.textContent='Columns';summary.setAttribute('aria-label','Customise table columns');details.appendChild(summary);tools.appendChild(details)}
  return details;
 }
 function initShell(shell){
  if(!shell||shell.dataset.gcColumnSettingsReady==='true')return;
  const table=shell.querySelector('table[data-gc-table]');if(!table?.tHead?.rows?.[0])return;
  const columns=tableColumns(table);if(columns.length<2)return;
  const key=stableKey(table,columns);table.dataset.gcColumnStorageKey=key;table.dataset.gcColumnKey=key.slice(STORAGE_PREFIX.length);
  table._gcColumnLayout=loadLayout(key,columns);
  const details=ensureToolbar(shell);details.addEventListener('toggle',()=>{if(details.open)renderMenu(table,columns,details)});
  addResizers(table,columns);applyLayout(table,columns);renderMenu(table,columns,details);
  shell.dataset.gcColumnSettingsReady='true';
 }
 function initAll(root=document){root.querySelectorAll?.('.gc-table-shell').forEach(initShell)}
 document.addEventListener('click',e=>{
  const move=e.target.closest('[data-gc-column-move]');
  if(move){const shell=move.closest('.gc-table-shell'),table=shell?.querySelector('table[data-gc-table]');if(!table)return;const layout=table._gcColumnLayout,from=layout.order.indexOf(Number(move.dataset.gcColumnMove)),to=from+(move.dataset.gcDirection==='up'?-1:1);if(from<0||to<0||to>=layout.order.length)return;[layout.order[from],layout.order[to]]=[layout.order[to],layout.order[from]];applyLayout(table,tableColumns(table));saveLayout(table);const details=move.closest('.gc-column-settings');renderMenu(table,tableColumns(table),details);return}
  const reset=e.target.closest('[data-gc-column-reset]');
  if(reset){const shell=reset.closest('.gc-table-shell'),table=shell?.querySelector('table[data-gc-table]');if(!table)return;const columns=tableColumns(table);table._gcColumnLayout=freshLayout(columns);try{localStorage.removeItem(table.dataset.gcColumnStorageKey)}catch(_){}applyLayout(table,columns);renderMenu(table,columns,reset.closest('.gc-column-settings'));return}
 });
 document.addEventListener('change',e=>{
  const check=e.target.closest('[data-gc-column-visible]');
  if(check){const shell=check.closest('.gc-table-shell'),table=shell?.querySelector('table[data-gc-table]');if(!table)return;const layout=table._gcColumnLayout,original=Number(check.dataset.gcColumnVisible),hidden=new Set(layout.hidden);if(check.checked)hidden.delete(original);else{const nowVisible=layout.order.filter(n=>!hidden.has(n));if(nowVisible.length<=1){check.checked=true;return}hidden.add(original)}layout.hidden=[...hidden];applyLayout(table,tableColumns(table));saveLayout(table);renderMenu(table,tableColumns(table),check.closest('.gc-column-settings'));return}
  const freeze=e.target.closest('[data-gc-freeze-columns]');
  if(freeze){const table=freeze.closest('.gc-table-shell')?.querySelector('table[data-gc-table]');if(!table)return;table._gcColumnLayout.freeze=Number(freeze.value)||0;applyFreeze(table,table._gcColumnLayout);saveLayout(table)}
 });
 let resizeState=null;
 function widthMapFromTable(table){
  const widths={};const head=table.tHead?.rows?.[0];if(!head)return widths;
  [...head.cells].forEach(th=>{const original=Number(th.dataset.gcColOriginal);widths[original]=Math.round(th.getBoundingClientRect().width||120)});return widths;
 }
 function updateResizedWidth(state,width){
  const table=state.table,layout=table._gcColumnLayout,original=state.original;layout.widths[original]=Math.round(width);
  const group=table.querySelector(':scope > colgroup');const col=[...(group?.children||[])].find(c=>Number(c.dataset.gcColOriginal)===original);if(col)col.style.width=Math.round(width)+'px';
  const total=table._gcColumnLayout.order.reduce((sum,index)=>sum+(Number(layout.widths[index])||100),0);table.style.tableLayout='fixed';table.style.width=Math.max(total,600)+'px';table.style.minWidth=Math.max(total,600)+'px';
  applyFreeze(table,layout);
 }
 document.addEventListener('pointerdown',e=>{
  const handle=e.target.closest('.gc-col-resizer');if(!handle||e.button!==0)return;
  const table=handle.closest('table[data-gc-table]');if(!table)return;const original=Number(handle.dataset.gcResizeColumn),layout=table._gcColumnLayout;
  if(!Object.keys(layout.widths).length)layout.widths=widthMapFromTable(table);
  const th=handle.closest('th'),startWidth=Number(layout.widths[original])||Math.round(th.getBoundingClientRect().width)||120;
  resizeState={table,original,startX:e.clientX,startWidth,handle,pointerId:e.pointerId};e.preventDefault();e.stopPropagation();try{handle.setPointerCapture(e.pointerId)}catch(_){}
  document.body.classList.add('gc-column-resizing');
 });
 document.addEventListener('pointermove',e=>{if(!resizeState||e.pointerId!==resizeState.pointerId)return;updateResizedWidth(resizeState,clamp(resizeState.startWidth+e.clientX-resizeState.startX,78,1400))});
 function finishResize(e){if(!resizeState)return;if(e?.pointerId!=null&&e.pointerId!==resizeState.pointerId)return;const state=resizeState;resizeState=null;saveLayout(state.table);document.body.classList.remove('gc-column-resizing')}
 document.addEventListener('pointerup',finishResize);document.addEventListener('pointercancel',finishResize);
 document.addEventListener('keydown',e=>{
  const handle=e.target.closest?.('.gc-col-resizer');if(!handle||!['ArrowLeft','ArrowRight'].includes(e.key))return;e.preventDefault();const table=handle.closest('table[data-gc-table]');if(!table)return;const original=Number(handle.dataset.gcResizeColumn),layout=table._gcColumnLayout;if(!Object.keys(layout.widths).length)layout.widths=widthMapFromTable(table);const step=e.shiftKey?30:12;layout.widths[original]=clamp((Number(layout.widths[original])||120)+(e.key==='ArrowRight'?step:-step),78,1400);updateResizedWidth({table,original},layout.widths[original]);saveLayout(table);
 });
 const root=document.getElementById('app')||document.body;
 initAll(root);
 if(window.MutationObserver){
  const pendingShells=new Set();let scheduled=false;
  const observer=new MutationObserver(records=>{
   for(const record of records){
    if(record.type!=='childList')continue;
    for(const node of record.addedNodes){
     if(node.nodeType!==1)continue;
     if(node.matches?.('.gc-table-shell'))pendingShells.add(node);
     else if(!node.closest?.('.gc-table-shell'))node.querySelectorAll?.('.gc-table-shell').forEach(shell=>pendingShells.add(shell));
    }
   }
   if(pendingShells.size&&!scheduled){
    scheduled=true;requestAnimationFrame(()=>{scheduled=false;const batch=[...pendingShells];pendingShells.clear();batch.forEach(initShell)});
   }
  });
  observer.observe(root,{childList:true,subtree:true});
 }
})();
;
/* GC bundle script 22: gc-phase6-bulk-record-management-js */
(function(){
 'use strict';
 if(window.gcPhase6BulkRecordManagementInstalled)return;
 window.gcPhase6BulkRecordManagementInstalled=true;
 const REVIEW_PREFIX='gc-bulk-reviewed-v1:';
 const app=document.getElementById('app')||document.body;
 const hash=text=>{let h=2166136261;for(let i=0;i<text.length;i++){h^=text.charCodeAt(i);h=Math.imul(h,16777619)}return(h>>>0).toString(36)};
 const cleanLabel=th=>String(th?.textContent||'').replace(/[↕↑↓]/g,'').replace(/\s+/g,' ').trim()||'Details';
 const escapeHTML=value=>String(value??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
 function ownerKey(table){
  const page=table.closest('.page')?.id||'workspace';let parent=table.parentElement;
  while(parent&&parent!==document.body&&!parent.id)parent=parent.parentElement;
  const owner=parent&&parent!==document.body?parent.id:page;
  const headers=[...(table.tHead?.rows?.[0]?.cells||[])].map((th,index)=>({index:Number(th.dataset.gcColOriginal??index),label:cleanLabel(th)})).sort((a,b)=>a.index-b.index).map(x=>x.label);
  return REVIEW_PREFIX+hash(page+'|'+owner+'|'+headers.join('|'));
 }
 function cellText(cell){
  const clone=cell.cloneNode(true);
  clone.querySelectorAll('.gc-bulk-cell-control,.gc-bulk-review-badge,.gc-col-resizer,.gc-sort-indicator').forEach(el=>el.remove());
  clone.querySelectorAll('button').forEach(btn=>{if(btn.closest('th'))btn.replaceWith(document.createTextNode(btn.textContent.replace(/[↕↑↓]/g,'').trim()))});
  return clone.textContent.replace(/\s+/g,' ').trim();
 }
 function rowKey(row){
  const cells=[...row.cells].map((cell,index)=>({cell,index:Number.isFinite(Number(cell.dataset.gcColOriginal))&&cell.dataset.gcColOriginal!==''?Number(cell.dataset.gcColOriginal):index})).sort((a,b)=>a.index-b.index);
  const values=cells.map(x=>cellText(x.cell)).join('\u241f');
  const actions=[...row.querySelectorAll('[onclick]')].map(el=>el.getAttribute('onclick')).sort().join('|');
  return hash(values+'\u241e'+actions);
 }
 function reviewSet(table){
  if(table._gcBulkReviewSet)return table._gcBulkReviewSet;
  const key=table.dataset.gcBulkReviewKey||ownerKey(table);table.dataset.gcBulkReviewKey=key;
  let values=[];try{const parsed=JSON.parse(localStorage.getItem(key)||'[]');if(Array.isArray(parsed))values=parsed.filter(v=>typeof v==='string')}catch(_){}
  table._gcBulkReviewSet=new Set(values);return table._gcBulkReviewSet;
 }
 function persistReviews(table){
  try{const values=[...reviewSet(table)];localStorage.setItem(table.dataset.gcBulkReviewKey,JSON.stringify(values.slice(-5000)))}catch(_){notify('Browser storage is full. Review marks may not persist.');}
 }
 function notify(message){if(typeof window.toast==='function')window.toast(message);else if(typeof window.appAlert==='function')window.appAlert(message);}
 function rowsFor(table){return [...(table.tBodies[0]?.rows||[])].filter(row=>!row.classList.contains('gc-empty-row')&&!row.classList.contains('gc-bulk-empty-row'))}
 function targetCell(table,row){
  const headers=[...(table.tHead?.rows?.[0]?.cells||[])];
  const cells=[...row.cells];
  const ranked=cells.map((cell,index)=>{const original=cell.dataset.gcColOriginal!==undefined?Number(cell.dataset.gcColOriginal):index;const header=headers.find((th,i)=>Number(th.dataset.gcColOriginal??i)===original);return{cell,label:cleanLabel(header),original}});
  return ranked.find(x=>!x.cell.hidden&&!/^actions?$/i.test(x.label))?.cell||ranked.find(x=>!x.cell.hidden)?.cell||cells[0]||null;
 }
 function actionButton(label,action,primary=false){const b=document.createElement('button');b.type='button';b.className='gc-bulk-action'+(primary?' primary':'');b.dataset.gcBulkAction=action;b.textContent=label;b.disabled=true;return b}
 function ensureToolbar(shell,table){
  let bar=shell.querySelector('.gc-bulk-toolbar');if(bar)return bar;
  bar=document.createElement('div');bar.className='gc-bulk-toolbar';bar.setAttribute('role','group');bar.setAttribute('aria-label','Bulk record actions');
  const selectLabel=document.createElement('label');selectLabel.className='gc-bulk-select-visible';
  const select=document.createElement('input');select.type='checkbox';select.dataset.gcBulkSelectVisible='';select.setAttribute('aria-label','Select all visible records in this table');
  const selectText=document.createElement('span');selectText.textContent='Select visible';selectLabel.append(select,selectText);
  const count=document.createElement('span');count.className='gc-bulk-selected-count';count.dataset.gcBulkSelectedCount='';count.textContent='0 selected';
  const review=actionButton('Mark reviewed','review');review.title='Adds a local review marker in this browser only; it does not update Supabase.';const unreview=actionButton('Unmark reviewed','unreview');unreview.title='Removes local review markers only; it does not update Supabase.';bar.append(selectLabel,count,actionButton('Print selected','print'),review,unreview,actionButton('Clear selection','clear'));
  const tableWrap=shell.querySelector('.tablewrap');if(tableWrap)shell.insertBefore(bar,tableWrap);else shell.appendChild(bar);
  return bar;
 }
 function ensureRowControls(table){
  const reviews=reviewSet(table);
  rowsFor(table).forEach(row=>{
   const target=targetCell(table,row);if(!target)return;
   let wrapper=row.querySelector('.gc-bulk-cell-control');
   if(!wrapper){wrapper=document.createElement('label');wrapper.className='gc-bulk-cell-control';const checkbox=document.createElement('input');checkbox.type='checkbox';checkbox.dataset.gcBulkRowSelect='';checkbox.setAttribute('aria-label','Select this record');wrapper.appendChild(checkbox)}
   if(wrapper.parentElement!==target)target.insertBefore(wrapper,target.firstChild);
   const checkbox=wrapper.querySelector('input');checkbox.checked=row.dataset.gcBulkSelected==='true';
   row.classList.toggle('gc-bulk-row-selected',checkbox.checked);
   const reviewed=reviews.has(rowKey(row));row.dataset.gcBulkReviewed=reviewed?'true':'false';row.classList.toggle('gc-bulk-row-reviewed',reviewed);
   let badge=row.querySelector('.gc-bulk-review-badge');
   if(reviewed){if(!badge){badge=document.createElement('span');badge.className='gc-bulk-review-badge';badge.setAttribute('aria-label','Reviewed');badge.title='Marked reviewed on this browser';badge.textContent=''}if(badge.parentElement!==target)target.insertBefore(badge,wrapper.nextSibling)}
   else badge?.remove();
  });
 }
 function updateBar(shell){
  const table=shell.querySelector('table[data-gc-table]');const bar=shell.querySelector('.gc-bulk-toolbar');if(!table||!bar)return;
  const rows=rowsFor(table),selected=rows.filter(row=>row.querySelector('[data-gc-bulk-row-select]')?.checked),visible=rows.filter(row=>!row.hidden),visibleSelected=visible.filter(row=>row.querySelector('[data-gc-bulk-row-select]')?.checked);
  const count=bar.querySelector('[data-gc-bulk-selected-count]');if(count)count.textContent=selected.length+' selected';
  const select=bar.querySelector('[data-gc-bulk-select-visible]');if(select){select.checked=visible.length>0&&visibleSelected.length===visible.length;select.indeterminate=visibleSelected.length>0&&visibleSelected.length<visible.length;select.disabled=visible.length===0}
  bar.querySelectorAll('[data-gc-bulk-action]').forEach(button=>{button.disabled=selected.length===0;});
 }
 function refreshShell(shell){
  const table=shell?.querySelector('table[data-gc-table]');if(!table)return;
  /* The site now uses the per-table FILTER THIS TABLE controls only.
     Remove the former bulk-selection panel and its injected row checkboxes
     from every register/report, including tables rendered after navigation. */
  shell.querySelectorAll('.gc-bulk-toolbar').forEach(el=>el.remove());
  table.querySelectorAll('.gc-bulk-cell-control,.gc-bulk-review-badge').forEach(el=>el.remove());
  table.querySelectorAll('tr.gc-bulk-row-selected,tr.gc-bulk-row-reviewed').forEach(row=>{
   row.classList.remove('gc-bulk-row-selected','gc-bulk-row-reviewed');
   delete row.dataset.gcBulkSelected;delete row.dataset.gcBulkReviewed;
  });
 }
 function refreshAll(root=app){root.querySelectorAll?.('.gc-table-shell').forEach(refreshShell)}
 function selectedRows(table){return rowsFor(table).filter(row=>row.querySelector('[data-gc-bulk-row-select]')?.checked)}
 function visibleColumns(table){
  return [...(table.tHead?.rows?.[0]?.cells||[])].map((th,index)=>({th,index,label:cleanLabel(th),cellIndex:index})).filter(c=>!c.th.hidden&&!/^actions?$/i.test(c.label));
 }
 function csvValue(value){return '"'+String(value??'').replace(/"/g,'""')+'"'}
 function exportSelected(table){
  const rows=selectedRows(table),columns=visibleColumns(table);if(!rows.length||!columns.length)return;
  const matrix=[columns.map(c=>c.label),...rows.map(row=>columns.map(c=>cellText(row.cells[c.cellIndex]||document.createElement('td'))))];
  const csv='\ufeff'+matrix.map(row=>row.map(csvValue).join(',')).join('\r\n');
  const blob=new Blob([csv],{type:'text/csv;charset=utf-8;'}),url=URL.createObjectURL(blob),a=document.createElement('a');
  const page=table.closest('.page')?.querySelector(':scope > .head h2,:scope > .head h3,:scope > h2')?.textContent||document.getElementById('pageTitle')?.textContent||'Records';
  a.href=url;a.download=(String(page).toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||'records')+'-selected.csv';document.body.appendChild(a);void 0;a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
  notify(rows.length+' selected record(s) exported.');
 }
 function printSelected(table){
  const rows=selectedRows(table),columns=visibleColumns(table);if(!rows.length||!columns.length)return;
  const pageTitle=table.closest('.page')?.querySelector(':scope > .head h2,:scope > .head h3,:scope > h2')?.textContent?.trim()||document.getElementById('pageTitle')?.textContent?.trim()||'Records';
  const matrix=rows.map(row=>columns.map(c=>cellText(row.cells[c.cellIndex]||document.createElement('td'))));
  const popup=window.open('','_blank','width=1100,height=800');if(!popup){notify('Your browser blocked the print window. Allow pop-ups for this site, then try again.');return}
  const head=columns.map(c=>'<th>'+escapeHTML(c.label)+'</th>').join('');
  const body=matrix.map(values=>'<tr>'+values.map(v=>'<td>'+escapeHTML(v)+'</td>').join('')+'</tr>').join('');
  const title=escapeHTML(pageTitle+' — Selected records');
  popup.document.open();
  popup.document.write(`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><style>
   @page{size:A4 landscape;margin:12mm}*{box-sizing:border-box}
   body{font:11px Arial,sans-serif;color:#111827;padding:20px}
   h1{font-size:18px;color:#0F172A}p{color:#64748B;font-size:10px}
   table{width:100%;border-collapse:collapse;table-layout:fixed;font-size:9px}
   th,td{padding:7px;border:1px solid #CBD5E1;text-align:left;vertical-align:top;overflow-wrap:anywhere}
   th{background:#E5E7EB}tr{break-inside:avoid}.brand{font-size:10px;font-weight:900;letter-spacing:2px}
  </style>
<style id="gc-copy-free-card-first-v61">
@media screen and (min-width:651px) {
  html[data-gc-device="laptop"] #app .content {padding-top:10px!important;}
  html[data-gc-device="laptop"] #app .page > .head.gc-page-actions-only {
    display:flex!important;align-items:center!important;justify-content:flex-end!important;
    gap:10px!important;margin:0 0 12px!important;padding:0!important;
    border:0!important;min-height:0!important;
  }
  html[data-gc-device="laptop"] #app .page > .head.gc-page-actions-only > button,
  html[data-gc-device="laptop"] #app .page > .head.gc-page-actions-only > .actions,
  html[data-gc-device="laptop"] #app .page > .head.gc-page-actions-only > .gc-report-head-actions {
    margin:0!important;max-width:100%!important;min-width:0!important;
  }
}
</style>

</head><body><div class="brand">THE GRATEFUL COLLECTIVE</div><h1>${title}</h1><p>${rows.length} selected record(s) · Printed ${escapeHTML(new Date().toLocaleString())}</p><table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table><style id="gc-laptop-contained-cards-v58">
/* V58: contain every panel/table inside its card and make record actions compact.
   Scoped only to detected laptop devices; phone/tablet layout is untouched. */
@media screen and (min-width:651px) {
  html[data-gc-device="laptop"] #app,
  html[data-gc-device="laptop"] #app .layout,
  html[data-gc-device="laptop"] #app .main,
  html[data-gc-device="laptop"] #app .content,
  html[data-gc-device="laptop"] #app .page:not(.hidden) {
    min-width:0!important;
    max-width:100%!important;
    box-sizing:border-box!important;
  }

  html[data-gc-device="laptop"] #app .page:not(.hidden) > *,
  html[data-gc-device="laptop"] #app .page:not(.hidden) .panel,
  html[data-gc-device="laptop"] #app .page:not(.hidden) .card,
  html[data-gc-device="laptop"] #app .page:not(.hidden) .gc-table-shell,
  html[data-gc-device="laptop"] #app .page:not(.hidden) .gc-report-analytics,
  html[data-gc-device="laptop"] #app .page:not(.hidden) .gc-related-panel {
    min-width:0!important;
    max-width:100%!important;
    box-sizing:border-box!important;
  }

  /* Grid and flex descendants must be allowed to shrink instead of overlapping. */
  html[data-gc-device="laptop"] #app .page:not(.hidden) .panel > *,
  html[data-gc-device="laptop"] #app .page:not(.hidden) .card > *,
  html[data-gc-device="laptop"] #app .page:not(.hidden) .grid2 > *,
  html[data-gc-device="laptop"] #app .page:not(.hidden) .formgrid > *,
  html[data-gc-device="laptop"] #app .page:not(.hidden) .gc-report-analytics > *,
  html[data-gc-device="laptop"] #app .page:not(.hidden) .gc-dash-filter > *,
  html[data-gc-device="laptop"] #app .page:not(.hidden) .gc-quick-grid > * {
    min-width:0!important;
    max-width:100%!important;
    box-sizing:border-box!important;
  }

  html[data-gc-device="laptop"] #app .page:not(.hidden) .panel h1,
  html[data-gc-device="laptop"] #app .page:not(.hidden) .panel h2,
  html[data-gc-device="laptop"] #app .page:not(.hidden) .panel h3,
  html[data-gc-device="laptop"] #app .page:not(.hidden) .card h1,
  html[data-gc-device="laptop"] #app .page:not(.hidden) .card h2,
  html[data-gc-device="laptop"] #app .page:not(.hidden) .card h3,
  html[data-gc-device="laptop"] #app .page:not(.hidden) .muted,
  html[data-gc-device="laptop"] #app .page:not(.hidden) .description,
  html[data-gc-device="laptop"] #app .page:not(.hidden) .empty,
  html[data-gc-device="laptop"] #app .page:not(.hidden) .hint {
    max-width:100%!important;
    white-space:normal!important;
    overflow-wrap:anywhere!important;
    word-break:normal!important;
  }

  /* Correct V57's full-width h3-adjacent button rule: controls stay compact. */
  html[data-gc-device="laptop"] #app .page:not(.hidden) .panel > h3 + button,
  html[data-gc-device="laptop"] #app .page:not(.hidden) .panel > h3 + a,
  html[data-gc-device="laptop"] #app .page:not(.hidden) .panel > h3 + .button {
    display:inline-flex!important;
    align-items:center!important;
    justify-content:center!important;
    width:auto!important;
    min-width:0!important;
    max-width:100%!important;
    min-height:32px!important;
    height:auto!important;
    flex:0 1 auto!important;
    padding:6px 10px!important;
    margin:0 0 12px auto!important;
    font-size:12px!important;
    line-height:1.25!important;
    white-space:normal!important;
    overflow-wrap:anywhere!important;
    box-sizing:border-box!important;
  }

  /* Toolbars and action groups wrap cleanly and never push outside their card. */
  html[data-gc-device="laptop"] #app .page:not(.hidden) .bar,
  html[data-gc-device="laptop"] #app .page:not(.hidden) .actions,
  html[data-gc-device="laptop"] #app .page:not(.hidden) .gc-panel-heading,
  html[data-gc-device="laptop"] #app .page:not(.hidden) .gc-table-tools,
  html[data-gc-device="laptop"] #app .page:not(.hidden) .gc-bulk-toolbar,
  html[data-gc-device="laptop"] #app .page:not(.hidden) .gc-report-tools,
  html[data-gc-device="laptop"] #app .page:not(.hidden) .gc-related-links,
  html[data-gc-device="laptop"] #app .page:not(.hidden) .gc-rent-schedule-actions,
  html[data-gc-device="laptop"] #app .page:not(.hidden) .gc-rental-row-actions {
    min-width:0!important;
    max-width:100%!important;
    flex-wrap:wrap!important;
    align-items:center!important;
    gap:7px!important;
    box-sizing:border-box!important;
  }

  html[data-gc-device="laptop"] #app .page:not(.hidden) .bar > *,
  html[data-gc-device="laptop"] #app .page:not(.hidden) .actions > *,
  html[data-gc-device="laptop"] #app .page:not(.hidden) .gc-table-tools > *,
  html[data-gc-device="laptop"] #app .page:not(.hidden) .gc-bulk-toolbar > * {
    min-width:0!important;
    max-width:100%!important;
  }

  html[data-gc-device="laptop"] #app .page:not(.hidden) .panel button,
  html[data-gc-device="laptop"] #app .page:not(.hidden) .card button,
  html[data-gc-device="laptop"] #app .page:not(.hidden) .actions button,
  html[data-gc-device="laptop"] #app .page:not(.hidden) .bar button {
    max-width:100%!important;
    min-width:0!important;
    min-height:32px!important;
    height:auto!important;
    flex:0 1 auto!important;
    padding:6px 9px!important;
    font-size:12px!important;
    line-height:1.25!important;
    white-space:normal!important;
    overflow-wrap:anywhere!important;
    box-sizing:border-box!important;
  }

  /* Convert each generated data row into a contained record card. Labels stay
     visible, all values wrap, and action buttons occupy a compact final row. */
  html[data-gc-device="laptop"] #app .page:not(.hidden) .gc-table-shell,
  html[data-gc-device="laptop"] #app .page:not(.hidden) .gc-table-shell .gc-laptop-fit-tablewrap,
  html[data-gc-device="laptop"] #app .page:not(.hidden) .gc-laptop-fit-tablewrap {
    display:block!important;
    width:100%!important;
    min-width:0!important;
    max-width:100%!important;
    overflow:hidden!important;
    padding:0!important;
    box-sizing:border-box!important;
  }

  html[data-gc-device="laptop"] #app .page:not(.hidden) .gc-laptop-fit-tablewrap > table[data-gc-laptop-fit-table] {
    display:block!important;
    width:100%!important;
    min-width:0!important;
    max-width:100%!important;
    margin:0!important;
    table-layout:auto!important;
    border:0!important;
    border-spacing:0!important;
    border-collapse:separate!important;
    white-space:normal!important;
    box-sizing:border-box!important;
  }

  html[data-gc-device="laptop"] #app .page:not(.hidden) .gc-laptop-fit-tablewrap > table > thead,
  html[data-gc-device="laptop"] #app .page:not(.hidden) .gc-laptop-fit-tablewrap > table > colgroup {
    display:none!important;
  }

  html[data-gc-device="laptop"] #app .page:not(.hidden) .gc-laptop-fit-tablewrap > table > tbody {
    display:grid!important;
    grid-template-columns:repeat(auto-fit,minmax(min(100%,360px),1fr))!important;
    align-items:stretch!important;
    gap:12px!important;
    width:100%!important;
    min-width:0!important;
    max-width:100%!important;
    padding:1px!important;
    margin:0!important;
    box-sizing:border-box!important;
  }

  html[data-gc-device="laptop"] #app .page:not(.hidden) .gc-laptop-fit-tablewrap > table > tbody > tr:not(.gc-empty-row) {
    display:grid!important;
    grid-template-columns:repeat(2,minmax(0,1fr))!important;
    align-content:start!important;
    align-items:start!important;
    gap:0!important;
    width:100%!important;
    min-width:0!important;
    max-width:100%!important;
    margin:0!important;
    padding:0!important;
    border:1px solid #CBD5E1!important;
    border-radius:10px!important;
    background:#FFFFFF!important;
    box-shadow:0 2px 7px rgba(15,35,60,.05)!important;
    overflow:hidden!important;
    box-sizing:border-box!important;
  }

  html[data-gc-device="laptop"] #app .page:not(.hidden) .gc-laptop-fit-tablewrap > table > tbody > tr:not(.gc-empty-row) > td {
    display:flex!important;
    flex-direction:column!important;
    align-items:flex-start!important;
    justify-content:flex-start!important;
    width:auto!important;
    min-width:0!important;
    max-width:100%!important;
    min-height:0!important;
    margin:0!important;
    padding:8px 10px!important;
    border:0!important;
    border-bottom:1px solid #E8EDF3!important;
    background:transparent!important;
    font-size:12px!important;
    line-height:1.35!important;
    white-space:normal!important;
    overflow-wrap:anywhere!important;
    word-break:normal!important;
    vertical-align:top!important;
    box-sizing:border-box!important;
  }

  html[data-gc-device="laptop"] #app .page:not(.hidden) .gc-laptop-fit-tablewrap > table > tbody > tr:not(.gc-empty-row) > td::before {
    content:attr(data-label)!important;
    display:block!important;
    width:100%!important;
    margin:0 0 4px!important;
    color:#64748B!important;
    font-size:9.5px!important;
    font-weight:800!important;
    line-height:1.2!important;
    letter-spacing:.035em!important;
    text-transform:uppercase!important;
    white-space:normal!important;
    overflow-wrap:anywhere!important;
  }

  html[data-gc-device="laptop"] #app .page:not(.hidden) .gc-laptop-fit-tablewrap > table > tbody > tr:not(.gc-empty-row) > td[data-gc-col-role="actions"] {
    grid-column:1/-1!important;
    display:flex!important;
    flex-direction:row!important;
    flex-wrap:wrap!important;
    align-items:center!important;
    justify-content:flex-start!important;
    gap:6px!important;
    min-width:0!important;
    max-width:100%!important;
    padding:8px 10px!important;
    border-top:1px solid #DCE4ED!important;
    border-bottom:0!important;
    background:#F8FAFC!important;
  }

  html[data-gc-device="laptop"] #app .page:not(.hidden) .gc-laptop-fit-tablewrap > table > tbody > tr:not(.gc-empty-row) > td[data-gc-col-role="actions"]::before {
    flex:0 0 100%!important;
    margin:0 0 2px!important;
  }

  html[data-gc-device="laptop"] #app .page:not(.hidden) .gc-laptop-fit-tablewrap > table > tbody > tr:not(.gc-empty-row) > td[data-gc-col-role="actions"] > *,
  html[data-gc-device="laptop"] #app .page:not(.hidden) .gc-laptop-fit-tablewrap > table > tbody > tr:not(.gc-empty-row) > td[data-gc-col-role="actions"] .gc-rent-schedule-actions,
  html[data-gc-device="laptop"] #app .page:not(.hidden) .gc-laptop-fit-tablewrap > table > tbody > tr:not(.gc-empty-row) > td[data-gc-col-role="actions"] .gc-rental-row-actions {
    display:inline-flex!important;
    flex:0 1 auto!important;
    flex-direction:row!important;
    flex-wrap:wrap!important;
    align-items:center!important;
    justify-content:flex-start!important;
    gap:5px!important;
    width:auto!important;
    min-width:0!important;
    max-width:100%!important;
    margin:0!important;
    box-sizing:border-box!important;
  }

  html[data-gc-device="laptop"] #app .page:not(.hidden) .gc-laptop-fit-tablewrap > table > tbody > tr:not(.gc-empty-row) > td[data-gc-col-role="actions"] button {
    display:inline-flex!important;
    flex:0 1 auto!important;
    align-items:center!important;
    justify-content:center!important;
    width:auto!important;
    min-width:0!important;
    max-width:100%!important;
    min-height:28px!important;
    height:auto!important;
    margin:0!important;
    padding:4px 7px!important;
    border-radius:6px!important;
    font-size:10.5px!important;
    font-weight:750!important;
    line-height:1.2!important;
    white-space:normal!important;
    overflow-wrap:anywhere!important;
    box-sizing:border-box!important;
  }

  html[data-gc-device="laptop"] #app .page:not(.hidden) .gc-laptop-fit-tablewrap > table > tbody > tr:not(.gc-empty-row) > td[data-gc-col-role="date"],
  html[data-gc-device="laptop"] #app .page:not(.hidden) .gc-laptop-fit-tablewrap > table > tbody > tr:not(.gc-empty-row) > td[data-gc-col-role="amount"] {
    white-space:normal!important;
    overflow-wrap:anywhere!important;
  }

  html[data-gc-device="laptop"] #app .page:not(.hidden) .gc-laptop-fit-tablewrap > table > tbody > tr.gc-empty-row {
    display:block!important;
    grid-column:1/-1!important;
    width:100%!important;
    min-width:0!important;
    max-width:100%!important;
    border:0!important;
    background:transparent!important;
  }

  html[data-gc-device="laptop"] #app .page:not(.hidden) .gc-laptop-fit-tablewrap > table > tbody > tr.gc-empty-row > td {
    display:block!important;
    width:100%!important;
    padding:14px!important;
    border:1px dashed #CBD5E1!important;
    border-radius:8px!important;
  }

  html[data-gc-device="laptop"] #app .page:not(.hidden) .gc-laptop-fit-tablewrap tr[hidden],
  html[data-gc-device="laptop"] #app .page:not(.hidden) .gc-laptop-fit-tablewrap td[hidden] {
    display:none!important;
  }

  /* Non-generated / older tables also stay within their containing card. */
  html[data-gc-device="laptop"] #app .page:not(.hidden) .panel .tablewrap:not(.gc-laptop-fit-tablewrap),
  html[data-gc-device="laptop"] #app .page:not(.hidden) .card .tablewrap:not(.gc-laptop-fit-tablewrap) {
    display:block!important;
    width:100%!important;
    min-width:0!important;
    max-width:100%!important;
    overflow:hidden!important;
    box-sizing:border-box!important;
  }

  html[data-gc-device="laptop"] #app .page:not(.hidden) .panel .tablewrap:not(.gc-laptop-fit-tablewrap) > table,
  html[data-gc-device="laptop"] #app .page:not(.hidden) .card .tablewrap:not(.gc-laptop-fit-tablewrap) > table {
    width:100%!important;
    min-width:0!important;
    max-width:100%!important;
    table-layout:fixed!important;
    white-space:normal!important;
    box-sizing:border-box!important;
  }

  html[data-gc-device="laptop"] #app .page:not(.hidden) .panel .tablewrap:not(.gc-laptop-fit-tablewrap) th,
  html[data-gc-device="laptop"] #app .page:not(.hidden) .panel .tablewrap:not(.gc-laptop-fit-tablewrap) td,
  html[data-gc-device="laptop"] #app .page:not(.hidden) .card .tablewrap:not(.gc-laptop-fit-tablewrap) th,
  html[data-gc-device="laptop"] #app .page:not(.hidden) .card .tablewrap:not(.gc-laptop-fit-tablewrap) td {
    min-width:0!important;
    max-width:100%!important;
    padding:7px 6px!important;
    font-size:11px!important;
    line-height:1.3!important;
    white-space:normal!important;
    overflow-wrap:anywhere!important;
    word-break:normal!important;
    box-sizing:border-box!important;
  }
}
@media screen and (min-width:651px) and (max-width:900px) {
  html[data-gc-device="laptop"] #app .page:not(.hidden) .gc-laptop-fit-tablewrap > table > tbody {
    grid-template-columns:minmax(0,1fr)!important;
  }
}
</style>



<style id="gc-v85-static-search-icon">
/* Static SVG magnifier; remove browser-native search glyphs to prevent duplicate/loading-looking icons. */
#gcGlobalSearchWrap .gc-search-symbol,
#gcGlobalSearchWrap .gc-search-symbol svg{animation:none!important;transition:none!important;transform:none!important;filter:none!important}
#gcGlobalSearchWrap .gc-search-symbol{display:grid!important;place-items:center!important;width:18px;height:18px;overflow:visible}
#gcGlobalSearchWrap .gc-search-symbol svg{display:block!important;width:18px;height:18px;opacity:1!important}
#gcGlobalSearchInput{-webkit-appearance:none!important;appearance:none!important;background-image:none!important}
#gcGlobalSearchInput::-webkit-search-decoration,
#gcGlobalSearchInput::-webkit-search-results-button,
#gcGlobalSearchInput::-webkit-search-results-decoration{display:none!important}
@media(max-width:650px){#gcGlobalSearchWrap .gc-search-symbol{width:15px;height:15px}#gcGlobalSearchWrap .gc-search-symbol svg{width:15px;height:15px}}
</style>

<style id="gc-v87-transaction-modal-payment-menu-monthly-performance-fix">
/* New Transaction: keep the close control in the heading and place Cancel/Save
   after the fields. Older global card rules positioned form actions over it. */
html body #modal:not(.hidden) > .panel {
  padding-top:20px!important;
  display:flex!important;flex-direction:column!important;
}
html body #modal:not(.hidden) > .panel > div:first-child {
  position:relative!important;inset:auto!important;float:none!important;
  display:flex!important;align-items:center!important;justify-content:space-between!important;
  gap:12px!important;width:100%!important;min-width:0!important;margin:0 0 14px!important;
}
html body #modal:not(.hidden) > .panel > div:first-child h3 {
  flex:1 1 auto!important;min-width:0!important;margin:0!important;padding:0!important;
  white-space:normal!important;overflow-wrap:anywhere!important;
}
html body #modal:not(.hidden) > .panel > div:first-child #close {
  position:static!important;inset:auto!important;flex:0 0 38px!important;
  width:38px!important;min-width:38px!important;height:38px!important;min-height:38px!important;
  margin:0!important;padding:0!important;display:inline-grid!important;place-items:center!important;
}
html body #modal:not(.hidden) > .panel > form#txForm {
  display:flex!important;flex-direction:column!important;min-width:0!important;width:100%!important;
}
html body #modal:not(.hidden) > .panel > form#txForm > .actions {
  position:relative!important;inset:auto!important;float:none!important;z-index:auto!important;
  display:flex!important;align-items:center!important;justify-content:flex-end!important;
  flex-wrap:wrap!important;gap:10px!important;width:100%!important;min-width:0!important;
  margin:20px 0 0!important;padding:14px 0 0!important;
  border-top:1px solid #DCE4EE!important;background:transparent!important;
}
html body #modal:not(.hidden) > .panel > form#txForm > .actions button {
  position:relative!important;inset:auto!important;flex:0 0 auto!important;
  width:auto!important;min-width:96px!important;max-width:100%!important;
  min-height:40px!important;padding:9px 15px!important;white-space:nowrap!important;
}
@media(max-width:650px){
 html body #modal:not(.hidden) > .panel{padding:16px!important}
 html body #modal:not(.hidden) > .panel > form#txForm > .actions{display:grid!important;grid-template-columns:1fr 1fr!important;}
 html body #modal:not(.hidden) > .panel > form#txForm > .actions button{width:100%!important;min-width:0!important;white-space:normal!important;}
}

/* The Record Payment menu is anchored to its trigger, not the viewport centre. */
html body #gcQuickPaymentMenu.gc-quick-payment-menu {
  position:fixed!important;left:auto!important;right:auto!important;top:auto!important;
  transform:none!important;z-index:100050!important;box-sizing:border-box!important;
  margin:0!important;overflow-x:hidden!important;overflow-y:auto!important;
  overscroll-behavior:contain!important;
}
html body #gcQuickPaymentMenu.gc-quick-payment-menu[hidden]{display:none!important}
html body #gcQuickPaymentMenu.gc-quick-payment-menu button {
  display:flex!important;width:100%!important;min-width:0!important;max-width:100%!important;
  white-space:normal!important;overflow-wrap:anywhere!important;
}

/* Give Monthly Performance the full report width so its six-month chart is
   readable; Performance by Section follows on its own full-width row. */
html[data-gc-device="laptop"] body #app #page-reports #gcReportAnalytics,
html[data-gc-device="tablet"] body #app #page-reports #gcReportAnalytics,
html[data-gc-device="mobile"] body #app #page-reports #gcReportAnalytics {
  display:grid!important;grid-template-columns:minmax(0,1fr)!important;
  grid-auto-flow:row!important;align-items:stretch!important;gap:14px!important;
  width:100%!important;max-width:100%!important;min-width:0!important;
}
html body #app #page-reports #gcReportAnalytics > .gc-report-trend-panel,
html body #app #page-reports #gcReportAnalytics > .gc-report-section-panel {
  grid-column:1/-1!important;width:100%!important;max-width:100%!important;min-width:0!important;
  box-sizing:border-box!important;
}
html body #app #page-reports #gcReportTrend.gc-report-trend {
  display:grid!important;grid-template-columns:repeat(6,minmax(0,1fr))!important;
  gap:clamp(8px,1.3vw,18px)!important;width:100%!important;min-width:0!important;
  min-height:190px!important;align-items:stretch!important;
}
html body #app #page-reports #gcReportTrend .gc-report-month {min-width:0!important;width:100%!important}
html body #app #page-reports #gcReportTrend .gc-report-bars {
  width:100%!important;height:145px!important;gap:clamp(5px,.9vw,12px)!important;
}
html body #app #page-reports #gcReportTrend .gc-report-bar {width:min(40px,42%)!important}
@media(max-width:650px){
 html body #app #page-reports #gcReportTrend.gc-report-trend {
   grid-template-columns:repeat(3,minmax(0,1fr))!important;gap:9px!important;min-height:0!important;
 }
 html body #app #page-reports #gcReportTrend .gc-report-bars {height:105px!important}
}
</style>





<style id="gc-v99-all-laptop-table-vertical-scroll">
/* V99: every long register table gets its own vertical scroll area on laptops.
   This intentionally overrides older laptop rules that set overflow-y:visible. */
html[data-gc-device="laptop"] body #app .page:not(.hidden) .tablewrap,
html[data-gc-device="laptop"] body #app .page:not(.hidden) .gc-term-table-scroll {
  max-height:min(58vh,440px)!important;
  min-height:0!important;
  height:auto!important;
  overflow-y:auto!important;
  scrollbar-width:thin!important;
  scrollbar-color:#526B84 #E4EBF3!important;
  scrollbar-gutter:stable!important;
  overscroll-behavior-y:contain!important;
  -webkit-overflow-scrolling:touch!important;
}
html[data-gc-device="laptop"] body #app .page:not(.hidden) .tablewrap::-webkit-scrollbar,
html[data-gc-device="laptop"] body #app .page:not(.hidden) .gc-term-table-scroll::-webkit-scrollbar {
  display:block!important;
  width:11px!important;
  height:9px!important;
}
html[data-gc-device="laptop"] body #app .page:not(.hidden) .tablewrap::-webkit-scrollbar-track,
html[data-gc-device="laptop"] body #app .page:not(.hidden) .gc-term-table-scroll::-webkit-scrollbar-track {
  background:#E4EBF3!important;
  border-radius:99px!important;
}
html[data-gc-device="laptop"] body #app .page:not(.hidden) .tablewrap::-webkit-scrollbar-thumb,
html[data-gc-device="laptop"] body #app .page:not(.hidden) .gc-term-table-scroll::-webkit-scrollbar-thumb {
  background:#526B84!important;
  border:2px solid #E4EBF3!important;
  border-radius:99px!important;
}
html[data-gc-device="laptop"] body #app .page:not(.hidden) .tablewrap > table > thead th,
html[data-gc-device="laptop"] body #app .page:not(.hidden) .gc-term-table-scroll > table > thead th {
  position:sticky!important;
  top:0!important;
  z-index:8!important;
}
</style>


<style id="gc-v116-table-sort-controls">
/* V116: clear, per-table sorting controls; local-only and non-destructive. */
.gc-table-sort-controls{display:flex;align-items:center;gap:8px;flex:0 1 auto;min-width:0;flex-wrap:wrap}
.gc-table-sort-control{display:flex!important;align-items:center!important;gap:6px!important;margin:0!important;color:#475569!important;font-size:10px!important;font-weight:900!important;letter-spacing:.045em!important;white-space:nowrap!important}
.gc-table-sort-control>span{display:inline-block!important}
.gc-table-tools .gc-table-sort-select{width:auto!important;min-width:135px!important;max-width:min(250px,100%)!important;min-height:36px!important;padding:7px 9px!important;border:1px solid #9CA3AF!important;border-radius:7px!important;background:#FFFFFF!important;color:#0F172A!important;font-size:12px!important;font-weight:650!important;box-shadow:none!important}
.gc-table-tools .gc-table-sort-select:disabled{opacity:.55!important;cursor:not-allowed!important}
.gc-table-sort-select:focus-visible{outline:3px solid #94A3B8!important;outline-offset:2px!important}
@media(max-width:650px){
 .gc-table-sort-controls{display:grid!important;grid-template-columns:minmax(0,1fr) minmax(0,1fr)!important;width:100%!important;gap:7px!important}
 .gc-table-sort-control{display:grid!important;grid-template-columns:1fr!important;align-items:stretch!important;gap:4px!important;min-width:0!important}
 .gc-table-tools .gc-table-sort-select{width:100%!important;min-width:0!important;max-width:100%!important;min-height:40px!important}
}
</style>




</body></html>`);
  popup.document.close();
  popup.focus();
  setTimeout(()=>{try{popup.print()}catch(_){}},300);
 }
 function updateReview(table,mark){
  const rows=selectedRows(table);if(!rows.length)return;const set=reviewSet(table);
  rows.forEach(row=>{const key=rowKey(row);if(mark)set.add(key);else set.delete(key)});persistReviews(table);const shell=table.closest('.gc-table-shell');ensureRowControls(table);updateBar(shell);notify(rows.length+' selected record(s) '+(mark?'marked as reviewed.':'unmarked as reviewed.'));
 }
 document.addEventListener('change',e=>{
  const rowSelect=e.target.closest('[data-gc-bulk-row-select]');
  if(rowSelect){const row=rowSelect.closest('tr'),shell=row?.closest('.gc-table-shell');if(row){row.dataset.gcBulkSelected=rowSelect.checked?'true':'false';row.classList.toggle('gc-bulk-row-selected',rowSelect.checked)}updateBar(shell);return}
  const all=e.target.closest('[data-gc-bulk-select-visible]');
  if(all){const shell=all.closest('.gc-table-shell'),table=shell?.querySelector('table[data-gc-table]');if(!table)return;rowsFor(table).filter(row=>!row.hidden).forEach(row=>{const box=row.querySelector('[data-gc-bulk-row-select]');if(box){box.checked=all.checked;row.dataset.gcBulkSelected=all.checked?'true':'false';row.classList.toggle('gc-bulk-row-selected',all.checked)}});updateBar(shell);return}
  if(e.target.matches('[data-gc-column-visible]')){const shell=e.target.closest('.gc-table-shell');setTimeout(()=>refreshShell(shell),0)}
 });
 document.addEventListener('input',e=>{const filter=e.target.closest('[data-gc-table-filter]');if(filter){const table=document.querySelector('[data-gc-table="'+CSS.escape(filter.dataset.gcTableFilter)+'"]');refreshShell(table?.closest('.gc-table-shell'))}});
 document.addEventListener('click',e=>{
  const button=e.target.closest('[data-gc-bulk-action]');if(!button)return;
  const shell=button.closest('.gc-table-shell'),table=shell?.querySelector('table[data-gc-table]');if(!table)return;
  const action=button.dataset.gcBulkAction;
  if(action==='export')exportSelected(table);
  else if(action==='print')printSelected(table);
  else if(action==='review')updateReview(table,true);
  else if(action==='unreview')updateReview(table,false);
  else if(action==='clear'){rowsFor(table).forEach(row=>{const box=row.querySelector('[data-gc-bulk-row-select]');if(box)box.checked=false;row.dataset.gcBulkSelected='false';row.classList.remove('gc-bulk-row-selected')});updateBar(shell)}
 });
 refreshAll();
 if(window.MutationObserver){const observer=new MutationObserver(records=>{for(const record of records){for(const node of record.addedNodes){if(node.nodeType===1){if(node.matches?.('.gc-table-shell'))refreshShell(node);else if(node.querySelector?.('.gc-table-shell'))refreshAll(node)}}}});observer.observe(app,{childList:true,subtree:true});}
})();
;
/* GC bundle script 23: gc-phase7-saved-views-js */
(function(){
 'use strict';
 if(window.gcPhase7SavedViewsInstalled)return;
 window.gcPhase7SavedViewsInstalled=true;
 const PREFIX='gc-table-saved-views-v1:';
 const app=document.getElementById('app')||document.body;
 const cleanLabel=th=>String(th?.textContent||'').replace(/[↕↑↓]/g,'').replace(/\s+/g,' ').trim()||'Details';
 function hash(text){let h=2166136261;for(let i=0;i<text.length;i++){h^=text.charCodeAt(i);h=Math.imul(h,16777619)}return(h>>>0).toString(36)}
 function accountScope(){try{if(typeof user!=='undefined'&&user?.id)return hash(String(user.id))}catch(_){}return 'browser'}
 function storageKey(table){
  const head=table.tHead?.rows?.[0];
  const columns=[...(head?.cells||[])].map((th,index)=>({index:Number(th.dataset.gcColOriginal??index),label:cleanLabel(th)})).sort((a,b)=>a.index-b.index).map(c=>c.label);
  const page=table.closest('.page')?.id||'workspace';
  let host=table.parentElement;while(host&&host!==document.body&&!host.id)host=host.parentElement;
  if(host===table||!host||host===document.body)host=null;
  const owner=host?.id||page;
  return PREFIX+hash(page+'|'+owner+'|'+columns.join('|'))+':'+accountScope();
 }
 function getViews(table){try{const data=JSON.parse(localStorage.getItem(storageKey(table))||'[]');return Array.isArray(data)?data.filter(v=>v&&typeof v.id==='string'&&typeof v.name==='string'&&typeof v.term==='string').slice(0,40):[]}catch(_){return[]}}
 function putViews(table,views){try{localStorage.setItem(storageKey(table),JSON.stringify(views.slice(0,40)));return true}catch(_){return false}}
 function activeLabel(shell){return shell.querySelector('[data-gc-saved-view-active]')}
 function setActive(shell,name){const badge=activeLabel(shell);if(!badge)return;if(name){badge.textContent='VIEW: '+name;badge.hidden=false}else{badge.textContent='CUSTOM FILTER';badge.hidden=false}}
 function refreshList(table,details){
  const list=details.querySelector('[data-gc-saved-view-list]');if(!list)return;
  list.replaceChildren();
  const views=getViews(table).sort((a,b)=>(b.updatedAt||b.createdAt||0)-(a.updatedAt||a.createdAt||0));
  if(!views.length){const empty=document.createElement('div');empty.className='gc-saved-view-empty';empty.textContent='No saved views yet. Name your current table search to save it.';list.appendChild(empty);return}
  const activeId=table.closest('.gc-table-shell')?.dataset.gcActiveSavedViewId||'';
  views.forEach(view=>{
   const entry=document.createElement('div');entry.className='gc-saved-view-entry'+(view.id===activeId?' is-active':'');
   const apply=document.createElement('button');apply.type='button';apply.className='gc-saved-view-apply';apply.dataset.gcSavedViewApply=view.id;apply.title='Apply this saved table search';
   const name=document.createElement('strong');name.textContent=view.name;
   const term=document.createElement('span');term.textContent=view.term.trim()?'Search: '+view.term:'All records';
   apply.append(name,term);
   const remove=document.createElement('button');remove.type='button';remove.className='gc-saved-view-delete';remove.dataset.gcSavedViewDelete=view.id;remove.textContent='×';remove.setAttribute('aria-label','Delete saved view '+view.name);remove.title='Delete saved view';
   entry.append(apply,remove);list.appendChild(entry);
  });
 }
 function initShell(shell){
  if(!shell||shell.dataset.gcSavedViewsReady==='true')return;
  const table=shell.querySelector('table[data-gc-table]');
  const filter=shell.querySelector('[data-gc-table-filter]');
  const tools=shell.querySelector('.gc-table-tools');
  if(!table||!filter||!tools)return;
  const details=document.createElement('details');details.className='gc-saved-views';details.dataset.gcSavedViews='';
  const summary=document.createElement('summary');summary.textContent='Saved views';summary.setAttribute('aria-label','Open saved table views');
  const panel=document.createElement('div');panel.className='gc-saved-views-panel';panel.setAttribute('aria-label','Saved table views');
  const head=document.createElement('div');head.className='gc-saved-views-head';const title=document.createElement('strong');title.textContent='SAVED TABLE VIEWS';head.appendChild(title);
  const hint=document.createElement('p');hint.className='gc-saved-views-hint';hint.textContent='Save the current table search under a name, then reopen it later. Views are stored in this browser and do not change financial records.';
  const form=document.createElement('form');form.className='gc-saved-view-save';form.dataset.gcSavedViewForm='';
  const name=document.createElement('input');name.type='text';name.name='viewName';name.maxLength=48;name.placeholder='Name this view (e.g. Unpaid rent)';name.autocomplete='off';name.setAttribute('aria-label','Name this saved view');
  const save=document.createElement('button');save.type='submit';save.textContent='Save view';form.append(name,save);
  const list=document.createElement('div');list.className='gc-saved-view-list';list.dataset.gcSavedViewList='';
  const status=document.createElement('div');status.className='gc-saved-view-status';status.dataset.gcSavedViewStatus='';status.setAttribute('role','status');status.setAttribute('aria-live','polite');
  panel.append(head,hint,form,list,status);details.append(summary,panel);tools.appendChild(details);
  const badge=document.createElement('span');badge.className='gc-saved-view-active';badge.dataset.gcSavedViewActive='';badge.hidden=true;const count=tools.querySelector('.gc-table-count');if(count)count.insertAdjacentElement('afterend',badge);else tools.appendChild(badge);
  details.addEventListener('toggle',()=>{if(details.open){refreshList(table,details);name.focus()}});
  shell.dataset.gcSavedViewsReady='true';
  refreshList(table,details);
 }
 function initAll(root=document){root.querySelectorAll?.('.gc-table-shell').forEach(initShell)}
 function status(shell,message){const el=shell.querySelector('[data-gc-saved-view-status]');if(el)el.textContent=message}
 function applyView(shell,table,view){
  const filter=shell.querySelector('[data-gc-table-filter]');if(!filter)return;
  shell.dataset.gcApplyingSavedView='true';filter.value=view.term;table.dispatchEvent(new Event('gc:saved-view-apply'));
  filter.dispatchEvent(new Event('input',{bubbles:true}));shell.dataset.gcActiveSavedViewId=view.id;setActive(shell,view.name);shell.dataset.gcApplyingSavedView='false';
  const details=shell.querySelector('[data-gc-saved-views]');if(details)refreshList(table,details);
  status(shell,'Applied “'+view.name+'”.');
 }
 document.addEventListener('submit',e=>{
  const form=e.target.closest('[data-gc-saved-view-form]');if(!form)return;e.preventDefault();
  const shell=form.closest('.gc-table-shell'),table=shell?.querySelector('table[data-gc-table]'),filter=shell?.querySelector('[data-gc-table-filter]'),input=form.querySelector('input[name="viewName"]');if(!shell||!table||!filter||!input)return;
  const name=input.value.trim();if(!name){status(shell,'Enter a name for this view.');input.focus();return}
  const views=getViews(table),existing=views.find(v=>v.name.toLocaleLowerCase()===name.toLocaleLowerCase()),now=Date.now(),term=filter.value.trim();
  if(existing){existing.term=term;existing.updatedAt=now;putViews(table,views);shell.dataset.gcActiveSavedViewId=existing.id;setActive(shell,existing.name);status(shell,'Updated “'+existing.name+'”.')}
  else{if(views.length>=40){status(shell,'This table already has 40 saved views. Delete one before saving another.');return}const view={id:'view-'+now.toString(36)+'-'+Math.random().toString(36).slice(2,7),name,term,createdAt:now,updatedAt:now};views.push(view);if(!putViews(table,views)){status(shell,'Could not save this view. Check browser storage settings.');return}shell.dataset.gcActiveSavedViewId=view.id;setActive(shell,view.name);status(shell,'Saved “'+view.name+'”.')}
  input.value='';refreshList(table,shell.querySelector('[data-gc-saved-views]'));
 });
 document.addEventListener('click',e=>{
  const apply=e.target.closest('[data-gc-saved-view-apply]');
  if(apply){const shell=apply.closest('.gc-table-shell'),table=shell?.querySelector('table[data-gc-table]');if(!table)return;const view=getViews(table).find(v=>v.id===apply.dataset.gcSavedViewApply);if(view)applyView(shell,table,view);return}
  const remove=e.target.closest('[data-gc-saved-view-delete]');
  if(remove){const shell=remove.closest('.gc-table-shell'),table=shell?.querySelector('table[data-gc-table]');if(!table)return;const views=getViews(table),view=views.find(v=>v.id===remove.dataset.gcSavedViewDelete);if(!view)return;if(!window.confirm('Delete the saved view “'+view.name+'”?'))return;putViews(table,views.filter(v=>v.id!==view.id));if(shell.dataset.gcActiveSavedViewId===view.id){shell.dataset.gcActiveSavedViewId='';setActive(shell,'')}refreshList(table,shell.querySelector('[data-gc-saved-views]'));status(shell,'Deleted “'+view.name+'”.');return}
 });
 document.addEventListener('input',e=>{
  const filter=e.target.closest('[data-gc-table-filter]');if(!filter)return;
  const shell=filter.closest('.gc-table-shell');if(!shell||shell.dataset.gcApplyingSavedView==='true')return;
  shell.dataset.gcActiveSavedViewId='';setActive(shell,'');
 });
 initAll(app);
 if(window.MutationObserver){const observer=new MutationObserver(records=>{for(const record of records){for(const node of record.addedNodes){if(node.nodeType===1){if(node.matches?.('.gc-table-shell'))initShell(node);else if(node.querySelector?.('.gc-table-shell'))initAll(node)}}}});observer.observe(app,{childList:true,subtree:true});}
})();
;
/* GC bundle script 24: gc-phase8-floating-totals-js */
(function(){
 'use strict';
 if(window.gcPhase8FloatingTotalsInstalled)return;
 window.gcPhase8FloatingTotalsInstalled=true;
 const app=document.getElementById('app')||document.body;
 const EXCLUDE=/\b(date|day|time|period|year|month|id|code|reference|ref|phone|contact|due day|quantity|qty|count|number|status|rate|percentage|percent|type|method|term|grade|class)\b/i;
 const MONEY=/\b(amount|balance|rent|fees?|paid|outstanding|total|income|expenses?|cost|price|salary|wage|pay|gross|net|allowance|deduction|commission|charge|debit|credit|value)\b/i;
 const cleanLabel=th=>String(th?.textContent||'').replace(/[↕↑↓]/g,'').replace(/\s+/g,' ').trim()||'Details';
 function visibleCell(cell){return !!cell&&!cell.hidden&&getComputedStyle(cell).display!=='none'}
 function originalIndex(cell,index){const n=Number(cell?.dataset?.gcColOriginal);return cell?.dataset?.gcColOriginal!==undefined&&Number.isFinite(n)?n:index}
 function numericText(cell){
  const clone=cell.cloneNode(true);
  clone.querySelectorAll('.gc-bulk-cell-control,.gc-bulk-review-badge,.gc-col-resizer,.gc-sort-indicator,button,input,select,textarea').forEach(el=>el.remove());
  return String(clone.textContent||'').replace(/\s+/g,' ').trim();
 }
 function parseAmount(value){
  let text=String(value??'').trim();if(!text)return null;
  text=text.replace(/[−–—]/g,'-').replace(/[\u00a0\u202f]/g,' ');
  let negative=false;
  if(/^\(.*\)$/.test(text)){negative=true;text=text.slice(1,-1)}
  text=text.replace(/\b(?:ZMW|USD|GBP|EUR)\b/gi,'').replace(/[$£€]/g,'').replace(/[\s,]/g,'');
  if(text.startsWith('+'))text=text.slice(1);
  if(text.startsWith('-')){negative=!negative;text=text.slice(1)}
  if(/^K/i.test(text))text=text.slice(1);
  if(!/^\d+(?:\.\d+)?$/.test(text))return null;
  const number=Number(text);return Number.isFinite(number)?(negative?-number:number):null;
 }
 function formatMoney(value){
  try{return new Intl.NumberFormat('en-ZM',{style:'currency',currency:'ZMW',minimumFractionDigits:0,maximumFractionDigits:0}).format(value)}
  catch(_){return 'ZMW '+new Intl.NumberFormat('en-ZM',{maximumFractionDigits:0}).format(Number(value)||0)}
 }
 function tableColumns(table){
  const header=table.tHead?.rows?.[0];if(!header)return[];
  return [...header.cells].map((th,index)=>({th,index,original:originalIndex(th,index),label:cleanLabel(th)}));
 }
 function buildMetrics(table){
  const allColumns=tableColumns(table);
  const candidates=allColumns.filter(c=>!/^actions?$/i.test(c.label)&&!EXCLUDE.test(c.label)&&MONEY.test(c.label));
  const visibleRows=[...(table.tBodies[0]?.rows||[])].filter(row=>!row.classList.contains('gc-empty-row')&&!row.hidden&&getComputedStyle(row).display!=='none');
  const available=candidates.filter(c=>visibleCell(c.th));
  const metrics=[];
  available.forEach(column=>{
   let sum=0,count=0;
   visibleRows.forEach(row=>{
    const cell=[...row.cells].find((td,index)=>originalIndex(td,index)===column.original);
    if(!visibleCell(cell))return;
    const parsed=parseAmount(numericText(cell));if(parsed===null)return;
    sum+=parsed;count++;
   });
   if(count)metrics.push({label:column.label,value:sum,count});
  });
  return{visibleCount:visibleRows.length,totalCount:[...(table.tBodies[0]?.rows||[])].filter(r=>!r.classList.contains('gc-empty-row')).length,metrics,hasCandidates:candidates.length,visibleCandidateCount:available.length};
 }
 function updateSummary(shell){
  const table=shell?.querySelector('table[data-gc-table]'),bar=shell?.querySelector('[data-gc-table-summary]');
  if(!table||!bar)return;
  const data=buildMetrics(table);
  bar.replaceChildren();
  const caption=document.createElement('span');caption.className='gc-table-summary-caption';caption.textContent='VISIBLE TOTALS';bar.appendChild(caption);
  const count=document.createElement('span');count.className='gc-table-summary-count';count.textContent=data.visibleCount+' of '+data.totalCount+' records';bar.appendChild(count);
  const items=document.createElement('div');items.className='gc-table-summary-items';
  data.metrics.forEach(metric=>{
   const item=document.createElement('span');item.className='gc-table-summary-item';
   const label=document.createElement('span');label.textContent=metric.label;
   label.title=metric.label;
   const value=document.createElement('strong');value.textContent=formatMoney(metric.value);value.title=metric.count+' numeric value(s) included';
   item.append(label,value);items.appendChild(item);
  });
  if(data.hasCandidates&&!data.visibleCandidateCount){const note=document.createElement('span');note.className='gc-table-summary-note';note.textContent='Show a financial column to view its total.';items.appendChild(note)}
  else if(data.visibleCandidateCount&&!data.metrics.length){const note=document.createElement('span');note.className='gc-table-summary-note';note.textContent='No numeric amounts in the visible records.';items.appendChild(note)}
  else if(!data.hasCandidates){bar.hidden=true;shell.classList.remove('gc-has-floating-summary');return}
  bar.appendChild(items);bar.hidden=false;shell.classList.add('gc-has-floating-summary');
 }
 function initShell(shell){
  if(!shell||shell.dataset.gcFloatingTotalsReady==='true')return;
  const table=shell.querySelector('table[data-gc-table]'),wrap=shell.querySelector('.tablewrap');
  if(!table||!wrap||!table.tHead?.rows?.[0])return;
  const count=[...(table.tBodies[0]?.rows||[])].filter(r=>!r.classList.contains('gc-empty-row')).length;
  if(count>=8)wrap.classList.add('gc-long-table');
  let bar=wrap.querySelector('[data-gc-table-summary]');
  if(!bar){bar=document.createElement('div');bar.className='gc-table-summary';bar.dataset.gcTableSummary='';bar.setAttribute('role','status');bar.setAttribute('aria-label','Totals for visible table records');bar.setAttribute('aria-live','polite');wrap.appendChild(bar)}
  shell.dataset.gcFloatingTotalsReady='true';
  updateSummary(shell);
 }
 function initAll(root=document){root.querySelectorAll?.('.gc-table-shell').forEach(initShell)}
 function refreshFrom(target){const shell=target?.closest?.('.gc-table-shell');if(shell)updateSummary(shell)}
 document.addEventListener('input',e=>{if(e.target.closest('[data-gc-table-filter]'))refreshFrom(e.target)});
 document.addEventListener('change',e=>{if(e.target.matches('[data-gc-column-visible]')){const shell=e.target.closest('.gc-table-shell');setTimeout(()=>updateSummary(shell),0)}});
 document.addEventListener('click',e=>{if(e.target.closest('[data-gc-sort-col]')){const table=e.target.closest('table[data-gc-table]');setTimeout(()=>refreshFrom(table),0)}});
 document.addEventListener('change',e=>{if(e.target.closest('[data-gc-bulk-row-select],[data-gc-bulk-select-visible]'))refreshFrom(e.target)});
 initAll(app);
 if(window.MutationObserver){
  let pending=false;
  const pendingShells=new Set();
  const pendingSummaries=new Set();
  const observer=new MutationObserver(records=>{
   for(const record of records){
    if(record.target?.closest?.('[data-gc-table-summary]'))continue;
    if(record.type==='childList'){
     for(const node of record.addedNodes){
      if(node.nodeType!==1)continue;
      if(node.matches?.('.gc-table-shell'))pendingShells.add(node);
      else if(!node.closest?.('.gc-table-shell'))node.querySelectorAll?.('.gc-table-shell').forEach(shell=>pendingShells.add(shell));
     }
     const target=record.target;
     if(target?.matches?.('tbody')){
      const rowChanged=[...record.addedNodes,...record.removedNodes].some(node=>node.nodeType===1&&(node.matches?.('tr')||node.querySelector?.('tr')));
      if(rowChanged){const shell=target.closest('.gc-table-shell');if(shell)pendingSummaries.add(shell)}
     }
    }else if(record.type==='attributes'&&record.target.matches?.('td,th,tr')){
     const shell=record.target.closest('.gc-table-shell');if(shell)pendingSummaries.add(shell);
    }
   }
   if((pendingShells.size||pendingSummaries.size)&&!pending){
    pending=true;requestAnimationFrame(()=>{
     pending=false;
     const shells=[...pendingShells],summaries=[...pendingSummaries];
     pendingShells.clear();pendingSummaries.clear();
     shells.forEach(initShell);summaries.forEach(updateSummary);
    });
   }
  });
  observer.observe(app,{childList:true,subtree:true,attributes:true,attributeFilter:['hidden','style']});
 }
})();
;
/* GC bundle script 25: gc-phase9-split-screen-workspace-js */
(function(){
 'use strict';
 if(window.gcPhase9SplitScreenWorkspaceInstalled)return;
 window.gcPhase9SplitScreenWorkspaceInstalled=true;
 const app=document.getElementById('app')||document.body;
 let lastTrigger=null;
 const ACTION_LABEL=/^actions?$/i;
 function originalIndex(cell,index){const raw=cell?.dataset?.gcColOriginal;if(raw===undefined||raw==='')return index;const n=Number(raw);return Number.isFinite(n)?n:index}
 function labelOf(cell,index){
  const clone=cell?.cloneNode(true);if(!clone)return 'Details';
  clone.querySelectorAll('.gc-sort-indicator,.gc-col-resizer,[data-gc-column-settings],.gc-column-settings').forEach(el=>el.remove());
  return String(clone.textContent||'').replace(/[↕↑↓]/g,'').replace(/\s+/g,' ').trim()||'Column '+(index+1);
 }
 function tableColumns(table){
  const cells=[...(table.tHead?.rows?.[0]?.cells||[])];
  return cells.map((th,index)=>({index:originalIndex(th,index),label:labelOf(th,index),hidden:(th.hidden||getComputedStyle(th).display==='none')&&th.dataset.gcCompactHidden!=='true'})).sort((a,b)=>a.index-b.index);
 }
 function rowCellMap(table,row){
  const cells=[...(row?.cells||[])];
  return cells.map((cell,index)=>({index:originalIndex(cell,index),cell}));
 }
 function valueOf(cell){
  if(!cell)return '';
  const select=cell.querySelector('select');
  if(select){const selected=[...select.selectedOptions].map(option=>option.textContent.trim()).filter(Boolean);if(selected.length)return selected.join(', ')}
  const controls=[...cell.querySelectorAll('input:not([type="checkbox"]):not([type="radio"]),textarea')];
  const controlValues=controls.map(control=>String(control.value??'').trim()).filter(value=>value!=='');
  if(controlValues.length)return controlValues.join(' · ');
  const clone=cell.cloneNode(true);
  clone.querySelectorAll('.gc-bulk-cell-control,.gc-bulk-review-badge,.gc-row-detail-trigger,.gc-col-resizer,.gc-sort-indicator,button,input,select,textarea,[data-gc-compact-hidden="true"]').forEach(el=>el.remove());
  const text=String(clone.textContent||'').replace(/\s+/g,' ').trim();
  if(text)return text;
  const semantic=clone.querySelector('[title],[aria-label]');
  return semantic?.getAttribute('title')||semantic?.getAttribute('aria-label')||'';
 }
 function appendDetailField(list,label,value){
  if(value===undefined||value===null||String(value).trim()===''||String(value).trim()==='—')return false;
  const field=document.createElement('div');field.className='gc-record-detail-field';
  const term=document.createElement('dt');term.textContent=String(label||'DETAIL').toUpperCase();
  const description=document.createElement('dd');description.textContent=String(value);
  field.append(term,description);list.appendChild(field);return true;
 }
 function appendDetailSection(body,title,fields){
  const section=document.createElement('section');section.className='gc-record-detail-section';
  const heading=document.createElement('h4');heading.className='gc-record-detail-section-title';heading.textContent=String(title||'DETAILS').toUpperCase();section.appendChild(heading);
  const list=document.createElement('dl');list.className='gc-record-detail-list';
  let count=0;fields.forEach(([label,value])=>{if(appendDetailField(list,label,value))count++});
  if(!count)return false;
  section.appendChild(list);body.appendChild(section);return true;
 }
 function pupilRecordForRow(row,identity){
  let id=identity?.table==='pupils'?identity.id:null;
  if(!id){
   for(const node of row.querySelectorAll('[onclick]')){
    const raw=node.getAttribute('onclick')||'';
    const match=raw.match(/(?:window\.)?(?:editPupil|deletePupil)\s*\(\s*['\"]([^'\"]+)['\"]/);
    if(match){id=match[1];break}
   }
  }
  if(id===null||id===undefined)return null;
  const records=typeof pupils!=='undefined'&&Array.isArray(pupils)?pupils:[];
  return records.find(record=>String(record.id)===String(id))||null;
 }
 function pupilMoney(value){
  const amount=Number(value||0);if(!Number.isFinite(amount))return 'Not available';
  try{return typeof money==='function'?money(amount):'ZMW '+new Intl.NumberFormat('en-ZM',{maximumFractionDigits:0}).format(amount)}catch(_){return 'ZMW '+new Intl.NumberFormat('en-ZM',{maximumFractionDigits:0}).format(amount)}
 }
 function renderPupilRecordDetails(body,pupil,columns){
  const visible=label=>columns.some(column=>String(column.label||'').trim().toUpperCase()===label);
  const shownName=String(pupil.full_name||'Selected pupil');
  const profileFields=[];
  if(visible('PUPIL / CLASS'))profileFields.push(['PUPIL NAME',shownName],['CLASS / GRADE',pupil.class_name||'—']);
  if(visible('TYPE / REQUIREMENTS'))profileFields.push(['PUPIL TYPE',pupil.pupil_type||'NOT NEW']);
  let rendered=appendDetailSection(body,'PUPIL INFORMATION',profileFields);

  if(visible('FEE POSITION')){
   const feeRows=typeof gradeFees!=='undefined'&&Array.isArray(gradeFees)?gradeFees:[];
   const gradeFee=feeRows.find(item=>String(item.grade_name||'').trim().toLowerCase()===String(pupil.class_name||'').trim().toLowerCase());
   const schoolFeeSummary=typeof window.gcGetSchoolFeeArrearsForPupil==='function'?window.gcGetSchoolFeeArrearsForPupil(pupil):null;
   const paid=Number(schoolFeeSummary?.paid??pupil.amount_paid??0);
   const formFee=typeof gcPupilFormFeeFromRow==='function'?gcPupilFormFeeFromRow(pupil):0;
   const requirementFees=typeof gcPupilRequirementFeesFromRow==='function'?gcPupilRequirementFeesFromRow(pupil):0;
   const totalReceived=paid+formFee+requirementFees;
   const fee=gradeFee?Number(schoolFeeSummary?.fee??gradeFee.fee_amount??0):null;
   const balance=fee===null?null:Number(schoolFeeSummary?.balance??Math.max(0,fee-paid));
   const feeFields=[
    ['FULL TUITION FEES',gradeFee?pupilMoney(fee):'Not set for this class'],
    ['TUITION FEES PAID',pupilMoney(paid)],
    ['FORM FEE RECEIVED (SEPARATE)',pupilMoney(formFee)],
    ['REQUIREMENT PAYMENTS (SEPARATE)',pupilMoney(requirementFees)],
    ['TOTAL AMOUNT RECEIVED',pupilMoney(totalReceived)],
    ['OUTSTANDING TUITION BALANCE',balance===null?'Unavailable until fees are set':pupilMoney(balance)],
    ['PAYMENT STATUS',pupil.payment_status||'—'],
    ['METHOD OF PAYMENT',pupil.payment_method||'—']
   ];
   rendered=appendDetailSection(body,'SCHOOL FEE POSITION',feeFields)||rendered;
  }

  if(visible('CONTACT / SCHOOL TERM')){
   const termInfo=typeof gcPupilTermInfo==='function'?gcPupilTermInfo(pupil):null;
   const termLabel=termInfo?.term||(typeof gcSchoolTermDisplay==='function'?gcSchoolTermDisplay(pupil.term):pupil.term||'—');
   const enrollment=String(pupil.enrollment_date||pupil.created_at||'').slice(0,10);
   const year=termInfo?.year||pupil.school_year||'';
   rendered=appendDetailSection(body,'ENROLMENT & REGISTER CONTACT',[
    ['DATE ENROLLED',enrollment],['SCHOOL TERM',termLabel],['SCHOOL YEAR',year],['GUARDIAN PHONE',pupil.guardian_phone]
   ])||rendered;
  }

  const optionalProfile=[
   ['ADMISSION NUMBER',pupil.admission_number],
   ['DATE OF BIRTH',pupil.date_of_birth],
   ['GUARDIAN FULL NAME',pupil.guardian_name],
   ['GUARDIAN EMAIL',pupil.guardian_email],
   ['HOME ADDRESS',pupil.home_address],
   ['EMERGENCY CONTACT NAME',pupil.emergency_contact_name],
   ['EMERGENCY CONTACT PHONE',pupil.emergency_contact_phone]
  ];
  rendered=appendDetailSection(body,'ADDITIONAL PUPIL PROFILE',optionalProfile)||rendered;

  if(visible('TYPE / REQUIREMENTS')&&['NEW','NEWCOMER'].includes(String(pupil.pupil_type||'').trim().toUpperCase())){
   const required=typeof newcomerRequirements!=='undefined'&&Array.isArray(newcomerRequirements)?newcomerRequirements:['School fees in full','Ream of paper','Uniform','Form','Two big tissue','Soap'];
   const received=new Set(Array.isArray(pupil.requirements_checklist)?pupil.requirements_checklist:[]);
   const section=document.createElement('section');section.className='gc-record-detail-section';
   const heading=document.createElement('h4');heading.className='gc-record-detail-section-title';heading.textContent='NEWCOMER REQUIREMENTS';section.appendChild(heading);
   const list=document.createElement('ul');list.className='gc-record-detail-requirements';
   required.forEach(name=>{
    const item=document.createElement('li');item.className='gc-record-detail-requirement';
    const paidInstead=typeof gcPupilRequirementAmount==='function'?gcPupilRequirementAmount(pupil,name):0;const done=received.has(name)||paidInstead>0;
    const status=document.createElement('span');status.className='gc-record-detail-requirement-status';status.textContent=received.has(name)?'RECEIVED':paidInstead>0?'PAID INSTEAD · '+pupilMoney(paidInstead):'PENDING';
    const label=document.createElement('span');label.className='gc-record-detail-requirement-name';label.textContent=name;
    item.append(status,label);list.appendChild(item);
   });
   // Preserve any saved requirement values added outside the standard checklist.
   [...received].filter(name=>!required.includes(name)).forEach(name=>{
    const item=document.createElement('li');item.className='gc-record-detail-requirement';
    const status=document.createElement('span');status.className='gc-record-detail-requirement-status';status.textContent='RECEIVED';
    const label=document.createElement('span');label.className='gc-record-detail-requirement-name';label.textContent=String(name);
    item.append(status,label);list.appendChild(item);
   });
   section.appendChild(list);body.appendChild(section);rendered=true;
  }

  const welfare=String(pupil.welfare_notes||'').trim();
  if(welfare){
   if(typeof userRole!=='undefined'&&userRole==='administrator'){
    rendered=appendDetailSection(body,'RESTRICTED WELFARE NOTES',[['MEDICAL / WELFARE NOTES',welfare]])||rendered;
   }else{
    const note=document.createElement('p');note.className='gc-record-detail-restricted';note.textContent='Medical / welfare notes are restricted to administrator accounts.';body.appendChild(note);rendered=true;
   }
  }
  return rendered;
 }
 function pageName(table){
  const page=table.closest('.page');
  return page?.querySelector(':scope > .head h2,:scope > .head h3,:scope > h2')?.textContent?.trim()||document.getElementById('pageTitle')?.textContent?.trim()||'Business records';
 }
 function firstTitle(columns,values){
  const meaningful=columns.filter(column=>!ACTION_LABEL.test(column.label)&&values[column.index]);
  const preferred=meaningful.find(column=>/name|tenant|pupil|worker|employee|supplier|property|building|product|description|account|category|asset|item|person/i.test(column.label));
  const primary=preferred||meaningful[0];
  return primary?values[primary.index]:'Selected record';
 }
 const GC_HISTORY_TABLE_BY_ACTION={
  delTx:'transactions',editRentalUnit:'rental_units',delTenant:'rental_units',openRentPayment:'rental_units',delRentPayment:'rental_payments',
  viewPayablePayments:'trade_payables',recordPayablePayment:'trade_payables',editSupplier:'suppliers',deleteSupplier:'suppliers',deleteGradeFee:'school_grade_fees',deletePupil:'pupils',editPupil:'pupils',deletePayrollRecord:'payroll_records',editPayrollRecord:'payroll_records',togglePayrollStatus:'payroll_records',
  editWorker:'workers',deleteWorker:'workers',gcEditProduct:'gc_shop_products',gcDeleteProduct:'gc_shop_products',gcAdjustStock:'gc_shop_products',
  gcCancelSale:'gc_shop_sales',gcPrintReceipt:'gc_shop_sales',gcEditTeacherReturn:'gc_teacher_napsa_returns',gcDeleteTeacherReturn:'gc_teacher_napsa_returns',
  gcDeleteTransfer:'gc_transfers',gcDeleteFixedAsset:'gc_fixed_assets',gcExpenseStatus:'gc_expense_management',gcExpenseOpenFile:'gc_expense_management',
  gcPayrollRepay:'gc_payroll_advances'
 };
 const GC_HISTORY_TABLE_BY_HOST={
  allTx:'transactions',shopTx:'transactions',tenantRows:'rental_units',rentSchedule:'rental_units',rentPaymentRows:'rental_payments',
  supplierRows:'suppliers',payableRows:'trade_payables',payableAgingRows:'trade_payables',pupilRows:'pupils',
  testPaymentRows:'test_payments',workerRows:'workers',payrollRows:'payroll_records',gcStockRows:'gc_shop_products',gcSalesRows:'gc_shop_sales',
  gcCustomerRows:'gc_shop_customers',gcMovementRows:'gc_shop_movements',gcTransferRows:'gc_transfers',transferRows:'transactions',
  gcExpRows:'gc_expense_management',gcPettyRows:'gc_petty_cash',gcBudgetRows:'gc_expense_budgets',schoolExpenseRows:'gc_expense_management',
  gcAdvanceRows:'gc_payroll_advances',gcFixedAssetRows:'gc_fixed_assets',gcTeacherReturnRows:'gc_teacher_napsa_returns',gradeFeeRows:'school_grade_fees',reportRows:'transactions'
 };
 function gcHistoryIdentity(table,row){
  const actionNodes=[...row.querySelectorAll('[onclick]')];let fallbackId=null,sourceTable=null;
  for(const node of actionNodes){
   const raw=node.getAttribute('onclick')||'';
   const match=raw.match(/^\s*([A-Za-z_$][\w$]*)\s*\(\s*(?:['"]([^'"]+)['"]|(-?\d+))/);
   if(!match)continue;
   const action=match[1],id=match[2]??match[3];
   if(!fallbackId)fallbackId=id;
   if(GC_HISTORY_TABLE_BY_ACTION[action]){sourceTable=GC_HISTORY_TABLE_BY_ACTION[action];fallbackId=id;break}
  }
  let host=table.closest('.gc-table-shell')?.parentElement,hostId='';
  while(host&&host!==document.body){if(host.id&&GC_HISTORY_TABLE_BY_HOST[host.id]){hostId=host.id;break}host=host.parentElement}
  sourceTable=sourceTable||GC_HISTORY_TABLE_BY_HOST[hostId]||'';
  // Action-free transaction tables (for example Shop Transactions and Reports)
  // can be resolved only when their visible values identify exactly one saved row.
  if(sourceTable==='transactions'&&fallbackId===null){
   try{
    const cols=tableColumns(table),mapped=rowCellMap(table,row);
    const read=pattern=>{const column=cols.find(c=>pattern.test(c.label));return column?valueOf(mapped.find(x=>x.index===column.index)?.cell):''};
    const date=read(/^date$/i),area=read(/^area$/i),description=read(/^description$/i),type=read(/^type$/i),amountText=read(/^amount/i);
    const shownAmount=Number(String(amountText).replace(/[^0-9.]/g,''));
    const sourceRows=typeof transactions!=='undefined'&&Array.isArray(transactions)?transactions:[];
    if(date&&type&&Number.isFinite(shownAmount)){
     const matches=sourceRows.filter(record=>String(record.date||'')===date&&String(record.area||'Other')===area&&String(record.type||'')===type&&Math.abs(Number(record.amount||0)-shownAmount)<0.005&&description.startsWith(String(record.description||record.category||'Transaction')));
     if(matches.length===1)fallbackId=String(matches[0].id);
    }
   }catch(_){/* Ambiguous display rows intentionally remain without record history. */}
  }
  if(fallbackId===null&&hostId==='testPaymentRows'){
   try{
    const cols=tableColumns(table),mapped=rowCellMap(table,row);
    const read=pattern=>{const column=cols.find(c=>pattern.test(c.label));return column?valueOf(mapped.find(x=>x.index===column.index)?.cell):''};
    const date=read(/^date$/i),pupilName=read(/^pupil$/i),className=read(/^class$/i),amount=Number(read(/^amount/i).replace(/[^0-9.]/g,'')),method=read(/^method/i),status=read(/^status$/i),testName=read(/^test$/i);
    if(date&&pupilName&&Number.isFinite(amount)){
     const matches=(Array.isArray(testPayments)?testPayments:[]).filter(record=>{const pupil=(Array.isArray(pupils)?pupils:[]).find(item=>String(item.id)===String(record.pupil_id)),test=(Array.isArray(schoolTests)?schoolTests:[]).find(item=>String(item.id)===String(record.test_id));return String(record.payment_date||'')===date&&String(pupil?.full_name||`Pupil #${record.pupil_id}`)===pupilName&&String(pupil?.class_name||'')===className&&String(test?.test_name||`Test #${record.test_id}`)===testName&&Math.abs(Number(record.amount||0)-amount)<0.005&&String(record.payment_method||'')===method&&String(record.payment_status||'Paid')===status;});
     if(matches.length===1)fallbackId=String(matches[0].id);
    }
   }catch(_){/* Only exact, unique display-to-record matches are linked. */}
  }
  if(!sourceTable||fallbackId===null)return null;
  return {table:sourceTable,id:String(fallbackId),host:hostId};
 }
 function gcHistoryValue(value){
  if(value===undefined)return '—';if(value===null)return '—';
  if(typeof value==='object')return JSON.stringify(value);
  return String(value);
 }
 function gcHistoryAction(action){return ({INSERT:'CREATED',UPDATE:'UPDATED',DELETE:'DELETED'})[String(action||'').toUpperCase()]||String(action||'ACTIVITY').toUpperCase()}
 function gcRenderRecordHistory(target,events){
  target.replaceChildren();
  if(!events.length){const empty=document.createElement('p');empty.className='gc-record-history-empty';empty.textContent='No history events have been recorded for this record since Phase 12 tracking was enabled. Earlier changes are not reconstructed.';target.appendChild(empty);return}
  events.forEach(event=>{
   const item=document.createElement('article');item.className='gc-record-history-item';
   const top=document.createElement('div');top.className='gc-record-history-top';
   const action=document.createElement('span');action.className='gc-record-history-action gc-record-history-'+String(event.action||'').toLowerCase();action.textContent=gcHistoryAction(event.action);
   const date=document.createElement('time');date.className='gc-record-history-date';const d=new Date(event.changed_at);date.dateTime=Number.isNaN(d.getTime())?'':d.toISOString();date.textContent=Number.isNaN(d.getTime())?String(event.changed_at||'Date unavailable'):d.toLocaleString();top.append(action,date);item.appendChild(top);
   const who=document.createElement('p');who.className='gc-record-history-who';who.textContent='By '+(event.actor_label||event.changed_by||'Unknown account');item.appendChild(who);
   const oldData=event.old_values&&typeof event.old_values==='object'?event.old_values:{};const newData=event.new_values&&typeof event.new_values==='object'?event.new_values:{};
   let keys=Array.isArray(event.changed_columns)?event.changed_columns:[];if(!keys.length)keys=[...new Set([...Object.keys(oldData),...Object.keys(newData)])].filter(k=>JSON.stringify(oldData[k])!==JSON.stringify(newData[k]));
   keys=keys.filter(k=>!['id','user_id','password','password_hash','user_password','access_token','refresh_token','token','secret','api_key','api_secret','service_role_key','private_key','pin','pin_code','security_answer','bank_account','bank_account_number','account_number','nrc','nrc_number','national_id','id_number'].includes(String(k).toLowerCase()));
   if(keys.length){const details=document.createElement('details');details.className='gc-record-history-values';const summary=document.createElement('summary');summary.textContent='View changed values ('+keys.length+')';details.appendChild(summary);const list=document.createElement('dl');keys.slice(0,16).forEach(key=>{const group=document.createElement('div');group.className='gc-record-history-value';const term=document.createElement('dt');term.textContent=key.replace(/_/g,' ');const before=document.createElement('dd');before.textContent='Before: '+gcHistoryValue(oldData[key]);const after=document.createElement('dd');after.textContent='After: '+gcHistoryValue(newData[key]);group.append(term,before,after);list.appendChild(group)});details.appendChild(list);item.appendChild(details)}
   target.appendChild(item);
  });
 }
 function gcAttachRecordHistory(body,table,row){
  const identity=gcHistoryIdentity(table,row);const section=document.createElement('section');section.className='gc-record-history';
  const header=document.createElement('div');header.className='gc-record-history-header';const title=document.createElement('h4');title.textContent='RECORD HISTORY';header.appendChild(title);
  const content=document.createElement('div');content.className='gc-record-history-content';content.dataset.gcHistoryContent='';
  if(!identity){const note=document.createElement('p');note.className='gc-record-history-empty';note.textContent='History is not available for this calculated summary row because it is not linked to one saved database record.';content.appendChild(note);section.append(header,content);body.appendChild(section);return}
  const button=document.createElement('button');button.type='button';button.className='gc-record-history-load';button.textContent='LOAD HISTORY';button.setAttribute('aria-expanded','false');header.appendChild(button);
  const hint=document.createElement('p');hint.className='gc-record-history-hint';hint.textContent='Shows recorded changes, the account responsible and the date. Tracking begins after the Phase 12 database script is applied.';content.appendChild(hint);
  button.addEventListener('click',async()=>{
   if(button.dataset.loaded==='1'){content.hidden=!content.hidden;button.setAttribute('aria-expanded',String(!content.hidden));button.textContent=content.hidden?'SHOW HISTORY':'HIDE HISTORY';return}
   if(typeof sb==='undefined'||!sb||typeof user==='undefined'||!user){content.textContent='Sign in to view record history.';return}
   button.disabled=true;button.textContent='LOADING…';const loading=document.createElement('p');loading.className='gc-record-history-empty';loading.textContent='Loading record history…';content.replaceChildren(loading);
   try{
    const {data,error}=await sb.from('gc_record_activity').select('id,table_name,record_id,action,changed_by,actor_label,changed_at,old_values,new_values,changed_columns').eq('table_name',identity.table).eq('record_id',identity.id).order('changed_at',{ascending:false}).limit(50);
    if(error){const note=document.createElement('p');note.className='gc-record-history-error';note.textContent=/does not exist|schema cache|could not find the table/i.test(error.message||'')?'Record history is not enabled yet. Run PHASE_12_RECORD_HISTORY.sql in the Supabase SQL Editor, then refresh the website.':'Could not load history: '+error.message;content.replaceChildren(note);button.disabled=false;button.textContent='RETRY HISTORY';return}
    gcRenderRecordHistory(content,data||[]);button.dataset.loaded='1';button.disabled=false;button.textContent='HIDE HISTORY';button.setAttribute('aria-expanded','true');
   }catch(err){const note=document.createElement('p');note.className='gc-record-history-error';note.textContent='Could not load history. Check your connection and database permissions. '+(err?.message||'');content.replaceChildren(note);button.disabled=false;button.textContent='RETRY HISTORY'}
  });
  section.append(header,content);body.appendChild(section);
 }
 function findExistingRowPanel(shell){return shell.querySelector('.gc-record-detail-panel')}
 function resetDetailTrigger(button){
  if(!button)return;
  button.setAttribute('aria-pressed','false');
  button.setAttribute('aria-expanded','false');
  button.textContent='RECORD DETAILS';
  button.title='Open record details';
  button.setAttribute('aria-label','Open record details');
 }
 function activateDetailTrigger(button){
  if(!button)return;
  button.setAttribute('aria-pressed','true');
  button.setAttribute('aria-expanded','true');
  button.textContent='CLOSE DETAILS';
  button.title='Close record details';
  button.setAttribute('aria-label','Close record details');
 }
 function clearSelectedRow(shell){
  shell.querySelectorAll('tr.gc-row-detail-selected').forEach(row=>row.classList.remove('gc-row-detail-selected'));
  shell.querySelectorAll('[data-gc-open-detail]').forEach(resetDetailTrigger);
 }
 function closePanel(shell,restoreFocus=false){
  if(!shell)return;
  const panel=findExistingRowPanel(shell);if(panel)panel.hidden=true;
  shell.classList.remove('gc-split-active');
  clearSelectedRow(shell);
  const trigger=lastTrigger&&lastTrigger.isConnected?lastTrigger:null;
  lastTrigger=null;
  if(restoreFocus&&trigger)trigger.focus({preventScroll:true});
 }
 function createPanel(shell,table){
  let panel=findExistingRowPanel(shell);if(panel)return panel;
  panel=document.createElement('aside');panel.className='gc-record-detail-panel';panel.dataset.gcRecordDetailPanel='';panel.hidden=true;panel.setAttribute('role','complementary');panel.setAttribute('aria-label','Selected record details');
  const head=document.createElement('div');head.className='gc-record-detail-head';
  const heading=document.createElement('div');heading.className='gc-record-detail-heading';
  const eyebrow=document.createElement('div');eyebrow.className='gc-record-detail-eyebrow';eyebrow.textContent='RECORD DETAILS';eyebrow.dataset.gcDetailEyebrow='';
  const title=document.createElement('h3');title.className='gc-record-detail-title';title.dataset.gcDetailTitle='';title.textContent='Select a record';
  const subtitle=document.createElement('p');subtitle.className='gc-record-detail-subtitle';subtitle.dataset.gcDetailSubtitle='';subtitle.textContent=pageName(table);
  heading.append(eyebrow,title,subtitle);
  const close=document.createElement('button');close.type='button';close.className='gc-record-detail-close';close.dataset.gcCloseDetail='';close.textContent='×';close.setAttribute('aria-label','Close record details');close.title='Close details (Esc)';
  head.append(heading,close);
  const body=document.createElement('div');body.className='gc-record-detail-body';body.dataset.gcDetailBody='';
  panel.append(head,body);shell.appendChild(panel);
  return panel;
 }
 function renderDetails(shell,table,row,trigger){
  const panel=createPanel(shell,table);const columns=tableColumns(table),mapped=rowCellMap(table,row),values={};
  mapped.forEach(item=>values[item.index]=valueOf(item.cell));
  const identity=gcHistoryIdentity(table,row);
  const pupil=pupilRecordForRow(row,identity);
  const visibleColumns=columns.filter(column=>!column.hidden);
  const title=pupil?String(pupil.full_name||'Selected pupil'):firstTitle(visibleColumns,values);
  const titleEl=panel.querySelector('[data-gc-detail-title]');if(titleEl)titleEl.textContent=title;
  const eyebrow=panel.querySelector('[data-gc-detail-eyebrow]');if(eyebrow)eyebrow.textContent='RECORD DETAILS';
  const subtitle=panel.querySelector('[data-gc-detail-subtitle]');if(subtitle)subtitle.textContent=pageName(table)+' · Selected from the records list';
  const body=panel.querySelector('[data-gc-detail-body]');body.replaceChildren();
  let count=0,hasActions=visibleColumns.some(column=>ACTION_LABEL.test(column.label));
  if(pupil){
   if(renderPupilRecordDetails(body,pupil,visibleColumns))count++;
  }else{
   const list=document.createElement('dl');list.className='gc-record-detail-list';
   visibleColumns.forEach(column=>{
    if(ACTION_LABEL.test(column.label))return;
    const cell=mapped.find(item=>item.index===column.index)?.cell;if(!cell)return;
    const stack=cell.querySelector('.gc-table-stack');
    if(stack){
     stack.querySelectorAll('.gc-table-stack-item').forEach(item=>{
      const label=item.querySelector('.gc-table-stack-label')?.textContent?.trim()||column.label;
      const valueNode=item.querySelector('.gc-table-stack-value')||item;
      if(appendDetailField(list,label,valueOf(valueNode)))count++;
     });
    }else if(appendDetailField(list,column.label,valueOf(cell)))count++;
   });
   if(count)body.appendChild(list);
  }
  if(!count){const empty=document.createElement('div');empty.className='gc-record-detail-empty';empty.textContent='No additional details are available for this record.';body.appendChild(empty)}
  if(hasActions){const note=document.createElement('p');note.className='gc-record-detail-note';note.textContent='To edit, record a payment, or manage this entry, use the action buttons in its original table row.';body.appendChild(note)}
  gcAttachRecordHistory(body,table,row);
  clearSelectedRow(shell);row.classList.add('gc-row-detail-selected');
  if(trigger){activateDetailTrigger(trigger);lastTrigger=trigger}
  panel.hidden=false;shell.classList.add('gc-split-active');
  shell.dataset.gcSelectedRowKey=row.dataset.gcDetailKey||'';
 }
 function rowKey(table,row){
  const cols=tableColumns(table);return cols.map(column=>column.index+':'+valueOf(rowCellMap(table,row).find(item=>item.index===column.index)?.cell)).join('|');
 }
 function meaningfulColumn(table){
  const columns=tableColumns(table).filter(column=>!ACTION_LABEL.test(column.label)&&!column.hidden);
  return columns[0]||tableColumns(table).find(column=>!ACTION_LABEL.test(column.label))||null;
 }
 function ensureRowTriggers(table,rowsToCheck=null){
  if(!table?.tBodies?.[0])return;
  const column=meaningfulColumn(table);if(!column)return;
  const rows=rowsToCheck?[...rowsToCheck]:[...table.tBodies[0].rows];
  rows.forEach(row=>{
   if(row.classList.contains('gc-empty-row')||row.classList.contains('gc-bulk-empty-row'))return;
   row.dataset.gcDetailKey=rowKey(table,row);row.setAttribute('data-gc-detail-row','');
   if(!row.hasAttribute('tabindex'))row.tabIndex=0;
   const target=rowCellMap(table,row).find(item=>item.index===column.index)?.cell;if(!target)return;
   let button=target.querySelector(':scope > [data-gc-open-detail]');
   if(!button){
    button=document.createElement('button');button.type='button';button.className='gc-row-detail-trigger';button.dataset.gcOpenDetail='';button.textContent='RECORD DETAILS';button.title='Open record details';button.setAttribute('aria-label','Open record details');button.setAttribute('aria-pressed','false');
    const bulk=target.querySelector(':scope > .gc-bulk-cell-control');
    const reviewed=target.querySelector(':scope > .gc-bulk-review-badge');
    if(reviewed)reviewed.insertAdjacentElement('afterend',button);else if(bulk)bulk.insertAdjacentElement('afterend',button);else target.insertBefore(button,target.firstChild);
   }
   if(row.classList.contains('gc-row-detail-selected'))activateDetailTrigger(button);else resetDetailTrigger(button);
  });
 }
 function initShell(shell){
  if(!shell)return;
  const table=shell.querySelector('table[data-gc-table]');if(!table)return;
  ensureRowTriggers(table);
  createPanel(shell,table);
 }
 function reconcileSelection(shell){
  if(!shell||!shell.classList.contains('gc-split-active'))return;
  const selected=shell.querySelector('table[data-gc-table] tbody tr.gc-row-detail-selected');
  if(!selected||selected.hidden)closePanel(shell,false);
 }
 function initAll(root=document){root.querySelectorAll?.('.gc-table-shell').forEach(initShell)}
 function openFromRow(row,trigger){
  const table=row?.closest('table[data-gc-table]'),shell=table?.closest('.gc-table-shell');
  if(!table||!shell||row.hidden)return;
  const panel=findExistingRowPanel(shell);
  const selected=shell.querySelector('tr.gc-row-detail-selected');
  if(panel&&!panel.hidden&&selected===row){
   if(trigger)lastTrigger=trigger;
   closePanel(shell,true);
   return;
  }
  ensureRowTriggers(table);renderDetails(shell,table,row,trigger||row.querySelector('[data-gc-open-detail]'));
 }
 document.addEventListener('click',event=>{
  const close=event.target.closest('[data-gc-close-detail]');
  if(close){const shell=close.closest('.gc-table-shell');closePanel(shell,true);return}
  const trigger=event.target.closest('[data-gc-open-detail]');
  if(trigger){event.preventDefault();event.stopPropagation();openFromRow(trigger.closest('tr'),trigger);return}
  const row=event.target.closest('tr[data-gc-detail-row]');
  if(row&&!event.target.closest('button,a,input,select,textarea,label,[data-gc-bulk-row-select]'))openFromRow(row,row.querySelector('[data-gc-open-detail]'));
 });
 document.addEventListener('keydown',event=>{
  const activePanel=event.target.closest?.('.gc-record-detail-panel');
  if(event.key==='Escape'){
   const openShell=event.target.closest?.('.gc-table-shell.gc-split-active')||document.querySelector('.gc-table-shell.gc-split-active');
   if(openShell){event.preventDefault();closePanel(openShell,true)}
   return;
  }
  const row=event.target.closest?.('tr[data-gc-detail-row]');
  if(row&&(event.key==='Enter'||event.key===' ')){if(event.target===row){event.preventDefault();openFromRow(row,row.querySelector('[data-gc-open-detail]'))}}
  if(activePanel&&event.key==='Tab'){
   const focusables=[...activePanel.querySelectorAll('button,[href],input,select,textarea,[tabindex]:not([tabindex="-1"])')].filter(el=>!el.disabled);
   if(focusables.length&&event.shiftKey&&document.activeElement===focusables[0]){event.preventDefault();focusables[focusables.length-1].focus()}
  }
 });
 document.addEventListener('input',event=>{
  const filter=event.target.closest('[data-gc-table-filter]');if(!filter)return;
  const shell=filter.closest('.gc-table-shell');const selected=shell?.querySelector('tr.gc-row-detail-selected');
  if(selected&&selected.hidden)closePanel(shell,false);
 });
 document.addEventListener('click',event=>{
  if(event.target.closest('[data-gc-sort-col]')){
   const table=event.target.closest('table[data-gc-table]');const shell=table?.closest('.gc-table-shell');
   if(shell){const selected=shell.querySelector('tr.gc-row-detail-selected');if(selected){const panel=shell.querySelector('.gc-record-detail-panel');const trigger=selected.querySelector('[data-gc-open-detail]');if(panel&&!panel.hidden&&trigger){lastTrigger=trigger}}}
  }
 });
 initAll(app);
 if(window.MutationObserver){
  let scheduled=false;
  const pendingShells=new Set();
  const pendingRows=new Map();
  const pendingReconcile=new Set();
  const observer=new MutationObserver(records=>{
   for(const record of records){
    if(record.type!=='childList')continue;
    const target=record.target;
    const parentShell=target?.closest?.('.gc-table-shell');
    const inBody=!!target?.closest?.('tbody');
    for(const node of record.addedNodes){
     if(node.nodeType!==1)continue;
     if(node.matches?.('.gc-table-shell')){
      pendingShells.add(node);
     }else if(parentShell&&inBody){
      const table=parentShell.querySelector('table[data-gc-table]');
      if(table){
       const rows=[];
       if(node.matches?.('tr'))rows.push(node);
       else node.querySelectorAll?.('tr').forEach(row=>rows.push(row));
       if(rows.length){if(!pendingRows.has(table))pendingRows.set(table,new Set());rows.forEach(row=>pendingRows.get(table).add(row));}
      }
     }else if(!node.closest?.('.gc-table-shell')){
      node.querySelectorAll?.('.gc-table-shell').forEach(shell=>pendingShells.add(shell));
     }
    }
    if(parentShell&&inBody){
     const removedRow=[...record.removedNodes].some(node=>node.nodeType===1&&(node.matches?.('tr')||node.querySelector?.('tr')));
     if(removedRow)pendingReconcile.add(parentShell);
    }
   }
   if((pendingShells.size||pendingRows.size||pendingReconcile.size)&&!scheduled){
    scheduled=true;requestAnimationFrame(()=>{
     scheduled=false;
     const shells=[...pendingShells],rowBatches=[...pendingRows.entries()],reconcile=[...pendingReconcile];
     pendingShells.clear();pendingRows.clear();pendingReconcile.clear();
     shells.forEach(initShell);
     rowBatches.forEach(([table,rows])=>ensureRowTriggers(table,[...rows]));
     reconcile.forEach(reconcileSelection);
    });
   }
  });
  observer.observe(app,{childList:true,subtree:true});
 }
})();
;
/* GC bundle script 26: gc-phase10-quick-action-toolbar-js */
(function(){
 'use strict';
 const toolbar=document.getElementById('gcQuickToolbar');
 const menu=document.getElementById('gcQuickPaymentMenu');
 const paymentToggle=document.getElementById('gcQuickPaymentToggle');
 if(!toolbar||!menu||!paymentToggle||toolbar.dataset.gcReady==='1')return;
 /* The sticky toolbar uses backdrop-filter, which creates a fixed-position
    containing block. Move the popup to body so its coordinates match the
    screen viewport and it cannot be clipped/offset by the toolbar. */
 if(menu.parentElement!==document.body)document.body.appendChild(menu);
 toolbar.dataset.gcReady='1';
 const $=id=>document.getElementById(id);
 const roleSet=()=>{try{return typeof allowedPages==='function'?allowedPages():new Set()}catch(_){return new Set()}};
 const canRole=roles=>{const role=String(typeof userRole!=='undefined'?userRole:'');return String(roles||'').split(',').filter(Boolean).includes(role)};
 function setOpen(button,body,open){body.hidden=!open;button?.setAttribute('aria-expanded',String(open));}
 function syncVisibility(){
  const allowed=roleSet();
  toolbar.querySelectorAll('[data-gc-role]').forEach(el=>{
   const roleOK=canRole(el.dataset.gcRole);
   const action=el.dataset.gcQuickToolbarAction;
   const pageOK=action==='transaction'?allowed.has('transactions'):action==='rent'?allowed.has('rentals'):action==='pupil'?allowed.has('pupils'):action==='supplier'?allowed.has('payables'):true;
   el.hidden=!(roleOK&&pageOK);
  });
  const visibleMenu=[...menu.querySelectorAll('[data-gc-quick-payment]')].filter(el=>canRole(el.dataset.gcRole));
  menu.querySelectorAll('[data-gc-quick-payment]').forEach(el=>{el.hidden=!canRole(el.dataset.gcRole)});
  paymentToggle.hidden=visibleMenu.length===0;
  if(!visibleMenu.length)setOpen(paymentToggle,menu,false);
  toolbar.hidden=allowed.size===0;
 }
 function expandPanelsFor(el){
  if(!el)return;
  const panels=[];
  for(let p=el.closest('.panel');p;p=p.parentElement?.closest('.panel'))panels.push(p);
  panels.reverse().forEach(panel=>{
   const body=panel.querySelector(':scope > .school-collapsible-body');
   if(body&&body.hidden){body.hidden=false;const heading=panel.querySelector(':scope > .school-collapsible-heading');heading?.setAttribute('aria-expanded','true');}
  });
 }
 function focusElement(el){
  if(!el)return false;
  expandPanelsFor(el);
  el.scrollIntoView({behavior:'smooth',block:'center',inline:'nearest'});
  if(el.matches?.('form,div,section')){
   const candidate=el.querySelector('input:not([type="hidden"]):not([disabled]),select:not([disabled]),textarea:not([disabled]),button:not([disabled])');
   candidate?.focus({preventScroll:true});
  }else el.focus?.({preventScroll:true});
  return true;
 }
 async function go(pageName){
  if(!roleSet().has(pageName)){if(typeof appAlert==='function')appAlert('Your account does not have access to this section.');return false;}
  if(typeof window.page!=='function'){if(typeof appAlert==='function')appAlert('This section is not available right now.');return false;}
  await window.page(pageName);
  return true;
 }
 function toastMessage(message){if(typeof toast==='function')toast(message);else if(typeof appAlert==='function')appAlert(message);}
 async function doRent(){
  if(!await go('rentals'))return;
  const schedule=$('rentSchedule');
  if(!schedule){toastMessage('The rent schedule is not available.');return;}
  expandPanelsFor(schedule);
  schedule.scrollIntoView({behavior:'smooth',block:'center'});
  const action=[...schedule.querySelectorAll('button')].find(b=>!b.disabled&&b.getClientRects().length);
  if(action)action.focus({preventScroll:true});
  else toastMessage('There is no unpaid rent period available right now. Review the rental register or add a rental unit.');
 }
 async function doPupil(){
  if(!await go('pupils'))return;
  const form=$('pupilForm');
  if(!form){toastMessage('The pupil form is not available.');return;}
  const panel=form.closest('.pupil-form-panel');
  if(panel){panel.hidden=false;panel.style.display='block';}
  focusElement(form);
  $('pupilName')?.focus({preventScroll:true});
 }
 async function doSupplier(){
  if(!await go('payables'))return;
  const form=$('supplierForm');
  if(!form){toastMessage('The supplier form is not available.');return;}
  focusElement(form);
  $('supplierName')?.focus({preventScroll:true});
 }
 async function doTransaction(){
  if(!await go('transactions'))return;
  const button=$('newTx');
  if(button)button.click();else if(typeof openModal==='function')openModal('Other');
 }
 async function focusPaymentTarget(pageName,targetId,focusId,message,selector){
  if(!await go(pageName))return;
  const target=$(targetId);
  if(!target){toastMessage(message||'The payment area is not available.');return;}
  expandPanelsFor(target);
  const candidate=selector?target.querySelector(selector):null;
  if(candidate&&candidate.getClientRects().length){focusElement(candidate);return;}
  if(focusId&&$(focusId)){focusElement($(focusId));return;}
  focusElement(target);
  if(message)toastMessage(message);
 }
 async function doPayment(type){
  setOpen(paymentToggle,menu,false);
  if(type==='rent'){await doRent();return;}
  
  if(type==='test'){await focusPaymentTarget('tests','testPaymentForm','testPaymentPupil','Select a pupil, then enter the test-fee payment details.');return;}
  if(type==='shop-credit'){await focusPaymentTarget('shops','gcCreditPaymentForm','gcCreditSale','Choose an open credit sale and enter the amount received.');return;}
  if(type==='supplier'){
   if(!await go('payables'))return;
   const rows=$('payableRows');
   if(!rows){toastMessage('The supplier invoice register is not available.');return;}
   expandPanelsFor(rows);
   const action=[...rows.querySelectorAll('button[onclick*="recordPayablePayment"]')].find(b=>!b.disabled&&b.getClientRects().length);
   if(action){focusElement(action);toastMessage('Choose the outstanding supplier invoice whose payment you are recording.');}
   else{focusElement(rows);toastMessage('No outstanding supplier invoices are currently available.');}
  }
 }
 async function runAction(action){
  setOpen(paymentToggle,menu,false);
  if(action==='transaction')return doTransaction();
  if(action==='rent')return doRent();
  if(action==='pupil')return doPupil();
  if(action==='supplier')return doSupplier();
 }
 function positionMenu(){
  const rect=paymentToggle.getBoundingClientRect();
  const viewportWidth=Math.max(1,document.documentElement.clientWidth||window.innerWidth||1);
  const viewportHeight=Math.max(1,document.documentElement.clientHeight||window.innerHeight||1);
  const margin=12;
  const menuWidth=Math.min(360,Math.max(220,viewportWidth-(margin*2)));
  const left=Math.max(margin,Math.min(rect.left,viewportWidth-menuWidth-margin));
  // Keep the menu attached to the Record payment control; open directly below it.
  const top=Math.min(viewportHeight-margin-100,Math.max(margin,rect.bottom+6));
  const availableBelow=Math.max(96,viewportHeight-top-margin);
  const maxHeight=Math.min(520,availableBelow);
  menu.style.setProperty('position','fixed','important');
  menu.style.setProperty('width',menuWidth+'px','important');
  menu.style.setProperty('max-width',(viewportWidth-margin*2)+'px','important');
  menu.style.setProperty('max-height',maxHeight+'px','important');
  menu.style.setProperty('left',Math.round(left)+'px','important');
  menu.style.setProperty('right','auto','important');
  menu.style.setProperty('top',Math.round(top)+'px','important');
  menu.style.setProperty('transform','none','important');
  menu.style.setProperty('overflow-x','hidden','important');
  menu.style.setProperty('overflow-y','auto','important');
 }
 paymentToggle.addEventListener('click',()=>{
  syncVisibility();
  const opening=menu.hidden;
  if(opening){
   setOpen(paymentToggle,menu,true);
   requestAnimationFrame(()=>{
    positionMenu();
    menu.querySelector('[data-gc-quick-payment]:not([hidden])')?.focus({preventScroll:true});
   });
  }else setOpen(paymentToggle,menu,false);
 });
 menu.addEventListener('click',event=>{
  const item=event.target.closest('[data-gc-quick-payment]');if(!item||item.hidden)return;
  doPayment(item.dataset.gcQuickPayment);
 });
 toolbar.addEventListener('click',event=>{
  const button=event.target.closest('[data-gc-quick-toolbar-action]');if(!button||button.hidden)return;
  runAction(button.dataset.gcQuickToolbarAction);
 });
 document.addEventListener('click',event=>{
  if(menu.hidden)return;
  if(event.target.closest('#gcQuickPaymentMenu')||event.target.closest('#gcQuickPaymentToggle'))return;
  setOpen(paymentToggle,menu,false);
 });
 document.addEventListener('keydown',event=>{
  if(menu.hidden)return;
  if(event.key==='Escape'){event.preventDefault();setOpen(paymentToggle,menu,false);paymentToggle.focus({preventScroll:true});return;}
  if(event.key==='ArrowDown'&&event.target===paymentToggle){event.preventDefault();menu.querySelector('[data-gc-quick-payment]:not([hidden])')?.focus();}
 });
 window.addEventListener('resize',()=>{if(!menu.hidden)positionMenu()},{passive:true});
 window.addEventListener('scroll',()=>{if(!menu.hidden)positionMenu()},{passive:true,capture:true});
 // Update role-specific actions immediately after sign-in and when the app is shown.
 syncVisibility();
 const app=$('app');
 if(app&&window.MutationObserver){new MutationObserver(syncVisibility).observe(app,{attributes:true,attributeFilter:['style','class']});}
 if($('who')&&window.MutationObserver){new MutationObserver(syncVisibility).observe($('who'),{childList:true,subtree:true,characterData:true});}
 window.gcRunQuickAction=runAction;
})();
;
/* GC bundle script 27: gc-cross-device-layout-guard */
(function(){
  'use strict';
  const root=document.documentElement;
  const layout=document.querySelector('.layout');
  const side=document.getElementById('side');
  const toggle=document.getElementById('sideToggle');
  if(!layout||!side)return;

  const mobileNow=()=>window.gcDeviceContext ? !!window.gcDeviceContext.isMobile : (window.matchMedia && window.matchMedia('(max-width:650px)').matches);
  let lastMobile=mobileNow();
  let applying=false;
  const setClass=(name,enabled)=>{
    if(layout.classList.contains(name)!==enabled)layout.classList.toggle(name,enabled);
  };
  const removeClass=(name)=>{
    if(layout.classList.contains(name))layout.classList.remove(name);
  };
  const setAttr=(element,name,value)=>{
    if(element && element.getAttribute(name)!==value)element.setAttribute(name,value);
  };

  function applyDeviceLayout(){
    if(applying)return;
    applying=true;
    const mobile=mobileNow();
    if(!mobile){
      /* Remove stale phone or legacy collapsed states. A tablet/laptop must
         never be left with its navigation hidden after a page transition. */
      removeClass('nav-only');
      removeClass('sidebar-collapsed');
      setClass('section-only',true);
      if(side.classList.contains('open'))side.classList.remove('open');
      setAttr(side,'aria-hidden','false');
      if(toggle){
        const expanded=!layout.classList.contains('sidebar-compact');
        setAttr(toggle,'aria-expanded',String(expanded));
        toggle.title=expanded?'Collapse navigation':'Expand navigation';
      }
    }else{
      /* On entry to phone mode, start with the active section, not a stale
         desktop collapsed/sidebar state or an accidentally open menu. */
      if(!lastMobile){
        removeClass('sidebar-compact');
        removeClass('sidebar-collapsed');
        removeClass('nav-only');
        setClass('section-only',true);
        if(side.classList.contains('open'))side.classList.remove('open');
      }
      const menuOpen=layout.classList.contains('nav-only');
      setClass('section-only',!menuOpen);
      setClass('nav-only',menuOpen);
      if(side.classList.contains('open')!==menuOpen)side.classList.toggle('open',menuOpen);
      setAttr(side,'aria-hidden',String(!menuOpen));
      if(toggle)setAttr(toggle,'aria-expanded',String(menuOpen));
    }
    lastMobile=mobile;
    applying=false;
  }

  /* Watch only for invalid desktop states. Normal page changes and compact
     sidebar toggles do not trigger corrective DOM writes. */
  const observer=new MutationObserver(()=>{
    if(!mobileNow() && (
      layout.classList.contains('nav-only') ||
      layout.classList.contains('sidebar-collapsed') ||
      !layout.classList.contains('section-only')
    ))applyDeviceLayout();
  });
  observer.observe(layout,{attributes:true,attributeFilter:['class']});

  window.addEventListener('gc:device-mode-change',applyDeviceLayout);
  window.addEventListener('resize',applyDeviceLayout,{passive:true});
  window.addEventListener('orientationchange',applyDeviceLayout,{passive:true});
  window.addEventListener('pageshow',applyDeviceLayout,{passive:true});
  applyDeviceLayout();
})();
;
/* GC bundle script 28: gc-laptop-desktop-interaction-v27 */
(function(){
 'use strict';
 const root=document.documentElement;
 const isLaptop=()=>root.dataset.gcDevice==='laptop';
 function collapseFeesByGrade(){
  const form=document.getElementById('gradeFeeForm');
  const panel=form?.closest('.panel');
  const body=panel?.querySelector(':scope > .school-collapsible-body');
  if(!body)return;
  body.hidden=true;
  const heading=panel.querySelector(':scope > .school-collapsible-heading');
  if(heading)heading.setAttribute('aria-expanded','false');
  const toggle=heading?.querySelector('.school-card-toggle');
  if(toggle){toggle.textContent='+';toggle.setAttribute('aria-expanded','false');}
 }
 function applyLaptopExperience(){
  if(!isLaptop())return;
  document.getElementById('gcBottomNav')?.remove();
  document.getElementById('mobileNavBackdrop')?.remove();
  document.querySelectorAll('.gc-related-panel').forEach(el=>el.remove());

  /* Desktop work panels stay open, while Fees by Grade stays collapsed until requested. */
  document.querySelectorAll('#app .school-collapsible-body').forEach(body=>{
   const isGradeFees=!!body.querySelector('#gradeFeeForm') && !!body.closest('#page-pupils');
   body.hidden=isGradeFees;
   const panel=body.closest('.panel');
   const heading=panel?.querySelector(':scope > .school-collapsible-heading');
   if(heading){
    heading.setAttribute('aria-expanded',String(!isGradeFees));
    heading.setAttribute('role','button');
    heading.setAttribute('tabindex','0');
   }
   const toggle=heading?.querySelector('.school-card-toggle');
   if(toggle){toggle.textContent=isGradeFees?'+':'−';toggle.setAttribute('aria-expanded',String(!isGradeFees));}
  });

  const layout=document.querySelector('#app .layout');
  const side=document.getElementById('side');
  if(layout){layout.classList.remove('nav-only','sidebar-collapsed');layout.classList.add('section-only');}
  if(side){side.classList.remove('open');side.setAttribute('aria-hidden','false');}
 }

 /* Re-collapse Fees by Grade every time Pupils is opened, on all device types. */
 const originalPage=window.page;
 if(typeof originalPage==='function'&&!originalPage.__gcLaptopDisclosureWrapped){
  const wrappedPage=function(p){
   const result=originalPage.apply(this,arguments);
   if(p==='pupils')collapseFeesByGrade();
   if(isLaptop())applyLaptopExperience();
   return result;
  };
  wrappedPage.__gcLaptopDisclosureWrapped=true;
  window.page=wrappedPage;
 }

 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',applyLaptopExperience,{once:true});
 else applyLaptopExperience();
 window.addEventListener('gc:device-mode-change',applyLaptopExperience);
 window.addEventListener('pageshow',applyLaptopExperience);
})();
;
/* GC bundle script 29: gc-phone-sidebar-close-guard-v63 */
(function(){
  'use strict';
  const root=document.documentElement;
  const layout=document.querySelector('#app .layout');
  const side=document.getElementById('side');
  const toggle=document.getElementById('sideToggle');
  if(!layout||!side)return;
  const isPhone=()=>root.dataset.gcDevice==='mobile'||!!window.gcDeviceContext?.isMobile;
  function syncPhoneNavigation(){
    if(!isPhone())return;
    layout.classList.remove('sidebar-compact','sidebar-collapsed');
    const menuOpen=layout.classList.contains('nav-only');
    layout.classList.toggle('section-only',!menuOpen);
    layout.classList.toggle('nav-only',menuOpen);
    side.classList.toggle('open',menuOpen);
    side.setAttribute('aria-hidden',String(!menuOpen));
    if(toggle){toggle.setAttribute('aria-expanded',String(menuOpen));toggle.title=menuOpen?'Close navigation':'Open navigation';}
    const quick=document.querySelector('[data-quick-page="menu"]');
    if(quick)quick.setAttribute('aria-expanded',String(menuOpen));
    const backdrop=document.getElementById('mobileNavBackdrop');
    if(backdrop){backdrop.classList.remove('open');backdrop.setAttribute('aria-hidden','true');}
    if(typeof updateMobileNavigation==='function')updateMobileNavigation();
  }
  function closeAfterSectionPick(event){
    if(!isPhone())return;
    const button=event.target?.closest?.('#side [data-page]');
    if(!button)return;
    Promise.resolve().then(()=>{
      if(typeof closeMobileMenu==='function')closeMobileMenu();
      else {layout.classList.remove('nav-only');layout.classList.add('section-only');side.classList.remove('open');side.setAttribute('aria-hidden','true');}
      syncPhoneNavigation();
    });
  }
  if(toggle){
    toggle.onclick=function(event){
      if(!isPhone()){
        layout.classList.remove('nav-only','sidebar-collapsed');
        layout.classList.add('section-only');
        const compact=layout.classList.toggle('sidebar-compact');
        toggle.setAttribute('aria-expanded',String(!compact));
        toggle.title=compact?'Expand navigation':'Collapse navigation';
        return;
      }
      event?.preventDefault?.();
      if(typeof toggleMobileMenu==='function')toggleMobileMenu();
      else {
        const open=!layout.classList.contains('nav-only');
        layout.classList.toggle('nav-only',open);
        layout.classList.toggle('section-only',!open);
        side.classList.toggle('open',open);
        side.setAttribute('aria-hidden',String(!open));
      }
      syncPhoneNavigation();
    };
  }
  side.addEventListener('click',closeAfterSectionPick);
  document.addEventListener('keydown',event=>{
    if(event.key==='Escape'&&isPhone()&&layout.classList.contains('nav-only')){
      if(typeof closeMobileMenu==='function')closeMobileMenu();
      else {layout.classList.remove('nav-only');layout.classList.add('section-only');side.classList.remove('open');side.setAttribute('aria-hidden','true');}
      syncPhoneNavigation();
    }
  });
  window.addEventListener('gc:device-mode-change',()=>{
    if(isPhone()){
      if(typeof setupMobileNavigation==='function'&&userRole)setupMobileNavigation();
      syncPhoneNavigation();
    }
  });
  window.addEventListener('pageshow',syncPhoneNavigation);
  window.addEventListener('orientationchange',()=>setTimeout(syncPhoneNavigation,80),{passive:true});
  window.addEventListener('resize',()=>{if(isPhone())syncPhoneNavigation()},{passive:true});
  syncPhoneNavigation();
})();
;
/* GC bundle script 30: gc-narrow-laptop-table-workspace-v68 */
/* Keep a narrow laptop workspace usable: start with the compact icon sidebar
   below 901px, but let the user expand it from the normal sidebar toggle. */
(()=>{
 const layout=document.querySelector('.layout'),toggle=document.getElementById('sideToggle');
 if(!layout)return;
 const isLaptop=()=>document.documentElement.dataset.gcDevice==='laptop'||!!window.gcDeviceContext?.isLaptop;
 const sync=()=>{
  if(!isLaptop())return;
  const narrow=window.innerWidth<=900;
  if(!narrow){
   if(layout.dataset.gcNarrowSidebarAuto==='1')layout.classList.remove('sidebar-compact');
   delete layout.dataset.gcNarrowSidebarAuto;delete layout.dataset.gcNarrowSidebarManual;
   return;
  }
  if(layout.dataset.gcNarrowSidebarManual==='1')return;
  layout.classList.add('sidebar-compact');layout.dataset.gcNarrowSidebarAuto='1';
  if(toggle){toggle.setAttribute('aria-expanded','false');toggle.title='Expand navigation';}
 };
 toggle?.addEventListener('click',()=>{
  if(isLaptop()&&window.innerWidth<=900){layout.dataset.gcNarrowSidebarManual='1';delete layout.dataset.gcNarrowSidebarAuto;}
 });
 window.addEventListener('resize',sync,{passive:true});
 window.addEventListener('orientationchange',()=>setTimeout(sync,80),{passive:true});
 sync();
})();
;
/* GC bundle script 31: gc-company-term-history-v66 */
(()=>{
 const $=id=>document.getElementById(id);
 const terms=[
  {key:1,label:'FINANCIAL TERM 1 · JAN–APR',short:'JAN–APR',start:1,end:4},
  {key:2,label:'FINANCIAL TERM 2 · MAY–AUG',short:'MAY–AUG',start:5,end:8},
  {key:3,label:'FINANCIAL TERM 3 · SEP–DEC',short:'SEP–DEC',start:9,end:12}
 ];
 const moneyFmt=v=>typeof money==='function'?money(v):new Intl.NumberFormat('en-ZM',{style:'currency',currency:'ZMW',minimumFractionDigits:0,maximumFractionDigits:0}).format(Number(v)||0);
 const safe=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const pad=n=>String(n).padStart(2,'0');
 function bounds(year,term){const t=terms.find(x=>x.key===Number(term))||terms[0],last=new Date(Number(year),t.end,0).getDate();return{from:`${year}-${pad(t.start)}-01`,to:`${year}-${pad(t.end)}-${pad(last)}`}}
 function termFor(date){const m=Number(String(date||'').slice(5,7));return m>=1&&m<=4?1:m>=5&&m<=8?2:m>=9&&m<=12?3:0}
 function currentTerm(){const d=new Date(),m=d.getMonth()+1;return m<=4?1:m<=8?2:3}
 function movements(){return (Array.isArray(window.gcCompanyMovements)?window.gcCompanyMovements:[]).filter(r=>/^\d{4}-\d{2}-\d{2}/.test(String(r.date||''))&&Number(r.amount)>0&&['income','expense'].includes(String(r.type||'').toLowerCase()))}
 function rangeRows(rows,from,to){return rows.filter(r=>String(r.date).slice(0,10)>=from&&String(r.date).slice(0,10)<=to)}
 function aggregate(rows){const positive=rows.filter(r=>String(r.type).toLowerCase()==='income').reduce((a,r)=>a+Number(r.amount||0),0),negative=rows.filter(r=>String(r.type).toLowerCase()==='expense').reduce((a,r)=>a+Number(r.amount||0),0);return{positive,negative,net:positive-negative,count:rows.length}}
 function buildYears(rows){const years=rows.map(r=>Number(String(r.date).slice(0,4))).filter(Number.isFinite);const thisYear=new Date().getFullYear();const first=years.length?Math.min(...years):thisYear;const last=Math.max(thisYear,...years);const out=[];for(let y=last;y>=first;y--)out.push(y);return out}
 function render(){const root=$('gcCompanyTermHistory');if(!root)return;const rows=movements(),years=buildYears(rows),yearSelect=$('gcTermHistoryYear'),termSelect=$('gcTermHistoryTerm');
  const selectedYear=Number(yearSelect?.value)||new Date().getFullYear(),selectedTerm=Number(termSelect?.value)||currentTerm();
  if(yearSelect){const current=String(selectedYear);yearSelect.innerHTML=years.map(y=>`<option value="${y}">${y}</option>`).join('');yearSelect.value=years.includes(selectedYear)?current:String(years[0]||new Date().getFullYear())}
  if(termSelect&&!termSelect.value)termSelect.value=String(currentTerm());
  const activeYear=Number(yearSelect?.value)||new Date().getFullYear(),activeTerm=Number(termSelect?.value)||currentTerm(),activeBounds=bounds(activeYear,activeTerm),activeRows=rangeRows(rows,activeBounds.from,activeBounds.to),active=aggregate(activeRows);
  const history=[];years.forEach(y=>terms.forEach(t=>{const r=bounds(y,t.key),items=rangeRows(rows,r.from,r.to),a=aggregate(items);history.push({year:y,term:t,...r,...a})}));
  const isLaptop=document.documentElement.dataset.gcDevice==='laptop'||!!window.gcDeviceContext?.isLaptop;
  const body=history.map(h=>isLaptop
   ?`<tr><td><strong>${h.year}</strong><div class="gc-term-stack-term">${h.term.label}</div><div class="gc-term-stack-period">${h.from} – ${h.to}</div></td><td class="num">${moneyFmt(h.positive)}</td><td class="num">${moneyFmt(h.negative)}</td><td><div><strong>${moneyFmt(h.net)}</strong></div><div class="gc-term-stack-records">${h.count} RECORDS</div></td><td><button type="button" class="soft small" data-gc-view-term="${h.year}" data-gc-view-term-no="${h.term.key}">VIEW</button></td></tr>`
   :`<tr><td><strong>${h.year}</strong></td><td>${h.term.label}</td><td>${h.from} – ${h.to}</td><td class="num">${moneyFmt(h.positive)}</td><td class="num">${moneyFmt(h.negative)}</td><td class="num"><strong>${moneyFmt(h.net)}</strong></td><td class="num">${h.count}</td><td><button type="button" class="soft small" data-gc-view-term="${h.year}" data-gc-view-term-no="${h.term.key}">VIEW</button></td></tr>`).join('');
  const historyHead=isLaptop?'<thead><tr><th>YEAR / FINANCIAL TERM</th><th class="num">POSITIVES</th><th class="num">NEGATIVES</th><th>NET / RECORDS</th><th>ACTION</th></tr></thead>':'<thead><tr><th>YEAR</th><th>FINANCIAL TERM</th><th>PERIOD</th><th class="num">TOTAL POSITIVES</th><th class="num">TOTAL NEGATIVES</th><th class="num">NET POSITION</th><th class="num">RECORDS</th><th></th></tr></thead>';
  const table=$('gcTermHistoryRows');if(table)table.innerHTML=`<div class="gc-term-table-scroll"><table class="gc-term-table${isLaptop?' gc-term-laptop-table':''}">${historyHead}<tbody>${body||`<tr><td colspan="${isLaptop?5:8}">No dated company records are available yet.</td></tr>`}</tbody></table></div>`;
  if($('gcTermHistoryPositives'))$('gcTermHistoryPositives').textContent=moneyFmt(active.positive);if($('gcTermHistoryNegatives'))$('gcTermHistoryNegatives').textContent=moneyFmt(active.negative);if($('gcTermHistoryNet'))$('gcTermHistoryNet').textContent=moneyFmt(active.net);if($('gcTermHistoryCount'))$('gcTermHistoryCount').textContent=String(active.count);if($('gcTermHistoryHeading'))$('gcTermHistoryHeading').textContent=`${terms.find(t=>t.key===activeTerm)?.label||'FINANCIAL TERM'} · ${activeYear} · ${activeBounds.from} TO ${activeBounds.to}`;
  const detail=$('gcTermHistoryDetailRows');if(detail){const sorted=activeRows.slice().sort((a,b)=>String(b.date).localeCompare(String(a.date)));const detailHead=isLaptop?'<thead><tr><th>DATE / SECTION</th><th>DESCRIPTION</th><th>TYPE</th><th class="num">AMOUNT</th></tr></thead>':'<thead><tr><th>DATE</th><th>SECTION</th><th>DESCRIPTION</th><th>TYPE</th><th class="num">AMOUNT</th></tr></thead>';const detailRows=sorted.map(r=>isLaptop?`<tr><td><strong>${safe(String(r.date).slice(0,10))}</strong><div>${safe(r.area||'Other')}</div></td><td>${safe(r.description||'Company movement')}</td><td>${String(r.type).toLowerCase()==='income'?'POSITIVE':'NEGATIVE'}</td><td class="num">${moneyFmt(r.amount)}</td></tr>`:`<tr><td>${safe(String(r.date).slice(0,10))}</td><td>${safe(r.area||'Other')}</td><td>${safe(r.description||'Company movement')}</td><td>${String(r.type).toLowerCase()==='income'?'POSITIVE':'NEGATIVE'}</td><td class="num">${moneyFmt(r.amount)}</td></tr>`).join('');detail.innerHTML=`<div class="gc-term-table-scroll"><table class="gc-term-table gc-term-detail-table${isLaptop?' gc-term-laptop-table':''}">${detailHead}<tbody>${detailRows||`<tr><td colspan="${isLaptop?4:5}">No company movements recorded in this term.</td></tr>`}</tbody></table></div>`}
  const csvBtn=$('gcTermHistoryExport');if(csvBtn)csvBtn.onclick=()=>{const data=[['Date','Section','Description','Type','Amount'],...activeRows.slice().sort((a,b)=>String(a.date).localeCompare(String(b.date))).map(r=>[String(r.date).slice(0,10),r.area||'Other',r.description||'Company movement',r.type,r.amount])];const csv=data.map(row=>row.map(v=>'"'+String(v??'').replace(/"/g,'""')+'"').join(',')).join('\r\n');const url=URL.createObjectURL(new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download=`grateful-collective-${activeYear}-financial-term-${activeTerm}-history.csv`;void 0;setTimeout(()=>URL.revokeObjectURL(url),1000)};
 }
 function mount(){const page=$('page-reports');if(!page||$('gcCompanyTermHistory'))return;const section=document.createElement('section');section.className='gc-term-history panel';section.id='gcCompanyTermHistory';section.innerHTML=`<div class="gc-term-history-top"><div><h3>COMPANY HISTORY BY FINANCIAL TERM</h3><div class="gc-term-history-periods">FINANCIAL TERM 1 · JAN–APR &nbsp; | &nbsp; FINANCIAL TERM 2 · MAY–AUG &nbsp; | &nbsp; FINANCIAL TERM 3 · SEP–DEC</div></div><div class="gc-term-history-controls"><label>YEAR<select id="gcTermHistoryYear"></select></label><label>FINANCIAL TERM<select id="gcTermHistoryTerm"><option value="1">FINANCIAL TERM 1 · JAN–APR</option><option value="2">FINANCIAL TERM 2 · MAY–AUG</option><option value="3">FINANCIAL TERM 3 · SEP–DEC</option></select></label><span id="gcTermHistoryExport" data-gc-csv-removed="true" hidden></span></div></div><div class="cards gc-term-history-kpis"><div class="card"><div class="statlabel">TOTAL POSITIVES</div><div class="statvalue" id="gcTermHistoryPositives">K0.00</div></div><div class="card"><div class="statlabel">TOTAL NEGATIVES</div><div class="statvalue" id="gcTermHistoryNegatives">K0.00</div></div><div class="card"><div class="statlabel">NET POSITION</div><div class="statvalue" id="gcTermHistoryNet">K0.00</div></div><div class="card"><div class="statlabel">RECORDS</div><div class="statvalue" id="gcTermHistoryCount">0</div></div></div><h4 id="gcTermHistoryHeading"></h4><div id="gcTermHistoryDetailRows"></div><h4>ALL FINANCIAL TERM HISTORY</h4><div id="gcTermHistoryRows"></div>`;const company=$('gcCompanyTotalsReport');if(company)company.insertAdjacentElement('afterend',section);else page.appendChild(section);yearSelectInit();render()}
 function yearSelectInit(){const y=$('gcTermHistoryYear');if(y)y.value=String(new Date().getFullYear())}
 function onView(e){const b=e.target.closest('[data-gc-view-term]');if(!b)return;if($('gcTermHistoryYear'))$('gcTermHistoryYear').value=b.dataset.gcViewTerm;if($('gcTermHistoryTerm'))$('gcTermHistoryTerm').value=b.dataset.gcViewTermNo;render();$('gcTermHistoryHeading')?.scrollIntoView({behavior:'smooth',block:'nearest'})}
 document.addEventListener('DOMContentLoaded',mount);setTimeout(mount,0);const observer=new MutationObserver(()=>{if(!$('gcCompanyTermHistory'))mount()});observer.observe(document.body,{childList:true,subtree:true});
 document.addEventListener('change',e=>{if(['gcTermHistoryYear','gcTermHistoryTerm'].includes(e.target?.id))render()});document.addEventListener('click',onView);window.addEventListener('gcCompanyMovementsUpdated',render);
 const oldPage=window.page;if(typeof oldPage==='function'&&!oldPage.__gcTermHistoryWrapped){const wrapped=async function(...args){const result=await oldPage.apply(this,args);if(args[0]==='reports'){mount();render()}return result};wrapped.__gcTermHistoryWrapped=true;window.page=wrapped}
})();
;
/* GC bundle script 32: gc-card-calculation-help-js */
(function(){
 'use strict';
 const byId=id=>document.getElementById(id);
 const help=byId('gcShortcutHelp');
 const helpToggle=byId('gcShortcutHelpToggle');
 const helpClose=byId('gcShortcutHelpClose');
 const dialog=help?.querySelector('.gc-shortcut-dialog');
 if(!help||!dialog)return;
 const escapeHtml=v=>String(v??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
 const definitions={
  ids:{
   gcPredictorCurrent:{group:'Dashboard Predictor',title:'CURRENT RECORDED FUNDS',formula:'The combined recorded balances of Bank, Cash, Airtel Money and MTN MoMo as of today.',detail:'Calculated from the recorded account movements and eligible linked receipts and payments up to today. Transfers move money between channels and are not new income or expenses. This is the website ledger balance, not a live bank or mobile-money balance.'},
   gcPredictorFuture:{group:'Dashboard Predictor',title:'FUTURE SAVED MOVEMENTS',formula:'Combined recorded account balance on the selected prediction date minus CURRENT RECORDED FUNDS.',detail:'Includes eligible transactions and receipts or payments already saved with dates after today and up to the selected prediction date. It is a net movement: future saved income increases it and future saved expenses or payments reduce it. The system does not invent future sales, rent receipts or other unrecorded income.'},
   gcPredictorDeductions:{group:'Dashboard Predictor',title:'EXPECTED DAILY SUPPLIER DEDUCTIONS',formula:'Estimated automatic daily supplier repayments due after today and up to the selected date that are not already recorded as future payments.',detail:'Uses eligible daily repayment arrangements, their start dates, remaining payable balances and any applicable daily interest. If a future instalment is already saved, it is included under FUTURE SAVED MOVEMENTS and is not deducted again here. This figure is displayed as a negative amount because it reduces company funds.'},
   gcPredictorTotal:{group:'Dashboard Predictor',title:'PROJECTED COMPANY FUNDS',formula:'CURRENT RECORDED FUNDS + FUTURE SAVED MOVEMENTS − EXPECTED DAILY SUPPLIER DEDUCTIONS.',detail:'The projected combined Bank, Cash, Airtel Money and MTN MoMo ledger balance on the selected date. It uses saved future movements and estimates only automatic daily supplier repayments that are not already saved. It is an estimate, not a guaranteed future balance.'},
   gcDashLeftToPay:{group:'Dashboard & payroll',title:'LEFT TO PAY',formula:'Sum of the remaining net pay for payroll records in the selected payroll month whose status is not PAID.',detail:'Each included record contributes max(0, net pay). The month is taken from the Payroll period selector. When shown on the Dashboard, the payroll section refreshes this same card value.'},
   gcDashOutstanding:{group:'Dashboard & school',title:'OUTSTANDING SCHOOL FEES',formula:'For every pupil: use the saved grade-fee schedule, subtract matched tuition receipts through today (including any residual pupil-register payment total), and add the non-negative balances.',detail:'The calculation matches recorded School tuition transactions to each pupil and includes the remaining amount_paid total only once. Test fees, form fees and newcomer requirement payments are separate and are not included in tuition arrears.'},
   gcDashRentOutstanding:{group:'Dashboard & rentals',title:'OUTSTANDING RENT',formula:'Add the positive unpaid balance for each rental period whose due date is today or earlier.',detail:'A rental period balance is max(0, monthly rent − rent payments linked to that unit and period). Future periods are excluded. A period due today is included.'},
   income:{group:'Dashboard & company performance',title:'TOTAL POSITIVES',formula:'Sum the consolidated company movements in the selected date range, including cash income and non-cash increases/releases in operating receivables and liabilities.',detail:'Trade receivables, tuition arrears, rent arrears and shop credit are included when they arise; collections reduce the receivable adjustment so receipts are not counted twice. Bank, Cash, Airtel Money and MTN MoMo balances remain cash-only.'},
   expenses:{group:'Dashboard & company performance',title:'TOTAL NEGATIVES',formula:'Add all company movements classified as EXPENSE inside the Dashboard’s selected date range.',detail:'This includes expense transactions, paid payroll, supplier/payable payments and shop refunds from the company movement list. Linked or matching entries are suppressed to avoid double-counting.'},
   net:{group:'Dashboard & company performance',title:'NET BALANCE',formula:'Accrual-adjusted TOTAL POSITIVES − TOTAL NEGATIVES.',detail:'Includes non-cash working-capital adjustments. It is an operating position, not the amount of money currently available in bank, cash or mobile-money accounts.'},
   channelBank:{group:'Dashboard & money channels',title:'BANK',formula:'Net recorded Bank movements: money in − money out, adjusted for transfers.',detail:'Includes ledger movements and eligible linked rent, school, supplier, payroll and shop records paid through Bank. Matching or linked records are not counted twice. Transfers increase the receiving channel and reduce the sending channel. This is a movement-based recorded balance, not the actual balance entered during reconciliation.'},
   channelCash:{group:'Dashboard & money channels',title:'CASH',formula:'Net recorded Cash movements: money in − money out, adjusted for transfers.',detail:'Includes ledger movements and eligible linked receipts/payments made through Cash, without double-counting mirrored records. Transfers are included as movements between channels. Compare it with the actual balance in the reconciliation panel.'},
   channelAirtel:{group:'Dashboard & money channels',title:'AIRTEL MONEY',formula:'Net recorded Airtel Money movements: money in − money out, adjusted for transfers.',detail:'Uses the payment method/channel stored on ledger and eligible linked operational records. Mirrored records are matched to avoid double-counting. This is a recorded movement balance, not a live wallet balance.'},
   channelMtn:{group:'Dashboard & money channels',title:'MTN MOMO',formula:'Net recorded MTN MoMo movements: money in − money out, adjusted for transfers.',detail:'Uses the payment method/channel stored on ledger and eligible linked operational records. Mirrored records are matched to avoid double-counting. This is a recorded movement balance, not a live wallet balance.'},
   tuckTotal:{group:'Shops',title:'GROCERY STORE',formula:'Grocery Store income transactions − Grocery Store expense transactions.',detail:'Uses Shop-area transaction rows recorded under the Grocery Store business area.'},
   saloonTotal:{group:'Shops',title:'SALOON',formula:'Saloon income transactions − Saloon expense transactions.',detail:'Uses transaction rows in the Shop area whose category begins with “SALOON |”.'},
   groceryTotal:{group:'Shops',title:'GROCERY',formula:'Grocery income transactions − Grocery expense transactions.',detail:'Uses transaction rows in the Shop area whose category begins with “GROCERY |”.'},
   shopsNet:{group:'Shops',title:'TOTAL SHOP NET',formula:'Grocery Store net + Saloon net + Grocery net.',detail:'Each shop net is its recorded income minus its recorded expenses. The total is the sum of those three shop results.'},
   payTotal:{group:'Trade payables',title:'TOTAL INVOICED',formula:'Sum of all supplier invoice amounts + supplier opening balances.',detail:'This is the gross amount recorded on invoices plus opening balances entered on supplier records. It is not reduced by payments.'},
   payRealOutstanding:{group:'Trade payables',title:'REAL OUTSTANDING',formula:'Use the same unpaid invoice and opening-balance calculation as OUTSTANDING, but include only suppliers marked IMMEDIATE. All balances belonging to suppliers marked NON IMMEDIATE are excluded.',detail:'Edit a supplier and set Payment priority to NON IMMEDIATE to exclude all that supplier’s invoice balances and opening balance from this card. The ordinary OUTSTANDING card continues to include every supplier.'},
   payOutstanding:{group:'Trade payables',title:'OUTSTANDING',formula:'Sum of max(0, invoice amount − payments recorded against that invoice) + supplier opening balances.',detail:'Payments are matched by payable_id. The supplier opening balance is added separately.'},
   payOverdue:{group:'Trade payables',title:'OVERDUE BALANCE',formula:'Add the remaining balance of each invoice with a due date earlier than today.',detail:'Invoices due today are not yet included in this overdue figure. Fully paid invoices contribute zero.'},
   payCount:{group:'Trade payables',title:'UNPAID INVOICES',formula:'Count of supplier invoices whose calculated outstanding balance is greater than zero.',detail:'Supplier opening balances are not counted as invoices in this count.'},
   payDueSoon:{group:'Trade payables',title:'DUE IN 7 DAYS',formula:'Add the remaining balances of unpaid invoices due from today through the next seven days, inclusive.',detail:'Fully paid invoices and invoices outside that due-date window are excluded.'},
   payPaidMonth:{group:'Trade payables',title:'PAID THIS MONTH',formula:'Sum of supplier payment records dated in the current calendar month.',detail:'Uses payment_date on payable payment records.'},
   pupilCount:{group:'School & pupils',title:'REGISTERED PUPILS',formula:'Count of pupil records currently loaded in the Pupil Register.',detail:'This is a record count; it does not count test payment rows.'},
   pupilClassCount:{group:'School & pupils',title:'CLASSES',formula:'Count of the listed school classes that have at least one registered pupil.',detail:'A class is counted once, regardless of how many pupils are in it.'},
   classPupilCounts:{group:'School & pupils',title:'NUMBER OF PUPILS IN EACH CLASS',formula:'For each listed class, count pupil records whose class_name matches that class.',detail:'Each pupil is counted in their assigned class. Empty classes show zero.'},
   testCount:{group:'School & pupils',title:'TESTS RECORDED',formula:'Count of test records in the Tests Register.',detail:'This counts tests that have been created, not test payments.'},
   testPaymentCount:{group:'School & pupils',title:'PAYMENTS RECORDED',formula:'Count of all test-fee payment records, regardless of payment status.',detail:'Pending and paid records are both included in this count.'},
   testPaymentTotal:{group:'School & pupils',title:'TEST FEES RECEIVED',formula:'Sum of test payment amounts whose payment status is PAID.',detail:'Pending test-fee payment records are excluded from the amount received.'},
   schoolExpenseTotal:{group:'School & expenses',title:'SCHOOL EXPENSES IN SELECTED VIEW',formula:'Sum of School-area transaction rows classified as EXPENSE after the selected category and search filters.',detail:'Only matching School expense transactions are included in the total.'},
   schoolExpenseCount:{group:'School & expenses',title:'NUMBER OF RECORDS',formula:'Count of School-area expense transactions matching the selected category and search filters.',detail:'Each matching expense transaction is one record.'},
   workerCount:{group:'Workers & payroll',title:'REGISTERED WORKERS',formula:'Count of worker records loaded in the Worker Register.',detail:'The underlying count includes active and inactive worker records.'},
   payrollTotal:{group:'Workers & payroll',title:'LEFT TO PAY',formula:'For the selected payroll month, add max(0, net pay) for every payroll record whose status is not PAID.',detail:'The selected month is based on the Pay period selector. Records with any status other than PAID are included in this total.'},
   payrollPaid:{group:'Workers & payroll',title:'PAID THIS PERIOD',formula:'Sum of net_pay for payroll records in the selected payroll month with status PAID.',detail:'Unpaid and pending payroll records are excluded.'},
   payrollPending:{group:'Workers & payroll',title:'PENDING PAYMENTS',formula:'Count of payroll records in the selected payroll month whose status is not PAID.',detail:'This counts records, not workers; a worker may have more than one record.'},
   napsaCompanyTotal:{group:'Workers & payroll',title:'TEACHER NAPSA RETURNS',formula:'Not calculated in this payroll summary card; it is currently displayed as a dash.',detail:'Teacher NAPSA is handled in the separate Teacher NAPSA Return Details register. Use the return register for the recorded return values.'},
   napsaEmployeeTotal:{group:'Workers & payroll',title:'STATUTORY RETURN REGISTER',formula:'Not calculated in this payroll summary card; it is currently displayed as a dash.',detail:'Use the separate Teacher NAPSA Return Details register for statutory return information.'},
   napsaOtherTotal:{group:'Workers & payroll',title:'SEPARATE PAYROLL REGISTER',formula:'Not calculated in this payroll summary card; it is currently displayed as a dash.',detail:'Ordinary payroll is maintained separately from the Teacher NAPSA Return Details register.'},
   rIn:{group:'Reports',title:'PERIOD INCOME',formula:'Consolidated income movements in the selected date range. Linked operational and accounting rows are counted once.',detail:'Paid rent, test, shop, payroll and supplier-related entries are matched against ledger transactions to avoid duplicate totals. Pupil Amount Paid is stored as a cumulative figure without individual payment dates; use dated School Income transactions for accurate month-by-month pupil-fee reporting.'},
   rOut:{group:'Reports',title:'PERIOD EXPENSES',formula:'Consolidated expense movements in the selected date range, plus unlinked shop cost-of-goods-sold and stock-loss entries.',detail:'Linked payroll and supplier-payment entries are matched against accounting transactions to avoid duplicate totals. Paid payroll is dated by its actual payment date.'},
   rNet:{group:'Reports',title:'PERIOD NET',formula:'PERIOD INCOME − PERIOD EXPENSES.',detail:'Uses the same date range and source groups as the Period Income and Period Expenses cards.'},
   rExpensesSummary:{group:'Reports',title:'EXPENSES SUMMARY',formula:'Sum of expense transaction rows within the selected report date range.',detail:'This card uses ordinary transaction records only; payable payments and payroll are shown separately in the period-expenses calculation.'},
   rSchoolExpenses:{group:'Reports',title:'SCHOOL EXPENSES',formula:'Sum of selected-period transactions where area is School and type is EXPENSE.',detail:'These expenses are included in the period expenses total as part of the transaction total.'},
   rSchoolExpensesOps:{group:'Reports',title:'SCHOOL EXPENSES',formula:'Sum of selected-period transactions where area is School and type is EXPENSE.',detail:'This is repeated in the School Operations summary for convenience; it is not an additional amount.'},
   rRentalsSummary:{group:'Reports',title:'RENTALS SUMMARY',formula:'Sum of rent payment records dated within the selected report date range.',detail:'Uses rent payment amounts and payment dates.'},
   rShopsSummary:{group:'Reports',title:'SHOPS SUMMARY',formula:'Shop income movements within the selected report date range, including linked shop receipts and credit payments counted once.',detail:'Uses the consolidated company movement list.'},
   rPayablesSummary:{group:'Reports',title:'TRADE PAYABLES',formula:'Sum of current outstanding invoice balances across all supplier invoices.',detail:'Calculated as invoice amount less payments against that invoice, floored at zero. This card is a current balance and is not restricted to the selected report dates.'},
   rTestFees:{group:'Reports',title:'TEST FEES RECEIVED',formula:'Sum of PAID test-fee payment records dated within the selected report date range.',detail:'Pending test-fee payments are excluded.'},
   rPayroll:{group:'Reports',title:'PAYROLL NET',formula:'Sum of net_pay for all payroll records whose pay_period falls within the selected report date range.',detail:'This School Operations card includes records regardless of payment status. The Period Expenses card includes paid payroll only.'},
   rPeople:{group:'Reports',title:'PUPILS / WORKERS',formula:'Total registered pupil records / total worker records.',detail:'These are current register counts and are not restricted by the report date range.'},
   gcReportDetailCount:{group:'Reports',title:'MATCHING RECORDS',formula:'Count of ordinary transaction rows matching the current search, business-area, type and date filters.',detail:'This filtered analysis table shows ordinary transaction records only; it does not include separate rent, test, payroll or supplier-payment tables.'},
   gcReportDetailIncome:{group:'Reports',title:'FILTERED INCOME',formula:'Sum of INCOME amounts in ordinary transaction rows matching the current report filters.',detail:'The filter includes date range, business area, transaction type and search text.'},
   gcReportDetailExpenses:{group:'Reports',title:'FILTERED EXPENSES',formula:'Sum of EXPENSE amounts in ordinary transaction rows matching the current report filters.',detail:'The filter includes date range, business area, transaction type and search text.'},
   gcReportDetailNet:{group:'Reports',title:'FILTERED NET',formula:'FILTERED INCOME − FILTERED EXPENSES.',detail:'Both figures are calculated from the same filtered ordinary transaction rows.'},
   gcCompanyReportPositives:{group:'Reports & company history',title:'TOTAL POSITIVES',formula:'Accrual-adjusted consolidated positives between the report From and To dates.',detail:'Includes changes in trade, school, rent and shop receivables; liability movements and shop cost-of-goods-sold/stock losses are also included in the paired totals.'},
   gcCompanyReportNegatives:{group:'Reports & company history',title:'TOTAL NEGATIVES',formula:'Sum of EXPENSE company movements between the report From and To dates.',detail:'Company movements include ordinary expenses plus eligible supplier/payable payments, paid payroll and shop refunds, with matching entries suppressed.'},
   gcCompanyReportNet:{group:'Reports & company history',title:'NET COMPANY POSITION',formula:'TOTAL POSITIVES − TOTAL NEGATIVES.',detail:'Uses the date-filtered company movement list shown in the Company Totals report.'},
   gcExpReportTotal:{group:'Expenses',title:'APPROVED EXPENSES',formula:'Sum of expense records in the selected date range and business area whose status is APPROVED or PAID.',detail:'Pending and rejected expenses are excluded.'},
   gcExpReportCount:{group:'Expenses',title:'RECORDS',formula:'Count of expense records included in the Approved Expenses total.',detail:'Only records matching the selected date range and business area with status Approved or Paid are counted.'},
   gcTermHistoryPositives:{group:'Company history by financial term',title:'TOTAL POSITIVES',formula:'Sum of accrual-adjusted positive company movements dated within the selected financial term.',detail:'Includes working-capital movements alongside cash income. Term 1 is January–April, Term 2 is May–August, and Term 3 is September–December.'},
   gcTermHistoryNegatives:{group:'Company history by financial term',title:'TOTAL NEGATIVES',formula:'Sum of accrual-adjusted negative company movements dated within the selected financial term.',detail:'Includes incurred liabilities, stock costs/losses and cash expenses, net of liability releases. Term 1 is January–April, Term 2 is May–August, and Term 3 is September–December.'},
   gcTermHistoryNet:{group:'Company history by financial term',title:'NET POSITION',formula:'FINANCIAL TERM TOTAL POSITIVES − FINANCIAL TERM TOTAL NEGATIVES.',detail:'Uses the selected year and selected four-month FINANCIAL TERM.'},
   gcTermHistoryCount:{group:'Company history by financial term',title:'RECORDS',formula:'Count of dated company movement records inside the selected year and financial-term boundaries.',detail:'Each dated company movement included in that term counts once.'},
   gcLiabilityTotal:{group:'Liabilities',title:'TOTAL COMPANY LIABILITIES',formula:'Trade payables + supplier opening balances + approved payroll obligations + other registered liability balances.',detail:'This consolidates the supplier, payroll and other-liability registers. Existing supplier invoices and approved payroll stay in their original registers and are not re-entered as duplicate liability records.'},
   gcLiabilityCurrent:{group:'Liabilities',title:'CURRENT · DUE WITHIN 12 MONTHS',formula:'Current supplier invoice balances + supplier opening balances + approved payroll + other registered liabilities classified as Current.',detail:'A due date more than 365 days ahead is Long-term. A missing due date or a date no more than 365 days ahead is Current. Overdue current balances remain in this card.'},
   gcLiabilityLongTerm:{group:'Liabilities',title:'LONG-TERM · OVER 12 MONTHS',formula:'Unpaid supplier invoices and other registered liabilities with a due date more than 365 days ahead.',detail:'Supplier opening balances and approved payroll are included in Current, not Long-term. This card uses the due dates saved on the underlying records.'},
   gcLiabilityOverdue:{group:'Liabilities',title:'OVERDUE',formula:'Outstanding balances for supplier invoices, approved payroll and other registered liabilities whose known due dates are earlier than today.',detail:'A liability without a due date is not labelled overdue. Payroll uses its pay period as the due date for this summary.'},
   gcLiabilityDue30:{group:'Liabilities',title:'DUE IN NEXT 30 DAYS',formula:'Unpaid supplier invoices and other registered liabilities, plus approved payroll, with due dates from today through the next 30 days.',detail:'The date range is inclusive. Items already overdue are shown in OVERDUE rather than being counted here.'},
   gcLiabilityTrade:{group:'Liabilities',title:'TRADE PAYABLES + SUPPLIER OPENING BALANCES',formula:'Outstanding balances on supplier invoices plus opening balances owed to suppliers.',detail:'These amounts remain managed in Trade Payables and the supplier register. Do not create another liability entry for the same supplier debt.'},
   gcLiabilityPayroll:{group:'Liabilities',title:'APPROVED PAYROLL OBLIGATIONS',formula:'Sum of net pay for payroll records whose status is APPROVED.',detail:'Approved payroll is consolidated from the Payroll register and is not re-entered as a separate liability. The summary uses the approved obligation amount.'},
   gcLiabilityOther:{group:'Liabilities',title:'OTHER REGISTERED LIABILITIES',formula:'Original principal + configured accrued interest − recorded repayments, floored at zero.',detail:'The calculation applies repayments to accrued interest first and then principal. Interest is accrued only when a positive annual rate, a valid start date and a duration are entered.'}
  },
  labels:{
   'LEFT TO PAY':{group:'Workers & payroll',title:'LEFT TO PAY',formula:'For the selected payroll month, add max(0, net pay) for each payroll record whose status is not PAID.',detail:'The total is based on payroll records and their net_pay values.'},
   'OUTSTANDING SCHOOL FEES':{group:'Dashboard & school',title:'OUTSTANDING SCHOOL FEES',formula:'For each pupil: max(0, class fee schedule − pupil amount paid). Add all pupil balances.',detail:'The class is matched to its saved grade-fee schedule. A pupil without a matching fee schedule contributes zero.'},
   'OUTSTANDING RENT':{group:'Dashboard & rentals',title:'OUTSTANDING RENT',formula:'Add positive rental-period balances whose due date is today or earlier.',detail:'Period balance = max(0, monthly rent − payments linked to that rental unit and period). Future due dates are excluded.'},
   'TOTAL POSITIVES':{group:'Company performance',title:'TOTAL POSITIVES',formula:'Sum of INCOME company movements in the selected date range, year or financial term.',detail:'The exact range depends on the card: Dashboard date filter, Report date filter or selected Company History term. Linked receipts are deduplicated.'},
   'TOTAL NEGATIVES':{group:'Company performance',title:'TOTAL NEGATIVES',formula:'Sum of EXPENSE company movements in the selected date range, year or financial term.',detail:'The exact range depends on the card: Dashboard date filter, Report date filter or selected Company History term. Linked payments are deduplicated.'},
   'NET BALANCE':{group:'Company performance',title:'NET BALANCE',formula:'TOTAL POSITIVES − TOTAL NEGATIVES.',detail:'Both totals use the same date filter.'},
   'NET POSITION':{group:'Company performance',title:'NET POSITION',formula:'TOTAL POSITIVES − TOTAL NEGATIVES for the selected financial term.',detail:'Term 1: January–April; Term 2: May–August; Term 3: September–December.'},
   'REGISTERED PUPILS':{group:'School & pupils',title:'REGISTERED PUPILS',formula:'Count of pupil records currently loaded in the Pupil Register.',detail:'This counts pupil records, not payment records.'},
   'CLASSES':{group:'School & pupils',title:'CLASSES',formula:'Count of listed classes containing at least one registered pupil.',detail:'Each class is counted once.'},
   'NUMBER OF PUPILS IN EACH CLASS':{group:'School & pupils',title:'NUMBER OF PUPILS IN EACH CLASS',formula:'Count pupil records for each class_name.',detail:'Each class box shows the number of pupil records assigned to that class.'},
   'PAYMENTS RECORDED':{group:'School & pupils',title:'PAYMENTS RECORDED',formula:'Count of all test-fee payment records, regardless of payment status.',detail:'This is a count of payment rows.'},
   'TEST FEES RECEIVED':{group:'School & pupils',title:'TEST FEES RECEIVED',formula:'Sum of test-fee payment amounts with status PAID.',detail:'Pending records are excluded.'},
   'SCHOOL EXPENSES IN SELECTED VIEW':{group:'School & expenses',title:'SCHOOL EXPENSES IN SELECTED VIEW',formula:'Sum of School-area expense transactions matching the chosen category and search filters.',detail:'Only matching School expense rows are included.'},
   'NUMBER OF RECORDS':{group:'School & expenses',title:'NUMBER OF RECORDS',formula:'Count of School expense transactions matching the selected filters.',detail:'Each matching transaction counts once.'},
   'REGISTERED WORKERS':{group:'Workers & payroll',title:'REGISTERED WORKERS',formula:'Count of worker records loaded in the Worker Register.',detail:'Includes active and inactive worker records.'},
   'PAID THIS PERIOD':{group:'Workers & payroll',title:'PAID THIS PERIOD',formula:'Sum of net_pay for payroll records in the selected payroll month with status PAID.',detail:'Unpaid and pending records are excluded.'},
   'PENDING PAYMENTS':{group:'Workers & payroll',title:'PENDING PAYMENTS',formula:'Count payroll records in the selected payroll month whose status is not PAID.',detail:'Counts records, not unique workers.'},
   'TEACHER NAPSA RETURNS':{group:'Workers & payroll',title:'TEACHER NAPSA RETURNS',formula:'This card is not calculated in the payroll summary and currently displays a dash.',detail:'Use the separate Teacher NAPSA Return Details register.'},
   'STATUTORY RETURN REGISTER':{group:'Workers & payroll',title:'STATUTORY RETURN REGISTER',formula:'This card is not calculated in the payroll summary and currently displays a dash.',detail:'Use the separate Teacher NAPSA Return Details register.'},
   'SEPARATE PAYROLL REGISTER':{group:'Workers & payroll',title:'SEPARATE PAYROLL REGISTER',formula:'This card is not calculated in the payroll summary and currently displays a dash.',detail:'Ordinary payroll is maintained separately from the Teacher NAPSA Return Details register.'},
   'PERIOD INCOME':{group:'Reports',title:'PERIOD INCOME',formula:'Income transactions + rent payments + paid test-fee payments in the selected date range.',detail:'Each source uses its own activity date.'},
   'PERIOD EXPENSES':{group:'Reports',title:'PERIOD EXPENSES',formula:'Expense transactions + supplier payments + paid payroll net pay in the selected date range.',detail:'Each source uses its own transaction or payment date.'},
   'PERIOD NET':{group:'Reports',title:'PERIOD NET',formula:'PERIOD INCOME − PERIOD EXPENSES.',detail:'Uses the same date range as the two period totals.'},
   'EXPENSES SUMMARY':{group:'Reports',title:'EXPENSES SUMMARY',formula:'Sum of expense transaction rows in the selected date range.',detail:'Ordinary transaction records only.'},
   'SCHOOL EXPENSES':{group:'Reports',title:'SCHOOL EXPENSES',formula:'Sum of selected-period School-area transactions classified as EXPENSE.',detail:'Included in the period-expenses total.'},
   'RENTALS SUMMARY':{group:'Reports',title:'RENTALS SUMMARY',formula:'Sum of rent payment amounts in the selected report date range.',detail:'Uses rent payment dates.'},
   'SHOPS SUMMARY':{group:'Reports',title:'SHOPS SUMMARY',formula:'Sum of Shop-area income transactions in the selected report date range.',detail:'Based on recorded Shop income transaction rows.'},
   'TRADE PAYABLES':{group:'Reports',title:'TRADE PAYABLES',formula:'Sum of current outstanding supplier invoice balances.',detail:'Invoice amount minus recorded payments, floored at zero, for each invoice.'},
   'PAYROLL NET':{group:'Reports',title:'PAYROLL NET',formula:'Sum of net_pay for payroll records whose pay_period falls in the selected report date range.',detail:'This card includes all statuses; Period Expenses includes PAID payroll only.'},
   'PUPILS / WORKERS':{group:'Reports',title:'PUPILS / WORKERS',formula:'Current pupil record count / current worker record count.',detail:'These are current register totals, not restricted by report dates.'},
   'FILTERED INCOME':{group:'Reports',title:'FILTERED INCOME',formula:'Sum of income transaction rows matching the report search, area, type and date filters.',detail:'This analysis table includes ordinary transaction records only.'},
   'FILTERED EXPENSES':{group:'Reports',title:'FILTERED EXPENSES',formula:'Sum of expense transaction rows matching the report search, area, type and date filters.',detail:'This analysis table includes ordinary transaction records only.'},
   'FILTERED NET':{group:'Reports',title:'FILTERED NET',formula:'FILTERED INCOME − FILTERED EXPENSES.',detail:'Both figures use the same filtered ordinary transaction rows.'},
   'APPROVED EXPENSES':{group:'Expenses',title:'APPROVED EXPENSES',formula:'Sum of expenses in the selected date range and business area with status APPROVED or PAID.',detail:'Pending and rejected expenses are excluded.'},
   'RECORDS':{group:'Records',title:'RECORDS',formula:'Count of records included in the associated card or report.',detail:'The exact filters are shown in the section containing the card.'}
  }
 };
 const normalize=v=>String(v||'').replace(/\s+/g,' ').trim().toUpperCase();
 const allItems=[];
 const seen=new Set();
 Object.entries(definitions.ids).forEach(([id,item])=>{const key=item.group+'|'+item.title;if(!seen.has(key)){seen.add(key);allItems.push(item)}});
 Object.entries(definitions.labels).forEach(([label,item])=>{const key=item.group+'|'+item.title;if(!seen.has(key)){seen.add(key);allItems.push(item)}});
 const selected=document.createElement('section');selected.className='gc-calc-selected';selected.id='gcCalcSelected';selected.hidden=true;
 selected.innerHTML='<h3 id="gcCalcSelectedTitle"></h3><p class="gc-calc-formula" id="gcCalcSelectedFormula"></p><p id="gcCalcSelectedDetail"></p><div class="gc-calc-selected-actions"><button class="soft small" id="gcCalcShowAll" type="button">VIEW ALL CARD CALCULATIONS</button></div>';
 const index=document.createElement('section');index.className='gc-calc-index';index.id='gcCalcIndex';
 index.innerHTML='<h3>CARD CALCULATIONS</h3><p>Tap any heading to see the formula and what is included. The small ? beside each card opens its explanation directly.</p>';
 const groups=new Map();allItems.sort((a,b)=>(a.group+' '+a.title).localeCompare(b.group+' '+b.title)).forEach(item=>{if(!groups.has(item.group))groups.set(item.group,[]);groups.get(item.group).push(item)});
 groups.forEach((items,group)=>{
  const heading=document.createElement('div');heading.className='gc-calc-group';heading.textContent=group;index.appendChild(heading);
  items.forEach(item=>{const d=document.createElement('details');const sum=document.createElement('summary');sum.textContent=item.title;const p=document.createElement('p');p.textContent=item.formula+(item.detail?' '+item.detail:'');d.append(sum,p);index.appendChild(d)})
 });
 const fillInGroups=[{"title":"PREDICTOR","items":[["Date to predict","Choose the date for the company-funds projection. The default is today. You can select today or a future date up to ten years ahead; the Predictor recalculates when you change the date or press UPDATE PREDICTION."],["How the Predictor works","The Predictor starts with the recorded Bank, Cash, Airtel Money and MTN MoMo balances today. It adds the net effect of future-dated movements already saved in the system, then subtracts automatic daily supplier repayments expected before the selected date only when those repayments have not already been saved as future payments. It does not assume future sales, rent receipts or other income that has not been entered. The result is an estimate, not a guaranteed future balance."]]},{"title":"GENERAL RECORDS & MONEY","items":[["Date","The day the income, expense, payment or other activity took place. Use the actual activity date, not the date you happen to be entering it, unless they are the same."],["Business area","The part of the organisation responsible for the record, such as Administration, School, Rentals or a shop. It helps group records and reports."],["Category","A more specific description of the kind of income or expense, such as stationery, transport, utilities or sales. Choose the closest available category."],["Description","A brief explanation of what the money was received for, what was bought, or what activity the record represents."],["Amount (ZMW)","The value of the transaction in Zambian Kwacha. Enter a positive amount; select INCOME or EXPENSE separately where that choice is available."],["Transaction type","Indicates whether the entry is INCOME (money received by the company) or EXPENSE (money spent or owed by the company). Use the transfer form for movements between accounts."],["Supplier / payee","The person or business that supplied the goods or service, or the person who received the payment."],["Invoice / receipt reference","The identifying number printed on an invoice, receipt or other supporting document. Enter it exactly as shown so the record can be found later."],["Payment method","How the money was paid or received, for example Cash, Bank, Airtel Money, MTN MoMo or Cheque. Choose the channel actually used."],["Due date (if unpaid)","The date an unpaid amount is expected to be settled. Leave it blank when the item was paid immediately or no due date applies."],["Notes","Extra context that does not fit another field. Keep notes factual and avoid entering passwords, PINs or unnecessary sensitive personal information."],["Reference","A short number or label that helps identify or trace the entry, such as a bank reference, receipt number or internal reference."],["Receipt / invoice file","An optional photo or PDF of the supporting document. Upload a clear copy that matches the record; do not upload unrelated documents."],["Status","The current state of the record. Its meaning depends on the form: for example Pending, Approved, Paid, Rejected, Present or Absent. Read the options shown beside the field."],["ZMW","The currency code for Zambian Kwacha. Enter money amounts in Kwacha, not in another currency."]]},{"title":"DATES, PERIODS & ACCOUNT BALANCES","items":[["From / From date","The first date in a date-range filter. Records on this date are included."],["To / To date","The last date in a date-range filter. Records on this date are included."],["Dashboard period","Chooses which dates are included in Dashboard totals, such as this month, this year, a financial term, all recorded time or a custom range."],["Financial term","The four-month reporting period used by the financial performance charts: Term 1 is January–April, Term 2 is May–August and Term 3 is September–December. This is a reporting period and is not the same as the school teaching term."],["Year / Financial year","The calendar year used to group school, payroll or financial records. Select the year to which the activity belongs."],["Channel","The account or money location being reconciled, such as Bank, Cash, Airtel Money or MTN MoMo."],["Opening balance date (start of day)","The date from which the opening balance applies. The opening amount is treated as the balance at the beginning of that date; recorded movements dated from that date onward are added or deducted."],["Opening balance at start of date (ZMW)","The amount already held in that channel at the beginning of the selected opening-balance date, before that date's transactions."],["Actual balance (ZMW)","The amount you have physically checked in the bank account, cash box or mobile-money wallet at the time of reconciliation. It is compared with the balance calculated from recorded movements."],["From / To (transfer)","FROM is the account money leaves; TO is the account that receives it. Both must be different. Record a transfer here instead of calling it income or an expense."],["Reference / notes (transfer)","A short explanation or traceable reference for the transfer, such as a bank transfer number or the reason for moving the money."]]},{"title":"RENTAL RECORDS","items":[["Property / building","The name or description of the property or building being rented."],["Tenant name","The person or organisation renting the property. Use the tenant's full name or registered business name."],["Monthly rent (ZMW)","The agreed rent payable for one month, in Zambian Kwacha. Do not enter the total for several months here."],["Rental start date (monthly anniversary)","The date the tenancy begins. Its day of the month establishes the monthly rental cycle and due dates."],["Rent due day","The day of each month on which rent is expected. Enter the agreed day, not the date the tenant usually pays."],["Rental period start","The first date of a particular rent period. Use it to link a payment or rent schedule entry to the correct month or rental period."],["Tenant / property","Select or identify the tenant and the property the rent record belongs to. Check that both match the rental agreement."],["Receipt / reference / notes","The receipt number, payment reference or brief explanation for a rent payment."]]},{"title":"PUPILS & SCHOOL FEES","items":[["Pupil full name","The pupil's full name as it should appear in the school register and on reports."],["Class / grade","The class the pupil is enrolled in, for example Baby, Middle, Reception or a numbered Grade. Select the current class."],["Parent / guardian phone","A telephone number for the parent or guardian who should be contacted about the pupil."],["Tuition fees paid (ZMW)","The amount received for tuition only. This amount reduces the pupil's class tuition balance. A separate K20 form fee is added to total received when the FORM requirement is ticked; it does not reduce tuition outstanding."],["School fees in full / Full school fees (ZMW)","The full school-fee amount payable for the selected class or grade before subtracting payments already received."],["Pupil type","Shows whether the pupil is NEW / a NEWCOMER or NOT NEW. Newcomers have an additional requirements checklist."],["FORM requirement fee","K20 is received separately when FORM is ticked for a NEW / NEWCOMER pupil. It is included in total received but is not part of tuition fees or the tuition balance calculation."],["Date of birth","The pupil's birth date. Enter it using the date picker so age-related records are consistent."],["Guardian full name","The full name of the parent or person legally responsible for the pupil."],["Home address","The pupil's usual residential address. Include enough detail to identify the location."],["Emergency contact phone","A phone number to use if the parent or guardian cannot be reached in an urgent situation."],["Medical / welfare notes (optional, restricted)","Essential information needed to support the pupil's safety or welfare. This field is restricted; enter only relevant information and do not use it for general comments."],["School term","The school teaching term in which the pupil's enrolment or payment belongs. Select the term shown by the school's calendar. It is different from the four-month financial reporting term."],["Year","The school year to which the pupil's term, enrolment or payment record belongs."],["Method of payment","The channel used to pay the school fees, such as Cash, Bank or mobile money. Select the method actually used."],["Payment status","Indicates whether the payment has been received or is still pending. Choose the status that matches the money actually received."],["Requirements received","A completion indicator for the newcomer checklist. It should show complete only when all required items have actually been received."],["Ream of paper / Uniform / Form / Two big tissue / Soap","These are individual newcomer checklist items. Mark an item as received only after the pupil has supplied or been given that required item, according to the school's admission process."],["Grade","The grade name used when setting up the school's fee schedule. It must match the class / grade used in the pupil register."],["Attendance date","The date on which the pupil's attendance is being recorded."],["Pupil","Choose the existing pupil whose fee, test or attendance record you are entering."],["Linked test","The school test or assessment that this test-fee payment relates to. Select the correct test to keep its payment record connected."]]},{"title":"WORKERS, PAYROLL & NAPSA","items":[["Worker full name","The employee's full name as it appears in the worker register and payroll records."],["Job title","The employee's position or role, for example Teacher, Cleaner, Accountant or Manager."],["Basic salary / Basic pay (ZMW)","The employee's agreed base salary or base pay for the selected payroll period, before allowances, overtime, bonuses and deductions."],["Department / business area","The part of the organisation where the employee works, such as School, Administration or a shop."],["Employment type","The employee's work arrangement, such as Permanent, Contract, Part-time, Casual or Hourly."],["Pay frequency","How often the employee is normally paid, for example Monthly, Weekly, Daily or Hourly."],["Mobile number / Mobile number / contact","The employee's contact phone number. Enter a number that can be used to reach the employee."],["Start date","The date the employee began working for the organisation."],["Bank / payment provider","The bank or mobile-money provider through which the employee is paid, if this information is supplied."],["Account / mobile number","The bank-account or mobile-wallet number used to send the employee's pay. Check the digits carefully; never enter a PIN or password."],["Teacher / Owner","The person's classification for the Teacher NAPSA return details. Select the correct category for the person being reported."],["Employer Account Number","The employer's registered NAPSA account number used on the return."],["Return Year / Return Month","The year and month covered by the NAPSA return. They identify the reporting period, not the date you are typing the return."],["Employer contribution rate (%)","The percentage used to calculate the employer's NAPSA contribution. Enter the rate applicable to the return."],["Employee contribution rate (%)","The percentage used to calculate the employee's NAPSA contribution, which is deducted from the employee's gross wage as applicable."],["SSN/NRC","The worker's identifying number used for the statutory return. Treat it as confidential and enter it only for the authorised record."],["Surname / Firstname / Other Name","The worker's names in the separate name fields as required by the NAPSA return. Use the spelling shown on the official record."],["Gross Wage (ZMW)","The worker's wage before the employee's NAPSA contribution is deducted for the return period."],["Employer's Share / Employee Share","Calculated contribution amounts based on the gross wage and the corresponding rates. These are calculated fields; do not replace them with a guessed amount."],["Pay period date","The payroll month or date the pay run relates to. Use the correct period even when the salary is paid later."],["Allowances (ZMW)","Additional work-related amounts paid on top of basic pay, according to the employee's approved payroll details."],["Overtime (ZMW)","The money payable for approved overtime worked during the payroll period."],["Bonus (ZMW)","An additional performance or other bonus payable for the payroll period."],["Commission (ZMW)","Pay calculated from sales, targets or another agreed commission arrangement."],["Advance / loan deduction (ZMW)","The amount being deducted from this pay run to recover an advance or loan previously given to the worker."],["Other deductions (ZMW)","Any other authorised deduction not already entered in the dedicated advance / loan or NAPSA field. Keep a supporting explanation in the notes or payment record."],["Gross pay (calculated)","The total pay before deductions, calculated from basic pay plus the entered allowances, overtime, bonus and commission."],["Teacher NAPSA deduction (5% of basic salary)","The employee's Teacher NAPSA deduction calculated at 5% of basic salary under the site's Teacher payroll rule."],["Net pay (calculated)","The amount payable to the worker after the applicable deductions are subtracted from gross pay."],["Payroll status","Shows the stage of the payroll record, such as Pending Review, Approved or Paid. Set it to Paid only after payment has been made."],["Payment reference","The bank, mobile-money, cheque or other reference that identifies the salary payment."],["Hours worked","The number of ordinary working hours the employee worked on the attendance date."],["Overtime hours","The additional hours worked beyond the employee's normal hours on that date."],["Date issued","The date a staff advance or loan was given to the worker."],["Purpose","The reason the staff advance or loan was issued."],["Worker","Choose the existing employee to whom the payroll, attendance, advance or loan entry belongs."]]},{"title":"GROCERY STORE, SHOPS & STOCK","items":[["Shop","Select which shop or business unit the product, sale or stock record belongs to, such as Grocery Store, Saloon or Grocery."],["Product / service","The stock item or service being sold. Choose or enter the name customers will recognise."],["Product code / SKU","SKU means Stock Keeping Unit: an optional unique code you assign to distinguish one product from another."],["Barcode","The number encoded in the product's barcode. It is optional and helps identify the exact product."],["Category","The product group, such as Drinks, Food, Toiletries or Hair products. Use a consistent category for similar items."],["Supplier","The business or person from whom the stock item was purchased."],["Opening stock date","The date the starting quantity entered into the stock register applies."],["Opening quantity","The number of units you had in stock on the opening stock date."],["Unit cost (ZMW)","How much the business paid for one unit of the product. This is the purchase cost, not the customer price."],["Selling price (ZMW) / Unit selling price (ZMW)","The price charged to a customer for one unit of the product or service."],["Low-stock alert at / Low-stock alert quantity","The stock quantity at which the system should warn you that the product is running low. Set it to the minimum level you want to keep."],["Sale date","The date the customer made the purchase."],["Quantity","The number of units sold, restocked, damaged or expired, depending on the form you are completing."],["Discount (ZMW)","The amount subtracted from the sale price for the customer. Enter zero when no discount was given."],["Customer name / Customer name (optional)","The customer's name. It can be left blank for an ordinary walk-in sale when the form marks it optional."],["Customer phone / Customer phone (optional)","The customer's phone number, particularly useful when the sale is on credit or a follow-up is needed."],["Amount received (ZMW)","The money actually collected from the customer for this sale or credit payment. It may be less than the total where the customer still owes a balance."],["Credit sale","Choose the original sale for which you are now recording a later payment. Do not choose an unrelated sale."],["Movement","The type of stock change: RESTOCK adds units, DAMAGE removes damaged units and EXPIRED removes expired units. Sales are recorded using the sale form."],["Unit price / cost (ZMW)","The cost value for one unit used to calculate the value of a stock restock, damage or expiry movement."],["Calculated movement value (ZMW)","The system-calculated value of the stock movement: quantity multiplied by the unit price / cost. This field is calculated automatically."],["Movement from / To (stock filter)","These dates limit the stock-movement table to movements within the selected date range; they do not identify a supplier or stock source."]]},{"title":"SUPPLIERS, INVOICES & PAYABLES","items":[["Supplier / business name","The legal or trading name of the business that supplied goods or services."],["Contact person","The person at the supplier's business whom you normally contact about invoices or payments."],["Payment priority","Choose IMMEDIATE for suppliers included in REAL OUTSTANDING, or NON IMMEDIATE to exclude all their unpaid invoices and opening balance from REAL OUTSTANDING. The ordinary OUTSTANDING card still includes both groups."],["Opening balance owed (ZMW)","An amount already owed to this supplier before you begin recording its individual invoices in the system. Do not enter the same invoice again if it is already included in this opening balance."],["Invoice date","The date printed on the supplier's invoice."],["Due date","The date by which the invoice should be paid according to the supplier's terms."],["Subtotal (ZMW)","The invoice amount before tax and any other invoice adjustments shown separately."],["Tax (ZMW)","The tax amount shown on the supplier invoice. Enter the amount from the invoice, not an estimated rate unless the form specifically asks for a rate."],["Total invoice amount (ZMW)","The final amount payable on the invoice after the invoice's additions and adjustments."],["Payment terms","The agreed arrangement for paying the invoice, such as one payment or instalments. Follow the options shown on the form."],["Amount to pay each day (ZMW)","The agreed daily instalment when the supplier invoice is being repaid through a daily payment arrangement."],["First payment date","The date the first instalment under the repayment arrangement is due or expected."],["Description / goods or services","What the supplier provided, such as stationery, food stock, repairs or a service."],["Invoice / receipt reference","The number or code printed on the supplier invoice or payment receipt. It should match the paper or electronic document."]]},{"title":"EXPENSES, PETTY CASH & BUDGETS","items":[["Business area","The department responsible for the expense or budget. This should match the area that benefited from the purchase."],["Category","The type of expense, such as utilities, stationery, transport or repairs."],["Description","What was bought or paid for. Include enough detail to distinguish the expense from other entries."],["Supplier / payee","The person or company that received the expense payment or supplied the item."],["Due date (if unpaid)","The date an unpaid expense should be settled. Do not enter a future due date for an expense already paid."],["Frequency","How often an expense repeats: Daily, Weekly, Monthly or Yearly. One-time means it does not repeat."],["Next due date","The next date a recurring expense is expected. The system uses it when you generate due items."],["Entry type","The kind of petty-cash movement: Opening balance establishes the starting amount; Cash added tops it up; Expense reduces it; Adjustment corrects it."],["Budget month","The month for which the department budget applies."],["Budget amount (ZMW)","The approved spending limit for the selected business area, category and month. It is a limit, not an expense payment."],["Amount (ZMW)","For an expense this is the expense value; for petty cash it is the value of the selected entry type. Follow the form heading."]]},{"title":"LIABILITIES, LOANS & REPAYMENTS","items":[["When to use the Liabilities register","Record loans, tax, rent or lease obligations, utilities, insurance, accrued expenses, customer deposits, legal obligations and other debts. Do not enter a supplier invoice or approved payroll obligation here if it is already recorded in Trade Payables or Payroll."],["Liability name","A short identifying name for the obligation, such as Business expansion loan or Electricity balance."],["Creditor / lender / authority","The bank, supplier, government authority, landlord, insurer, customer or other person or organisation the company owes."],["Category","Choose the closest type: Loans & borrowings, Tax, Rent / lease, Utilities, Insurance, Accrued expenses, Customer deposits, Legal obligations or Other."],["Business area","The part of the company responsible for the liability: Administration, School, Rentals, Shops or Other."],["Recognition date","The date the obligation first became a liability for the company. It controls when the original obligation begins appearing in working-capital movements."],["Due date","The contractual or expected settlement date. A date more than 365 days away classifies the liability as long-term; a missing date or a date within 365 days is current. Past-due balances are also flagged overdue."],["Original amount (ZMW)","The original principal or amount owed when the liability is recognised. Enter the full original amount, not the remaining balance after payments."],["Annual interest rate (%)","The agreed yearly interest rate as a percentage, for example 12.5 for 12.5% per year. Leave at zero for a non-interest-bearing obligation."],["Interest start date","The date from which interest begins to accrue. For a positive annual interest rate, this date and a valid interest duration are required, and the date cannot be before recognition."],["Interest duration (days)","The number of days for which the register should accrue interest from the interest start date. Enter the duration of the agreed accrual, not the total loan term."],["Interest method","Simple interest accrues on unpaid principal; compound interest accrues on principal plus interest already accrued. Interest is calculated daily using a 365-day year, and repayments are applied to accrued interest first, then principal."],["Reference / account number","The lender, authority or contract account number, invoice reference or other identifier shown on the supporting document."],["Repayment terms / instalment arrangement","Describe how and when the debt should be repaid, such as monthly instalments, an agreed amount or settlement conditions. Record each actual payment separately in Record Liability Payment."],["Collateral / security","Describe any asset, guarantee or other security pledged against the obligation. Leave blank when there is no collateral."],["Notes","Additional factual details about the obligation, its source or any agreement. Use supporting references where available."],["Payment date","The date the company actually paid the creditor. Payments must be entered in chronological order and cannot be future-dated."],["Amount paid (ZMW)","The amount actually paid toward the liability. It must be positive and cannot exceed the calculated outstanding balance."],["Payment method","The money channel used for the repayment: Bank, Cash, Airtel Money, MTN MoMo or Other. Select the actual channel used."],["Payment reference","The bank transfer, mobile-money, cheque or receipt number that identifies the repayment."],["Payment notes","Optional details explaining the repayment or adding context to its reference."],["Outstanding balance","A calculated value: original principal plus any configured interest, less recorded repayments. Repayments reduce accrued interest first and principal second; do not enter this balance manually."],["Payment history","The dated list of saved repayments connected to the liability. It preserves the audit trail and prevents deleting a liability after any payments are recorded."],["Connection to company negatives","Recognised liabilities and accrued interest feed the company’s accrual-adjusted negatives. Saving a repayment creates one linked transaction and updates the outstanding balance and cash/bank reconciliation. Existing supplier and approved payroll totals are included without duplicating their records."]]},{"title":"ASSETS, ACCESS & ADMINISTRATION","items":[["Asset name","The name or description of a long-term item owned by the organisation, such as furniture, a computer or equipment."],["Purchase date","The date the organisation acquired the asset."],["Purchase cost (ZMW)","The amount paid to acquire the asset. Enter the original cost, not a later estimated value."],["Condition","The current physical state of the asset, using the options shown in the form."],["Location","Where the asset is currently kept or used, such as a classroom, office or shop."],["Role","The user's access level in the website. Access levels determine which sections and records that user is allowed to manage."],["Supabase user UUID","A technical identifier assigned to a user account. It is not a password and should normally be copied exactly, not typed from memory."],["Type / Area","A classification used by the particular register or report. Read the nearby field or section heading because the available values vary by screen."],["Description / name / receipt number","A short identification of the record shown in an audit or activity entry. Use the source document or record as the reference."]]}];
 const formIndex=document.createElement('section');formIndex.className='gc-form-help';formIndex.id='gcFormFillInDefinitions';
 formIndex.innerHTML='<div class="gc-form-help-head"><div><h3>FORM FILL-IN DEFINITIONS</h3><p>Look up what each field means before entering information. Use the search box to find a form field or term.</p></div></div><label class="gc-form-help-search-label" for="gcFormHelpSearch">Search field definitions</label><input id="gcFormHelpSearch" class="gc-form-help-search" type="search" placeholder="Search a field, e.g. liability amount, interest method, repayment reference…" autocomplete="off"><div class="gc-form-help-groups" id="gcFormHelpGroups"></div><p class="gc-form-help-empty" id="gcFormHelpEmpty" hidden>No matching field definitions. Try another word or a shorter phrase.</p>';
 const formGroups=formIndex.querySelector('#gcFormHelpGroups');
 fillInGroups.forEach((group,groupIndex)=>{
  const section=document.createElement('details');section.className='gc-form-help-group';if(groupIndex===0)section.open=true;
  const summary=document.createElement('summary');summary.textContent=group.title+' ('+group.items.length+')';section.appendChild(summary);
  const list=document.createElement('div');list.className='gc-form-help-items';
  group.items.forEach(([term,description])=>{const row=document.createElement('article');row.className='gc-form-help-item';row.dataset.search=(term+' '+description).toLowerCase();const name=document.createElement('strong');name.textContent=term;const meaning=document.createElement('p');meaning.textContent=description;row.append(name,meaning);list.appendChild(row)});
  section.appendChild(list);formGroups.appendChild(section);
 });
 const formSearch=formIndex.querySelector('#gcFormHelpSearch');
 formSearch.addEventListener('input',()=>{
  const query=formSearch.value.trim().toLowerCase();let total=0;
  formIndex.querySelectorAll('.gc-form-help-group').forEach(group=>{let count=0;group.querySelectorAll('.gc-form-help-item').forEach(row=>{const show=!query||row.dataset.search.includes(query);row.hidden=!show;if(show)count++});group.hidden=count===0;group.open=!!query&&count>0;total+=count});
  formIndex.querySelector('#gcFormHelpEmpty').hidden=total!==0;
 });
 const shortcutList=dialog.querySelector('.gc-shortcut-list');
 if(shortcutList){dialog.insertBefore(index,shortcutList);dialog.insertBefore(selected,index);dialog.insertBefore(formIndex,selected)}
 function currentDefinition(label,card){
  const value=card?.querySelector('.statvalue[id]')||card?.querySelector('[id]');
  const id=value?.id||'';
  return definitions.ids[id]||definitions.labels[normalize(label)]||{group:'Card calculation',title:normalize(label)||'CARD',formula:'This card displays the value calculated by the register or report in this section.',detail:'The figure is updated from the records and filters used by this section. Open the associated register or report to review the contributing records.'};
 }
 function openHelp(){const close=byId('gcShortcutHelpClose');selected.hidden=true;formIndex.hidden=false;index.hidden=false;if(shortcutList)shortcutList.hidden=false;help.hidden=false;document.body.classList.add('gc-shortcuts-open');close?.focus({preventScroll:true})}
 let cardHelpReturnFocus=null;
 function openForCard(def){cardHelpReturnFocus=document.activeElement;formIndex.hidden=true;byId('gcCalcSelectedTitle').textContent=def.title;byId('gcCalcSelectedFormula').textContent=def.formula;byId('gcCalcSelectedDetail').textContent=def.detail||'';selected.hidden=false;index.hidden=false;if(shortcutList)shortcutList.hidden=true;help.hidden=false;document.body.classList.add('gc-shortcuts-open');byId('gcShortcutHelpClose')?.focus({preventScroll:true})}
 helpClose?.addEventListener('click',()=>{const target=cardHelpReturnFocus;cardHelpReturnFocus=null;if(target?.isConnected)setTimeout(()=>target.focus({preventScroll:true}),0)});
 document.addEventListener('keydown',e=>{const el=document.activeElement,typing=!!el&&(el.isContentEditable||/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));if(!typing&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&e.key==='?'){selected.hidden=true;formIndex.hidden=false;index.hidden=false;if(shortcutList)shortcutList.hidden=false}});
 function attach(root=document){
  root.querySelectorAll('.statlabel').forEach(label=>{
   if(label.querySelector('.gc-card-calculation-trigger'))return;
   const card=label.closest('.card')||label.closest('.napsa-grid>div')||label.parentElement;
   if(!card)return;
   const raw=[...label.childNodes].map(n=>n.nodeType===Node.TEXT_NODE?n.textContent:'').join(' ').trim()||label.textContent.trim();
   if(!raw)return;
   const def=currentDefinition(raw,card);
   const text=document.createElement('span');text.className='gc-statlabel-text';text.textContent=raw;
   const b=document.createElement('button');b.type='button';b.className='gc-card-calculation-trigger';b.textContent='?';b.dataset.gcCardCalculation='1';b.setAttribute('aria-label','How '+def.title+' is calculated');b.title='How '+def.title+' is calculated';
   label.replaceChildren(text,b);label.classList.add('gc-statlabel-help-ready');
  });
 }
 attach();
 const observer=new MutationObserver(records=>{for(const rec of records){rec.addedNodes.forEach(node=>{if(node.nodeType===1){attach(node);if(node.querySelector)attach(node)}})}});
 observer.observe(document.body,{childList:true,subtree:true});
 document.addEventListener('click',e=>{
  const cardButton=e.target.closest('[data-gc-card-calculation]');
  if(cardButton){e.preventDefault();e.stopPropagation();const label=cardButton.closest('.statlabel');const card=label?.closest('.card')||label?.closest('.napsa-grid>div')||label?.parentElement;const raw=label?.querySelector('.gc-statlabel-text')?.textContent||label?.textContent||'';openForCard(currentDefinition(raw,card));return}
  if(e.target.closest('#gcShortcutHelpToggle')){selected.hidden=true;formIndex.hidden=false;index.hidden=false;if(shortcutList)shortcutList.hidden=false;}
  if(e.target.closest('#gcCalcShowAll')){selected.hidden=true;formIndex.hidden=false;index.hidden=false;if(shortcutList)shortcutList.hidden=false;index.scrollIntoView({block:'start',behavior:'smooth'})}
 });
 // Every card explanation remains available through the global question-mark help, alongside shortcuts.
 helpToggle?.setAttribute('aria-label','Help: form field definitions, card calculations and keyboard shortcuts');
 helpToggle?.setAttribute('title','Form field definitions, card calculations and keyboard shortcuts (?)');
 helpClose?.setAttribute('aria-label','Close help, form definitions and calculations');
})();
;
/* GC bundle script 33: gc-sidebar-width-aware-mini-cards-v79-js */
(function(){
  if(window.__gcMiniCardWidthObserverV79)return;
  window.__gcMiniCardWidthObserverV79=true;
  const root=document.getElementById('app');
  if(!root)return;
  const selector=[
    '.page .cards',
    '.page .money-channel-grid',
    '.page .totals-grid',
    '.page .gc-dashboard-extra',
    '.page .gc-dashboard-financial-summary',
    '.page .gc-term-history-kpis'
  ].join(',');
  const watched=new WeakSet();
  const ro=window.ResizeObserver?new ResizeObserver(entries=>{
    for(const entry of entries)apply(entry.target,entry.contentRect.width);
  }):null;
  function directItems(el){
    return Array.from(el.children).filter(node=>node.matches('.card,.total-area'));
  }
  function isMiniGroup(el){
    /* Pupil summary has a deliberate two-small-cards + full-width class
       breakdown layout. Generic equal-column sizing stretches the small
       CLASSES card to the height of the class-count panel. */
    if(el.matches('.pupil-summary-grid'))return false;
    const items=directItems(el);
    if(items.length<2||items.length>8)return false;
    return items.every(item=>item.classList.contains('total-area')||item.querySelector('.statlabel,.statvalue'));
  }
  function apply(el,observedWidth){
    /* This observer is laptop-only. Do not let its inline grid styles
       override the separate phone and tablet arrangements. */
    if(document.documentElement.dataset.gcDevice!=='laptop')return;
    const width=Math.max(0,observedWidth||el.getBoundingClientRect().width||el.clientWidth||0);
    if(width<80)return;
    const count=directItems(el).length;
    if(count<2||count>8)return;
    let columns=2;
    let layout='two';
    let gap=10;
    if(count===2){columns=2;layout='two';gap=12;}
    else if(count===3){columns=3;layout='three';gap=12;}
    else if(count===4){
      columns=width>=790?4:2;
      layout=columns===4?'four':'two';gap=columns===4?10:12;
    }
    else if(count===5){
      if(width>=980){columns=5;layout='five-row';gap=8;}
      else {columns=6;layout='five-balanced';gap=9;}
    }
    else if(count===6){
      columns=width>=760?3:2;
      layout=columns===3?'six-three':'six-two';gap=10;
    }
    else {
      columns=width>=count*190?count:(width>=760?3:2);
      layout='many';gap=9;
    }
    el.dataset.gcMiniLayout=layout;
    el.dataset.gcMiniCount=String(count);
    el.dataset.gcMiniWidth=String(Math.round(width));
    el.style.setProperty('grid-template-columns',`repeat(${columns},minmax(0,1fr))`,'important');
    el.style.setProperty('gap',gap+'px','important');
    el.style.setProperty('grid-auto-flow','row','important');
    const items=directItems(el);
    items.forEach((item,index)=>{
      item.style.setProperty('grid-column','auto','important');
      item.style.setProperty('grid-row','auto','important');
      item.style.setProperty('min-width','0','important');
      item.style.setProperty('max-width','100%','important');
      item.style.setProperty('width','100%','important');
      item.style.setProperty('box-sizing','border-box','important');
    });
    if(layout==='five-balanced'){
      items.slice(0,3).forEach(item=>item.style.setProperty('grid-column','span 2','important'));
      items[3]?.style.setProperty('grid-column','2 / span 2','important');
      items[4]?.style.setProperty('grid-column','4 / span 2','important');
    }
  }
  function scan(scope=root){
    const list=[];
    if(scope.nodeType===1&&scope.matches?.(selector))list.push(scope);
    if(scope.querySelectorAll)list.push(...scope.querySelectorAll(selector));
    for(const el of list){
      if(!isMiniGroup(el))continue;
      if(ro&&!watched.has(el)){watched.add(el);ro.observe(el);}
      apply(el,el.getBoundingClientRect().width||el.clientWidth);
    }
  }
  scan();
  const mo=new MutationObserver(records=>{
    for(const r of records){
      for(const node of r.addedNodes){if(node.nodeType===1)scan(node);}
    }
    /* Re-evaluate already-mounted groups after sidebar/page class changes. */
    scan();
  });
  mo.observe(root,{subtree:true,childList:true});
  window.addEventListener('resize',()=>scan(),{passive:true});
  window.addEventListener('orientationchange',()=>setTimeout(()=>scan(),80),{passive:true});
  document.addEventListener('click',event=>{
    if(event.target.closest('#sideToggle,[data-gc-sidebar-toggle],#side'))requestAnimationFrame(()=>scan());
  },true);
})();
;
/* GC bundle script 34: gc-pupil-register-three-rows-v94-js */
(function(){
 'use strict';
 if(window.gcPupilRegisterThreeRowsV94)return;
 window.gcPupilRegisterThreeRowsV94=true;
 const rootSelector='#page-pupils #pupilRows';
 let scheduled=false,observer=null,observedTable=null,attemptTimer=0;
 const rowsFor=table=>Array.from(table?.tBodies?.[0]?.rows||[]).filter(row=>
   !row.classList.contains('gc-empty-row') &&
   !row.matches('.gc-row-detail,.gc-record-detail-row,.gc-table-detail-row') &&
   !row.hidden && getComputedStyle(row).display!=='none'
 );
 function installRail(shell,wrap){
  let rail=shell.querySelector(':scope > .gc-pupil-scroll-rail');
  if(!rail){
   rail=document.createElement('div');rail.className='gc-pupil-scroll-rail';
   rail.setAttribute('role','scrollbar');rail.setAttribute('aria-label','Scroll pupil register vertically');
   rail.setAttribute('aria-orientation','vertical');rail.setAttribute('aria-valuemin','0');rail.setAttribute('aria-valuemax','100');
   rail.setAttribute('tabindex','0');rail.innerHTML='<div class="gc-pupil-scroll-thumb"></div>';
   shell.appendChild(rail);
  }
  if(rail.dataset.gcReady==='1')return rail;
  rail.dataset.gcReady='1';rail.hidden=false;
  const thumb=rail.querySelector('.gc-pupil-scroll-thumb');let drag=null;
  const metrics=()=>{
   const track=rail.getBoundingClientRect(),thumbHeight=thumb.getBoundingClientRect().height;
   return {trackHeight:Math.max(1,track.height),thumbHeight,maxScroll:Math.max(0,wrap.scrollHeight-wrap.clientHeight),available:Math.max(1,track.height-thumbHeight)};
  };
  const sync=()=>{
   const total=wrap.scrollHeight,view=wrap.clientHeight,trackHeight=rail.clientHeight;
   const maxScroll=Math.max(0,total-view);
   rail.hidden=false;
   const thumbHeight=Math.max(32,Math.min(Math.max(32,trackHeight),Math.round(trackHeight*(view/Math.max(total,view+1)))));
   const available=Math.max(1,trackHeight-thumbHeight),top=maxScroll?available*wrap.scrollTop/maxScroll:0;
   thumb.style.height=thumbHeight+'px';thumb.style.top=top+'px';
   rail.setAttribute('aria-valuenow',String(maxScroll?Math.round(100*wrap.scrollTop/maxScroll):0));
  };
  const setFromClientY=(clientY)=>{
   const m=metrics(),rect=rail.getBoundingClientRect();
   const local=clientY-rect.top-m.thumbHeight/2;
   wrap.scrollTop=Math.max(0,Math.min(m.maxScroll,(local/m.available)*m.maxScroll));
  };
  rail.addEventListener('pointerdown',event=>{
   if(event.button!==undefined&&event.button!==0)return;
   event.preventDefault();
   const onThumb=event.target===thumb||thumb.contains(event.target);
   if(onThumb){const m=metrics();drag={pointerId:event.pointerId,startY:event.clientY,startTop:wrap.scrollTop,available:m.available,maxScroll:m.maxScroll};}
   else setFromClientY(event.clientY);
   try{rail.setPointerCapture(event.pointerId)}catch(_){}
  });
  rail.addEventListener('pointermove',event=>{
   if(!drag||drag.pointerId!==event.pointerId)return;
   event.preventDefault();wrap.scrollTop=Math.max(0,Math.min(drag.maxScroll,drag.startTop+((event.clientY-drag.startY)/Math.max(1,drag.available))*drag.maxScroll));
  });
  const stop=event=>{if(drag&&(!event||drag.pointerId===event.pointerId))drag=null};
  rail.addEventListener('pointerup',stop);rail.addEventListener('pointercancel',stop);rail.addEventListener('lostpointercapture',stop);
  rail.addEventListener('keydown',event=>{
   const step=Math.max(40,wrap.clientHeight/3);
   if(event.key==='ArrowDown')wrap.scrollTop+=step;else if(event.key==='ArrowUp')wrap.scrollTop-=step;
   else if(event.key==='PageDown')wrap.scrollTop+=wrap.clientHeight;else if(event.key==='PageUp')wrap.scrollTop-=wrap.clientHeight;
   else if(event.key==='Home')wrap.scrollTop=0;else if(event.key==='End')wrap.scrollTop=wrap.scrollHeight;else return;
   event.preventDefault();
  });
  wrap.addEventListener('scroll',sync,{passive:true});
  rail._gcSync=sync;sync();return rail;
 }
 function clear(shell,wrap){
  shell?.classList.remove('gc-pupil-scroll-shell');
  shell?.querySelector(':scope > .gc-pupil-scroll-rail')?.remove();
  if(wrap){wrap.classList.remove('gc-pupil-vertical-scroll');wrap.style.removeProperty('height');wrap.style.removeProperty('min-height');wrap.style.removeProperty('max-height');wrap.style.removeProperty('--gc-pupil-register-viewport-height');wrap.style.overflowY='visible';}
 }
 function apply(){
  const root=document.querySelector(rootSelector),wrap=root?.querySelector('.tablewrap'),table=wrap?.querySelector('table'),shell=wrap?.closest('.gc-table-shell');
  if(!wrap||!table||!shell)return false;
  const rows=rowsFor(table);
  if(rows.length<=3){clear(shell,wrap);wrap.dataset.gcPupilVisibleRows=String(rows.length);return true;}
  /* Do not measure while the Pupils page is display:none. Wait until its real
     layout exists, otherwise mobile browsers can save a two-row viewport. */
  const page=document.getElementById('page-pupils');
  const wrapRect=wrap.getBoundingClientRect();
  if(page?.classList.contains('hidden'))return false;
  if(wrapRect.width<80||wrapRect.height<1){
   if(!attemptTimer)attemptTimer=setTimeout(()=>{attemptTimer=0;schedule()},100);
   return false;
  }
  const third=rows[2],thirdRect=third.getBoundingClientRect();
  const header=table.tHead?.getBoundingClientRect();
  if(thirdRect.height<1 || (header&&header.height<1)){
   if(!attemptTimer)attemptTimer=setTimeout(()=>{attemptTimer=0;schedule()},90);
   return false;
  }
  const headerHeight=Math.ceil(header?.height||44);
  const firstThreeHeight=rows.slice(0,3).reduce((sum,row)=>sum+Math.ceil(row.getBoundingClientRect().height||48),0);
  /* Stop at the third row boundary; avoid exposing a fourth partial row. */
  const target=Math.max(150,headerHeight+firstThreeHeight-12);
  const px=target+'px';
  shell.classList.add('gc-pupil-scroll-shell');wrap.classList.add('gc-pupil-vertical-scroll');
  wrap.style.setProperty('--gc-pupil-register-viewport-height',px);
  wrap.style.setProperty('height',px,'important');wrap.style.setProperty('min-height',px,'important');wrap.style.setProperty('max-height',px,'important');
  wrap.style.setProperty('overflow-y','scroll','important');wrap.style.setProperty('overflow-x',window.matchMedia('(max-width:650px)').matches?'auto':'hidden','important');
  shell.style.setProperty('display','grid','important');shell.style.setProperty('overflow','visible','important');
  wrap.dataset.gcPupilVisibleRows=String(rows.length);
  const rail=installRail(shell,wrap);
  requestAnimationFrame(()=>{rail.hidden=false;rail._gcSync?.();});
  if(observer&&observedTable!==table){observer.disconnect();observer=null;observedTable=null;}
  if(!observer&&window.ResizeObserver){observer=new ResizeObserver(()=>{
   /* Re-measure if row heights change after fonts or responsive wrapping settle. */
   schedule();
  });observedTable=table;observer.observe(table);}
  return true;
 }
 function schedule(){if(scheduled)return;scheduled=true;requestAnimationFrame(()=>requestAnimationFrame(()=>{scheduled=false;apply()}));}
 window.gcApplyPupilRegisterViewport=schedule;
 document.addEventListener('input',event=>{if(event.target.closest(rootSelector+' [data-gc-table-filter]'))schedule();},true);
 document.addEventListener('click',event=>{if(event.target.closest(rootSelector+' [data-gc-sort-col]'))setTimeout(schedule,0);},true);
 window.addEventListener('resize',schedule,{passive:true});
 window.addEventListener('orientationchange',()=>setTimeout(schedule,100),{passive:true});
 const root=document.querySelector(rootSelector),page=document.getElementById('page-pupils');
 if(root&&window.MutationObserver){const mo=new MutationObserver(records=>{if(records.some(r=>r.type==='childList'))schedule()});mo.observe(root,{childList:true,subtree:true});}
 if(page&&window.MutationObserver){const pm=new MutationObserver(()=>schedule());pm.observe(page,{attributes:true,attributeFilter:['class','style']});}
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')schedule()});
 schedule();
})();
;
/* GC bundle script 35: gc-v88-shared-csv-download */
window.gcDownloadCsv=function(filename,rows){
 const cell=value=>'"'+String(value??'').replace(/"/g,'""')+'"';
 const csv=(rows||[]).map(row=>(row||[]).map(cell).join(',')).join('\r\n');
 const blob=new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8'});
 const url=URL.createObjectURL(blob),anchor=document.createElement('a');
 anchor.href=url;anchor.download=String(filename||'export.csv');anchor.style.display='none';
 document.body.appendChild(anchor);void 0;anchor.remove();
 setTimeout(()=>URL.revokeObjectURL(url),1000);
};
;
/* GC bundle script 36: gc-v91-generic-vertical-table-scroll-js */
(()=>{
 'use strict';
 if(window.gcV91GenericTableScrollInstalled)return;
 window.gcV91GenericTableScrollInstalled=true;
 let queued=false;
 const isDetail=row=>row.classList.contains('gc-empty-row')||row.matches('.gc-row-detail,.gc-record-detail-row,.gc-table-detail-row,[data-gc-detail-row]');
 const setImportant=(el,property,value)=>{
  if(el.style.getPropertyValue(property)!==value||el.style.getPropertyPriority(property)!=='important')el.style.setProperty(property,value,'important');
 };
 function apply(){
  queued=false;
  document.querySelectorAll('#app .page .gc-table-shell').forEach(shell=>{
   if(shell.closest('#pupilRows'))return;
   const wrap=shell.querySelector(':scope > .tablewrap'),table=wrap?.querySelector(':scope > table');
   if(!wrap||!table)return;
   const rows=[...(table.tBodies?.[0]?.rows||[])].filter(r=>!isDetail(r)&&!r.hidden&&getComputedStyle(r).display!=='none');
   if(rows.length>6){
    shell.classList.add('gc-v91-scrollable-table');
    setImportant(wrap,'max-height','min(58vh,420px)');
    setImportant(wrap,'overflow-y','auto');
    setImportant(wrap,'overflow-x',document.documentElement.dataset.gcDevice==='laptop'?'hidden':'auto');
   }else{
    shell.classList.remove('gc-v91-scrollable-table');
    ['max-height'].forEach(prop=>{if(wrap.style.getPropertyValue(prop))wrap.style.removeProperty(prop)});
    if(!wrap.classList.contains('gc-pupil-vertical-scroll')){
     ['overflow-y','overflow-x'].forEach(prop=>{if(wrap.style.getPropertyValue(prop))wrap.style.removeProperty(prop)});
    }
   }
  });
 }
 function schedule(){if(queued)return;queued=true;requestAnimationFrame(()=>requestAnimationFrame(apply));}
 const app=document.getElementById('app');
 if(app&&window.MutationObserver){const observer=new MutationObserver(schedule);observer.observe(app,{subtree:true,childList:true,attributes:true,attributeFilter:['hidden','class','style']});}
 window.addEventListener('resize',schedule,{passive:true});
 document.addEventListener('click',e=>{if(e.target.closest('.nav button,[data-page],#sideToggle'))setTimeout(schedule,60)},true);
 document.addEventListener('input',e=>{if(e.target.closest('[data-gc-table-filter]'))schedule()},true);
 schedule();
})();
;
/* GC bundle script 37: gc-financial-accuracy-corrections-v98 */
(function(){
 'use strict';
 const byId=id=>document.getElementById(id);
 window.gcIsValidIsoDateV98=function(value){if(!/^\d{4}-\d{2}-\d{2}$/.test(String(value||'')))return false;const d=new Date(value+'T00:00:00Z');return !Number.isNaN(d.getTime())&&d.toISOString().slice(0,10)===value};
 const centsV98=value=>Math.round((Number(value)+Number.EPSILON)*100);

 // Restore the general transaction save path used by the income/expense form.
 // The V97 package called saveTx from that form but did not define it anywhere in the delivered source.
 window.gcTransactionSaveBusyV98=false;
 window.saveTx=async function(row){
  if(window.gcTransactionSaveBusyV98)throw new Error('A transaction is already being saved. Do not submit it again.');
  if(!sb||!user?.id)throw new Error('Your session has expired. Sign in again before recording a transaction.');
  const amount=Number(row?.amount),amountCents=centsV98(amount);
  if(!Number.isFinite(amount)||amountCents<=0||Math.abs(amount*100-amountCents)>1e-7)throw new Error('Enter a positive transaction amount with no more than two decimal places.');
  if(!window.gcIsValidIsoDateV98(row?.date))throw new Error('Enter a valid transaction date.');
  if(!['Income','Expense'].includes(String(row?.type)))throw new Error('Choose Income or Expense for the transaction type.');
  if(!String(row?.description||'').trim())throw new Error('Enter a transaction description.');
  window.gcTransactionSaveBusyV98=true;
  try{
   const payload={user_id:user.id,date:row.date,type:row.type,area:String(row.area||'Other'),category:String(row.category||'Other'),description:String(row.description||'').trim(),amount:amountCents/100,method:String(row.method||'Other'),notes:String(row.notes||'').trim()||null,expense_frequency:String(row.expense_frequency||'').trim()||'One-time'};
   const duplicate=window.gcAskDuplicatePaymentV107?await window.gcAskDuplicatePaymentV107('transactions',payload,'transaction'): {proceed:true,beforeCount:0};
   if(!duplicate.proceed)return false;
   const {data,error}=await sb.from('transactions').insert(payload).select('id').maybeSingle();
   if(error){
    if(window.gcPaymentExactCountV107){const after=await window.gcPaymentExactCountV107('transactions',payload);if(after<=duplicate.beforeCount)throw error;}
    else throw error;
   }
   if(!error&&!data?.id)throw new Error('Supabase did not confirm the transaction. Check the register before trying again.');
   return true;
  }finally{window.gcTransactionSaveBusyV98=false}
 };

 // Reports use the same consolidated movement list as the dashboard so linked rent, payroll,
 // supplier, test and shop records are counted once, and paid payroll uses payment date.
 window.gcRunAccurateReportV98=function(){
  const from=byId('from')?.value||'',to=byId('to')?.value||'';
  const inRange=d=>(!from||String(d||'').slice(0,10)>=from)&&(!to||String(d||'').slice(0,10)<=to);
  reportData=transactions.filter(t=>inRange(t.date));
  const rentRange=rentPayments.filter(r=>inRange(r.payment_date));
  
  const tests=testPayments.filter(r=>inRange(r.payment_date)&&String(r.payment_status||'Paid').toLowerCase()==='paid');
  const payroll=payrollRecords.filter(r=>inRange(r.pay_period));
  const payablePaidRange=payablePayments.filter(r=>inRange(r.payment_date));
  const shopSalesRange=(typeof gcShopSales!=='undefined'?gcShopSales:[]).filter(x=>String(x.status||'').toUpperCase()==='COMPLETED'&&inRange(x.sale_date)&&!x.transaction_id);
  const shopItemsRange=(typeof gcShopSaleItems!=='undefined'?gcShopSaleItems:[]).filter(i=>shopSalesRange.some(x=>String(x.id)===String(i.sale_id)));
  const expenseMirrorUsed=new Set();
  function hasShopCogsMirror(sale,amount){
   const idx=reportData.findIndex((tx,i)=>!expenseMirrorUsed.has(i)&&window.gcShopCogsLedgerMatchesTransaction(sale,tx,amount));
   if(idx>=0){expenseMirrorUsed.add(idx);return true}
   return false;
  }
  function hasShopStockLossMirror(movement){
   const product=typeof gcProducts!=='undefined'&&Array.isArray(gcProducts)?gcProducts.find(p=>String(p.id)===String(movement.product_id)):null;
   const idx=reportData.findIndex((tx,i)=>!expenseMirrorUsed.has(i)&&window.gcShopStockLossMatchesTransaction(movement,product,tx));
   if(idx>=0){expenseMirrorUsed.add(idx);return true}
   return false;
  }
  let shopCogs=0;
  for(const sale of shopSalesRange){
   const saleCogs=shopItemsRange.filter(i=>String(i.sale_id)===String(sale.id)).reduce((sum,i)=>sum+Number(i.quantity||0)*Number(i.unit_cost||0),0);
   if(saleCogs>0&&!hasShopCogsMirror(sale,saleCogs))shopCogs+=saleCogs;
  }
  const shopLossRows=(typeof gcMovements!=='undefined'?gcMovements:[]).filter(m=>['EXPENSE','DAMAGE','EXPIRED'].includes(String(m.movement_type||'').toUpperCase())&&inRange(m.movement_date));
  const shopLosses=shopLossRows.reduce((sum,m)=>{
   const amount=Number(m.amount||0);if(!(amount>0)||!Number.isFinite(amount)||m.transaction_id)return sum;
   return sum+(hasShopStockLossMirror(m)?0:amount);
  },0);
  try{if(typeof window.gcRefreshDashboardFinancials==='function')window.gcRefreshDashboardFinancials()}catch(error){console.warn('Report could not refresh consolidated movement data:',error)}
  const hasConsolidatedSource=Array.isArray(window.gcCompanyMovements);
  const movementRows=hasConsolidatedSource?window.gcCompanyMovements.filter(r=>inRange(r.date)):[];
  const sumType=(rows,type)=>rows.filter(r=>String(r.type||'').toLowerCase()===type).reduce((sum,r)=>sum+Number(r.amount||0),0);
  let periodIncome,periodExpenses;
  if(hasConsolidatedSource){
   periodIncome=sumType(movementRows,'income');
   periodExpenses=sumType(movementRows,'expense');
  }else{
   const linkedRentIds=new Set(rentRange.map(r=>String(r.transaction_id||'')).filter(Boolean));
   periodIncome=total(reportData.filter(t=>!linkedRentIds.has(String(t.id))),'Income')+rentRange.filter(r=>!r.transaction_id).reduce((a,r)=>a+Number(r.amount||0),0)+tests.reduce((a,r)=>a+Number(r.amount||0),0)+shopSalesRange.reduce((a,r)=>a+Number(r.amount_paid||0),0);
   periodExpenses=total(reportData,'Expense')+payablePaidRange.reduce((a,r)=>a+Number(r.amount||0),0)+payrollRecords.filter(r=>String(r.payment_status||'').toLowerCase()==='paid'&&inRange(r.payment_date||r.pay_period)).reduce((a,r)=>a+Number(r.net_pay||0),0)+shopCogs+shopLosses;
  }
  byId('rIn').textContent=money(periodIncome);byId('rOut').textContent=money(periodExpenses);byId('rNet').textContent=money(periodIncome-periodExpenses);
  byId('rExpensesSummary').textContent=money(periodExpenses);
  const schoolExpenses=reportData.filter(t=>normArea(t.area)==='school'&&String(t.type||'').toLowerCase()==='expense').reduce((a,t)=>a+Number(t.amount||0),0);
  byId('rSchoolExpenses').textContent=money(schoolExpenses);if(byId('rSchoolExpensesOps'))byId('rSchoolExpensesOps').textContent=money(schoolExpenses);
  byId('rRentalsSummary').textContent=money(rentRange.reduce((a,r)=>a+Number(r.amount||0),0));
  const shopIncome=hasConsolidatedSource?sumType(movementRows,'income')&&movementRows.filter(r=>String(r.type||'').toLowerCase()==='income'&&/(shop|grocery|saloon|tuck)/.test(normArea(r.area))).reduce((a,r)=>a+Number(r.amount||0),0):reportData.filter(t=>/(shop|grocery|saloon|tuck)/.test(normArea(t.area))&&String(t.type||'').toLowerCase()==='income').reduce((a,t)=>a+Number(t.amount||0),0);
  byId('rShopsSummary').textContent=money(shopIncome);
  byId('rPayablesSummary').textContent=money(payables.reduce((a,p)=>a+payableBalance(p),0)+suppliers.reduce((a,s)=>a+Math.max(0,Number(s.opening_balance||0)),0));
  byId('reportRows').innerHTML=tbl(txTable(reportData,false),'No transactions for this period.');
  byId('rTestFees').textContent=money(tests.reduce((a,r)=>a+Number(r.amount||0),0));byId('rPayroll').textContent=money(payroll.reduce((a,r)=>a+Number(r.net_pay||0),0));byId('rPeople').textContent=pupils.length+' / '+workers.length;
  const schoolRows=[['Type','Date','Name / description','Amount (ZMW)','Status']];
  const schoolTx=reportData.filter(t=>normArea(t.area)==='school'&&String(t.type||'').toLowerCase()==='income');
  const usedSchoolTx=new Set();
  function hasSchoolPaymentMirror(r){
   const pupil=pupils.find(p=>String(p.id)===String(r.pupil_id)),test=schoolTests.find(t=>String(t.id)===String(r.test_id));
   const idx=schoolTx.findIndex((tx,i)=>!usedSchoolTx.has(i)&&window.gcSchoolTestPaymentMatchesTransaction(r,tx,pupil,test));
   if(idx>=0){usedSchoolTx.add(idx);return true}return false;
  }
  schoolTx.forEach(r=>schoolRows.push(['School payment',r.date,esc(r.description||r.category||'School receipt'),Number(r.amount||0),esc(r.type||'Income')]));
  reportData.filter(r=>normArea(r.area)==='school'&&String(r.type||'').toLowerCase()==='expense').forEach(r=>schoolRows.push(['School expense',r.date,esc((r.category||'School expense')+' — '+(r.description||'')),-Number(r.amount||0),'Paid / recorded']));
  
  tests.forEach(r=>{if(hasSchoolPaymentMirror(r))return;const t=schoolTests.find(x=>String(x.id)===String(r.test_id)),p=pupils.find(x=>String(x.id)===String(r.pupil_id));schoolRows.push(['Test fee',r.payment_date,esc((p?.full_name||('Pupil #'+r.pupil_id))+' — '+(t?.test_name||('Test #'+r.test_id))),Number(r.amount||0),'Paid'])});
  payroll.forEach(r=>{const w=workers.find(x=>String(x.id)===String(r.worker_id));schoolRows.push(['Payroll',r.pay_period,esc(w?.full_name||('Worker #'+r.worker_id)),Number(r.net_pay||0),esc(r.payment_status||'Pending')])});
  payablePaidRange.forEach(r=>{const p=payables.find(x=>String(x.id)===String(r.payable_id)),supplier=suppliers.find(x=>String(x.id)===String(p?.supplier_id));schoolRows.push(['Supplier payment',r.payment_date,esc((supplier?.name||'Supplier')+' — '+(p?.invoice_number||'')),Number(r.amount||0),'Paid'])});
  shopSalesRange.forEach(r=>schoolRows.push(['Shop sale',r.sale_date,esc((r.shop||'Shop')+' — '+(r.receipt_number||r.customer_name||'Sale')),Number(r.amount_paid||0),'Received']));
  shopItemsRange.forEach(i=>{const sale=shopSalesRange.find(x=>String(x.id)===String(i.sale_id));if(sale)schoolRows.push(['Shop cost of goods sold',sale.sale_date,esc(sale.receipt_number||sale.shop||'Shop sale'),-Number(i.quantity||0)*Number(i.unit_cost||0),'Recorded'])});
  byId('schoolReportRows').innerHTML=tbl(schoolRows,'No school records for this period.');
 };
 window.runReport=window.gcRunAccurateReportV98;
 if(typeof runReport==='function')runReport=window.gcRunAccurateReportV98;
 if(byId('run'))byId('run').onclick=window.gcRunAccurateReportV98;


 // Marking payroll as paid must capture the actual date; never silently assume today's date.
 window.togglePayrollStatus=async function(id){
  const r=payrollRecords.find(x=>String(x.id)===String(id));if(!r)return;
  if(userRole!=='administrator'||!user?.id){appAlert('Administrator access is required to change payroll status.');return}
  const current=String(r.payment_status||'Pending Review'),next=current==='Pending Review'?'Approved':current==='Approved'?'Paid':'Pending Review';
  const w=workers.find(x=>String(x.id)===String(r.worker_id))||{},teacher=String(w.job_title||'').toLowerCase().includes('teacher'),period=String(r.pay_period||''),periodMonth=Number(period.slice(5,7));
  let paymentDate=r.payment_date||'';
  if(next==='Paid'){
   const entry=await window.gcThemedForm({title:'ENTER ACTUAL SALARY PAYMENT DATE',description:'Use the date the salary was actually paid. This date is saved in the payroll record.',submitText:'CONTINUE',fields:[{id:'date',label:'ACTUAL PAYMENT DATE',type:'date',value:paymentDate||today,min:period,max:today,required:true}]});if(!entry)return;paymentDate=entry.date.trim();
   if(!window.gcIsValidIsoDateV98(paymentDate)||paymentDate>today||paymentDate<period){appAlert('Enter the actual payment date. It must be a valid date no earlier than the pay period and no later than today.');return}
   if(teacher&&[4,8,12].includes(periodMonth)){appAlert('Teachers are not paid in April, August, or December.');return}
   const dueMonth=({3:5,7:9,11:1})[periodMonth],dueYear=Number(period.slice(0,4))+(periodMonth===11?1:0);
   if(teacher&&dueMonth&&(Number(paymentDate.slice(5,7))!==dueMonth||Number(paymentDate.slice(0,4))!==dueYear)){appAlert('Teacher contract: March pay is paid in May, July pay in September, and November pay in January of the following year.');return}
  }
  if(!await themedConfirm(`Move this payroll record to ${next}?`))return;
  try{
   const row={payment_status:next,approved_at:next==='Approved'||next==='Paid'?new Date().toISOString():null,payment_date:next==='Paid'?paymentDate:(r.payment_date||null)};
   const {data,error}=await sb.from('payroll_records').update(row).eq('id',id).eq('user_id',user.id).select('id,payment_status').maybeSingle();
   if(error)throw error;if(!data||data.payment_status!==next)throw new Error('No payroll record was updated. Refresh the register and check your permissions.');
   try{await loadRecords();toast(`Payroll marked ${next.toLowerCase()}`)}catch(refreshError){appAlert('Payroll status was updated, but the register did not refresh. Do not update it again; refresh the page. '+(refreshError?.message||''))}
  }catch(error){appAlert('Payroll status could not be updated: '+(error?.message||String(error)))}
 };

 // Safer payroll editing: validate paid dates, preserve cents, and block duplicate pay periods.
 window.editPayrollRecord=async function(id){
  const r=payrollRecords.find(x=>String(x.id)===String(id));if(!r)return;
  const w=workers.find(x=>String(x.id)===String(r.worker_id))||{},teacher=String(w.job_title||'').toLowerCase().includes('teacher');
  const statusOptions=['Pending Review','Approved','Paid'];
  const entry=await window.gcThemedForm({title:'EDIT PAYROLL RECORD',description:`${w.full_name||'Worker'} · Update payroll amounts, status and payment details in this single form.`,submitText:'SAVE CHANGES',fields:[
   {id:'period',label:'PAY PERIOD',type:'date',value:r.pay_period||today,required:true},
   {id:'basic_pay',label:'BASIC PAY (ZMW)',type:'number',value:Number(r.basic_pay||0).toFixed(2),min:'0',step:'0.01',required:true},
   {id:'allowances',label:'ALLOWANCES (ZMW)',type:'number',value:Number(r.allowances||0).toFixed(2),min:'0',step:'0.01'},
   {id:'overtime_pay',label:'OVERTIME (ZMW)',type:'number',value:Number(r.overtime_pay||0).toFixed(2),min:'0',step:'0.01'},
   {id:'bonus_pay',label:'BONUS (ZMW)',type:'number',value:Number(r.bonus_pay||0).toFixed(2),min:'0',step:'0.01'},
   {id:'commission_pay',label:'COMMISSION (ZMW)',type:'number',value:Number(r.commission_pay||0).toFixed(2),min:'0',step:'0.01'},
   {id:'advance_deduction',label:'ADVANCE / LOAN DEDUCTION (ZMW)',type:'number',value:Number(r.advance_deduction||0).toFixed(2),min:'0',step:'0.01'},
   {id:'other_deductions',label:'OTHER DEDUCTIONS (ZMW)',type:'number',value:Number(r.other_deductions||0).toFixed(2),min:'0',step:'0.01'},
   {id:'status',label:'PAYMENT STATUS',type:'select',value:r.payment_status||'Pending Review',options:statusOptions},
   {id:'method',label:'PAYMENT METHOD',type:'text',value:r.payment_method||'Cash',required:true},
   {id:'payment_date',label:'ACTUAL PAYMENT DATE',type:'date',value:r.payment_date||'',min:r.pay_period||today,max:today,hint:'Required when the record is marked Paid.'},
   {id:'reference',label:'PAYMENT REFERENCE',type:'text',value:r.payment_reference||''}
  ],
  onChange:v=>({payment_date:{min:v.period||''}}),
  validate:v=>{
   const period=v.period,month=Number(String(period).slice(5,7)),status=v.status,paymentDate=v.payment_date;
   if(!window.gcIsValidIsoDateV98(period))return 'Enter a valid pay period date.';
   if(teacher&&[4,8,12].includes(month))return 'Teachers are not paid in April, August, or December.';
   const keys=['basic_pay','allowances','overtime_pay','bonus_pay','commission_pay','advance_deduction','other_deductions'],amounts={};
   for(const k of keys){const n=Number(v[k]||0);if(!Number.isFinite(n)||n<0||Math.abs(n*100-Math.round(n*100))>1e-7)return 'Payroll amounts must be non-negative and have no more than two decimal places.';amounts[k]=Math.round(n*100)}
   const grossC=amounts.basic_pay+amounts.allowances+amounts.overtime_pay+amounts.bonus_pay+amounts.commission_pay,napsaC=teacher?Math.round(amounts.basic_pay*0.05):0,netC=grossC-napsaC-amounts.advance_deduction-amounts.other_deductions;
   if(netC<0)return 'Deductions cannot exceed gross pay.';
   if(paymentDate&&!window.gcIsValidIsoDateV98(paymentDate))return 'Enter a valid actual payment date.';
   if(status==='Paid'&&!paymentDate)return 'Enter the actual payment date before marking payroll as Paid.';
   if(paymentDate&&paymentDate<period)return 'Payment date cannot be earlier than the pay period date.';
   if(status==='Paid'&&paymentDate>today)return 'A record marked Paid cannot have a future payment date.';
   const dueMonth=({3:5,7:9,11:1})[month],dueYear=Number(period.slice(0,4))+(month===11?1:0);
   if(teacher&&dueMonth&&paymentDate&&(Number(paymentDate.slice(5,7))!==dueMonth||Number(paymentDate.slice(0,4))!==dueYear))return 'Teacher contract: March pay is paid in May, July pay in September, and November pay in January of the following year.';
   const duplicate=payrollRecords.find(x=>String(x.id)!==String(id)&&String(x.worker_id)===String(r.worker_id)&&String(x.pay_period)===String(period));
   if(duplicate)return 'A payroll record already exists for this worker and pay period. Edit the existing record instead.';
   return true;
  }});
  if(!entry)return;
  try{
   const period=entry.period,month=Number(period.slice(5,7)),keys=['basic_pay','allowances','overtime_pay','bonus_pay','commission_pay','advance_deduction','other_deductions'],v={};
   for(const k of keys)v[k]=Math.round(Number(entry[k]||0)*100);
   const grossC=v.basic_pay+v.allowances+v.overtime_pay+v.bonus_pay+v.commission_pay,napsaC=teacher?Math.round(v.basic_pay*0.05):0,netC=grossC-napsaC-v.advance_deduction-v.other_deductions;
   const row={pay_period:period,basic_pay:v.basic_pay/100,allowances:v.allowances/100,overtime_pay:v.overtime_pay/100,bonus_pay:v.bonus_pay/100,commission_pay:v.commission_pay/100,gross_pay:grossC/100,napsa_rate:teacher?5:0,napsa_amount:napsaC/100,advance_deduction:v.advance_deduction/100,other_deductions:v.other_deductions/100,net_pay:netC/100,payment_status:entry.status,payment_method:entry.method.trim()||'Cash',payment_date:entry.payment_date||null,payment_reference:entry.reference.trim()||null,approved_at:entry.status==='Approved'||entry.status==='Paid'?new Date().toISOString():null};
   const {data,error}=await sb.from('payroll_records').update(row).eq('id',id).eq('user_id',user.id).select('id').maybeSingle();if(error)throw error;if(!data)throw new Error('No payroll record was updated. Refresh the register and check your permissions.');
   try{await loadRecords();toast('Payroll record updated')}catch(refreshError){appAlert('Payroll record was updated, but the register did not refresh. Do not edit it again until you refresh. '+(refreshError?.message||''))}
  }catch(error){appAlert('Payroll record could not be updated: '+(error?.message||String(error)))}
 };
})();
;
/* GC bundle script 38: gc-v105-native-table-scroll-cleanup */
(()=>{
 'use strict';
 // Remove any legacy V101 decorative rails/wrappers left by an in-session update.
 // Normal page loads start clean; this is intentionally not a scroll listener.
 const clean=()=>{
  document.querySelectorAll('.gc-v101-scroll-rail').forEach(node=>node.remove());
  document.querySelectorAll('.gc-table-shell.gc-v101-scroll-host').forEach(node=>node.classList.remove('gc-v101-scroll-host'));
  document.querySelectorAll('.gc-v101-term-host').forEach(host=>{
   const wrap=host.querySelector(':scope > .tablewrap, :scope > .gc-term-table-scroll');
   if(host.dataset.gcV101Host==='1' && wrap && host.parentNode){
    host.parentNode.insertBefore(wrap,host);
    host.remove();
   }else host.classList.remove('gc-v101-term-host');
  });
 };
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',clean,{once:true});
 else clean();
})();
;
/* GC bundle script 39: gc-automatic-daily-payables-v111 */
(function(){
 'use strict';
 const isoToday=()=>new Date(Date.now()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,10);
 const centsV111=v=>Math.round((Number(v||0)+Number.EPSILON)*100);
 const sameTerms=(a,b)=>String(a?.repayment_type||'')===String(b?.repayment_type||'')&&centsV111(a?.repayment_amount)===centsV111(b?.repayment_amount)&&String(a?.repayment_date||'')===String(b?.repayment_date||'');

 // Once automatic deductions have begun, keep the agreed daily amount and start date stable.
 const payableForm=$('payableForm');
 if(payableForm){
  payableForm.addEventListener('submit',function(event){
   const id=String(payableForm.dataset.editingId||'');
   if(!id)return;
   const hasRecordedPayment=payablePayments.some(x=>String(x.payable_id)===id);
   if(!hasRecordedPayment)return;
   const old=payables.find(x=>String(x.id)===id);
   if(!old)return;
   const prior=typeof gcHydrateInvoice==='function'?gcHydrateInvoice(old):old;
   const next={repayment_type:$('repaymentType')?.value,repayment_amount:$('repaymentAmount')?.value,repayment_date:$('repaymentDate')?.value};
   if((String(prior.repayment_type||'')==='daily'||String(next.repayment_type||'')==='daily')&&!sameTerms(prior,next)){
    // Preserve the agreed repayment schedule, but do not cancel the entire invoice
    // update. Users must still be able to correct the supplier, invoice date,
    // due date, description, invoice totals and account channel when permitted.
    $('repaymentType').value=prior.repayment_type||'daily';
    $('repaymentAmount').value=Number(prior.repayment_amount||0).toFixed(2);
    $('repaymentDate').value=prior.repayment_date||$('repaymentDate').value;
    if(typeof updateRepaymentLabels==='function')updateRepaymentLabels();
    if(typeof updateRepaymentPreview==='function')updateRepaymentPreview();
    appAlert('This invoice already has recorded payments. Its agreed payment type, instalment amount and first payment date have been restored and kept unchanged. You can still update the other permitted invoice details.');
   }
  },true);
 }

 // Show the automatic repayments separately and clearly in payment history.
 window.viewPayablePayments=function(id){
  const p=payables.find(x=>String(x.id)===String(id));if(!p)return;
  const list=payablePayments.filter(x=>String(x.payable_id)===String(id)).slice().sort((a,b)=>String(a.payment_date||'').localeCompare(String(b.payment_date||''))||String(a.id||'').localeCompare(String(b.id||'')));
  const lines=list.map(x=>{const automatic=x.payment_source==='scheduled_daily';const account=automatic?(['Cash','Bank','Airtel Money','MTN MoMo'].includes(x.method)?x.method:'ACCOUNT NOT SPECIFIED (HISTORICAL)'):(x.method||'Payment');return `${x.payment_date} — ${money(x.amount)} — ${automatic?'AUTOMATIC DAILY REPAYMENT · '+account:account}${x.reference?' ('+x.reference+')':''}`});
  appAlert(`Invoice ${p.invoice_number}\nPayment history:\n${lines.length?lines.join('\n'):'No payments recorded.'}\n\nOutstanding: ${money(payableBalance(p))}`);
 };

 // Keep the agreed automatic status visible in the payables table.
 if(typeof renderPayables==='function'){
  const previousRenderPayables=renderPayables;
  renderPayables=function(...args){
   const out=previousRenderPayables.apply(this,args);
   const target=$('payableRows');if(!target)return out;
   [...(target.querySelectorAll('tbody tr')||[])].forEach(row=>{
    const edit=row.querySelector('[onclick*="editPayableInvoice"]');
    const match=edit?.getAttribute('onclick')?.match(/editPayableInvoice\('([^']+)'\)/);
    const p=match?payables.find(x=>String(x.id)===match[1]):null;
    if(!p||String(p.repayment_type||'')!=='daily'||!row.cells?.[5])return;
    let label=row.cells[5].textContent||'';
    label=label.replace(/\s*[·|]\s*AUTOMATIC DAILY REDUCTION/gi,'');
    const account=String(p.repayment_channel||'').trim();label=label.replace(/\s*[·|]\s*(?:CASH|BANK|AIRTEL MONEY|MTN MOMO|MONEY ACCOUNT NOT SET)$/i,'');row.cells[5].textContent=label+' · '+(account?'ACCOUNT: '+account:'MONEY ACCOUNT NOT SET')+' · AUTOMATIC DAILY REDUCTION';
   });
   return out;
  };
 }

 async function fetchAllPayablePayments(){
  const all=[];let offset=0;const pageSize=500,maxRows=25000;
  while(offset<maxRows){
   const result=await sb.from('trade_payable_payments').select('*').eq('user_id',user.id).order('payment_date',{ascending:true}).order('id',{ascending:true}).range(offset,offset+pageSize-1);
   if(result.error)throw result.error;
   const batch=Array.isArray(result.data)?result.data:[];all.push(...batch);
   if(batch.length<pageSize)break;
   offset+=batch.length;
  }
  if(all.length>=maxRows)throw new Error('The supplier payment register exceeded the safe refresh limit.');
  return all;
 }
 let rpcWarningShown=false,runInProgress=false;
 function setMigrationNotice(show){const node=$('gcAutoDailyRepaymentMigrationNotice');if(node)node.remove();void show;}
 async function applyAutomaticDailyRepayments(){
  if(runInProgress||userRole!=='administrator'||!sb||!user?.id)return 0;
  runInProgress=true;
  try{
   const {data,error}=await sb.rpc('gc_apply_daily_payable_repayments_v111',{p_as_of:isoToday()});
   if(error){
    const msg=String(error.message||error);
    console.warn('Automatic daily supplier repayments are not available yet. Run GC_TRADE_PAYABLES_AUTOMATIC_DAILY_REPAYMENTS.sql in Supabase:',msg);
    if(!rpcWarningShown){rpcWarningShown=true;window.gcDailyPayableSetupNeeded=true;}
    setMigrationNotice(true);
    return 0;
   }
   setMigrationNotice(false);
   window.gcDailyPayableSetupNeeded=false;
   const created=Math.max(0,Number(data)||0);
   if(created>0){
    payablePayments=await fetchAllPayablePayments();
    render();
    if(typeof renderDashExtras==='function')renderDashExtras();
    toast(`${created} automatic daily supplier repayment${created===1?'':'s'} applied.`);
   }
   return created;
  }catch(err){
   console.error('Automatic daily supplier repayment processing failed:',err);
   return 0;
  }finally{runInProgress=false;}
 }
 window.gcApplyAutomaticDailySupplierRepaymentsV111=applyAutomaticDailyRepayments;

 // Catch up missed dates after sign-in/reload and when the open website crosses midnight.
 const previousLoadRecords=loadRecords;
 if(!previousLoadRecords.__gcDailyPayablesV111){
  const wrappedLoadRecords=async function(...args){
   const result=await previousLoadRecords.apply(this,args);
   await applyAutomaticDailyRepayments();
   return result;
  };
  wrappedLoadRecords.__gcDailyPayablesV111=true;
  loadRecords=wrappedLoadRecords;
 }
 let lastLocalDate=isoToday();
 async function checkDateRollover(){
  const current=isoToday();
  if(current===lastLocalDate)return;
  lastLocalDate=current;
  if(userRole==='administrator'&&sb&&user?.id){
   try{await loadRecords()}catch(err){console.warn('Daily repayment catch-up on local date change failed:',err)}
  }
 }
 if(!window.gcDailyPayableRolloverTimerV111){
  window.gcDailyPayableRolloverTimerV111=setInterval(checkDateRollover,60000);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)checkDateRollover()});
 }
})();
;
/* GC bundle script 40: gc-themed-input-helper-v126 */
(function(){
 'use strict';
 if(window.gcThemedForm&&window.gcThemedForm.__v126)return;
 const style=document.createElement('style');
 style.id='gc-themed-input-styles-v126';
 style.textContent=`
 .gc-input-modal-overlay{position:fixed;inset:0;z-index:100500;display:flex;align-items:center;justify-content:center;padding:clamp(10px,3vw,24px);background:rgba(15,23,42,.66)}
 .gc-input-modal{width:min(640px,100%);max-height:min(92vh,900px);overflow:auto;background:#FFFFFF;color:#0F172A;border:1px solid #9CA3AF;border-top:5px solid #003366;border-radius:14px;box-shadow:0 22px 70px rgba(15,23,42,.3);padding:clamp(16px,3vw,24px);font-family:system-ui,-apple-system,Segoe UI,Arial,sans-serif}
 .gc-input-modal-header{margin:0 0 16px;padding:0 0 12px;border-bottom:1px solid #E5E7EB}
 .gc-input-modal-title{margin:0;color:#003366;font-size:17px;line-height:1.3;font-weight:850;letter-spacing:.025em;text-transform:uppercase}
 .gc-input-modal-description{margin:6px 0 0;color:#4B5563;font-size:13px;line-height:1.5}
 .gc-input-modal-fields{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
 .gc-input-modal-field{display:block;min-width:0;margin:0!important;color:#003366;font-size:12px!important;font-weight:800!important;line-height:1.35;text-transform:uppercase}
 .gc-input-modal-field.gc-input-full{grid-column:1/-1}
 .gc-input-modal-field>input,.gc-input-modal-field>select,.gc-input-modal-field>textarea{display:block;width:100%;min-width:0;min-height:44px;margin-top:6px;padding:10px 12px;border:1px solid #9CA3AF;border-radius:8px;background:#FFFFFF;color:#0F172A;font:500 15px/1.4 system-ui,-apple-system,Segoe UI,Arial,sans-serif;box-shadow:none;outline:none;text-transform:none}
 .gc-input-modal-field>textarea{min-height:88px;resize:vertical}
 .gc-input-modal-field>input:focus,.gc-input-modal-field>select:focus,.gc-input-modal-field>textarea:focus{border-color:#003366;box-shadow:0 0 0 3px rgba(0,51,102,.13)}
 .gc-input-modal-field>input::placeholder,.gc-input-modal-field>textarea::placeholder{color:#6B7280;opacity:1}
 .gc-input-modal-error{display:none;margin:12px 0 0;padding:9px 11px;border:1px solid #DC2626;border-radius:8px;background:#FEF2F2;color:#991B1B;font-size:12px;font-weight:650}
 .gc-input-modal-error.show{display:block}
 .gc-input-modal-actions{display:flex;justify-content:flex-end;gap:9px;flex-wrap:wrap;margin-top:19px;padding-top:13px;border-top:1px solid #E5E7EB}
 .gc-input-modal-actions button{min-height:40px;padding:9px 15px;border:1px solid transparent;border-radius:8px;font-size:12px;font-weight:800;letter-spacing:.02em}
 .gc-input-modal-cancel{background:#E5E7EB!important;color:#0F172A!important;border-color:#9CA3AF!important}
 .gc-input-modal-submit{background:#003366!important;color:#FFFFFF!important;border-color:#003366!important}
 .gc-input-modal-actions button:disabled{opacity:.55;cursor:wait}
 @media(max-width:520px){.gc-input-modal{border-radius:12px}.gc-input-modal-fields{grid-template-columns:1fr}.gc-input-modal-field.gc-input-full{grid-column:auto}.gc-input-modal-actions{display:grid;grid-template-columns:1fr 1fr}.gc-input-modal-actions button{width:100%}}
 `;
 document.head.appendChild(style);
 const esc=v=>String(v??'');
 window.gcThemedForm=function(config={}){
  if(window.gcThemedFormActive)return Promise.resolve(null);
  window.gcThemedFormActive=true;
  return new Promise(resolve=>{
   const previousFocus=document.activeElement;
   const overlay=document.createElement('div');overlay.className='gc-input-modal-overlay';overlay.setAttribute('data-gc-input-modal','true');
   const dialog=document.createElement('section');dialog.className='gc-input-modal';dialog.setAttribute('role','dialog');dialog.setAttribute('aria-modal','true');dialog.setAttribute('aria-label',String(config.title||'ENTER DETAILS'));
   const heading=document.createElement('header');heading.className='gc-input-modal-header';
   const title=document.createElement('h2');title.className='gc-input-modal-title';title.textContent=esc(config.title||'ENTER DETAILS');heading.appendChild(title);
   
   dialog.appendChild(heading);
   const form=document.createElement('form');form.noValidate=true;form.autocomplete='off';
   const grid=document.createElement('div');grid.className='gc-input-modal-fields';
   const controls=new Map();
   (Array.isArray(config.fields)?config.fields:[]).forEach((field,index)=>{
    const id=String(field.id||`field${index}`);
    const wrap=document.createElement('label');wrap.className='gc-input-modal-field'+(field.full?' gc-input-full':'');wrap.appendChild(document.createTextNode(esc(field.label||id)));
    let control;
    if(field.type==='select'){
     control=document.createElement('select');
     (field.options||[]).forEach(option=>{const item=typeof option==='string'?{value:option,label:option}:option;const opt=document.createElement('option');opt.value=esc(item.value);opt.textContent=esc(item.label??item.value);control.appendChild(opt)});
    }else if(field.type==='textarea'){control=document.createElement('textarea');control.rows=3;}
    else{control=document.createElement('input');control.type=['text','number','date','email','tel'].includes(field.type)?field.type:'text';}
    control.id='gcInputField_'+id.replace(/[^a-zA-Z0-9_-]/g,'_');control.name=id;control.value=field.value==null?'':String(field.value);control.autocomplete='off';
    if(field.placeholder)control.placeholder=esc(field.placeholder);
    if(field.required)control.required=true;
    if(field.readonly)control.readOnly=true;
    if(field.disabled)control.disabled=true;
    ['min','max','step','minlength','maxlength','pattern'].forEach(k=>{if(field[k]!==undefined&&field[k]!==null&&field[k]!=='')control.setAttribute(k,String(field[k]))});
    wrap.appendChild(control);
    grid.appendChild(wrap);controls.set(id,{control,field,wrap});
   });
   form.appendChild(grid);
   const error=document.createElement('div');error.className='gc-input-modal-error';error.setAttribute('role','alert');error.setAttribute('aria-live','polite');form.appendChild(error);
   const actions=document.createElement('div');actions.className='gc-input-modal-actions';
   const cancel=document.createElement('button');cancel.type='button';cancel.className='gc-input-modal-cancel';cancel.textContent=esc(config.cancelText||'CANCEL');
   const submit=document.createElement('button');submit.type='submit';submit.className='gc-input-modal-submit';submit.textContent=esc(config.submitText||'SAVE');
   actions.append(cancel,submit);form.appendChild(actions);dialog.appendChild(form);overlay.appendChild(dialog);document.body.appendChild(overlay);
   let done=false,submitting=false;
   const valuesNow=()=>{const out={};for(const [id,entry] of controls)out[id]=entry.control.value;return out};
   const showError=message=>{error.textContent=esc(message||'Please check the information entered.');error.classList.add('show')};
   const applyDynamic=updates=>{if(!updates||typeof updates!=='object')return;for(const [id,change] of Object.entries(updates)){const entry=controls.get(id);if(!entry||!change||typeof change!=='object')continue;for(const key of ['min','max','step'])if(Object.prototype.hasOwnProperty.call(change,key)){if(change[key]===null||change[key]==='')entry.control.removeAttribute(key);else entry.control.setAttribute(key,String(change[key]));}}};
   const runOnChange=()=>{if(typeof config.onChange!=='function')return;try{applyDynamic(config.onChange(valuesNow())||null)}catch(err){console.warn('The form could not refresh field constraints:',err)}};
   const finish=value=>{if(done)return;done=true;document.removeEventListener('keydown',onKey);overlay.removeEventListener('mousedown',onBackdrop);window.gcThemedFormActive=false;overlay.remove();if(previousFocus&&typeof previousFocus.focus==='function')setTimeout(()=>previousFocus.focus({preventScroll:true}),0);resolve(value)};
   const onKey=e=>{if(e.key==='Escape'){e.preventDefault();finish(null)}};
   const onBackdrop=e=>{if(e.target===overlay&&!submitting)finish(null)};
   cancel.addEventListener('click',()=>{if(!submitting)finish(null)});overlay.addEventListener('mousedown',onBackdrop);document.addEventListener('keydown',onKey);
   controls.forEach(entry=>{entry.control.addEventListener('input',runOnChange);entry.control.addEventListener('change',runOnChange)});
   form.addEventListener('submit',async e=>{
    e.preventDefault();if(done||submitting)return;
    error.textContent='';error.classList.remove('show');const values=valuesNow();
    for(const [id,entry] of controls){const v=entry.control.value,field=entry.field,c=entry.control,label=field.label||id;
     if(field.required&&!String(v).trim()){showError(`${label} is required.`);c.focus();return}
     if(c.type==='date'&&String(v).trim()){
      const d=new Date(`${v}T00:00:00Z`);if(Number.isNaN(d.getTime())||d.toISOString().slice(0,10)!==v){showError(`Enter a valid date for ${label}.`);c.focus();return}
      if(c.min&&v<c.min){showError(`${label} cannot be earlier than ${c.min}.`);c.focus();return}
      if(c.max&&v>c.max){showError(`${label} cannot be later than ${c.max}.`);c.focus();return}
     }
     if(c.type==='number'&&String(v).trim()!==''&&!Number.isFinite(Number(v))){showError(`Enter a valid number for ${label}.`);c.focus();return}
     if(c.type==='number'&&String(v).trim()!==''&&c.min!==''&&c.min!==undefined&&Number(v)<Number(c.min)){showError(`${label} must be at least ${c.min}.`);c.focus();return}
     if(c.type==='number'&&String(v).trim()!==''&&c.max!==''&&c.max!==undefined&&Number(v)>Number(c.max)){showError(`${label} cannot exceed ${c.max}.`);c.focus();return}
     if(c.type==='number'&&String(v).trim()!==''&&c.step&&c.step!=='any'){const base=Number(c.min||0),step=Number(c.step),n=(Number(v)-base)/step;if(Math.abs(n-Math.round(n))>1e-7){showError(`${label} must use increments of ${c.step}.`);c.focus();return}}
    }
    submitting=true;submit.disabled=true;cancel.disabled=true;submit.textContent='CHECKING…';
    try{
     if(typeof config.validate==='function'){
      const verdict=await config.validate(values);
      if(verdict!==true&&verdict!==undefined&&verdict!==null&&verdict!==''){
       submitting=false;submit.disabled=false;cancel.disabled=false;submit.textContent=esc(config.submitText||'SAVE');showError(typeof verdict==='string'?verdict:'Please correct the information entered.');return;
      }
     }
     finish(values);
    }catch(err){submitting=false;submit.disabled=false;cancel.disabled=false;submit.textContent=esc(config.submitText||'SAVE');showError(err?.message||String(err))}
   });
   runOnChange();const first=controls.values().next().value?.control;if(first)setTimeout(()=>first.focus(),30);else submit.focus();
  });
 };
 window.gcThemedForm.__v126=true;
 window.gcThemedInput=async function(options={}){const result=await window.gcThemedForm({title:options.title||'ENTER DETAILS',description:options.description||'',submitText:options.submitText||'CONTINUE',fields:[{id:'value',label:options.label||'VALUE',type:options.type||'text',value:options.value??'',placeholder:options.placeholder||'',required:!!options.required,min:options.min,max:options.max,step:options.step,options:options.options,hint:options.hint,full:true}]});return result?result.value:null;};
})();
;
/* GC bundle script 41: gc-v120-payment-deletion */
(function(){
 'use strict';
 if(typeof window.appAlert!=='function')window.appAlert=message=>window.alert(String(message??''));
 const escText=value=>String(value??'');
 const isAdmin=()=>!!(typeof userRole!=='undefined'&&userRole==='administrator'&&typeof user!=='undefined'&&user?.id&&typeof sb!=='undefined'&&sb);
 const byId=id=>document.getElementById(id);
 const safeButtonId=id=>String(id??'').replace(/\\/g,'\\\\').replace(/'/g,"\\'");
 function closeHistory(){const old=byId('gcPaymentHistoryOverlayV120');if(old){if(old._gcKeyHandler)document.removeEventListener('keydown',old._gcKeyHandler);old.remove();}}
 window.gcShowPaymentHistoryModal=function(title,headers,records,emptyText='No payments recorded.'){
  closeHistory();
  const overlay=document.createElement('div');overlay.id='gcPaymentHistoryOverlayV120';overlay.className='gc-payment-history-overlay-v120';overlay.setAttribute('role','presentation');
  const dialog=document.createElement('section');dialog.className='gc-payment-history-dialog-v120';dialog.setAttribute('role','dialog');dialog.setAttribute('aria-modal','true');dialog.setAttribute('aria-label',title);
  const head=document.createElement('div');head.className='gc-payment-history-head-v120';
  const heading=document.createElement('h2');heading.textContent=String(title||'PAYMENT HISTORY');
  const close=document.createElement('button');close.type='button';close.className='soft small';close.textContent='CLOSE';close.addEventListener('click',closeHistory);
  head.append(heading,close);dialog.appendChild(head);
  const scroller=document.createElement('div');scroller.className='gc-payment-history-scroll-v120';
  if(!records.length){const empty=document.createElement('p');empty.className='muted';empty.textContent=emptyText;scroller.appendChild(empty);}
  else{
   const table=document.createElement('table');table.className='gc-payment-history-table-v120';
   const thead=document.createElement('thead'),hr=document.createElement('tr');headers.forEach(label=>{const th=document.createElement('th');th.textContent=label;hr.appendChild(th)});const thAction=document.createElement('th');thAction.textContent='ACTION';hr.appendChild(thAction);thead.appendChild(hr);table.appendChild(thead);
   const tbody=document.createElement('tbody');records.forEach(record=>{const tr=document.createElement('tr');(record.cells||[]).forEach(value=>{const td=document.createElement('td');td.textContent=escText(value);tr.appendChild(td)});const action=document.createElement('td');if(record.editAction){const edit=document.createElement('button');edit.type='button';edit.className='soft small';edit.title='Edit payment';edit.setAttribute('aria-label','Edit payment');edit.innerHTML=window.gcPaymentPencilIcon;edit.addEventListener('click',()=>{closeHistory();record.editAction()});action.appendChild(edit);}if(record.action){const button=document.createElement('button');button.type='button';button.className='danger small';button.textContent=record.actionLabel||'DELETE';button.disabled=!!record.disabled; if(record.disabled)button.title=record.disabledReason||'This payment cannot be deleted here.';button.addEventListener('click',async()=>{button.disabled=true;try{const completed=await record.action();if(completed===true){closeHistory();return;}if(!byId('gcPaymentHistoryOverlayV120'))return;button.disabled=false;}catch(error){button.disabled=false;window.appAlert?.('Payment could not be deleted: '+(error?.message||String(error)));}});action.appendChild(button);if(record.disabledReason){const hint=document.createElement('div');hint.className='small muted';hint.textContent=record.disabledReason;action.appendChild(hint)}}else if(!record.editAction){action.textContent='—'}tr.appendChild(action);tbody.appendChild(tr)});table.appendChild(tbody);scroller.appendChild(table);
  }
  dialog.appendChild(scroller);overlay.appendChild(dialog);overlay.addEventListener('click',e=>{if(e.target===overlay)closeHistory()});overlay._gcKeyHandler=e=>{if(e.key==='Escape')closeHistory()};document.addEventListener('keydown',overlay._gcKeyHandler);document.body.appendChild(overlay);close.focus();
 };

 window.viewPayablePayments=function(id){
  const invoice=(typeof payables!=='undefined'?payables:[]).find(x=>String(x.id)===String(id));if(!invoice){window.appAlert?.('Invoice not found. Refresh the register.');return;}
  const rows=(typeof payablePayments!=='undefined'?payablePayments:[]).filter(x=>String(x.payable_id)===String(id)).slice().sort((a,b)=>String(b.payment_date||'').localeCompare(String(a.payment_date||''))).map(p=>{
   const scheduled=String(p.payment_source||'').toLowerCase()==='scheduled_daily';
   return {editAction:!scheduled&&isAdmin()?()=>window.gcEditRecordedPayment('supplier',p.id):null,cells:[p.payment_date||'—',Number(p.amount||0).toLocaleString('en-ZM',{minimumFractionDigits:2,maximumFractionDigits:2}),p.method||'—',p.reference||'—',scheduled?'AUTOMATIC':'MANUAL'],action:isAdmin()?()=>scheduled?false:window.gcDeletePaymentRecord('trade_payable_payments',p.id):null,actionLabel:'DELETE',disabled:scheduled,disabledReason:scheduled?'Automatic scheduled repayments are protected from deletion. Change the repayment plan instead.':' '};
  });
  window.gcShowPaymentHistoryModal('SUPPLIER PAYMENT HISTORY · '+(invoice.invoice_number||('INVOICE '+id)),['DATE','AMOUNT (ZMW)','MONEY ACCOUNT','REFERENCE','SOURCE'],rows);
 };

 window.gcDeletePaymentRecord=async function(table,id){
  const allowed=['trade_payable_payments','test_payments'];
  if(!allowed.includes(table)){window.appAlert?.('This payment type cannot be deleted through this action.');return false;}
  if(!isAdmin()){window.appAlert?.('Administrator access is required to delete an incorrectly recorded payment.');return false;}
  const {data:row,error:readError}=await sb.from(table).select('*').eq('id',id).eq('user_id',user.id).maybeSingle();
  if(readError)throw new Error('Could not read the selected payment. No records were deleted. '+readError.message);
  if(!row)throw new Error('This payment was not found in your account. Refresh the register.');
  if(table==='trade_payable_payments'&&String(row.payment_source||'').toLowerCase()==='scheduled_daily')throw new Error('Automatic daily repayments are protected. Change the invoice repayment plan rather than deleting an automatic entry.');
  const labels={trade_payable_payments:'supplier invoice payment',test_payments:'test-fee payment'};
  const detail=`${labels[table]} · ${row.payment_date||'—'} · ZMW ${Number(row.amount||0).toFixed(2)}`;
  if(!await window.themedConfirm(`Delete this incorrectly recorded ${detail}?\n\nThe related payment register totals and outstanding balance will be recalculated. This cannot be undone.`))return false;
  const {data:deleted,error}=await sb.from(table).delete().eq('id',id).eq('user_id',user.id).select('id').maybeSingle();
  if(error)throw new Error('Supabase could not delete the payment: '+error.message);
  if(!deleted)throw new Error('Supabase did not confirm the payment deletion. Check the register and permissions.');
  try{await loadRecords();window.toast?.('Payment deleted and balances refreshed')}catch(refreshError){closeHistory();window.appAlert('The payment was deleted, but the register could not refresh. Do not delete it again; refresh the page. '+(refreshError?.message||''));}return true;
 };

 window.gcDeleteReceivablePayment=async function(id){
  if(!isAdmin()){window.appAlert?.('Administrator access is required to delete a receivable payment.');return false;}
  const {data:payment,error:readError}=await sb.from('trade_receivable_payments').select('*').eq('id',id).eq('user_id',user.id).maybeSingle();
  if(readError)throw new Error('Could not verify the selected receipt. '+readError.message);
  if(!payment)throw new Error('This receipt was not found. Refresh the receivables register.');
  const receivable=(window.gcTradeReceivables||[]).find(r=>String(r.id)===String(payment.receivable_id));
  if(!await window.themedConfirm(`Delete this trade receivable receipt?\n\n${receivable?.customer_name||'Customer'} · ${receivable?.invoice_number||'Receivable'}\n${payment.payment_date} · ZMW ${Number(payment.amount||0).toFixed(2)}\n\nIts linked income transaction will also be removed. The outstanding receivable will be recalculated. This cannot be undone.`))return false;
  let transactionSnapshot=null,transactionDeleted=false;
  if(payment.transaction_id){
   const lookup=await sb.from('transactions').select('*').eq('id',payment.transaction_id).eq('user_id',user.id).maybeSingle();
   if(lookup.error)throw new Error('Could not verify the linked income transaction. No records were deleted. '+lookup.error.message);
   if(!lookup.data)throw new Error('The linked income transaction is missing. No receipt was deleted; reconcile this record first.');
   transactionSnapshot=lookup.data;
   const removed=await sb.from('transactions').delete().eq('id',payment.transaction_id).eq('user_id',user.id).select('id').maybeSingle();
   if(removed.error||!removed.data?.id)throw new Error('The linked income transaction could not be deleted, so the receipt was left unchanged. '+(removed.error?.message||''));
   transactionDeleted=true;
  }
  const removedPayment=await sb.from('trade_receivable_payments').delete().eq('id',id).eq('user_id',user.id).select('id').maybeSingle();
  if(removedPayment.error||!removedPayment.data?.id){
   const reason=removedPayment.error?.message||'Supabase did not confirm the receipt deletion.';
   if(transactionDeleted&&transactionSnapshot){
    const restorePayload={user_id:user.id,date:transactionSnapshot.date,type:transactionSnapshot.type,area:transactionSnapshot.area,category:transactionSnapshot.category,description:transactionSnapshot.description,amount:transactionSnapshot.amount,method:transactionSnapshot.method,notes:transactionSnapshot.notes};
    const restored=await sb.from('transactions').insert(restorePayload).select('id').single();
    if(restored.error||!restored.data?.id)throw new Error('Receipt deletion failed and its income transaction could not be restored. Please reconcile manually. '+reason+' '+(restored.error?.message||''));
    const relink=await sb.from('trade_receivable_payments').update({transaction_id:restored.data.id}).eq('id',id).eq('user_id',user.id).select('id').maybeSingle();
    if(relink.error||!relink.data?.id)throw new Error('Receipt deletion failed. The income transaction was restored, but its link could not be re-established. Please reconcile manually. '+(relink.error?.message||''));
   }
   throw new Error('Receivable payment could not be deleted: '+reason);
  }
  try{await loadRecords();window.toast?.('Receivable payment and linked income transaction deleted')}catch(refreshError){window.appAlert('The receipt and linked income transaction were deleted, but the register could not refresh. Do not delete it again; refresh the page. '+(refreshError?.message||''));}return true;
 };

 window.gcDeleteShopCreditPayment=async function(id){
  if(!isAdmin()){window.appAlert?.('Administrator access is required to delete a shop credit payment.');return false;}
  const key=String(id),locks=window.gcShopCreditDeleteLocksV120||(window.gcShopCreditDeleteLocksV120=new Set());
  if(locks.has(key))return false;
  locks.add(key);
  try{
   const payment=(typeof gcShopCustomerPayments!=='undefined'?gcShopCustomerPayments:[]).find(p=>String(p.id)===key);
   if(!payment){window.appAlert?.('Shop credit payment not found. Refresh the shop register.');return false;}
   const sale=(typeof gcShopSales!=='undefined'?gcShopSales:[]).find(s=>String(s.id)===String(payment.sale_id));
   if(!await window.themedConfirm(`Delete this shop credit payment?\n\n${sale?.customer_name||'Customer'} · ${sale?.receipt_number||payment.sale_id}\n${payment.payment_date||'—'} · ZMW ${Number(payment.amount||0).toFixed(2)}\n\nThe sale's amount-paid total will be recalculated. Any uniquely identifiable linked shop-income transaction will also be removed. This cannot be undone.`))return false;
   const {data,error}=await sb.rpc('gc_delete_shop_credit_payment_v120',{p_payment_id:key});
   if(error)throw new Error('Shop credit payment was not deleted: '+error.message);
   if(data!==true)throw new Error('Supabase did not confirm deletion of the shop credit payment.');
   try{await loadRecords();window.toast?.('Shop credit payment deleted and sale balance recalculated')}
   catch(refreshError){window.appAlert('The credit payment was deleted and the sale balance recalculated, but the register could not refresh. Do not delete it again; refresh the page. '+(refreshError?.message||''));}
   return true;
  }catch(error){
   window.appAlert?.('Shop credit payment could not be deleted: '+(error?.message||String(error)));
   return false;
  }finally{locks.delete(key)}
 };

 // Keep source payments as the deletion authority: linked income transactions must be removed
 // from their source register instead of being independently deleted from the Transactions table.
 if(typeof window.delTx==='function'){
  const oldDeleteTransaction=window.delTx;
  window.delTx=async function(id){
   if(!user?.id||!sb){window.appAlert?.('Your session has expired. No transaction was deleted.');return;}
   try{
    const [receivable,rent,shopCredit,expense]=await Promise.all([
     sb.from('trade_receivable_payments').select('id').eq('transaction_id',id).eq('user_id',user.id).limit(1),
     sb.from('rental_payments').select('id').eq('transaction_id',id).eq('user_id',user.id).limit(1),
     sb.from('gc_shop_customer_payments').select('id').eq('accounting_transaction_id',id).eq('user_id',user.id).limit(1),
     sb.from('gc_expense_management').select('id').eq('transaction_id',id).eq('user_id',user.id).limit(1)
    ]);
    const failed=[receivable,rent,shopCredit,expense].find(result=>result.error);
    if(failed){window.appAlert?.('Could not verify all linked source registers. No transaction was deleted. '+failed.error.message);return;}
    if((receivable.data||[]).length){window.appAlert?.('This transaction belongs to a trade receivable payment. Delete the receipt from Receivables so both records stay in sync.');return;}
    if((rent.data||[]).length){window.appAlert?.('This transaction belongs to a rent payment. Delete the receipt from Rent Payments so both records stay in sync.');return;}
    if((shopCredit.data||[]).length){window.appAlert?.('This transaction belongs to a shop credit payment. Delete it from the Shop Credit Payments register so the sale balance is recalculated.');return;}
    if((expense.data||[]).length){window.appAlert?.('This transaction belongs to a company expense. Change or manage it from Company Expenses so the source record and accounts stay in sync.');return;}

    // Shop sale income mirrors do not carry a transaction_id on the sale row. Resolve
    // their receipt reference and category before allowing direct ledger deletion.
    const tx=(typeof transactions!=='undefined'?transactions:[]).find(row=>String(row.id)===String(id));
    const category=String(tx?.category||'');
    if(tx&&tx.type==='Income'&&tx.area==='Shop'&&category.endsWith(' | Sales')){
     const shop=category.slice(0,-8);
     const sales=await sb.from('gc_shop_sales').select('receipt_number').eq('user_id',user.id).eq('shop',shop);
     if(sales.error){window.appAlert?.('Could not verify the source shop sale. No transaction was deleted. '+sales.error.message);return;}
     const description=String(tx.description||'');
     const linkedSale=(sales.data||[]).some(row=>description.startsWith('Shop sale '+String(row.receipt_number||'')+' — '));
     if(linkedSale){window.appAlert?.('This income entry belongs to a shop sale. Manage it from the Shop Sales register so its stock and paid totals remain consistent.');return;}
    }
   }catch(error){window.appAlert?.('Could not verify linked source records. No transaction was deleted. '+(error?.message||String(error)));return;}
   return oldDeleteTransaction(id);
  };
 }
})();
;
/* GC bundle script 42: gc-v124-compact-record-rows-js */
(function(){
 'use strict';
 if(window.gcV124CompactRowsInstalled)return;
 window.gcV124CompactRowsInstalled=true;
 const registerRules={
  payableRows:{
   whole:['area','invoice date','payment terms','paid'],
   stack:['area','invoice date','payment terms','paid'],
  },
  receivableRows:{
   whole:['invoice date','paid','daily increase'],
   stack:['invoice date','paid','daily increase'],
  }
 };
 function normalized(value){return String(value||'').replace(/[↕↑↓]/g,'').replace(/\s+/g,' ').trim().toLowerCase()}
 function hideForDetails(node){
  if(!node)return;
  node.dataset.gcCompactHidden='true';
  node.style.setProperty('display','none','important');
 }
 function compactTable(hostId,rule){
  const host=document.getElementById(hostId);if(!host)return;
  host.closest('.panel')?.querySelectorAll(':scope > .gc-compact-row-note').forEach(node=>node.remove());
  const table=host.querySelector('table[data-gc-table]');if(!table)return;
  const shell=table.closest('.gc-table-shell');if(!shell)return;
  shell.classList.add('gc-compact-details-mode');
  const kind=String(table.dataset.gcLayoutKind||'').toLowerCase();
  const isGrouped=(hostId==='payableRows'&&kind==='payables')||(hostId==='receivableRows'&&kind==='receivables');
  if(isGrouped){
   // Laptop grouped layouts retain each original field inside labelled stack items.
   // Hide only secondary items; Phase 9 Record Details deliberately reads all items.
   table.querySelectorAll('.gc-table-stack-item').forEach(item=>{
    const label=normalized(item.querySelector('.gc-table-stack-label')?.textContent||'');
    if(rule.stack.some(name=>label===name||label.startsWith(name+' ')))hideForDetails(item);
   });
   if(hostId==='receivableRows'){
    [...(table.tHead?.rows?.[0]?.cells||[])].forEach((th,index)=>{
     if(normalized(th.textContent)==='daily increase'){
      hideForDetails(th);
      [...(table.tBodies[0]?.rows||[])].forEach(row=>hideForDetails(row.cells[index]));
     }
    });
   }
  }else{
   const headers=[...(table.tHead?.rows?.[0]?.cells||[])];
   headers.forEach((th,index)=>{
    const label=normalized(th.textContent);
    if(rule.whole.some(name=>label===name||label.startsWith(name+' '))){
     hideForDetails(th);
     [...(table.tBodies[0]?.rows||[])].forEach(row=>{if(row.cells[index])hideForDetails(row.cells[index])});
    }
   });
  }
 }
 function applyAll(){
  Object.entries(registerRules).forEach(([id,rule])=>compactTable(id,rule));
 }
 let scheduled=false;
 function scheduleApply(){
  if(scheduled)return;scheduled=true;
  requestAnimationFrame(()=>{scheduled=false;applyAll()});
 }
 applyAll();
 // Registers are rebuilt after saves, edits, search and filter changes.
 // Reapply compaction after each rebuild or column reorder without changing records.
 const observer=new MutationObserver(records=>{
  if(records.some(record=>{
   const target=record.target;
   return target?.closest?.('#payableRows')||target?.closest?.('#receivableRows')||
    [...(record.addedNodes||[])].some(node=>node.nodeType===1&&(node.matches?.('#payableRows,#receivableRows')||node.querySelector?.('#payableRows table,#receivableRows table')));
  }))scheduleApply();
 });
 observer.observe(document.getElementById('app')||document.body,{childList:true,subtree:true});
 // Column customisation reorders table cells. Apply again after a user changes a layout.
 document.addEventListener('click',event=>{
  if(event.target.closest('.gc-column-settings,[data-gc-column-reset],[data-gc-column-move]'))scheduleApply();
 });
 document.addEventListener('change',event=>{
  if(event.target.closest('.gc-column-settings,[data-gc-column-visible]'))scheduleApply();
 });
})();
;
/* GC bundle script 43: gc-v125-compact-all-table-rows-js */
(function(){
 'use strict';
 if(window.gcV125CompactAllTablesInstalled)return;
 window.gcV125CompactAllTablesInstalled=true;
 const app=document.getElementById('app')||document.body;

 // These are supporting columns rather than the key identity/financial fields.
 // They remain in the row's original DOM and are shown in RECORD DETAILS.
 const globalHiddenLabels=[
  'notes','previous values','new values','reference / notes','narrative',
  'comments','remarks'
 ];
 const hostHiddenLabels={
  recent:['method'],
  allTx:['category','method'],
  shopTx:['category','method'],
  reportRows:['category','method'],
  schoolReportRows:['method'],
  tenantRows:['rental start date'],
  workerRows:['department','employment','frequency','added'],
  payrollRows:['gross pay','napsa','advance','other deductions','method'],
  rentSchedule:['period start','paid'],
  rentPaymentRows:['period start'],
  testPaymentRows:['class','method / reference'],
  payableRows:['area','invoice date','payment terms','paid'],
  receivableRows:['invoice date','paid','daily increase'],
  gcRecRows:['frequency'],
  gcTransferRows:['reference / notes'],
  gcReconcileRows:['movement dated on/after opening date','opening balance','opening date'],
  gcPettyRows:['reference'],
  gcAuditRows:['previous values','new values'],
  gcStockRows:['category / supplier','alert at','stock value','last movement','last sale'],
  gcSalesRows:['paid','method'],
  gcCustomerRows:['notes'],
  gcCreditRows:['notes'],
  gcLossRows:['notes'],
  gcMovementRows:['unit price / cost','notes'],
  schoolExpenseRows:['method'],
  gcAdvanceRows:['purpose','repaid'],
  gcPayrollAttendanceRows:['notes'],
  gcFixedAssetRows:['unit cost (zmw)','quantity','location','notes']
 };
 const groupedStackHidden={
  pupils:['date / school term / year'],
  workers:['department','employment','frequency','added'],
  payroll:['gross pay','napsa','advance','other deductions','method'],
  rentals:['rental start date'],
  rents:['period start','paid'],
  stock:['category / supplier','alert at','stock value','last movement','last sale'],
  payables:['area','invoice date','payment terms','paid'],
  receivables:['invoice date','paid','daily increase']
 };
 const groupedWholeHidden={
  pupils:[],workers:[],payroll:[],rentals:[],rents:[],stock:[],payables:[],receivables:[]
 };
 function normalize(value){
  return String(value??'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'')
   .replace(/[↕↑↓]/g,'').replace(/\s+/g,' ').trim().toLowerCase();
 }
 function sameLabel(actual,rule){
  const a=normalize(actual),r=normalize(rule);
  return a===r || a.startsWith(r+' ');
 }
 function addMarker(element){
  if(!element)return;
  element.dataset.gcCompactHidden='true';
 }
 function nearestHost(table){
  let node=table.closest('.gc-table-shell')?.parentElement;
  while(node&&node!==app&&node!==document.body){
   if(node.id)return node.id;
   node=node.parentElement;
  }
  return '';
 }
 function getColumnCells(table,index){
  const out=[];
  const header=table.tHead?.rows?.[0]?.cells?.[index];
  if(header)out.push(header);
  for(const row of [...(table.tBodies?.[0]?.rows||[])]){
   if(row.classList.contains('gc-empty-row')||row.classList.contains('gc-filter-empty-row'))continue;
   if(row.cells[index])out.push(row.cells[index]);
  }
  return out;
 }
 function hideColumn(table,index){
  if(!Number.isInteger(index)||index<0)return false;
  const cells=getColumnCells(table,index);
  if(!cells.length)return false;
  // Never hide the first identifying column; it is where RECORD DETAILS is placed.
  if(index===0)return false;
  cells.forEach(addMarker);
  return true;
 }
 function markStackItem(item){addMarker(item)}
 function compactGrouped(table,kind,host){
  const rules=[...(groupedStackHidden[kind]||[]),...(host==='payableRows'?['area','invoice date','payment terms','paid']:[]),...(host==='receivableRows'?['invoice date','paid','daily increase']:[])];
  const ruleSet=[...new Set(rules.map(normalize))];
  table.querySelectorAll('tbody .gc-table-stack').forEach(stack=>{
   const items=[...stack.querySelectorAll(':scope > .gc-table-stack-item')];
   items.forEach(item=>{
    const label=normalize(item.querySelector('.gc-table-stack-label')?.textContent||'');
    if(ruleSet.some(rule=>label===rule||label.startsWith(rule+' ')))markStackItem(item);
   });
   if(items.length&&items.every(item=>item.dataset.gcCompactHidden==='true')){
    const td=stack.closest('td');
    if(td){const index=[...td.parentElement.cells].indexOf(td);hideColumn(table,index)}
   }
  });
  // If a whole grouped column is configured as secondary, keep its original
  // values available to the details panel while removing it from the row.
  const hiddenGroups=groupedWholeHidden[kind]||[];
  const headers=[...(table.tHead?.rows?.[0]?.cells||[])];
  headers.forEach((th,index)=>{
   if(hiddenGroups.some(rule=>sameLabel(th.textContent,rule)))hideColumn(table,index);
  });
 }
 function compactNormalColumns(table,host,kind){
  const rules=[...globalHiddenLabels,...(hostHiddenLabels[host]||[])];
  // Very wide tables often contain extra descriptive fields. Keep the main
  // identity, date, amount/balance, status and action columns; place only the
  // recognised supporting fields in RECORD DETAILS.
  const headers=[...(table.tHead?.rows?.[0]?.cells||[])];
  headers.forEach((th,index)=>{
   const label=normalize(th.textContent);
   if(rules.some(rule=>sameLabel(label,rule)))hideColumn(table,index);
  });
 }
 function compactLongText(table){
  const rows=[...(table.tBodies?.[0]?.rows||[])];
  rows.forEach(row=>{
   if(row.classList.contains('gc-empty-row')||row.classList.contains('gc-filter-empty-row'))return;
   [...row.cells].forEach(cell=>{
    if(cell.querySelector('.gc-table-stack,.gc-v125-cell-preview,button,a,input,select,textarea,details,[contenteditable="true"]'))return;
    const text=String(cell.textContent||'').replace(/\s+/g,' ').trim();
    if(text.length<105)return;
    const preview=document.createElement('div');preview.className='gc-v125-cell-preview';
    preview.title=text;
    while(cell.firstChild)preview.appendChild(cell.firstChild);
    cell.appendChild(preview);
   });
  });
 }
 function compactTable(table){
  if(!table||!table.tHead?.rows?.[0]||!table.tBodies?.[0])return;
  const shell=table.closest('.gc-table-shell');if(!shell)return;
  const host=nearestHost(table);
  const kind=String(table.dataset.gcLayoutKind||'').toLowerCase();
  shell.classList.add('gc-v125-compact-table');
  compactNormalColumns(table,host,kind);
  if(kind)compactGrouped(table,kind,host);
  compactLongText(table);
  table.dataset.gcV125Compacted='true';
 }
 function applyAll(root=app){
  root.querySelectorAll?.('.gc-table-shell table[data-gc-table]').forEach(compactTable);
 }
 applyAll();
 let queued=false;const pending=new Set();
 function schedule(table){if(table)pending.add(table);if(queued)return;queued=true;
  requestAnimationFrame(()=>{queued=false;const list=[...pending];pending.clear();list.forEach(compactTable)});
 }
 if(window.MutationObserver){
  const observer=new MutationObserver(records=>{
   for(const record of records){
    const shell=record.target?.closest?.('.gc-table-shell');
    if(shell){const table=shell.querySelector('table[data-gc-table]');if(table)schedule(table);}
    for(const node of [...(record.addedNodes||[])]){
     if(node.nodeType!==1)continue;
     if(node.matches?.('.gc-table-shell table[data-gc-table]'))schedule(node);
     node.querySelectorAll?.('.gc-table-shell table[data-gc-table]').forEach(schedule);
    }
   }
  });
  observer.observe(app,{childList:true,subtree:true});
 }
 document.addEventListener('click',event=>{
  if(event.target.closest('.gc-column-settings,[data-gc-column-reset],[data-gc-column-move]')){
   document.querySelectorAll('#app .gc-table-shell table[data-gc-table]').forEach(table=>schedule(table));
  }
 });
 document.addEventListener('change',event=>{
  if(event.target.closest('.gc-column-settings,[data-gc-column-visible]')){
   const table=event.target.closest('.gc-table-shell')?.querySelector('table[data-gc-table]');schedule(table);
  }
 });
})();
;
/* GC bundle script 44: gc-v130-dashboard-predictor-script */
(function(){
 'use strict';
 const $=id=>document.getElementById(id);
 const channels=['Bank','Cash','Airtel Money','MTN MoMo'];
 const moneyOut=value=>typeof money==='function'?money(value):('K'+(Number(value)||0).toFixed(2));
 const round2=value=>Math.round((Number(value||0)+Number.EPSILON)*100)/100;
 const validDate=value=>/^\d{4}-\d{2}-\d{2}$/.test(String(value||''));
 const todayKey=()=>new Date(Date.now()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,10);
 function addDays(date,count){const d=new Date(String(date)+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+count);return d.toISOString().slice(0,10)}
 function dayDifference(a,b){return Math.round((Date.parse(String(b)+'T00:00:00Z')-Date.parse(String(a)+'T00:00:00Z'))/86400000)}
 function accountTotal(throughDate){
  const calculator=window.gcRecordedBalance;
  if(typeof calculator!=='function')throw new Error('The account balance calculator is not available.');
  return round2(channels.reduce((sum,channel)=>sum+Number(calculator(channel,'0001-01-01',throughDate)||0),0));
 }
 function payableMeta(record){
  const base=typeof gcHydrateInvoice==='function'?gcHydrateInvoice(record):record||{};
  const saved=typeof gcReadInvoiceMetadata==='function'?gcReadInvoiceMetadata(record):{};
  return {...saved,...base};
 }
 function projectUnrecordedDailySupplierDeductions(targetDate,today){
  const invoiceRows=Array.isArray(payables)?payables:[];
  const paymentRows=Array.isArray(payablePayments)?payablePayments:[];
  let projected=0;
  for(const raw of invoiceRows){
   const p=payableMeta(raw);
   if(String(p.repayment_type||'').toLowerCase()!=='daily')continue;
   const dailyAmount=Number(p.repayment_amount||0);
   const channel=String(p.repayment_channel||'');
   const channelStart=String(p.repayment_channel_start_date||'').slice(0,10);
   const repaymentStart=String(p.repayment_date||'').slice(0,10);
   if(!(dailyAmount>0)||!channels.includes(channel)||!validDate(repaymentStart))continue;
   const start=validDate(channelStart)&&channelStart>repaymentStart?channelStart:repaymentStart;
   if(start>targetDate)continue;
   let breakdown={principal:Math.max(0,Number(p.amount||0)),interest:0,total:Math.max(0,Number(p.amount||0))};
   if(typeof window.gcPayableAccruedBreakdown==='function'){
    try{breakdown=window.gcPayableAccruedBreakdown(raw,today)||breakdown}catch(_){/* Use the remaining principal fallback. */}
   }else if(typeof payableBalance==='function'){
    const total=Number(payableBalance(raw)||0);breakdown={principal:Math.max(0,total),interest:0,total:Math.max(0,total)};
   }
   let principal=Math.max(0,Number(breakdown.principal)||0);
   let interest=Math.max(0,Number(breakdown.interest)||0);
   if(principal+interest<=0)continue;
   const rate=Math.max(0,Number(p.daily_rate_percent||0));
   const accrualStart=String(p.accrual_start_date||'').slice(0,10);
   const accrualDays=Math.max(0,Math.floor(Number(p.accrual_days||0)));
   const compound=String(p.accrual_method||'simple').toLowerCase()==='compound';
   const savedFuture=new Map();
   paymentRows.filter(row=>String(row.payable_id)===String(raw.id)).forEach(row=>{
    const date=String(row.scheduled_date||row.payment_date||row.paid_at||'').slice(0,10);
    if(validDate(date)&&date>today&&date<=targetDate){savedFuture.set(date,(savedFuture.get(date)||0)+Math.max(0,Number(row.amount||0)))}
   });
   for(let date=addDays(today,1);date<=targetDate;date=addDays(date,1)){
    if(rate>0&&accrualDays>0&&validDate(accrualStart)){
     const elapsed=dayDifference(accrualStart,date);
     if(elapsed>=0&&elapsed<accrualDays){
      const base=compound?principal+interest:principal;
      interest+=Math.max(0,base*rate/100);
     }
    }
    const alreadySaved=Number(savedFuture.get(date)||0);
    let payment=0;
    if(alreadySaved>0){
     payment=alreadySaved;
    }else if(date>=start){
     payment=Math.min(dailyAmount,principal+interest);
     projected+=payment;
    }
    if(payment>0){
     let left=payment;
     const toInterest=Math.min(interest,left);interest=Math.max(0,interest-toInterest);left-=toInterest;
     const toPrincipal=Math.min(principal,left);principal=Math.max(0,principal-toPrincipal);
    }
    if(principal+interest<=0.005)break;
   }
  }
  return round2(projected);
 }
 function calculate(targetDate){
  const today=todayKey();
  if(!validDate(targetDate))throw new Error('Choose a valid date.');
  if(targetDate<today)throw new Error('Choose today or a future date.');
  if(dayDifference(today,targetDate)>3650)throw new Error('Choose a date within the next 10 years.');
  const current=accountTotal(today);
  const throughTarget=accountTotal(targetDate);
  // Future-dated rows already saved in the financial registers are included by
  // the account-ledger calculation. The remaining automatic daily supplier
  // repayments are estimated separately to avoid counting saved payments twice.
  const futureSaved=round2(throughTarget-current);
  const automaticDeductions=projectUnrecordedDailySupplierDeductions(targetDate,today);
  const total=round2(throughTarget-automaticDeductions);
  return {today,targetDate,days:dayDifference(today,targetDate),current,futureSaved,automaticDeductions,total};
 }
 function render(){
  const card=$('gcDashboardPredictor');if(!card)return;
  if(typeof userRole!=='undefined'&&userRole!=='administrator'){card.hidden=true;return}
  card.hidden=false;
  const dateInput=$('gcPredictorDate');if(!dateInput)return;
  const today=todayKey();dateInput.min=today;dateInput.max=addDays(today,3650);
  if(!dateInput.value||!validDate(dateInput.value))dateInput.value=today;
  const target=dateInput.value;
  try{
   const result=calculate(target);
   $('gcPredictorCurrent').textContent=moneyOut(result.current);
   $('gcPredictorFuture').textContent=moneyOut(result.futureSaved);
   $('gcPredictorDeductions').textContent=moneyOut(-result.automaticDeductions);
   $('gcPredictorTotal').textContent=moneyOut(result.total);
   const status=$('gcPredictorStatus');status.classList.remove('gc-predictor-error');
   status.textContent=target===today?'Showing the recorded company funds as of today.':`Projection for ${target} · ${result.days} day${result.days===1?'':'s'} ahead.`;
   card.dataset.calculatedFor=target;
   window.gcCompanyFundsPrediction=result;
  }catch(error){
   const status=$('gcPredictorStatus');status.classList.add('gc-predictor-error');status.textContent=error?.message||'The company funds prediction could not be calculated.';
   ['gcPredictorCurrent','gcPredictorFuture','gcPredictorDeductions','gcPredictorTotal'].forEach(id=>{if($(id))$(id).textContent='—'});
   window.gcCompanyFundsPrediction=null;
  }
 }
 function setup(){
  const dateInput=$('gcPredictorDate'),button=$('gcPredictorCalculate');if(!dateInput||!button||cardReady)return;
  cardReady=true;
  dateInput.value=todayKey();
  dateInput.addEventListener('change',render);
  button.addEventListener('click',render);
  const prior=window.gcRefreshDashboardFinancials;
  if(typeof prior==='function'&&!prior.__gcPredictorWrapped){
   const wrapped=function(...args){const result=prior.apply(this,args);render();return result};
   wrapped.__gcPredictorWrapped=true;window.gcRefreshDashboardFinancials=wrapped;
  }
  render();
 }
 let cardReady=false;
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',setup,{once:true});
 setTimeout(setup,0);
 const observer=new MutationObserver(()=>{if(!$('gcDashboardPredictor')?.isConnected)return;setup()});
 observer.observe(document.body,{childList:true,subtree:true});
})();
;
/* GC bundle script 45: gc-v143-searchable-entry-selects */
(()=>{
  const MIN_OPTIONS=6;
  let searchId=0;
  const isSelect=node=>node instanceof HTMLSelectElement;
  const eligible=s=>isSelect(s)&&!s.multiple&&!s.disabled&&!s.classList.contains('gc-table-sort-select')&&!s.closest('.gc-search-select')&&s.options.length>=MIN_OPTIONS;
  const getOptions=s=>[...s.options].filter(option=>option.value!=='');
  const init=s=>{
    if(!eligible(s)||s.dataset.gcSearchReady==='1')return;
    s.dataset.gcSearchReady='1';
    const wrap=document.createElement('div');
    wrap.className='gc-search-select';
    const input=document.createElement('input');
    input.type='search';
    input.className='gc-search-select-input';
    input.placeholder='Search or type to filter…';
    input.setAttribute('aria-label','Search available entries');
    input.autocomplete='off';
    input.spellcheck=false;
    const list=document.createElement('div');
    list.className='gc-search-select-list';
    list.id='gc-search-select-list-'+(++searchId);
    list.setAttribute('role','listbox');
    input.setAttribute('aria-controls',list.id);
    input.setAttribute('aria-expanded','false');
    wrap.append(input,list);
    s.parentNode.insertBefore(wrap,s);
    wrap.appendChild(s);
    s.classList.add('gc-search-select-native');

    const setSelectedLabel=()=>{
      const selected=s.selectedOptions&&s.selectedOptions[0];
      input.value=selected&&selected.value?selected.textContent.trim():'';
    };
    const render=()=>{
      const terms=input.value.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
      const options=getOptions(s).filter(option=>{
        const label=option.textContent.toLocaleLowerCase();
        return !terms.length||terms.every(term=>label.includes(term));
      });
      list.replaceChildren();
      if(!options.length){
        const empty=document.createElement('div');
        empty.className='gc-search-select-empty';
        empty.textContent='No matching entries';
        list.append(empty);
        return;
      }
      options.forEach(option=>{
        const button=document.createElement('button');
        button.type='button';
        button.className='gc-search-select-option';
        button.textContent=option.textContent.trim();
        button.disabled=option.disabled;
        button.setAttribute('role','option');
        button.setAttribute('aria-selected',String(s.value===option.value));
        button.addEventListener('mousedown',event=>event.preventDefault());
        button.addEventListener('click',()=>{
          s.value=option.value;
          s.dispatchEvent(new Event('input',{bubbles:true}));
          s.dispatchEvent(new Event('change',{bubbles:true}));
          setSelectedLabel();
          wrap.classList.remove('open');
          input.setAttribute('aria-expanded','false');
          render();
        });
        list.append(button);
      });
    };
    const open=()=>{
      wrap.classList.add('open');
      input.setAttribute('aria-expanded','true');
      render();
    };
    const close=()=>{
      wrap.classList.remove('open');
      input.setAttribute('aria-expanded','false');
      setSelectedLabel();
      render();
    };
    input.addEventListener('focus',()=>{
      open();
      input.select();
    });
    input.addEventListener('input',()=>{
      open();
      render();
    });
    input.addEventListener('keydown',event=>{
      if(event.key==='Escape'){
        event.preventDefault();
        close();
      }else if(event.key==='Enter'){
        const first=list.querySelector('button:not(:disabled)');
        if(first){event.preventDefault();first.click();}
      }else if(event.key==='ArrowDown'){
        const first=list.querySelector('button:not(:disabled)');
        if(first){event.preventDefault();first.focus();}
      }
    });
    s.addEventListener('change',()=>{
      setSelectedLabel();
      render();
    });
    s.addEventListener('input',()=>{
      setSelectedLabel();
      render();
    });
    new MutationObserver(()=>{
      if(!wrap.classList.contains('open'))setSelectedLabel();
      render();
    }).observe(s,{childList:true,subtree:true,characterData:true});
    setSelectedLabel();
    render();
  };
  const scan=root=>{
    if(isSelect(root))init(root);
    root.querySelectorAll?.('select').forEach(init);
  };
  const start=()=>{
    scan(document);
    document.addEventListener('click',event=>{
      document.querySelectorAll('.gc-search-select.open').forEach(wrap=>{
        if(!wrap.contains(event.target)){
          wrap.classList.remove('open');
          const input=wrap.querySelector('.gc-search-select-input');
          input?.setAttribute('aria-expanded','false');
          const select=wrap.querySelector('select');
          const selected=select?.selectedOptions?.[0];
          if(input)input.value=selected&&selected.value?selected.textContent.trim():'';
        }
      });
    });
    new MutationObserver(records=>{
      records.forEach(record=>{
        if(record.type==='attributes'&&isSelect(record.target))init(record.target);
        if(record.type==='childList'){
          if(isSelect(record.target))init(record.target);
          else if(record.target instanceof HTMLOptionElement&&isSelect(record.target.parentElement))init(record.target.parentElement);
          record.addedNodes.forEach(node=>{if(node.nodeType===1)scan(node);});
        }
      });
    }).observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['disabled','multiple','class']});
  };
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});
  else start();
})();
;
/* GC bundle script 46: gc-v154-working-capital-engine */
(function(){
 'use strict';
 const validDate=v=>/^\d{4}-\d{2}-\d{2}$/.test(String(v||'').slice(0,10));
 const dateOf=v=>{const d=String(v||'').slice(0,10);return validDate(d)?d:''};
 const todayKey=()=>typeof today==='string'&&validDate(today)?today:new Date(Date.now()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,10);
 const round2=v=>Math.round((Number(v||0)+Number.EPSILON)*100)/100;
 const arr=v=>Array.isArray(v)?v:[];
 const moneyNum=v=>{const n=Number(v||0);return Number.isFinite(n)&&n>0?n:0};
 const cleanName=v=>String(v||'').trim().toLowerCase().replace(/[^a-z0-9]+/g,' ');
 function plusDays(d,n){const x=new Date(d+'T12:00:00Z');x.setUTCDate(x.getUTCDate()+n);return x.toISOString().slice(0,10)}
 function plusMonthsClampedLocal(iso,n){const [y,m,d]=iso.split('-').map(Number),target=m-1+n,ty=y+Math.floor(target/12),tm=((target%12)+12)%12,last=new Date(Date.UTC(ty,tm+1,0)).getUTCDate();return `${ty}-${String(tm+1).padStart(2,'0')}-${String(Math.min(d,last)).padStart(2,'0')}`}
 function addMovement(out,date,bucket,delta,area,description,totals){
  const d=dateOf(date),v=round2(delta);if(!d||d>todayKey()||Math.abs(v)<0.005)return;
  if(bucket==='asset')totals.assets[area]=(totals.assets[area]||0)+v;else totals.liabilities[area]=(totals.liabilities[area]||0)+v;
  const type=bucket==='asset'?(v>0?'Income':'Expense'):(v>0?'Expense':'Income');
  out.push({date:d,type,amount:Math.abs(v),area:'Working Capital · '+area,description,workingCapitalAdjustment:true,workingCapitalBucket:bucket,workingCapitalDelta:v});
 }
 function appendAccruingBalance(out,bucket,area,issueDate,principal,terms,payments,description,totals){
  const issue=dateOf(issueDate),original=round2(principal);if(!issue||issue>todayKey()||original<=0)return 0;
  const rows=arr(payments).filter(p=>validDate(p.payment_date)&&dateOf(p.payment_date)<=todayKey()&&moneyNum(p.amount)>0).slice().sort((a,b)=>dateOf(a.payment_date).localeCompare(dateOf(b.payment_date))||String(a.id||'').localeCompare(String(b.id||'')));
  const before=rows.filter(p=>dateOf(p.payment_date)<issue).reduce((s,p)=>s+moneyNum(p.amount),0);
  let principalValue=Math.max(0,original-before),interestValue=0,last=round2(principalValue);
  if(last>0)addMovement(out,issue,bucket,last,area,description+' · invoice recognised',totals);
  const rate=Number(terms?.daily_rate_percent??terms?.dailyRatePercent??0),days=Math.max(0,Math.min(3650,Math.floor(Number(terms?.accrual_days??terms?.accrualDays??0))));
  const startRaw=dateOf(terms?.accrual_start_date??terms?.accrualStartDate),method=(terms?.accrual_method??terms?.accrualMethod)==='compound'?'compound':'simple';
  let i=0;while(i<rows.length&&dateOf(rows[i].payment_date)<issue)i++;
  const current=()=>round2(principalValue+interestValue);
  const applyPayment=p=>{const old=current();let left=moneyNum(p.amount);const toInterest=Math.min(interestValue,left);interestValue=Math.max(0,interestValue-toInterest);left=Math.max(0,left-toInterest);const toPrincipal=Math.min(principalValue,left);principalValue=Math.max(0,principalValue-toPrincipal);const next=current();if(next<old)addMovement(out,p.payment_date,bucket,next-old,area,description+' · payment reduced balance',totals);};
  if(rate>0&&Number.isFinite(rate)&&rate<=100&&days>0&&startRaw){
   const start=startRaw<issue?issue:startRaw,lastDay=plusDays(start,days-1);
   while(i<rows.length&&dateOf(rows[i].payment_date)<start){applyPayment(rows[i]);i++}
   for(let day=start;day<=lastDay&&day<=todayKey();day=plusDays(day,1)){
    const old=current(),base=method==='compound'?principalValue+interestValue:principalValue;
    interestValue+=Math.max(0,base*rate/100);const next=current();if(next>old)addMovement(out,day,bucket,next-old,area,description+' · daily increase',totals);
    while(i<rows.length&&dateOf(rows[i].payment_date)<=day){applyPayment(rows[i]);i++}
   }
  }
  while(i<rows.length){applyPayment(rows[i]);i++}
  return current();
 }
 function appendSimpleBalance(out,bucket,area,issueDate,amount,payments,description,totals){
  const issue=dateOf(issueDate),original=round2(amount);if(!issue||issue>todayKey()||original<=0)return 0;
  const rows=arr(payments).filter(p=>validDate(p.payment_date)&&dateOf(p.payment_date)<=todayKey()&&moneyNum(p.amount)>0).slice().sort((a,b)=>dateOf(a.payment_date).localeCompare(dateOf(b.payment_date))||String(a.id||'').localeCompare(String(b.id||'')));
  const prepaid=rows.filter(p=>dateOf(p.payment_date)<issue).reduce((s,p)=>s+moneyNum(p.amount),0);
  let balance=Math.max(0,original-prepaid);if(balance>0)addMovement(out,issue,bucket,balance,area,description+' · balance recognised',totals);
  rows.filter(p=>dateOf(p.payment_date)>=issue).forEach(p=>{const applied=Math.min(balance,moneyNum(p.amount));if(applied>0){balance=round2(balance-applied);addMovement(out,p.payment_date,bucket,-applied,area,description+' · payment reduced balance',totals)}});
  return balance;
 }
 function schoolPaymentsFor(p){
  const name=cleanName(p.full_name);if(!name)return[];
  const matched=arr(transactions).filter(t=>{const text=cleanName([t.description,t.category,t.notes].join(' '));return String(t.type||'').toLowerCase()==='income'&&['school','school fees'].includes(cleanName(t.area))&&name&&(' '+text+' ').includes(' '+name+' ')&&/fee|fees|tuition/i.test(text)}).filter(t=>validDate(t.date)).slice().sort((a,b)=>dateOf(a.date).localeCompare(dateOf(b.date)));
  const out=matched.map(t=>({payment_date:dateOf(t.date),amount:moneyNum(t.amount)})).filter(x=>x.amount>0);const covered=out.reduce((sum,x)=>sum+x.amount,0);const remaining=Math.max(0,round2(moneyNum(p.amount_paid)-covered));
  if(remaining>0){const fallback=dateOf(p.updated_at)||dateOf(p.created_at)||todayKey();out.push({payment_date:fallback,amount:remaining,undatedResidual:true})}
  return out;
 }
 function schoolFeeArrearsForPupil(p,asOf=todayKey()){
  const now=dateOf(asOf)||todayKey();
  const grade=arr(gradeFees).find(f=>cleanName(f.grade_name)===cleanName(p?.class_name));
  const fee=round2(moneyNum(grade?.fee_amount));
  const issue=dateOf(p?.enrollment_date)||dateOf(p?.created_at)||todayKey();
  if(!issue||issue>now)return {id:p?.id,name:p?.full_name||'Pupil',className:p?.class_name||'No grade',fee,paid:0,balance:0};
  const payments=schoolPaymentsFor(p).filter(x=>validDate(x.payment_date)&&dateOf(x.payment_date)<=now&&moneyNum(x.amount)>0);
  const paid=round2(payments.reduce((sum,x)=>sum+moneyNum(x.amount),0));
  const prepaid=payments.filter(x=>dateOf(x.payment_date)<issue).reduce((sum,x)=>sum+moneyNum(x.amount),0);
  let balance=Math.max(0,round2(fee-prepaid));
  payments.filter(x=>dateOf(x.payment_date)>=issue).forEach(x=>{balance=round2(Math.max(0,balance-moneyNum(x.amount)))});
  return {id:p?.id,name:p?.full_name||'Pupil',className:p?.class_name||'No grade',fee,paid,balance};
 }
 function schoolFeeArrearsByPupil(asOf=todayKey()){
  return arr(pupils).map(p=>schoolFeeArrearsForPupil(p,asOf));
 }
 window.gcGetSchoolFeeArrearsForPupil=schoolFeeArrearsForPupil;
 window.gcGetSchoolFeeArrearsByPupil=schoolFeeArrearsByPupil;
 function rentDueDate(start,dueDay){const parts=start.split('-').map(Number);let y=parts[0],m=parts[1],day=parts[2];if(dueDay<day){m++;if(m>12){m=1;y++}}const last=new Date(y,m,0).getDate();return `${y}-${String(m).padStart(2,'0')}-${String(Math.min(dueDay,last)).padStart(2,'0')}`}
 function gcShopCogsLedgerMatchesTransaction(sale,transaction,amount){
  if(!sale||!transaction)return false;
  const norm=value=>String(value??'').trim().toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
  const receipt=norm(sale.receipt_number);
  if(receipt.length<4)return false;
  const date=dateOf(sale.sale_date)||dateOf(sale.created_at);
  if(dateOf(transaction.date)!==date)return false;
  if(String(transaction.type||'').trim().toLowerCase()!=='expense')return false;
  if(!/(shop|grocery|saloon|tuck)/.test(norm(transaction.area)))return false;
  const expected=Math.round((Number(amount||0)+Number.EPSILON)*100);
  const actual=Math.round((Number(transaction.amount||0)+Number.EPSILON)*100);
  if(!Number.isFinite(expected)||expected<=0||expected!==actual)return false;
  const detail=norm([transaction.description,transaction.category,transaction.notes].filter(Boolean).join(' '));
  return detail.includes(receipt)&&/(cost of goods sold|cogs)/.test(detail);
 }
 window.gcShopCogsLedgerMatchesTransaction=gcShopCogsLedgerMatchesTransaction;
 function gcShopStockLossMatchesTransaction(movement,product,transaction){
  if(!movement||!transaction)return false;
  if(movement.transaction_id)return String(movement.transaction_id)===String(transaction.id);
  const kind=String(movement.movement_type||'').trim().toUpperCase();
  if(!['DAMAGE','EXPIRED'].includes(kind)||!product?.product_name)return false;
  const norm=value=>String(value??'').trim().toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
  if(dateOf(transaction.date)!==dateOf(movement.movement_date))return false;
  if(String(transaction.type||'').trim().toLowerCase()!=='expense'||norm(transaction.method)!=='other')return false;
  if(norm(transaction.area)!=='shop'||!norm(transaction.category).includes('stock loss'))return false;
  const expected=Math.round((Number(movement.amount||0)+Number.EPSILON)*100);
  const actual=Math.round((Number(transaction.amount||0)+Number.EPSILON)*100);
  if(!Number.isFinite(expected)||expected<=0||expected!==actual)return false;
  const detail=norm(transaction.description);
  const productName=norm(product.product_name);
  const movementNote=norm(movement.description),transactionNote=norm(transaction.notes);
  if(movementNote&&transactionNote!==movementNote)return false;
  return detail.includes(kind.toLowerCase()+' stock loss')&&detail.includes(productName);
 }
 window.gcShopStockLossMatchesTransaction=gcShopStockLossMatchesTransaction;
 function buildMovements(){
  const out=[],totals={assets:{'Trade Receivables':0,'School Fees':0,'Rental Arrears':0,'Shop Credit':0},liabilities:{'Trade Payables':0,'Supplier Opening Balances':0,'Approved Payroll':0}};
  const recs=arr(window.gcTradeReceivables),recPays=arr(window.gcTradeReceivablePayments);
  if(window.gcTradeReceivablesLoaded){recs.forEach(r=>appendAccruingBalance(out,'asset','Trade Receivables',r.invoice_date,r.amount,r,recPays.filter(p=>String(p.receivable_id)===String(r.id)),'Trade receivable '+(r.invoice_number||r.customer_name||''),totals));}
  // Tuition receivables: existing pupil amount_paid remains tuition-only; linked fee transactions
  // reduce the receivable, while unlinked residuals are dated to the pupil record's last update.
  arr(pupils).forEach(p=>{
   const grade=arr(gradeFees).find(f=>cleanName(f.grade_name)===cleanName(p.class_name)),fee=moneyNum(grade?.fee_amount);if(!fee)return;
   const issue=dateOf(p.enrollment_date)||dateOf(p.created_at)||todayKey();
   appendSimpleBalance(out,'asset','School Fees',issue,fee,schoolPaymentsFor(p),'Tuition arrears · '+(p.full_name||'Pupil'),totals);
  });
  // Rent is accrued when each scheduled period falls due. Prepayments reduce the due
  // balance on the due date; later receipts release the outstanding receivable.
  arr(tenants).forEach(t=>{
   const rent=moneyNum(t.monthly_rent),start=dateOf(t.rent_start_date);if(!rent||!start||start>todayKey())return;
   const dueDay=Math.min(31,Math.max(1,Number(t.due_day||start.slice(-2)||1)));let n=0;
   while(n<1200){const period=plusMonthsClampedLocal(start,n);if(period>todayKey())break;const dueDate=rentDueDate(period,dueDay);if(dueDate<=todayKey()){
    const payments=arr(rentPayments).filter(p=>String(p.rental_unit_id)===String(t.id)&&String(p.period_start)===period).map(p=>({payment_date:p.payment_date||p.created_at,amount:p.amount}));
    appendSimpleBalance(out,'asset','Rental Arrears',dueDate,rent,payments,'Rental arrears · '+(t.tenant_name||t.building||'Rental unit'),totals);
   }n++;
  }});
  // Completed shop-credit invoices. Initial deposits are distinct from later linked instalments.
  const shopSales=arr(typeof gcShopSales!=='undefined'?gcShopSales:[]),shopPays=arr(typeof gcShopCustomerPayments!=='undefined'?gcShopCustomerPayments:[]);
  shopSales.filter(s=>String(s.status||'').toUpperCase()==='COMPLETED'&&String(s.payment_method||'').toLowerCase()==='credit').forEach(s=>{
   const saleDate=dateOf(s.sale_date)||dateOf(s.created_at);if(!saleDate)return;const related=shopPays.filter(p=>String(p.sale_id)===String(s.id));const linked=related.reduce((sum,p)=>sum+moneyNum(p.amount),0);const initialPaid=Math.max(0,moneyNum(s.amount_paid)-linked);const outstandingAtSale=Math.max(0,moneyNum(s.total)-initialPaid);
   appendSimpleBalance(out,'asset','Shop Credit',saleDate,outstandingAtSale,related.map(p=>({payment_date:p.payment_date||p.created_at,amount:p.amount})),'Shop credit · '+(s.receipt_number||s.customer_name||s.id),totals);
  });
  // Supplier invoices (including agreed daily increases) are incurred obligations;
  // payment outflows reduce the liability and are already represented in the cash ledger.
  arr(payables).forEach(p=>{
   const issue=dateOf(p.invoice_date)||dateOf(p.created_at)||dateOf(p.due_date);if(!issue)return;
   let terms={...p};try{if(typeof gcReadInvoiceMetadata==='function')terms={...gcReadInvoiceMetadata(p),...p}}catch(_){}
   appendAccruingBalance(out,'liability','Trade Payables',issue,p.amount,terms,arr(payablePayments).filter(x=>String(x.payable_id)===String(p.id)),'Supplier payable · '+(p.invoice_number||p.id),totals);
  });
  // Supplier opening balances are opening liabilities, not cash payments.
  const rawDates=[...arr(transactions).map(t=>dateOf(t.date)),...arr(payables).map(p=>dateOf(p.invoice_date||p.created_at)),...arr(pupils).map(p=>dateOf(p.enrollment_date||p.created_at))].filter(Boolean).sort();
  const baseline=rawDates[0]||todayKey();
  arr(suppliers).forEach(s=>{const amount=moneyNum(s.opening_balance);if(amount>0)addMovement(out,dateOf(s.created_at)||dateOf(s.opening_balance_date)||baseline,'liability',amount,'Supplier Opening Balances','Supplier opening balance · '+(s.name||s.id),totals)});
  // Approved payroll is an incurred liability on the pay-period date. Paid payroll
  // releases it on the actual payment date; the cash expense remains in the ledger.
  arr(payrollRecords).forEach(r=>{
   const status=String(r.payment_status||'').trim().toLowerCase();if(!['approved','paid'].includes(status))return;
   const issue=dateOf(r.pay_period);const amount=moneyNum(r.net_pay);if(!issue||amount<=0)return;
   addMovement(out,issue,'liability',amount,'Approved Payroll','Approved payroll accrued · '+(r.worker_name||r.worker_id||'Worker'),totals);
   if(status==='paid')addMovement(out,dateOf(r.payment_date)||issue,'liability',-amount,'Approved Payroll','Payroll liability released on payment',totals);
  });
  // Shop cost of goods sold and recorded stock losses were in detailed reports but
  // not in dashboard totals. Add them once here, suppressing any matching ledger entry.
  const tx=arr(transactions),used=new Set();
  const mirrorShopCogs=(sale,amount)=>{
   const i=tx.findIndex((t,index)=>!used.has(index)&&window.gcShopCogsLedgerMatchesTransaction(sale,t,amount));
   if(i>=0){used.add(i);return true}
   return false;
  };
  const mirrorStockLoss=(movement,product)=>{
   const i=tx.findIndex((t,index)=>!used.has(index)&&window.gcShopStockLossMatchesTransaction(movement,product,t));
   if(i>=0){used.add(i);return true}
   return false;
  };
  const completedSales=shopSales.filter(s=>String(s.status||'').toUpperCase()==='COMPLETED');
  const saleItems=arr(typeof gcShopSaleItems!=='undefined'?gcShopSaleItems:[]);
  completedSales.forEach(s=>{const cost=round2(saleItems.filter(i=>String(i.sale_id)===String(s.id)).reduce((sum,i)=>sum+moneyNum(i.quantity)*moneyNum(i.unit_cost),0));if(cost>0&&!mirrorShopCogs(s,cost))out.push({date:dateOf(s.sale_date)||dateOf(s.created_at),type:'Expense',amount:cost,area:'Shops · Cost of goods sold',description:'Shop cost of goods sold · '+(s.receipt_number||s.id),workingCapitalAdjustment:false,shopCostAdjustment:true})});
  arr(typeof gcMovements!=='undefined'?gcMovements:[]).filter(m=>['EXPENSE','DAMAGE','EXPIRED'].includes(String(m.movement_type||'').toUpperCase())).forEach(m=>{const amount=moneyNum(m.amount),d=dateOf(m.movement_date),product=arr(typeof gcProducts!=='undefined'?gcProducts:[]).find(p=>String(p.id)===String(m.product_id));if(amount<=0||!d||m.transaction_id||mirrorStockLoss(m,product))return;out.push({date:d,type:'Expense',amount,area:'Shops · Stock loss / expense',description:'Shop stock loss / expense · '+(product?.product_name||m.product_name||m.reference||m.movement_type),workingCapitalAdjustment:false,shopCostAdjustment:true})});
  // Petty-cash book expenses are not transactions in this version of the schema.
  // Only actual Expense rows affect company negatives; opening funds, top-ups and
  // adjustments are movements within the cash book, not additional income.
  const pettyRows=arr(window.gcPettyCashRows),pettyTxUsed=new Set();
  const areaAliases=value=>{const k=cleanName(value);if(k==='rentals'||k==='rent')return ['rent','rentals'];if(['tuck shop','saloon','grocery','shop','shops'].includes(k))return ['shop','shops','tuck shop','saloon','grocery'];if(k==='school')return ['school'];return [k]};
  pettyRows.filter(r=>String(r.entry_type||'').trim().toLowerCase()==='expense').forEach(r=>{
   const amount=moneyNum(r.amount),d=dateOf(r.entry_date);if(amount<=0||!d||r.transaction_id)return;
   const aliases=new Set(areaAliases(r.business_area));const desc=cleanName(r.description),ref=cleanName(r.reference);
   const duplicate=tx.findIndex((t,i)=>!used.has(i)&&!pettyTxUsed.has(i)&&String(t.type||'').toLowerCase()==='expense'&&dateOf(t.date)===d&&Math.round(moneyNum(t.amount)*100)===Math.round(amount*100)&&aliases.has(cleanName(t.area))&&(desc&&cleanName([t.description,t.category,t.notes].join(' ')).includes(desc)||ref&&cleanName([t.description,t.category,t.notes].join(' ')).includes(ref)));
   if(duplicate>=0){used.add(duplicate);pettyTxUsed.add(duplicate);return}
   out.push({date:d,type:'Expense',amount,area:'Petty cash · '+(r.business_area||'Other'),description:'Petty cash expense · '+(r.description||r.reference||''),workingCapitalAdjustment:false,pettyCashExpense:true});
  });
  // Requirement amounts are explicit receipts distinct from tuition. The current pupil
  // schema has no per-requirement receipt date/channel, so use the pupil record update date
  // (then creation date, then today) and never add them to account-channel balances.
  arr(pupils).forEach(p=>{const paid=typeof gcPupilRequirementPayments==='function'?gcPupilRequirementFeesFromRow(p)+gcPupilFormFeeFromRow(p):0;if(paid>0){const d=dateOf(p.updated_at)||dateOf(p.created_at)||dateOf(p.enrollment_date)||todayKey(),name=cleanName(p.full_name);const posted=tx.filter(t=>String(t.type||'').toLowerCase()==='income'&&['school','school requirements','requirements'].includes(cleanName(t.area))&&dateOf(t.date)===d&&name&&cleanName([t.description,t.category,t.notes].join(' ')).includes(name)&&/(requirement|uniform|form|paper|tissue|soap|admission)/.test(cleanName([t.description,t.category,t.notes].join(' ')))).reduce((sum,t)=>sum+moneyNum(t.amount),0);const residual=Math.max(0,round2(paid-posted));if(residual>0)out.push({date:d,type:'Income',amount:residual,area:'School Requirements',description:'Newcomer requirement payments · '+(p.full_name||'Pupil'),requirementReceiptWithoutChannel:true})}});
  window.gcWorkingCapitalCurrent={assets:{...totals.assets},liabilities:{...totals.liabilities},tradeReceivablesLoaded:!!window.gcTradeReceivablesLoaded,asOf:todayKey()};
  window.gcWorkingCapitalBuildError='';
  return out.filter(r=>validDate(r.date)&&dateOf(r.date)<=todayKey()&&Number(r.amount)>0&&['income','expense'].includes(String(r.type||'').toLowerCase()));
 }
 window.gcBuildWorkingCapitalMovements=buildMovements;
 function currentSnapshot(){
  const now=todayKey(),snap={tradeReceivables:null,schoolFees:0,rentArrears:0,shopCredit:0,tradePayables:0,supplierOpening:0,approvedPayroll:0,staffAdvances:null,inventoryValue:null,pettyCashBalance:null,fixedAssetsGross:null,receivables:0,assets:0,recoverableAssets:0,totalRecordedAssets:0,liabilities:0,netTrackedPosition:0};
  // The movement builder is the single source of truth for current receivable and payable
  // balances. Reuse its totals here so cards, history, reports and alerts cannot diverge.
  let totals=window.gcWorkingCapitalCurrent;
  if(!totals||!totals.assets||!totals.liabilities||totals.asOf!==now){
   buildMovements();
   totals=window.gcWorkingCapitalCurrent||{};
  }
  const assets=totals.assets||{},liabilities=totals.liabilities||{};
  if(window.gcTradeReceivablesLoaded)snap.tradeReceivables=round2(assets['Trade Receivables']||0);
  snap.schoolFees=round2(assets['School Fees']||0);
  snap.rentArrears=round2(assets['Rental Arrears']||0);
  snap.shopCredit=round2(assets['Shop Credit']||0);
  snap.tradePayables=round2(liabilities['Trade Payables']||0);
  snap.supplierOpening=round2(liabilities['Supplier Opening Balances']||0);
  snap.approvedPayroll=round2(liabilities['Approved Payroll']||0);
  if(window.gcPayrollAdvancesLoaded)snap.staffAdvances=arr(window.gcPayrollAdvances).reduce((sum,r)=>sum+Math.max(0,moneyNum(r.amount)-moneyNum(r.amount_repaid)),0);
  snap.receivables=(snap.tradeReceivables||0)+snap.schoolFees+snap.rentArrears+snap.shopCredit;
  if(Array.isArray(typeof gcProducts!=='undefined'?gcProducts:null))snap.inventoryValue=arr(gcProducts).reduce((sum,r)=>sum+Math.max(0,Number(r.quantity||0))*moneyNum(r.unit_cost),0);
  if(window.gcPettyCashLoaded)snap.pettyCashBalance=arr(window.gcPettyCashRows).reduce((sum,r)=>sum+(String(r.entry_type||'').trim().toLowerCase()==='expense'?-1:1)*moneyNum(r.amount),0);
  if(window.gcFixedAssetRowsLoaded)snap.fixedAssetsGross=arr(window.gcFixedAssetRows).reduce((sum,r)=>sum+moneyNum(r.purchase_cost)*Math.max(0,Number(r.quantity||0)),0);
  snap.assets=snap.receivables+(snap.staffAdvances||0)+(snap.inventoryValue||0)+(snap.pettyCashBalance||0);
  snap.recoverableAssets=snap.assets;
  snap.totalRecordedAssets=snap.assets+(snap.fixedAssetsGross||0);
  snap.liabilities=snap.tradePayables+snap.supplierOpening+snap.approvedPayroll;
  snap.netTrackedPosition=snap.totalRecordedAssets-snap.liabilities;
  return snap;
 }
 window.gcGetWorkingCapitalSnapshot=currentSnapshot;
 function addDashboardDetails(){ /* Dashboard working-capital card intentionally removed at user request. */ }
 function moneyText(v){return typeof money==='function'?money(v):'K'+round2(v).toFixed(2)}
 function renderDetails(){
  if(typeof userRole!=='undefined'&&userRole!=='administrator')return;
  addDashboardDetails();const s=currentSnapshot(),set=(id,v)=>{const el=document.getElementById(id);if(el)el.textContent=v};
  set('gcDashTradeReceivables',s.tradeReceivables===null?'Not loaded':moneyText(s.tradeReceivables));
  set('gcWcTrade','Trade receivables: '+(s.tradeReceivables===null?'not loaded':moneyText(s.tradeReceivables)));
  set('gcWcSchool','School fees: '+moneyText(s.schoolFees));set('gcWcRent','Rental arrears: '+moneyText(s.rentArrears));set('gcWcShop','Shop credit: '+moneyText(s.shopCredit));set('gcWcAdvances','Staff advances recoverable: '+(s.staffAdvances===null?'not loaded':moneyText(s.staffAdvances)));set('gcWcInventory','Shop inventory at cost: '+(s.inventoryValue===null?'not loaded':moneyText(s.inventoryValue)));set('gcWcPetty','Petty cash book balance: '+(s.pettyCashBalance===null?'not loaded':moneyText(s.pettyCashBalance)));set('gcWcAssets','Total tracked current assets: '+moneyText(s.assets));set('gcWcFixed','Fixed assets gross cost: '+(s.fixedAssetsGross===null?'not loaded':moneyText(s.fixedAssetsGross)));set('gcWcTotalAssets','Total recorded assets: '+moneyText(s.totalRecordedAssets));
  set('gcWcPayables','Trade payables: '+moneyText(s.tradePayables));set('gcWcOpening','Supplier opening balances: '+moneyText(s.supplierOpening));set('gcWcPayroll','Approved payroll: '+moneyText(s.approvedPayroll));set('gcWcLiabilities','Total obligations: '+moneyText(s.liabilities));set('gcWcNet','Tracked assets less obligations: '+moneyText(s.netTrackedPosition));
 }
 const prevRefresh=window.gcRefreshDashboardFinancials;
 if(typeof prevRefresh==='function'&&!prevRefresh.__gcWorkingCapitalWrapped){const wrapped=function(...args){const result=prevRefresh.apply(this,args);try{renderDetails()}catch(e){console.warn('Working-capital summary could not refresh:',e)}return result};wrapped.__gcWorkingCapitalWrapped=true;window.gcRefreshDashboardFinancials=wrapped}
 async function loadWorkingCapitalSidecars(){if(!sb||!user?.id||userRole!=='administrator')return;const safe=async(table,order)=>{try{const q=sb.from(table).select('*').eq('user_id',user.id);const result=order?await q.order(order,{ascending:true}):await q;if(result.error)return {ok:false,rows:[]};return {ok:true,rows:result.data||[]}}catch(_){return {ok:false,rows:[]}}};const [petty,advances,assets]=await Promise.all([safe('gc_petty_cash','entry_date'),safe('gc_payroll_advances','advance_date'),safe('gc_fixed_assets','purchase_date')]);window.gcPettyCashRows=petty.rows;window.gcPettyCashLoaded=petty.ok;window.gcPayrollAdvances=advances.rows;window.gcPayrollAdvancesLoaded=advances.ok;if(typeof gcFixedAssetRows!=='undefined'){gcFixedAssetRows=assets.rows;gcFixedAssetRowsLoaded=assets.ok;window.gcFixedAssetRows=gcFixedAssetRows;window.gcFixedAssetRowsLoaded=assets.ok}window.dispatchEvent(new Event('gcWorkingCapitalSourcesUpdated'))}
 const oldLoad=window.loadRecords;if(typeof oldLoad==='function'&&!oldLoad.__gcWorkingCapitalWrapped){const wrapped=async function(...args){const initial=!window.gcRecordsInitialLoadComplete;const result=await oldLoad.apply(this,args);const refresh=async()=>{try{await loadWorkingCapitalSidecars();window.gcBuildWorkingCapitalMovements();renderDetails()}catch(e){console.warn('Working-capital refresh issue:',e)}};if(initial)await refresh();else{const run=()=>{refresh().catch(e=>console.warn('Background working-capital refresh failed:',e))};if(typeof window.requestIdleCallback==='function')window.requestIdleCallback(run,{timeout:1200});else setTimeout(run,40)}return result};wrapped.__gcWorkingCapitalWrapped=true;window.loadRecords=wrapped;}
 const oldRun=window.gcRunAccurateReportV98;if(typeof oldRun==='function'&&!oldRun.__gcWorkingCapitalWrapped){const wrapped=function(...args){const result=oldRun.apply(this,args);setTimeout(()=>{try{renderDetails()}catch(_){ }},0);return result};wrapped.__gcWorkingCapitalWrapped=true;window.gcRunAccurateReportV98=wrapped;window.runReport=wrapped;}
 window.addEventListener('gcCompanyMovementsUpdated',()=>{setTimeout(renderDetails,0)});
 window.addEventListener('gcWorkingCapitalSourcesUpdated',()=>{setTimeout(()=>{try{window.gcRefreshDashboardFinancials?.();renderDetails()}catch(_){ }},0)});
 document.addEventListener('DOMContentLoaded',()=>{try{window.gcBuildWorkingCapitalMovements();renderDetails()}catch(_){}});
 setTimeout(()=>{try{window.gcBuildWorkingCapitalMovements();renderDetails()}catch(_){ }},0);
})();
;
/* GC bundle script 47: gc-liabilities-module-v1 */
(function(){
 'use strict';
 const $=id=>document.getElementById(id);
 const esc=value=>String(value??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
 const arr=value=>Array.isArray(value)?value:[];
 const validDate=value=>/^\d{4}-\d{2}-\d{2}$/.test(String(value||'').slice(0,10));
 const dateOf=value=>{const d=String(value||'').slice(0,10);return validDate(d)?d:''};
 const round2=value=>Math.round((Number(value||0)+Number.EPSILON)*100)/100;
 const todayDate=()=>typeof today==='string'&&validDate(today)?today:new Date(Date.now()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,10);
 const plusDays=(date,count)=>{const d=new Date(date+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+count);return d.toISOString().slice(0,10)};
 const amount=value=>Number.isFinite(Number(value))?Number(value):0;
 const fmt=value=>typeof money==='function'?money(value):'K'+round2(value).toFixed(2);
 const liabilityRows=()=>arr(window.gcLiabilityRows);
 const paymentRows=()=>arr(window.gcLiabilityPaymentRows);
 window.gcLiabilitiesLoaded=window.gcLiabilitiesLoaded===true;
 window.gcLiabilityRows=arr(window.gcLiabilityRows);
 window.gcLiabilityPaymentRows=arr(window.gcLiabilityPaymentRows);

 function calculateLiability(record,payments,asOf){
  const issue=dateOf(record?.recognition_date);
  const through=dateOf(asOf)||todayDate();
  const original=round2(record?.original_amount);
  const rows=arr(payments).filter(p=>validDate(p.payment_date)&&dateOf(p.payment_date)<=through&&amount(p.amount)>0)
    .slice().sort((a,b)=>dateOf(a.payment_date).localeCompare(dateOf(b.payment_date))||String(a.created_at||'').localeCompare(String(b.created_at||''))||String(a.id||'').localeCompare(String(b.id||'')));
  if(!issue||issue>through||original<=0)return{balance:0,principal:0,interest:0,paid:0,events:[]};
  const events=[];
  const add=(date,delta,description)=>{
   const d=dateOf(date),value=round2(delta);
   if(!d||d>through||Math.abs(value)<0.005)return;
   events.push({date:d,type:value>0?'Expense':'Income',amount:Math.abs(value),area:'Working Capital · Other Liabilities',description:description,workingCapitalAdjustment:true,workingCapitalBucket:'liability',workingCapitalDelta:value,liabilityId:String(record.id||'')});
  };
  const before=rows.filter(p=>dateOf(p.payment_date)<issue).reduce((sum,p)=>sum+amount(p.amount),0);
  let principal=Math.max(0,round2(original-before)),interest=0,cursor=rows.findIndex(p=>dateOf(p.payment_date)>=issue);
  if(cursor<0)cursor=rows.length;
  if(principal>0)add(issue,principal,'Liability recognised · '+(record.title||record.creditor_name||'Company liability'));
  const annualRate=Math.max(0,Number(record.annual_interest_rate_percent||0));
  const days=Math.max(0,Math.min(3650,Math.floor(Number(record.interest_days||0))));
  const rawStart=dateOf(record.interest_start_date);
  const interestStart=annualRate>0&&days>0&&rawStart?(rawStart<issue?issue:rawStart):'';
  const current=()=>round2(principal+interest);
  const applyPayment=payment=>{
   const old=current();let left=amount(payment.amount);
   const toInterest=Math.min(interest,left);interest=Math.max(0,interest-toInterest);left=Math.max(0,left-toInterest);
   const toPrincipal=Math.min(principal,left);principal=Math.max(0,principal-toPrincipal);
   const next=current();if(next<old)add(payment.payment_date,next-old,'Liability repayment reduced the obligation · '+(record.title||'Liability'));
  };
  if(interestStart){
   while(cursor<rows.length&&dateOf(rows[cursor].payment_date)<interestStart){applyPayment(rows[cursor]);cursor++}
   const finalDay=plusDays(interestStart,days-1);
   for(let day=interestStart;day<=finalDay&&day<=through;day=plusDays(day,1)){
    const old=current(),base=record.interest_method==='compound'?principal+interest:principal;
    interest+=Math.max(0,base*(annualRate/365)/100);
    const next=current();if(next>old)add(day,next-old,'Interest accrued · '+(record.title||'Liability'));
    while(cursor<rows.length&&dateOf(rows[cursor].payment_date)<=day){applyPayment(rows[cursor]);cursor++}
   }
  }
  while(cursor<rows.length){applyPayment(rows[cursor]);cursor++}
  return{balance:current(),principal:round2(principal),interest:round2(interest),paid:round2(rows.reduce((sum,p)=>sum+amount(p.amount),0)),events:events,issueDate:issue};
 }
 window.gcLiabilityCalculateOutstandingV1=calculateLiability;
 window.gcLiabilityBuildWorkingCapitalMovementsV1=function(){
  if(!window.gcLiabilitiesLoaded)return{events:[],total:0,rows:[]};
  let events=[],total=0;
  liabilityRows().forEach(record=>{
   const p=paymentRows().filter(payment=>String(payment.liability_id)===String(record.id));
   const calc=calculateLiability(record,p,todayDate());
   total+=calc.balance;events.push(...calc.events);
  });
  return{events:events,total:round2(total),rows:liabilityRows()};
 };

 const previousBuild=window.gcBuildWorkingCapitalMovements;
 if(typeof previousBuild==='function'&&!previousBuild.__gcLiabilitiesWrapped){
  const wrapped=function(){
   const base=arr(previousBuild.apply(this,arguments));
   const extra=window.gcLiabilityBuildWorkingCapitalMovementsV1();
   if(window.gcWorkingCapitalCurrent&&window.gcWorkingCapitalCurrent.liabilities){
    window.gcWorkingCapitalCurrent.liabilities['Other Liabilities']=extra.total;
    window.gcWorkingCapitalCurrent.liabilitiesTotal=round2(
      amount(window.gcWorkingCapitalCurrent.liabilities['Trade Payables'])+
      amount(window.gcWorkingCapitalCurrent.liabilities['Supplier Opening Balances'])+
      amount(window.gcWorkingCapitalCurrent.liabilities['Approved Payroll'])+extra.total
    );
   }
   return base.concat(extra.events);
  };
  wrapped.__gcLiabilitiesWrapped=true;
  window.gcBuildWorkingCapitalMovements=wrapped;
 }
 const previousSnapshot=window.gcGetWorkingCapitalSnapshot;
 if(typeof previousSnapshot==='function'&&!previousSnapshot.__gcLiabilitiesWrapped){
  const wrapped=function(){
   const snapshot=previousSnapshot.apply(this,arguments);
   if(!window.gcLiabilitiesLoaded){snapshot.otherLiabilities=null;snapshot.liabilitiesComplete=false;return snapshot}
   const extra=window.gcLiabilityBuildWorkingCapitalMovementsV1();
   if(window.gcWorkingCapitalCurrent&&window.gcWorkingCapitalCurrent.liabilities){
    window.gcWorkingCapitalCurrent.liabilities['Other Liabilities']=extra.total;
   }
   snapshot.otherLiabilities=extra.total;
   snapshot.liabilities=round2(amount(snapshot.liabilities)+extra.total);
   snapshot.totalLiabilities=snapshot.liabilities;
   snapshot.liabilitiesComplete=true;
   snapshot.netTrackedPosition=round2(amount(snapshot.totalRecordedAssets)-snapshot.liabilities);
   return snapshot;
  };
  wrapped.__gcLiabilitiesWrapped=true;
  window.gcGetWorkingCapitalSnapshot=wrapped;
 }

 function classify(record,asOf){
  const due=dateOf(record.due_date),today=asOf||todayDate();
  const horizon=plusDays(today,365);
  return due&&due>horizon?'Long-term':'Current';
 }
 function statusOf(record,calc,asOf){
  if(calc.balance<=0.005)return'SETTLED';
  const due=dateOf(record.due_date),today=asOf||todayDate();
  if(due&&due<today)return'OVERDUE';
  return calc.paid>0?'PART PAID':'OUTSTANDING';
 }
 function totalsSnapshot(){
  const s=typeof window.gcGetWorkingCapitalSnapshot==='function'?window.gcGetWorkingCapitalSnapshot():null;
  const other=window.gcLiabilitiesLoaded?amount(s?.otherLiabilities):0;
  const trade=amount(s?.tradePayables),opening=amount(s?.supplierOpening),payroll=amount(s?.approvedPayroll);
  let tradeCurrent=0,tradeLong=0,overdue=0,due30=0;
  arr(typeof payables!=='undefined'?payables:[]).forEach(row=>{
   const balance=typeof payableBalance==='function'?amount(payableBalance(row)):Math.max(0,amount(row.amount)-paymentRows().filter(p=>String(p.payable_id)===String(row.id)).reduce((sum,p)=>sum+amount(p.amount),0));
   if(balance<=0)return;
   const due=dateOf(row.due_date);
   if(due&&due<todayDate())overdue+=balance;
   else if(due&&due<=plusDays(todayDate(),30))due30+=balance;
   if(due&&due>plusDays(todayDate(),365))tradeLong+=balance;else tradeCurrent+=balance;
  });
  arr(typeof payrollRecords!=='undefined'?payrollRecords:[]).forEach(row=>{
   if(String(row.payment_status||'').trim().toLowerCase()!=='approved')return;
   const balance=amount(row.net_pay),due=dateOf(row.pay_period);
   if(balance<=0||!due)return;
   if(due<todayDate())overdue+=balance;
   else if(due<=plusDays(todayDate(),30))due30+=balance;
  });
  const items=liabilityRows().map(record=>{
   const payments=paymentRows().filter(p=>String(p.liability_id)===String(record.id));
   const calc=calculateLiability(record,payments,todayDate());
   const due=dateOf(record.due_date);
   if(calc.balance>0&&due&&due<todayDate())overdue+=calc.balance;
   else if(calc.balance>0&&due&&due<=plusDays(todayDate(),30))due30+=calc.balance;
   return{record:record,calc:calc,status:statusOf(record,calc),classification:classify(record)};
  });
  const otherCurrent=items.filter(x=>x.classification==='Current').reduce((sum,x)=>sum+x.calc.balance,0);
  const otherLong=items.filter(x=>x.classification==='Long-term').reduce((sum,x)=>sum+x.calc.balance,0);
  const current=round2(tradeCurrent+opening+payroll+otherCurrent);
  const longTerm=round2(tradeLong+otherLong);
  const total=round2(trade+opening+payroll+other);
  return{total:total,other:round2(other),trade:round2(trade+opening),payroll:round2(payroll),current:current,longTerm:longTerm,overdue:round2(overdue),due30:round2(due30),items:items};
 }
 window.gcLiabilityTotalsV1=totalsSnapshot;

 function renderDashboardIntegration(){
  if(!window.gcLiabilitiesLoaded)return;
  const s=totalsSnapshot();
  const areas=$('areas');
  if(areas){
   $('gcOtherLiabilityArea')?.remove();
   const item=document.createElement('div');item.className='total-area';item.id='gcOtherLiabilityArea';
   const name=document.createElement('span');name.textContent='OTHER LIABILITIES · OUTSTANDING';
   const value=document.createElement('b');value.textContent=fmt(s.other);
   const detail=document.createElement('small');detail.className='gc-total-detail';detail.textContent='Included in TOTAL NEGATIVES and company obligations';
   item.append(name,value,detail);areas.appendChild(item);
  }
  const attention=$('gcDashAttention');
  if(attention){
   attention.querySelector('[data-gc-liability-attention]')?.remove();
   const late=s.items.filter(x=>x.status==='OVERDUE');
   const overdue=late.reduce((sum,x)=>sum+x.calc.balance,0);
   if(overdue>0){
    const box=document.createElement('div');box.className='gc-attention-item';box.dataset.gcLiabilityAttention='true';
    const mark=document.createElement('span');mark.className='gc-att-icon';mark.textContent='L';
    const copy=document.createElement('div');const heading=document.createElement('b');heading.textContent='Overdue company liabilities';
    const desc=document.createElement('span');desc.textContent=fmt(overdue)+' · LIABILITIES';copy.append(heading,desc);
    const button=document.createElement('button');button.type='button';button.className='soft small';button.textContent='View';button.addEventListener('click',()=>window.page?.('liabilities'));
    box.append(mark,copy,button);attention.appendChild(box);
   }
  }
 }
 const previousRefresh=window.gcRefreshDashboardFinancials;
 if(typeof previousRefresh==='function'&&!previousRefresh.__gcLiabilitiesWrapped){
  const wrapped=function(){
   const result=previousRefresh.apply(this,arguments);
   try{renderDashboardIntegration()}catch(error){console.warn('Liabilities dashboard summary could not refresh:',error)}
   return result;
  };
  wrapped.__gcLiabilitiesWrapped=true;
  window.gcRefreshDashboardFinancials=wrapped;
 }

 async function loadRows(){
  if(typeof userRole==='undefined'||userRole!=='administrator'||!user?.id||!sb){
   window.gcLiabilityRows=[];window.gcLiabilityPaymentRows=[];window.gcLiabilitiesLoaded=false;return false;
  }
  const state=$('gcLiabilityLoadState');
  if(state)state.textContent='Loading liabilities…';
  try{
   const results=await Promise.all([
    sb.from('gc_liabilities').select('*').eq('user_id',user.id).order('recognition_date',{ascending:false}).limit(1000),
    sb.from('gc_liability_payments').select('*').eq('user_id',user.id).order('payment_date',{ascending:false}).limit(3000)
   ]);
   if(results[0].error)throw results[0].error;
   if(results[1].error)throw results[1].error;
   window.gcLiabilityRows=results[0].data||[];
   window.gcLiabilityPaymentRows=results[1].data||[];
   window.gcLiabilitiesLoaded=true;
   window.gcLiabilityLoadError='';
   if(state)state.textContent=window.gcLiabilityRows.length+' liability record(s) loaded.';
   render();
   try{window.gcRefreshDashboardFinancials?.()}catch(error){console.warn('Company negatives did not refresh after liabilities loaded:',error)}
   window.dispatchEvent(new Event('gcWorkingCapitalSourcesUpdated'));
   return true;
  }catch(error){
   window.gcLiabilitiesLoaded=false;window.gcLiabilityLoadError=error?.message||String(error);
   if(state)state.textContent='Liabilities could not be loaded: '+window.gcLiabilityLoadError;
   render();
   return false;
  }
 }
 window.gcLoadLiabilitiesV1=loadRows;

 function csvCell(value){return'"'+String(value??'').replace(/"/g,'""')+'"'}
 function downloadCsv(){
  const rows=[['Title','Creditor','Category','Business area','Recognition date','Due date','Classification','Original amount ZMW','Paid ZMW','Interest accrued ZMW','Outstanding ZMW','Status','Annual interest %','Reference','Repayment terms','Collateral / security','Notes']];
  totalsSnapshot().items.forEach(item=>{
   const r=item.record,c=item.calc;
   rows.push([r.title,r.creditor_name,r.liability_category,r.business_area,r.recognition_date,r.due_date,item.classification,r.original_amount,c.paid,c.interest,c.balance,item.status,r.annual_interest_rate_percent,r.reference_number,r.repayment_terms,r.collateral_security,r.notes]);
  });
  const csv=rows.map(row=>row.map(csvCell).join(',')).join('\r\n');
  const url=URL.createObjectURL(new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8'}));
  const link=document.createElement('a');link.href=url;link.download='grateful-collective-liabilities.csv';void 0;setTimeout(()=>URL.revokeObjectURL(url),1000);
 }

 function render(){
  const host=$('gcLiabilityCards');if(!host)return;
  const totals=totalsSnapshot();
  const set=(id,value)=>{const node=$(id);if(node)node.textContent=value};
  set('gcLiabilityTotal',window.gcLiabilitiesLoaded?fmt(totals.total):'Not loaded');
  set('gcLiabilityCurrent',window.gcLiabilitiesLoaded?fmt(totals.current):'Not loaded');
  set('gcLiabilityLongTerm',window.gcLiabilitiesLoaded?fmt(totals.longTerm):'Not loaded');
  set('gcLiabilityOverdue',window.gcLiabilitiesLoaded?fmt(totals.overdue):'Not loaded');
  set('gcLiabilityDue30',window.gcLiabilitiesLoaded?fmt(totals.due30):'Not loaded');
  set('gcLiabilityTrade',window.gcLiabilitiesLoaded?fmt(totals.trade):'Not loaded');
  set('gcLiabilityPayroll',window.gcLiabilitiesLoaded?fmt(totals.payroll):'Not loaded');
  set('gcLiabilityOther',window.gcLiabilitiesLoaded?fmt(totals.other):'Not loaded');
  if(!window.gcLiabilitiesLoaded){host.innerHTML='<div class="gc-liab-empty">Liability records are unavailable. Check the database setup or refresh this section.</div>';return}
  const query=($('gcLiabilitySearch')?.value||'').trim().toLowerCase();
  const category=$('gcLiabilityFilterCategory')?.value||'';
  const filter=$('gcLiabilityFilterStatus')?.value||'';
  const selected=totals.items.filter(item=>{
   const r=item.record,calc=item.calc;
   const matchesText=[r.title,r.creditor_name,r.liability_category,r.business_area,r.reference_number,r.repayment_terms,r.notes].some(v=>String(v||'').toLowerCase().includes(query));
   return (!query||matchesText)&&(!category||r.liability_category===category)&&(!filter||(filter==='OPEN'?calc.balance>0:filter==='SETTLED'?calc.balance<=0.005:filter==='OVERDUE'?item.status==='OVERDUE':item.classification===filter));
  });
  if(!selected.length){host.innerHTML='<div class="gc-liab-empty">'+(totals.items.length?'No liabilities match these filters.':'No additional liabilities have been recorded yet.')+'</div>';return}
  host.innerHTML=selected.map(item=>{
   const r=item.record,c=item.calc;
   const payments=paymentRows().filter(p=>String(p.liability_id)===String(r.id)).slice().sort((a,b)=>dateOf(b.payment_date).localeCompare(dateOf(a.payment_date)));
   const statusClass=item.status.toLowerCase().replace(/\s+/g,'-');
   const due=r.due_date?esc(r.due_date):'No due date';
   const interestNote=Number(r.annual_interest_rate_percent)>0?'<div class="gc-liab-note">Interest: '+esc(r.annual_interest_rate_percent)+'% p.a. · '+esc(r.interest_method)+' · accrued '+fmt(c.interest)+'</div>':'';
   const paymentRowsHtml=payments.length?'<div class="gc-liab-history-wrap"><table class="gc-liab-history"><thead><tr><th>Date</th><th>Amount</th><th>Method</th><th>Reference / notes</th><th>Action</th></tr></thead><tbody>'+payments.map(p=>'<tr data-gc-liability-payment="'+esc(p.id)+'"><td>'+esc(p.payment_date)+'</td><td>'+fmt(p.amount)+'</td><td>'+esc(p.method)+'</td><td>'+esc([p.reference,p.notes].filter(Boolean).join(' · ')||'—')+'</td><td>'+window.gcPaymentEditButton('liability',p.id)+'</td></tr>').join('')+'</tbody></table></div>':'<p class="gc-liab-note">No payments recorded.</p>';
   return '<article class="gc-liab-card" data-gc-liability-record="'+esc(r.id)+'">'+
    '<div class="gc-liab-card-head"><div class="gc-liab-title-wrap"><h3>'+esc(r.title)+'</h3><p>'+esc(r.creditor_name)+' · '+esc(r.liability_category)+'</p><span class="gc-liab-type">'+item.classification.toUpperCase()+'</span></div><div class="gc-liab-balance"><span>OUTSTANDING</span><strong>'+fmt(c.balance)+'</strong><em class="gc-liab-status '+statusClass+'">'+item.status+'</em></div></div>'+
    '<div class="gc-liab-metrics"><div><span>ORIGINAL</span><b>'+fmt(r.original_amount)+'</b></div><div><span>PAID</span><b>'+fmt(c.paid)+'</b></div><div><span>DUE DATE</span><b>'+due+'</b></div></div>'+
    interestNote+
    '<div class="gc-liab-meta">'+(r.reference_number?'Reference: '+esc(r.reference_number)+' · ':'')+'Recognised '+esc(r.recognition_date)+' · '+esc(r.business_area||'Administration')+'</div>'+
    (r.repayment_terms?'<p class="gc-liab-note">Terms: '+esc(r.repayment_terms)+'</p>':'')+
    (r.collateral_security?'<p class="gc-liab-note">Security: '+esc(r.collateral_security)+'</p>':'')+
    (r.notes?'<p class="gc-liab-note">'+esc(r.notes)+'</p>':'')+
    '<div class="gc-liab-actions"><button type="button" class="primary" data-gc-liability-action="pay" data-id="'+esc(r.id)+'" '+(c.balance<=0.005?'disabled':'')+'>Record payment</button><button type="button" class="soft" data-gc-liability-action="edit" data-id="'+esc(r.id)+'">Edit</button><button type="button" class="soft" data-gc-liability-action="delete" data-id="'+esc(r.id)+'" '+(payments.length?'disabled title="A liability with payment history cannot be deleted"':'')+'>Delete</button></div>'+
    '<details class="gc-liab-history"><summary>Payment history ('+payments.length+')</summary>'+paymentRowsHtml+'</details>'+
    '</article>';
  }).join('');
 }
 window.gcRenderLiabilitiesV1=render;

 function fillForm(record){
  const form=$('gcLiabilityForm');if(!form)return;
  $('gcLiabilityRecordId').value=record?.id||'';
  $('gcLiabilityTitle').value=record?.title||'';
  $('gcLiabilityCreditor').value=record?.creditor_name||'';
  $('gcLiabilityCategory').value=record?.liability_category||'Loans & borrowings';
  $('gcLiabilityArea').value=record?.business_area||'Administration';
  $('gcLiabilityRecognition').value=record?.recognition_date||todayDate();
  $('gcLiabilityDue').value=record?.due_date||'';
  $('gcLiabilityAmount').value=record?.original_amount??'';
  $('gcLiabilityInterest').value=record?.annual_interest_rate_percent??'0';
  $('gcLiabilityInterestStart').value=record?.interest_start_date||'';
  $('gcLiabilityInterestDays').value=record?.interest_days??'0';
  $('gcLiabilityInterestMethod').value=record?.interest_method||'simple';
  $('gcLiabilityReference').value=record?.reference_number||'';
  $('gcLiabilityTerms').value=record?.repayment_terms||'';
  $('gcLiabilityCollateral').value=record?.collateral_security||'';
  $('gcLiabilityNotes').value=record?.notes||'';
  $('gcLiabilityFormTitle').textContent=record?'EDIT LIABILITY':'RECORD A LIABILITY';
  $('gcLiabilitySubmit').textContent=record?'Save changes':'Save liability';
  $('gcLiabilityCancelEdit').hidden=!record;
  $('gcLiabilityForm')?.scrollIntoView({behavior:'smooth',block:'start'});
 }
 function clearForm(){const form=$('gcLiabilityForm');if(form){form.reset();fillForm(null)}}
 function formPayload(){
  const title=$('gcLiabilityTitle').value.trim(),creditor=$('gcLiabilityCreditor').value.trim();
  const category=$('gcLiabilityCategory').value,recognition=$('gcLiabilityRecognition').value,due=$('gcLiabilityDue').value||null;
  const principal=Number($('gcLiabilityAmount').value),rate=Number($('gcLiabilityInterest').value||0),days=Number($('gcLiabilityInterestDays').value||0);
  if(!title||title.length>180||!creditor||creditor.length>180)throw new Error('Enter a liability name and creditor.');
  if(!['Loans & borrowings','Tax','Rent / lease','Utilities','Insurance','Accrued expenses','Customer deposits','Legal obligations','Other'].includes(category))throw new Error('Choose a valid liability category.');
  if(!validDate(recognition)||recognition>todayDate())throw new Error('Enter a valid recognition date that is not in the future.');
  if(due&&(!validDate(due)||due<recognition))throw new Error('The due date must be on or after the recognition date.');
  if(!Number.isFinite(principal)||principal<=0||Math.round(principal*100)!==principal*100)throw new Error('Enter a positive amount in ZMW with no more than two decimal places.');
  if(!Number.isFinite(rate)||rate<0||rate>100||Math.round(rate*10000)!==rate*10000)throw new Error('Annual interest must be between 0 and 100 with up to four decimal places.');
  if(!Number.isInteger(days)||days<0||days>3650)throw new Error('Interest duration must be a whole number between 0 and 3,650 days.');
  const interestStart=$('gcLiabilityInterestStart').value||null;
  if(rate>0&&(!interestStart||!validDate(interestStart)||!Number.isInteger(days)||days<1))throw new Error('For interest-bearing liabilities, enter the interest start date and duration.');
  if(interestStart&&(!validDate(interestStart)||interestStart<recognition))throw new Error('Interest cannot start before the liability recognition date.');
  return{
   title:title,creditor_name:creditor,liability_category:category,business_area:$('gcLiabilityArea').value||'Administration',
   recognition_date:recognition,due_date:due,original_amount:round2(principal),
   annual_interest_rate_percent:round2(rate*10000)/10000,interest_method:$('gcLiabilityInterestMethod').value||'simple',
   interest_start_date:rate>0?interestStart:null,interest_days:rate>0?days:0,
   reference_number:$('gcLiabilityReference').value.trim()||null,
   repayment_terms:$('gcLiabilityTerms').value.trim()||null,
   collateral_security:$('gcLiabilityCollateral').value.trim()||null,
   notes:$('gcLiabilityNotes').value.trim()||null,
   updated_at:new Date().toISOString()
  };
 }

 async function saveLiability(event){
  event.preventDefault();
  const form=$('gcLiabilityForm');if(form.dataset.saving==='true')return;
  form.dataset.saving='true';const button=$('gcLiabilitySubmit');button.disabled=true;
  try{
   if(userRole!=='administrator'||!sb||!user?.id)throw new Error('Administrator access required.');
   const payload=formPayload(),id=$('gcLiabilityRecordId').value;
   if(id){
    const payments=paymentRows().filter(p=>String(p.liability_id)===String(id));
    if(payments.length){
     const immutableFields=[
      ['recognition_date',payload.recognition_date,dateOf(record.recognition_date)],
      ['original_amount',round2(payload.original_amount),round2(record.original_amount)],
      ['annual_interest_rate_percent',Number(payload.annual_interest_rate_percent||0),Number(record.annual_interest_rate_percent||0)],
      ['interest_method',payload.interest_method,record.interest_method||'simple'],
      ['interest_start_date',payload.interest_start_date||null,record.interest_start_date||null],
      ['interest_days',Number(payload.interest_days||0),Number(record.interest_days||0)]
     ];
     if(immutableFields.some(([,next,original])=>next!==original)){
      throw new Error('Recognition date, original principal and interest terms cannot be changed after payments are recorded. Keep the payment history intact and record any correction as a separate adjustment.');
     }
    }
    const result=await sb.from('gc_liabilities').update(payload).eq('id',id).eq('user_id',user.id).select('id').maybeSingle();
    if(result.error)throw result.error;if(result.data?.id!==id)throw new Error('The liability update was not confirmed.');
    toast('Liability updated');
   }else{
    const result=await sb.from('gc_liabilities').insert({...payload,user_id:user.id}).select('id').maybeSingle();
    if(result.error)throw result.error;if(!result.data?.id)throw new Error('Supabase did not confirm the liability record.');
    toast('Liability recorded');
   }
   clearForm();await loadRows();
  }catch(error){appAlert('Liability could not be saved: '+(error?.message||String(error)))}
  finally{form.dataset.saving='false';button.disabled=false}
 }
 function openPaymentDialog(id){
  const record=liabilityRows().find(r=>String(r.id)===String(id));if(!record)return;
  const payments=paymentRows().filter(p=>String(p.liability_id)===String(id));
  const calc=calculateLiability(record,payments,todayDate());
  if(calc.balance<=0.005)return;
  $('gcLiabilityPaymentId').value=id;
  $('gcLiabilityPaymentTitle').textContent=record.title+' · '+record.creditor_name;
  $('gcLiabilityPaymentOutstanding').textContent='Outstanding: '+fmt(calc.balance);
  $('gcLiabilityPaymentDate').value=todayDate();
  const latestPaymentDate=payments.map(p=>dateOf(p.payment_date)).filter(Boolean).sort().slice(-1)[0]||record.recognition_date;
  $('gcLiabilityPaymentDate').min=latestPaymentDate>record.recognition_date?latestPaymentDate:record.recognition_date;
  $('gcLiabilityPaymentDate').max=todayDate();
  $('gcLiabilityPaymentAmount').value='';
  $('gcLiabilityPaymentAmount').max=calc.balance.toFixed(2);
  $('gcLiabilityPaymentMethod').value='Bank';
  $('gcLiabilityPaymentReference').value='';
  $('gcLiabilityPaymentNotes').value='';
  $('gcLiabilityPaymentDialog').showModal();
 }
 async function recordPayment(event){
  event.preventDefault();
  const form=$('gcLiabilityPaymentForm');if(form.dataset.saving==='true')return;
  form.dataset.saving='true';const button=$('gcLiabilityPaymentSubmit');button.disabled=true;
  try{
   const id=$('gcLiabilityPaymentId').value,record=liabilityRows().find(r=>String(r.id)===String(id));
   if(userRole!=='administrator'||!record||!sb||!user?.id)throw new Error('Administrator access and an existing liability are required.');
   const paymentDate=$('gcLiabilityPaymentDate').value,paidAmount=Number($('gcLiabilityPaymentAmount').value);
   const method=$('gcLiabilityPaymentMethod').value;
   const calc=calculateLiability(record,paymentRows().filter(p=>String(p.liability_id)===String(id)),todayDate());
   const latestPaymentDate=paymentRows().filter(p=>String(p.liability_id)===String(id)).map(p=>dateOf(p.payment_date)).filter(Boolean).sort().slice(-1)[0]||record.recognition_date;
   if(!validDate(paymentDate)||paymentDate>todayDate()||paymentDate<latestPaymentDate)throw new Error('Payments must be entered in date order, on or after the latest recorded payment date.');
   if(!Number.isFinite(paidAmount)||paidAmount<=0||Math.round(paidAmount*100)!==paidAmount*100||paidAmount>calc.balance+0.005)throw new Error('Payment must be positive and cannot exceed the current outstanding balance of '+fmt(calc.balance)+'.');
   const result=await sb.rpc('gc_record_liability_payment_v1',{
    p_liability_id:id,p_payment_date:paymentDate,p_amount:round2(paidAmount),p_method:method,
    p_reference:$('gcLiabilityPaymentReference').value.trim()||null,
    p_notes:$('gcLiabilityPaymentNotes').value.trim()||null
   });
   if(result.error)throw result.error;
   const row=Array.isArray(result.data)?result.data[0]:result.data;
   if(!row?.payment_id||!row?.transaction_id)throw new Error('The payment transaction was not confirmed. Refresh the register before trying again.');
   $('gcLiabilityPaymentDialog').close();
   toast('Liability payment recorded and added to company negatives');
   if(typeof window.loadRecords==='function')await window.loadRecords();else await loadRows();
  }catch(error){appAlert('Liability payment could not be recorded: '+(error?.message||String(error)))}
  finally{form.dataset.saving='false';button.disabled=false}
 }
 async function deleteLiability(id){
  const record=liabilityRows().find(r=>String(r.id)===String(id));if(!record)return;
  if(paymentRows().some(p=>String(p.liability_id)===String(id))){appAlert('This liability has payment history and cannot be deleted. Keep the audit trail intact.');return}
  const confirmAction=typeof themedConfirm==='function'?await themedConfirm('Delete this liability record?'):window.confirm('Delete this liability record?');
  if(!confirmAction)return;
  try{
   const {data,error}=await sb.from('gc_liabilities').delete().eq('id',id).eq('user_id',user.id).select('id').maybeSingle();
   if(error)throw error;if(!data?.id)throw new Error('No liability record was deleted.');
   await loadRows();toast('Liability deleted');
  }catch(error){appAlert('Liability could not be deleted: '+(error?.message||String(error)))}
 }

 function mount(){
  if(!$('app')||$('page-liabilities'))return;
  const navTemplate=document.querySelector('[data-page="payables"]');
  const assetsPage=$('page-fixed-assets');
  const content=assetsPage?.parentElement||document.querySelector('.content')||$('app');
  const section=document.createElement('section');section.className='page hidden';section.id='page-liabilities';
  section.innerHTML=
  '<div id="gcLiabilitiesWorkspace">'+
   '<style>'+
   '#gcLiabilitiesWorkspace{color:var(--text,#15283c);min-width:0}'+
   '#gcLiabilitiesWorkspace .gc-liab-summary{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:10px;margin:12px 0 16px}'+
   '#gcLiabilitiesWorkspace .gc-liab-kpi{min-width:0;border:1px solid var(--line,#d9e4ef);border-radius:12px;padding:13px;background:var(--panel,#fff)}'+
   '#gcLiabilitiesWorkspace .gc-liab-kpi span{display:block;font-size:10px;font-weight:800;letter-spacing:.04em;line-height:1.35;color:var(--muted,#64748b)}'+
   '#gcLiabilitiesWorkspace .gc-liab-kpi strong{display:block;margin-top:7px;font-size:clamp(17px,2vw,23px);line-height:1.2;overflow-wrap:anywhere;color:var(--text,#12243a)}'+
   '#gcLiabilitiesWorkspace .gc-liab-kpi small{display:block;margin-top:5px;font-size:11px;color:var(--muted,#64748b)}'+
   '#gcLiabilitiesWorkspace .gc-liab-composition{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:9px;margin:12px 0 16px}'+
   '#gcLiabilitiesWorkspace .gc-liab-component{min-width:0;border:1px solid var(--line,#d9e4ef);border-radius:11px;padding:12px;background:var(--panel,#fff)}'+
   '#gcLiabilitiesWorkspace .gc-liab-component span{display:block;font-size:10px;font-weight:800;color:var(--muted,#64748b)}'+
   '#gcLiabilitiesWorkspace .gc-liab-component b{display:block;margin-top:6px;font-size:18px;overflow-wrap:anywhere}'+
   '#gcLiabilitiesWorkspace .gc-liab-component button{margin-top:8px;min-height:32px}'+
   '#gcLiabilitiesWorkspace .gc-liab-formgrid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:11px}'+
   '#gcLiabilitiesWorkspace .gc-liab-formgrid>div{min-width:0}'+
   '#gcLiabilitiesWorkspace .gc-liab-formgrid .span-2{grid-column:1/-1}'+
   '#gcLiabilitiesWorkspace label{display:block;margin-bottom:5px;font-size:12px;font-weight:750}'+
   '#gcLiabilitiesWorkspace input,#gcLiabilitiesWorkspace select,#gcLiabilitiesWorkspace textarea{width:100%;min-width:0;box-sizing:border-box}'+
   '#gcLiabilitiesWorkspace .gc-liab-hint{margin:7px 0 12px;color:var(--muted,#64748b);font-size:12px;line-height:1.5}'+
   '#gcLiabilitiesWorkspace .gc-liab-actions,#gcLiabilitiesWorkspace .gc-liab-toolbar{display:flex;flex-wrap:wrap;gap:8px;align-items:center}'+
   '#gcLiabilitiesWorkspace .gc-liab-actions{margin-top:12px}'+
   '#gcLiabilitiesWorkspace .gc-liab-toolbar{margin:10px 0}'+
   '#gcLiabilitiesWorkspace .gc-liab-toolbar>input{flex:1 1 220px}'+
   '#gcLiabilitiesWorkspace .gc-liab-toolbar>select{flex:0 1 190px}'+
   '#gcLiabilitiesWorkspace .gc-liab-card{border:1px solid var(--line,#d9e4ef);border-radius:13px;padding:14px;margin:10px 0;background:var(--panel,#fff);min-width:0}'+
   '#gcLiabilitiesWorkspace .gc-liab-card-head{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;min-width:0}'+
   '#gcLiabilitiesWorkspace .gc-liab-title-wrap{min-width:0}'+
   '#gcLiabilitiesWorkspace .gc-liab-title-wrap h3{margin:0 0 4px;font-size:16px;overflow-wrap:anywhere}'+
   '#gcLiabilitiesWorkspace .gc-liab-title-wrap p{margin:0;color:var(--muted,#64748b);font-size:12px;overflow-wrap:anywhere}'+
   '#gcLiabilitiesWorkspace .gc-liab-type{display:inline-block;margin-top:8px;padding:4px 7px;border-radius:6px;background:#eef2f7;color:#334155;font-size:10px;font-weight:800}'+
   '#gcLiabilitiesWorkspace .gc-liab-balance{text-align:right;flex:0 0 auto}'+
   '#gcLiabilitiesWorkspace .gc-liab-balance span{display:block;color:var(--muted,#64748b);font-size:10px;font-weight:800}'+
   '#gcLiabilitiesWorkspace .gc-liab-balance strong{display:block;margin-top:3px;font-size:19px;overflow-wrap:anywhere}'+
   '#gcLiabilitiesWorkspace .gc-liab-status{display:inline-block;margin-top:5px;font-size:10px;font-style:normal;font-weight:850;color:#475569}'+
   '#gcLiabilitiesWorkspace .gc-liab-status.overdue{color:#b42318}'+
   '#gcLiabilitiesWorkspace .gc-liab-status.settled{color:#147d43}'+
   '#gcLiabilitiesWorkspace .gc-liab-metrics{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin-top:12px}'+
   '#gcLiabilitiesWorkspace .gc-liab-metrics>div{min-width:0;padding:9px;border-radius:8px;background:var(--surface,#f3f6fa)}'+
   '#gcLiabilitiesWorkspace .gc-liab-metrics span{display:block;font-size:9px;font-weight:800;color:var(--muted,#64748b)}'+
   '#gcLiabilitiesWorkspace .gc-liab-metrics b{display:block;margin-top:4px;font-size:12px;overflow-wrap:anywhere}'+
   '#gcLiabilitiesWorkspace .gc-liab-meta,#gcLiabilitiesWorkspace .gc-liab-note{margin:8px 0 0;color:var(--muted,#64748b);font-size:11px;line-height:1.5;overflow-wrap:anywhere}'+
   '#gcLiabilitiesWorkspace .gc-liab-history{margin-top:12px;border-top:1px solid var(--line,#d9e4ef);padding-top:10px}'+
   '#gcLiabilitiesWorkspace .gc-liab-history summary{cursor:pointer;font-weight:750;font-size:12px}'+
   '#gcLiabilitiesWorkspace .gc-liab-history-wrap{max-width:100%;overflow-x:auto;margin-top:8px}'+
   '#gcLiabilitiesWorkspace .gc-liab-history table{width:100%;border-collapse:collapse;font-size:11px;min-width:480px}'+
   '#gcLiabilitiesWorkspace .gc-liab-history th,#gcLiabilitiesWorkspace .gc-liab-history td{padding:7px;border-bottom:1px solid var(--line,#d9e4ef);text-align:left;vertical-align:top}'+
   '#gcLiabilitiesWorkspace .gc-liab-empty{border:1px dashed var(--line,#bac8d8);border-radius:10px;padding:16px;color:var(--muted,#64748b);font-size:13px}'+
   '#gcLiabilitiesWorkspace .gc-liab-caution{border-left:3px solid #d97706;padding:10px 12px;background:#fff8eb;color:#75400c;border-radius:7px;font-size:12px;line-height:1.5;margin:10px 0}'+
   '#gcLiabilitiesWorkspace .gc-liab-dialog{width:min(560px,calc(100% - 24px));max-width:560px;border:1px solid var(--line,#cbd5e1);border-radius:14px;padding:0;color:#172b42;box-shadow:0 20px 65px #0004}'+
   '#gcLiabilitiesWorkspace .gc-liab-dialog::backdrop{background:#0f172a88}'+
   '#gcLiabilitiesWorkspace .gc-liab-dialog-body{padding:17px}'+
   '#gcLiabilitiesWorkspace .gc-liab-dialog h3{margin:0 0 5px}'+
   '@media(max-width:900px){#gcLiabilitiesWorkspace .gc-liab-summary{grid-template-columns:repeat(3,minmax(0,1fr))}}'+
   '@media(max-width:620px){#gcLiabilitiesWorkspace .gc-liab-summary{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}#gcLiabilitiesWorkspace .gc-liab-summary>.gc-liab-kpi:last-child:nth-child(odd){grid-column:1/-1;width:calc((100% - 8px)/2);justify-self:center}#gcLiabilitiesWorkspace .gc-liab-composition{grid-template-columns:repeat(2,minmax(0,1fr))}#gcLiabilitiesWorkspace .gc-liab-composition>.gc-liab-component:last-child:nth-child(odd){grid-column:1/-1;width:calc((100% - 9px)/2);justify-self:center}#gcLiabilitiesWorkspace .gc-liab-formgrid{grid-template-columns:minmax(0,1fr)}#gcLiabilitiesWorkspace .gc-liab-formgrid .span-2{grid-column:auto}#gcLiabilitiesWorkspace .gc-liab-card-head{gap:8px}#gcLiabilitiesWorkspace .gc-liab-balance strong{font-size:16px}#gcLiabilitiesWorkspace .gc-liab-actions button{flex:1 1 130px;min-width:0}#gcLiabilitiesWorkspace .gc-liab-kpi{padding:10px}}'+
   '</style>'+
   '<div class="head"><h2>LIABILITIES</h2><p>All outstanding obligations owed by the company, including existing supplier and payroll balances.</p></div>'+
   '<div id="gcLiabilityLoadState" class="gc-liab-hint">Liability records have not loaded yet.</div>'+
   '<div class="gc-liab-summary">'+
    '<div class="gc-liab-kpi"><span class="statlabel">TOTAL COMPANY LIABILITIES</span><strong id="gcLiabilityTotal">—</strong><small>Trade payables, payroll and other obligations</small></div>'+
    '<div class="gc-liab-kpi"><span class="statlabel">CURRENT · DUE WITHIN 12 MONTHS</span><strong id="gcLiabilityCurrent">—</strong><small>Includes overdue current amounts</small></div>'+
    '<div class="gc-liab-kpi"><span class="statlabel">LONG-TERM · OVER 12 MONTHS</span><strong id="gcLiabilityLongTerm">—</strong><small>Classified from recorded due dates</small></div>'+
    '<div class="gc-liab-kpi"><span class="statlabel">OVERDUE</span><strong id="gcLiabilityOverdue">—</strong><small>Past-due balances with known due dates</small></div>'+
    '<div class="gc-liab-kpi"><span class="statlabel">DUE IN NEXT 30 DAYS</span><strong id="gcLiabilityDue30">—</strong><small>Upcoming supplier and other payments</small></div>'+
   '</div>'+
   '<div class="panel"><h3>COMPANY LIABILITY BREAKDOWN</h3><p class="gc-liab-hint">Existing supplier invoices and payroll remain in their own registers. They are included here in the company total without creating duplicate records.</p>'+
    '<div class="gc-liab-composition">'+
     '<div class="gc-liab-component"><span class="statlabel">TRADE PAYABLES + SUPPLIER OPENING BALANCES</span><b id="gcLiabilityTrade">—</b><button type="button" class="soft small" data-gc-liability-go="payables">Open Trade Payables</button></div>'+
     '<div class="gc-liab-component"><span class="statlabel">APPROVED PAYROLL OBLIGATIONS</span><b id="gcLiabilityPayroll">—</b><button type="button" class="soft small" data-gc-liability-go="payroll">Open Payroll</button></div>'+
     '<div class="gc-liab-component"><span class="statlabel">OTHER REGISTERED LIABILITIES</span><b id="gcLiabilityOther">—</b><small class="gc-liab-hint">This page records these obligations.</small></div>'+
    '</div></div>'+
   '<div class="panel" style="margin-top:14px"><h3 id="gcLiabilityFormTitle">RECORD A LIABILITY</h3>'+
    '<p class="gc-liab-hint">Use this register for loans, taxes, lease obligations, utilities, insurance, accrued expenses, customer deposits and other debts. Do not re-enter supplier invoices or approved payroll already recorded in their sections.</p>'+
    '<div class="gc-liab-caution">Loan principal and other obligations are tracked as liabilities, not as additional supplier expenses. Recording a repayment also creates one linked expense transaction for company negatives and cash/bank reconciliation. Interest is accrued only when an annual rate and interest period are entered.</div>'+
    '<form id="gcLiabilityForm"><input type="hidden" id="gcLiabilityRecordId"/><div class="gc-liab-formgrid">'+
     '<div><label for="gcLiabilityTitle">Liability name *</label><input id="gcLiabilityTitle" maxlength="180" required placeholder="e.g. Business expansion loan"/></div>'+
     '<div><label for="gcLiabilityCreditor">Creditor / lender / authority *</label><input id="gcLiabilityCreditor" maxlength="180" required placeholder="Bank, authority or person owed"/></div>'+
     '<div><label for="gcLiabilityCategory">Category *</label><select id="gcLiabilityCategory" required><option>Loans &amp; borrowings</option><option>Tax</option><option>Rent / lease</option><option>Utilities</option><option>Insurance</option><option>Accrued expenses</option><option>Customer deposits</option><option>Legal obligations</option><option>Other</option></select></div>'+
     '<div><label for="gcLiabilityArea">Business area</label><select id="gcLiabilityArea"><option>Administration</option><option>School</option><option>Rentals</option><option>Shops</option><option>Other</option></select></div>'+
     '<div><label for="gcLiabilityRecognition">Recognition date *</label><input id="gcLiabilityRecognition" type="date" required/></div>'+
     '<div><label for="gcLiabilityDue">Due date</label><input id="gcLiabilityDue" type="date"/><small class="gc-liab-hint">Used to classify current versus long-term and to show overdue balances.</small></div>'+
     '<div><label for="gcLiabilityAmount">Original amount (ZMW) *</label><input id="gcLiabilityAmount" type="number" min="0.01" step="0.01" required placeholder="0.00"/></div>'+
     '<div><label for="gcLiabilityInterest">Annual interest rate (%)</label><input id="gcLiabilityInterest" type="number" min="0" max="100" step="0.0001" value="0"/></div>'+
     '<div><label for="gcLiabilityInterestStart">Interest start date</label><input id="gcLiabilityInterestStart" type="date"/></div>'+
     '<div><label for="gcLiabilityInterestDays">Interest duration (days)</label><input id="gcLiabilityInterestDays" type="number" min="0" max="3650" step="1" value="0"/></div>'+
     '<div><label for="gcLiabilityInterestMethod">Interest method</label><select id="gcLiabilityInterestMethod"><option value="simple">Simple interest</option><option value="compound">Compound interest</option></select></div>'+
     '<div><label for="gcLiabilityReference">Reference / account number</label><input id="gcLiabilityReference" maxlength="180"/></div>'+
     '<div class="span-2"><label for="gcLiabilityTerms">Repayment terms / instalment arrangement</label><textarea id="gcLiabilityTerms" rows="2" maxlength="1000" placeholder="Frequency, agreed instalment or settlement conditions"></textarea></div>'+
     '<div class="span-2"><label for="gcLiabilityCollateral">Collateral / security</label><input id="gcLiabilityCollateral" maxlength="500" placeholder="Optional"/></div>'+
     '<div class="span-2"><label for="gcLiabilityNotes">Notes</label><textarea id="gcLiabilityNotes" rows="2" maxlength="2000"></textarea></div>'+
    '</div><div class="gc-liab-actions"><button type="submit" id="gcLiabilitySubmit" class="primary">Save liability</button><button type="button" id="gcLiabilityCancelEdit" class="soft" hidden>Cancel edit</button></div></form>'+
   '</div>'+
   '<div class="panel" style="margin-top:14px"><div class="row" style="align-items:center;justify-content:space-between;gap:10px"><div><h3>OTHER LIABILITIES REGISTER</h3><p class="gc-liab-hint">Outstanding amount includes any agreed accrued interest less recorded repayments.</p></div><span id="gcLiabilityExport" data-gc-csv-removed="true" hidden></span></div>'+
    '<div class="gc-liab-toolbar"><input id="gcLiabilitySearch" type="search" placeholder="Search title, creditor, reference…"/><select id="gcLiabilityFilterCategory"><option value="">All categories</option><option>Loans &amp; borrowings</option><option>Tax</option><option>Rent / lease</option><option>Utilities</option><option>Insurance</option><option>Accrued expenses</option><option>Customer deposits</option><option>Legal obligations</option><option>Other</option></select><select id="gcLiabilityFilterStatus"><option value="">All liabilities</option><option value="OPEN">Outstanding</option><option value="OVERDUE">Overdue</option><option value="Current">Current</option><option value="Long-term">Long-term</option><option value="SETTLED">Settled</option></select></div>'+
    '<div id="gcLiabilityCards"><div class="gc-liab-empty">Loading liability records…</div></div>'+
   '</div>'+
   '<dialog class="gc-liab-dialog" id="gcLiabilityPaymentDialog"><div class="gc-liab-dialog-body"><div class="row" style="justify-content:space-between;align-items:center"><h3>RECORD LIABILITY PAYMENT</h3><button type="button" class="soft small" id="gcLiabilityDialogClose">Close</button></div><p id="gcLiabilityPaymentTitle" class="gc-liab-hint"></p><p id="gcLiabilityPaymentOutstanding" class="gc-liab-hint"></p><form id="gcLiabilityPaymentForm"><input type="hidden" id="gcLiabilityPaymentId"/><div class="gc-liab-formgrid"><div><label for="gcLiabilityPaymentDate">Payment date *</label><input id="gcLiabilityPaymentDate" type="date" required/></div><div><label for="gcLiabilityPaymentAmount">Amount paid (ZMW) *</label><input id="gcLiabilityPaymentAmount" type="number" min="0.01" step="0.01" required/></div><div><label for="gcLiabilityPaymentMethod">Payment method *</label><select id="gcLiabilityPaymentMethod"><option>Bank</option><option>Cash</option><option>Airtel Money</option><option>MTN MoMo</option><option>Other</option></select></div><div><label for="gcLiabilityPaymentReference">Payment reference</label><input id="gcLiabilityPaymentReference" maxlength="180"/></div><div class="span-2"><label for="gcLiabilityPaymentNotes">Notes</label><textarea id="gcLiabilityPaymentNotes" rows="2" maxlength="1000"></textarea></div></div><div class="gc-liab-actions"><button type="submit" class="primary" id="gcLiabilityPaymentSubmit">Save payment</button></div></form></div></dialog>'+
  '</div>';
  if(assetsPage?.parentElement===content)content.insertBefore(section,assetsPage);else content.appendChild(section);
  if(navTemplate&&!document.querySelector('[data-page="liabilities"]')){
   const nav=navTemplate.cloneNode(true);nav.dataset.page='liabilities';nav.innerHTML='<span aria-hidden="true" class="gc-side-icon">⚖</span><span class="gc-side-label">Liabilities</span>';nav.removeAttribute('id');nav.classList.remove('active','hidden');nav.classList.add('gc-liability-nav');nav.setAttribute('aria-label','Liabilities');nav.onclick=()=>window.page?.('liabilities');
   navTemplate.parentElement.insertBefore(nav,navTemplate.nextSibling);
  }
  $('gcLiabilityForm').addEventListener('submit',saveLiability);
  $('gcLiabilityCancelEdit').addEventListener('click',clearForm);
  $('gcLiabilitySearch').addEventListener('input',render);
  $('gcLiabilityFilterCategory').addEventListener('change',render);
  $('gcLiabilityFilterStatus').addEventListener('change',render);
  $('gcLiabilityExport').addEventListener('click',downloadCsv);
  $('gcLiabilityPaymentForm').addEventListener('submit',recordPayment);
  $('gcLiabilityDialogClose').addEventListener('click',()=>$('gcLiabilityPaymentDialog').close());
  $('gcLiabilityCards').addEventListener('click',event=>{
   const button=event.target.closest('[data-gc-liability-action]');if(!button)return;
   const id=button.dataset.id,record=liabilityRows().find(r=>String(r.id)===String(id));
   if(button.dataset.gcLiabilityAction==='pay')openPaymentDialog(id);
   if(button.dataset.gcLiabilityAction==='edit'&&record)fillForm(record);
   if(button.dataset.gcLiabilityAction==='delete')deleteLiability(id);
  });
  section.addEventListener('click',event=>{
   const button=event.target.closest('[data-gc-liability-go]');if(button)window.page?.(button.dataset.gcLiabilityGo);
  });
  fillForm(null);
  if(typeof userRole!=='undefined'&&userRole==='administrator')loadRows();
  render();
 }

 const previousAllowed=window.allowedPages;
 if(typeof previousAllowed==='function'&&!previousAllowed.__gcLiabilitiesWrapped){
  const wrapped=function(){
   const allowed=previousAllowed.apply(this,arguments);
   if(userRole==='administrator'&&allowed?.add)allowed.add('liabilities');
   return allowed;
  };
  wrapped.__gcLiabilitiesWrapped=true;window.allowedPages=wrapped;
 }
 const previousPage=window.page;
 if(typeof previousPage==='function'&&!previousPage.__gcLiabilitiesWrapped){
  const wrapped=async function(pageName){
   const result=await previousPage.apply(this,arguments);
   if(pageName==='liabilities'){
    if($('pageTitle'))$('pageTitle').textContent='LIABILITIES';
    render();
    if(!window.gcLiabilitiesLoaded)scheduleLiabilityRefresh();
   }
   return result;
  };
  wrapped.__gcLiabilitiesWrapped=true;window.page=wrapped;
 }
 let liabilityRefreshQueued=false,liabilityRefreshRunning=false;
 const scheduleLiabilityRefresh=()=>{
  if(liabilityRefreshQueued||liabilityRefreshRunning||typeof userRole==='undefined'||userRole!=='administrator')return;
  liabilityRefreshQueued=true;
  const run=()=>{
   liabilityRefreshQueued=false;
   const page=$('page-liabilities');
   if(!page||page.classList.contains('hidden')||liabilityRefreshRunning)return;
   liabilityRefreshRunning=true;
   Promise.resolve(loadRows()).catch(error=>console.warn('Background liabilities refresh failed:',error)).finally(()=>{liabilityRefreshRunning=false});
  };
  if(typeof window.requestIdleCallback==='function')window.requestIdleCallback(run,{timeout:700});else setTimeout(run,0);
 };
 const previousLoad=window.loadRecords;
 if(typeof previousLoad==='function'&&!previousLoad.__gcLiabilitiesWrapped){
  const wrapped=async function(){
   const result=await previousLoad.apply(this,arguments);
   if(typeof userRole!=='undefined'&&userRole==='administrator')scheduleLiabilityRefresh();
   else{window.gcLiabilityRows=[];window.gcLiabilityPaymentRows=[];window.gcLiabilitiesLoaded=false}
   return result;
  };
  wrapped.__gcLiabilitiesWrapped=true;window.loadRecords=wrapped;
 }

 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount,{once:true});else mount();
})();
;
/* GC bundle script 48: unnamed */
/* Recorded payment editor */
(() => {
 const tables={rent:'rental_payments',supplier:'trade_payable_payments',receivable:'trade_receivable_payments',shop:'gc_shop_customer_payments',liability:'gc_liability_payments',test:'test_payments'};
 const labels={rent:'Rent payment',supplier:'Supplier payment',receivable:'Receivable payment',shop:'Shop credit payment',liability:'Liability payment',test:'Test payment'};
 const methods=['Cash','Bank','Airtel Money','MTN MoMo','Other'];
 const active=new Set();
 window.gcPaymentEditButton=(kind,id)=>{
  if(typeof userRole==='undefined'||userRole!=='administrator'||!tables[kind]||!/^([0-9]+|[a-f0-9-]{36})$/i.test(String(id)))return '';
  return '<button type="button" class="soft small" title="Edit payment" aria-label="Edit payment" onclick="gcEditRecordedPayment(\''+kind+'\',\''+String(id)+'\')">'+window.gcPaymentPencilIcon+'</button>';
 };
 window.gcEditRecordedPayment=async(kind,id)=>{
  if(!tables[kind]||!/^([0-9]+|[a-f0-9-]{36})$/i.test(String(id))||userRole!=='administrator'||!sb||!user?.id)return false;
  const key=kind+':'+id;if(active.has(key))return false;active.add(key);
  try{
   const result=await sb.from(tables[kind]).select('*').eq('id',id).eq('user_id',user.id).maybeSingle();
   if(result.error)throw result.error;
   const row=result.data;if(!row)throw new Error('Payment not found. Refresh the register.');
   if(kind==='supplier'&&row.payment_source==='scheduled_daily')throw new Error('Automatic repayments are protected. Change the repayment plan instead.');
   const amount=Number(row.amount??row.amount_paid),method=row.method||row.payment_method||'Bank';
   const fields=[
    {id:'date',label:'PAYMENT DATE',type:'date',value:row.payment_date,max:today,required:true},
    {id:'amount',label:'AMOUNT (ZMW)',type:'number',value:amount.toFixed(2),min:'0.01',step:'0.01',required:true}
   ];
   if(kind!=='test')fields.push({id:'method',label:'PAYMENT METHOD',type:'select',value:methods.includes(method)?method:'Other',options:methods,required:true});
   if(['supplier','receivable','liability'].includes(kind))fields.push({id:'reference',label:'REFERENCE',type:'text',value:row.reference||'',maxlength:300});
   if(['rent','shop','liability'].includes(kind))fields.push({id:'notes',label:'NOTES',type:'textarea',value:row.notes||'',maxlength:300,full:true});
   const entry=await window.gcThemedForm({title:'EDIT '+labels[kind].toUpperCase(),description:'Update the recorded payment. Linked accounting entries and balances will be adjusted together.',submitText:'SAVE CHANGES',fields,
    validate:v=>{
     const n=Number(v.amount);
     if(!v.date||v.date>today||!Number.isFinite(n)||n<=0||Math.abs(n*100-Math.round(n*100))>1e-7)return 'Enter a valid date and a positive amount with at most two decimal places.';
     if((v.reference||'').length>300||(v.notes||'').length>300)return 'Reference and notes must be at most 300 characters.';
     return true;
    }});
   if(!entry)return false;
   const saved=await sb.rpc('gc_update_recorded_payment_v1',{p_kind:kind,p_id:String(id),p_date:entry.date,p_amount:Number(entry.amount),p_method:kind==='test'?null:entry.method,p_reference:entry.reference||null,p_notes:entry.notes||null});
   if(saved.error)throw saved.error;
   if(saved.data!==true)throw new Error('The update was not confirmed. Refresh the register before retrying.');
   try{await loadRecords();window.toast?.('Payment updated');}
   catch(error){window.appAlert?.('Payment was saved. Refresh the page to see the updated register.');}
   return true;
  }catch(error){window.appAlert?.('Payment could not be updated: '+(error?.message||String(error)));return false;}
  finally{active.delete(key);}
 };
})();
;
/* GC bundle script 49: unnamed */
/* NAPSA return export for the workers register. */
(() => {
 const button=document.getElementById('gcNapsaExport');
 if(!button)return;
 button.addEventListener('click',async()=>{
  if(!sb||!user?.id||userRole!=='administrator')return;
  button.disabled=true;
  try{
   const rows=[];let offset=0;
   while(true){
    const result=await sb.from('gc_teacher_napsa_returns').select('account_number,year,month,ssno,nrc_no,surname,firstname,other_name,date_of_birth,gross_wage,employer_share,employee_share').eq('user_id',user.id).order('year',{ascending:false}).order('month',{ascending:false}).order('id').range(offset,offset+999);
    if(result.error)throw result.error;
    rows.push(...(result.data||[]));if((result.data||[]).length<1000)break;offset+=1000;
   }
   if(!rows.length){window.appAlert?.('No NAPSA returns have been recorded.');return;}
   const keys=['account_number','year','month','ssno','nrc_no','surname','firstname','other_name','date_of_birth','gross_wage','employer_share','employee_share'];
   const cell=v=>{let t=String(v??'');if(typeof v==='string'&&/^[=+@\-\t\r]/.test(t))t="'"+t;return '"'+t.replace(/"/g,'""')+'"';};
   const csv=[['Employer account','Year','Month','SSN','NRC','Surname','First name','Other name','Date of birth','Gross wage','Employer share','Employee share'],...rows.map(r=>keys.map(k=>r[k]))].map(r=>r.map(cell).join(',')).join('\r\n');
   const url=URL.createObjectURL(new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8'})),a=document.createElement('a');
   a.href=url;a.download='workers-napsa-returns.csv';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }catch(error){window.appAlert?.('NAPSA export could not be completed: '+(error?.message||String(error)));}
  finally{button.disabled=false;}
 });
})();
;
/* GC bundle script 50: unnamed */
(() => {
 const toggle=document.getElementById('gcSchoolNavToggle'),items=document.getElementById('gcSchoolNavItems');
 if(!toggle||!items)return;
 const setOpen=open=>{toggle.setAttribute('aria-expanded',String(open));items.hidden=!open;};
 window.gcOpenSchoolNavigation=page=>{if(['pupils','tests','school-expenses'].includes(page))setOpen(true);};
 toggle.addEventListener('click',()=>setOpen(toggle.getAttribute('aria-expanded')!=='true'));
})();
