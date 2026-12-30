const { test } = require('node:test'), a = require('node:assert'), C = require('../app/checks.js'), R = require('../app/reader.js'), { sample } = require('./sample.js');
const paper = (x = {}) => { const r = R.readITR3(sample(x)); return { id: 'p1', name: 'itr.json', at: 1, type: 'itr', status: 'read', exact: true, figures: r.figures, ca: r.ca, meta: r.meta, hard: r.hard }; };
const S = x => ({ edits: {}, answers: {}, settled: {}, note: '', approval: null, ...x }), day = '2026-12-29', ids = v => v.stops.map(c => c.id);
test('blocks approval until everything is settled, and any change cancels it', () => {
  a.ok(ids(C.build(S(), [], day)).includes('noreturn'));
  a.deepEqual(ids(C.build(S(), [paper()], day)).sort(), ['ad44', 'nochange']);
  const s = S({ answers: { ad44: 'no' }, edits: { foExpenses: 90000 } }); let v = C.build(s, [paper()], day); a.deepEqual(ids(v), []);
  s.approval = { print: v.print, at: 1 }; a.ok(C.build(s, [paper()], day).approved); a.match(C.sheet(C.build(s, [paper()], day), s), /90,000   << CHANGED/);
  a.ok(!C.build({ ...s, edits: { foExpenses: 90001 } }, [paper()], day).approved); a.ok(!C.build(s, [paper()], '2027-01-01').approved); a.ok(!C.build({ ...s, answers: { ad44: 'yes' } }, [paper()], day).approved);
});
test('regime, dates, audit and hand-check rules', () => {
  const on = (s, x, d = day) => ids(C.build(S({ edits: { foExpenses: 90000 }, ...s }), [paper(x)], d));
  a.deepEqual(on({ answers: { ad44: 'no', regime: 'old' } }), ['regime']); a.deepEqual(on({ answers: { ad44: 'no' } }, {}, '2027-04-01'), ['closed']);
  a.deepEqual(on({ answers: { ad44: 'yes' } }), ['hard:44ad']); a.deepEqual(on({ answers: { ad44: 'yes' }, settled: { 'hard:44ad': true } }), []);
  a.deepEqual(on({ answers: { ad44: 'no' }, edits: { foTurnover: 20000000 } }), ['cash']); a.deepEqual(on({ answers: { ad44: 'no', cash: 'no' }, edits: { foTurnover: 20000000 } }), ['hard:cash']); a.deepEqual(on({ answers: { ad44: 'no', cash: 'yes' }, edits: { foTurnover: 200000000 } }), ['hard:audit10']);
  a.deepEqual(on({ answers: { ad44: 'no' }, edits: { foProfit: 9000000 } }), ['foturn2']); a.equal(on({ answers: { ad44: 'no' } }, { 'ScheduleFA.DetailsForiegnBank': [{}] }).length, 1);
});
test('papers: same kind from two brokers is added, repeats and other years are not', () => {
  const b = (id, source, v, x) => ({ id, name: id, source, type: 'broker', status: 'read', at: 2, figures: { foProfit: v }, lines: {}, ...x });
  const v = C.build(S(), [paper(), b('a', 'Alpha', -100), b('b', 'Beta', -50), b('c', 'ALPHA ', -100, { at: 1 }), b('d', 'Gamma', -9, { wrongYear: true }), b('e', 'AIS', -7, { type: 'ais' })], day);
  a.deepEqual(v.says.foProfit.map(x => [x.type, x.value]), [['broker', -150], ['ais', -7]]); a.ok(v.checks.some(c => c.id === 'diff:foProfit:broker'));
});
test("notices when the CA's result is wrong", () => {
  a.ok(C.build(S(), [paper()], day).checks.some(c => c.id === 'recalc' && c.level === 'look')); const w = C.build(S(), [paper()], day).was;
  a.ok(C.build(S(), [paper({ 'PartB-TI.TotalIncome': w.TI, 'PartB_TTI.ComputationOfTaxLiability.NetTaxLiability': w.tax })], day).checks.some(c => c.id === 'recalc' && c.level === 'ok'));
});
test('F&O filed as speculation is caught, and is settled when it is moved', () => {
  const p = { id: 'c', name: 'c.pdf', at: 1, type: 'computation', status: 'read', figures: { grossSalary: 3000000, dividend: 10000, ltcg112A: 200000, specProfit: -500000 }, lines: { specProfit: 'FUTURE & OPTIONS Loss from speculation business 500000' }, ca: null, regime: 'new' };
  const v = C.build(S({ answers: { ad44: 'no' } }), [p], day); a.ok(ids(v).includes('fospec')); a.equal(v.was.cf.spec, 500000); a.equal(v.was.cf.biz, 0);
  const w = C.build(S({ answers: { ad44: 'no' }, edits: { specProfit: 0, foProfit: -500000 } }), [p], day); a.deepEqual(ids(w), []); a.equal(w.now.cf.biz, 290000); a.equal(w.now.cf.spec, 0); a.ok(w.now.TI < w.was.TI);
  const q = { ...p, lines: { specProfit: 'Intraday equity loss 500000' } }; a.ok(!C.build(S(), [q], day).checks.some(c => c.id === 'fospec'));
});
