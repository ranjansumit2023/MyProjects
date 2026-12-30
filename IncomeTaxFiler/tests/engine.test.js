const { test } = require('node:test'), a = require('node:assert'), { execFileSync } = require('child_process'), path = require('path');
const E = require('../app/engine.js'); const c = (f, o) => E.compute(f, { regime: 'new', age: 'under60', onTime: true, ...o });
test('hand-worked cases', () => {
  a.equal(c({ grossSalary: 1275000 }).tax, 0);                       // salaried 12.75 lakh, new regime: nil
  a.equal(c({ grossSalary: 1285000 }).tax, 10400);                   // 10,000 over 12 lakh: tax limited to 10,000 + 4%
  a.equal(c({ otherInc: 2400000 }).tax, 312000);                     // 3,00,000 + 4%
  a.equal(c({ otherInc: 1000000 }, { regime: 'old' }).tax, 117000);  // 1,12,500 + 4%
  a.equal(c({ otherInc: 500000 }, { regime: 'old' }).tax, 0);
  a.equal(c({ otherInc: 1000000 }, { regime: 'old', age: '60to79' }).tax, 114400);
  a.equal(c({ stcg20: 500000 }).tax, 20800);                         // 1 lakh above free limit at 20%, no rebate
  a.equal(c({ ltcg112A: 625000, otherInc: 400000 }).tax, 65000);     // (6,25,000-1,25,000) x 12.5% + 4%
  a.equal(c({ vda: 100000 }).tax, 31200);                            // crypto: no free limit
  a.equal(c({ otherInc: 5010000 }).tax, 1133600);                    // surcharge limited: 10,80,000 + 10,000, + 4%
});
test('F&O loss rules', () => {
  let r = c({ grossSalary: 2075000, foProfit: -500000, fdInt: 200000 });
  a.equal(r.TI, 2000000); a.equal(r.cf.bizThisYear, 300000);          // never against salary; rest carried forward
  r = c({ foProfit: 1000000, specProfit: -400000 }); a.equal(r.TI, 1000000); a.equal(r.cf.spec, 400000);
  r = c({ foProfit: -300000, specProfit: 200000 }); a.equal(r.TI, 0); a.equal(r.cf.biz, 100000);
  r = c({ foProfit: 500000, bfBiz: 800000 }); a.equal(r.TI, 0); a.equal(r.cf.biz, 300000); a.equal(r.cf.bizThisYear, 0);
  r = c({ foProfit: -100000, vda: 200000 }); a.equal(r.TI, 200000);   // crypto profit cannot absorb it
  r = c({ foProfit: -400000, fdInt: 400000, stcg20: 400000, otherInc: 1000000 }); a.equal(r.order.biz[0] in r.after, true);
});
test('capital loss and house loss rules', () => {
  let r = c({ ltcg112A: -200000, stcg20: 300000 }); a.equal(r.TI, 300000); a.equal(r.cf.ltcl, 200000);
  r = c({ stcg20: -200000, ltcg112A: 300000 }); a.equal(r.TI, 100000);
  a.equal(c({ grossSalary: 1000000, hpSelfInterest: 300000 }, { regime: 'old' }).TI, 750000);
  a.equal(c({ grossSalary: 1000000, hpIncome: -300000 }).TI, 925000);
  a.equal(c({ grossSalary: 1000000, hpIncome: -300000 }, { regime: 'old' }).cf.hp, 100000);
});
test('interest, fee and dates', () => {
  let r = c({ otherInc: 2400000 }, { fileOn: '2026-07-31' });
  a.equal(r.i234B, 12480); a.equal(r.i234C, 1404 + 4212 + 7020 + 3120);
  r = c({ otherInc: 2400000, adv1: 46800, adv2: 93600, adv3: 93600, adv4: 78000 }); a.equal(r.i234B + r.i234C, 0); a.equal(r.balance, 0);
  a.equal(c({ otherInc: 600000 }, { revised: true, fileOn: '2026-12-31' }).fee234I, 0);
  a.equal(c({ otherInc: 600000 }, { revised: true, fileOn: '2027-01-01' }).fee234I, 5000);
  a.equal(c({ otherInc: 500000 }, { revised: true, fileOn: '2027-01-01' }).fee234I, 1000);
  a.deepEqual(E.windowInfo('2026-12-29'), { freeDays: 2, lastDays: 92, phase: 'free' });
  a.equal(E.windowInfo('2027-01-01').phase, 'fee'); a.equal(E.windowInfo('2027-04-01').phase, 'closed');
  a.equal(c({ tds: 50000 }).refund, 50000);
});
test('1,000 random people agree with the second calculator', () => {
  let s = 7; const rnd = n => { s = (s * 48271) % 2147483647; return s % n; };
  const pick = (max, neg) => rnd(100) < 45 ? 0 : (neg && rnd(2) ? -1 : 1) * rnd([50000, 500000, max][rnd(3)]);
  const cases = Array.from({ length: 1000 }, (_, i) => { const f = {};
    for (const x of E.FIELDS) if (!/^(tds|tcs|adv|sat|foTurn|specTurn)/.test(x.key)) f[x.key] = pick(i % 10 === 0 ? 60000000 : x.group === 'Deductions' ? 200000 : 3000000, x.kind === 's');
    if (f.savInt + f.fdInt + f.refundInt + f.dividend + f.otherInc < 0) f.otherInc = 0;
    return { f, regime: rnd(2) ? 'new' : 'old', age: ['under60', '60to79', '80plus'][rnd(3)] }; });
  const other = JSON.parse(execFileSync('python3', [path.join(__dirname, 'second_opinion.py')], { input: JSON.stringify(cases), maxBuffer: 1e8 }));
  const bad = cases.map((x, i) => [E.compute(x.f, x).tax, other[i], i]).filter(x => Math.abs(x[0] - x[1]) > 1);
  a.equal(bad.length, 0, JSON.stringify([bad.length, bad.slice(0, 5), bad[0] && cases[bad[0][2]]]));
});
test("this year's business loss is used up before any older loss (Department rule 580)", () => {
  const E = require('../app/engine.js'), A = require('node:assert'), o = { regime: 'new', age: 'under60', onTime: true };
  const r = E.compute({ ...E.blank(), grossSalary: 3000000, ltcg112A: 200000, ltcgOther: 30000, dividend: 10000, foProfit: -500000, bfSTCL: 900000 }, o);
  A.equal(r.cf.biz, 260000); A.equal(r.cf.stcl, 900000); A.equal(r.TI, 2925000);
  let x = 7; const rnd = m => { x = (x * 1103515245 + 12345) % 2147483648; return x % m; };
  for (let i = 0; i < 2000; i++) { const f = { ...E.blank(), grossSalary: rnd(5e6), foProfit: -rnd(9e5), bfSTCL: rnd(9e5), stcg20: rnd(3e5), stcgSlab: rnd(2e5), ltcg112A: rnd(4e5), ltcgOther: rnd(2e5), savInt: rnd(3e4), dividend: rnd(3e4) };
    const inc = f.stcg20 + f.stcgSlab + f.ltcg112A + f.ltcgOther + f.savInt + f.dividend; A.equal(E.compute(f, o).cf.biz, Math.max(0, -f.foProfit - inc)); }
});
