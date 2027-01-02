import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const htmlDocument = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const bundle = fs.readFileSync(new URL('../gc-app-v1.js', import.meta.url), 'utf8');
const appScripts = bundle.split(/\n;\n(?=\/\* GC bundle script \d+:)/).map(block => ({
  id: (block.match(/^\/\* GC bundle script \d+: ([^\n]+) \*\//) || [])[1] || '',
  code: block.replace(/^\/\* GC bundle script \d+: [^\n]+ \*\/\n/, '')
}));
const scripts = [
  ...[...htmlDocument.matchAll(/<script\b(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script\s*>/gi)]
    .map(match => [match[0], match[1]]),
  ...appScripts.map(({ id, code }) => [`<script id="${id}">${code}</script>`, code])
];
const html = htmlDocument + '\\n' + bundle;
const workingCapital = scripts.map(match => match[1]).find(code => code.includes('window.gcGetWorkingCapitalSnapshot=currentSnapshot;'));
const liabilitiesMatch = scripts.find(match => match[0].includes('id="gc-liabilities-module-v1"'));
const liabilities = liabilitiesMatch?.[1];
assert.ok(workingCapital, 'Canonical working-capital engine exists');
assert.ok(liabilities, 'Dedicated liabilities module is included in the application');
assert.ok(liabilities.includes('<textarea id="gcLiabilityTerms" rows="2" maxlength="1000" placeholder="Frequency, agreed instalment or settlement conditions"></textarea>'), 'Repayment Terms uses a properly closed textarea');
assert.ok(liabilities.includes('<textarea id="gcLiabilityNotes" rows="2" maxlength="2000"></textarea>'), 'Liability Notes uses a properly closed textarea');
assert.ok(liabilities.includes('<textarea id="gcLiabilityPaymentNotes" rows="2" maxlength="1000"></textarea>'), 'Payment Notes uses a properly closed textarea');
const textareaOpenCount = liabilities.split('<textarea').length - 1;
const textareaCloseCount = liabilities.split('</textarea>').length - 1;
assert.equal(textareaOpenCount, 3, 'All three liability text fields are present');
assert.equal(textareaCloseCount, textareaOpenCount, 'Every liability textarea has an explicit closing tag');
assert.ok(liabilities.includes('nav.innerHTML=\'<span aria-hidden="true" class="gc-side-icon">⚖</span><span class="gc-side-label">Liabilities</span>\''), 'Liabilities navigation retains a dedicated section icon and label');

const window = {
  addEventListener() {},
  dispatchEvent() {},
  gcLiabilityRows: [{
    id: 'liability-1',
    title: 'Equipment loan',
    creditor_name: 'Commercial lender',
    liability_category: 'Loans & borrowings',
    business_area: 'Administration',
    recognition_date: '2026-12-30',
    due_date: '2028-12-30',
    original_amount: 1000,
    annual_interest_rate_percent: 36.5,
    interest_method: 'simple',
    interest_start_date: '2026-12-30',
    interest_days: 2
  }],
  gcLiabilityPaymentRows: [{
    id: 'liability-payment-1',
    liability_id: 'liability-1',
    payment_date: '2026-12-31',
    amount: 500,
    method: 'Bank'
  }],
  gcLiabilitiesLoaded: true,
  gcPayrollAdvancesLoaded: false,
  gcPettyCashLoaded: false,
  gcFixedAssetRowsLoaded: false
};
const sandbox = {
  window,
  document: {
    readyState: 'loading',
    addEventListener() {},
    getElementById() { return null; }
  },
  setTimeout() { return 0; },
  console,
  today: '2027-01-01',
  transactions: [],
  pupils: [],
  gradeFees: [],
  tenants: [],
  rentPayments: [],
  payables: [],
  payablePayments: [],
  suppliers: [],
  payrollRecords: [],
  gcShopSales: [],
  gcShopCustomerPayments: [],
  gcShopSaleItems: [],
  gcMovements: [],
  gcProducts: [],
  userRole: 'administrator',
  sb: null,
  user: null,
  money(value) { return 'K' + Number(value || 0).toFixed(2); }
};

vm.runInNewContext(workingCapital, sandbox, { filename: 'working-capital-inline-script.js' });
vm.runInNewContext(liabilities, sandbox, { filename: 'liabilities-inline-script.js' });

const movements = window.gcBuildWorkingCapitalMovements();
const snapshot = window.gcGetWorkingCapitalSnapshot();
const details = window.gcLiabilityCalculateOutstandingV1(
  window.gcLiabilityRows[0],
  window.gcLiabilityPaymentRows,
  '2027-01-01'
);

assert.equal(details.balance, 502, 'Two days of simple interest accrue and the payment is applied interest-first');
assert.equal(details.interest, 0, 'The payment is applied to accrued interest before principal');
assert.equal(details.events.filter(event => event.description.startsWith('Interest accrued')).reduce((sum, event) => sum + event.amount, 0), 2,
  'Annual interest is accrued daily using a 365-day year');
assert.equal(details.principal, 502, 'The remaining balance is the principal after paying interest first');
assert.equal(details.paid, 500, 'Payment history is included in the balance calculation');
assert.equal(window.gcWorkingCapitalCurrent.liabilities['Other Liabilities'], 502, 'Other liabilities enter the canonical working-capital liability total');
assert.equal(snapshot.otherLiabilities, 502, 'Snapshot exposes the new other-liability balance');
assert.equal(snapshot.liabilities, 502, 'Company liabilities include the newly registered liability');
assert.equal(snapshot.netTrackedPosition, -502, 'Tracked net position subtracts the new liability');
assert.equal(movements.filter(row => row.type === 'Expense').reduce((sum, row) => sum + row.amount, 0), 1002,
  'Liability recognition and accrued interest feed company negatives');
assert.equal(movements.filter(row => row.type === 'Income').reduce((sum, row) => sum + row.amount, 0), 500,
  'Repayments release the full amount applied to accrued interest and principal');
assert.ok(movements.every(row => row.area === 'Working Capital · Other Liabilities'),
  'New liability movement rows carry a dedicated reporting area');
assert.ok(liabilities.includes("gc_record_liability_payment_v1"),
  'Payment entry uses the atomic database function');
assert.ok(liabilities.includes('Payments must be entered in date order'),
  'Payment dates preserve the chronological balance calculation');
assert.ok(liabilities.includes('cannot be changed after payments are recorded'),
  'Principal and interest terms are protected after payment history exists');
assert.ok(liabilities.includes("p_payment_date:paymentDate,p_amount:round2(paidAmount),p_method:method"),
  'Payment entry sends the validated date, amount and method to the database');
assert.ok(liabilities.includes("gcRefreshDashboardFinancials"),
  'The liabilities module refreshes the dashboard financial totals');
assert.ok(liabilities.includes("data-gc-liability-go"),
  'The liabilities section links back to the existing Trade Payables and Payroll modules');
assert.ok(liabilities.includes('.gc-liab-summary>.gc-liab-kpi:last-child:nth-child(odd)'),
  'The fifth mobile summary card is centered at the same width as its peers');
assert.ok(liabilities.includes('.gc-liab-composition>.gc-liab-component:last-child:nth-child(odd)'),
  'The third mobile breakdown card is centered at the same width as its peers');

const noInterest = window.gcLiabilityCalculateOutstandingV1({
  id: 'liability-2', title: 'Utility balance', recognition_date: '2026-12-01',
  original_amount: 350, annual_interest_rate_percent: 0, interest_days: 0
}, [{
  liability_id: 'liability-2', payment_date: '2026-12-10', amount: 100
}], '2027-01-01');
assert.equal(noInterest.balance, 250, 'Zero-interest liabilities reconcile principal less payments');

const globalSearch = scripts.map(match => match[1]).find(code => code.includes('function buildSearchIndex()'));
const helpScript = scripts.map(match => match[1]).find(code => code.includes('const fillInGroups=') && code.includes('gcLiabilityTotal'));
assert.ok(globalSearch, 'Global search index is present');
assert.ok(globalSearch.includes("GC_SEARCH_APP_SCOPE='the-grateful-collective'"), 'Global search is namespaced to THE GRATEFUL COLLECTIVE only');
assert.ok(globalSearch.includes("GC_SEARCH_TARGETS=new Set(['pupils','payroll','rentals','transactions','payables','tests','receivables','fixed-assets','shops','liabilities'])"), 'Global search can target only approved Grateful Collective sections');
assert.ok(globalSearch.includes('GC_SEARCH_TARGETS.has(target)&&allowed().has(target)'), 'Global search also respects the signed-in role permissions');
assert.ok(globalSearch.includes('item.appScope!==GC_SEARCH_APP_SCOPE'), 'Search-result activation rejects entries from another application');
assert.ok(globalSearch.includes('b.dataset.gcAppScope=GC_SEARCH_APP_SCOPE'), 'Rendered result buttons retain the Grateful Collective namespace');
assert.ok(globalSearch.includes('searchInput.dataset.gcAppScope!==GC_SEARCH_APP_SCOPE'), 'The search handler refuses markup outside the Grateful Collective namespace');
assert.match(html, /data-gc-app-scope="the-grateful-collective" id="gcGlobalSearchWrap"/, 'The search bar is explicitly tagged as Grateful Collective');
assert.match(html, /id="gcGlobalSearchInput" placeholder="Search"/, 'The global search shows the requested short prompt');
assert.ok(html.includes("$('who').textContent='ADMINISTRATOR'"), 'The header shows the administrator title');
assert.ok(!html.includes('id="page-users"'), 'User Management is removed');
assert.match(html, /aria-label="Grateful Collective search results"/, 'The results list is explicitly scoped to Grateful Collective');
for (const marker of ['MY FINANCES','my-finances','my_finances','rc-192.png','rc-512.png']) {
  assert.equal(html.toLowerCase().includes(marker.toLowerCase()), false, 'Grateful Collective search page must not contain the separate Finance app marker: '+marker);
}
assert.ok(globalSearch.includes("LIABILITIES','liabilities'"), 'The liabilities register is discoverable before records exist');
assert.ok(globalSearch.includes('{navigationEntry:true}'), 'The static liabilities page shortcut is marked as a navigation-only search result');
assert.ok(globalSearch.includes('(!x.navigationEntry||q.length>=2)'), 'The static liabilities shortcut does not pollute one-character record searches');
assert.ok(globalSearch.includes("LIABILITY PAYMENT','liabilities'"), 'Liability repayments are included in global search');
assert.ok(globalSearch.includes('window.gcLiabilityCalculateOutstandingV1'), 'Global search shows the calculated liability balance');
assert.ok(globalSearch.includes('paymentId:String(payment.id)'), 'Payment search results retain their payment identity');
assert.ok(html.includes('data-gc-liability-record='), 'Liability cards expose a stable search target');
assert.ok(html.includes('data-gc-liability-payment='), 'Liability payment history rows expose stable search targets');
assert.ok(helpScript, 'The searchable help guide includes the liability field definitions');
assert.ok(helpScript.includes('LIABILITIES, LOANS & REPAYMENTS'), 'The help guide has a dedicated liabilities section');
assert.ok(helpScript.includes("gcLiabilityTotal:{group:'Liabilities'"), 'The help guide explains total company liabilities');
assert.ok(helpScript.includes("gcLiabilityDue30:{group:'Liabilities'"), 'The help guide explains the due-in-30-days calculation');
assert.ok(helpScript.includes('Connection to company negatives'), 'The help guide explains the company-negatives connection');
assert.ok(html.includes('gcLiabilityTotal:{group:'), 'Liability summary cards are wired to calculation help');

console.log('Liabilities register and working-capital integration tests passed.');
