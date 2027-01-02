const test = require('node:test');
const assert = require('node:assert/strict');
const { parseDateEntry } = require('../date-entry.js');

test('accepts complete dates in ISO, compact ISO and day/month/year formats', () => {
  for (const value of ['2027-01-02', '20270102', '02/01/2027', ' 2027-01-02 ']) {
    assert.equal(parseDateEntry(value), '2027-01-02');
  }
});
test('rejects incomplete and impossible dates', () => {
  for (const value of ['2027-0', '2027-02-29', '31/04/2027', '0000-01-01', '2027-13-01']) {
    assert.equal(parseDateEntry(value), null);
  }
  assert.equal(parseDateEntry('2028-02-29'), '2028-02-29');
  assert.equal(parseDateEntry(''), '');
});
