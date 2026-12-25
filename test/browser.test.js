// Browser test. Needs playwright-core and Google Chrome:
//   npm i --no-save playwright-core && node test/browser.test.js [folder for screenshots]
// PLAYWRIGHT=/path/to/playwright-core uses a copy from somewhere else.
'use strict';
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path');
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright-core');
const E = require('../js/engine.js'), D = require('../js/demo.js');
const shots = process.argv[2], tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'beepsnare-')), wav = path.join(tmp, 'evening.wav');
fs.writeFileSync(wav, E.wav(D.samples(), D.sampleRate));
const url = require('url').pathToFileURL(path.join(__dirname, '..', 'index.html')).href;
const say = t => console.log('ok  ' + t);

(async () => {
  for (const [name, width, height] of [['wide', 1440, 900], ['phone', 390, 844]]) {
    const b = await chromium.launch({ channel: 'chrome', args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--use-file-for-fake-audio-capture=' + wav, '--autoplay-policy=no-user-gesture-required'] });
    const ctx = await b.newContext({ viewport: { width, height }, acceptDownloads: true, hasTouch: name === 'phone', isMobile: name === 'phone' });
    const p = await ctx.newPage(), errors = [], outside = [];
    p.on('pageerror', e => errors.push(e.message)); p.on('dialog', d => d.accept());
    p.on('request', r => { if (!/^(file|blob|data):/.test(r.url())) outside.push(r.url()); });
    const shot = async (n, fullPage) => { if (shots) { await p.waitForTimeout(350); await p.screenshot({ path: path.join(shots, name + '-' + n + '.png'), fullPage }); } };
    const fits = async w => { const o = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); assert(o <= 0, w + ' is ' + o + ' px too wide'); };
    await p.goto(url);

    // the example is there within seconds, and it continues by itself
    await p.waitForSelector('.card', { timeout: 6000 });
    assert.strictEqual(await p.textContent('#caseTag'), 'Example case');
    assert.strictEqual(await p.locator('.card').count(), 4);
    await p.waitForFunction(() => document.querySelectorAll('.card').length === 5, null, { timeout: 12000 });
    const due = await p.evaluate(() => { const s = BeepSnare.state, r = BeepSnare.rhythm('A'); return [r.kind, r.period]; });
    assert.strictEqual(due[0], 'steady'); assert(Math.abs(due[1] - 9) < 0.05); await fits('example'); await shot('example', true);
    say(name + ': example plays, fifth beep pinned, rhythm ' + due[1].toFixed(2) + ' s');

    // ignore a sound, undo
    const ofB = () => p.evaluate(() => [...document.querySelectorAll('.card .badge')].filter(b => b.textContent === 'B').length);
    assert(await ofB() >= 1); await p.click('#suspects li:nth-child(2) .btn'); assert.strictEqual(await ofB(), 0);
    await p.click('.toast .btn'); assert(await ofB() >= 1); say(name + ': ignore and undo');

    // real microphone path (Chrome plays the example recording into its fake microphone)
    await p.click('#btnStart'); await p.waitForFunction(() => document.body.dataset.mode === 'live');
    await p.waitForTimeout(1200); await shot('waiting', true); assert.strictEqual(await p.locator('.card').count(), 0);
    await p.click('#tabHunt');
    await p.fill('#spotName', 'Landing'); await p.keyboard.press('Enter'); await shot('hunt-empty', true);
    await p.click('#tabBoard');
    await p.waitForFunction(() => document.querySelectorAll('.card').length >= 4, null, { timeout: 50000 });
    await shot('live', true);
    const live = await p.evaluate(() => BeepSnare.state.c.items.map(i => ({ t: i.t / 1000, hz: i.hz, sus: i.sus, spot: i.spot })));
    live.forEach(i => assert([2350, 980].some(h => Math.abs(i.hz / h - 1) < 0.02), 'live pitch ' + i.hz)); assert.strictEqual(live[0].spot, 'Landing');
    say(name + ': microphone catches ' + live.map(i => Math.round(i.hz) + ' Hz').join(', '));

    // the browser put the page to sleep for two minutes: the page says so and the times stay right
    await p.evaluate(() => { BeepSnare.session().t0 -= 120000; }); await p.waitForFunction(() => /interrupted/.test(document.getElementById('banner').textContent));
    assert.strictEqual(await p.evaluate(() => BeepSnare.state.c.breaks.length), 1); assert(await p.evaluate(() => /not listening for 1[12]\d s/.test(BeepSnare.csv()))); say(name + ': interruption is reported');

    // replay while listening must not be caught, clip holds the seconds before
    await p.waitForTimeout(1800); await p.locator('.card .play').first().click(); await p.waitForTimeout(500);
    assert(await p.locator('.card .play.on').count(), 'replay runs'); await p.keyboard.press('p'); await p.waitForTimeout(200);
    await p.locator('.card .tag').first().click(); await p.waitForTimeout(500); await fits('detail'); await shot('detail');
    await p.fill('#dNote', 'Right after the heating came on');
    const [d1] = await Promise.all([p.waitForEvent('download'), p.click('#dWav')]); const w = fs.readFileSync(await d1.path());
    const secs = (w.length - 44) / 2 / w.readUInt32LE(24); assert(secs > 5 && secs < 6, 'clip of ' + secs + ' s');
    const again = E.analyse(Float32Array.from(new Int16Array(w.buffer.slice(w.byteOffset + 44, w.byteOffset + w.length)), v => v / 32768), w.readUInt32LE(24));
    assert(again.some(x => Math.abs(x.start - 4) < 0.15), 'beep sits 4 s into its clip'); say(name + ': clip ' + d1.suggestedFilename() + ' has the beep after 4 s');
    await p.click('#dClose'); await p.click('#btnStart'); await p.waitForFunction(() => document.body.dataset.mode === 'idle');
    await p.evaluate(() => scrollTo(0, 0)); await shot('stopped', true);

    // log, CSV, ZIP
    await p.click('#tabLog'); const inLog = await p.locator('#rows tr:not(.gap)').count(); assert.strictEqual(await p.locator('#rows tr.gap').count(), 1); assert(inLog >= 3); await fits('log'); await shot('log', true);
    await p.click('#btnSave'); await shot('menu'); const [d2] = await Promise.all([p.waitForEvent('download'), p.click('#saveCsv')]);
    const csv = fs.readFileSync(await d2.path(), 'utf8'); assert(csv.includes('Right after the heating came on')); assert.strictEqual(csv.trim().split('\r\n').length, inLog + 2);
    await p.click('#btnSave'); const [d3] = await Promise.all([p.waitForEvent('download'), p.click('#saveZip')]); assert(fs.statSync(await d3.path()).size > 500000); say(name + ': CSV and ZIP');

    // the case is still there after a reload, clips too
    await p.waitForTimeout(400); await p.reload(); await p.waitForSelector('.card'); assert.strictEqual(await p.textContent('#caseTag'), 'My case');
    assert.strictEqual(await p.locator('.card').count(), inLog); await p.waitForTimeout(400); await p.locator('.card .play').first().click(); await p.waitForSelector('.card .play.on'); say(name + ': case and clips survive a reload'); await shot('reloaded', true);

    // delete and undo
    await p.locator('.card .tag').first().click(); await p.click('#dDelete'); assert.strictEqual(await p.locator('.card').count(), inLog - 1);
    await p.keyboard.press('Control+z'); await p.waitForFunction(n => document.querySelectorAll('.card').length === n, inLog); say(name + ': remove and Ctrl+Z');

    // a recording from a file
    await p.setInputFiles('#file', wav); await p.waitForFunction(() => /searched/.test(document.getElementById('lampText').textContent), null, { timeout: 30000 });
    const file = await p.evaluate(() => BeepSnare.state.c.items.map(i => ({ start: i.t / 1000, hz: i.hz })));
    assert.strictEqual(file.length, D.beeps.length); D.beeps.forEach((t, i) => { assert(Math.abs(file[i].start - t.t) < 0.06); assert(Math.abs(file[i].hz / t.hz - 1) < 0.02); }); await p.evaluate(() => scrollTo(0, 0)); await shot('file', true); say(name + ': recording searched, all ' + file.length + ' beeps right');
    await p.click('#btnBack'); assert.strictEqual(await p.locator('.card').count(), inLog);
    await p.setInputFiles('#file', { name: 'x.mp3', mimeType: 'audio/mpeg', buffer: Buffer.from('not audio') }); await p.waitForSelector('.banner.bad', { timeout: 8000 }); await p.evaluate(() => scrollTo(0, 0)); await shot('error'); say(name + ': broken file gives a message');
    // new case, undo
    await p.click('#btnNew'); await shot('empty', true); await p.click('.toast .btn'); await p.waitForFunction(n => document.querySelectorAll('.card').length === n, inLog); say(name + ': new case and undo');
    for (const wd of name === 'phone' ? [360, 768] : [1024, 1920]) { await p.setViewportSize({ width: wd, height: 900 }); await p.evaluate(() => scrollTo(0, 0)); for (const t of ['Hunt', 'Log', 'Board']) { await p.click('#tab' + t); await fits(wd + ' ' + t); } await shot('w' + wd, true); }
    assert.deepStrictEqual(errors, []); assert.deepStrictEqual(outside, []); await b.close();
  }
  // an impatient visitor
  {
    const b = await chromium.launch({ channel: 'chrome', args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--use-file-for-fake-audio-capture=' + wav] });
    const open = async (stored, opt) => { const c = await b.newContext(Object.assign({ viewport: { width: 1440, height: 900 }, timezoneId: 'Asia/Kolkata' }, opt)), p = await c.newPage(); p.errors = []; p.on('pageerror', e => p.errors.push(e.message)); p.on('dialog', d => d.accept()); if (stored) await p.addInitScript(x => { if (!sessionStorage.k) { sessionStorage.k = 1; localStorage.setItem('beepsnare.case', x); } }, stored); await p.goto(url); return p; };
    const names = p => p.evaluate(() => BeepSnare.state.c.spots), count = p => p.locator('.card').count();
    let p = await open(); await p.waitForSelector('.card'); const title = await p.title();
    await p.click('#tabHunt'); for (const n of ['Loft', 'lofd', 'LOFT']) { await p.fill('#spotName', n); await p.keyboard.press('Enter'); }
    assert.deepStrictEqual(await names(p), ['Hallway', 'Loft', 'lofd']);
    await p.locator('#spots .btn', { hasText: 'lofd' }).click(); await p.locator('#spots .btn', { hasText: 'lofd' }).click(); assert.deepStrictEqual(await names(p), ['Hallway', 'Loft']);
    await p.locator('#spots .btn', { hasText: 'Loft' }).click(); await p.click('#tabBoard');
    await p.waitForFunction(() => document.querySelectorAll('.card').length === 5, null, { timeout: 15000 });
    assert.strictEqual(await p.evaluate(() => BeepSnare.state.c.items[4].spot), 'Loft'); assert.strictEqual(await p.title(), title);
    say('stranger: own spot in the example stays, typing mistakes can be removed, the title stays');
    // take out the middle one: the next one is measured from the one before
    await p.evaluate(() => { document.querySelector('.card[data-id="' + BeepSnare.state.c.items[3].id + '"] .tag').click(); }); await p.click('#dDelete');
    assert(/18 s/.test(await p.locator('.card .facts').first().textContent())); await p.keyboard.press('Control+z'); assert(/9\.0 s/.test(await p.locator('.card .facts').first().textContent()));
    while (await count(p)) await p.evaluate(() => { document.querySelector('.card .tag').click(); document.getElementById('dDelete').click(); });
    assert(!/0 beeps/.test(await p.textContent('#suspects'))); say('stranger: gaps follow a removal, a sound without beeps leaves the list');
    // printing hides the dial: the page must go on afterwards
    await p.emulateMedia({ media: 'print' }); await p.waitForTimeout(200); await p.emulateMedia({ media: 'screen' }); const c1 = await p.textContent('#runClock'); await p.waitForTimeout(1300); assert.notStrictEqual(await p.textContent('#runClock'), c1);
    // start listening while a long recording is being searched
    const many = path.join(tmp, 'long.wav'), x = D.samples(), y = new Float32Array(x.length * 15); for (let i = 0; i < 15; i++) y.set(x, i * x.length); fs.writeFileSync(many, E.wav(y, D.sampleRate));
    await p.setInputFiles('#file', many); await p.waitForFunction(() => document.body.dataset.mode === 'file'); await p.click('#btnStart'); await p.waitForFunction(() => document.body.dataset.mode === 'live');
    await p.waitForFunction(() => document.querySelectorAll('.card').length >= 2, null, { timeout: 25000 }); say('stranger: listening works after a stopped search');
    await p.click('#btnStart'); const mine = await count(p);
    // undo while the example plays changes the own case, not the example, and mixes nothing
    await p.locator('.card .tag').first().click(); await p.click('#dDelete'); await p.click('#btnDemo'); await p.waitForTimeout(300); await p.keyboard.press('Control+z');
    assert.strictEqual(await p.textContent('#caseTag'), 'Example case'); await p.waitForFunction(() => document.querySelectorAll('.card').length >= 1, null, { timeout: 9000 });
    await p.click('#btnBack'); assert.strictEqual(await count(p), mine); assert.strictEqual(await p.evaluate(() => BeepSnare.state.c.items.some(i => i.spot === 'Hallway')), false);
    await p.click('#btnNew'); await p.click('#btnDemo'); await p.keyboard.press('Control+z'); await p.click('#btnBack'); assert.strictEqual(await count(p), mine); say('stranger: undo never mixes the example with the own case');
    // a gap in the night has the local date and its place in the order; notes are in the log
    await p.evaluate(() => { const c = BeepSnare.state.c; c.breaks.push({ t: new Date(2026, 0, 2, 1, 30).getTime(), s: 99 }); c.items[0].note = 'after the heating'; }); const csv = (await p.evaluate(() => BeepSnare.csv())).split('\r\n');
    assert(csv[1].startsWith(',2026-01-02,01:30:00,not listening for 99 s')); await p.click('#tabLog'); assert(/after the heating/.test(await p.textContent('#rows'))); assert.deepStrictEqual(p.errors, []); say('stranger: local dates in the CSV, notes in the log'); await p.context().close();

    // damaged and very large stored cases
    for (const bad of ['{}', '{"items":[{}]}', '{"items":[{"t":1}],"suspects":null}', '{{{']) { p = await open(bad); await p.waitForSelector('.card'); assert.strictEqual(await p.textContent('#caseTag'), 'Example case'); assert.deepStrictEqual(p.errors, []); await p.context().close(); }
    const hz = [12351, 980, 15999, 3100], big = { id: 'big', made: 1.78e12, spots: ['W'.repeat(24)], spot: null, next: 5001, noises: 123456, breaks: [], suspects: hz.map((h, k) => ({ id: 'ABCD'[k], hz: h, n: 250 })), items: Array.from({ length: 1000 }, (_, k) => ({ id: 'i' + k, no: 4001 + k, t: 1.78e12 + k * 4e5, hz: hz[k % 4], len: 3.94, level: -101, also: [], sus: 'ABCD'[k % 4], spot: 'W'.repeat(24), note: '', gap: 86399, print: '5'.repeat(768), clip: false })) };
    for (const width of [360, 390, 1440]) {
      p = await open(JSON.stringify(big), { viewport: { width, height: 800 }, isMobile: width < 700, hasTouch: width < 700 }); await p.waitForSelector('.card'); await p.waitForTimeout(300);
      for (const t of ['Hunt', 'Log', 'Board']) { await p.click('#tab' + t); assert(await p.evaluate(w => document.documentElement.scrollWidth <= w, width), width + ' ' + t); }
      assert(await p.evaluate(() => [...document.querySelectorAll('.card')].every(n => { const r = document.createRange(); r.selectNodeContents(n.querySelector('.pitch')); return r.getBoundingClientRect().right < n.querySelector('.play').getBoundingClientRect().left + 3; })), width + ': pitch and play button overlap');
      assert.deepStrictEqual(p.errors, []); await p.context().close();
    }
    say('stranger: damaged storage, 1,000 beeps and five-digit pitches'); await b.close();
  }
  // microphone refused
  const b = await chromium.launch({ channel: 'chrome', args: ['--deny-permission-prompts'] }), p = await b.newPage(); await p.goto(url); await p.click('#btnStart'); await p.waitForSelector('.banner.bad'); if (shots) await p.screenshot({ path: path.join(shots, 'denied.png') }); await b.close(); say('blocked microphone gives a message');
  fs.rmSync(tmp, { recursive: true }); console.log('browser tests passed');
})().catch(e => { console.error(e); process.exit(1); });
