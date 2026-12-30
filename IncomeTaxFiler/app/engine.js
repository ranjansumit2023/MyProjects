/* Income tax engine, AY 2026-27 (income of 1 Apr 2025 to 31 Mar 2026), resident individual.
   Pure functions, no page access. Used by the page and by the tests. */
(function (root, make) { const m = make(); if (typeof module === 'object' && module.exports) module.exports = m; else root.TaxEngine = m; })(this, function () {
  const RULES = {
    ay: '2026-27', fy: '2025-26', dueDate: '2026-08-31', auditDue: '2026-11-21', freeUntil: '2026-12-31', lastDate: '2027-03-31', cess: 0.04,
    newSlabs: [[400000, 0], [800000, .05], [1200000, .10], [1600000, .15], [2000000, .20], [2400000, .25], [Infinity, .30]],
    oldSlabs: b => [[b, 0], [500000, .05], [1000000, .20], [Infinity, .30]].filter((s, i) => i === 0 || s[0] > b),
    r111A: .20, r112A: .125, rLtcg: .125, rVda: .30, ltcgFree: 125000,
  };
  // key, label, group, kind: n = never negative, s = may be negative
  const FIELDS = [
    ['grossSalary', 'Gross salary (with allowances)', 'Salary', 'n', 'Schedule S, total gross salary'],
    ['exemptBoth', 'Exempt retirement / duty items (both regimes)', 'Salary', 'n', 'Schedule S, exempt u/s 10'],
    ['exemptOldOnly', 'HRA, LTC, special allowances (old regime only)', 'Salary', 'n', 'Schedule S, exempt u/s 10'],
    ['profTax', 'Professional tax (old regime only)', 'Salary', 'n', 'Schedule S, 16(iii)'],
    ['hpIncome', 'Rented house, net income or loss', 'House', 's', 'Schedule HP'],
    ['hpSelfInterest', 'Home loan interest, self-occupied house', 'House', 'n', 'Schedule HP'],
    ['foTurnover', 'F&O turnover', 'F&O and intraday', 'n', 'Trading Account 12c'],
    ['foProfit', 'F&O profit or loss before charges', 'F&O and intraday', 's', 'Trading Account 12d'],
    ['foExpenses', 'F&O charges and expenses', 'F&O and intraday', 'n', 'Part A P&L, expenses'],
    ['specTurnover', 'Intraday equity turnover', 'F&O and intraday', 'n', 'Trading Account 12a'],
    ['specProfit', 'Intraday equity profit or loss', 'F&O and intraday', 's', 'Trading Account 12b'],
    ['specExpenses', 'Intraday charges and expenses', 'F&O and intraday', 'n', 'Part A P&L 65'],
    ['othBiz', 'Any other business income or loss', 'F&O and intraday', 's', 'Schedule BP'],
    ['stcg20', 'Shares / equity funds, held up to 1 year (20%)', 'Capital gains', 's', 'Schedule CG, 111A'],
    ['stcgSlab', 'Other short-term gains (slab rate)', 'Capital gains', 's', 'Schedule CG'],
    ['ltcg112A', 'Shares / equity funds, held over 1 year (12.5%)', 'Capital gains', 's', 'Schedule 112A'],
    ['ltcgOther', 'Other long-term gains (12.5%)', 'Capital gains', 's', 'Schedule CG'],
    ['vda', 'Crypto profit (30%, no loss allowed)', 'Capital gains', 'n', 'Schedule VDA'],
    ['savInt', 'Savings bank interest', 'Other income', 'n', 'Schedule OS'],
    ['fdInt', 'Fixed deposit interest', 'Other income', 'n', 'Schedule OS'],
    ['refundInt', 'Interest on tax refund', 'Other income', 'n', 'Schedule OS'],
    ['dividend', 'Dividends', 'Other income', 'n', 'Schedule OS'],
    ['otherInc', 'Any other income', 'Other income', 's', 'Schedule OS'],
    ['bfBiz', 'Old F&O / business loss brought in', 'Losses of earlier years', 'n', 'Schedule CFL'],
    ['bfSpec', 'Old intraday loss brought in', 'Losses of earlier years', 'n', 'Schedule CFL'],
    ['bfSTCL', 'Old short-term capital loss brought in', 'Losses of earlier years', 'n', 'Schedule CFL'],
    ['bfLTCL', 'Old long-term capital loss brought in', 'Losses of earlier years', 'n', 'Schedule CFL'],
    ['bfHP', 'Old house property loss brought in', 'Losses of earlier years', 'n', 'Schedule CFL'],
    ['d80C', '80C savings (PF, LIC, PPF; limit 1.5 lakh)', 'Deductions', 'n', 'Schedule VI-A'],
    ['d80CCD1B', 'Own NPS (limit 50,000)', 'Deductions', 'n', 'Schedule VI-A'],
    ['d80D', 'Health insurance 80D', 'Deductions', 'n', 'Schedule VI-A'],
    ['d80TTA', 'Savings interest 80TTA / 80TTB', 'Deductions', 'n', 'Schedule VI-A'],
    ['d80G', 'Donations 80G (eligible amount)', 'Deductions', 'n', 'Schedule VI-A'],
    ['dOther', 'Other old-regime deductions', 'Deductions', 'n', 'Schedule VI-A'],
    ['d80CCD2', 'Employer NPS 80CCD(2) (both regimes)', 'Deductions', 'n', 'Schedule VI-A'],
    ['tds', 'TDS (tax already cut)', 'Tax already paid', 'n', 'Schedule TDS'],
    ['tcs', 'TCS', 'Tax already paid', 'n', 'Schedule TCS'],
    ['adv1', 'Advance tax paid up to 15 Jun 2025', 'Tax already paid', 'n', 'Schedule IT'],
    ['adv2', 'Advance tax paid 16 Jun to 15 Sep 2025', 'Tax already paid', 'n', 'Schedule IT'],
    ['adv3', 'Advance tax paid 16 Sep to 15 Dec 2025', 'Tax already paid', 'n', 'Schedule IT'],
    ['adv4', 'Advance tax paid 16 Dec 2025 to 15 Mar 2026', 'Tax already paid', 'n', 'Schedule IT'],
    ['adv5', 'Advance tax paid 16 to 31 Mar 2026', 'Tax already paid', 'n', 'Schedule IT'],
    ['sat', 'Tax paid at the time of filing (self-assessment)', 'Tax already paid', 'n', 'Schedule IT'],
  ].map(([key, label, group, kind, line]) => ({ key, label, group, kind, line }));
  const KIND = Object.fromEntries(FIELDS.map(f => [f.key, f.kind]));
  const blank = () => Object.fromEntries(FIELDS.map(f => [f.key, 0]));
  function clean(f) {
    const o = blank();
    for (const k in o) { let v = Math.round(Number(f && f[k]) || 0); if (KIND[k] === 'n' && v < 0) v = 0; o[k] = v; }
    return o;
  }
  const r10 = n => Math.round(n / 10) * 10, pos = n => Math.max(0, n), sum = a => a.reduce((x, y) => x + y, 0);
  function slabTax(x, slabs) { let t = 0, lo = 0; for (const [hi, r] of slabs) { if (x > lo) t += (Math.min(x, hi) - lo) * r; lo = hi; } return t; }
  function perms(a) { return a.length < 2 ? [a] : a.flatMap((x, i) => perms([...a.slice(0, i), ...a.slice(i + 1)]).map(p => [x, ...p])); }
  // take `loss` out of the positive buckets of h, in the order given; returns the part left over
  function absorb(h, loss, order) { for (const k of order) { const u = Math.min(loss, pos(h[k])); h[k] -= u; loss -= u; } return loss; }

  /* Tax on a set of incomes. slab: slab-rate income; divi: dividend inside slab. */
  function taxOn(t, regime, basic) {
    const slabs = regime === 'new' ? RULES.newSlabs : RULES.oldSlabs(basic), free = slabs[0][0];
    const TI = r10(t.slab + t.s20 + t.lA + t.lO + t.vda);
    // unused basic exemption may be used against share gains (not crypto); dearest first
    let spare = pos(free - t.slab); const take = x => { const u = Math.min(spare, x); spare -= u; return x - u; };
    const s20 = take(t.s20), lOt = take(t.lO), lA = take(pos(t.lA - RULES.ltcgFree));
    const nt = slabTax(t.slab, slabs);
    const cg = { s20: s20 * RULES.r111A, lO: lOt * RULES.rLtcg, lA: lA * RULES.r112A }, vdaTax = t.vda * RULES.rVda;
    const special = cg.s20 + cg.lO + cg.lA + vdaTax; let rebate = 0;
    if (regime === 'new') { // rebate is only on slab tax
      if (TI <= 1200000) rebate = Math.min(60000, nt); else rebate = pos(nt - (TI - 1200000));
    } else if (TI <= 500000) rebate = Math.min(12500, nt + special - cg.lA);
    const tax = nt + special, after = tax - rebate;
    const cgTax = cg.s20 + cg.lO + cg.lA, divTax = t.slab > 0 ? nt * Math.min(1, t.divi / t.slab) : 0;
    const exCap = TI - (t.s20 + t.lA + t.lO) - t.divi;
    let rate = 0, capped = 0;
    if (TI > 5000000) { rate = .10; capped = .10; } if (TI > 10000000) { rate = .15; capped = .15; }
    if (TI > 20000000 && exCap > 20000000) rate = .25; if (regime === 'old' && exCap > 50000000) rate = .37;
    const sc = (after - cgTax - divTax) * rate + (cgTax + divTax) * capped;
    return { TI, nt, special, cg, vdaTax, rebate, tax, after, sc, rate };
  }
  function withMarginal(t, regime, basic) {
    const a = taxOn(t, regime, basic); let sc = a.sc;
    if (sc > 0) {
      const edge = [50000000, 20000000, 10000000, 5000000].find(e => a.TI > e && !(e === 50000000 && regime === 'new'));
      const c = { ...t }; let cut = a.TI - edge; // the same income brought down to the threshold, slab income first
      for (const k of ['slab', 'vda', 's20', 'lO', 'lA']) { const u = Math.min(cut, c[k]); c[k] -= u; cut -= u; }
      c.divi = Math.min(c.divi, c.slab);
      const b = taxOn(c, regime, basic), most = b.after + b.sc + (a.TI - edge);
      if (a.after + sc > most) sc = pos(most - a.after);
    }
    const cess = (a.after + sc) * RULES.cess;
    return { ...a, surcharge: Math.round(sc), cess: Math.round(cess), total: Math.round(a.after + sc + cess) };
  }
  function months(from, to) { const [y, m] = from.split('-').map(Number), [Y, M] = to.split('-').map(Number); return pos((Y - y) * 12 + (M - m) + 1); }
  const f100 = n => Math.floor(pos(n) / 100) * 100;

  /* f: figures, o: {regime, age:'under60'|'60to79'|'80plus', onTime, satDate, fileOn, revised} */
  function compute(raw, o) {
    const f = clean(raw), regime = o.regime === 'old' ? 'old' : 'new', isNew = regime === 'new';
    const basic = o.age === '80plus' ? 500000 : o.age === '60to79' ? 300000 : 250000;
    const beforeStd = pos(f.grossSalary - f.exemptBoth - (isNew ? 0 : f.exemptOldOnly));
    const std = Math.min(beforeStd, isNew ? 75000 : 50000);
    const salary = pos(beforeStd - std - (isNew ? 0 : f.profTax));
    const hp = f.hpIncome - (isNew ? 0 : Math.min(200000, f.hpSelfInterest));
    const fo = f.foProfit - f.foExpenses, biz0 = fo + f.othBiz, spec0 = f.specProfit - f.specExpenses;
    const os = f.savInt + f.fdInt + f.refundInt + f.dividend + f.otherInc;
    const heads = { salary, hp, fo, othBiz: f.othBiz, spec: spec0, stcg20: f.stcg20, stcgSlab: f.stcgSlab, ltcg112A: f.ltcg112A, ltcgOther: f.ltcgOther, vda: f.vda, os };
    // capital gains: short losses against any gain, long losses only against long gains
    const stNeg = pos(-f.stcg20) + pos(-f.stcgSlab), ltNeg = pos(-f.ltcg112A) + pos(-f.ltcgOther);
    const bizNeg = pos(-biz0), specNeg = pos(-spec0), osNeg = pos(-os);
    const cgOrders = (stNeg || f.bfSTCL) ? perms(['s20', 'sl', 'lO', 'lA']) : [['s20', 'sl', 'lO', 'lA']];
    function run(cgO, bizO) {
      const h = { sal: salary, hp: pos(hp), biz: pos(biz0), spec: pos(spec0), s20: pos(f.stcg20), sl: pos(f.stcgSlab), lA: pos(f.ltcg112A), lO: pos(f.ltcgOther), os: pos(os) }, cf = {};
      const start = { ...h };
      let ltLeft = absorb(h, ltNeg, ['lO', 'lA']), stLeft = absorb(h, stNeg, cgO);
      cf.spec = absorb(h, specNeg, ['spec']);
      let bizLeft = absorb(h, bizNeg, ['spec']);
      // house loss: old regime only, up to 2 lakh, against any head; new regime: not against other heads
      let hpLeft = pos(-hp);
      if (!isNew && hpLeft) { const cap = Math.min(200000, hpLeft); hpLeft = hpLeft - cap + absorb(h, cap, ['sal', 'os', 'biz', 'spec', 'sl', 's20', 'lO', 'lA']); }
      absorb(h, osNeg, ['os', 'hp', 'biz', 'spec', 'sal', 'sl', 's20', 'lO', 'lA']); // an other-sources loss cannot be carried forward
      bizLeft = absorb(h, bizLeft, bizO); // never against salary
      const cur = sum(Object.values(start)) - sum(Object.values(h));
      const mid = sum(Object.values(h));
      cf.bfBiz = absorb(h, f.bfBiz, ['biz', 'spec']); cf.bfSpec = absorb(h, f.bfSpec, ['spec']); cf.bfHP = absorb(h, f.bfHP, ['hp']);
      cf.bfLTCL = absorb(h, f.bfLTCL, ['lO', 'lA']); cf.bfSTCL = absorb(h, f.bfSTCL, cgO);
      const bf = mid - sum(Object.values(h));
      const slabG = h.sal + h.hp + h.biz + h.spec + h.sl + h.os, gti = slabG + h.s20 + h.lA + h.lO + f.vda;
      const d = { d80CCD2: Math.min(f.d80CCD2, Math.round(.14 * f.grossSalary)) };
      if (!isNew) {
        d.d80C = Math.min(150000, f.d80C); d.d80CCD1B = Math.min(50000, f.d80CCD1B); d.d80D = Math.min(100000, f.d80D);
        d.d80TTA = o.age === 'under60' || !o.age ? Math.min(10000, f.d80TTA, f.savInt) : Math.min(50000, f.d80TTA, f.savInt + f.fdInt); d.d80G = f.d80G; d.dOther = f.dOther;
      }
      const ded = Math.min(slabG, sum(Object.values(d))); // deductions never touch share gains or crypto
      const t = { slab: slabG - ded, s20: h.s20, lA: h.lA, lO: h.lO, vda: f.vda, divi: Math.min(f.dividend, h.os, slabG - ded) };
      return { h, cur, bf, gti, ded, dedList: d, t, tax: withMarginal(t, regime, basic), order: { cg: cgO, biz: bizO },
        cf: { biz: bizLeft + cf.bfBiz, bizThisYear: bizLeft, spec: cf.spec + cf.bfSpec, stcl: stLeft + cf.bfSTCL, ltcl: ltLeft + cf.bfLTCL, hp: hpLeft + cf.bfHP } };
    }
    let best = null; // the law lets the taxpayer choose the order of set-off: take the one with least tax
    for (const c of cgOrders) {
      // this year's business loss is used before any older loss, so every head with a profit counts here (Department rule 580)
      const live = ['os', 'hp', 'sl', 's20', 'lO', 'lA'].filter(k => ({ os, hp, sl: f.stcgSlab, s20: f.stcg20, lO: f.ltcgOther, lA: f.ltcg112A })[k] > 0);
      for (const b of (bizNeg ? perms(live) : [live])) { const r = run(c, b); if (!best || r.tax.total < best.tax.total) best = r; }
    }
    const T = best.tax, preTds = pos(T.total - f.tds - f.tcs), adv = f.adv1 + f.adv2 + f.adv3 + f.adv4 + f.adv5;
    // interest
    let i234C = 0, i234B = 0; const steps = [];
    if (preTds >= 10000) {
      const cum = [f.adv1, f.adv1 + f.adv2, f.adv1 + f.adv2 + f.adv3, f.adv1 + f.adv2 + f.adv3 + f.adv4];
      [[.15, .12, 3], [.45, .36, 3], [.75, .75, 3], [1, 1, 1]].forEach(([need, safe, m], i) => { const s = cum[i] >= preTds * safe ? 0 : f100(preTds * need - cum[i]); steps.push(s); i234C += s * .01 * m; });
      i234C = Math.round(i234C);
    }
    const fileOn = o.fileOn || RULES.freeUntil, satDate = o.satDate || fileOn;
    const fee234F = o.onTime === false ? (T.TI > 500000 ? 5000 : T.TI > (isNew ? 400000 : basic) ? 1000 : 0) : 0;
    let i234A = 0;
    if (o.onTime === false && o.firstFiled) i234A = Math.round(f100(preTds - adv) * .01 * pos(months(RULES.dueDate, o.firstFiled) - 1));
    if (preTds >= 10000 && adv < .9 * preTds) {
      const short = preTds - adv, m1 = months('2026-04-01', f.sat ? satDate : fileOn);
      i234B = f100(short) * .01 * m1;
      if (f.sat) { const left = pos(short - pos(f.sat - i234B - i234C - i234A - fee234F)); if (left > 0) i234B += f100(left) * .01 * pos(months('2026-04-01', fileOn) - m1); }
      i234B = Math.round(i234B);
    }
    const fee234I = o.revised && fileOn > RULES.freeUntil ? (T.TI > 500000 ? 5000 : 1000) : 0;
    const extra = i234A + i234B + i234C + fee234F + fee234I, paid = f.tds + f.tcs + adv + f.sat, bal = r10(T.total + extra - paid);
    return { regime, std, salary, heads, set: best.cur, bfSet: best.bf, gti: best.gti, after: best.h, ded: best.ded, dedList: best.dedList, order: best.order, cf: best.cf,
      buckets: best.t, TI: T.TI, slabTax: Math.round(T.nt), specialTax: Math.round(T.special), rebate: Math.round(T.rebate), surcharge: T.surcharge, cess: T.cess, tax: T.total,
      i234A, i234B, i234C, fee234F, fee234I, extra, paid, balance: bal, refund: bal < 0 ? -bal : 0, payable: bal > 0 ? bal : 0 };
  }
  function windowInfo(today) { // what a revision filed today costs, by the Department's checking rules 990 and 991
    const left = d => Math.round((Date.parse(d) - Date.parse(today)) / 864e5);
    return { freeDays: left(RULES.freeUntil), lastDays: left(RULES.lastDate), phase: today <= RULES.freeUntil ? 'free' : today <= RULES.lastDate ? 'fee' : 'closed' };
  }
  return { RULES, FIELDS, blank, clean, compute, windowInfo, slabTax, months };
});
