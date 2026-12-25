/* BeepSnare drawing: scope, countdown dial, sound prints, strings. MIT License. */
(function () {
  'use strict';
  var E = window.BeepEngine, V = window.BeepView = {};
  var LO = 250, HI = 11000, ROWS = 240;
  V.LO = LO; V.HI = HI;

  function fit(c) {
    var r = c.getBoundingClientRect(), d = Math.min(3, window.devicePixelRatio || 1), w = Math.max(1, Math.round(r.width * d)), h = Math.max(1, Math.round(r.height * d));
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    var g = c.getContext('2d'); g.setTransform(d, 0, 0, d, 0, 0);
    return { g: g, w: r.width, h: r.height, d: d };
  }
  V.fit = fit;
  function yOf(hz, h) { return h * (1 - Math.log(hz / LO) / Math.log(HI / LO)); }
  V.yOf = yOf;

  // black-green sonar colours, 256 steps
  var LUT = (function () {
    var stops = [[0, 3, 10, 7], [0.18, 5, 24, 17], [0.42, 10, 74, 50], [0.66, 34, 160, 101], [0.85, 112, 240, 168], [1, 236, 255, 236]], out = new Uint32Array(256);
    for (var i = 0; i < 256; i++) {
      var v = i / 255, k = 1; while (k < stops.length - 1 && v > stops[k][0]) k++;
      var a = stops[k - 1], b = stops[k], f = (v - a[0]) / (b[0] - a[0]);
      out[i] = (255 << 24 | Math.round(a[3] + (b[3] - a[3]) * f) << 16 | Math.round(a[2] + (b[2] - a[2]) * f) << 8 | Math.round(a[1] + (b[1] - a[1]) * f)) >>> 0;
    }
    return out;
  })();
  V.LUT = LUT;

  function rowMap(binHz, rows) {
    var m = [];
    for (var y = 0; y < rows; y++) {
      var f1 = LO * Math.pow(HI / LO, (rows - y - 1) / rows), f2 = LO * Math.pow(HI / LO, (rows - y) / rows);
      m.push([f1 / binHz, f2 / binHz]);
    }
    return m;
  }
  function sample(db, a, b) {      // loudest value between two (fractional) bins
    if (b - a < 1) { var k = (a + b) / 2, i = k | 0, f = k - i; return db[i] * (1 - f) + (db[i + 1] === undefined ? db[i] : db[i + 1]) * f; }
    var m = -200; for (var j = Math.round(a); j <= Math.round(b); j++) if (db[j] > m) m = db[j];
    return m;
  }

  /* ---------- the moving sound picture ---------- */
  function Scope(canvas) {
    this.c = canvas; this.secs = 16;
    this.ring = document.createElement('canvas'); this.ring.height = ROWS;
    this.reset(48000, 512 / 48000, 23.4);
  }
  V.Scope = Scope;
  Scope.prototype.reset = function (fs, dt, binHz) {
    this.dt = dt; this.cols = Math.ceil(26 / dt); this.ring.width = this.cols; this.count = 0; this.lastT = 0;
    this.g = this.ring.getContext('2d', { willReadFrequently: false });
    this.g.fillStyle = '#030a07'; this.g.fillRect(0, 0, this.cols, ROWS);
    this.img = this.g.createImageData(1, ROWS); this.px = new Uint32Array(this.img.data.buffer);
    this.map = rowMap(binHz, ROWS); this.marks = []; this.noises = []; this.lastSay = 0; this.avg = -80;
  };
  Scope.prototype.add = function (t, db, floor) {
    var map = this.map, px = this.px, avg = this.avg, s = 0;
    for (var y = 0; y < ROWS; y++) {
      var a = map[y][0], b = map[y][1], v = b < db.length ? sample(db, a, b) : -200;
      var f = floor ? floor[Math.min(floor.length - 1, Math.round((a + b) / 2))] : -90;
      s += f;
      var q = (v - (0.65 * f + 0.35 * avg) - 5) / 46;
      px[y] = LUT[q <= 0 ? 0 : q >= 1 ? 255 : (q * 255) | 0];
    }
    this.avg = Math.max(-100, avg * 0.98 + 0.02 * s / ROWS);
    this.g.putImageData(this.img, this.count % this.cols, 0);
    this.count++; this.lastT = t;
  };
  Scope.prototype.draw = function (now, running) {
    var o = fit(this.c), g = o.g, w = o.w, h = o.h, foot = 18, H = h - foot, secs = this.secs = w < 520 ? 8 : w < 900 ? 12 : 16;
    g.fillStyle = '#030a07'; g.fillRect(0, 0, w, h);
    var tR = now, pps = w / secs, have = Math.min(this.count, this.cols);
    if (have) {
      g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
      var newest = this.count % this.cols, cw = this.dt * pps;
      // the ring is drawn as one or two pieces, newest column at its right place in time
      var xr = w - (tR - this.lastT) * pps, first = have - newest;
      g.drawImage(this.ring, 0, 0, newest || 0.001, ROWS, xr - newest * cw, 0, newest * cw, H);
      if (first > 0) g.drawImage(this.ring, this.cols - Math.min(first, this.cols - newest), 0, Math.min(first, this.cols - newest), ROWS, xr - newest * cw - Math.min(first, this.cols - newest) * cw, 0, Math.min(first, this.cols - newest) * cw + 0.6, H);
    }
    // pitch lines
    g.font = '11px "Courier Prime",monospace'; g.textBaseline = 'middle';
    [500, 1000, 2000, 4000, 8000].forEach(function (f) {
      var y = yOf(f, H);
      g.strokeStyle = 'rgba(120,230,170,.10)'; g.lineWidth = 1; g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke();
      var lab = f < 1000 ? f + ' Hz' : f / 1000 + ' kHz'; g.fillStyle = 'rgba(3,10,7,.72)'; g.fillRect(4, y - 14, g.measureText(lab).width + 8, 13); g.fillStyle = 'rgba(175,235,200,.9)'; g.textAlign = 'left'; g.fillText(lab, 8, y - 7);
    });
    // seconds
    g.fillStyle = '#06120d'; g.fillRect(0, H, w, foot);
    g.textAlign = 'center'; g.fillStyle = 'rgba(180,220,200,.9)';
    var step = secs > 9 ? 2 : 1;
    for (var s = step; s < secs; s += step) { var x = w - s * pps; g.fillRect(x, H, 1, 4); if (x > 34) g.fillText('-' + s + ' s', x, H + 11); }
    // other noises: a quiet grey note
    var self0 = this;
    g.font = '11px "Courier Prime",monospace';
    this.noises.forEach(function (n) {
      var x1 = w - (tR - n.start) * pps, x2 = w - (tR - n.end) * pps;
      if (x2 < -80 || x1 > w) return;
      var age = tR - n.end; if (age < 0) return;
      g.globalAlpha = Math.min(1, age * 3) * 0.75; g.strokeStyle = g.fillStyle = '#9db5a8'; g.lineWidth = 1.2;
      g.beginPath(); g.moveTo(x1, H - 9); g.lineTo(x1, H - 5); g.lineTo(x2, H - 5); g.lineTo(x2, H - 9); g.stroke();
      if (n.say === undefined) { n.say = !self0.lastSay || n.start - self0.lastSay > 80 / pps; if (n.say) self0.lastSay = n.end; }
      if (n.say) { g.textAlign = 'center'; g.fillStyle = 'rgba(3,10,7,.75)'; g.fillRect((x1 + x2) / 2 - 38, H - 25, 76, 14); g.fillStyle = '#cfe0d6'; g.fillText('not a beep', (x1 + x2) / 2, H - 17); }
      g.globalAlpha = 1;
    });
    // caught beeps: amber corners and an evidence number
    var self = this;
    this.marks.forEach(function (m) {
      var x1 = w - (tR - m.start) * pps, x2 = w - (tR - m.start - m.len) * pps;
      if (x2 < -60 || x1 > w + 10) return;
      var y = yOf(m.hz, H), pad = 7, pop = running ? Math.max(0, 1 - (tR - m.caught) / 0.5) : 0, a = x1 - pad - pop * 26, b = x2 + pad + pop * 26, u = y - 15 - pop * 26, d = y + 15 + pop * 26, L = 8;
      g.strokeStyle = m.dim ? '#7d8f85' : '#ffc053'; g.lineWidth = 2; g.shadowColor = '#ff9d00'; g.shadowBlur = m.dim ? 0 : 7 + pop * 14;
      g.beginPath();
      g.moveTo(a, u + L); g.lineTo(a, u); g.lineTo(a + L, u); g.moveTo(b - L, u); g.lineTo(b, u); g.lineTo(b, u + L);
      g.moveTo(b, d - L); g.lineTo(b, d); g.lineTo(b - L, d); g.moveTo(a + L, d); g.lineTo(a, d); g.lineTo(a, d - L); g.stroke();
      g.shadowBlur = 0;
      var txt = m.label; g.font = '700 12px "Courier Prime",monospace'; var tw = g.measureText(txt).width + 12, tx = Math.min(w - tw - 2, Math.max(2, (a + b) / 2 - tw / 2)), ty = u - 21; if (ty < 2) ty = d + 5;
      g.fillStyle = m.dim ? '#7d8f85' : '#f0b04a'; g.fillRect(tx, ty, tw, 17); g.fillStyle = '#1a1006'; g.textAlign = 'center'; g.fillText(txt, tx + tw / 2, ty + 9.5);
      m.x = (a + b) / 2; m.y = d;
    });
    // the live edge
    if (running) {
      var gr = g.createLinearGradient(w - 90, 0, w, 0); gr.addColorStop(0, 'rgba(88,240,160,0)'); gr.addColorStop(1, 'rgba(88,240,160,.16)');
      g.fillStyle = gr; g.fillRect(w - 90, 0, 90, H); g.fillStyle = '#8dffc4'; g.fillRect(w - 2, 0, 2, H);
    }
    this.marks = this.marks.filter(function (m) { return tR - m.start < 27; });
    this.noises = this.noises.filter(function (m) { return tR - m.end < 27; });
    self.H = H;
  };

  /* ---------- countdown dial ----------
     d: {left, period, spread, state:'wait|run|now|off', kind, blips:[seconds ago]} */
  V.dial = function (canvas, d, clock) {
    var o = fit(canvas), g = o.g, w = o.w, h = o.h, cx = w / 2, cy = h / 2, R = Math.min(w, h) / 2 - 12, i, a;
    if (R < 6) return;                        // hidden, for example on the printed page
    g.clearRect(0, 0, w, h);
    var bg = g.createRadialGradient(cx, cy, 4, cx, cy, R); bg.addColorStop(0, '#0d2a1f'); bg.addColorStop(1, '#06130e');
    g.fillStyle = bg; g.beginPath(); g.arc(cx, cy, R, 0, 7); g.fill();
    var on = d.state === 'run' || d.state === 'now', part = on && d.period ? 1 - Math.max(0, Math.min(1, d.left / d.period)) : 0;
    var hand = d.state === 'wait' ? clock * 1.1 % (2 * Math.PI) : part * 2 * Math.PI;
    if (d.state !== 'off') {
      // glowing trail behind the hand
      for (i = 0; i < 40; i++) {
        g.fillStyle = 'rgba(88,240,160,' + (0.20 * Math.pow(1 - i / 40, 1.8)).toFixed(3) + ')';
        g.beginPath(); g.moveTo(cx, cy); a = hand - Math.PI / 2; g.arc(cx, cy, R - 1, a - (i + 1) * 0.034, a - i * 0.034 + 0.002); g.fill();
      }
    }
    g.lineWidth = 1; g.strokeStyle = 'rgba(100,220,160,.20)';
    [0.72, 0.99].forEach(function (k) { g.beginPath(); g.arc(cx, cy, R * k, 0, 7); g.stroke(); });
    for (i = 0; i < 60; i++) {
      a = i * Math.PI / 30 - Math.PI / 2; var big = i % 5 === 0;
      g.strokeStyle = big ? 'rgba(150,240,190,.7)' : 'rgba(120,210,160,.32)'; g.lineWidth = big ? 2 : 1;
      g.beginPath(); g.moveTo(cx + Math.cos(a) * (R + 9), cy + Math.sin(a) * (R + 9)); g.lineTo(cx + Math.cos(a) * (R + (big ? 2 : 5)), cy + Math.sin(a) * (R + (big ? 2 : 5))); g.stroke();
    }
    if (on && d.period) {
      // window in which the beep is expected, at the top
      var win = Math.min(0.9, Math.max(0.05, d.spread / d.period * 2 * Math.PI));
      g.strokeStyle = d.state === 'now' ? '#ffd27a' : '#f0a92e'; g.lineWidth = 7; g.shadowColor = '#ff9d00'; g.shadowBlur = d.state === 'now' ? 22 : 9;
      g.beginPath(); g.arc(cx, cy, R - 5, -Math.PI / 2 - win, -Math.PI / 2 + win); g.stroke(); g.shadowBlur = 0;
    }
    if (d.state !== 'off') {
      a = hand - Math.PI / 2; g.strokeStyle = '#a8ffd2'; g.lineWidth = 2; g.shadowColor = '#58f0a0'; g.shadowBlur = 10;
      g.beginPath(); g.moveTo(cx + Math.cos(a) * R * 0.72, cy + Math.sin(a) * R * 0.72); g.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R); g.stroke(); g.shadowBlur = 0;
    }
  };

  /* ---------- sound print ----------
     one ring per moment of the beep; the bulges show which pitches were in it. Text of digits 0-9: rings x 64. */
  V.PRINT = 64;
  V.makePrint = function (frames, start, len, level, binHz) {
    var rings = Math.max(7, Math.min(15, Math.round(6 + len * 22))), out = '', n = V.PRINT;
    for (var r = 0; r < rings; r++) {
      var t = start - 0.012 + (len + 0.024) * r / (rings - 1), best = null;
      frames.forEach(function (f) { if (!best || Math.abs(f.t - t) < Math.abs(best.t - t)) best = f; });
      for (var i = 0; i < n; i++) {
        var f1 = 300 * Math.pow(36, i / n) / binHz, f2 = 300 * Math.pow(36, (i + 1) / n) / binHz;
        var v = best && f2 < best.db.length ? (sample(best.db, f1, f2) - level + 34) / 34 : 0;
        out += Math.max(0, Math.min(9, Math.round(v * 9)));
      }
    }
    return out;
  };
  V.drawPrint = function (canvas, print, ink, grow) {
    var o = fit(canvas), g = o.g, w = o.w, h = o.h, n = V.PRINT, rings = print.length / n | 0, cx = w / 2, cy = h * 0.5;
    g.clearRect(0, 0, w, h); if (!rings) return;
    var RY = h * 0.45, RX = h * 0.36, gap = 1 / (rings + 0.4), N = 160, K = [0.12, 0.35, 0.7, 1, 0.7, 0.35, 0.12];
    g.strokeStyle = ink; g.lineCap = 'round'; g.lineJoin = 'round';
    g.save(); g.translate(cx, cy); g.rotate(-0.22);
    for (var r = 0; r < rings; r++) {
      var k = 1 - (r + 0.15) * gap, show = grow === undefined ? 1 : Math.max(0, Math.min(1, grow * 2 - (1 - k)));
      if (!show) continue;
      var soft = [];
      for (var j = 0; j < n; j++) { var m = 0; for (var q = -3; q <= 3; q++) m = Math.max(m, (+print[r * n + Math.max(0, Math.min(n - 1, j + q))]) / 9 * K[q + 3]); soft.push(m); }
      var pts = [], vs = [];
      for (var i = 0; i <= N; i++) {
        var u = i / N, b = (u < 0.5 ? u * 2 : 2 - u * 2) * (n - 1), f = b | 0, w0 = b - f, v = soft[f] * (1 - w0) + soft[Math.min(n - 1, f + 1)] * w0;
        // pitch runs from the bottom (low) up both sides to the top (high)
        var a = Math.PI / 2 + u * 2 * Math.PI, bump = v * gap * 1.55, wave = 0.012 * Math.sin(a * 2 + r * 0.55) + 0.010 * Math.sin(a * 5 - r * 0.9), up = Math.sin(a) < 0 ? 1.06 : 0.98;
        pts.push([Math.cos(a) * RX * (k + bump + wave), Math.sin(a) * RY * (k + bump * 0.8 + wave) * up]); vs.push(v);
      }
      for (i = 0; i < Math.floor(N * show); i++) {
        if ((i * 7 + r * 47) % 83 === 0) continue;       // the small breaks of a real print
        g.lineWidth = RY * gap * (0.36 + vs[i] * 0.42) * 0.9; g.beginPath(); g.moveTo(pts[i][0], pts[i][1]); g.lineTo(pts[i + 1][0], pts[i + 1][1]); g.stroke();
      }
    }
    g.restore();
  };

  /* ---------- picture of one clip ---------- */
  V.clipPicture = function (int16, fs, level) {
    var n = fs >= 32000 ? 2048 : 1024, hop = Math.max(1, Math.round(n / 5)), cols = Math.max(1, Math.floor((int16.length - n) / hop)), fft = new E.FFT(n), buf = new Float32Array(n), db = new Float32Array(n / 2), rows = 200, map = rowMap(fs / n, rows);
    var c = document.createElement('canvas'); c.width = cols; c.height = rows;
    var g = c.getContext('2d'), img = g.createImageData(cols, rows), px = new Uint32Array(img.data.buffer), all = new Float32Array(cols * rows), top = -200;
    for (var x = 0; x < cols; x++) {
      for (var i = 0; i < n; i++) buf[i] = int16[x * hop + i] / 32768 * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / n));
      fft.run(buf);
      for (i = 0; i < n / 2; i++) db[i] = 10 * Math.log10((fft.re[i] * fft.re[i] + fft.im[i] * fft.im[i]) * 16 / n / n + 1e-14);
      for (var y = 0; y < rows; y++) { var v = map[y][1] < n / 2 ? sample(db, map[y][0], map[y][1]) : -200; all[y * cols + x] = v; if (v > top) top = v; }
    }
    for (i = 0; i < all.length; i++) { var q = (all[i] - Math.min(level === undefined ? top : level, top) + 34) / 38; px[i] = LUT[q <= 0 ? 0 : q >= 1 ? 255 : (q * 255) | 0]; }
    g.putImageData(img, 0, 0);
    return c;
  };
})();
