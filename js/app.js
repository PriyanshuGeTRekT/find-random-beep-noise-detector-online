/* BeepSnare page. MIT License. */
(function () {
  'use strict';
  var E = window.BeepEngine, V = window.BeepView, D = window.BeepDemo;
  var $ = function (id) { return document.getElementById(id); };
  var KEY = 'beepsnare.case', SET = 'beepsnare.settings', PRE = 4, POST = 1.5, MAXCLIPS = 150, MAXLOG = 1000;
  var calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- small helpers ---------- */
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }
  function icon(id) { var s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), u = document.createElementNS('http://www.w3.org/2000/svg', 'use'); u.setAttribute('href', '#' + id); s.appendChild(u); s.setAttribute('aria-hidden', 'true'); return s; }
  function p2(n) { return (n < 10 ? '0' : '') + n; }
  function hz(n) { return Math.round(n).toLocaleString('en-US') + ' Hz'; }
  function len(s) { return s < 1 ? Math.round(s * 1000) + ' ms' : s.toFixed(1) + ' s'; }
  function dB(l) { return (l < 0 ? '\u2212' : '') + Math.abs(Math.round(l)) + ' dB'; }
  function span(s) {
    if (s < 0) s = 0;
    if (s < 59.5) return (s < 9.95 ? s.toFixed(1) : Math.round(s)) + ' s';
    s = Math.round(s);
    if (s < 3600) return Math.floor(s / 60) + ' min' + (s % 60 ? ' ' + s % 60 + ' s' : '');
    if (s < 86400) return Math.floor(s / 3600) + ' h ' + Math.floor(s % 3600 / 60) + ' min';
    return (s / 86400).toFixed(1) + ' days';
  }
  function short(s) { return s < 59.5 ? span(s) : s < 3600 ? Math.floor(Math.round(s) / 60) + 'm ' + p2(Math.round(s) % 60) + 's' : s < 86400 ? Math.floor(s / 3600) + 'h ' + p2(Math.floor(s % 3600 / 60)) + 'm' : span(s); }
  function dur(ms) { var s = Math.max(0, Math.floor(ms / 1000)); return (s >= 3600 ? Math.floor(s / 3600) + ':' : '') + (s >= 3600 ? p2(Math.floor(s % 3600 / 60)) : Math.floor(s / 60)) + ':' + p2(s % 60); }
  function clock(t) { if (S.c && S.c.relative) { var s = Math.max(0, Math.floor(t / 1000)); return p2(Math.floor(s / 3600)) + ':' + p2(Math.floor(s % 3600 / 60)) + ':' + p2(s % 60); } var d = new Date(t); return p2(d.getHours()) + ':' + p2(d.getMinutes()) + ':' + p2(d.getSeconds()); }
  function day(t) { return new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }); }
  function no(n) { return p2(n); }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

  /* ---------- state ---------- */
  var settings = Object.assign({ sens: 3, wake: true }, load(SET)); if (!E.LEVELS[settings.sens]) settings.sens = 3;
  var S = {
    mode: 'idle',            // idle, demo, live, file
    c: null, mine: null,     // case on screen, the user's own case while the example is shown
    clips: new Map(), pick: null, undo: [], demoOver: false, tab: 'board'
  };
  function load(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
  function newCase(x) { return Object.assign({ id: uid(), made: Date.now(), items: [], suspects: [], spots: [], spot: null, next: 1, noises: 0, breaks: [], heard: 0 }, x || {}); }
  // a stored case that was damaged must not stop the page
  function sound(c) {
    if (!c || !Array.isArray(c.items) || !Array.isArray(c.suspects)) return null;
    c = newCase(c); ['spots', 'breaks'].forEach(function (k) { if (!Array.isArray(c[k])) c[k] = []; });
    c.suspects = c.suspects.filter(function (s) { return s && s.id && s.hz > 0; });
    c.items = c.items.filter(function (i) { return i && i.id && isFinite(i.t) && i.hz > 0 && isFinite(i.len) && isFinite(i.level) && typeof i.print === 'string' && c.suspects.some(function (s) { return s.id === i.sus; }); });
    return c.items.length ? c : null;
  }
  function guest(c) { return c.example || c.relative; }     // shown for now, not stored
  var saveT = 0, full = false;
  function save() {
    clearTimeout(saveT);
    saveT = setTimeout(saveNow, 250);
  }
  function saveNow() {
    clearTimeout(saveT);
    try {
      localStorage.setItem(SET, JSON.stringify(settings));
      var own = S.c && !guest(S.c) ? S.c : S.mine;
      if (own) localStorage.setItem(KEY, JSON.stringify(own)); else localStorage.removeItem(KEY);
      full = false;
    } catch (e) { if (!full) toast('This browser could not store the case. Save the log before you close the page.'); full = true; }
  }

  /* ---------- clips: IndexedDB, with memory as fallback ---------- */
  var DB = null;
  (function open() {
    try {
      var r = indexedDB.open('beepsnare', 1);
      r.onupgradeneeded = function () { r.result.createObjectStore('clips'); };
      r.onsuccess = function () { DB = r.result; tidy(); };
    } catch (e) { /* private window: clips stay in memory */ }
  })();
  function store(mode) { return DB.transaction('clips', mode).objectStore('clips'); }
  function putClip(id, clip, keep) {
    S.clips.set(id, clip);
    if (keep && DB) try { store('readwrite').put(clip, id); if (S.clips.size > 40) dropFromMemory(); } catch (e) {}
  }
  function dropFromMemory() { var it = S.clips.keys(), k = it.next().value; if (k && !(S.c && guest(S.c))) S.clips.delete(k); }
  function getClip(id) {
    return new Promise(function (ok) {
      if (S.clips.has(id)) return ok(S.clips.get(id));
      if (!DB) return ok(null);
      try { var r = store('readonly').get(id); r.onsuccess = function () { ok(r.result || null); }; r.onerror = function () { ok(null); }; } catch (e) { ok(null); }
    });
  }
  function tidy() {   // clips that belong to no saved case
    var own = load(KEY), keep = {}; ((own && own.items) || []).concat(S.c ? S.c.items : []).forEach(function (i) { keep[i.id] = 1; });
    try { var r = store('readwrite').openKeyCursor(); r.onsuccess = function () { var c = r.result; if (!c) return; if (!keep[c.key]) store('readwrite').delete(c.key); c.continue(); }; } catch (e) {}
  }

  /* ---------- one listening session ---------- */
  function Session(fs, t0) {
    var me = this;
    this.fs = fs; this.t0 = t0; this.n = 0;
    this.ring = new Int16Array(Math.ceil(fs * 14));
    this.frames = []; this.jobs = [];
    this.floorDb = null; this.noise = null; this.lastBeepEnd = -9;
    this.det = new E.Detector({
      sampleRate: fs, sensitivity: settings.sens,
      onFrame: function (f) {
        me.frames.push(f); if (me.frames.length > 560) me.frames.splice(0, 100);
        scope.add(f.t, f.db, me.det.floor);
      },
      onBeep: function (b) { caught(me, b); }
    });
    scope.reset(fs, this.det.dt, this.det.binHz);
  }
  Session.prototype.time = function () { return this.n / this.fs; };
  Session.prototype.feed = function (x) {
    var R = this.ring, L = R.length, i, e = 0, p = this.n % L;
    for (i = 0; i < x.length; i++) { var v = x[i]; e += v * v; R[p] = v > 1 ? 32767 : v < -1 ? -32767 : v * 32767; if (++p === L) p = 0; }
    this.n += x.length;
    this.det.push(x);
    this.loud(e / x.length, x.length / this.fs);
    var t = this.time(), me = this;
    this.jobs = this.jobs.filter(function (j) { if (t < j.at) return true; me.cut(j); return false; });
  };
  // counts sudden sounds that turned out not to be beeps
  Session.prototype.loud = function (power, dt) {
    var l = 10 * Math.log10(power + 1e-12), t = this.time();
    if (this.floorDb === null) this.floorDb = l;
    var over = l - this.floorDb;
    this.floorDb += over > 0 ? Math.min(over, 2 * dt) : Math.max(over, -20 * dt);
    if (!this.noise && over > 11) this.noise = { start: t - dt, end: t };
    else if (this.noise) {
      if (over > 6) this.noise.end = t;
      else if (t - this.noise.end > 0.35) {
        var n = this.noise; this.noise = null;
        if (!(this.lastBeepEnd > n.start - 0.1 && this.lastBeep.start < n.end + 0.1)) { scope.noises.push(n); S.c.noises++; $('cntNoise').textContent = S.c.noises; }
      }
    }
  };
  Session.prototype.cut = function (j) {
    var L = this.ring.length, a = Math.max(0, this.n - L + 1, Math.floor((j.start - PRE) * this.fs)), z = Math.min(this.n, Math.floor((j.end + POST) * this.fs)), out = new Int16Array(Math.max(0, z - a));
    for (var i = 0; i < out.length; i++) out[i] = this.ring[(a + i) % L];
    j.item.clip = true; j.item.pre = Math.round((j.start - a / this.fs) * 1000) / 1000;
    putClip(j.item.id, { fs: this.fs, data: out }, !guest(S.c));
    save(); syncPlay(j.item);
  };
  Session.prototype.finish = function () { this.det.flush(); var me = this; this.jobs.splice(0).forEach(function (j) { me.cut(j); }); };

  var scope = new V.Scope($('scope')), ses = null;

  /* ---------- a beep was caught ---------- */
  // the same name in other letters ("kitchen", "Kitchen") is the same spot
  function addSpot(c, name) {
    var v = name.trim().slice(0, 24), old = c.spots.filter(function (s) { return s.toLowerCase() === v.toLowerCase(); })[0];
    if (!old && v) c.spots.push(v);
    return old || v;
  }
  function suspectOf(id) { return S.c.suspects.filter(function (s) { return s.id === id; })[0]; }
  function caught(s, b) {
    var c = S.c; s.lastBeep = b; s.lastBeepEnd = b.start + b.length;
    var sus = E.findSuspect(c.suspects, b.hz);
    if (sus && sus.ignored) { sus.skipped = (sus.skipped || 0) + 1; scope.marks.push({ start: b.start, len: b.length, hz: b.hz, caught: s.time(), label: 'ignored', dim: true }); renderSuspects(); return; }
    if (!sus) {
      sus = { id: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'[c.suspects.length] || 'Z' + c.suspects.length, hz: b.hz, n: 0 };
      c.suspects.push(sus);
    }
    sus.n++; sus.hz += (b.hz - sus.hz) / Math.min(sus.n, 20);
    var at = s.t0 + b.start * 1000, prev = null;
    c.items.forEach(function (i) { if (i.sus === sus.id && (!prev || i.t > prev.t)) prev = i; });
    if (S.mode === 'demo' && !S.spotTouched) D.spots.forEach(function (q) { if (b.start >= q.t) c.spot = q.spot; });
    if (c.spot && c.spots.indexOf(c.spot) < 0) c.spots.push(c.spot);
    var item = {
      id: uid(), no: c.next++, t: Math.round(at), hz: Math.round(b.hz * 10) / 10, len: Math.round(b.length * 1000) / 1000, level: Math.round(b.level * 10) / 10,
      also: b.tones.map(Math.round), sus: sus.id, spot: c.spot || '', note: '', gap: prev ? Math.round((at - prev.t) / 10) / 100 : null,
      print: V.makePrint(s.frames, b.start, b.length, b.level, s.det.binHz), clip: false
    };
    c.items.push(item);
    if (c.items.length > MAXLOG) c.items.shift();
    var withClip = c.items.filter(function (i) { return i.clip; });
    if (withClip.length >= MAXCLIPS) { withClip[0].clip = false; S.clips.delete(withClip[0].id); if (DB && !guest(c)) try { store('readwrite').delete(withClip[0].id); } catch (e) {} }
    s.jobs.push({ at: b.start + b.length + POST, start: b.start, end: b.start + b.length, item: item });
    var mark = { start: b.start, len: b.length, hz: b.hz, caught: s.time(), label: 'No. ' + no(item.no), item: item };
    scope.marks.push(mark);
    if (!S.pick || !suspectOf(S.pick) || suspectOf(S.pick).ignored) S.pick = sus.id;
    if (S.quiet) return;                       // many at once: the screen is drawn afterwards
    if (S.mode === 'live' && navigator.vibrate) try { navigator.vibrate(60); } catch (e) {}
    render(item); save();
    if (S.tab === 'board' && !calm && S.mode !== 'file') throwTwine(mark, item);
    if (S.mode === 'live') document.title = '(' + c.items.length + ') caught - BeepSnare';
  }

  /* ---------- rhythm of one sound ---------- */
  function rhythmOf(id) { return E.rhythm(S.c.items.filter(function (i) { return i.sus === id; }).map(function (i) { return i.t / 1000; })); }
  function nowMs() { return ses && (S.mode === 'demo' || S.mode === 'live') ? ses.t0 + ses.time() * 1000 + (S.mode === 'live' ? Math.min(400, performance.now() - S.fedAt) : 0) : Date.now(); }

  /* ---------- drawing the page ---------- */
  var SEAL = ['#c6402a', '#1f7f8c', '#7f5bb5', '#56852c', '#b3527f', '#3f66b0', '#8a6a1f', '#4b6d61'];
  function seal(id) { return SEAL[Math.max(0, S.c.suspects.map(function (s) { return s.id; }).indexOf(id)) % SEAL.length]; }

  function render(fresh) {
    var c = S.c;
    $('caseTag').textContent = c.example ? 'Example case' : c.relative ? 'Recording' : 'My case';
    $('caseTag').className = 'tape' + (c.example ? ' ex' : '');
    $('caseInfo').textContent = c.example ? 'A made-up flat, a made-up beep' : c.relative ? c.name : 'Opened ' + day(c.made);
    $('btnBack').hidden = !(guest(c) && S.mine) && !c.relative; $('btnBack').textContent = S.mine ? 'My case' : 'Close recording';
    $('btnNew').hidden = guest(c) || !c.items.length;
    var shown = c.items.filter(function (i) { var s = suspectOf(i.sus); return s && !s.ignored; });
    $('cntBeeps').textContent = shown.length; $('tabCount').textContent = shown.length; $('cntNoise').textContent = c.noises;
    $('btnSave').disabled = !c.items.length;
    renderCards(shown, fresh); renderSuspects(); renderHunt(); renderLog(shown);
  }

  function renderCards(shown, fresh) {
    var box = $('cards'), have = {}, list = shown.slice().sort(function (a, b) { return b.t - a.t || b.no - a.no; }).slice(0, 60);
    Array.prototype.slice.call(box.children).forEach(function (n) { have[n.dataset.id] = n; });
    list.forEach(function (i, k) {
      var n = have[i.id]; delete have[i.id];
      if (!n) { n = card(i); if (fresh && fresh.id === i.id && !calm) { n.classList.add('snap'); setTimeout(function () { n.classList.remove('snap'); }, 1000); } }
      n.querySelector('.tape').textContent = i.spot; n.querySelector('.tape').hidden = !i.spot;
      n.querySelector('.badge').style.background = seal(i.sus);
      n.classList.toggle('noted', !!i.note);
      n.querySelector('.facts').lastChild.lastChild.textContent = i.gap === null ? 'first' : short(i.gap);
      if (box.children[k] !== n) box.insertBefore(n, box.children[k] || null);
    });
    Object.keys(have).forEach(function (k) { have[k].remove(); });
    var e = $('boardEmpty'); e.hidden = !!list.length;
    if (!list.length) {
      e.textContent = '';
      e.appendChild(el('b', '', S.mode === 'live' ? 'The trap is set.' : S.mode === 'file' ? 'Searching the recording...' : 'No evidence yet.'));
      e.appendChild(el('span', '', S.mode === 'live' ? 'The next beep will be pinned here. Try it: play a short beep from another device.' : S.mode === 'file' ? 'Beeps are pinned here as they turn up.' : c0() ? 'No beep was found. Raise the sensitivity and try again.' : 'Press Start listening and leave the page open.'));
    }
    box.querySelectorAll('canvas').forEach(function (cv) { if (!cv.dataset.done && cv.offsetParent) { var it = byId(cv.closest('.card').dataset.id); if (it) { ink(cv, it, cv.closest('.card').classList.contains('snap')); } } });
    strings();
  }
  function c0() { return S.c.relative; }
  function byId(id) { return S.c.items.filter(function (i) { return i.id === id; })[0]; }
  function ink(cv, it, animate) {
    cv.dataset.done = 1;
    if (!animate) return V.drawPrint(cv, it.print, '#2a1a0a');
    var t0 = performance.now(); (function go() { var u = (performance.now() - t0) / 900; V.drawPrint(cv, it.print, '#2a1a0a', Math.max(0.02, u)); if (u < 1.05 && cv.isConnected) requestAnimationFrame(go); else V.drawPrint(cv, it.print, '#2a1a0a'); })();
  }
  function card(i) {
    var n = el('article', 'card'); n.dataset.id = i.id; n.style.setProperty('--tilt', (((i.no * 37) % 7) - 3) * 0.45 + 'deg');
    var open = el('button', 'tag'); open.setAttribute('aria-label', 'Evidence ' + i.no + ': ' + hz(i.hz) + ' at ' + clock(i.t) + '. Open details');
    var head = el('span', 'thead'); head.appendChild(el('small', '', i.no < 100 ? 'Evidence' : 'No.')); head.appendChild(el('b', 'num', no(i.no)));
    var bd = el('i', 'badge', i.sus); head.appendChild(bd); open.appendChild(head);
    var cv = el('canvas', 'print'); cv.setAttribute('aria-hidden', 'true'); open.appendChild(cv);
    open.appendChild(el('span', 'pitch' + (i.hz >= 9999.5 ? ' long' : ''), hz(i.hz)));
    open.appendChild(el('span', 'when', clock(i.t)));
    var f = el('span', 'facts');
    [['Length', len(i.len)], ['Loudness', dB(i.level)], ['Since last', i.gap === null ? 'first' : short(i.gap)]].forEach(function (r) { var q = el('span'); q.appendChild(el('small', '', r[0])); q.appendChild(el('b', '', r[1])); f.appendChild(q); });
    open.appendChild(f);
    n.appendChild(open);
    n.appendChild(el('span', 'tape spot'));
    var pb = el('button', 'play'); pb.appendChild(icon('i-play')); pb.setAttribute('aria-label', 'Play evidence ' + i.no); pb.disabled = !i.clip; pb.onclick = function () { play(i, pb); }; n.appendChild(pb);
    n.appendChild(el('i', 'hole'));
    open.onclick = function () { detail(i); };
    return n;
  }
  function syncPlay(i) { var n = $('cards').querySelector('[data-id="' + i.id + '"] .play'); if (n) n.disabled = !i.clip; if (dlg.open && cur === i) detail(i); }

  // twine between the cards of each row
  function strings() {
    var svg = $('strings'), box = $('paneBoard'), w = box.clientWidth, rows = {}, h = box.scrollHeight;
    if (!w) return;
    Array.prototype.forEach.call($('cards').children, function (n) { var y = n.offsetTop; (rows[y] = rows[y] || []).push(n.offsetLeft + n.offsetWidth / 2); });
    svg.setAttribute('viewBox', '0 0 ' + w + ' ' + h); svg.style.height = h + 'px';
    var out = '';
    Object.keys(rows).forEach(function (y) {
      var Y = +y + 13, xs = rows[y].sort(function (a, b) { return a - b; }), pts = [[6, Y - 9]].concat(xs.map(function (x) { return [x, Y]; }), [[w - 6, Y - 9]]), d = 'M' + pts[0];
      for (var i = 1; i < pts.length; i++) { var a = pts[i - 1], b = pts[i], sag = Math.min(13, Math.abs(b[0] - a[0]) * 0.06); d += ' Q' + (a[0] + b[0]) / 2 + ' ' + ((a[1] + b[1]) / 2 + sag) + ' ' + b[0] + ' ' + b[1]; }
      out += '<path class="sh" d="' + d + '"/><path class="tw" d="' + d + '"/><path class="tw2" d="' + d + '"/><circle class="pin" cx="6" cy="' + (Y - 9) + '" r="5"/><circle class="pin" cx="' + (w - 6) + '" cy="' + (Y - 9) + '" r="5"/>';
    });
    svg.innerHTML = out;
  }
  // a string from the catch in the sound picture to its new card
  function throwTwine(mark, item) {
    if (innerWidth <= 700) return;             // on a phone it would only cross the countdown
    var svg = $('twine'), a = svg.children[0], b = svg.children[1], t0 = performance.now();
    throwTwine.id = item.id;
    (function go() {
      var u = (performance.now() - t0) / 1000, n = $('cards').querySelector('[data-id="' + item.id + '"] .hole');
      if (n && !mark.x && u < 1 && throwTwine.id === item.id) return requestAnimationFrame(go);
      if (u > 2.6 || !n || !mark.x || throwTwine.id !== item.id) { if (throwTwine.id === item.id) svg.style.opacity = 0; return; }
      var r = $('scope').getBoundingClientRect(), q = n.getBoundingClientRect(), x1 = r.left + mark.x, y1 = r.top + mark.y, x2 = q.left + q.width / 2, y2 = q.top + q.height / 2;
      if (x1 < r.left || S.tab !== 'board' || y2 < 0 || y2 > innerHeight || y1 < 0) { svg.style.opacity = 0; return; }
      var g = Math.min(1, u / 0.35); g = 1 - Math.pow(1 - g, 3);
      var ex = x1 + (x2 - x1) * g, ey = y1 + (y2 - y1) * g, sag = 70 * (1 - Math.min(1, u / 0.9)) + 34;
      var d = 'M' + x1 + ' ' + y1 + ' Q' + (x1 + ex) / 2 + ' ' + ((y1 + ey) / 2 + sag) + ' ' + ex + ' ' + ey;
      a.setAttribute('d', d); b.setAttribute('d', d); svg.style.opacity = u > 2 ? Math.max(0, (2.6 - u) / 0.6) : 1;
      requestAnimationFrame(go);
    })();
  }

  function rhythmText(r) {
    if (r.kind === 'steady') return 'every ' + span(r.period) + (r.missed ? ' (' + r.missed + ' not heard)' : '');
    if (r.kind === 'guess') return 'one gap so far: ' + span(r.period);
    if (r.kind === 'loose') return 'no steady rhythm: ' + span(r.min) + ' to ' + span(r.max);
    return 'heard once';
  }
  function renderSuspects() {
    var ul = $('suspects'); ul.textContent = '';
    var seen = S.c.suspects.filter(function (s) { return s.ignored || S.c.items.some(function (i) { return i.sus === s.id; }); });
    if (!seen.length) { ul.appendChild(el('li', 'none', 'Each different pitch gets its own letter here.')); $('clue').hidden = true; return; }
    seen.forEach(function (s) {
      var li = el('li', (s.ignored ? 'ign ' : '') + (S.pick === s.id && !s.ignored ? 'on' : '')), b = el('button', 'pick'); b.setAttribute('aria-pressed', S.pick === s.id && !s.ignored);
      var bd = el('i', 'badge', s.id); bd.style.background = s.ignored ? '#4a5a52' : seal(s.id); b.appendChild(bd);
      var d = el('span'), cnt = S.c.items.filter(function (i) { return i.sus === s.id; }).length;
      d.appendChild(el('b', '', hz(s.hz))); d.appendChild(el('small', '', s.ignored ? 'ignored' + (s.skipped ? ', ' + s.skipped + ' more let through' : '') : cnt + (cnt === 1 ? ' beep, ' : ' beeps, ') + rhythmText(rhythmOf(s.id)))); b.appendChild(d);
      b.onclick = function () { if (s.ignored) return; S.pick = s.id; renderSuspects(); renderHunt(); };
      li.appendChild(b);
      var ig = el('button', 'btn mini', s.ignored ? 'Watch again' : 'Ignore'); ig.setAttribute('aria-label', (s.ignored ? 'Watch for ' : 'Ignore ') + 'sound ' + s.id); ig.onclick = function () { ignore(s); }; li.appendChild(ig);
      ul.appendChild(li);
    });
    clue();
  }
  // careful hints: what a pitch and a rhythm often mean
  function clue() {
    var s = suspectOf(S.pick), box = $('clue'); box.hidden = !s || s.ignored || !S.c.items.some(function (i) { return i.sus === s.id; }); if (box.hidden) return;
    var r = rhythmOf(s.id), t = [];
    if (s.hz >= 2800 && s.hz <= 3600) t.push('Many smoke and CO alarms sound near 3,000 Hz. Check those first.');
    else if (s.hz >= 1800 && s.hz <= 4500) t.push('Tones from 2,000 to 4,000 Hz often come from the small buzzers in gadgets, timers and appliances.');
    else if (s.hz < 1300) t.push('A low beep like this is often a computer, a larger appliance or a loudspeaker, not a tiny buzzer.');
    else t.push('Close to the note ' + E.noteName(s.hz).replace('#', '\u266f') + '.');
    if (r.kind === 'steady' && r.period >= 25 && r.period <= 70) t.push('One chirp every 30 to 60 seconds is how many alarms ask for a new battery.');
    else if (r.kind === 'steady') t.push('A steady rhythm means a device is doing this on a timer.');
    else if (r.kind === 'loose') t.push('Uneven gaps can mean it reacts to something, such as a door, heat or a message.');
    box.textContent = ''; box.appendChild(el('b', '', 'Sound ' + s.id + ': what it may mean')); box.appendChild(el('span', '', t.join(' ')));
  }

  /* ---------- room hunt ---------- */
  function huntItems() { return S.c.items.filter(function (i) { return i.sus === S.pick; }).sort(function (a, b) { return a.t - b.t; }); }
  function renderHunt() {
    var c = S.c, box = $('spots'); box.textContent = '';
    c.spots.forEach(function (s) {
      var b = el('button', 'btn chip' + (c.spot === s ? ' on' : ''), s); b.setAttribute('aria-pressed', c.spot === s);
      b.onclick = function () {
        S.spotTouched = true;
        if (c.spot !== s) c.spot = s;
        else { c.spot = null; if (!c.items.some(function (i) { return i.spot === s; })) c.spots.splice(c.spots.indexOf(s), 1); }     // a name without beeps, such as a typing mistake, goes away
        renderHunt(); save();
      }; box.appendChild(b);
    });
    var hs = $('huntSound'); hs.textContent = '';
    var live = c.suspects.filter(function (s) { return !s.ignored && c.items.some(function (i) { return i.sus === s.id; }); });
    if (live.length > 1) { hs.appendChild(el('span', '', 'Compare sound')); live.forEach(function (s) { var b = el('button', 'seal' + (S.pick === s.id ? ' on' : ''), s.id); b.style.background = seal(s.id); b.setAttribute('aria-label', 'Compare sound ' + s.id); b.setAttribute('aria-pressed', S.pick === s.id); b.onclick = function () { S.pick = s.id; renderSuspects(); renderHunt(); }; hs.appendChild(b); }); }
    var list = huntItems(), w = E.warmer(list), v = $('verdict'), spots = E.compareSpots(list); v.textContent = ''; v.dataset.v = w ? w.verdict : 'none';
    if (w) {
      v.appendChild(el('b', '', w.verdict === 'warmer' ? 'Warmer' : w.verdict === 'colder' ? 'Colder' : 'About the same'));
      v.appendChild(el('span', '', w.spot + ' is ' + (w.verdict === 'same' ? 'within ' + Math.max(1, Math.round(Math.abs(w.diff))) + ' dB of ' : Math.round(Math.abs(w.diff)) + ' dB ' + (w.diff > 0 ? 'louder' : 'quieter') + ' than ') + w.from));
      v.appendChild(el('small', '', 'Loudest so far: ' + spots[0].spot));
      if (c.spot && !spots.some(function (q) { return q.spot === c.spot; })) v.appendChild(el('small', 'now', 'Now waiting for a beep in: ' + c.spot));
    } else {
      v.appendChild(el('b', '', spots.length ? 'One spot' : 'No spots yet'));
      v.appendChild(el('span', '', spots.length ? 'Go to another room, name it, and wait for the next beep.' : 'Name the spot where you are and wait for a beep.'));
    }
    if (S.tab === 'hunt') drawTrail(list, spots);
  }
  function drawTrail(list, ranked) {
    var svg = $('trail'), box = svg.parentNode, order = [], W = Math.max(box.clientWidth, 0), H = 230;
    list.forEach(function (i) { if (i.spot && order.indexOf(i.spot) < 0) order.push(i.spot); });
    var per = Math.max(116, W / Math.max(3, order.length)); W = Math.max(W, per * order.length);
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H); svg.style.width = W + 'px'; svg.style.height = H + 'px';
    svg.textContent = '';
    function add(tag, at, text) { var n = document.createElementNS('http://www.w3.org/2000/svg', tag); for (var k in at) n.setAttribute(k, at[k]); if (text !== undefined) n.textContent = text; svg.appendChild(n); return n; }
    for (var g = 0; g < 4; g++) add('line', { x1: 0, x2: W, y1: 34 + g * 42, y2: 34 + g * 42, class: 'rule' });
    if (!order.length) { add('text', { x: W / 2, y: H / 2, class: 'tempty', 'text-anchor': 'middle' }, 'Your trail starts here'); return; }
    var hi = ranked[0].level, lo = Math.min(ranked[ranked.length - 1].level, hi - 12), pts = order.map(function (s, k) { var r = ranked.filter(function (q) { return q.spot === s; })[0]; return { s: s, l: r.level, n: r.count, x: per * (k + 0.5) + (order.length < 3 ? 0 : 0), y: 44 + (hi - r.level) / (hi - lo) * 112, top: r === ranked[0] }; });
    var d = ''; pts.forEach(function (p, i) { if (!i) d = 'M' + p.x + ' ' + p.y; else { var q = pts[i - 1]; d += ' Q' + (p.x + q.x) / 2 + ' ' + ((p.y + q.y) / 2 + 22) + ' ' + p.x + ' ' + p.y; } });
    if (pts.length > 1) { add('path', { d: d, class: 'sh' }); add('path', { d: d, class: 'tw' }); add('path', { d: d, class: 'tw2' }); }
    pts.forEach(function (p) {
      var heat = pts.length < 2 ? 0.5 : (p.l - lo) / (hi - lo), col = 'color-mix(in srgb, #ffa42e ' + Math.round(heat * 100) + '%, #58b7d6)';
      if (p.top && pts.length > 1) add('circle', { cx: p.x, cy: p.y, r: 21, class: 'ringhot' });
      add('circle', { cx: p.x, cy: p.y, r: 10, fill: col, class: 'spotpin' }); add('circle', { cx: p.x - 3, cy: p.y - 3, r: 3, fill: '#fff', opacity: 0.55 });
      add('text', { x: p.x, y: p.y - 20 < 22 ? p.y - 26 + 6 : p.y - 20, class: 'tdb', 'text-anchor': 'middle' }, dB(p.l));
      add('text', { x: p.x, y: H - 26, class: 'tspot', 'text-anchor': 'middle' }, p.s.length > 15 ? p.s.slice(0, 14) + '\u2026' : p.s);
      add('text', { x: p.x, y: H - 10, class: 'tn', 'text-anchor': 'middle' }, p.n + (p.n === 1 ? ' beep' : ' beeps') + (p.top && pts.length > 1 ? ', loudest' : ''));
      add('line', { x1: p.x, x2: p.x, y1: p.y + 12, y2: H - 42, class: 'drop' });
    });
  }

  /* ---------- log ---------- */
  function renderLog(shown) {
    var tb = $('rows'); if (S.tab !== 'log') return; tb.textContent = '';
    var days = !S.c.relative && shown.some(function (i) { return day(i.t) !== day(shown[0].t); });
    if (!shown.length) { var tr0 = el('tr'), td0 = el('td', 'none', 'Nothing in the log yet.'); td0.colSpan = 9; tr0.appendChild(td0); tb.appendChild(tr0); }
    shown.slice().sort(function (a, b) { return b.t - a.t; }).slice(0, 400).forEach(function (i) {
      var tr = el('tr'); [no(i.no), (days ? new Date(i.t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) + ', ' : '') + clock(i.t)].forEach(function (x) { tr.appendChild(el('td', '', x)); });
      var td = el('td'), bd = el('i', 'badge', i.sus); bd.style.background = seal(i.sus); td.appendChild(bd); tr.appendChild(td);
      [hz(i.hz), len(i.len), dB(i.level), i.gap === null ? 'first' : span(i.gap), i.spot || '-'].forEach(function (x) { tr.appendChild(el('td', '', x)); });
      if (i.note) tr.lastChild.appendChild(el('small', 'lognote', i.note));
      var a = el('td', 'noprint'), b = el('button', 'btn mini', 'Open'); b.setAttribute('aria-label', 'Open evidence ' + i.no); b.onclick = function () { detail(i); }; a.appendChild(b); tr.appendChild(a); tb.appendChild(tr);
    });
    S.c.breaks.slice().reverse().forEach(function (b) {
      var tr = el('tr', 'gap'), td = el('td', '', clock(b.t) + ': not listening for ' + span(b.s) + '. Beeps in that time are missing.'); td.colSpan = 9; tr.appendChild(td);
      var at = shown.filter(function (i) { return i.t > b.t; }).length; tb.insertBefore(tr, tb.children[at] || null);
    });
    if (shown.length > 400) { var tm = el('tr'), dm = el('td', 'none', 'These are the newest 400 of ' + shown.length + ' beeps. The CSV file has all of them.'); dm.colSpan = 9; tm.appendChild(dm); tb.appendChild(tm); }
    drawTimeline(shown);
  }
  function drawTimeline(shown) {
    var svg = $('timeline'), W = svg.parentNode.clientWidth, H = 74; if (!W) return;
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H); svg.innerHTML = ''; if (!shown.length) { svg.style.display = 'none'; return; } svg.style.display = '';
    var a = Math.min.apply(0, shown.map(function (i) { return i.t; })), z = Math.max.apply(0, shown.map(function (i) { return i.t; })), pad = Math.max(2000, (z - a) * 0.04); a -= pad; z += pad;
    var out = '<path class="sh" d="M0 34H' + W + '"/><path class="tw" d="M0 34H' + W + '"/><path class="tw2" d="M0 34H' + W + '"/>';
    shown.forEach(function (i) { var x = ((i.t - a) / (z - a) * W).toFixed(1); out += '<line x1="' + x + '" x2="' + x + '" y1="18" y2="34" stroke="' + seal(i.sus) + '" stroke-width="2.5"/><circle cx="' + x + '" cy="16" r="5" fill="' + seal(i.sus) + '" stroke="#f5dcae" stroke-width="1.4"/>'; });
    var long = !S.c.relative && z - a > 1.3e8, k = W < 520 ? long ? 2 : 3 : 5; for (var j = 0; j <= k; j++) { var x = W * j / k; out += '<text x="' + x + '" y="60" class="tn" text-anchor="' + (j ? j === k ? 'end' : 'middle' : 'start') + '">' + (long ? new Date(a + (z - a) * j / k).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) + ' ' + clock(a + (z - a) * j / k).slice(0, 5) : clock(a + (z - a) * j / k)) + '</text>'; }
    svg.innerHTML = out;
  }

  /* ---------- the countdown, every frame ---------- */
  var lastLine = '';
  function tickDial() {
    var active = S.mode === 'live' || (S.mode === 'demo'), sus = S.pick && suspectOf(S.pick), r = sus && !sus.ignored ? rhythmOf2(sus.id) : null, now = nowMs() / 1000;
    var d = { state: 'off', left: 0, period: 0, spread: 0 }, num = '--', top = 'Next beep', sub = '', line = '';
    if (!active) {
      num = r && r.period ? span(r.period).replace(/ (min|h|s|days)/g, '$1') : '--'; top = r && r.kind === 'steady' ? 'Rhythm' : 'Not listening'; sub = r && r.kind === 'steady' ? 'between beeps' : '';
      line = S.demoOver ? 'That was the whole example. Your turn: press Start listening.' : r && r.kind === 'steady' ? 'Start listening to get the countdown.' : S.c && S.c.items.length ? '' : 'The countdown starts after two beeps of the same sound.';
    } else if (!r || !r.period) {
      d.state = 'wait'; num = r && r.kind === 'loose' ? '?' : '\u2026';
      top = 'Next beep'; sub = r && r.kind === 'loose' ? 'no rhythm yet' : 'waiting';
      line = r && r.kind === 'loose' ? 'The gaps are uneven: ' + span(r.min) + ' to ' + span(r.max) + '.' : r && r.kind === 'none' && r.count ? 'One more beep of sound ' + sus.id + ' starts the countdown.' : 'Waiting for the first beep.';
    } else {
      var n = E.nextAfter(r, now), left = n.at - now, half = Math.min(r.period * 0.2, r.spread);
      d.state = Math.abs(left) <= Math.max(0.45, half) ? 'now' : left < 0 ? 'now' : 'run'; d.left = left; d.period = r.period; d.spread = Math.max(half, r.period * 0.02);
      num = d.state === 'now' ? 'Now' : left < 60 ? (left < 10 ? left.toFixed(1) : Math.ceil(left) + '') : dur(left * 1000);
      top = 'Next beep in'; sub = d.state === 'now' ? 'listen!' : left < 60 ? 'seconds' : left < 3600 ? 'min : s' : 'h : min : s';
      if (d.state === 'now') top = 'Expected';
      line = 'Sound ' + sus.id + ', ' + (r.kind === 'steady' ? 'every ' + span(r.period) : 'if the ' + span(r.period) + ' gap repeats') + ', due about ' + clock(n.at * 1000) + '.' + (n.passed ? ' ' + n.passed + (n.passed === 1 ? ' beep' : ' beeps') + ' did not come.' : '');
    }
    V.dial($('dial'), d, performance.now() / 1000);
    set($('dialNum'), num); set($('dialTop'), top); set($('dialSub'), sub);
    $('dialNum').className = num.length > 6 ? 'long' : num.length > 4 ? 'mid' : '';
    document.querySelector('.dial').dataset.s = d.state;
    if (line !== lastLine) { $('dialLine').textContent = lastLine = line; }
  }
  var rc = {};
  function rhythmOf2(id) { var k = S.c.id + id + S.c.items.length + ':' + S.c.next; if (rc.k !== k) rc = { k: k, r: rhythmOf(id) }; return rc.r; }
  function set(n, t) { if (n.textContent !== t) n.textContent = t; }

  function loop() {
    requestAnimationFrame(loop);              // first, so that one bad frame cannot stop the page
    if (S.mode === 'demo') demoStep();
    if (ses) {
      var run = S.mode === 'demo' || S.mode === 'live';
      scope.draw(ses.time() + (S.mode === 'live' ? Math.min(0.3, (performance.now() - S.fedAt) / 1000) - 0.05 : 0), run);
      if (S.mode === 'live') set($('runClock'), dur(Date.now() - S.since));
      else if (S.mode === 'demo') set($('runClock'), dur(ses.time() * 1000) + ' / ' + dur(D.seconds * 1000));
    } else scope.draw(0, false);
    $('glassNote').hidden = !!ses;
    tickDial();
  }

  function setMode(m) {
    S.mode = m;
    var live = m === 'live', demo = m === 'demo';
    $('lamp').dataset.s = m; set($('lampText'), live ? 'Listening' : demo ? 'Example is playing' : m === 'file' ? 'Searching the recording' : S.demoOver ? 'Example finished' : 'Not listening');
    [$('btnStart'), $('dockStart')].forEach(function (b) { b.classList.toggle('stop', live); b.querySelector('span').textContent = live ? 'Stop listening' : 'Start listening'; b.querySelector('use').setAttribute('href', live ? '#i-stop' : '#i-mic'); });
    $('goNote').textContent = live ? 'Keep this page open and in front.' : 'Uses your microphone. Nothing leaves this device.';
    $('btnDemo').textContent = demo ? 'Restart example' : 'Play the example'; $('btnDemo').hidden = live || m === 'file'; $('btnDemoSound').hidden = !demo;
    if (!live && !demo) set($('runClock'), '');
    document.body.dataset.mode = m;
    if (live) banner('warn', 'Keep this page open.', 'If you switch to another app or the phone locks, the trap can stop. Keep the charger in for a long night.');
    else if (S.bannerKind === 'warn') banner();
    wake();
  }
  function banner(kind, title, text, act) {
    var b = $('banner'); b.textContent = ''; S.bannerKind = kind; b.hidden = !kind; if (!kind) return; b.className = 'banner ' + kind; b.appendChild(el('b', '', title)); b.appendChild(el('span', '', text));
    if (act) { var x = el('button', 'btn mini', act.name); x.onclick = act.run; b.appendChild(x); }
    if (kind !== 'warn') { var c = el('button', 'btn mini', 'Close'); c.onclick = function () { banner(); if (S.mode === 'live') setMode('live'); }; b.appendChild(c); }
  }

  /* ---------- the example ---------- */
  var DEMO_FROM = 23.2, demoCtx = null, demoSrc = null, demoOn = false, demoAt = 0, demoClock = 0;
  function startDemo(from) {
    stopAll();
    if (S.c && !guest(S.c)) { S.mine = S.c.items.length ? S.c : null; saveNow(); }
    S.c = newCase({ example: true }); S.pick = null; S.demoOver = false; S.spotTouched = false;
    var x = D.samples(), fs = D.sampleRate;
    ses = new Session(fs, Date.now() - from * 1000);
    S.quiet = true; S.mode = 'demo';
    if (from > 0) for (var i = 0; i < from * fs; i += 2048) ses.feed(x.subarray(i, Math.min(i + 2048, Math.floor(from * fs))));
    S.quiet = false;
    demoAt = from; demoClock = performance.now(); setMode('demo'); render(); if (demoOn) demoSound(true);
  }
  function demoStep() {
    var x = D.samples(), fs = D.sampleRate, target;
    if (demoSrc) target = demoAt + (demoCtx.currentTime - demoClock); else target = demoAt + (performance.now() - demoClock) / 1000;
    target = Math.min(target, D.seconds);
    if (target * fs - ses.n > fs * 2) ses.t0 -= 0;
    while (ses.n < Math.floor(target * fs)) { var e = Math.min(ses.n + 1024, Math.floor(target * fs)); ses.feed(x.subarray(ses.n, e)); }
    var want = null; D.spots.forEach(function (s) { if (target >= s.t) want = s.spot; });
    if (want !== S.c.spot && !S.spotTouched) { S.c.spot = want; if (S.c.spots.indexOf(want) < 0) S.c.spots.push(want); renderHunt(); }
    if (target >= D.seconds) { ses.finish(); stopDemoSound(); S.demoOver = true; setMode('idle'); render(); }
  }
  function demoSound(on) {
    stopDemoSound(); demoOn = on;
    if (on && S.mode === 'demo') {
      demoCtx = demoCtx || new (window.AudioContext || window.webkitAudioContext)(); demoCtx.resume();
      var x = D.samples(), b = demoCtx.createBuffer(1, x.length, D.sampleRate); b.copyToChannel(x, 0);
      demoAt = ses.time(); demoSrc = demoCtx.createBufferSource(); demoSrc.buffer = b;
      var g = demoCtx.createGain(); g.gain.value = 1.6; demoSrc.connect(g); g.connect(demoCtx.destination); demoSrc.start(0, demoAt); demoClock = demoCtx.currentTime;
    }
    $('btnDemoSound').setAttribute('aria-pressed', on); $('btnDemoSound').querySelector('span').textContent = 'Example sound ' + (on ? 'on' : 'off'); $('btnDemoSound').querySelector('use').setAttribute('href', on ? '#i-snd' : '#i-mute');
  }
  function stopDemoSound() { if (demoSrc) { try { demoSrc.stop(); } catch (e) {} demoSrc = null; } demoAt = ses ? ses.time() : 0; demoClock = performance.now(); }

  /* ---------- the microphone ---------- */
  var mic = null;
  var WORKLET = 'class T extends AudioWorkletProcessor{constructor(){super();this.b=new Float32Array(1024);this.i=0}process(q){const c=q[0]&&q[0][0];if(c){for(let k=0;k<c.length;k++){this.b[this.i++]=c[k];if(this.i===1024){this.port.postMessage(this.b);this.b=new Float32Array(1024);this.i=0}}}return true}}registerProcessor("tap",T)';
  function startMic() {
    if (S.starting) return; S.starting = true; banner();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { S.starting = false; return banner('bad', 'No microphone access here.', 'This browser only allows it on a secure page (https) or when you open the file directly.'); }
    var AC = window.AudioContext || window.webkitAudioContext, ctx = new AC({ latencyHint: 'playback' }); ctx.resume();
    navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 } }).then(function (stream) {
      var src = ctx.createMediaStreamSource(stream), mute = ctx.createGain(); mute.gain.value = 0; mute.connect(ctx.destination);
      function ready(node) {
        src.connect(node); node.connect(mute);
        stopAll();
        if (guest(S.c)) {
          var here = S.c.example && S.spotTouched ? S.c.spot : null;      // a spot that was named while the example played
          S.c = S.mine || newCase(); S.mine = null; if (here) S.c.spot = addSpot(S.c, here);
          S.pick = S.c.suspects.length ? S.c.suspects[S.c.suspects.length - 1].id : null; }
        ses = new Session(ctx.sampleRate, Date.now()); S.since = Date.now(); S.fedAt = performance.now(); S.zero = 0; S.demoOver = false;
        mic = { ctx: ctx, stream: stream, node: node };
        S.starting = false; setMode('live'); render();
        var tr = stream.getAudioTracks()[0], st = tr.getSettings ? tr.getSettings() : {};
        if (st.noiseSuppression) banner('bad', 'This browser cleans up the sound.', 'It filters background noise and may remove quiet beeps. Another browser may catch more.');
        tr.onended = function () { if (S.mode === 'live') { stopMic(); banner('bad', 'The microphone was disconnected.', 'Listening has stopped. Check the microphone and start again.'); } };
        ctx.onstatechange = function () { if (S.mode === 'live' && ctx.state !== 'running') ctx.resume(); };
      }
      function got(x) {
        if (S.mode !== 'live' || !mic || mic.ctx !== ctx) return;
        var lag = Date.now() - ses.t0 - ses.time() * 1000;
        if (lag > 2500) {     // the browser put the page to sleep
          var br = { t: Math.round(Date.now() - lag), s: Math.round(lag / 1000) }; ses.t0 += lag; S.c.breaks.push(br); save();
          banner('bad', 'Listening was interrupted for ' + span(br.s) + '.', 'It stopped at ' + clock(br.t) + '. Beeps in that time are missing from the log.');
        }
        S.fedAt = performance.now(); ses.feed(x);
        if (S.zero >= 0) { var z = true; for (var i = 0; i < x.length; i += 7) if (x[i]) { z = false; break; } S.zero = z ? S.zero + x.length / ses.fs : -1; if (S.zero > 4) { S.zero = -1; banner('bad', 'The microphone is completely silent.', 'It may be muted, or another one is selected. Check the microphone in your browser and system settings.'); } }
      }
      if (ctx.audioWorklet) {
        var url = URL.createObjectURL(new Blob([WORKLET], { type: 'text/javascript' }));
        ctx.audioWorklet.addModule(url).then(function () { var n = new AudioWorkletNode(ctx, 'tap', { numberOfInputs: 1, numberOfOutputs: 1 }); n.port.onmessage = function (e) { got(e.data); }; ready(n); }).catch(old);
      } else old();
      function old() { var n = ctx.createScriptProcessor(2048, 1, 1); n.onaudioprocess = function (e) { got(new Float32Array(e.inputBuffer.getChannelData(0))); }; ready(n); }
    }).catch(function (e) {
      S.starting = false; ctx.close();
      var no = e.name === 'NotAllowedError' || e.name === 'SecurityError', none = e.name === 'NotFoundError' || e.name === 'OverconstrainedError';
      banner('bad', no ? 'The microphone is blocked.' : none ? 'No microphone found.' : 'The microphone did not start.', no ? 'Allow it with the icon next to the address, then press Start listening again.' : none ? 'Plug one in or use your phone.' : 'Another program may be using it. Close it and try again.');
    });
  }
  function stopMic() {
    if (!mic) return; var m = mic; mic = null; if (ses) ses.finish();
    m.stream.getTracks().forEach(function (t) { t.onended = null; t.stop(); }); m.ctx.onstatechange = null; m.ctx.close();
    setMode('idle'); render(); saveNow(); document.title = title0;
  }
  function stopAll() { stopMic(); stopPlay(); stopDemoSound(); S.job = null; S.quiet = false; }
  var title0 = document.title;

  /* ---------- a finished recording ---------- */
  function openFile(f) {
    if (!f) return; var before = S.mode; banner();
    var probe = document.createElement('audio'), url = URL.createObjectURL(f); probe.preload = 'metadata'; probe.src = url;
    var go = function () {
      if (probe.duration && isFinite(probe.duration) && probe.duration > 45 * 60) { banner('bad', 'This recording is too long.', 'It is ' + span(probe.duration) + '. Cut it into parts of up to 45 minutes.'); return done(); }
      if (f.size > 500e6) { banner('bad', 'This file is too big.', 'Up to 500 MB works.'); return done(); }
      f.arrayBuffer().then(function (b) { return new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(1, 1, 32000).decodeAudioData(b); }).then(function (a) {
        stopAll(); var x = a.getChannelData(0), old = S.c;
        if (a.numberOfChannels > 1) { var r = a.getChannelData(1), m = new Float32Array(x.length); for (var i = 0; i < m.length; i++) m[i] = (x[i] + r[i]) / 2; x = m; }
        if (!guest(old)) { S.mine = old.items.length ? old : null; saveNow(); }
        S.c = newCase({ relative: true, name: f.name.length > 60 ? f.name.slice(0, 59) + '\u2026' : f.name }); S.pick = null; S.demoOver = false; ses = new Session(a.sampleRate, 0); setMode('file'); render();
        var job = S.job = {}, n = 0; S.quiet = true;
        (function part() {
          if (S.job !== job) return; var end = Math.min(x.length, n + a.sampleRate * 6);
          for (; n < end; n += 4096) ses.feed(x.subarray(n, Math.min(n + 4096, end))); n = end;
          set($('runClock'), Math.round(n / x.length * 100) + '% of ' + dur(a.duration * 1000));
          if (n < x.length) { render(); return setTimeout(part, 0); }
          ses.finish(); S.quiet = false; S.job = null; setMode('idle'); set($('lampText'), 'Recording searched'); render(); save();
          toast(S.c.items.length ? S.c.items.length + (S.c.items.length === 1 ? ' beep' : ' beeps') + ' found in ' + dur(a.duration * 1000) + '.' : 'No beep found. Try a higher sensitivity.');
        })();
      }).catch(function () { banner('bad', 'This file could not be read.', 'Try MP3, M4A, WAV, OGG or a video with sound.'); }).then(done);
    };
    var once = false, run = function () { if (!once) { once = true; go(); } }; probe.onloadedmetadata = run; probe.onerror = run; setTimeout(run, 4000);
    function done() { URL.revokeObjectURL(url); $('file').value = ''; }
  }

  /* ---------- replay ---------- */
  var pctx = null, playing = null;
  function play(item, btn, onpos) {
    var same = playing && playing.item === item; stopPlay(); if (same) return;
    getClip(item.id).then(function (c) {
      if (!c) return toast('This clip is no longer stored.');
      pctx = pctx || new (window.AudioContext || window.webkitAudioContext)(); pctx.resume();
      var b = pctx.createBuffer(1, c.data.length, c.fs), ch = b.getChannelData(0), peak = 0, i; for (i = 0; i < ch.length; i++) { ch[i] = c.data[i] / 32768; var a = Math.abs(ch[i]); if (a > peak) peak = a; }
      var s = pctx.createBufferSource(), g = pctx.createGain(); s.buffer = b; g.gain.value = Math.min(12, 0.8 / Math.max(peak, 0.02)); s.connect(g); g.connect(pctx.destination); s.start();
      var P = playing = { item: item, src: s, at: pctx.currentTime, len: b.duration, btn: btn, onpos: onpos };
      if (S.mode === 'live') ses.det.mute(ses.time() + b.duration + 0.7);       // do not catch our own replay
      btn.querySelector('use').setAttribute('href', '#i-stop'); btn.classList.add('on'); var lab = btn.querySelector('span'); if (lab) lab.textContent = 'Stop';
      s.onended = function () { if (playing === P) stopPlay(); };
      (function pos() { if (playing !== P) return; var u = (pctx.currentTime - P.at) / P.len; btn.style.setProperty('--p', Math.min(1, u)); if (onpos) onpos(Math.min(1, u)); requestAnimationFrame(pos); })();
    });
  }
  function stopPlay() {
    if (!playing) return; var p = playing; playing = null; p.src.onended = null; try { p.src.stop(); } catch (e) {}
    p.btn.querySelector('use').setAttribute('href', '#i-play'); p.btn.classList.remove('on'); p.btn.style.removeProperty('--p'); var l = p.btn.querySelector('span'); if (l) l.textContent = 'Play'; if (p.onpos) p.onpos(null);
    if (S.mode === 'live') ses.det.muteUntil = Math.min(ses.det.muteUntil, ses.time() + 0.7);
  }

  /* ---------- details ---------- */
  var dlg = $('detail'), cur = null, dPic = null;
  function detail(i) {
    var fresh = cur !== i || !dlg.open; cur = i; var s = suspectOf(i.sus);
    $('dTitle').textContent = 'No. ' + no(i.no); $('dSound').textContent = 'Sound ' + i.sus; $('dSound').style.background = seal(i.sus);
    var dl = $('dData'); dl.textContent = '';
    [['Time', clock(i.t) + (S.c.relative ? ' into the recording' : ', ' + day(i.t))], ['Pitch', hz(i.hz) + ' (near ' + E.noteName(i.hz).replace('#', '\u266f') + ')'], ['Length', len(i.len)], ['Loudness', dB(i.level) + ' (0 is the loudest this microphone can take)'], ['Since the last one', i.gap === null ? 'first of its kind' : span(i.gap)]].concat(i.also && i.also.length ? [['Second tone', hz(i.also[0])]] : []).forEach(function (r) { dl.appendChild(el('dt', '', r[0])); dl.appendChild(el('dd', '', r[1])); });
    if (fresh) { $('dSpot').value = i.spot; $('dNote').value = i.note; }
    var sl = $('spotList'); sl.textContent = ''; S.c.spots.forEach(function (n) { var o = el('option'); o.value = n; sl.appendChild(o); });
    $('dPlay').disabled = $('dWav').disabled = !i.clip; $('dClipInfo').textContent = i.clip ? 'Clip with ' + (i.pre || PRE).toFixed(0) + ' seconds before the beep' : ses && S.mode !== 'idle' && Date.now() - i.t < 9000 ? 'The clip is ready in a moment.' : 'No clip stored for this one.';
    $('dIgnore').textContent = s.ignored ? 'Watch for this sound again' : 'Ignore this sound';
    dPic = null; if (!dlg.open) { dlg.showModal(); $('dClose').focus({ preventScroll: true }); }
    if (i.clip) getClip(i.id).then(function (c) { if (cur !== i) return; if (!c) { $('dClipInfo').textContent = 'No clip stored for this one.'; $('dPlay').disabled = $('dWav').disabled = true; } dPic = c && { pic: V.clipPicture(c.data, c.fs, i.level), secs: c.data.length / c.fs, data: c.data }; drawClip(null); });
    drawClip(null);
  }
  function drawClip(pos) {
    if (!dlg.open) return; var o = V.fit($('dScope')), g = o.g, w = o.w, h = o.h, H = h - 46; g.fillStyle = '#030a07'; g.fillRect(0, 0, w, h);
    if (!dPic) { g.fillStyle = '#86a896'; g.font = '14px "Courier Prime",monospace'; g.textAlign = 'center'; g.fillText(cur && cur.clip ? 'Developing...' : 'No clip', w / 2, h / 2); return; }
    g.imageSmoothingQuality = 'high'; g.drawImage(dPic.pic, 0, 0, w, H);
    var n = Math.floor(w / 2), step = dPic.data.length / n, top = 1, i, j; for (i = 0; i < dPic.data.length; i += 5) top = Math.max(top, Math.abs(dPic.data[i]));
    g.fillStyle = '#06120d'; g.fillRect(0, H, w, 46); g.fillStyle = '#3fbf83';
    for (i = 0; i < n; i++) { var m = 0; for (j = Math.floor(i * step); j < (i + 1) * step; j += 3) m = Math.max(m, Math.abs(dPic.data[j] || 0)); m = Math.max(0.8, m / top * 20); g.fillRect(i * 2, H + 23 - m, 1.3, m * 2); }
    var pre = cur.pre || PRE, x1 = pre / dPic.secs * w, x2 = (pre + cur.len) / dPic.secs * w, y = V.yOf(cur.hz, H);
    g.strokeStyle = '#ffc053'; g.lineWidth = 2; g.shadowColor = '#ff9d00'; g.shadowBlur = 8; g.strokeRect(x1 - 6, y - 16, x2 - x1 + 12, 32); g.shadowBlur = 0;
    g.fillStyle = 'rgba(240,176,74,.16)'; g.fillRect(x1 - 1, H, x2 - x1 + 2, 46);
    g.font = '700 12px "Courier Prime",monospace'; g.fillStyle = '#ffc053'; g.textAlign = 'center'; g.fillText('the beep', Math.min(w - 34, (x1 + x2) / 2), y - 24 < 12 ? y + 30 : y - 24); g.textAlign = 'left'; g.fillStyle = 'rgba(170,220,195,.8)'; g.fillText('before it', 8, 16);
    if (pos !== null) { g.fillStyle = '#fff6df'; g.fillRect(pos * w - 1, 0, 2, h); }
  }
  $('dClose').onclick = function () { dlg.close(); };
  dlg.addEventListener('click', function (e) { if (e.target === dlg) dlg.close(); });
  dlg.addEventListener('close', function () { if (cur) { stopPlay(); keep(); render(); } cur = null; });
  function keep() { var v = $('dSpot').value.trim().slice(0, 24); if (cur.spot !== v) cur.spot = v ? addSpot(S.c, v) : ''; cur.note = $('dNote').value.trim(); save(); }
  $('dSpot').onchange = $('dNote').onchange = function () { if (cur) keep(); };
  $('dPlay').onclick = function () { play(cur, $('dPlay'), drawClip); };
  $('dWav').onclick = function () { var i = cur; getClip(i.id).then(function (c) { if (c) download(E.wav(c.data, c.fs), fileName(i), 'audio/wav'); }); };
  $('dIgnore').onclick = function () { var s = suspectOf(cur.sus); dlg.close(); ignore(s); };
  $('dDelete').onclick = function () {
    var i = cur, c = S.c, at = c.items.indexOf(i); dlg.close(); c.items.splice(at, 1); regap(c, i.sus); render(); save();
    toast('Evidence ' + no(i.no) + ' removed.', function () { c.items.splice(at, 0, i); regap(c, i.sus); });
  };

  // "since the last one" of a sound, worked out again after a beep was removed or put back
  function regap(c, id) {
    c.items.filter(function (i) { return i.sus === id; }).sort(function (a, b) { return a.t - b.t; }).forEach(function (i, k, l) {
      if (k) i.gap = Math.round((i.t - l[k - 1].t) / 10) / 100; else if (c.next <= MAXLOG) i.gap = null;
    });
  }

  function ignore(s) {
    var was = !!s.ignored, c = S.c; s.ignored = !was; if (s.ignored && S.pick === s.id) { var o = c.suspects.filter(function (q) { return !q.ignored; })[0]; S.pick = o ? o.id : null; } if (was) S.pick = s.id;
    render(); save(); toast(s.ignored ? 'Sound ' + s.id + ' (' + hz(s.hz) + ') is ignored from now on.' : 'Watching for sound ' + s.id + ' again.', function () { s.ignored = was; if (!was) S.pick = s.id; });
  }

  /* ---------- messages with undo ---------- */
  function toast(text, undo) {
    var t = el('div', 'toast', text), box = $('toasts'); while (box.children.length > 1) box.firstChild.remove();
    var c = S.c; if (undo) { var run = function () {
      if (S.undo.indexOf(run) < 0) return;
      S.undo = S.undo.filter(function (u) { return u !== run; }); t.remove();
      var note = '';
      if (undo.swaps ? S.c === c && !c.items.length : S.c === c) undo();
      else if (guest(S.c) && !guest(c) && (!S.mine || S.mine === c)) {      // the example or a recording is on screen: change the own case behind it
        if (undo.swaps && c.items.length) note = 'The new case already has beeps, so the old one stays closed.';
        else { var pick = S.pick, shown = S.c; undo(); S.mine = S.c === shown ? c : S.c; S.c = shown; S.pick = pick; note = 'Undone in your own case.'; }
      } else note = undo.swaps ? 'The new case already has beeps, so the old one stays closed.' : 'That case is closed.';
      render(); saveNow(); if (note) toast(note);
    }; S.undo.push(run); if (S.undo.length > 20) S.undo.shift(); var b = el('button', 'btn mini', 'Undo'); b.onclick = run; t.appendChild(b); }
    box.appendChild(t); setTimeout(function () { t.remove(); }, undo ? 9000 : 5000);
  }

  /* ---------- saving ---------- */
  function download(data, name, type) { var a = el('a'), u = URL.createObjectURL(new Blob([data], { type: type })); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 5000); }
  function date(t) { var d = new Date(t); return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()); }
  function stamp(t) { if (S.c.relative) return clock(t).replace(/:/g, '-'); return date(t) + '_' + clock(t).replace(/:/g, '-'); }
  function fileName(i) { return 'beep-' + no(i.no) + '_' + stamp(i.t) + '_' + Math.round(i.hz) + 'Hz.wav'; }
  function kept() { return S.c.items.filter(function (i) { var s = suspectOf(i.sus); return s && !s.ignored; }).sort(function (a, b) { return a.t - b.t; }); }
  function csvText() {
    var last = null, rows = [], head = ['no', S.c.relative ? 'position' : 'date', 'time', 'sound', 'pitch_hz', 'length_ms', 'loudness_db', 'gap_same_sound_s', 'gap_any_beep_s', 'spot', 'note'];
    kept().forEach(function (i) { rows.push({ t: i.t, r: [i.no, S.c.relative ? (i.t / 1000).toFixed(2) : date(i.t), clock(i.t), i.sus, i.hz, Math.round(i.len * 1000), i.level, i.gap, last === null ? null : Math.round((i.t - last) / 10) / 100, i.spot, i.note] }); last = i.t; });
    S.c.breaks.forEach(function (b) { rows.push({ t: b.t, r: ['', date(b.t), clock(b.t), 'not listening for ' + b.s + ' s', '', '', '', '', '', '', '']}); });
    return E.csv([head].concat(rows.sort(function (a, b) { return a.t - b.t; }).map(function (x) { return x.r; })));
  }
  function baseName() { return 'beepsnare-' + (S.c.example ? 'example' : S.c.relative ? 'recording' : stamp(S.c.made).slice(0, 10)); }
  $('saveCsv').onclick = function () { menu(false); download(csvText(), baseName() + '.csv', 'text/csv'); toast('Log saved: ' + kept().length + ' beeps.'); };
  $('saveZip').onclick = function () {
    menu(false); var list = kept().filter(function (i) { return i.clip; }), enc = new TextEncoder();
    Promise.all(list.map(function (i) { return getClip(i.id).then(function (c) { return c && { name: fileName(i), data: E.wav(c.data, c.fs) }; }); })).then(function (f) {
      f = f.filter(Boolean); download(E.zip([{ name: 'log.csv', data: enc.encode(csvText()) }].concat(f)), baseName() + '.zip', 'application/zip'); toast(f.length + (f.length === 1 ? ' clip' : ' clips') + ' and the log saved.');
    });
  };
  $('savePrint').onclick = function () { menu(false); var t = S.tab; tab('log', true); setTimeout(function () { window.print(); tab(t, true); }, 60); };
  function menu(on) { var m = $('saveMenu'); m.hidden = !on; $('btnSave').setAttribute('aria-expanded', on); if (on) m.querySelector('button').focus(); }
  $('btnSave').onclick = function (e) { e.stopPropagation(); menu($('saveMenu').hidden); };
  document.addEventListener('click', function (e) { if (!$('saveMenu').hidden && !$('saveMenu').contains(e.target)) menu(false); });

  /* ---------- buttons ---------- */
  function toggleListen() { if (S.mode === 'live') stopMic(); else startMic(); }
  $('btnStart').onclick = $('dockStart').onclick = toggleListen;
  $('btnDemo').onclick = function () { startDemo(0); };
  $('btnDemoSound').onclick = function () { demoSound(!demoOn); };
  $('btnBack').onclick = function () { stopAll(); S.c = S.mine || newCase(); S.mine = null; ses = null; scope.reset(48000, 512 / 48000, 23.4); S.demoOver = false; S.pick = lastSus(); setMode('idle'); render(); };
  $('btnNew').onclick = function () {
    var old = S.c, back = function () { S.c = old; S.pick = lastSus(); }; back.swaps = true; if (S.mode === 'live') stopMic(); S.c = newCase(); S.pick = null; ses = null; scope.reset(48000, 512 / 48000, 23.4); setMode('idle'); render(); save();
    toast('Case closed. ' + old.items.length + ' beeps removed.', back);
  };
  function lastSus() { var l = S.c.suspects.filter(function (s) { return !s.ignored; }); return l.length ? l.sort(function (a, b) { return b.n - a.n; })[0].id : null; }
  $('file').onchange = function () { openFile(this.files[0]); };
  $('spotForm').onsubmit = function (e) {
    e.preventDefault(); var v = $('spotName').value.trim(); if (!v) return $('spotName').focus();
    S.c.spot = addSpot(S.c, v); S.spotTouched = true; $('spotName').value = ''; renderHunt(); save();
  };
  $('sens').oninput = function () { settings.sens = +this.value; sens(); save(); };
  function sens() { $('sens').value = settings.sens; $('sensName').textContent = E.LEVELS[settings.sens].name; $('sens').style.setProperty('--v', (settings.sens - 1) / 4); if (ses) ses.det.setSensitivity(settings.sens); }

  // keep the screen on
  var lock = null;
  $('wake').onchange = function () { settings.wake = this.checked; save(); wake(true); };
  function wake(told) {
    var want = settings.wake && S.mode === 'live' && !document.hidden;
    if (!('wakeLock' in navigator)) { if (told && settings.wake) { toast('This browser cannot keep the screen on. Set the screen timeout to "never" for tonight.'); settings.wake = $('wake').checked = false; } return; }
    if (want && !lock) navigator.wakeLock.request('screen').then(function (l) { lock = l; l.addEventListener('release', function () { lock = null; }); }).catch(function () { if (told) toast('The screen lock could not be stopped. Battery saver may be on.'); });
    else if (!want && lock) lock.release();
  }
  document.addEventListener('visibilitychange', function () { wake(); if (!document.hidden && mic) mic.ctx.resume(); });
  window.addEventListener('beforeunload', function (e) { saveNow(); if (S.mode === 'live') { e.preventDefault(); e.returnValue = ''; } });
  window.addEventListener('pagehide', saveNow);

  // tabs
  var TABS = ['board', 'hunt', 'log'];
  function tab(t, still) {
    S.tab = t; TABS.forEach(function (k) { var N = k[0].toUpperCase() + k.slice(1), on = k === t; $('tab' + N).setAttribute('aria-selected', on); $('tab' + N).tabIndex = on ? 0 : -1; $('pane' + N).hidden = !on; }); render(); if (!still) $('tab' + t[0].toUpperCase() + t.slice(1)).focus();
  }
  TABS.forEach(function (k, n) { var b = $('tab' + k[0].toUpperCase() + k.slice(1)); b.onclick = function () { tab(k); }; b.onkeydown = function (e) { var d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (d) { e.preventDefault(); tab(TABS[(n + d + 3) % 3]); } }; });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && !$('saveMenu').hidden) { menu(false); $('btnSave').focus(); }
    var typing = /^(INPUT|TEXTAREA)$/.test(e.target.tagName) && e.target.type !== 'range' && e.target.type !== 'checkbox';
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !typing && S.undo.length) { e.preventDefault(); S.undo[S.undo.length - 1](); return; }
    if (typing || e.ctrlKey || e.metaKey || e.altKey || dlg.open) return;
    if (e.key === 'l' || e.key === 'L') toggleListen();
    if (e.key === 'p' || e.key === 'P') { var b = $('cards').querySelector('.play:not(:disabled)'); if (b && S.tab === 'board') b.click(); }
  });
  var rs = 0; window.addEventListener('resize', function () { cancelAnimationFrame(rs); rs = requestAnimationFrame(function () { document.querySelectorAll('.print').forEach(function (c) { delete c.dataset.done; }); render(); if (dlg.open) drawClip(null); }); });
  // the main button leaves the screen on a phone: show the small bar
  if (window.IntersectionObserver) new IntersectionObserver(function (e) { document.body.classList.toggle('docked', !e[0].isIntersecting); }).observe($('btnStart'));
  setInterval(function () { set($('dockInfo'), S.c && S.c.items.length ? $('cntBeeps').textContent + ' caught' : ''); }, 500);

  /* ---------- go ---------- */
  $('wake').checked = settings.wake; sens();
  var own = sound(load(KEY));
  if (own) { S.c = own; S.pick = lastSus(); setMode('idle'); render(); }
  else { S.c = newCase({ example: true }); setMode('idle'); render(); setTimeout(function () { startDemo(DEMO_FROM); }, 30); }
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { strings(); });
  requestAnimationFrame(loop);
  window.BeepSnare = { state: S, startDemo: startDemo, csv: csvText, tab: tab, session: function () { return ses; }, rhythm: rhythmOf };
})();
