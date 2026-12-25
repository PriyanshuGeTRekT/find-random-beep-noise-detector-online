/* BeepSnare engine: finds short, pure tones in a stream of samples.
   No dependencies. Works in the browser (window.BeepEngine) and in Node. MIT License. */
(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make();
  else root.BeepEngine = make();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ---------- Fourier transform ---------- */
  function FFT(n) {
    this.n = n;
    this.re = new Float32Array(n);
    this.im = new Float32Array(n);
    this.cos = new Float32Array(n / 2);
    this.sin = new Float32Array(n / 2);
    this.rev = new Uint32Array(n);
    var bits = Math.log2(n) | 0, i, j, b;
    for (i = 0; i < n / 2; i++) {
      this.cos[i] = Math.cos(2 * Math.PI * i / n);
      this.sin[i] = Math.sin(2 * Math.PI * i / n);
    }
    for (i = 0; i < n; i++) {
      for (j = 0, b = 0; b < bits; b++) if (i & (1 << b)) j |= 1 << (bits - 1 - b);
      this.rev[i] = j;
    }
  }
  FFT.prototype.run = function (input) {
    var n = this.n, re = this.re, im = this.im, rev = this.rev, C = this.cos, S = this.sin;
    for (var i = 0; i < n; i++) { re[rev[i]] = input[i]; im[i] = 0; }
    for (var size = 2; size <= n; size *= 2) {
      var half = size / 2, step = n / size;
      for (var s = 0; s < n; s += size) {
        for (var k = 0, t = 0; k < half; k++, t += step) {
          var a = s + k, b = a + half;
          var xr = re[b] * C[t] + im[b] * S[t], xi = im[b] * C[t] - re[b] * S[t];
          re[b] = re[a] - xr; im[b] = im[a] - xi;
          re[a] += xr; im[a] += xi;
        }
      }
    }
  };

  function median(a) {
    if (!a.length) return NaN;
    var s = Array.prototype.slice.call(a).sort(function (x, y) { return x - y; }), m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  }

  /* ---------- sensitivity: 1 = only clear beeps, 5 = faint ones too ---------- */
  var LEVELS = {
    1: { snr: 30, tone: 20, conc: 0.80, alone: 0.90, minLevel: -52, name: 'Only loud beeps' },
    2: { snr: 25, tone: 17, conc: 0.72, alone: 0.85, minLevel: -62, name: 'Clear beeps' },
    3: { snr: 21, tone: 15, conc: 0.64, alone: 0.80, minLevel: -72, name: 'Normal' },
    4: { snr: 18, tone: 13, conc: 0.56, alone: 0.75, minLevel: -82, name: 'Quiet beeps too' },
    5: { snr: 15, tone: 11, conc: 0.48, alone: 0.70, minLevel: -95, name: 'Very faint beeps too' }
  };

  /* ---------- the detector ----------
     push(samples) as they arrive. Calls back:
       onFrame({t, db})    one spectrum, dB per bin, about every 11 ms
       onBeep({start, length, hz, level, tones, clarity})   times in seconds since the first sample */
  function Detector(opt) {
    opt = opt || {};
    var fs = this.fs = opt.sampleRate || 48000;
    var n = this.n = fs >= 64000 ? 4096 : fs >= 32000 ? 2048 : fs >= 16000 ? 1024 : 512;
    this.hop = fs < 22000 ? Math.round(n / 6) : n / 4;
    this.dt = this.hop / fs;
    this.binHz = fs / n;
    this.minHz = opt.minHz || 350;
    this.maxHz = Math.min(opt.maxHz || 16000, fs * 0.46);
    this.minLen = opt.minLen || 0.04;
    this.maxLen = opt.maxLen || 4;
    this.onBeep = opt.onBeep || function () {};
    this.onFrame = opt.onFrame || null;
    this.setSensitivity(opt.sensitivity || 3);
    this.fft = new FFT(n);
    this.win = new Float32Array(n);
    for (var i = 0; i < n; i++) this.win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / n);
    this.buf = new Float32Array(n);
    this.tmp = new Float32Array(n);
    this.fill = 0;
    this.total = 0;                       // samples received
    this.bins = n / 2;
    this.db = new Float32Array(this.bins);
    this.pow = new Float32Array(this.bins);
    this.floor = null;
    this.hist = [];                       // the last few spectra, to look back at an onset
    this.frames = 0;
    this.tracks = [];
    this.pending = [];
    this.muteUntil = -1;
  }
  Detector.prototype.setSensitivity = function (s) {
    this.sens = Math.max(1, Math.min(5, Math.round(s)));
    this.th = LEVELS[this.sens];
  };
  /** Do not report anything that starts before this time (used while a clip is replayed). */
  Detector.prototype.mute = function (untilSec) { this.muteUntil = Math.max(this.muteUntil, untilSec); };

  Detector.prototype.push = function (x) {
    var n = this.n, hop = this.hop, i = 0;
    while (i < x.length) {
      var take = Math.min(n - this.fill, x.length - i);
      this.buf.set(x.subarray(i, i + take), this.fill);
      this.fill += take; i += take; this.total += take;
      if (this.fill === n) {
        this._frame((this.total - n / 2) / this.fs);
        this.buf.copyWithin(0, hop);
        this.fill = n - hop;
      }
    }
  };
  /** Call at the end of a recording: closes what is still open. */
  Detector.prototype.flush = function () {
    this.push(new Float32Array(this.n * 4));
    var self = this;
    this.tracks.splice(0).forEach(function (t) { self._close(t); });
    this._release(Infinity);
  };

  Detector.prototype._frame = function (t) {
    var n = this.n, B = this.bins, i, k, db = new Float32Array(B), pow = this.pow, w = this.win, tmp = this.tmp;
    for (i = 0; i < n; i++) tmp[i] = this.buf[i] * w[i];
    this.fft.run(tmp);
    var re = this.fft.re, im = this.fft.im, g = 4 / n; // a sine of amplitude A reads A
    for (k = 0; k < B; k++) {
      var p = (re[k] * re[k] + im[k] * im[k]) * g * g + 1e-14;
      pow[k] = p;
      db[k] = 10 * Math.log10(p);
    }
    this.db = db;
    if (this.onFrame) this.onFrame({ t: t, db: db });

    // background level per bin: creeps up slowly, drops fast, so steady hums and hiss disappear
    if (!this.floor) {
      this.floor = new Float32Array(B);
      for (k = 0; k < B; k++) {
        var a = Math.max(0, k - 6), z = Math.min(B - 1, k + 6), sum = 0;
        for (i = a; i <= z; i++) sum += db[i];
        this.floor[k] = Math.max(-110, sum / (z - a + 1));
      }
    }
    var F = this.floor, warm = this.frames * this.dt < 0.6 ? 4 : 1;
    var up = 6 * this.dt * warm, down = 24 * this.dt * warm;
    this.frames++;

    var th = this.th, lo = Math.max(3, Math.floor(this.minHz / this.binHz)), hi = Math.min(B - 4, Math.ceil(this.maxHz / this.binHz));
    var peaks = [];
    for (k = lo; k <= hi; k++) {
      var d = db[k];
      if (d > db[k - 1] && d >= db[k + 1] && d - F[k] >= th.snr && d >= th.minLevel) {
        // stands out from its neighbours?
        var span = Math.max(10, Math.round(k * 0.07)), near = 0, c = 0;
        for (i = Math.max(1, k - span); i <= Math.min(B - 1, k + span); i++) if (Math.abs(i - k) > 3) { near += pow[i]; c++; }
        if (d - 10 * Math.log10(near / c) < th.tone) continue;
        var l = db[k - 1], r = db[k + 1], off = 0.5 * (l - r) / (l - 2 * d + r);
        peaks.push({ k: k, f: (k + off) * this.binHz, l: d - 0.25 * (l - r) * off });
      }
    }
    peaks.sort(function (p, q) { return q.l - p.l; });
    if (peaks.length > 10) peaks.length = 10;
    for (i = 0; i < peaks.length; i++) { peaks[i].conc = this._concentration(peaks[i].k); peaks[i].alone = this.alone; }

    // follow each tone from frame to frame
    var used = [], self = this;
    this.tracks.slice().forEach(function (tr) {
      var best = null, bd = 1e9;
      peaks.forEach(function (p) {
        var dist = Math.abs(p.f - tr.f);
        if (used.indexOf(p) < 0 && dist < Math.max(1.3 * self.binHz, tr.f * 0.02) && dist < bd) { best = p; bd = dist; }
      });
      if (best) {
        used.push(best);
        tr.miss = 0;
        self._append(tr, t, best);
      } else {
        tr.miss++;
        tr.pts.push({ t: t, f: tr.f, l: self._levelAt(db, tr.f), miss: true });
        if (tr.miss >= 4) { self.tracks.splice(self.tracks.indexOf(tr), 1); self._close(tr); }
      }
    });
    peaks.forEach(function (p) { if (used.indexOf(p) < 0) self._start(t, p); });
    this._release(t);

    for (k = 0; k < B; k++) {
      var diff = db[k] - F[k];
      F[k] += diff > 0 ? Math.min(diff, up) : Math.max(diff, -down);
      if (F[k] < -110) F[k] = -110;
    }
    this.hist.push({ t: t, db: db });
    if (this.hist.length > 6) this.hist.shift();
  };

  // share of the unusual energy around a peak (half to nearly double its pitch) that belongs to the peak itself
  Detector.prototype._concentration = function (k) {
    var a = Math.max(2, Math.floor(k / 1.85)), z = Math.min(this.bins - 1, Math.ceil(k * 1.85));
    var pk = 0, rest = 0, F = this.floor, db = this.db, pow = this.pow;
    for (var i = a; i <= z; i++) {
      if (Math.abs(i - k) <= 3) pk += pow[i];
      else if (db[i] > F[i] + 14) rest += pow[i];
    }
    // company: everything else that sounds from 80 Hz up, except the peak's own overtones. A voice always brings some.
    var low = 0, from = Math.max(1, Math.floor(80 / this.binHz)), to = Math.min(this.bins - 1, Math.ceil(k * 2.6));
    for (i = from; i <= to; i++) {
      var m = Math.max(1, Math.round(i / k));
      if (Math.abs(i - m * k) > 3 + m && db[i] > F[i] + 14) low += pow[i];
    }
    this.alone = pk / (pk + low);
    return pk / (pk + rest);
  };
  Detector.prototype._levelAt = function (db, f) {
    var k = Math.round(f / this.binHz), m = -200;
    for (var i = k - 1; i <= k + 1; i++) if (db[i] > m) m = db[i];
    return m;
  };
  Detector.prototype._start = function (t, p) {
    var tr = { f: p.f, miss: 0, pts: [], peak: p.l, dip: null }, self = this;
    this.hist.slice(-4).forEach(function (h) { tr.pts.push({ t: h.t, f: p.f, l: self._levelAt(h.db, p.f), miss: true }); });
    tr.pts.push({ t: t, f: p.f, l: p.l, conc: p.conc, alone: p.alone });
    this.tracks.push(tr);
  };
  Detector.prototype._append = function (tr, t, p) {
    // a clear dip followed by a rise means: this is the next beep
    if (p.l < tr.peak - 12) {
      if (!tr.dip || p.l < tr.dip.l) tr.dip = { l: p.l, i: tr.pts.length };
    }
    if (tr.dip && p.l > tr.dip.l + 9) {
      var tail = tr.pts.splice(tr.dip.i);
      this.tracks.splice(this.tracks.indexOf(tr), 1);
      this._close(tr);
      var nt = { f: p.f, miss: 0, pts: tail, peak: p.l, dip: null };
      nt.pts.push({ t: t, f: p.f, l: p.l, conc: p.conc, alone: p.alone });
      this.tracks.push(nt);
      return;
    }
    tr.pts.push({ t: t, f: p.f, l: p.l, conc: p.conc, alone: p.alone });
    if (p.l > tr.peak) tr.peak = p.l;
    tr.f = tr.f * 0.7 + p.f * 0.3;
  };

  // measure one finished tone and decide whether it is a beep
  Detector.prototype._close = function (tr) {
    var pts = tr.pts, real = pts.filter(function (p) { return !p.miss; });
    if (real.length < 3) return;
    var top = real.map(function (p) { return p.l; }).sort(function (a, b) { return b - a; });
    var level = top[Math.min(top.length - 1, Math.floor(top.length * 0.2))], cut = level - 6, i;
    var iMax = 0;
    for (i = 0; i < pts.length; i++) if (pts[i].l > pts[iMax].l) iMax = i;
    var a = iMax, z = iMax;
    while (a > 0 && pts[a - 1].l >= cut) a--;
    while (z < pts.length - 1 && (pts[z + 1].l >= cut || (z + 2 < pts.length && pts[z + 2].l >= cut))) z++;
    function cross(p, q) { return p.t + (q.t - p.t) * (cut - p.l) / (q.l - p.l || 1); }
    var t0 = a > 0 ? cross(pts[a - 1], pts[a]) : pts[a].t, t1 = z < pts.length - 1 ? cross(pts[z], pts[z + 1]) : pts[z].t;
    var len = t1 - t0, core = pts.slice(a, z + 1).filter(function (p) { return !p.miss; });
    if (core.length < 3 || len < this.minLen * 0.9) return;      // the soft edges of a 40 ms beep read a little short
    if (len > this.maxLen) { this.steady = { hz: tr.f, t: t1 }; return; }

    var fs = core.map(function (p) { return p.f; }), hz = median(fs), dev = 0, alone = median(core.map(function (p) { return p.alone; }));
    // a longer, very clean tone may have a few bad moments (a dropped audio block), so leave out the worst quarter
    if (fs.length >= 12 && alone > 0.97) fs = fs.sort(function (p, q) { return Math.abs(p - hz) - Math.abs(q - hz); }).slice(0, Math.ceil(fs.length * 0.75));
    fs.forEach(function (f) { dev += (f - hz) * (f - hz); });
    dev = Math.sqrt(dev / fs.length) / hz;
    var spread = (Math.max.apply(0, fs) - Math.min.apply(0, fs)) / hz;
    var grain = this.binHz / hz;                                  // low tones are measured less finely
    var clarity = median(core.map(function (p) { return p.conc; }));
    // how fast does it start: time from 14 dB below to 3 dB below the level
    var r0 = a, r1 = a;
    while (r0 > 0 && pts[r0].l > level - 14) r0--;
    while (r1 < z && pts[r1].l < level - 3) r1++;
    var rise = pts[r1].t - pts[r0].t;
    // level at the end compared with the start: a struck glass dies away, a beep does not
    var h = core.length >> 1, fade = core[0].l > core[core.length - 1].l + 3 && median(core.slice(0, h + 1).map(function (p) { return p.l; })) - median(core.slice(h).map(function (p) { return p.l; })) > 2;

    var th = this.th, short = len < 0.07;
    var ok = dev < 0.0045 + 0.03 * grain && spread < 0.016 + 0.12 * grain &&
      clarity >= th.conc + (short ? 0.08 : 0) &&
      !(hz < 700 && len < 0.2 && alone < 0.95) &&                              // short and low: usually a scrap of a voice
      (alone >= th.alone || (hz > 1400 && clarity >= 0.93 && dev < 0.003)) &&   // the second half: a beep while somebody talks
      rise < 0.075 && !(short && core.length < 4);
    this.pending.push({ ok: ok, start: t0, end: t1, length: len, hz: hz, level: level, clarity: clarity, alone: alone, fade: fade, dev: dev, rise: rise });
  };

  // tones that sound together are one event
  Detector.prototype._release = function (now) {
    var self = this;
    for (;;) {
      if (!this.pending.length) return;
      this.pending.sort(function (p, q) { return p.start - q.start; });
      var first = this.pending[0], end = first.end;
      if (now - end < 0.09) return;
      var open = this.tracks.some(function (tr) { return tr.pts[0].t < end && tr.pts[tr.pts.length - 1].t - tr.pts[0].t < 1.2 * self.maxLen; });
      if (open && now - end < 1) return;
      var group = this.pending.filter(function (p) {
        return Math.min(p.end, end) - Math.max(p.start, first.start) > 0.5 * Math.min(p.length, first.length);
      });
      this.pending = this.pending.filter(function (p) { return group.indexOf(p) < 0; });
      this._judge(group);
    }
  };
  Detector.prototype._judge = function (group) {
    group.sort(function (p, q) { return q.level - p.level; });
    var main = group[0], i;
    if (!main.ok) return;
    // the lowest tone that the strongest one is a multiple of is the real pitch
    var base = main;
    group.forEach(function (g) {
      var m = main.hz / g.hz, r = Math.round(m);
      if (g !== main && r >= 2 && r <= 8 && Math.abs(m - r) < 0.02 * r && g.level > main.level - 26 && g.hz < base.hz) base = g;
    });
    var other = [];
    for (i = 0; i < group.length; i++) {
      var g = group[i], m = g.hz / base.hz;
      if (g === base || g.level < main.level - 24) continue;
      if (Math.abs(m - Math.round(m)) < 0.02 * Math.max(1, m) && m > 1.5) continue;
      if (!g.ok && g.level < main.level - 12) continue;
      other.push(g);
    }
    if (other.length >= 2) return;                 // chord, voice or struck glass
    if (other.length === 1 && main.fade) return;   // struck metal or glass
    if (main.start < this.muteUntil) return;
    this.onBeep({
      start: main.start, length: main.length, hz: base.hz, level: main.level, clarity: main.clarity,
      tones: other.map(function (g) { return g.hz; })
    });
  };

  /** Analyse a whole recording at once. */
  function analyse(samples, sampleRate, opt) {
    var out = [], o = { sampleRate: sampleRate, onBeep: function (b) { out.push(b); } };
    for (var k in (opt || {})) o[k] = opt[k];
    var d = new Detector(o);
    d.push(samples); d.flush();
    return out.sort(function (a, b) { return a.start - b.start; });
  }

  /* ---------- the same sound again? ---------- */
  function samePitch(a, b, tol) { return Math.abs(Math.log(a / b)) < Math.log(1 + (tol || 0.025)); }
  function findSuspect(suspects, hz) {
    var best = null, bd = 1;
    suspects.forEach(function (s) {
      var d = Math.abs(Math.log(hz / s.hz));
      if (samePitch(hz, s.hz) && d < bd) { best = s; bd = d; }
    });
    return best;
  }

  /* ---------- rhythm ----------
     times in seconds. Beeps less than 1.6 s apart count as one burst (beep-beep-beep). */
  function bursts(times, join) {
    var out = [], last = -1e12;
    times.slice().sort(function (a, b) { return a - b; }).forEach(function (t) {
      if (t - last > (join || 1.6)) out.push(t);
      last = t;
    });
    return out;
  }
  /** kind: 'none' (0-1), 'guess' (one gap), 'steady', 'loose' (no steady rhythm) */
  function rhythm(times) {
    var all = bursts(times), t = all.slice(-14), n = t.length, i;
    if (n < 2) return { kind: 'none', count: all.length };
    var gaps = [];
    for (i = 1; i < n; i++) gaps.push(t[i] - t[i - 1]);
    var info = { count: all.length, min: Math.min.apply(0, gaps), max: Math.max.apply(0, gaps), typical: median(gaps) };
    if (n === 2) return Object.assign(info, { kind: 'guess', period: gaps[0], next: t[1] + gaps[0], spread: gaps[0] * 0.1, missed: 0 });
    var best = null;
    gaps.forEach(function (g) {
      for (var div = 1; div <= 4; div++) {
        var p = g / div;
        if (p < 1.6) continue;
        var tol = Math.max(0.3, p * 0.06), good = 0, whole = 0, steps = 0;
        gaps.forEach(function (q) {
          var m = Math.max(1, Math.round(q / p));
          if (Math.abs(q - m * p) <= tol * Math.sqrt(m)) { good++; if (m === 1) whole++; }
          steps += m;
        });
        // most gaps must fit, and not only by leaving out many beeps
        var share = good / gaps.length, filled = gaps.length / steps;
        if (share < 0.75 || filled < 0.5 || !whole) continue;
        var score = share + filled * 0.6;
        if (!best || score > best.score + 1e-9) best = { p: p, score: score, tol: tol };
      }
    });
    if (!best) return Object.assign(info, { kind: 'loose' });
    // straight line through the beeps that fit
    var P = best.p, ix = [0], pts;
    for (i = 1; i < n; i++) ix.push(ix[i - 1] + Math.max(1, Math.round((t[i] - t[i - 1]) / P)));
    pts = t.map(function (v, j) { return { x: ix[j], y: v }; });
    var fit = line(pts), res = pts.map(function (q) { return Math.abs(q.y - fit.a - fit.b * q.x); });
    var keep = pts.filter(function (q, j) { return res[j] <= best.tol * 1.5; });
    if (keep.length >= 3) { fit = line(keep); pts = keep; }
    var sd = Math.sqrt(pts.reduce(function (s, q) { var e = q.y - fit.a - fit.b * q.x; return s + e * e; }, 0) / pts.length);
    var lastX = ix[n - 1];
    return Object.assign(info, {
      kind: 'steady', period: fit.b, next: fit.a + fit.b * (lastX + 1), spread: Math.max(0.1, 2 * sd),
      missed: lastX - (n - 1)
    });
  }
  function line(p) {
    var n = p.length, mx = 0, my = 0, sxy = 0, sxx = 0;
    p.forEach(function (q) { mx += q.x / n; my += q.y / n; });
    p.forEach(function (q) { sxy += (q.x - mx) * (q.y - my); sxx += (q.x - mx) * (q.x - mx); });
    var b = sxy / sxx;
    return { a: my - b * mx, b: b };
  }
  /** The next expected time after `now`, and how many expected beeps have been passed over. */
  function nextAfter(r, now) {
    if (!r || !r.period) return null;
    var grace = Math.max(0.6, Math.min(r.period * 0.25, r.spread + 0.5)), late = 0, n = r.next;
    if (now > n + grace) { late = Math.ceil((now - grace - n) / r.period); n += late * r.period; }
    return { at: n, passed: late };
  }

  /* ---------- room hunt ----------
     entries: [{spot, level}] in the order they were caught. Loudness per spot = the loudest catch there. */
  function compareSpots(entries) {
    var map = Object.create(null), order = [];
    entries.forEach(function (e) {
      if (!e.spot) return;
      var s = map[e.spot];
      if (!s) { s = map[e.spot] = { spot: e.spot, level: -999, count: 0 }; order.push(s); }
      s.count++;
      if (e.level > s.level) s.level = e.level;
    });
    return order.sort(function (a, b) { return b.level - a.level; });
  }
  /** Compare the newest catch with the last one from a different spot. */
  function warmer(entries) {
    var list = entries.filter(function (e) { return e.spot; }), n = list.length;
    if (n < 2) return null;
    var cur = list[n - 1], prev = null;
    for (var i = n - 2; i >= 0; i--) if (list[i].spot !== cur.spot) { prev = list[i]; break; }
    if (!prev) return null;
    var spots = compareSpots(list), a = spots.filter(function (s) { return s.spot === cur.spot; })[0], b = spots.filter(function (s) { return s.spot === prev.spot; })[0];
    var diff = a.level - b.level;
    return { spot: cur.spot, from: prev.spot, diff: diff, verdict: diff >= 3 ? 'warmer' : diff <= -3 ? 'colder' : 'same' };
  }

  /* ---------- names for pitches ---------- */
  function noteName(hz) {
    var m = Math.round(69 + 12 * Math.log2(hz / 440));
    return ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'][((m % 12) + 12) % 12] + (Math.floor(m / 12) - 1);
  }

  /* ---------- files ---------- */
  function wav(samples, sampleRate) {
    var n = samples.length, b = new ArrayBuffer(44 + n * 2), v = new DataView(b), i;
    function s(o, t) { for (var j = 0; j < t.length; j++) v.setUint8(o + j, t.charCodeAt(j)); }
    s(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); s(8, 'WAVEfmt ');
    v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, sampleRate, true); v.setUint32(28, sampleRate * 2, true);
    v.setUint16(32, 2, true); v.setUint16(34, 16, true); s(36, 'data'); v.setUint32(40, n * 2, true);
    var ints = samples instanceof Int16Array;
    for (i = 0; i < n; i++) v.setInt16(44 + i * 2, ints ? samples[i] : Math.max(-1, Math.min(1, samples[i])) * 32767, true);
    return new Uint8Array(b);
  }
  function csv(rows) {
    return '\ufeff' + rows.map(function (r) {
      return r.map(function (c) {
        c = c === null || c === undefined ? '' : c;
        if (typeof c === 'number') return String(c);
        c = String(c);
        if (/^[=+\-@\t\r]/.test(c)) c = "'" + c;     // a spreadsheet must not run typed text as a formula
        return /[",\n\r;]/.test(c) ? '"' + c.replace(/"/g, '""') + '"' : c;
      }).join(',');
    }).join('\r\n') + '\r\n';
  }
  var crcTable = null;
  function crc32(d) {
    if (!crcTable) {
      crcTable = new Uint32Array(256);
      for (var i = 0; i < 256; i++) { var c = i; for (var k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crcTable[i] = c >>> 0; }
    }
    var r = 0xffffffff;
    for (var j = 0; j < d.length; j++) r = crcTable[(r ^ d[j]) & 255] ^ (r >>> 8);
    return (r ^ 0xffffffff) >>> 0;
  }
  /** files: [{name, data: Uint8Array}] -> an uncompressed zip */
  function zip(files) {
    var parts = [], dir = [], pos = 0, enc = new TextEncoder();
    files.forEach(function (f) {
      var name = enc.encode(f.name), crc = crc32(f.data), h = new DataView(new ArrayBuffer(30)), c = new DataView(new ArrayBuffer(46));
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(12, 0x21, true);
      h.setUint32(14, crc, true); h.setUint32(18, f.data.length, true); h.setUint32(22, f.data.length, true); h.setUint16(26, name.length, true);
      c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(14, 0x21, true);
      c.setUint32(16, crc, true); c.setUint32(20, f.data.length, true); c.setUint32(24, f.data.length, true); c.setUint16(28, name.length, true); c.setUint32(42, pos, true);
      parts.push(new Uint8Array(h.buffer), name, f.data);
      dir.push(new Uint8Array(c.buffer), name);
      pos += 30 + name.length + f.data.length;
    });
    var size = dir.reduce(function (s, d) { return s + d.length; }, 0), e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, size, true); e.setUint32(16, pos, true);
    parts = parts.concat(dir, new Uint8Array(e.buffer));
    var out = new Uint8Array(pos + size + 22), o = 0;
    parts.forEach(function (p) { out.set(p, o); o += p.length; });
    return out;
  }

  return {
    FFT: FFT, Detector: Detector, LEVELS: LEVELS, analyse: analyse, samePitch: samePitch, findSuspect: findSuspect,
    bursts: bursts, rhythm: rhythm, nextAfter: nextAfter, compareSpots: compareSpots, warmer: warmer,
    noteName: noteName, wav: wav, csv: csv, crc32: crc32, zip: zip, median: median
  };
});
