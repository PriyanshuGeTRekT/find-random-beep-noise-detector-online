// node test/engine.test.js
'use strict';
const assert = require('assert');
const E = require('../js/engine.js'), D = require('../js/demo.js'), V = require('../js/voices.js');
let n = 0;
function test(name, fn) { fn(); n++; console.log('ok  ' + name); }
let seed = 11; const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
function quiet(sec, fs, amp = 0.001) { const x = new Float32Array(Math.round(sec * fs)); for (let i = 0; i < x.length; i++) x[i] = (rnd() * 2 - 1) * amp; return x; }
function tone(x, fs, at, len, hz, amp, end = hz) {
  const m = Math.round(len * fs), o = Math.round(at * fs); let p = 0;
  for (let j = 0; j < m; j++) { p += 2 * Math.PI * (hz + (end - hz) * j / m) / fs; x[o + j] += amp * Math.min(1, j / 60, (m - j) / 60) * Math.sin(p); }
  return x;
}
function matches(found, truth) {
  assert.strictEqual(found.length, truth.length, 'expected ' + truth.length + ', found ' + found.length + ': ' + found.map(b => b.start.toFixed(2) + ' s ' + b.hz.toFixed(0) + ' Hz').join(', '));
  truth.forEach((t, i) => {
    const b = found[i];
    assert(Math.abs(b.start - t.t) < 0.05, 'time ' + b.start + ' for ' + t.t);
    assert(Math.abs(b.hz / t.hz - 1) < 0.02, 'pitch ' + b.hz + ' for ' + t.hz);
    assert(Math.abs(b.length - t.len) < 0.04, 'length ' + b.length + ' for ' + t.len);
  });
}

test('example recording: every beep, right time, pitch within 2 percent, nothing else, at every sensitivity', () => {
  for (let s = 1; s <= 5; s++) matches(E.analyse(D.samples(), D.sampleRate, { sensitivity: s }), D.beeps);
});
test('example recording without its beeps: nothing is caught', () => {
  const x = D.samples().slice(), fs = D.sampleRate;      // silence the beeps, keep the talking, doors, steps and glass
  D.beeps.forEach(b => { if (!D.noises.some(o => b.t + 0.6 > o.t && b.t < o.t + 4.2 && o.say)) x.fill(0, (b.t - 0.02) * fs, (b.t + 0.6) * fs); });
  const got = E.analyse(x, fs).filter(b => !D.beeps.some(t => Math.abs(t.t - b.start) < 0.05));
  assert.strictEqual(got.length, 0);
});
test('spoken lines alone, dry and with echo, are ignored', () => {
  V.names.forEach(name => {
    for (const echo of [0, 0.5]) {
      const v = V.get(name, 48000), x = quiet(v.length / 48000 + 2, 48000);
      for (let i = 0; i < v.length; i++) { x[48000 + i] += v[i] * 0.4; if (echo) for (const d of [900, 2100, 3700, 6100]) x[48000 + i + d] += v[i] * 0.4 * echo * Math.exp(-d / 3000); }
      assert.strictEqual(E.analyse(x, 48000).length, 0, name + ' echo ' + echo);
    }
  });
});
test('beeps from 400 to 6000 Hz, 50 ms to 3.5 s, quiet and loud, at five sample rates', () => {
  for (const fs of [16000, 24000, 44100, 48000, 96000]) for (const hz of [400, 1000, 2048, 3100, 6000]) for (const len of [0.06, 0.15, 0.5, 3.5]) for (const amp of [0.004, 0.05]) {
    matches(E.analyse(tone(quiet(6, fs), fs, 1, len, hz, amp), fs), [{ t: 1, hz, len }]);
  }
});
test('dropped audio blocks inside a beep do not hide it', () => {
  const x = tone(quiet(4, 48000), 48000, 1, 0.4, 980, 0.05), keep = []; for (let i = 0; i < x.length; i++) if (!(i > 48000 && i % 4800 < 150)) keep.push(x[i]);
  const r = E.analyse(Float32Array.from(keep), 48000); assert.strictEqual(r.length, 1); assert(Math.abs(r[0].hz / 980 - 1) < 0.02);
});
test('beep-beep-beep counts as three beeps and one burst', () => {
  const x = quiet(4, 48000); [1, 1.25, 1.5].forEach(t => tone(x, 48000, t, 0.12, 2000, 0.05));
  const r = E.analyse(x, 48000); assert.strictEqual(r.length, 3); assert.strictEqual(E.bursts(r.map(b => b.start)).length, 1);
});
test('a square-wave beep is one beep with its real pitch', () => {
  const x = quiet(3, 48000); [1, 3, 5, 7].forEach(k => tone(x, 48000, 1, 0.2, 800 * k, 0.05 / k));
  matches(E.analyse(x, 48000), [{ t: 1, hz: 800, len: 0.2 }]);
});
test('sliding tones, steady hums, clicks and hiss are ignored', () => {
  const fs = 48000;
  assert.strictEqual(E.analyse(tone(quiet(3, fs), fs, 1, 0.3, 1500, 0.05, 2600), fs).length, 0, 'slide');
  assert.strictEqual(E.analyse(tone(quiet(12, fs), fs, 1, 10, 1000, 0.05), fs).length, 0, 'hum');
  const c = quiet(3, fs); for (let k = 0; k < 8; k++) for (let j = 0; j < 200; j++) c[fs + k * 9000 + j] += (rnd() * 2 - 1) * 0.6 * Math.exp(-j / 40);
  assert.strictEqual(E.analyse(c, fs).length, 0, 'clicks');
  const h = quiet(4, fs); for (let j = fs; j < fs * 2.5; j++) h[j] += (rnd() * 2 - 1) * 0.3;
  assert.strictEqual(E.analyse(h, fs).length, 0, 'hiss');
});
test('muting hides the replay of a clip', () => {
  const got = [], d = new E.Detector({ sampleRate: 48000, onBeep: b => got.push(b) }), x = tone(tone(quiet(6, 48000), 48000, 1, 0.1, 2000, 0.05), 48000, 4, 0.1, 2000, 0.05);
  d.mute(3); d.push(x); d.flush(); assert.strictEqual(got.length, 1); assert(Math.abs(got[0].start - 4) < 0.05);
});
test('rhythm of the example: 9 seconds, next beep on time', () => {
  const t = E.analyse(D.samples(), D.sampleRate).filter(b => b.hz > 2000).map(b => b.start), r = E.rhythm(t.slice(0, 4));
  assert.strictEqual(r.kind, 'steady'); assert(Math.abs(r.period - 9) < 0.03); assert(Math.abs(r.next - t[4]) < 0.1);
});
test('rhythm survives missed beeps, jitter and bursts', () => {
  let r = E.rhythm([0, 40.2, 79.9, 160.1, 200]);                 // the one at 120 was not heard
  assert.strictEqual(r.kind, 'steady'); assert(Math.abs(r.period - 40) < 0.3); assert.strictEqual(r.missed, 1); assert(Math.abs(r.next - 240) < 0.6);
  r = E.rhythm([0, 0.3, 0.6, 3600, 3600.3, 3600.6, 7201, 7201.3]); assert.strictEqual(r.kind, 'steady'); assert(Math.abs(r.period - 3600) < 5);
  assert.strictEqual(E.rhythm([0, 13, 90, 97, 300, 333]).kind, 'loose');
  assert.strictEqual(E.rhythm([5]).kind, 'none'); assert.strictEqual(E.rhythm([5, 45]).kind, 'guess');
});
test('overdue beeps move the countdown on', () => {
  const r = E.rhythm([0, 10, 20]); assert.strictEqual(E.nextAfter(r, 25).at, 30);
  const q = E.nextAfter(r, 33); assert.strictEqual(q.passed, 1); assert(Math.abs(q.at - 40) < 0.01);
});
test('room hunt: warmer, colder, about the same', () => {
  const a = [{ spot: 'Hall', level: -40 }, { spot: 'Hall', level: -38 }, { spot: 'Kitchen', level: -20 }];
  assert.strictEqual(E.warmer(a).verdict, 'warmer'); assert.strictEqual(E.warmer(a).diff, 18);
  assert.strictEqual(E.warmer(a.concat({ spot: 'Bath', level: -45 })).verdict, 'colder');
  assert.strictEqual(E.warmer(a.concat({ spot: 'Oven', level: -19 })).verdict, 'same');
  assert.strictEqual(E.compareSpots(a)[0].spot, 'Kitchen'); assert.strictEqual(E.warmer(a.slice(0, 2)), null);
});
test('spots may have any name', () => {
  const r = E.compareSpots([{ spot: 'constructor', level: -5 }, { spot: '__proto__', level: -9 }, { spot: 'constructor', level: -3 }]);
  assert.deepStrictEqual(r.map(s => [s.spot, s.level, s.count]), [['constructor', -3, 2], ['__proto__', -9, 1]]);
});
test('beeps of 40 ms and 3.9 s are caught, 20 ms and 4.3 s are not', () => {
  const n = len => E.analyse(tone(quiet(7, 48000), 48000, 1, len, 2500, 0.02), 48000).length;
  assert.deepStrictEqual([0.02, 0.04, 3.9, 4.3].map(n), [0, 1, 1, 0]);
});
test('a low scrap of a voice of 0.15 s is ignored, a low beep is not', () => {
  const low = () => tone(quiet(3, 48000), 48000, 1, 0.15, 390, 0.1);
  assert.strictEqual(E.analyse(low(), 48000).length, 1); assert.strictEqual(E.analyse(tone(low(), 48000, 1, 0.15, 215, 0.043), 48000).length, 0);
});
test('files: WAV, CSV and ZIP', () => {
  const w = E.wav(new Float32Array([0, 1, -1]), 48000); assert.strictEqual(w.length, 50); assert.strictEqual(Buffer.from(w).toString('latin1', 0, 4), 'RIFF');
  assert.strictEqual(E.csv([['a', '=1+1', 'x, "y"', -3]]), "\ufeffa,'=1+1,\"x, \"\"y\"\"\",-3\r\n");
  assert.strictEqual(E.crc32(Buffer.from('123456789')), 0xcbf43926);
  const z = Buffer.from(E.zip([{ name: 'a.txt', data: Buffer.from('hi') }])); assert.strictEqual(z.readUInt32LE(0), 0x04034b50); assert.strictEqual(z.readUInt16LE(z.length - 12), 1);
});
console.log(n + ' tests passed');
