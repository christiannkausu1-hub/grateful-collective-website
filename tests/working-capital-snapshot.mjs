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
const html = htmlDocument + '\n' + bundle;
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
assert.ok(pupilRegisterScript.includes("const rows=[['Pupil name','Class / grade','Tuition paid','Total received','Action']]"), 'Pupil register keeps only the pupil, class, editable tuition paid, total received and action columns');
assert.ok(!pupilRegisterScript.includes('Tuition fees due') && !pupilRegisterScript.includes('Requirements received') && !pupilRegisterScript.includes('DATE / SCHOOL TERM / YEAR'), 'Secondary pupil fee, requirements and enrolment columns are not shown in the register');
assert.ok(pupilRegisterScript.includes('summary?.balance??Math.max(0,fee-paid)'), 'Printed class lists use canonical tuition balances too');

const pupilExportScript = allInlineScripts.find(code => code.includes('grateful-collective-pupils.csv')) || '';
assert.ok(pupilExportScript.includes('gcGetSchoolFeeArrearsByPupil'), 'Pupil CSV export reads tuition paid totals from the canonical pupil helper');
assert.ok(pupilExportScript.includes('schoolFeeSummaries.get(String(p.id))?.paid'), 'Pupil CSV export uses transaction-matched tuition receipts');
const pupilDetailsScript = allInlineScripts.find(code => code.includes('function renderPupilRecordDetails')) || '';
assert.ok(pupilDetailsScript.includes('gcGetSchoolFeeArrearsForPupil'), 'Pupil register record details use the canonical tuition paid/balance calculation');
assert.ok(pupilDetailsScript.includes('schoolFeeSummary?.balance'), 'Pupil register record details show the canonical outstanding tuition balance');
assert.ok(pupilDetailsScript.includes('TEST PAYMENTS RECORDED'), 'Pupil register record details retain the test-payment amount from the former fee statement');
assert.ok(pupilDetailsScript.includes('requirementPaymentFields'), 'Pupil register record details show itemised paid-instead requirement amounts');
assert.ok(pupilDetailsScript.includes("rendered=appendDetailSection(body,'SCHOOL FEE POSITION',feeFields)"), 'The full fee breakdown is always attached to pupil record details');
assert.ok(pupilDetailsScript.includes("const profileFields=[['PUPIL NAME',shownName],['CLASS / GRADE',pupil.class_name||'—'],['PUPIL TYPE',pupil.pupil_type||'NOT NEW']]"), 'Pupil name, class and type are shown in record details independently of register columns');
assert.ok(pupilDetailsScript.includes("appendDetailSection(body,'ENROLMENT & REGISTER CONTACT'"), 'Enrolment date, school term, year and guardian phone are retained in record details');
assert.ok(pupilDetailsScript.includes("if(['NEW','NEWCOMER'].includes(String(pupil.pupil_type||'').trim().toUpperCase()))"), 'Newcomer checklist details remain available even after their register column is removed'); 
assert.ok(!html.includes('Pupil fee statement') && !html.includes('gcFeeStatementPupil'), 'The separate pupil fee statement card has been removed');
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
assert.equal(mirrorSandbox.matchTestPayment({...payment, transaction_id: 'tx-tuition'}, unrelatedTuition, null, schoolTest), true,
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

const shopMirrorStart = html.indexOf('function gcShopLedgerTransactionMatchesTransaction(');
const shopMirrorEnd = html.indexOf('\n window.gcShopLedgerTransactionMatchesTransaction', shopMirrorStart);
assert.ok(shopMirrorStart >= 0 && shopMirrorEnd > shopMirrorStart, 'Receipt-aware shop ledger matcher exists');
const shopMirrorSource = html.slice(shopMirrorStart, shopMirrorEnd) + '\nthis.matchShopLedger = gcShopLedgerTransactionMatchesTransaction;';
const shopMirrorSandbox = {};
vm.runInNewContext(shopMirrorSource, shopMirrorSandbox, { filename: 'shop-ledger-mirror.js' });
const shopSale = {
  id: 501, receipt_number: 'GC-TUC-RECEIPT-501', shop: 'TUCK SHOP',
  sale_date: '2026-12-10', amount_paid: 500, payment_method: 'Cash'
};
const matchingSaleTransaction = {
  id: 'tx-sale-501', date: '2026-12-10', type: 'Income', area: 'Shop',
  category: 'TUCK SHOP | Sales',
  description: 'Shop sale GC-TUC-RECEIPT-501 — Maize meal',
  amount: 500, method: 'Cash'
};
const unrelatedSaleTransaction = {
  ...matchingSaleTransaction, id: 'tx-sale-other',
  description: 'Shop sale GC-TUC-RECEIPT-999 — Maize meal'
};
assert.equal(shopMirrorSandbox.matchShopLedger(shopSale, shopSale, unrelatedSaleTransaction, 'sale'), false,
  'An unrelated shop sale with the same date, amount and channel must not mask a source sale');
assert.equal(shopMirrorSandbox.matchShopLedger(shopSale, shopSale, matchingSaleTransaction, 'sale'), true,
  'A shop sale with the same receipt reference, date, amount and channel is recognised as its ledger mirror');
assert.equal(shopMirrorSandbox.matchShopLedger(shopSale, shopSale, {...matchingSaleTransaction, method: 'Bank'}, 'sale'), false,
  'A shop sale on a different payment channel is not treated as the same ledger entry');
assert.equal(shopMirrorSandbox.matchShopLedger({...shopSale, accounting_transaction_id: 'tx-sale-501'}, null, matchingSaleTransaction, 'sale'), true,
  'A direct shop accounting_transaction_id is authoritative without a sale lookup');

const creditPayment = {
  id: 601, sale_id: shopSale.id, payment_date: '2026-12-12',
  amount: 200, payment_method: 'Bank'
};
const matchingCreditTransaction = {
  id: 'tx-credit-601', date: '2026-12-12', type: 'Income', area: 'Shop',
  category: 'TUCK SHOP | Credit sale payment',
  description: 'Credit payment for GC-TUC-RECEIPT-501 — Ada Customer',
  amount: 200, method: 'Bank'
};
assert.equal(shopMirrorSandbox.matchShopLedger(creditPayment, shopSale, matchingCreditTransaction, 'credit-payment'), true,
  'A shop credit payment matches its unique receipt and actual payment channel');
assert.equal(shopMirrorSandbox.matchShopLedger(creditPayment, shopSale, {...matchingCreditTransaction, description: 'Credit payment for GC-TUC-RECEIPT-999 — Ada Customer'}, 'credit-payment'), false,
  'A credit payment cannot be hidden by another sale with the same date and amount');
assert.equal(shopMirrorSandbox.matchShopLedger({...creditPayment, accounting_transaction_id: 'tx-credit-601'}, null, matchingCreditTransaction, 'credit-payment'), true,
  'An explicit shop-credit accounting link is accepted directly');

const refund = { id: 701, sale_id: shopSale.id, refund_date: '2026-12-13', amount: 100, payment_method: 'Cash' };
const matchingRefundTransaction = {
  id: 'tx-refund-701', date: '2026-12-13', type: 'Expense', area: 'Shop',
  category: 'TUCK SHOP | Refund',
  description: 'Refund for cancelled receipt GC-TUC-RECEIPT-501',
  amount: 100, method: 'Cash'
};
assert.equal(shopMirrorSandbox.matchShopLedger(refund, shopSale, matchingRefundTransaction, 'refund'), true,
  'A cancellation refund matches the original sale receipt and the refund channel');
assert.equal(shopMirrorSandbox.matchShopLedger(refund, shopSale, {...matchingRefundTransaction, description: 'Refund for cancelled receipt GC-TUC-RECEIPT-999'}, 'refund'), false,
  'A refund cannot be hidden by an unrelated sale refund with the same amount and date');
assert.equal(shopMirrorSandbox.matchShopLedger({...refund, accounting_transaction_id: 'tx-refund-701'}, null, matchingRefundTransaction, 'refund'), true,
  'An explicit shop-refund accounting link is accepted directly');

const shopDashboardScript = allInlineScripts.find(code => code.includes('function dashboardMovements()')) || '';
assert.ok(shopDashboardScript.includes('window.gcShopLedgerTransactionMatchesTransaction(sale,sale,tx,\'sale\',amount)'),
  'Company movements use receipt-specific matching for shop sales');
assert.ok(shopDashboardScript.includes('window.gcShopLedgerTransactionMatchesTransaction(payment,sale,tx,\'credit-payment\')'),
  'Company movements use receipt-specific matching for shop credit collections');
assert.ok(shopDashboardScript.includes('window.gcShopLedgerTransactionMatchesTransaction(refund,sale,tx,\'refund\')'),
  'Company movements use receipt-specific matching for shop refunds');
assert.ok(shopDashboardScript.includes('row?.accounting_transaction_id'),
  'Company movement source rows recognise explicit accounting transaction links');
assert.ok(moneyChannelScript.includes('window.gcShopLedgerTransactionMatchesTransaction(sale,sale,tx,\'sale\',amount)'),
  'Money-channel balances use receipt-specific matching for shop sales');
assert.ok(moneyChannelScript.includes('row?.accounting_transaction_id'),
  'Money-channel balances recognise explicit accounting transaction links');

const payrollMirrorStart = html.indexOf('function gcPayrollLedgerMatchesTransaction(');
const payrollMirrorEnd = html.indexOf('\n window.gcPayrollLedgerMatchesTransaction', payrollMirrorStart);
assert.ok(payrollMirrorStart >= 0 && payrollMirrorEnd > payrollMirrorStart, 'Worker-specific payroll mirror matcher exists');
const payrollMirrorSource = html.slice(payrollMirrorStart, payrollMirrorEnd) + '\nthis.matchPayrollLedger = gcPayrollLedgerMatchesTransaction;';
const payrollMirrorSandbox = {};
vm.runInNewContext(payrollMirrorSource, payrollMirrorSandbox, { filename: 'payroll-ledger-mirror.js' });
const payrollPayment = {
  id: 801, worker_id: 81, pay_period: '2026-12-01',
  payment_date: '2026-12-30', net_pay: 1500,
  payment_method: 'Cash', payment_reference: 'PAY-REF-801'
};
const worker = { id: 81, full_name: 'Ada Worker' };
const matchingPayrollTransaction = {
  id: 'tx-payroll-801', date: '2026-12-30', type: 'Expense',
  area: 'Workers & Payroll', category: 'Salary',
  description: 'Salary payment — Ada Worker — PAY-REF-801',
  amount: 1500, method: 'Cash'
};
assert.equal(payrollMirrorSandbox.matchPayrollLedger(payrollPayment, worker, matchingPayrollTransaction), true,
  'A payroll transaction must identify the worker or payroll reference as well as amount/date/channel');
assert.equal(payrollMirrorSandbox.matchPayrollLedger(payrollPayment, worker, {...matchingPayrollTransaction, description: 'Salary payment — Brian Worker — PAY-REF-999'}), false,
  'An unrelated payroll expense with the same date, amount and channel cannot hide this worker payment');
assert.equal(payrollMirrorSandbox.matchPayrollLedger(payrollPayment, worker, {...matchingPayrollTransaction, method: 'Bank'}), false,
  'A different payroll payment channel is not treated as the same transaction');
assert.equal(payrollMirrorSandbox.matchPayrollLedger(payrollPayment, worker, {...matchingPayrollTransaction, description: 'Salary payment — Ada Worker — PAY-REF-999'}), false,
  'A saved payroll reference must also agree when present; matching the worker name alone is not enough');
assert.equal(payrollMirrorSandbox.matchPayrollLedger({...payrollPayment, payment_reference: 'PAY-REF-801'}, null, matchingPayrollTransaction), true,
  'A unique payroll reference can confirm the ledger link when the worker row is unavailable');
assert.equal(payrollMirrorSandbox.matchPayrollLedger({...payrollPayment, accounting_transaction_id: 'tx-payroll-801'}, null, matchingPayrollTransaction), true,
  'An explicit payroll accounting link is authoritative without a worker lookup');

const payableMirrorStart = html.indexOf('function gcPayableLedgerMatchesTransaction(');
const payableMirrorEnd = html.indexOf('\n window.gcPayableLedgerMatchesTransaction', payableMirrorStart);
assert.ok(payableMirrorStart >= 0 && payableMirrorEnd > payableMirrorStart, 'Invoice-specific supplier payment matcher exists');
const payableMirrorSource = html.slice(payableMirrorStart, payableMirrorEnd) + '\nthis.matchPayableLedger = gcPayableLedgerMatchesTransaction;';
const payableMirrorSandbox = {};
vm.runInNewContext(payableMirrorSource, payableMirrorSandbox, { filename: 'supplier-payment-ledger-mirror.js' });
const supplierPayment = {
  id: 901, payable_id: 91, payment_date: '2026-12-29',
  amount: 800, method: 'Bank', reference: 'EFT-901'
};
const supplierInvoice = { id: 91, invoice_number: 'INV-2026-44', supplier_id: 92 };
const supplier = { id: 92, name: 'Alpha Supplies' };
const matchingSupplierTransaction = {
  id: 'tx-supplier-901', date: '2026-12-29', type: 'Expense',
  area: 'Trade Payables', category: 'Supplier payment',
  description: 'Payment INV-2026-44 — Alpha Supplies',
  amount: 800, method: 'Bank'
};
assert.equal(payableMirrorSandbox.matchPayableLedger(supplierPayment, supplierInvoice, supplier, matchingSupplierTransaction), true,
  'A supplier payment can match through its invoice number and supplier identity');
assert.equal(payableMirrorSandbox.matchPayableLedger(supplierPayment, supplierInvoice, supplier, {...matchingSupplierTransaction, description: 'Payment INV-2026-45 — Beta Traders'}), false,
  'An unrelated supplier expense with the same date, amount and channel cannot hide this invoice payment');
assert.equal(payableMirrorSandbox.matchPayableLedger(supplierPayment, supplierInvoice, supplier, {...matchingSupplierTransaction, method: 'Cash'}), false,
  'A supplier payment on another channel cannot match the original payment');
assert.equal(payableMirrorSandbox.matchPayableLedger({...supplierPayment, reference: 'Automatic daily repayment'}, supplierInvoice, supplier, matchingSupplierTransaction), true,
  'A scheduled daily supplier payment is matched by its invoice and supplier, not its generic reference');
assert.equal(payableMirrorSandbox.matchPayableLedger({...supplierPayment, reference: 'Automatic daily repayment'}, {id: 92, invoice_number: ''}, supplier, {...matchingSupplierTransaction, description: 'Automatic daily repayment'}), false,
  'A generic automatic-repayment label alone is not sufficient identity to suppress a transaction');
assert.equal(payableMirrorSandbox.matchPayableLedger({...supplierPayment, reference: 'Bank transfer'}, {id: 92, invoice_number: ''}, supplier, {...matchingSupplierTransaction, description: 'Bank transfer to supplier'}), false,
  'A generic bank-transfer label is not sufficient identity to suppress a supplier payment');
assert.equal(payableMirrorSandbox.matchPayableLedger({...supplierPayment, accounting_transaction_id: 'tx-supplier-901'}, null, null, matchingSupplierTransaction), true,
  'An explicit supplier accounting link is authoritative without invoice or supplier lookups');

const operationalDashboardScript = allInlineScripts.find(code => code.includes('function dashboardMovements()')) || '';
assert.ok(operationalDashboardScript.includes('window.gcPayrollLedgerMatchesTransaction(payment,worker,tx)'),
  'Company movements use worker-aware payroll mirror matching');
assert.ok(operationalDashboardScript.includes('window.gcPayableLedgerMatchesTransaction(payment,payable,supplier,tx)'),
  'Company movements use invoice-aware supplier payment mirror matching');
const operationalChannelScript = allInlineScripts.find(code => code.includes('function gcRecordedBalance(channel,sinceDate,throughDate)')) || '';
assert.ok(operationalChannelScript.includes('window.gcPayrollLedgerMatchesTransaction(payment,worker,tx)'),
  'Money-channel balances use worker-aware payroll mirror matching');
assert.ok(operationalChannelScript.includes('window.gcPayableLedgerMatchesTransaction(payment,payable,supplier,tx,methodOverride)'),
  'Money-channel balances use invoice-aware supplier payment mirror matching');

const shopCostHelperStart = html.indexOf('function gcShopCogsLedgerMatchesTransaction(');
const shopCostHelperEnd = html.indexOf('\n function buildMovements()', shopCostHelperStart);
assert.ok(shopCostHelperStart >= 0 && shopCostHelperEnd > shopCostHelperStart,
  'Shop cost and stock-loss mirror matchers exist');
const shopCostHelperSource = html.slice(shopCostHelperStart, shopCostHelperEnd)
  + '\nthis.matchShopCogs = gcShopCogsLedgerMatchesTransaction;'
  + '\nthis.matchShopStockLoss = gcShopStockLossMatchesTransaction;';
const shopCostSandbox = {
  window: {},
  dateOf(value) { return String(value || '').slice(0, 10); }
};
vm.runInNewContext(shopCostHelperSource, shopCostSandbox, { filename: 'shop-cost-stock-loss-mirrors.js' });

const saleForCogs = {
  id: 1101, receipt_number: 'GC-SHOP-2026-1101',
  sale_date: '2026-12-30', amount_paid: 700
};
const matchingCogsTransaction = {
  id: 'tx-cogs-1101', date: '2026-12-30', type: 'Expense', area: 'Shop',
  category: 'TUCK SHOP | Cost of goods sold',
  description: 'Shop cost of goods sold — GC-SHOP-2026-1101',
  amount: 250, method: 'Other'
};
assert.equal(shopCostSandbox.matchShopCogs(saleForCogs, matchingCogsTransaction, 250), true,
  'A COGS ledger entry matches only when it names the same unique sale receipt');
assert.equal(shopCostSandbox.matchShopCogs(saleForCogs, {
  ...matchingCogsTransaction,
  description: 'Shop cost of goods sold — GC-SHOP-2026-1199'
}, 250), false,
  'An unrelated shop expense with the same date and amount cannot hide another sale COGS adjustment');
assert.equal(shopCostSandbox.matchShopCogs(saleForCogs, {
  ...matchingCogsTransaction,
  description: 'Shop expense — GC-SHOP-2026-1101',
  category: 'TUCK SHOP | Supplies'
}, 250), false,
  'A same-receipt expense without a cost-of-goods-sold marker is not a COGS mirror');
assert.equal(shopCostSandbox.matchShopCogs(saleForCogs, {
  ...matchingCogsTransaction, area: 'School'
}, 250), false,
  'A COGS mirror must belong to a shop area');

const damageMovement = {
  id: 1201, product_id: 12, movement_type: 'DAMAGE',
  movement_date: '2026-12-30', amount: 90,
  description: 'Broken jars during handling'
};
const damagedProduct = { id: 12, product_name: 'Glass jars' };
const matchingStockLossTransaction = {
  id: 'tx-damage-1201', date: '2026-12-30', type: 'Expense',
  area: 'Shop', category: 'TUCK SHOP | Stock loss',
  description: 'DAMAGE stock loss — Glass jars',
  amount: 90, method: 'Other',
  notes: 'Broken jars during handling'
};
assert.equal(shopCostSandbox.matchShopStockLoss(damageMovement, damagedProduct, matchingStockLossTransaction), true,
  'A damage expense matches the same product, movement type, date, amount and reason');
assert.equal(shopCostSandbox.matchShopStockLoss(damageMovement, damagedProduct, {
  ...matchingStockLossTransaction,
  description: 'DAMAGE stock loss — Plastic cups'
}), false,
  'An unrelated product loss with the same date and amount cannot hide this damage entry');
assert.equal(shopCostSandbox.matchShopStockLoss(damageMovement, damagedProduct, {
  ...matchingStockLossTransaction,
  notes: 'Broken jars from another batch'
}), false,
  'A different stock-loss reason cannot be treated as the same movement');
assert.equal(shopCostSandbox.matchShopStockLoss(damageMovement, damagedProduct, {
  ...matchingStockLossTransaction,
  method: 'Cash'
}), false,
  'A stock-loss transaction on a different method is not a mirror');
assert.equal(shopCostSandbox.matchShopStockLoss(damageMovement, damagedProduct, {
  ...matchingStockLossTransaction,
  description: 'DAMAGE stock loss — Glass jars',
  notes: 'Broken jars during handling'
}), true, 'The exact stock-loss transaction remains recognised');
assert.equal(shopCostSandbox.matchShopStockLoss({...damageMovement, transaction_id: 'tx-damage-1201'}, null, matchingStockLossTransaction), true,
  'An explicit stock movement transaction_id is authoritative');
assert.equal(shopCostSandbox.matchShopStockLoss({...damageMovement, movement_type: 'EXPENSE'}, damagedProduct, matchingStockLossTransaction), false,
  'Legacy generic EXPENSE movements cannot be hidden by a broad date/amount match');

const workingCapitalScript = allInlineScripts.find(code => code.includes('function buildMovements()')) || '';
const accurateShopCostReportScript = allInlineScripts.find(code => code.includes('window.gcRunAccurateReportV98=function')) || '';
assert.ok(workingCapitalScript.includes('window.gcShopCogsLedgerMatchesTransaction(sale,t,amount)'),
  'Working-capital totals use receipt-specific COGS matching');
assert.ok(workingCapitalScript.includes('window.gcShopStockLossMatchesTransaction(movement,product,t)'),
  'Working-capital totals use product-specific stock-loss matching');
assert.ok(accurateShopCostReportScript.includes('window.gcShopCogsLedgerMatchesTransaction(sale,tx,amount)'),
  'Accurate report fallback uses receipt-specific COGS matching');
assert.ok(accurateShopCostReportScript.includes('window.gcShopStockLossMatchesTransaction(movement,product,tx)'),
  'Accurate report fallback uses product-specific stock-loss matching');

const rentMirrorStart = html.indexOf('function gcRentalPaymentMatchesTransaction(');
const rentMirrorEnd = html.indexOf('\n window.gcRentalPaymentMatchesTransaction', rentMirrorStart);
assert.ok(rentMirrorStart >= 0 && rentMirrorEnd > rentMirrorStart, 'Tenant- and period-specific rent mirror matcher exists');
const rentMirrorSource = html.slice(rentMirrorStart, rentMirrorEnd) + '\nthis.matchRentLedger = gcRentalPaymentMatchesTransaction;';
const rentMirrorSandbox = {};
vm.runInNewContext(rentMirrorSource, rentMirrorSandbox, { filename: 'rent-payment-ledger-mirror.js' });

const rentPayment = {
  id: 1301, rental_unit_id: 130, period_start: '2026-12-01',
  payment_date: '2026-12-10', amount: 500, method: 'Cash'
};
const tenant = { id: 130, tenant_name: 'Ada Tenant', building: 'Block A' };
const matchingRentTransaction = {
  id: 'tx-rent-1301', date: '2026-12-10', type: 'Income',
  area: 'Rent', category: 'Rent received',
  description: 'Rent — Ada Tenant (Block A) — period 2026-12-01',
  amount: 500, method: 'Cash'
};
assert.equal(rentMirrorSandbox.matchRentLedger(rentPayment, tenant, matchingRentTransaction), true,
  'A rent payment matches the tenant, building, rental period, date, amount and channel');
assert.equal(rentMirrorSandbox.matchRentLedger(rentPayment, tenant, {
  ...matchingRentTransaction,
  description: 'Rent — Brian Tenant (Block B) — period 2026-12-01'
}), false,
  'An unrelated rent transaction with the same date and amount cannot hide another tenant receipt');
assert.equal(rentMirrorSandbox.matchRentLedger(rentPayment, tenant, {
  ...matchingRentTransaction,
  description: 'Rent — Ada Tenant (Block A) — period 2026-11-01'
}), false,
  'A receipt for a different rental period is not treated as the same rent payment');
assert.equal(rentMirrorSandbox.matchRentLedger(rentPayment, tenant, {
  ...matchingRentTransaction, method: 'Bank'
}), false,
  'A rent payment on a different channel is not treated as the same transaction');
assert.equal(rentMirrorSandbox.matchRentLedger({...rentPayment, transaction_id: 'tx-rent-1301'}, null, matchingRentTransaction), true,
  'An explicit rent transaction_id is authoritative even when the tenant row is unavailable');
assert.equal(rentMirrorSandbox.matchRentLedger({...rentPayment, period_start: null}, tenant, matchingRentTransaction), false,
  'A legacy rent row without a period cannot be hidden by a generic date-and-amount match');

const rentDashboardScript = allInlineScripts.find(code => code.includes('function dashboardMovements()')) || '';
const rentChannelScript = allInlineScripts.find(code => code.includes('function gcRecordedBalance(channel,sinceDate,throughDate)')) || '';
assert.ok(rentDashboardScript.includes('window.gcRentalPaymentMatchesTransaction(payment,tenant,tx)'),
  'Company movements use tenant- and period-specific rent matching');
assert.ok(rentChannelScript.includes('window.gcRentalPaymentMatchesTransaction(payment,tenant,tx)'),
  'Money-channel balances use tenant- and period-specific rent matching');

const tuitionResidualMatcher = rentDashboardScript.match(/if\(residual>0\)add\(r,'Income','School fees'[^;]+\);/);
assert.ok(tuitionResidualMatcher, 'Legacy pupil tuition residual is still included in company movements');
assert.match(tuitionResidualMatcher[0], /\[\],\(\)=>false\)/,
  'Unlinked pupil tuition residuals must not be suppressed by a generic same-date/same-amount school transaction');
const tuitionMirrorLoop = rentDashboardScript.slice(
  rentDashboardScript.indexOf('(pupils||[]).filter(r=>Number(r.amount_paid||0)>0)'),
  rentDashboardScript.indexOf('const hasPayrollMirror')
);
assert.ok(tuitionMirrorLoop.includes('pupilName&&norm([t.description,t.category,t.notes].join(\' \')).includes(pupilName)'),
  'Tuition ledger mirrors are first matched to the pupil identity before residual totals are added');
assert.ok(tuitionMirrorLoop.includes('fee|fees|tuition'),
  'Only fee-related ledger transactions can reduce a pupil tuition residual');



console.log('Working-capital snapshot calculation tests passed.');
