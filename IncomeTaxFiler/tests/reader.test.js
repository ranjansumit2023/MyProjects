const { test } = require('node:test'), a = require('node:assert'), fs = require('fs'), path = require('path'), zlib = require('zlib');
const E = require('../app/engine.js'), R = require('../app/reader.js');
const schema = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(__dirname, 'itr3-schema-ay2026-27.json.gz'))).toString().replace(/^\uFEFF/, ''));
const ref = s => { while (s && s.$ref) s = s.$ref.replace(/^#\//, '').split('/').reduce((o, k) => o[k], schema); return s; };
function step(s, k) { s = ref(s); if (!s) return; if (s.type === 'array' || s.items) return step(Array.isArray(s.items) ? s.items[0] : s.items, k); if (s.properties && s.properties[k]) return s.properties[k]; for (const q of [...(s.allOf || []), ...(s.anyOf || []), ...(s.oneOf || [])]) { const r = step(q, k); if (r) return r; } }
const itr3 = step(step(schema, 'ITR'), 'ITR3');
const { sample } = require('./sample.js');
test('reads every figure of a filed ITR-3', () => {
  const r = R.readITR3(sample()), f = r.figures;
  a.deepEqual(Object.fromEntries(Object.entries(f).filter(x => x[1])), { grossSalary: 2475000, exemptBoth: 100000, hpIncome: 84000, foTurnover: 5000000, foProfit: -400000, foExpenses: 50000, specTurnover: 90000, specProfit: 20000, specExpenses: 5000,
    stcg20: 150000, stcgSlab: 10000, ltcg112A: 300000, savInt: 10000, fdInt: 200000, dividend: 40000, bfBiz: 70000, d80CCD2: 50000, tds: 300000, adv2: 40000, sat: 5000 });
  a.deepEqual([r.meta.regime, r.meta.onTime, r.meta.satDate, r.meta.age, r.ca.TI, r.hard.length], ['new', true, '2026-08-28', 'under60', 2500000, 0]);
});
test('every place it reads exists in the official format', () => {
  const wrong = R.PATHS.filter(p => !p.split('.').reduce((s, k) => s && step(s, k), itr3)); a.deepEqual(wrong, []); a.ok(R.PATHS.length > 70);
});
test('fields it reads inside lists also exist', () => {
  const at = p => p.split('.').reduce((s, k) => s && step(s, k), itr3);
  for (const p of ['ScheduleS.AllwncExemptUs10.AllwncExemptUs10Dtls.SalNatureDesc', 'ScheduleS.AllwncExemptUs10.AllwncExemptUs10Dtls.SalOthAmount', 'ScheduleHP.PropertyDetails.ifLetOut', 'ScheduleHP.PropertyDetails.Rentdetails.IntOnBorwCap', 'ScheduleHP.PropertyDetails.Rentdetails.IncomeOfHP', 'ScheduleIT.TaxPayment.DateDep', 'ScheduleIT.TaxPayment.Amt']) a.ok(at(p), p);
});
test('stops on wrong files and flags what needs a hand check', () => {
  a.throws(() => R.readITR3({ ITR: { ITR2: {} } }), /not ITR-3/); a.throws(() => R.readITR3({}), /not a filed/); a.throws(() => R.readITR3(sample({ 'Form_ITR3.AssessmentYear': '2025' })), /2025/);
  a.match(R.readITR3(sample({ 'ScheduleFA.DetailsForiegnBank': [{}] })).hard.join(), /Foreign/);
  a.equal(R.readITR3(sample({ 'PartA_GEN1.FilingStatus.F10IEACurrAYOldRegime': 'Y' })).meta.regime, 'old');
  const s = R.readITR3(sample({ 'TradingAccount.IncomeFutureTrd': 0, 'TradingAccount.TurnoverFutureTrd': 0 })); a.equal(s.figures.othBiz, -450000); a.match(s.notes.join(), /empty/);
});
test('hides personal numbers and keeps money figures', () => {
  const m = R.mask('PAN ABCPD1234E Aadhaar 1234 5678 9012 A/c No: 00123456789 mob 9811234567 +91 9811234567 x@y.in Turnover 12,34,56,789.50 total 123456789 IFSC');
  a.ok(!/ABCPD|5678 9012|00123456789|9811234567|x@y/.test(m), m); a.ok(m.includes('12,34,56,789.50') && m.includes('123456789'));
});
test('sheet totals and Claude answers are cleaned', () => {
  const t = R.sheetTotals('FO', [['Symbol', 'Realised P&L'], ['A', 1500.5], ['B', '-2,000'], ['C', '(500)'], ['Total', -999]]); a.equal(t.length, 1); a.match(t[0], /3 lines, net total = -999.* = 4001/);
  const c = R.checkAnswer({ type: 'x', figures: { foProfit: '-1,234', tds: -5, bad: 9, fdInt: 'abc' }, lines: { foProfit: 'l' }, ca: { TI: 5 } }); a.deepEqual(c.figures, { foProfit: -1234, tds: 5 }); a.equal(c.type, 'other'); a.equal(c.ca.TI, 5);
  a.deepEqual(R.checkAnswer(null).figures, {});
});
