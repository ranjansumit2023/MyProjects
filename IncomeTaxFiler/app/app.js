/* The page: saving, reading papers, showing the draft. Tax rules are in engine.js, checks in checks.js. */
{
  const E = TaxEngine, R = TaxReader, C = TaxChecks, inr = C.inr, $ = i => document.getElementById(i);
  const DOC = 'returns/ay2026-27', PAPERS = DOC + '/papers';
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const today = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const blank = () => ({ edits: {}, answers: {}, settled: {}, note: '', approval: null, filing: null });
  let S = blank(), papers = [], db = null, sample = null, downloads = null, mode = 'opening', gotState = false, gotPapers = false, showAll = false, view = null, timer = 0, subs = [];
  const waiting = new Map(), confirmDel = new Set(); // files not yet read; papers waiting for a second press on Remove
  const put = (el, t) => { if (el.textContent !== t) el.textContent = t; };
  const html = (el, h) => { if (el._h !== h) { el._h = h; el.innerHTML = h; } };

  /* ---- saving: one write at a time for each document, latest wins ---- */
  const queue = new Map();
  function write(path, data) {
    if (mode !== 'saved') return Promise.resolve(); const q = queue.get(path);
    if (q) { q.next = { data }; return q.run; }
    const e = { next: { data } }; queue.set(path, e);
    e.run = (async () => { try { while (e.next) { const d = e.next.data; e.next = null; if (d === null) await db.doc(path).delete(); else await db.doc(path).set(d); } bar(); } catch (x) { bar('The last change could not be saved. Check your internet, then change it again.'); } finally { queue.delete(path); } })();
    return e.run;
  }
  const clone = x => JSON.parse(JSON.stringify(x));
  const saveState = () => write(DOC, clone({ ...S, at: Date.now() }));
  const savePaper = p => { const i = papers.findIndex(x => x.id === p.id); if (i < 0) papers.push(p); else papers[i] = p; render(); return write(PAPERS + '/' + p.id, clone(p)); };
  function change(fn) { fn(S); saveState(); render(); }
  function bar(msg) {
    const t = msg || { opening: 'Opening your saved papers…', memory: 'Nothing is being saved right now. Open this page in Claude while signed in, or your work will be lost when you close it.', error: 'Your saved papers could not be opened. Nothing can be added until they open.', saved: '' }[mode];
    put($('bart'), t); $('bar').hidden = !t; $('retry').hidden = mode !== 'error';
  }
  function ready() { if (gotState && gotPapers) { clearTimeout(timer); mode = 'saved'; bar(); render(); papers.filter(p => p.status === 'reading').forEach(p => { if (!busy.has(p.id)) savePaper({ ...p, status: 'failed', why: 'Reading was interrupted.' }); }); } }
  function subscribe() {
    subs.forEach(u => { try { u && u(); } catch (e) {} }); subs = []; mode = 'opening'; gotState = gotPapers = false; bar(); clearTimeout(timer);
    const fail = () => { if (mode === 'opening') { clearTimeout(timer); mode = 'error'; bar(); render(); } };
    timer = setTimeout(fail, 10000); const cached = s => s.metadata && s.metadata.fromCache;
    subs.push(db.doc(DOC).onSnapshot(s => { if (queue.has(DOC) || (cached(s) && !s.exists)) return; if (s.exists) { S = { ...blank(), ...clone(s.data()) }; fill(); } if (!cached(s)) gotState = true; render(); if (mode !== 'saved') ready(); }, fail));
    subs.push(db.collection(PAPERS).onSnapshot(s => { if (cached(s) && !s.docs.length) return; const mine = papers.filter(p => queue.has(PAPERS + '/' + p.id)), ids = new Set(mine.map(p => p.id)); papers = [...s.docs.filter(d => !ids.has(d.id) && !queue.has(PAPERS + '/' + d.id)).map(d => ({ ...clone(d.data()), id: d.id })), ...mine]; if (!cached(s)) gotPapers = true; render(); if (mode !== 'saved') ready(); }, fail));
  }

  /* ---- reading papers ---- */
  const busy = new Set(), libs = {}; let sampleAsked = Promise.resolve();
  const lib = src => libs[src] = libs[src] || new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => { delete libs[src]; no(new Error('The reader did not load. Check your internet and try again.')); }; document.head.append(s); });
  const idOf = name => { let h = 5381; for (const c of name.toLowerCase()) h = (Math.imul(h, 33) ^ c.codePointAt(0)) >>> 0; return 'p' + h.toString(36); };
  async function pdfText(buf, password) {
    await lib('lib/pdf.min.js'); pdfjsLib.GlobalWorkerOptions.workerSrc = 'lib/pdf.worker.min.js';
    const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(buf), password, isEvalSupported: false }).promise, out = [];
    for (let i = 1; i <= pdf.numPages; i++) { const items = (await (await pdf.getPage(i)).getTextContent()).items, rows = [];
      for (const t of items) { if (!t.str.trim()) continue; const y = t.transform[5]; let r = rows.find(r => Math.abs(r.y - y) < 3); if (!r) rows.push(r = { y, t: [] }); r.t.push([t.transform[4], t.str]); }
      out.push('Page ' + i, ...rows.sort((a, b) => b.y - a.y).map(r => r.t.sort((a, b) => a[0] - b[0]).map(x => x[1]).join('  '))); }
    pdf.destroy(); return out.join('\n');
  }
  async function sheetText(buf) {
    await lib('lib/xlsx.full.min.js'); const wb = XLSX.read(new Uint8Array(buf), { cellDates: true }), sums = [], body = [];
    for (const n of wb.SheetNames) { const ws = wb.Sheets[n], rows = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true }); if (!rows.length) continue; sums.push(...R.sheetTotals(n, rows)); const csv = XLSX.utils.sheet_to_csv(ws, { blankrows: false }); body.push('Sheet ' + n + '\n' + (csv.length > 40000 ? csv.slice(0, 30000) + '\n[middle part left out]\n' + csv.slice(-8000) : csv)); }
    return [...sums, ...body].join('\n');
  }
  // the filed return without names, addresses or numbers that identify a person
  function numbersOnly(o, path = '', out = []) { if (o && typeof o === 'object') { for (const k in o) if (!/PersonalInfo|Verification|Bank|Assessee|Mobile|Phone|PAN|Aad|TAN|Pin|STD|Receipt|Address|Director|Partner|Donee|CreationInfo|Name/i.test(k)) numbersOnly(o[k], path ? path + '.' + k : k, out); } else if (typeof o === 'number' && o) out.push(path + ' = ' + o); return out; }
  function cap(t) { const max = 200000; let cut = false; while (new TextEncoder().encode(t).length > max) { t = t.slice(0, Math.floor(t.length * .9)); cut = true; } return [t, cut]; }
  async function take(file, password) {
    const id = idOf(file.name), base = { id, name: R.mask(file.name).slice(0, 120), at: Date.now(), type: 'other', source: '', figures: {}, lines: {}, notes: [], ca: null, wrongYear: false };
    waiting.set(id, { name: base.name, file, state: 'Opening…' }); renderWait();
    try {
      if (file.size > 31457280) throw new Error('This file is above 30 MB.');
      const ext = (file.name.split('.').pop() || '').toLowerCase(), buf = await file.arrayBuffer(); let text;
      if (ext === 'json') { let j; try { j = JSON.parse(new TextDecoder().decode(buf).replace(/^\uFEFF/, '')); } catch (e) { throw new Error('This JSON file is damaged or locked.'); }
        const r = R.readITR3(j), [t, cut] = cap(numbersOnly(j.ITR.ITR3).join('\n')); waiting.delete(id); confirmDel.delete(id);
        await savePaper({ ...base, type: 'itr', source: 'Income tax portal', status: 'read', exact: true, figures: r.figures, ca: r.ca, meta: r.meta, hard: r.hard, notes: r.notes, text: t, cut: false }); renderWait(); return; }
      if (ext === 'pdf') { try { text = await pdfText(buf, password); } catch (e) { if (e && e.name === 'PasswordException') { waiting.set(id, { name: base.name, file, lock: true, state: password ? 'That password did not open it. Type it again.' : 'This PDF is locked. Type its password.' }); renderWait(); return; } if (e && e.name === 'InvalidPDFException') throw new Error('This PDF is damaged.'); throw e; }
        if (text.replace(/Page \d+/g, '').trim().length < 40) throw new Error('This PDF is a photo or scan with no text in it. Give it to Claude in the chat instead.'); }
      else if (['xlsx', 'xls', 'csv'].includes(ext)) text = await sheetText(buf); else if (ext === 'txt') text = new TextDecoder().decode(buf); else throw new Error('This kind of file cannot be read here. Use JSON, PDF, Excel or CSV.');
      const [t, cut] = cap(R.mask(text)); waiting.delete(id); confirmDel.delete(id); renderWait(); await ask({ ...base, text: t, cut });
    } catch (e) { waiting.set(id, { name: base.name, file, bad: true, state: (e && e.message) || 'This file could not be opened.' }); renderWait(); }
  }
  async function ask(p) {
    if (busy.has(p.id)) return; busy.add(p.id); savePaper({ ...p, status: 'reading', why: '' }); let q;
    try {
      if (!sample) await Promise.race([sampleAsked, new Promise(r => setTimeout(r, 15000))]); if (!sample) throw { code: 'none' };
      const a = R.checkAnswer(await sample.json(R.prompt(p.name, p.text), { modelTier: 'complex' }));
      q = { ...p, ...a, status: 'read', exact: false, why: Object.keys(a.figures).length ? '' : 'No figures were found in this paper.' }; if (a.type === 'itr' || a.type === 'computation') { q.meta = { regime: a.regime || '' }; q.hard = []; }
    } catch (e) { q = { ...p, status: 'failed', why: { none: 'Claude is not available on this page right now.', not_granted: 'Claude was not allowed to read it. Press Read again and choose Allow.', rate_limited: 'Claude is busy. Press Read again after a few minutes.' }[e && e.code] || 'Claude could not read it. Press Read again.' }; }
    busy.delete(p.id); if (papers.some(x => x.id === p.id)) await savePaper(q);
  }
  let line = Promise.resolve(); const enqueue = (f, pw) => { line = line.then(() => take(f, pw)); };
  const addFiles = fs => { if (mode === 'opening' || mode === 'error') return; for (const f of fs) enqueue(f); };

  /* ---- showing ---- */
  function renderWait() {
    const el = $('wait'); // a password being typed is never wiped: only changed rows are rebuilt
    for (const [id, w] of waiting) { let r = el.querySelector('[data-w="' + id + '"]'); const key = w.state + w.lock; if (r && r._k === key) continue; if (!r) { r = document.createElement('div'); r.className = 'row'; r.dataset.w = id; el.append(r); } r._k = key;
      r.innerHTML = '<div><b>' + esc(w.name) + '</b><br><small>' + esc(w.state) + '</small>' + (w.lock ? '<form class="pw"><input type="password" autocomplete="off" aria-label="Password for ' + esc(w.name) + '"><button class="s main">Open</button></form>' : '') + '</div><span></span><div class="acts">' + (w.bad ? '<button class="s" data-again="' + id + '">Try again</button>' : '') + (w.lock || w.bad ? '<button class="s" data-drop="' + id + '">Remove</button>' : '') + '</div>'; }
    el.querySelectorAll('[data-w]').forEach(r => { if (!waiting.has(r.dataset.w)) r.remove(); });
  }
  $('fig').tBodies[0].innerHTML = E.FIELDS.map((f, i) => (i === 0 || E.FIELDS[i - 1].group !== f.group ? '<tr class="g" data-g="' + esc(f.group) + '"><th colspan="4">' + esc(f.group) + '</th></tr>' : '') + '<tr id="r-' + f.key + '"><td>' + esc(f.label) + '</td><td data-l="CA"></td><td data-l="Papers"></td><td data-l="Draft"><div><input id="f-' + f.key + '" inputmode="numeric" autocomplete="off" aria-label="' + esc(f.label) + ', draft"><button class="s undo" data-undo="' + f.key + '" hidden>Undo</button></div></td></tr>').join('');
  const fmt = n => n ? (n < 0 ? '-' : '') + Math.abs(n).toLocaleString('en-IN') : '0';
  function render() {
    const v = view = C.build(S, papers, today()), n = v.now, w = v.win, off = mode === 'opening' || mode === 'error', locked = off || !!S.filing;
    put($('days'), String(w.phase === 'free' ? w.freeDays : Math.max(0, w.lastDays))); put($('dayt'), w.phase === 'free' ? (w.freeDays === 1 ? 'day left without a fee' : 'days left without a fee') : w.phase === 'fee' ? 'days left, with a fee' : 'days left');
    put($('dead'), w.phase === 'free' ? 'Revise by 31 December 2026 and there is no fee. After that, up to 31 March 2027, the fee is ₹1,000 or ₹5,000.' : w.phase === 'fee' ? 'Revision is open up to 31 March 2027 with a fee of ₹1,000 or ₹5,000.' : 'Revision for this year closed on 31 March 2027.');
    $('file').disabled = locked; $('pick').style.opacity = locked ? .45 : 1;
    html($('list'), papers.slice().sort((a, b) => a.at - b.at).map(p => { const k = Object.keys(p.figures || {}).filter(x => p.figures[x]).length;
      return '<div class="row"><div><b>' + esc(p.name) + '</b><br><small>' + esc(p.status === 'reading' ? 'Claude is reading this paper…' : p.status === 'failed' ? p.why : p.wrongYear ? 'This paper is for a different year.' : p.why || k + (k === 1 ? ' figure' : ' figures') + ' read' + (p.exact ? ' exactly' : '') + (p.source ? ', ' + p.source : '')) + '</small>' + (p.notes || []).map(x => '<br><small>' + esc(x) + '</small>').join('') + '</div><select aria-label="Kind of paper: ' + esc(p.name) + '" data-type="' + p.id + '"' + (p.exact || p.status === 'reading' || locked ? ' disabled' : '') + '>' + Object.entries(R.TYPES).map(([a, b]) => '<option value="' + a + '"' + (a === p.type ? ' selected' : '') + '>' + esc(b) + '</option>').join('') + '</select><div class="acts">' + (p.exact ? '' : '<button class="s" data-read="' + p.id + '"' + (p.status === 'reading' || locked ? ' disabled' : '') + '>Read again</button>') + '<button class="s" data-del="' + p.id + '"' + (locked ? ' disabled' : '') + '>' + (confirmDel.has(p.id) ? 'Yes, remove' : 'Remove') + '</button></div></div>'; }).join(''));
    // figures
    const groups = {};
    for (const f of E.FIELDS) { const k = f.key, tr = $('r-' + k), i = $('f-' + k), a = v.filed[k], b = v.draft[k], says = v.says[k] || [], changed = S.edits[k] != null, on = !!(showAll || a || b || changed || says.length);
      tr.hidden = !on; if (on) groups[f.group] = 1; tr.className = changed ? 'ch' : ''; put(tr.cells[1], v.fr ? fmt(a) : '-');
      html(tr.cells[2], says.length ? '<div>' + says.map(s => '<div class="use"><span>' + esc(fmt(s.value)) + '</span>' + (s.value !== b ? '<button class="s" data-use="' + k + '" data-v="' + s.value + '"' + (locked ? ' disabled' : '') + '>Use</button>' : '') + '</div><small>' + esc(R.TYPES[s.type] + (s.from.length > 1 ? ', added: ' + s.from.map(x => x.name + ' ' + fmt(x.value)).join(' + ') : s.from[0].line ? ': ' + s.from[0].line : '')) + '</small>').join('') + '</div>' : '<span class="soft">-</span>');
      if (document.activeElement !== i) i.value = fmt(b); i.disabled = locked; const u = tr.querySelector('.undo'); u.hidden = !changed; u.disabled = locked; }
    document.querySelectorAll('#fig .g').forEach(g => g.hidden = !groups[g.dataset.g]); $('fig').hidden = !Object.keys(groups).length;
    $('all').setAttribute('aria-pressed', showAll); put($('all'), showAll ? 'Hide empty lines' : 'Show empty lines too'); $('undoall').disabled = locked || !Object.keys(S.edits).length;
    ['ad44', 'cash', 'regime', 'age'].forEach(k => $('q-' + k).disabled = locked); $('q-first').disabled = locked; $('note').disabled = off;
    if (document.activeElement !== $('q-first')) $('q-first').value = v.firstFiled;
    // checks
    html($('chk'), v.checks.map(c => '<div class="chk ' + c.level + '"><i>' + { stop: 'Must settle', look: 'Look at this', ok: 'Correct' }[c.level] + '</i><div><h3>' + esc(c.title) + '</h3><p>' + esc(c.text) + '</p></div>' + (c.id.startsWith('hard:') ? '<button class="s" data-settle="' + esc(c.id) + '"' + (locked ? ' disabled' : '') + '>' + (S.settled[c.id] ? 'Open again' : 'Settled with Claude') + '</button>' : '') + '</div>').join(''));
    // draft
    const cf = v.was, has = E.FIELDS.some(f => v.draft[f.key]), diff = cf ? cf.tax - n.tax : 0;
    html($('res'), [['Total income', inr(n.TI)], ['Tax for the year', inr(n.tax)], [n.refund ? 'Refund to you' : 'Still to pay', inr(n.refund || n.payable)]].concat(cf ? [[diff >= 0 ? "Tax less than the CA's return" : "Tax more than the CA's return", inr(Math.abs(diff))]] : []).map(x => '<div><div class="big">' + (has ? esc(x[1]) : '-') + '</div>' + esc(x[0]) + '</div>').join(''));
    const rows = [['Income before deductions', 'gti'], ['Deductions', 'ded'], ['Total income', 'TI'], ['Losses used this year', r => r.set + r.bfSet], ['Tax at slab rates', 'slabTax'], ['Tax on share gains and crypto', 'specialTax'], ['Rebate', 'rebate'], ['Surcharge', 'surcharge'], ['Cess', 'cess'], ['Total tax', 'tax'], ['Interest and fees (estimate)', 'extra'], ['Already paid', 'paid'], ['Balance: refund is shown with a minus', 'balance'], ['F&O loss to next year', r => r.cf.biz], ['Intraday loss to next year', r => r.cf.spec], ['Short-term capital loss to next year', r => r.cf.stcl], ['Long-term capital loss to next year', r => r.cf.ltcl], ['House loss to next year', r => r.cf.hp]];
    const val = (r, k) => typeof k === 'function' ? k(r) : r[k];
    html($('cmp'), rows.map(([t, k]) => '<tr><td>' + esc(t) + '</td><td>' + (cf ? fmt(val(cf, k)) : '-') + '</td><td>' + (has ? fmt(val(n, k)) : '-') + '</td></tr>').join(''));
    put($('dh'), v.fr ? 'Revised draft for your approval' : 'Draft for your approval');
    $('approve').hidden = v.approved; $('approve').disabled = locked || !!v.stops.length || !has; $('unapprove').hidden = !v.approved || !!S.filing;
    put($('apt'), v.approved ? 'You approved this draft on ' + new Date(S.approval.at).toLocaleString('en-IN') + '. Any change to a figure cancels the approval.' : v.stops.length ? v.stops.length + (v.stops.length === 1 ? ' point' : ' points') + ' under Checks must be settled before you can approve.' : S.approval ? 'Something changed after your approval, so it no longer holds. Please check and approve again.' : 'Nothing is filed until you approve.');
    // filing
    $('save').hidden = !downloads; $('save').disabled = $('copy').disabled = !has; put($('sheet'), has ? C.sheet(v, S) : 'The sheet appears when there are figures.');
    $('done').hidden = !!S.filing; $('done').disabled = off || !v.approved; $('undone').hidden = !S.filing; $('ack').disabled = $('ackd').disabled = off || !!S.filing;
    if (S.filing) { $('ack').value = S.filing.ack; $('ackd').value = S.filing.date; put($('donet'), 'Filed on ' + S.filing.date.split('-').reverse().join('-') + '. Figures are locked.'); } else if (/^Filed on/.test($('donet').textContent)) put($('donet'), '');
    // where you are: the next thing to do gets the red ring
    const openQ = v.stops.some(c => c.id === 'ad44' || c.id === 'cash'), at = S.filing ? 5 : v.approved ? 4 : !v.fr ? 0 : openQ || v.stops.some(c => c.id === 'nochange') ? 1 : v.stops.length ? 2 : 3;
    html($('steps'), ['Upload', 'Figures', 'Checks', 'Approve', 'File'].map((t, i) => '<a href="#' + ['papers', 'figures', 'checks', 'draft', 'file-it'][i] + '" class="' + (i < at ? 'done' : i === at ? 'now' : '') + '"' + (i === at ? ' aria-current="step"' : '') + '><span>' + (i < at ? '✓' : '') + '</span>' + t + '</a>').join(''));
    const msg = ["Next: upload the CA's return here.", openQ ? 'Next: answer the question ringed in red.' : 'Next: press Use, or type the correct figure in the Draft column.', 'Next: settle the points marked Must settle.', 'Next: read the draft and approve it.', 'Next: tell Claude "file it".'];
    for (let i = 0; i < 5; i++) { put($('n' + i), i === at && !off ? msg[i] : ''); $('n' + i).hidden = !(i === at && !off); }
    const ring = (id, on) => $(id).classList.toggle('ring', !!on && !off); ring('pick', at === 0); ring('q-ad44', at === 1 && v.stops.some(c => c.id === 'ad44')); ring('q-cash', at === 1 && v.stops.some(c => c.id === 'cash')); ring('approve', at === 3); ring('copy', at === 4);
  }
  function fill() { for (const k of ['ad44', 'cash', 'regime', 'age']) $('q-' + k).value = S.answers[k] || ''; if (document.activeElement !== $('note')) $('note').value = S.note || ''; }

  /* ---- buttons ---- */
  $('file').addEventListener('change', e => { addFiles([...e.target.files]); e.target.value = ''; });
  for (const t of ['dragenter', 'dragover', 'dragleave', 'drop']) $('drop').addEventListener(t, e => { e.preventDefault(); $('drop').classList.toggle('over', t === 'dragenter' || t === 'dragover'); if (t === 'drop' && !$('file').disabled) addFiles([...e.dataTransfer.files]); });
  $('wait').addEventListener('submit', e => { e.preventDefault(); const id = e.target.closest('[data-w]').dataset.w, w = waiting.get(id), i = e.target.querySelector('input'), pw = i.value; if (!pw) return i.focus(); w.lock = false; w.state = 'Opening…'; renderWait(); enqueue(w.file, pw); });
  document.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
    if (d.again) { const w = waiting.get(d.again); enqueue(w.file); } else if (d.drop) { waiting.delete(d.drop); renderWait(); }
    else if (d.read) ask(papers.find(p => p.id === d.read));
    else if (d.del) { if (!confirmDel.has(d.del)) { confirmDel.add(d.del); render(); setTimeout(() => { if (confirmDel.delete(d.del)) render(); }, 6000); } else { confirmDel.delete(d.del); papers = papers.filter(p => p.id !== d.del); write(PAPERS + '/' + d.del, null); render(); } }
    else if (d.use) setFigure(d.use, Number(d.v)); else if (d.undo) change(s => { delete s.edits[d.undo]; }); else if (d.settle) change(s => { if (s.settled[d.settle]) delete s.settled[d.settle]; else s.settled[d.settle] = true; s.approval = null; }); });
  document.addEventListener('change', e => { const t = e.target; if (t.dataset.type) { const p = papers.find(x => x.id === t.dataset.type); savePaper({ ...p, type: t.value }); }
    else if (/^f-/.test(t.id)) { const k = t.id.slice(2), raw = t.value.replace(/[,\s₹]/g, '').replace(/^\((.*)\)$/, '-$1').replace('−', '-'), n = raw === '' ? 0 : Number(raw), neg = E.FIELDS.find(f => f.key === k).kind === 'n' && n < 0;
      if (!Number.isFinite(n) || neg) { t.value = fmt(view.draft[k]); t.setCustomValidity(neg ? 'This figure cannot be below zero.' : 'Type a number.'); t.reportValidity(); setTimeout(() => t.setCustomValidity(''), 50); return; } setFigure(k, n); t.value = fmt(view.draft[k]); } });
  function setFigure(k, n) { change(s => { n = Math.round(n); if (view.fr && n === view.filed[k]) delete s.edits[k]; else s.edits[k] = n; }); }
  for (const k of ['ad44', 'cash', 'regime', 'age']) $('q-' + k).addEventListener('change', e => change(s => { if (e.target.value) s.answers[k] = e.target.value; else delete s.answers[k]; }));
  $('q-first').addEventListener('change', e => change(s => { if (e.target.value) s.answers.firstFiled = e.target.value; else delete s.answers.firstFiled; }));
  let noteT; $('note').addEventListener('input', () => { S.note = $('note').value.slice(0, 5000); clearTimeout(noteT); noteT = setTimeout(() => { saveState(); render(); }, 700); });
  $('note').addEventListener('change', () => { clearTimeout(noteT); saveState(); render(); });
  $('all').addEventListener('click', () => { showAll = !showAll; render(); }); $('undoall').addEventListener('click', () => change(s => { s.edits = {}; }));
  $('approve').addEventListener('click', () => { render(); if (view.stops.length) return; change(s => { s.approval = { print: view.print, at: Date.now(), TI: view.now.TI, tax: view.now.tax }; }); });
  $('unapprove').addEventListener('click', () => change(s => { s.approval = null; }));
  $('copy').addEventListener('click', async () => { try { await navigator.clipboard.writeText(C.sheet(view, S)); put($('filet'), 'Filing sheet copied.'); } catch (e) { put($('filet'), 'Copying was not allowed. Open "See the filing sheet" below.'); } });
  $('save').addEventListener('click', async () => { try { await downloads.save({ filename: 'ITR-3 filing sheet 2026-27.txt', data: '\uFEFF' + C.sheet(view, S) }); put($('filet'), 'Filing sheet saved.'); } catch (e) { put($('filet'), 'The sheet was not saved.'); } });
  $('done').addEventListener('click', () => { const a = $('ack').value.trim(), d = $('ackd').value; if (!/^\d{15}$/.test(a)) return put($('donet'), 'The acknowledgement number has 15 digits.'); if (!d || d > today()) return put($('donet'), 'Give the date it was filed.'); change(s => { s.filing = { ack: a, date: d, at: Date.now() }; }); });
  $('undone').addEventListener('click', () => change(s => { s.filing = null; }));
  $('retry').addEventListener('click', subscribe);

  /* ---- start ---- */
  async function start(old) {
    bar(); render(); if (!window.claude || !claude.use) { mode = 'memory'; bar(); return render(); }
    claude.use('downloads').then(x => { downloads = x; render(); }).catch(() => {}); sampleAsked = claude.use('sample').then(x => { sample = x; }).catch(() => {});
    db = await claude.use('db').catch(() => null); if (db) subscribe(); else { if (old && old.S) { S = { ...blank(), ...old.S }; papers = old.papers || []; fill(); } mode = 'memory'; bar(); render(); }
  }
  const hot = window.claude && claude.hot; if (hot && hot.snapshot) hot.snapshot(() => ({ S, papers: mode === 'memory' ? papers : [] })); if (hot && hot.ready) hot.ready(start); else start((hot && hot.data) || {});
  setInterval(() => { if (!document.hidden) render(); }, 600000);
}
