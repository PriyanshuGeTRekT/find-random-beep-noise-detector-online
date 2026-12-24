/* The example recording: a made-up evening in a made-up flat, built from code so it is the same every time.
   Beeps, doors, steps and a clinking glass are calculated here. The short spoken lines are computer voices (see js/voices.js).
   MIT License. */
(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make(require('./voices.js'));
  else root.BeepDemo = make(root.BeepVoices);
})(typeof self !== 'undefined' ? self : this, function (VOICES) {
  'use strict';
  var FS = 24000, LENGTH = 63;

  // what is really in the recording: the tests compare the catches with this list
  var BEEPS = [
    { t: 4.0, hz: 2350, len: 0.12, amp: 0.016 },
    { t: 13.0, hz: 2350, len: 0.12, amp: 0.018 },
    { t: 17.6, hz: 980, len: 0.30, amp: 0.020 },
    { t: 22.0, hz: 2350, len: 0.12, amp: 0.017 },
    { t: 31.0, hz: 2350, len: 0.12, amp: 0.042 },
    { t: 40.0, hz: 2350, len: 0.12, amp: 0.045 },
    { t: 46.7, hz: 980, len: 0.30, amp: 0.015 },
    { t: 49.0, hz: 2350, len: 0.12, amp: 0.130 },
    { t: 58.0, hz: 2350, len: 0.12, amp: 0.142 }
  ];
  // things that are not beeps
  var NOISES = [
    { t: 6.2, what: 'talking', say: 'a1' }, { t: 7.9, what: 'talking', say: 'a2' }, { t: 9.1, what: 'talking', say: 'a3' },
    { t: 15.2, what: 'door slam', door: 0.55 },
    { t: 19.6, what: 'glass', glass: 0.10 },
    { t: 24.2, what: 'steps', steps: 5 },
    { t: 28.2, what: 'talking', say: 'b1' }, { t: 33.4, what: 'talking', say: 'b2' },
    { t: 36.6, what: 'door slam', door: 0.7 },
    { t: 42.4, what: 'steps', steps: 5 },
    { t: 51.2, what: 'talking', say: 'c1' }, { t: 53.4, what: 'talking', say: 'c2' },
    { t: 60.2, what: 'door slam', door: 0.4 }
  ];
  // where the phone was: used by the room hunt example
  var SPOTS = [{ t: 0, spot: 'Hallway' }, { t: 27, spot: 'Living room' }, { t: 45, spot: 'Kitchen' }];

  function rng(seed) { return function () { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }; }

  function build() {
    var x = new Float32Array(FS * LENGTH), n = x.length, r = rng(7), i, low = 0, mid = 0;
    // quiet room: soft hiss, a rumble and the hum of a fridge
    for (i = 0; i < n; i++) {
      var w = r() * 2 - 1;
      low += 0.02 * (w - low); mid += 0.25 * (w - mid);
      x[i] = low * 0.012 + mid * 0.0022 + w * 0.0006 + 0.0016 * Math.sin(2 * Math.PI * 100 * i / FS) + 0.0007 * Math.sin(2 * Math.PI * 200 * i / FS + 1);
    }
    function add(at, y, gain) { var o = Math.round(at * FS); for (var j = 0; j < y.length && o + j < n; j++) if (o + j >= 0) x[o + j] += y[j] * gain; }
    // a small room answers with a few quick echoes
    function room(y, amount) {
      var out = new Float32Array(y.length + FS * 0.25 | 0), taps = [[0.011, 0.34], [0.019, 0.25], [0.031, 0.17], [0.047, 0.11], [0.071, 0.06], [0.103, 0.03]];
      out.set(y);
      taps.forEach(function (t) { var d = Math.round(t[0] * FS); for (var j = 0; j < y.length; j++) out[j + d] += y[j] * t[1] * amount; });
      return out;
    }
    BEEPS.forEach(function (b) {
      var m = Math.round(b.len * FS), y = new Float32Array(m);
      for (var j = 0; j < m; j++) {
        var e = Math.min(1, j / 60, (m - j) / 60), p = 2 * Math.PI * b.hz * j / FS;
        y[j] = e * (Math.sin(p) + 0.10 * Math.sin(3 * p) + 0.04 * Math.sin(2 * p));
      }
      add(b.t, room(y, 0.5), b.amp);
    });
    NOISES.forEach(function (o) {
      var y, j, m, k;
      if (o.door) {
        m = FS * 0.7 | 0; y = new Float32Array(m); var a = 0, c = 0;
        for (j = 0; j < m; j++) {
          var t = j / FS, q = r() * 2 - 1; a += 0.09 * (q - a); c += 0.5 * (q - c);
          y[j] = a * 2.4 * Math.exp(-t * 11) + c * 0.8 * Math.exp(-t * 60) + 0.55 * Math.sin(2 * Math.PI * (74 - 18 * t) * t) * Math.exp(-t * 9) + 0.2 * Math.sin(2 * Math.PI * 163 * t) * Math.exp(-t * 16);
          if (t > 0.09) y[j] += c * 0.35 * Math.exp(-(t - 0.09) * 70);
        }
        add(o.t, room(y, 0.8), o.door);
      } else if (o.steps) {
        for (k = 0; k < o.steps; k++) {
          m = FS * 0.16 | 0; y = new Float32Array(m); var s = 0;
          for (j = 0; j < m; j++) { s += 0.12 * (r() * 2 - 1 - s); y[j] = s * 2 * Math.exp(-j / FS * 34) + 0.3 * Math.sin(2 * Math.PI * 92 * j / FS) * Math.exp(-j / FS * 30); }
          add(o.t + k * 0.52 + r() * 0.05, room(y, 0.6), 0.05 + 0.012 * k);
        }
      } else if (o.glass) {
        m = FS * 0.9 | 0; y = new Float32Array(m);
        [[1870, 1, 9], [3140, 0.8, 11], [4930, 0.7, 14], [7210, 0.4, 20]].forEach(function (p) {
          for (var j = 0; j < m; j++) y[j] += p[1] * 0.4 * Math.sin(2 * Math.PI * p[0] * j / FS) * Math.exp(-j / FS * p[2]);
        });
        add(o.t, room(y, 0.4), o.glass);
      } else if (o.say) {
        add(o.t, room(VOICES ? VOICES.get(o.say, FS) : new Float32Array(1), 0.5), 0.22);
      }
    });
    for (i = 0; i < n; i++) x[i] = Math.max(-1, Math.min(1, x[i]));
    return x;
  }
  var cache = null;
  return {
    sampleRate: FS, seconds: LENGTH, beeps: BEEPS, noises: NOISES, spots: SPOTS,
    samples: function () { return cache || (cache = build()); }
  };
});
