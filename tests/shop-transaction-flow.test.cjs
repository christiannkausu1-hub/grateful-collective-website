const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const source = fs.readFileSync(process.argv[2] || path.join(__dirname, '..', 'index.html'), 'utf8');
function section(start, end) {
  const a = source.indexOf(start), b = source.indexOf(end, a);
  assert.ok(a >= 0 && b > a, 'Missing source section');
  return source.slice(a, b);
}
const modalCode = section('const gcOriginalTxCategories=', "$('newTx').onclick");
const submitCode = section("$('txForm').addEventListener('submit'", "$('search').oninput=render");

function fixture() {
  const elements = new Map(), saved = [], alerts = [], pages = [];
  const defaults = {txType:'Income', txArea:'School', txCat:'School fees', shopType:'TUCK SHOP', gcSaleShop:'TUCK SHOP'};
  class Element {
    constructor(id) {
      this.id=id; this.value=defaults[id] || ''; this.dataset={}; this.style={}; this.listeners={};
      const classes=new Set(id==='page-shops'||id==='page-transactions'||id==='page-school-expenses'?['hidden']:[]);
      this.classList={add:x=>classes.add(x),remove:x=>classes.delete(x),contains:x=>classes.has(x),toggle:(x,on)=>on?classes.add(x):classes.delete(x)};
      this.innerHTML=id==='txCat'?'original categories':'';
    }
    addEventListener(type, fn) {(this.listeners[type] ||= []).push(fn)}
    async fire(type) {for(const fn of this.listeners[type] || []) await fn({currentTarget:this,preventDefault(){}})}
    replaceChildren(...options) {this.options=options;this.value=options[0]?.value || ''}
    closest() {return this}
    querySelector() {return get('submit')}
    reset() {for(const [id,el] of elements) if(id.startsWith('tx') || id==='shopType') el.value=defaults[id] || ''}
    dispatchEvent(event) {this.fire(event.type)}
    scrollIntoView() {this.scrolled=true}
    focus() {this.focused=true}
  }
  function get(id) {if(!elements.has(id)) elements.set(id,new Element(id));return elements.get(id)}
  const context = vm.createContext({
    $:get, today:'2027-01-02', Option:class {constructor(text,value){this.text=text;this.value=value}},
    Event:class {constructor(type){this.type=type}},
    allowedPages:()=>new Set(['shops']),
    page:async p=>{pages.push(p);get('page-shops').classList.remove('hidden')},
    appAlert:m=>alerts.push(m), toast(){}, loadRecords:async()=>{},
    saveTx:async row=>{saved.push(row);return true}
  });
  vm.runInContext(modalCode+'\n'+submitCode,context);
  return {get,saved,alerts,pages,context};
}
test('shop sales hand off to inventory form without creating a ledger-only sale', async()=>{
  const {get,saved,alerts,pages,context}=fixture();
  context.openModal('Shop');
  assert.equal(get('txCat').value,'Sales');
  assert.equal(get('submit').textContent,'Continue to stock sale');
  assert.equal(get('txAmount').disabled,true);
  assert.equal(get('txMethod').disabled,true);
  get('shopType').value='SALOON';get('txDate').value='2027-01-01';get('txNotes').value='Receipt note';
  await get('txForm').fire('submit');
  assert.equal(saved.length,0);assert.equal(alerts.length,0);assert.deepEqual(pages,['shops']);
  assert.equal(get('gcSaleShop').value,'SALOON');assert.equal(get('gcSaleDate').value,'2027-01-01');
  assert.equal(get('gcSaleNotes').value,'Receipt note');assert.equal(get('gcSaleProduct').focused,true);
});
test('shop expenses save with the selected shop, type and category', async()=>{
  const {get,saved,alerts,context}=fixture();
  context.openModal('Shop');get('txType').value='Expense';await get('txType').fire('change');
  assert.equal(get('txCat').value,'Stock / supplies');
  assert.equal(get('txAmount').disabled,false);
  get('shopType').value='GROCERY';get('txDesc').value='Supplies';get('txAmount').value='12.50';get('txMethod').value='Cash';
  await get('txForm').fire('submit');
  assert.equal(alerts.length,0);assert.equal(saved.length,1);
  assert.equal(saved[0].type,'Expense');assert.equal(saved[0].area,'Shop');
  assert.equal(saved[0].category,'GROCERY | Stock / supplies');assert.equal(saved[0].amount,12.5);
  assert.equal(get('modal').classList.contains('gc-shop-entry'),false);
});
test('other shop income saves directly and reopening a different area restores categories',async()=>{
  const {get,saved,context}=fixture();
  context.openModal('Shop');get('txCat').value='Other income';await get('txCat').fire('change');
  get('txDesc').value='Other receipt';get('txAmount').value='5';get('txMethod').value='Bank';
  await get('txForm').fire('submit');
  assert.equal(saved[0].type,'Income');assert.equal(saved[0].category,'TUCK SHOP | Other income');
  context.openModal('School');
  assert.equal(get('modal').classList.contains('gc-shop-entry'),false);
  assert.equal(get('txCat').innerHTML,'original categories');
});

