/* Builds the draft from the papers and the owner's edits, and checks it. Pure functions. */
(function (root, make) { const node = typeof module === 'object' && module.exports, m = make(node ? require('./engine.js') : root.TaxEngine, node ? require('./reader.js') : root.TaxReader); if (node) module.exports = m; else root.TaxChecks = m; })(this, function (E, R) {
  const inr = n => (n < 0 ? '−' : '') + '₹' + Math.abs(Math.round(n)).toLocaleString('en-IN');
  const LABEL = Object.fromEntries(E.FIELDS.map(f => [f.key, f.label]));
  const byTime = (a, b) => (b.at || 0) - (a.at || 0);
  function filedReturn(papers) { // official JSON first, then a PDF of the return, then the computation sheet
    const ok = papers.filter(p => p.status === 'read' && !p.wrongYear);
    return ok.filter(p => p.type === 'itr' && p.ca && p.exact).sort(byTime)[0] || ok.filter(p => p.type === 'itr').sort(byTime)[0] || ok.filter(p => p.type === 'computation').sort(byTime)[0] || null;
  }
  // what the papers say for each figure; papers of the same kind from different sources are added, different kinds are never added
  function paperSays(papers) {
    const out = {}; const seen = {};
    for (const p of papers.filter(p => p.status === 'read' && !p.wrongYear && !['itr', 'computation', 'other'].includes(p.type)).sort(byTime)) {
      const src = (p.source || p.name).toLowerCase().replace(/[^a-z0-9]/g, '');
      for (const k in p.figures) { if (!LABEL[k]) continue; const id = k + '|' + p.type + '|' + src; if (seen[id]) continue; seen[id] = 1;
        const list = out[k] = out[k] || []; let o = list.find(x => x.type === p.type); if (!o) list.push(o = { type: p.type, value: 0, from: [] });
        o.value += p.figures[k]; o.from.push({ name: p.source || p.name, value: p.figures[k], line: (p.lines || {})[k] || '' }); }
    }
    return out;
  }
  function build(state, papers, today) {
    const fr = filedReturn(papers), filed = E.clean(fr ? fr.figures : {}), draft = E.clean({ ...filed, ...state.edits }), m = (fr && fr.meta) || {}, a = state.answers || {};
    const filedRegime = (fr && (m.regime || fr.regime)) || '', regime = a.regime || filedRegime || 'new', age = a.age || m.age || 'under60';
    const firstFiled = a.firstFiled || m.firstFiled || '', onTime = !fr || !firstFiled || firstFiled <= E.RULES.dueDate;
    const base = { age, onTime, satDate: m.satDate || firstFiled || undefined, firstFiled };
    const now = E.compute(draft, { ...base, regime, revised: !!fr, fileOn: today, satDate: (state.edits || {}).sat != null ? today : base.satDate }), was = fr ? E.compute(filed, { ...base, regime: filedRegime || regime, fileOn: firstFiled || E.RULES.dueDate }) : null;
    const other = E.compute(draft, { ...base, regime: regime === 'new' ? 'old' : 'new', revised: !!fr, fileOn: today });
    const win = E.windowInfo(today), says = paperSays(papers);
    const o = { fr, filed, draft, regime, filedRegime, age, firstFiled, onTime, now, was, other, win, says, ca: (fr && fr.ca) || null, today };
    o.checks = checks(o, state, papers); o.stops = o.checks.filter(c => c.level === 'stop'); o.print = fingerprint(o, state);
    o.approved = !!(state.approval && state.approval.print === o.print && !o.stops.length); return o;
  }
  function fingerprint(o, state) { // any change to a figure, an answer or the fee stage cancels an approval
    const s = JSON.stringify([E.RULES.ay, o.draft, o.regime, o.age, o.firstFiled, state.answers || {}, !!o.fr, o.win.phase]); let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); }
    return (h1 >>> 0).toString(16) + (h2 >>> 0).toString(16);
  }
  function checks(o, state, papers) {
    const L = [], a = state.answers || {}, f = o.draft, n = o.now, settled = state.settled || {};
    const add = (level, id, title, text) => L.push({ level, id, title, text });
    if (!o.fr) add('stop', 'noreturn', "The CA's return is not here yet", 'Upload the filed ITR-3. The JSON file from the income tax portal is best, because every figure is read exactly. The PDF also works.');
    if (o.win.phase === 'closed') add('stop', 'closed', 'The last date has passed', 'A revised return for this year could be filed only up to 31 March 2027.');
    const hard = [...new Set([...((o.fr && o.fr.hard) || [])])];
    for (const h of hard) { const id = 'hard:' + h; add(settled[id] ? 'ok' : 'stop', id, h, settled[id] ? 'Marked as settled with Claude.' : "This tool does not work this out by itself. Claude must do it by hand with you before you approve."); }
    if (n.TI > 20000000) { const id = 'hard:big'; add(settled[id] ? 'ok' : 'stop', id, 'Income is above ₹2 crore', settled[id] ? 'Marked as settled with Claude.' : 'The surcharge at this level needs a hand check by Claude.'); }
    if (o.filedRegime && o.regime !== o.filedRegime && o.today > E.RULES.dueDate) add('stop', 'regime', 'The tax regime cannot be changed now', "The CA filed under the " + o.filedRegime + ' regime. The Department does not accept a change of regime in a revised return filed after the due date.');
    const biz = f.foTurnover || f.foProfit || f.othBiz || f.specProfit || f.specTurnover, turn = f.foTurnover + f.specTurnover;
    if (biz && !a.ad44) add('stop', 'ad44', 'One answer is needed', 'Did you use the presumptive scheme (44AD) in any of the last 5 years? It decides whether an audit is needed.');
    if (a.ad44 === 'yes') { const id = 'hard:44ad'; add(settled[id] ? 'ok' : 'stop', id, 'An audit may be needed', settled[id] ? 'Marked as settled with Claude.' : 'You used 44AD in the last 5 years. Leaving that scheme can make an audit compulsory. Claude must check this.'); }
    if (turn > 100000000) { const id = 'hard:audit10'; add(settled[id] ? 'ok' : 'stop', id, 'Turnover is above ₹10 crore', settled[id] ? 'Marked as settled with Claude.' : 'A tax audit by a CA is compulsory at this level.'); }
    else if (turn > 10000000) { if (!a.cash) add('stop', 'cash', 'One answer is needed', 'Turnover is above ₹1 crore. Were cash receipts and cash payments both 5% or less of the total?'); else if (a.cash === 'no') { const id = 'hard:cash'; add(settled[id] ? 'ok' : 'stop', id, 'An audit is needed', settled[id] ? 'Marked as settled with Claude.' : 'Turnover is above ₹1 crore and cash dealings are above 5%.'); }
      add('look', 'premium', 'F&O turnover can be counted in two ways', 'One method adds only the profits and losses of each trade. The other also adds the premium received on options sold. It matters for the ₹10 crore audit limit, so the method used by your broker should be confirmed.'); }
    if (o.fr && !o.onTime && (n.cf.bizThisYear || n.cf.spec || n.cf.stcl || n.cf.ltcl)) add('look', 'lateloss', "This year's losses will lapse", 'The first return was filed after the due date, so losses of this year cannot be carried forward.');
    if (o.fr) {
      const same = E.FIELDS.every(x => f[x.key] === o.filed[x.key]) && (!o.filedRegime || o.regime === o.filedRegime);
      if (same) add('stop', 'nochange', "The draft is the same as the CA's return", 'Nothing has been changed yet, so there is nothing to revise.');
      if (o.ca && o.ca.TI != null) { const d1 = o.was.TI - o.ca.TI, d2 = o.ca.tax != null ? o.was.tax - o.ca.tax : 0;
        if (Math.abs(d1) > 10 || Math.abs(d2) > 10) add('look', 'recalc', "The CA's result does not match the law's sums", "From the CA's own figures this tool gets total income " + inr(o.was.TI) + ' and tax ' + inr(o.was.tax) + '. The return shows ' + inr(o.ca.TI) + (o.ca.tax != null ? ' and ' + inr(o.ca.tax) : '') + '. Either the CA treated something differently or a figure was misread.');
        else add('ok', 'recalc', "The CA's arithmetic is right", 'Total income and tax come out the same when worked again.'); }
      if (o.ca && o.ca.cfBiz != null && Math.abs(o.ca.cfBiz - o.was.cf.biz) > 10) add('look', 'cfbiz', 'F&O loss carried forward looks wrong', 'By the rules ' + inr(o.was.cf.biz) + ' should go to next year. The return shows ' + inr(o.ca.cfBiz) + '.');
      if (o.ca && o.ca.refund > 0) add('look', 'refund', 'A refund was claimed in the first return', 'If the ' + inr(o.ca.refund) + ' has already reached your bank, it must be counted when the revised return is filed.');
    }
    const specLine = (o.fr && o.fr.lines && o.fr.lines.specProfit) || '';
    if (o.filed.specProfit && /f\s*&\s*o|futures?\b|options?\b|derivative/i.test(specLine)) {
      if (f.specProfit === o.filed.specProfit) add('stop', 'fospec', 'F&O was filed as speculation', 'F&O traded on the exchange is ordinary business by section 43(5)(d), not speculation. Move ' + inr(f.specProfit) + ' from the intraday line to the F&O line. As speculation, a loss cannot be used against other income and lasts only 4 years.');
      else add('ok', 'fospec', 'F&O moved out of speculation', 'The CA filed ' + inr(o.filed.specProfit) + ' of F&O as speculation. The draft treats it as ordinary business, as section 43(5)(d) says.');
    }
    if (f.othBiz && !f.foTurnover && !f.foProfit) add('look', 'focols', 'F&O is not in the F&O columns', 'There is business income of ' + inr(f.othBiz) + ' but nothing in the F&O lines (12c and 12d). ITR-3 has separate lines for F&O.');
    if (!biz) add('look', 'nofo', 'No F&O shown', 'You trade options, but this draft has no F&O figure.');
    if (f.foProfit && !f.foTurnover) add('look', 'foturn', 'F&O turnover is missing', 'A profit or loss is shown without turnover. The portal needs both.');
    if (f.foTurnover && f.foProfit > f.foTurnover) add('stop', 'foturn2', 'F&O profit is more than turnover', 'The portal rejects this. One of the two figures is wrong.');
    if (f.foProfit && !f.foExpenses) add('look', 'foexp', 'No F&O expenses claimed', 'Brokerage, STT, exchange charges, internet and data costs can be deducted from F&O income if you have proof.');
    for (const k in o.says) for (const s of o.says[k]) if (Math.abs(s.value - f[k]) > 10 && !(k.startsWith('d') && f[k] === s.value)) add('look', 'diff:' + k + ':' + s.type, LABEL[k], R.TYPES[s.type] + ' says ' + inr(s.value) + '. The draft has ' + inr(f[k]) + '.');
    for (const p of papers) { if (p.wrongYear) add('look', 'year:' + p.id, p.name, 'This paper is for a different year, so it is not used.'); if (p.status === 'failed') add('look', 'fail:' + p.id, p.name, 'This paper could not be read, so it is not used.'); if (p.cut) add('look', 'cut:' + p.id, p.name, 'This paper is very long. Only the first part was read.'); }
    if (o.win.phase === 'fee') add('look', 'fee', 'A late revision fee applies', 'Filing from 1 January to 31 March 2027 costs ' + inr(n.fee234I) + '. It is included in the draft.');
    if (n.payable > 0) add('look', 'pay', 'Tax to pay before filing', inr(n.payable) + ' must be paid on the portal first. Interest is an estimate until the portal works it out.');
    if (o.fr && o.regime === o.filedRegime) add('ok', 'regimeok', 'Regime kept the same', 'Filed under the ' + o.regime + ' regime. It cannot be changed now.' + (o.other.tax < n.tax ? ' The other regime would have been ' + inr(n.tax - o.other.tax) + ' cheaper this year.' : ' The other regime would not have been cheaper.'));
    const rank = { stop: 0, look: 1, ok: 2 }; return L.sort((x, y) => rank[x.level] - rank[y.level]);
  }
  function sheet(o, state) { // the list used to fill the official portal, line by line
    const pad = (s, n) => (s + ' '.repeat(n)).slice(0, Math.max(n, s.length)), t = [], n = o.now, num = v => (v < 0 ? '-' : '') + Math.abs(v).toLocaleString('en-IN');
    t.push('INCOME TAX RETURN, ITR-3', 'Assessment year ' + E.RULES.ay + ' (income of ' + E.RULES.fy + ')', (o.fr ? 'Revised return, section 139(5)' : 'Original return'), 'Regime: ' + o.regime, 'Approved: ' + (o.approved ? new Date(state.approval.at).toLocaleString('en-IN') : 'NOT APPROVED'), '');
    if (state.note) t.push('What you wanted changed:', state.note, '');
    let g = ''; for (const f of E.FIELDS) { const a = o.filed[f.key], b = o.draft[f.key]; if (!a && !b) continue; if (f.group !== g) { g = f.group; t.push('', g.toUpperCase()); } t.push('  ' + pad(f.label, 52) + pad(f.line, 34) + (o.fr ? 'CA ' + pad(num(a), 14) : '') + 'NOW ' + num(b) + (o.fr && a !== b ? '   << CHANGED' : '')); }
    t.push('', 'RESULT'); for (const [k, v] of [['Total income', n.TI], ['Tax with surcharge and cess', n.tax], ['Interest and fees (estimate)', n.extra], ['Already paid', n.paid], [n.refund ? 'Refund' : 'To pay', n.refund || n.payable], ['F&O / business loss to next year', n.cf.biz], ['Intraday loss to next year', n.cf.spec], ['Short-term capital loss to next year', n.cf.stcl], ['Long-term capital loss to next year', n.cf.ltcl]]) t.push('  ' + pad(k, 52) + num(v));
    return t.join('\r\n');
  }
  return { build, sheet, inr, paperSays, filedReturn };
});
