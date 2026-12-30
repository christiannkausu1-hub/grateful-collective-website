/* Grateful Collective search repair, additive and data-safe. */
(()=>{'use strict';
if(window.gcSearchRepairV1)return;window.gcSearchRepairV1=true;
const norm=v=>String(v??'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const tokens=v=>norm(v).split(/\s+/).filter(Boolean);
const match=(values,q)=>{const ts=tokens(q),s=norm((Array.isArray(values)?values:[values]).filter(v=>v!=null).join(' '));return !ts.length||ts.every(t=>s.includes(t)||s.replace(/ /g,'').includes(t));};
window.gcSearchMatches=match;
function filter(field){const shell=field.closest('.gc-table-shell'),table=shell?.querySelector('table[data-gc-table]'),body=table?.tBodies?.[0];if(!body)return;
const rows=[...body.rows].filter(r=>!r.matches('.gc-empty-row,.gc-filter-empty-row,.gc-row-detail,.gc-record-detail-row,.gc-table-detail-row,[data-gc-detail-row]'));
let shown=0;rows.forEach(r=>{const extra=[...r.querySelectorAll('input,select,textarea')].map(e=>e.value+' '+(e.selectedOptions?.[0]?.textContent||'')).join(' ');const ok=match([r.dataset.gcSearchText,r.textContent,extra],field.value);r.hidden=!ok;if(ok)shown++;});
let empty=body.querySelector('.gc-filter-empty-row');if(tokens(field.value).length&&rows.length&&!shown){if(!empty){empty=document.createElement('tr');empty.className='gc-empty-row gc-filter-empty-row';const td=document.createElement('td');td.className='empty-cell';td.colSpan=table.tHead?.rows?.[0]?.cells?.length||1;empty.append(td);body.append(empty);}empty.querySelector('td').textContent='No records match this search.';}else empty?.remove();
const count=shell.querySelector('.gc-table-count');if(count)count.textContent=tokens(field.value).length?'Search: '+shown+' matching of '+rows.length:'Showing '+shown+' of '+rows.length+' records';
}
document.addEventListener('input',e=>{const f=e.target.closest?.('[data-gc-table-filter]');if(f)filter(f);});
document.addEventListener('search',e=>{const f=e.target.closest?.('[data-gc-table-filter]');if(f)filter(f);});
function parts(input){const w=input.closest('.gc-search-select');return w?{w,s:w.querySelector('select'),l:w.querySelector('.gc-search-select-list')}:null;}
function draw(input){const p=parts(input);if(!p?.s||!p.l)return;const {w,s,l}=p;input.disabled=s.disabled||s.multiple;l.replaceChildren();if(input.disabled){w.classList.remove('open');return;}
const opts=[...s.options].filter(o=>o.value!==''&&match(o.textContent,input.value));if(s.value&&!s.required&&[...s.options].some(o=>o.value===''))opts.unshift({value:'',textContent:'Clear selection',disabled:false,clear:true});
opts.forEach(o=>{const b=document.createElement('button');b.type='button';b.className='gc-search-select-option';b.textContent=o.textContent.trim();b.disabled=!!o.disabled;b.setAttribute('role','option');b.addEventListener('mousedown',e=>e.preventDefault());b.addEventListener('click',()=>{s.value=o.value;s.dispatchEvent(new Event('input',{bubbles:true}));s.dispatchEvent(new Event('change',{bubbles:true}));input.value=s.selectedOptions[0]?.textContent.trim()||'';w.classList.remove('open');input.setAttribute('aria-expanded','false');});l.append(b);});
if(!opts.length){const d=document.createElement('div');d.className='gc-search-select-empty';d.textContent='No matching entries';l.append(d);}
}
document.addEventListener('focusin',e=>{const i=e.target.closest?.('.gc-search-select-input');if(!i)return;const p=parts(i);if(!p?.s)return;i.value=p.s.selectedOptions[0]?.textContent.trim()||'';p.w.classList.add('open');i.setAttribute('aria-expanded','true');draw(i);});
document.addEventListener('input',e=>{const i=e.target.closest?.('.gc-search-select-input');if(i){const p=parts(i);if(p?.s){p.w.classList.add('open');draw(i);}}});
document.addEventListener('change',e=>{if(e.target instanceof HTMLSelectElement){const i=e.target.closest('.gc-search-select')?.querySelector('.gc-search-select-input');if(i){i.value=e.target.selectedOptions[0]?.textContent.trim()||'';draw(i);}}});
document.addEventListener('click',e=>document.querySelectorAll('.gc-search-select.open').forEach(w=>{if(!w.contains(e.target)){const s=w.querySelector('select'),i=w.querySelector('.gc-search-select-input');if(s&&i)i.value=s.selectedOptions[0]?.textContent.trim()||'';w.classList.remove('open');i?.setAttribute('aria-expanded','false');}}));
document.addEventListener('keydown',e=>{const i=e.target.closest?.('.gc-search-select-input');if(!i)return;const p=parts(i);if(!p)return;const bs=[...p.l.querySelectorAll('button:not(:disabled)')];if(e.key==='ArrowDown'&&bs.length){e.preventDefault();bs[0].focus();}else if(e.key==='Escape'){p.w.classList.remove('open');i.value=p.s.selectedOptions[0]?.textContent.trim()||'';i.setAttribute('aria-expanded','false');}});
document.addEventListener('input',e=>{const i=e.target;if(i?.id!=='gcFormHelpSearch')return;const root=i.closest('#gcShortcutHelp')||document,ts=tokens(i.value);let n=0;root.querySelectorAll('.gc-form-help-group').forEach(g=>{let c=0;g.querySelectorAll('.gc-form-help-item').forEach(r=>{r.hidden=!match(r.dataset.search||r.textContent,i.value);if(!r.hidden)c++;});g.hidden=!c;g.open=!!ts.length&&!!c;n+=c;});const empty=root.querySelector('#gcFormHelpEmpty');if(empty)empty.hidden=!!n;});
})();