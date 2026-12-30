// Drives the real page in a browser and presses every button. Run: node tests/page.test.js <folder for fixtures and pictures>
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path'), { execFileSync } = require('child_process'), a = require('assert');
const APP = path.join(__dirname, '../app'), OUT = process.argv[2] || require('os').tmpdir(), { sample } = require('./sample.js'), XLSX = require('../app/lib/xlsx.full.min.js');
const j = sample(); j.ITR.ITR3.PartA_GEN1.PersonalInfo.PAN = 'ABCPD1234E'; j.ITR.ITR3.PartA_GEN1.PersonalInfo.Address = { MobileNo: 9811234567 };
const w = (n, d) => (fs.writeFileSync(path.join(OUT, n), d), path.join(OUT, n));
const files = { json: w('filed-return.json', JSON.stringify(j)), badjson: w('damaged.json', '{'), itr2: w('itr2.json', '{"ITR":{"ITR2":{}}}'), csv: w('beta-pnl.csv', 'Symbol,Realised P&L\nNIFTY,-1000\nBANKNIFTY,400\n'), exe: w('thing.exe', 'x'), txt: w('note.txt', 'Interest certificate PAN ABCPD1234E savings interest 12000 <img src=x onerror=window.bad=1>') };
const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Client PAN', 'ABCPD1234E'], [], ['Symbol', 'Realized P&L'], ['NIFTY CE', -500000], ['NIFTY PE', 80000]]), 'FO'); files.xlsx = w('alpha-pnl.xlsx', XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }));
execFileSync('python3', ['-c', `
import sys
from reportlab.pdfgen import canvas
from pypdf import PdfReader,PdfWriter
o=sys.argv[1]
c=canvas.Canvas(o+'/form26as.pdf');c.drawString(50,800,'Form 26AS  PAN ABCPD1234E  Assessment year 2026-27');c.drawString(50,780,'Total TDS deposited');c.drawString(400,780,'3,20,000');c.save()
c=canvas.Canvas(o+'/scan.pdf');c.rect(50,50,200,200,fill=1);c.save()
w=PdfWriter();w.append(PdfReader(o+'/form26as.pdf'));w.encrypt('secret1');w.write(o+'/locked.pdf')`, OUT]);
const mime = { '.html': 'text/html', '.js': 'text/javascript' };
const srv = http.createServer((q, r) => { const f = path.join(APP, q.url === '/' ? 'index.html' : q.url.split('?')[0]); fs.readFile(f, (e, d) => { r.writeHead(e ? 404 : 200, { 'content-type': mime[path.extname(f)] || 'application/octet-stream' }); r.end(d); }); });
// a stand-in for the Claude app: a store that outlives a reload, a fake Claude, and downloads
function stub(opt) {
  const K = 'store', load = () => JSON.parse(localStorage[K] || '{}'), subs = []; const snap = (id, d) => ({ id, exists: d !== undefined, metadata: { fromCache: false }, data: () => d }); window.prompts = []; window.saved = []; window.writes = 0;
  const fire = () => subs.forEach(f => f()), put = (p, d) => { const s = load(); if (d === undefined) delete s[p]; else s[p] = JSON.parse(JSON.stringify(d)); localStorage[K] = JSON.stringify(s); window.writes++; setTimeout(fire, 5); };
  const db = { doc: p => ({ set: async d => { if (window.failWrite) throw { code: 'x' }; await new Promise(r => setTimeout(r, 15)); put(p, d); }, delete: async () => put(p), onSnapshot(cb, err) { if (window.dbDown) { setTimeout(() => err({ code: 'x' }), 20); return () => {}; } const f = () => cb(snap(p, load()[p])); subs.push(f); setTimeout(f, 30); return () => subs.splice(subs.indexOf(f), 1); } }),
    collection: p => ({ onSnapshot(cb) { const f = () => { const s = load(); cb({ metadata: { fromCache: false }, docs: Object.keys(s).filter(k => k.startsWith(p + '/')).map(k => snap(k.split('/').pop(), s[k])) }); }; subs.push(f); setTimeout(f, 30); return () => subs.splice(subs.indexOf(f), 1); } }) };
  const sample = async () => ({}); sample.json = async p => { window.prompts.push(p); await new Promise(r => setTimeout(r, 60)); if (window.refuse) throw { code: 'not_granted' };
    if (/alpha/.test(p)) return { type: 'broker', source: 'Alpha <b>Broking</b>', figures: { foProfit: -420000, foExpenses: 90000 }, lines: { foProfit: 'net total <img src=x onerror=window.bad=1>' }, notes: ['<script>window.bad=1</script>'] };
    if (/beta/.test(p)) return { type: 'broker', source: 'Beta', figures: { foProfit: -600 }, lines: {} }; if (/26AS/.test(p)) return { type: '26as', source: 'Department', figures: { tds: 320000 }, lines: { tds: 'Total TDS deposited 3,20,000' } }; return { type: 'bank', source: 'Bank', figures: { savInt: 12000 }, lines: {} }; };
  window.claude = { use: async n => ({ db: opt.nodb ? null : db, sample, downloads: { save: async f => { window.saved.push(f); } } })[n] ?? null };
}
(async () => {
  await new Promise(r => srv.listen(0, r)); const url = 'http://localhost:' + srv.address().port + '/', br = await chromium.launch(); let n = 0; const ok = (c, m) => { n++; a.ok(c, m); };
  for (const [name, o] of [['laptop', { viewport: { width: 1280, height: 860 }, colorScheme: 'light' }], ['phone', { viewport: { width: 375, height: 800 }, hasTouch: true, isMobile: true, colorScheme: 'dark' }]]) {
    const cx = await br.newContext({ ...o, permissions: ['clipboard-read', 'clipboard-write'] }), p = await cx.newPage(), errs = []; p.setDefaultTimeout(8000);
    p.on('pageerror', e => errs.push(String(e))); p.on('console', m => m.type() === 'error' && !/fonts\.g|ERR_|Failed to load/.test(m.text()) && errs.push(m.text())); await p.route(/googleapis|gstatic/, r => r.abort());
    await p.clock.install({ time: new Date('2026-12-29T10:00:00') }); await p.clock.resume(); await p.addInitScript(stub, {}); await p.goto(url);
    const T = s => p.locator(s).innerText(), up = (...f) => p.setInputFiles('#file', f), until = (s, t) => p.locator(s).filter({ hasText: t }).first().waitFor(), val = k => p.inputValue('#f-' + k), wide = async m => ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'page is too wide: ' + m);
    await p.waitForFunction(() => document.getElementById('bar').hidden); ok(await T('#days') === '2'); ok(await p.locator('#pick.ring').count() === 1); ok(await p.isDisabled('#approve')); await wide('empty'); await p.screenshot({ path: OUT + '/' + name + '-1.png' });
    // wrong files are refused in plain words
    await up(files.badjson, files.itr2, files.exe, OUT + '/scan.pdf'); await until('#wait', 'photo or scan'); const wt = await T('#wait'); ok(/damaged or locked/.test(wt) && /not ITR-3/.test(wt) && /cannot be read here/.test(wt));
    await p.click('[data-again] >> nth=0'); await until('#wait', 'damaged or locked'); while (await p.locator('[data-drop]').count()) await p.click('[data-drop] >> nth=0'); ok((await T('#wait')) === '');
    // the filed return
    await up(files.json); await until('#list', 'read exactly'); ok(await val('foProfit') === '-4,00,000' && await val('foExpenses') === '50,000'); ok(await p.locator('#q-ad44.ring').count() === 1); ok(/same as the CA/.test(await T('#chk')));
    // papers read by (stand-in) Claude
    await up(files.xlsx, files.csv, files.txt, OUT + '/form26as.pdf', OUT + '/locked.pdf'); await until('#wait', 'Type its password'); await p.fill('.pw input', 'wrong'); await p.click('.pw button'); await until('#wait', 'did not open'); await p.fill('.pw input', 'secret1'); await p.click('.pw button');
    await p.waitForFunction(() => window.prompts.length === 5); await p.waitForFunction(() => !/is reading/.test(document.getElementById('list').innerText));
    const pr = await p.evaluate(() => window.prompts); ok(pr.every(x => !/ABCPD1234E/.test(x)), 'PAN reached Claude'); ok(/net total = -420000, sum of all profits and losses ignoring sign \(turnover\) = 580000/.test(pr[0]), pr[0].slice(-600)); ok(/net total = -600/.test(pr[1])); ok(/Total TDS deposited +3,20,000/.test(pr[3]) && /3,20,000/.test(pr[4]));
    ok(!(await p.evaluate(() => localStorage.store)).match(/ABCPD1234E|9811234567|secret1/), 'a private number was saved'); ok(!await p.evaluate(() => window.bad), 'text from a paper ran as code');
    ok(/-4,20,600/.test(await T('#r-foProfit')) && /added/.test(await T('#r-foProfit')) && /Alpha <b>Broking/.test(await T('#r-foProfit')));
    // figures
    await p.click('[data-use=foProfit]'); ok(await val('foProfit') === '-4,20,600'); await p.click('[data-use=tds]'); await p.click('[data-use=foExpenses]'); ok(await val('tds') === '3,20,000'); await p.click('[data-undo=tds]'); ok(await val('tds') === '3,00,000'); await p.click('[data-use=tds]');
    await p.fill('#f-fdInt', '2,10,000'); await p.press('#f-fdInt', 'Tab'); ok(await val('fdInt') === '2,10,000'); await p.fill('#f-fdInt', 'abc'); await p.press('#f-fdInt', 'Tab'); ok(await val('fdInt') === '2,10,000'); await p.fill('#f-tds', '-5'); await p.press('#f-tds', 'Tab'); ok(await val('tds') === '3,20,000');
    ok(await p.isHidden('#r-vda')); await p.click('#all'); ok(await p.isVisible('#r-vda')); await p.fill('#f-foTurnover', '20000000'); await p.press('#f-foTurnover', 'Tab'); await until('#chk', 'Turnover is above ₹1 crore'); await p.click('#all'); ok(await p.isHidden('#r-vda'));
    await p.fill('#note', 'F&O charges were not claimed'); await p.press('#note', 'Tab');
    // answers and checks
    ok(await p.isDisabled('#approve')); await p.selectOption('#q-cash', 'yes'); await p.selectOption('#q-ad44', 'yes'); await until('#chk', 'An audit may be needed'); await p.click('[data-settle]'); ok(!await p.isDisabled('#approve')); await p.click('[data-settle]'); ok(await p.isDisabled('#approve')); await p.selectOption('#q-ad44', 'no');
    await p.selectOption('#q-regime', 'old'); await until('#chk', 'regime cannot be changed now'); ok(await p.isDisabled('#approve')); await p.selectOption('#q-regime', ''); await p.selectOption('#q-age', '60to79'); await p.selectOption('#q-age', ''); await p.fill('#f-foProfit', '(90,00,000)'); await p.press('#f-foProfit', 'Tab'); ok(await val('foProfit') === '-90,00,000'); await p.fill('#q-first', '2026-09-05'); await until('#chk', 'will lapse'); await p.fill('#q-first', '2026-08-29'); await p.click('[data-use=foProfit]');
    ok(await p.locator('#approve.ring').count() === 1); await wide('full'); await p.screenshot({ path: OUT + '/' + name + '-2.png', fullPage: true });
    // approval, and its cancelling
    await p.click('#approve'); await until('#apt', 'You approved'); ok(await p.locator('#copy.ring').count() === 1); await p.click('#unapprove'); await until('#apt', 'Nothing is filed'); await p.click('#approve'); await p.fill('#f-fdInt', '210001'); await p.press('#f-fdInt', 'Tab'); await until('#apt', 'no longer holds'); ok(await p.isDisabled('#done')); await p.click('#approve');
    await p.click('#copy'); await until('#filet', 'copied'); const sh = await p.evaluate(() => navigator.clipboard.readText()); ok(/<< CHANGED/.test(sh) && /F&O charges were not claimed/.test(sh) && !/NOT APPROVED/.test(sh)); await p.click('#save'); await until('#filet', 'saved'); ok((await p.evaluate(() => window.saved[0].data)).length > 500); await p.click('#file-it summary'); ok(await p.isVisible('#sheet'));
    // reload: everything comes back
    await p.waitForTimeout(150); await p.reload(); await until('#apt', 'You approved'); ok(await val('foProfit') === '-4,20,600' && await p.inputValue('#note') === 'F&O charges were not claimed' && await p.inputValue('#q-cash') === 'yes');
    // filing record locks the figures
    await p.click('#done'); await until('#donet', '15 digits'); await p.fill('#ack', '123456789012345'); await p.click('#done'); await until('#donet', 'Give the date'); await p.fill('#ackd', '2026-12-30'); await p.click('#done'); await until('#donet', 'Give the date'); await p.fill('#ackd', '2026-12-29'); await p.click('#done'); await until('#donet', 'Filed on 29-12-2026'); ok(await p.isDisabled('#f-fdInt') && await p.isDisabled('#file')); await p.click('#undone'); ok(!await p.isDisabled('#f-fdInt'));
    // read again, refusal, change of kind, remove, undo all
    await p.evaluate(() => { window.refuse = 1; }); await p.click('[data-read] >> nth=0'); await until('#list', 'choose Allow'); ok(/no longer holds|must be settled|You approved/.test(await T('#apt'))); await p.evaluate(() => { window.refuse = 0; }); await p.click('[data-read] >> nth=0'); await p.waitForFunction(() => !/choose Allow|is reading/.test(document.getElementById('list').innerText));
    await p.selectOption('[data-type]:not([disabled]) >> nth=0', 'other'); await p.waitForFunction(() => !/4,20,600|4,20,000/.test(document.querySelector('#r-foProfit').cells[2].innerText)); const c0 = await p.locator('[data-del]').count(); await p.click('[data-del] >> nth=1'); ok(await p.locator('[data-del]').count() === c0); await p.click('[data-del]:has-text("Yes, remove")'); ok(await p.locator('[data-del]').count() === c0 - 1);
    await p.click('#undoall'); ok(await val('foProfit') === '-4,00,000'); for (const h of ['papers', 'figures', 'checks', 'draft', 'file-it']) { await p.click('#steps a[href="#' + h + '"]'); ok(await p.evaluate(() => location.hash) === '#' + h); }
    await p.evaluate(() => { window.failWrite = 1; }); await p.fill('#f-fdInt', '5'); await p.press('#f-fdInt', 'Tab'); await until('#bart', 'could not be saved');
    // the other theme, and small targets
    for (const t of ['dark', 'light']) { await p.evaluate(t => { document.documentElement.dataset.theme = t; }, t); await p.screenshot({ path: `${OUT}/${name}-${t}.png` }); }
    // store unreachable, then back; and no store at all
    await p.addInitScript(() => { if (!sessionStorage.up) window.dbDown = 1; }); await p.reload(); await until('#bart', 'could not be opened'); ok(await p.isDisabled('#file')); await p.evaluate(() => { window.dbDown = 0; }); await p.click('#retry'); await p.waitForFunction(() => document.getElementById('bar').hidden); ok(await val('hpIncome') === '84,000');
    const q = await cx.newPage(); q.on('pageerror', e => errs.push(String(e))); await q.route(/googleapis|gstatic/, r => r.abort()); await q.addInitScript(stub, { nodb: 1 }); await q.goto(url); await q.locator('#bart', { hasText: 'Nothing is being saved' }).waitFor(); await q.setInputFiles('#file', files.json); await q.locator('#list', { hasText: 'read exactly' }).waitFor();
    // the date moves on: fee stage and closed stage
    for (const [d, t, c] of [['2027-01-05', 'with a fee', 'late revision fee'], ['2027-04-02', 'days left', 'last date has passed']]) { const z = await br.newContext(o), y = await z.newPage(); await y.route(/googleapis|gstatic/, r => r.abort()); await y.clock.install({ time: new Date(d + 'T10:00:00') }); await y.clock.resume(); await y.addInitScript(stub, {}); await y.goto(url); await y.waitForFunction(() => document.getElementById('bar').hidden); await y.setInputFiles('#file', files.json); await y.locator('#chk', { hasText: c }).waitFor(); ok((await y.locator('#dayt').innerText()).includes(t)); await z.close(); }
    ok(errs.length === 0, errs.join('\n')); await cx.close(); console.log(name + ': all passed');
  }
  console.log(n + ' browser checks passed'); await br.close(); srv.close();
})().catch(e => { console.error(e); process.exit(1); });
