import assert from 'node:assert/strict';
import fs from 'node:fs';

const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const bundle = fs.readFileSync(new URL('../gc-app-v1.js', import.meta.url), 'utf8');
const appSource = html + '\n' + bundle;
const start = appSource.indexOf("const transactionPayload={user_id:user.id,date,type:'Income'");
assert.notEqual(start, -1, 'Trade receivable payment must create its linked income transaction in the HTML or app bundle');
const end = appSource.indexOf("const paymentPayload={user_id:user.id,receivable_id:id", start);
assert.ok(end > start, 'Receivable payment payload must follow the accounting transaction');
const flow = appSource.slice(start, end);

assert.match(
  flow,
  /area:'Other',category:'Trade receivable collection'/,
  'Receivable collections must use an area accepted by transactions_area_check'
);
assert.match(
  flow,
  /\.eq\('area','Other'\)\.eq\('category','Trade receivable collection'\)/,
  'Uncertain transaction inserts must be confirmed using the same valid area and category'
);
assert.doesNotMatch(
  flow,
  /area:'Receivables'|\.eq\('area','Receivables'\)/,
  'Receivables must never be written as an unsupported transaction area'
);

const allowedAreas = ['School', 'Rent', 'Shop', 'Other'];
assert.ok(allowedAreas.includes('Other'), 'Other is a valid transaction area');
console.log('Receivable payment transaction-area regression tests passed.');
