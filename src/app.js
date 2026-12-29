(function () {
  'use strict';

  var DB = window.DB;
  var RAR = [
    { n: '军规级', c: '#4b69ff', p: 0.79923, en: 'Mil-Spec' },
    { n: '受限', c: '#8847ff', p: 0.15985, en: 'Restricted' },
    { n: '保密', c: '#d32ce6', p: 0.03197, en: 'Classified' },
    { n: '隐秘', c: '#eb4b4b', p: 0.00639, en: 'Covert' },
    { n: '非凡', c: '#ffcf5a', p: 0.00256, en: 'Exceedingly Rare' }
  ];
  var WEAR = [
    { n: '崭新出厂', s: 'FN', max: 0.07, m: 1.00 },
    { n: '略有磨损', s: 'MW', max: 0.15, m: 0.85 },
    { n: '久经沙场', s: 'FT', max: 0.38, m: 0.65 },
    { n: '破损不堪', s: 'WW', max: 0.45, m: 0.52 },
    { n: '战痕累累', s: 'BS', max: 1.01, m: 0.42 }
  ];
  var KEY_PRICE = 17;
  var IMG_BASE = 'https://community.akamai.steamstatic.com/economy/image/';
  var STORE = 'csgo_case_sim_v2';

  var TYPE_MAP = {
    'AK-47': '步枪', 'M4A4': '步枪', 'M4A1-S': '步枪', 'M4A1': '步枪', 'AUG': '步枪', 'SG 553': '步枪',
    'FAMAS': '步枪', '加利尔 AR': '步枪', 'AWP': '狙击步枪', 'SSG 08': '狙击步枪', 'SCAR-20': '狙击步枪',
    'G3SG1': '狙击步枪', 'M249': '机枪', '内格夫': '机枪', 'MAC-10': '冲锋枪', 'MP9': '冲锋枪',
    'MP7': '冲锋枪', 'MP5-SD': '冲锋枪', 'UMP-45': '冲锋枪', 'P90': '冲锋枪', 'PP-野牛': '冲锋枪',
    '格洛克 18 型': '手枪', 'USP 消音版': '手枪', 'P2000': '手枪', 'P250': '手枪', '沙漠之鹰': '手枪',
    'Tec-9': '手枪', 'CZ75-Auto': '手枪', 'R8 左轮手枪': '手枪', 'FN57': '手枪', '双持贝瑞塔': '手枪',
    '新星': '霰弹枪', 'XM1014': '霰弹枪', 'MAG-7': '霰弹枪', '截短霰弹枪': '霰弹枪'
  };

  function img(h, size) {
    if (!h) return '';
    return IMG_BASE + h + '/' + (size || '256fx256f');
  }
  // Steam CDN 一次拉几十张图时偶发失败，失败换尺寸并错峰重试，重试都失败才退成文字占位
  window.__imgFail = function (el) {
    var tries = +(el.getAttribute('data-rt') || 0);
    if (tries < 3) {
      el.setAttribute('data-rt', tries + 1);
      if (!el.getAttribute('data-base')) el.setAttribute('data-base', el.src.split('?')[0]);
      var base = el.getAttribute('data-base');
      var sizes = ['256fx256f', '360fx360f', '180fx180f'];
      var nb = base.replace(/\/\d+fx\d+f$/, '/' + sizes[tries % sizes.length]);
      setTimeout(function () {
        el.src = nb;
      }, 400 + tries * 900);
      return;
    }
    el.style.display = 'none';
    var p = el.parentNode;
    if (p) p.classList.add('nofoto');
  };
  function artImg(h, size, ph) {
    var u = img(h, size);
    if (!u) return '';
    return '<img src="' + u + '" data-base="' + u + '" alt="" loading="lazy" onerror="__imgFail(this)">';
  }
  // 有的请求会一直挂着不触发 onerror，超时也算失败，交给 __imgFail 换尺寸重试
  function rescueImgs() {
    var now = Date.now();
    [].forEach.call(document.querySelectorAll('img[data-base]'), function (im) {
      if (im.complete && im.naturalWidth > 0) { if (im.dataset.t0) im.removeAttribute('data-t0'); return; }
      if (!im.dataset.t0) { im.dataset.t0 = now; return; }
      if (now - (+im.dataset.t0) > 5000) { im.dataset.t0 = now; window.__imgFail(im); }
    });
  }

  /* ---------------- 存档 ---------------- */
  var S = {
    bal: 3000, inv: [], opens: 0, spent: 0, earned: 0, best: null,
    recent: {}, sound: true, fast: false, seedInv: 0, view: 'all'
  };
  function load() {
    try {
      var raw = localStorage.getItem(STORE);
      if (!raw) return;
      var o = JSON.parse(raw);
      Object.keys(S).forEach(function (k) { if (o[k] !== undefined) S[k] = o[k]; });
    } catch (e) { }
  }
  var saveTimer = 0;
  function save() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
      try { localStorage.setItem(STORE, JSON.stringify(S)); } catch (e) { }
    }, 200);
  }

  /* ---------------- 工具 ---------------- */
  function fmt(n) {
    var v = Number(n) || 0;
    var neg = v < 0;
    var s = Math.abs(v).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return (neg ? '-¥' : '¥') + s;
  }
  function round2(n) { return Math.round(n * 100) / 100; }
  function rand() {
    var a = new Uint32Array(1);
    (window.crypto || window.msCrypto).getRandomValues(a);
    return a[0] / 4294967296;
  }
  function uid() { return Date.now().toString(36) + Math.floor(rand() * 1e6).toString(36); }
  function $(id) { return document.getElementById(id); }
  function caseById(id) {
    for (var i = 0; i < DB.cases.length; i++) if (DB.cases[i].id === id) return DB.cases[i];
    return null;
  }
  function rareOf(c) {
    return c.rare.map(function (i) { return DB.rarePool[i]; });
  }
  function tierItems(c, r) {
    if (r === 4) return rareOf(c);
    return c.items.filter(function (i) { return i.r === r; });
  }
  function avgTier(c, r) {
    var t = tierItems(c, r);
    if (!t.length) return 0;
    var s = 0;
    for (var i = 0; i < t.length; i++) s += t[i].v;
    return s / t.length;
  }
  function evOf(c) {
    var ev = 0;
    for (var r = 0; r < 5; r++) ev += RAR[r].p * avgTier(c, r);
    return ev;
  }
  function weaponOf(name) {
    var s = name.split('|')[0].replace(/★/g, '').trim();
    return s;
  }
  function typeOf(name) {
    var w = weaponOf(name);
    if (TYPE_MAP[w]) return TYPE_MAP[w];
    if (/手套|裹手|手套（/.test(name)) return '手套';
    if (/刀|刺|爪|折叠|猎刀/.test(name)) return '刀';
    return '武器';
  }
  function dname(it) {
    if (!it.st) return it.n;
    if (it.n.charAt(0) === '★') return '★ StatTrak™ ' + it.n.replace(/^★\s*/, '');
    return 'StatTrak™ ' + it.n;
  }

  /* ---------------- 开箱核心 ---------------- */
  function rollRarity() {
    var x = rand();
    if (x < RAR[4].p) return 4;
    if (x < RAR[4].p + RAR[3].p) return 3;
    if (x < RAR[4].p + RAR[3].p + RAR[2].p) return 2;
    if (x < RAR[4].p + RAR[3].p + RAR[2].p + RAR[1].p) return 1;
    return 0;
  }
  function pick(arr) { return arr[Math.floor(rand() * arr.length)]; }

  function rollItem(c) {
    var r = rollRarity();
    var pool = tierItems(c, r);
    if (!pool.length) { r = 0; pool = tierItems(c, 0); }
    var base = pick(pool);
    // 官方 float：每件皮肤只在自己的 [min_float, max_float] 区间内均匀取值
    var f0 = (base.f0 == null ? 0 : base.f0);
    var f1 = (base.f1 == null ? 1 : base.f1);
    var fl = f0 + rand() * (f1 - f0);
    if (fl >= 1) fl = 0.99999999;
    if (fl < 0) fl = 0;
    var wear = WEAR[0];
    for (var i = 0; i < WEAR.length; i++) { if (fl < WEAR[i].max) { wear = WEAR[i]; break; } }
    // 官方：手套以及部分老皮肤不出 StatTrak™
    var st = !!base.s && rand() < 0.10;
    var val = round2(base.v * wear.m * (st ? 1.35 : 1));
    return {
      uid: uid(), n: base.n, r: r, h: base.h, cb: base.v,
      wear: wear.s, wn: wear.n, fl: fl, st: st,
      pat: Math.floor(rand() * 1000), val: val,
      cid: c.id, ts: Date.now()
    };
  }

  /* ---------------- 音效 ---------------- */
  var AC = null, NB = null;
  function ac() {
    if (!AC) {
      var C = window.AudioContext || window.webkitAudioContext;
      if (!C) return null;
      AC = new C();
    }
    if (AC.state === 'suspended') AC.resume();
    return AC;
  }
  function noise() {
    if (NB) return NB;
    var c = ac(); if (!c) return null;
    NB = c.createBuffer(1, Math.floor(c.sampleRate * 0.08), c.sampleRate);
    var d = NB.getChannelData(0);
    for (var i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
    return NB;
  }
  function tick(vol) {
    if (!S.sound) return;
    var c = ac(); if (!c) return;
    var src = c.createBufferSource(); src.buffer = noise(); if (!src.buffer) return;
    var hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 1600;
    var g = c.createGain();
    var v = Math.max(0.012, Math.min(0.14, vol));
    g.gain.setValueAtTime(v, c.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0008, c.currentTime + 0.045);
    src.connect(hp); hp.connect(g); g.connect(c.destination);
    src.start();
    src.stop(c.currentTime + 0.06);
  }
  function tone(freq, t0, dur, type, vol, slideTo) {
    var c = ac(); if (!c) return;
    var o = c.createOscillator(), g = c.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, c.currentTime + t0);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, c.currentTime + t0 + dur);
    g.gain.setValueAtTime(0.0001, c.currentTime + t0);
    g.gain.exponentialRampToValueAtTime(vol || 0.12, c.currentTime + t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + t0 + dur);
    o.connect(g); g.connect(c.destination);
    o.start(c.currentTime + t0);
    o.stop(c.currentTime + t0 + dur + 0.02);
  }
  function sfxOpen() {
    if (!S.sound) return;
    tone(160, 0, 0.28, 'sine', 0.16, 55);
    var c = ac(); if (!c) return;
    var src = c.createBufferSource(); src.buffer = noise(); if (!src.buffer) return;
    var bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.setValueAtTime(400, c.currentTime);
    bp.frequency.exponentialRampToValueAtTime(2600, c.currentTime + 0.4);
    var g = c.createGain();
    g.gain.setValueAtTime(0.09, c.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + 0.45);
    src.connect(bp); bp.connect(g); g.connect(c.destination);
    src.start(); src.stop(c.currentTime + 0.5);
  }
  function sfxReveal(r) {
    if (!S.sound) return;
    if (r === 0) { tone(392, 0, 0.22, 'triangle', 0.10); return; }
    if (r === 1) { tone(523, 0, 0.22, 'triangle', 0.11); tone(659, 0.07, 0.26, 'triangle', 0.10); return; }
    if (r === 2) {
      tone(523, 0, 0.2, 'triangle', 0.11); tone(659, 0.08, 0.2, 'triangle', 0.11);
      tone(784, 0.16, 0.36, 'triangle', 0.12); return;
    }
    if (r === 3) {
      tone(110, 0, 0.7, 'sine', 0.20, 60);
      tone(440, 0.05, 0.5, 'sawtooth', 0.06, 680);
      tone(554, 0.22, 0.5, 'triangle', 0.10);
      tone(659, 0.32, 0.6, 'triangle', 0.10);
      return;
    }
    tone(98, 0, 1.1, 'sine', 0.24, 50);
    var notes = [523, 659, 784, 1046, 1318, 1568];
    for (var i = 0; i < notes.length; i++) tone(notes[i], 0.06 + i * 0.075, 0.9, 'triangle', 0.10);
    tone(2093, 0.5, 1.2, 'sine', 0.05);
  }

  /* ---------------- 粒子 ---------------- */
  var fx = { ctx: null, parts: [], raf: 0, w: 0, h: 0 };
  function initFx() {
    var cv = $('fx');
    fx.ctx = cv.getContext('2d');
    resizeFx();
  }
  function resizeFx() {
    var cv = $('fx');
    fx.w = cv.width = window.innerWidth;
    fx.h = cv.height = window.innerHeight;
  }
  function burst(color, n) {
    if (!fx.ctx) return;
    n = n || 70;
    for (var i = 0; i < n; i++) {
      var a = rand() * Math.PI * 2, sp = 3 + rand() * 13;
      fx.parts.push({
        x: fx.w / 2, y: fx.h * 0.46,
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 5,
        life: 1, size: 2 + rand() * 4,
        c: rand() < 0.3 ? '#ffe6a1' : color
      });
    }
    if (!fx.raf) fx.raf = requestAnimationFrame(fxLoop);
  }
  function fxLoop() {
    var c = fx.ctx;
    c.clearRect(0, 0, fx.w, fx.h);
    for (var i = fx.parts.length - 1; i >= 0; i--) {
      var p = fx.parts[i];
      p.vy += 0.32; p.vx *= 0.99; p.x += p.vx; p.y += p.vy; p.life -= 0.012;
      if (p.life <= 0) { fx.parts.splice(i, 1); continue; }
      c.globalAlpha = Math.max(0, p.life);
      c.fillStyle = p.c;
      c.fillRect(p.x, p.y, p.size, p.size * 1.8);
    }
    c.globalAlpha = 1;
    if (fx.parts.length) fx.raf = requestAnimationFrame(fxLoop);
    else { fx.raf = 0; c.clearRect(0, 0, fx.w, fx.h); }
  }
  function flash(color) {
    var f = $('flash');
    f.style.background = 'radial-gradient(circle at 50% 50%, rgba(255,255,255,.95), ' + color + '66 30%, transparent 66%)';
    f.style.transition = 'none'; f.style.opacity = '0.95';
    requestAnimationFrame(function () {
      f.style.transition = 'opacity .75s ease-out';
      f.style.opacity = '0';
    });
  }

  /* ---------------- 视图 ---------------- */
  var route = { view: 'cases', cid: null };
  var opening = false;
  var current = null;

  function go(hash) { location.hash = hash; }

  var FILTERS = [
    { k: 'all', n: '全部', lo: 0, hi: 9999 },
    { k: 'y24', n: '2023 年后', lo: 2023, hi: 9999 },
    { k: 'y21', n: '2020–2022', lo: 2020, hi: 2022 },
    { k: 'y18', n: '2016–2019', lo: 2016, hi: 2019 },
    { k: 'y15', n: '2013–2015', lo: 2013, hi: 2015 }
  ];

  function renderFilters() {
    var box = $('caseFilters');
    if (!box) return;
    box.innerHTML = FILTERS.map(function (f) {
      var n = DB.cases.filter(function (c) { return c.y >= f.lo && c.y <= f.hi; }).length;
      return '<button data-view="' + f.k + '" class="' + (S.view === f.k ? 'on' : '') + '">' +
        f.n + '<span class="num"> ' + n + '</span></button>';
    }).join('');
    box.querySelectorAll('button').forEach(function (b) {
      b.onclick = function () { S.view = b.getAttribute('data-view'); save(); renderFilters(); renderCases(); };
    });
  }

  function renderCases() {
    var grid = $('caseGrid');
    var cur = FILTERS.filter(function (f) { return f.k === S.view; })[0] || FILTERS[0];
    var html = '';
    DB.cases.forEach(function (c) {
      if (c.y < cur.lo || c.y > cur.hi) return;
      var ev = evOf(c), cost = KEY_PRICE + c.p;
      var roi = Math.round(ev / cost * 100);
      var bars = '';
      for (var r = 0; r < 5; r++) {
        bars += '<i style="background:' + RAR[r].c + '"></i>';
      }
      html += '<a class="case-card" href="#/case/' + c.id + '">' +
        '<div class="case-art" data-ph="' + c.n + '"><span class="case-year num">' + c.y + '</span>' +
        artImg(c.img, '180fx180f') + '</div>' +
        '<div class="case-body">' +
        '<div class="case-name">' + c.n + '</div>' +
        '<div class="case-rar">' + bars + '</div>' +
        '<div class="case-foot">' +
        '<div class="case-price num">' + fmt(c.p).replace('.00', '') + '<small>箱子</small></div>' +
        '<div class="case-ev"><b>期望 ' + fmt(ev) + '</b>回报约 ' + roi + '%</div>' +
        '</div></div></a>';
    });
    grid.innerHTML = html;
  }

  function updateStats() {
    $('stOpens').textContent = S.opens;
    $('stSpent').textContent = fmt(S.spent);
    var invV = 0;
    S.inv.forEach(function (i) { invV += i.val; });
    $('stValue').textContent = fmt(invV);
    var pnl = S.earned + invV - S.spent;
    var box = $('stPnlBox');
    $('stPnl').textContent = (pnl >= 0 ? '+' : '') + fmt(pnl);
    box.className = 'stat ' + (pnl >= 0 ? 'pos' : 'neg');
    $('stBest').textContent = S.best ? fmt(S.best.val) : '—';
    $('stBest').title = S.best ? dname(S.best) : '';
    $('bal').textContent = fmt(S.bal);
    $('invCount').textContent = S.inv.length;
  }

  var preloaded = {};
  function preloadCase(c) {
    var hs = c.items.map(function (i) { return i.h; })
      .concat(rareOf(c).map(function (i) { return i.h; }));
    hs.forEach(function (h) {
      if (!h || preloaded[h]) return;
      preloaded[h] = 1;
      var im = new Image();
      im.src = img(h, '256fx256f');
    });
  }

  function renderOpen() {
    var c = current;
    if (!c) return;
    $('openTitle').innerHTML = c.n + '<em>' + c.y + ' · ' + c.items.length + ' 件常规 + ' + c.rare.length + ' 件稀有</em>';
    var cost = KEY_PRICE + c.p;
    $('openCost').innerHTML = '箱子 ' + fmt(c.p) + ' + 钥匙 ' + fmt(KEY_PRICE) + ' = <b>' + fmt(cost) + '</b>';
    $('crateImg').src = img(c.img, '360fx360f');
    $('crateImg').onerror = function () { this.style.display = 'none'; };
    $('crateName').textContent = c.n;
    var btn = $('btnOpen');
    btn.querySelector('.k').textContent = fmt(cost);
    btn.disabled = S.bal < cost;
    if (btn.disabled) btn.title = '余额不足'; else btn.title = '';
    var hint = $('crateHint');
    if (hint) {
      hint.textContent = btn.disabled ? '余额不足 · 点右上角 ＋ 补充模拟币' : '';
      hint.className = 'crate-hint' + (btn.disabled ? ' on' : '');
    }
    $('fastMode').checked = S.fast;
    var lg = '';
    for (var r = 4; r >= 0; r--) {
      lg += '<span><i style="background:' + RAR[r].c + '"></i>' + RAR[r].n + '<b>' + tierItems(c, r).length + '</b></span>';
    }
    $('crateLegend').innerHTML = lg;
    preloadCase(c);
    renderRecent();
  }

  function renderRecent() {
    var list = $('recentList');
    var arr = (current && S.recent[current.id]) || [];
    if (!arr.length) { list.innerHTML = '<div class="empty">还没有记录，开一个试试。</div>'; return; }
    var html = '';
    arr.forEach(function (it) {
      html += '<button class="ri" data-sell="' + it.uid + '" style="border-left-color:' + RAR[it.r].c + '">' +
        '<div class="art" data-ph="' + weaponOf(it.n) + '">' + artImg(it.h) + '</div>' +
        '<div class="nm">' + dname(it) + '</div>' +
        '<div class="vl num">' + fmt(it.val) + ' · ' + it.wear + '</div></button>';
    });
    list.innerHTML = html;
  }

  /* ---------------- 滚动动画 ---------------- */
  function fillReel(track, c, winner, winIdx, total) {
    var weights = [0.5, 0.28, 0.14, 0.06, 0.02];
    var html = '';
    for (var i = 0; i < total; i++) {
      var it = (i === winIdx) ? winner : null;
      if (!it) {
        var x = rand(), r = 0, acc = 0;
        for (var k = 0; k < 5; k++) { acc += weights[k]; if (x < acc) { r = k; break; } r = k; }
        var pool = tierItems(c, r);
        if (!pool.length) { r = 0; pool = tierItems(c, 0); }
        var b = pick(pool);
        it = { n: b.n, r: r, h: b.h, val: b.v, wear: '', st: false };
      }
      html += '<div class="rc">' +
        '<div class="bar" style="background:' + RAR[it.r].c + '"></div>' +
        '<div class="art" data-ph="' + weaponOf(it.n) + '">' + artImg(it.h) + '</div>' +
        '<div class="nm">' + (it.st ? 'StatTrak™ ' : '') + it.n + '</div>' +
        '<div class="band" style="background:' + RAR[it.r].c + '"><span>' + RAR[it.r].n + '</span></div>' +
        '</div>';
    }
    track.innerHTML = html;
  }

  function spin(c, winner, cb) {
    var track = $('reelTrack'), wrapEl = $('reelWrap');
    var total = 62;
    var winIdx = 50 + Math.floor(rand() * 6);
    fillReel(track, c, winner, winIdx, total);
    track.style.transform = 'translate3d(0,0,0)';

    var cardW = track.firstChild ? track.firstChild.getBoundingClientRect().width : 132;
    var step = cardW + 10;
    var wrapW = wrapEl.getBoundingClientRect().width;
    var jitter = (rand() * 2 - 1) * cardW * 0.26;
    var targetX = -(winIdx * step + cardW / 2 - wrapW / 2) + jitter;

    var dur = S.fast ? 1600 : 4400;
    var lastIdx = -1, start = performance.now();

    $('crate').classList.add('away');
    $('reelLayer').classList.add('on');

    function frame(now) {
      var t = Math.min(1, (now - start) / dur);
      var e = 1 - Math.pow(1 - t, 5);
      var x = targetX * e;
      track.style.transform = 'translate3d(' + x + 'px,0,0)';
      var idx = Math.floor(-x / step);
      if (idx !== lastIdx) {
        lastIdx = idx;
        var spd = 5 * Math.pow(1 - t, 4) * Math.abs(targetX) / dur;
        tick(Math.min(0.15, 0.035 + spd * 0.0022));
      }
      if (t < 1) requestAnimationFrame(frame);
      else {
        track.style.transform = 'translate3d(' + targetX + 'px,0,0)';
        setTimeout(cb, 300);
      }
    }
    requestAnimationFrame(frame);
  }

  /* ---------------- 开箱流程 ---------------- */
  function openCase() {
    if (opening || !current) return;
    var c = current;
    var cost = KEY_PRICE + c.p;
    if (S.bal < cost) { toast('余额不足，点右上角 + 补充模拟币'); return; }
    opening = true;
    S.bal = round2(S.bal - cost);
    S.spent = round2(S.spent + cost);
    S.opens++;
    updateStats(); save();

    var winner = rollItem(c);
    $('resultLayer').classList.remove('on');
    sfxOpen();

    setTimeout(function () {
      spin(c, winner, function () {
        showResult(c, winner);
        opening = false;
      });
    }, 260);
  }

  function showResult(c, it) {
    S.inv.push(it);
    if (!S.recent[c.id]) S.recent[c.id] = [];
    S.recent[c.id].unshift(it);
    if (S.recent[c.id].length > 14) S.recent[c.id].length = 14;
    if (!S.best || it.val > S.best.val) S.best = it;
    save(); updateStats(); renderRecent();

    var r = RAR[it.r];
    var pct = Math.max(0, Math.min(100, it.fl * 100));
    var card = $('resCard');
    card.style.setProperty('--rar', r.c);
    card.innerHTML =
      '<div class="res-ribbon">' + r.n + ' · ' + typeOf(it.n) + '</div>' +
      '<div class="res-art" data-ph="' + weaponOf(it.n) + '">' + artImg(it.h) + '</div>' +
      '<div class="res-name">' + (it.st ? '<span class="res-st">StatTrak™</span> ' : '') + it.n + '</div>' +
      '<div class="res-meta">' +
      '<span class="pill wear">' + it.wn + '</span>' +
      '<span class="pill num">' + it.fl.toFixed(8) + '</span>' +
      '<span class="pill num">图案 #' + it.pat + '</span>' +
      '</div>' +
      '<div class="floatbar"><i style="left:' + pct + '%"></i></div>' +
      '<div class="res-price">' + fmt(it.val) + '</div>' +
      '<div class="res-btns">' +
      '<button class="btn sell" data-sell="' + it.uid + '">出售<b class="p num">' + fmt(it.val) + '</b></button>' +
      '<button class="btn again" data-again="1">再开一个</button>' +
      '</div>';
    $('resultLayer').classList.add('on');
    $('reelLayer').classList.remove('on');
    $('crate').classList.add('away');
    sfxReveal(it.r);
    if (it.r >= 3) {
      flash(r.c);
      burst(r.c, it.r === 4 ? 130 : 80);
    }
    if (it.r === 4) toast('★ 非凡！你开出了 ' + it.n);
  }

  function resetStage() {
    $('resultLayer').classList.remove('on');
    $('reelLayer').classList.remove('on');
    var crate = $('crate');
    crate.classList.remove('away');
    renderOpen();
  }

  /* ---------------- 出售 ---------------- */
  function sell(uid) {
    for (var i = 0; i < S.inv.length; i++) {
      if (S.inv[i].uid === uid) {
        var it = S.inv.splice(i, 1)[0];
        S.bal = round2(S.bal + it.val);
        S.earned = round2(S.earned + it.val);
        toast('已出售 ' + dname(it) + ' · ' + fmt(it.val));
        // 同步从最近记录里移除
        if (S.recent[it.cid]) {
          S.recent[it.cid] = S.recent[it.cid].filter(function (x) { return x.uid !== uid; });
        }
        save(); updateStats();
        if (current) renderOpen();
        if ($('invModal').classList.contains('on')) renderInv();
        if ($('resultLayer').classList.contains('on')) {
          // 结果卡上的物品已卖出：关闭结果层
          $('resultLayer').classList.remove('on');
          $('reelLayer').classList.remove('on');
          $('crate').classList.remove('away');
        }
        return;
      }
    }
  }

  /* ---------------- 背包 ---------------- */
  function renderInv() {
    var grid = $('invGrid');
    var total = 0;
    S.inv.forEach(function (i) { total += i.val; });
    $('invSub').textContent = S.inv.length + ' 件 · 估值 ' + fmt(total);
    if (!S.inv.length) {
      grid.innerHTML = '<div class="empty" style="grid-column:1/-1">背包是空的，去开箱吧。</div>';
      return;
    }
    var sorted = S.inv.slice().sort(function (a, b) { return b.val - a.val; });
    var html = '';
    sorted.forEach(function (it) {
      html += '<div class="inv" style="border-left-color:' + RAR[it.r].c + '">' +
        '<div class="art" data-ph="' + weaponOf(it.n) + '">' + artImg(it.h) + '</div>' +
        '<div class="mid"><div class="nm">' + dname(it) + '</div>' +
        '<div class="wear">' + it.wn + (it.st ? ' · ST' : '') + '</div>' +
        '<div class="vl num">' + fmt(it.val) + '</div></div>' +
        '<button data-sell="' + it.uid + '" title="出售">¥</button></div>';
    });
    grid.innerHTML = html;
  }

  function sellAll() {
    if (!S.inv.length) return;
    var total = 0;
    S.inv.forEach(function (i) { total += i.val; });
    S.bal = round2(S.bal + total);
    S.earned = round2(S.earned + total);
    S.inv = [];
    S.recent = {};
    save(); updateStats(); renderInv(); renderRecent();
    toast('已出售全部物品，到账 ' + fmt(total));
  }

  /* ---------------- 概率公示 ---------------- */
  var oddsSel = null;
  function renderOdds() {
    var c = caseById(oddsSel) || current || DB.cases[0];
    oddsSel = c.id;
    var body = '<div class="selrow"><span>选择武器箱</span><select class="sel" id="oddsCase">';
    DB.cases.forEach(function (x) {
      body += '<option value="' + x.id + '"' + (x.id === c.id ? ' selected' : '') + '>' + x.n + '</option>';
    });
    body += '</select><b class="num">' + c.y + '</b></div>';
    for (var r = 4; r >= 0; r--) {
      var items = tierItems(c, r);
      body += '<div class="odds-row">' +
        '<span class="dot" style="background:' + RAR[r].c + '"></span>' +
        '<span class="nm">' + RAR[r].n + '</span>' +
        '<span class="pc num">' + (RAR[r].p * 100).toFixed(2) + '%</span>' +
        '<span class="cnt">' + items.length + ' 件 · 均摊</span>' +
        '</div>';
    }
    body += '<div class="chips">';
    for (var q = 4; q >= 0; q--) {
      var list = tierItems(c, q);
      var seen = {}, shown = 0, extra = 0, total = 0;
      list.forEach(function (it) {
        if (seen[it.n]) return;
        seen[it.n] = 1; total++;
        if (shown >= 14) { extra++; return; }
        shown++;
        body += '<span class="chip" style="border-color:' + RAR[q].c + '55;color:' + RAR[q].c + '">' + it.n + '</span>';
      });
      if (extra) {
        body += '<span class="chip" style="color:var(--dim2)">…以及另外 ' + extra + ' 件' + RAR[q].n + '</span>';
      }
    }
    body += '</div>';
    body += '<div class="note">' +
      '概率取自 Valve 中国区运营方完美世界（Perfect World）的官方公示，未做四舍五入：军规级 79.923%、受限 15.985%、保密 3.197%、隐秘 0.639%、非凡（★ 稀有特殊物品）0.256%（约 391 次一次），同档位内各物品等概率。该公示自 2017 年发布，至 2026 年 12 月仍适用于所有需钥匙的武器箱。' +
      '每件物品随机生成 0.00000000–0.99999999 的磨损值（决定崭新出厂 / 略有磨损 / 久经沙场 / 破损不堪 / 战痕累累）与 0–999 的图案模板，' +
      'StatTrak™ 出现概率 10%（估值 ×1.35），手套按官方规则不会出现 StatTrak™。<br>' +
      '武器箱与皮肤清单来自 ByMykel/CSGO-API（跟随游戏文件更新），含 2025-03-31 上线的热潮武器箱 —— 这是目前官方最新的一口需钥匙武器箱；2026 年 Valve 未再推出新武器箱，新内容改走终端机（Genesis 2025-09、Dead Hand 2026-03）。<br>' +
      '本站为单机模拟器，钥匙按官方 2.49 美元折算 ¥17 计价；所有“估值”为模拟数值，不代表 Steam 社区市场真实成交价，也不涉及任何真实支付或交易。' +
      '<br><button class="btn ghost" id="btnReset" style="margin-top:12px;padding:6px 12px;flex:0 0 auto">重置模拟存档</button>' +
      '</div>';
    $('oddsSub').textContent = '共 ' + DB.cases.length + ' 个武器箱';
    $('oddsBody').innerHTML = body;
    var sel = $('oddsCase');
    if (sel) sel.onchange = function () { oddsSel = this.value; renderOdds(); };
    var rb = $('btnReset');
    if (rb) rb.onclick = function () {
      if (!confirm('确定清空余额、背包和统计？')) return;
      localStorage.removeItem(STORE);
      location.reload();
    };
  }

  /* ---------------- toast ---------------- */
  var toastTimer = 0;
  function toast(msg) {
    var t = $('toast');
    t.textContent = msg;
    t.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('on'); }, 2200);
  }

  /* ---------------- 路由 ---------------- */
  function routeNow() {
    var h = location.hash || '#/';
    var m = h.match(/^#\/case\/(.+)$/);
    if (m) {
      var c = caseById(decodeURIComponent(m[1]));
      if (!c) { go('#/'); return; }
      if (!current || current.id !== c.id) {
        current = c;
        resetStage();
      }
      $('viewCases').style.display = 'none';
      $('viewOpen').style.display = '';
      $('tabCases').classList.remove('active');
      renderOpen();
      window.scrollTo(0, 0);
    } else {
      current = null;
      $('viewOpen').style.display = 'none';
      $('viewCases').style.display = '';
      $('tabCases').classList.add('active');
      updateStats();
    }
  }

  /* ---------------- 事件 ---------------- */
  function bind() {
    window.addEventListener('hashchange', routeNow);

    $('btnOpen').addEventListener('click', openCase);
    $('resultLayer').addEventListener('click', function (e) {
      if (e.target !== this) return;
      this.classList.remove('on');
      $('reelLayer').classList.remove('on');
      $('crate').classList.remove('away');
    });
    $('fastMode').addEventListener('change', function () {
      S.fast = this.checked; save();
    });

    $('addMoney').addEventListener('click', function () {
      S.bal = round2(S.bal + 1000);
      save(); updateStats();
      toast('已补充 1000 模拟币（不涉及真实支付）');
      renderOpen();
    });

    $('soundBtn').addEventListener('click', function () {
      S.sound = !S.sound;
      this.classList.toggle('off', !S.sound);
      save();
      if (S.sound) tick(0.06);
    });

    $('tabInv').addEventListener('click', function () { renderInv(); $('invModal').classList.add('on'); });
    $('tabOdds').addEventListener('click', function () { renderOdds(); $('oddsModal').classList.add('on'); });
    $('sellAll').addEventListener('click', sellAll);

    document.addEventListener('click', function (e) {
      var t = e.target.closest ? e.target.closest('[data-close]') : null;
      if (t) {
        var id = t.getAttribute('data-close');
        $(id === 'inv' ? 'invModal' : 'oddsModal').classList.remove('on');
        return;
      }
      var s = e.target.closest ? e.target.closest('[data-sell]') : null;
      if (s) { sell(s.getAttribute('data-sell')); return; }
      var a = e.target.closest ? e.target.closest('[data-again]') : null;
      if (a) {
        $('resultLayer').classList.remove('on');
        $('reelLayer').classList.remove('on');
        $('crate').classList.remove('away');
        setTimeout(openCase, 120);
        return;
      }
    });

    document.addEventListener('keydown', function (e) {
      if (e.code !== 'Space') return;
      if ($('invModal').classList.contains('on') || $('oddsModal').classList.contains('on')) return;
      if ($('viewOpen').style.display !== 'none' && !opening) {
        e.preventDefault();
        if ($('resultLayer').classList.contains('on')) {
          $('resultLayer').classList.remove('on');
          $('reelLayer').classList.remove('on');
          $('crate').classList.remove('away');
        } else {
          openCase();
        }
      }
    });

    window.addEventListener('resize', function () { resizeFx(); });
  }

  /* ---------------- 启动 ---------------- */
  load();
  initFx();
  renderFilters();
  renderCases();
  setInterval(rescueImgs, 3000);
  if ($('subLine')) {
    $('subLine').textContent = '全部 ' + DB.cases.length + ' 口需钥匙武器箱 · ' +
      DB.rarePool.length + ' 件刀 / 手套 · 概率照完美世界公示';
  }
  updateStats();
  bind();
  $('soundBtn').classList.toggle('off', !S.sound);
  if (location.hash) routeNow();
})();
