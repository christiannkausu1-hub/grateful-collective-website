import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const scripts = [...html.matchAll(/<script\b(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script\s*>/gi)];
const source = scripts.map(match => match[1]).find(code =>
  code.includes('window.gcGetWorkingCapitalSnapshot=currentSnapshot;')
);
assert.ok(source, 'Working-capital calculation script exists in index.html');

const today = '2026-12-30';
const window = {
  addEventListener() {},
  dispatchEvent() {},
  gcTradeReceivablesLoaded: true,
  gcTradeReceivables: [{
    id: 'receivable-1',
    invoice_number: 'TR-001',
    customer_name: 'Customer One',
    invoice_date: '2026-12-15',
    amount: 1000,
    daily_rate_percent: 1,
    accrual_start_date: '2026-12-17',
    accrual_days: 5,
    accrual_method: 'simple'
  }],
  gcTradeReceivablePayments: [{
    id: 'receipt-1',
    receivable_id: 'receivable-1',
    payment_date: '2026-12-19',
    amount: 200
  }],
  gcPayrollAdvancesLoaded: false,
  gcPettyCashLoaded: false,
  gcFixedAssetRowsLoaded: false
};
const sandbox = {
  window,
  document: {
    addEventListener() {},
    getElementById() { return null; }
  },
  setTimeout() { return 0; },
  console,
  today,
  transactions: [{
    id: 'school-fee-1',
    date: '2026-12-10',
    type: 'Income',
    area: 'School',
    description: 'School fees — Ada One',
    category: 'Tuition fee',
    amount: 300
  }],
  pupils: [{
    id: 1,
    full_name: 'Ada One',
    class_name: 'Grade 1',
    amount_paid: 0,
    enrollment_date: '2026-12-01',
    created_at: '2026-12-01T00:00:00Z'
  }],
  gradeFees: [{ grade_name: 'Grade 1', fee_amount: 1000 }],
  tenants: [{
    id: 'tenant-1',
    tenant_name: 'Tenant One',
    monthly_rent: 500,
    due_day: 1,
    rent_start_date: '2026-11-01'
  }],
  rentPayments: [{
    id: 'rent-payment-1',
    rental_unit_id: 'tenant-1',
    period_start: '2026-12-01',
    payment_date: '2026-12-02',
    amount: 100
  }],
  payables: [{
    id: 'payable-1',
    invoice_number: 'INV-001',
    invoice_date: '2026-12-01',
    amount: 2000,
    daily_rate_percent: 0,
    accrual_days: 0
  }],
  payablePayments: [{
    id: 'payable-payment-1',
    payable_id: 'payable-1',
    payment_date: '2026-12-10',
    amount: 500
  }],
  suppliers: [{
    id: 'supplier-1',
    name: 'Supplier One',
    opening_balance: 250,
    created_at: '2026-12-01T00:00:00Z'
  }],
  payrollRecords: [{
    worker_id: 1,
    payment_status: 'approved',
    pay_period: '2026-12-31',
    net_pay: 1000
  }],
  gcShopSales: [{
    id: 'sale-1',
    status: 'COMPLETED',
    payment_method: 'credit',
    sale_date: '2026-12-05',
    total: 1000,
    amount_paid: 300,
    receipt_number: 'SHOP-001'
  }],
  gcShopCustomerPayments: [{
    id: 'shop-payment-1',
    sale_id: 'sale-1',
    payment_date: '2026-12-12',
    amount: 200
  }],
  gcShopSaleItems: [],
  gcMovements: [],
  gcProducts: [],
  userRole: 'administrator',
  sb: null,
  user: null,
  money(value) { return String(value); }
};

vm.runInNewContext(source, sandbox, { filename: 'working-capital-inline-script.js' });
window.gcBuildWorkingCapitalMovements();
const snapshot = window.gcGetWorkingCapitalSnapshot();
const totals = window.gcWorkingCapitalCurrent;

assert.equal(snapshot.schoolFees, 700, 'School arrears include matched tuition receipts even if pupil.amount_paid is stale');
const perPupilSchoolArrears = window.gcGetSchoolFeeArrearsByPupil();
assert.equal(perPupilSchoolArrears[0]?.balance, 700, 'Per-pupil arrears use matched tuition receipts when pupil.amount_paid is stale');
assert.equal(window.gcGetSchoolFeeArrearsForPupil(sandbox.pupils[0], '2026-12-09').paid, 0, 'Historical pupil fee totals exclude receipts after the selected term date');
assert.equal(window.gcGetSchoolFeeArrearsForPupil(sandbox.pupils[0], '2026-12-09').balance, 1000, 'Historical pupil arrears retain fees that were unpaid at the selected term date');
assert.equal(window.gcGetSchoolFeeArrearsForPupil(sandbox.pupils[0], '2026-12-30').paid, 300, 'Current pupil fee totals include matched tuition receipts');
assert.equal(perPupilSchoolArrears.reduce((sum, row) => sum + row.balance, 0), snapshot.schoolFees, 'Per-pupil arrears reconcile exactly to the canonical school-fees snapshot');
assert.equal(snapshot.rentArrears, 900, 'Rental arrears match the same due-period and receipt calculation as history');
assert.equal(snapshot.shopCredit, 700, 'Shop credit balance reconciles initial deposits and linked instalments');
assert.equal(snapshot.tradeReceivables, Math.round(totals.assets['Trade Receivables'] * 100) / 100, 'Trade receivables snapshot matches accrued history to currency precision');
assert.equal(snapshot.tradePayables, 1500, 'Trade payable snapshot matches invoices less recorded payments');
assert.equal(snapshot.supplierOpening, 250, 'Supplier opening balance matches dated liability movements');
assert.equal(snapshot.approvedPayroll, 0, 'Future pay-period payroll is not included in the current liability snapshot');
assert.equal(snapshot.assets, snapshot.receivables, 'Current assets include the same receivable balances shown in the snapshot');

const financialExtraScript = scripts[7]?.[1] || '';
assert.ok(financialExtraScript.includes("Outstanding customer invoices"), 'The arrears register includes trade receivables');
assert.ok(financialExtraScript.includes("gcGetSchoolFeeArrearsByPupil"), 'The arrears register uses the canonical per-pupil school-fee balance helper');
assert.ok(financialExtraScript.includes("window.gcGetWorkingCapitalSnapshot"), 'The arrears row uses the canonical working-capital snapshot');
assert.ok(financialExtraScript.includes("gcWorkingCapitalSourcesUpdated"), 'The arrears register refreshes after receivables finish loading');

const dashboardScript = scripts[3]?.[1] || '';
assert.ok(dashboardScript.includes('const residualDate=String(r.updated_at||r.created_at||isoToday()).slice(0,10)'), 'School fee residual movements use the pupil update date when available');
assert.ok(source.includes('const fallback=dateOf(p.updated_at)||dateOf(p.created_at)||todayKey()'), 'Working-capital school fee reductions use the same residual date fallback');

const allInlineScripts = scripts.map(match => match[1]);
const pupilTermScript = allInlineScripts.find(code => code.includes('function gcBuildClosedPupilArrearsRows')) || '';
const pupilRegisterScript = allInlineScripts.find(code => code.includes('function renderPupils()')) || '';
assert.ok(pupilTermScript.includes('gcGetSchoolFeeArrearsForPupil(p,term.termEndDate)'), 'Closed-term arrears use tuition receipts dated by term end');
assert.ok(pupilRegisterScript.includes('gcGetSchoolFeeArrearsByPupil'), 'Pupil register uses the canonical tuition paid/balance breakdown');
assert.ok(pupilRegisterScript.includes('summary?.balance??Math.max(0,fee-paid)'), 'Printed class lists use canonical tuition balances too');

const pupilExportScript = allInlineScripts.find(code => code.includes('grateful-collective-pupils.csv')) || '';
assert.ok(pupilExportScript.includes('gcGetSchoolFeeArrearsByPupil'), 'Pupil CSV export reads tuition paid totals from the canonical pupil helper');
assert.ok(pupilExportScript.includes('schoolFeeSummaries.get(String(p.id))?.paid'), 'Pupil CSV export uses transaction-matched tuition receipts');
const feeStatementScript = allInlineScripts.find(code => code.includes('pupil-fee-statement.csv')) || '';
assert.ok(feeStatementScript.includes('gcGetSchoolFeeArrearsForPupil'), 'Pupil fee statements use the canonical per-pupil tuition helper');
assert.ok(feeStatementScript.includes('schoolFeeSummary?.balance'), 'Pupil fee statements show the canonical outstanding tuition balance');
const pupilDetailsScript = allInlineScripts.find(code => code.includes('function renderPupilRecordDetails')) || '';
assert.ok(pupilDetailsScript.includes('gcGetSchoolFeeArrearsForPupil'), 'Pupil detail cards use the canonical tuition paid/balance calculation');
const calculationHelpScript = allInlineScripts.find(code => code.includes('gcDashOutstanding:{')) || '';
assert.ok(calculationHelpScript.includes('matched tuition receipts through today'), 'Dashboard calculation help accurately describes matched tuition receipts');

const testMirrorStart = html.indexOf('function gcSchoolTestPaymentMatchesTransaction(');
const testMirrorEnd = html.indexOf('\n window.gcSchoolTestPaymentMatchesTransaction', testMirrorStart);
assert.ok(testMirrorStart >= 0 && testMirrorEnd > testMirrorStart, 'Identity-safe test-payment mirror matcher exists');
const testMirrorSource = html.slice(testMirrorStart, testMirrorEnd) + '\nthis.matchTestPayment = gcSchoolTestPaymentMatchesTransaction;';
const mirrorSandbox = {};
vm.runInNewContext(testMirrorSource, mirrorSandbox, { filename: 'school-test-payment-mirror.js' });
const payment = {
  pupil_id: 101, test_id: 31, payment_date: '2026-12-10',
  amount: 300, payment_method: 'Cash'
};
const pupil = { id: 101, full_name: 'Ada Smoke' };
const schoolTest = { id: 31, test_name: 'Term Three Assessment' };
const unrelatedTuition = {
  id: 'tx-tuition', date: '2026-12-10', type: 'Income', area: 'School',
  category: 'School fees', description: 'Ada Smoke tuition payment',
  amount: 300, method: 'Cash'
};
assert.equal(mirrorSandbox.matchTestPayment(payment, unrelatedTuition, pupil, schoolTest), false,
  'An unrelated tuition transaction with the same date and amount must not suppress a test payment');
const otherPupilTest = {
  ...unrelatedTuition, description: 'Test fee — Brian Smoke — Term Three Assessment'
};
assert.equal(mirrorSandbox.matchTestPayment(payment, otherPupilTest, pupil, schoolTest), false,
  'A test transaction for a different pupil must not suppress this pupil payment');
const matchingTestTransaction = {
  ...unrelatedTuition, category: 'School fees',
  description: 'Test fee — Ada Smoke — Term Three Assessment'
};
assert.equal(mirrorSandbox.matchTestPayment(payment, matchingTestTransaction, pupil, schoolTest), true,
  'A transaction that identifies the same pupil and test is recognised as a mirror');
assert.equal(mirrorSandbox.matchTestPayment(payment, {...matchingTestTransaction, method: 'Bank'}, pupil, schoolTest), false,
  'A different payment channel must not be treated as the same test-payment mirror');
assert.equal(mirrorSandbox.matchTestPayment(payment, {...matchingTestTransaction, amount: 301}, pupil, schoolTest), false,
  'A different payment amount must not be treated as the same test-payment mirror');
assert.equal(mirrorSandbox.matchTestPayment({...payment, transaction_id: 'tx-tuition'}, unrelatedTuition, pupil, schoolTest), true,
  'An explicit transaction ID is accepted as a definitive source link');

const dashboardUpgradeScript = allInlineScripts.find(code => code.includes('function dashboardMovements()')) || '';
assert.ok(dashboardUpgradeScript.includes('window.gcSchoolTestPaymentMatchesTransaction(payment,tx,pupil,test)'),
  'Dashboard movements use identity-safe test-payment mirror matching');
const accurateReportScript = allInlineScripts.find(code => code.includes('function hasSchoolPaymentMirror(r)')) || '';
assert.ok(accurateReportScript.includes('window.gcSchoolTestPaymentMatchesTransaction(r,tx,pupil,test)'),
  'School operations report uses the same identity-safe test-payment mirror matching');
const moneyChannelScript = allInlineScripts.find(code => code.includes('function gcRecordedBalance(channel,sinceDate,throughDate)')) || '';
assert.ok(moneyChannelScript.includes('customMirror?customMirror(row):mirrored(aliases,type,when,value)'),
  'Money-channel balances support source-specific ledger mirror matching');
assert.ok(moneyChannelScript.includes('window.gcSchoolTestPaymentMatchesTransaction(payment,tx,pupil,test)'),
  'Cash and bank balances use the same identity-safe test-payment mirror rule');

console.log('Working-capital snapshot calculation tests passed.');
