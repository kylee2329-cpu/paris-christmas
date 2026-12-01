/* Noël à Paris — 살아있는 파리 크리스마스 광장
   canvas 장면 + Web Audio 크리스마스 재즈/샹송 엔진 (외부 음원 없음) */
(() => {
  'use strict';

  // ─────────────────────────────── utils
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const lerp = (a, b, t) => a + (b - a) * t;
  const TAU = Math.PI * 2;
  const rnd = (a = 1, b = 1) => a + Math.random() * (b - a);
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  const L = window.PARIS_LIGHTS;
  const SPRITES = {
    monsieur:  'assets/sp-monsieur.webp',
    'maman-fille': 'assets/sp-maman-fille.webp',
    chien:     'assets/sp-chien.webp',
    mamie:     'assets/sp-mamie.webp',
    accordeon: 'assets/sp-accordeon.webp'
  };

  const SCENE_DEF = {
    wide: {
      src: 'assets/bg-wide.jpg',
      tree: { apex: 0.288, base: 0.712, halfApex: 0.012, halfBase: 0.088, cx: 0.5156 }
    },
    portrait: {
      src: 'assets/bg-portrait.jpg',
      tree: { apex: 0.272, base: 0.655, halfApex: 0.02, halfBase: 0.145, cx: 0.4883 }
    }
  };

  // ─────────────────────────────── canvas
  const canvas = document.getElementById('stage');
  const ctx = canvas.getContext('2d', { alpha: false, desynchronized: true });
  ctx.imageSmoothingQuality = 'high';
  let cw = 0, ch = 0, dpr = 1;

  const cam = { sc: 1, ox: 0, oy: 0, z: 1, dx: 0, dy: 0, cx: 0, cy: 0 };
  let sceneKey = 'wide';
  let scene = null;

  function currentSceneKey() {
    const ar = cw / Math.max(1, ch);
    return ar < 1.02 ? 'portrait' : 'wide';
  }

  function buildScene(key) {
    const def = SCENE_DEF[key];
    const data = L[key];
    const img = assets[def.src];
    const s = {
      key, img, w: data.w, h: data.h, walk: data.walk,
      lamps: data.lamps, chimneys: data.chimneys, star: data.star,
      tree: def.tree, lights: (data.points || []).slice()
    };
    // 트리 전구를 절차적으로 채운다 (그림 위에 자연스럽게 흩뿌림)
    const R = mulberry32(key === 'wide' ? 1212 : 878);
    const t = s.tree;
    for (let i = 0; i < 74; i++) {
      const u = Math.pow(R(), 0.72);               // 위쪽에 조금 더 촘촘히
      const y = lerp(t.apex, t.base - 0.01, u);
      const half = lerp(t.halfApex, t.halfBase, u) * 0.92;
      const x = t.cx + (R() * 2 - 1) * half;
      s.lights.push({
        x, y, r: 0.0034 + R() * 0.0022, i: 0.5 + R() * 0.5, k: 'tree',
        ph: R() * TAU, sp: 0.9 + R() * 2.2
      });
    }
    s.lights.forEach((p, i) => {
      if (p.ph === undefined) p.ph = (i * 2.399) % TAU;
      if (p.sp === undefined) p.sp = p.k === 'tree' ? 1.1 + (i % 7) * 0.22 : 0.22 + (i % 5) * 0.07;
    });
    return s;
  }

  function resize() {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    cw = window.innerWidth;
    ch = window.innerHeight;
    canvas.width = Math.round(cw * dpr);
    canvas.height = Math.round(ch * dpr);
    canvas.style.width = cw + 'px';
    canvas.style.height = ch + 'px';
    const key = currentSceneKey();
    const changed = key !== sceneKey;
    if (changed) sceneKey = key;
    if (assets[SCENE_DEF[key].src] && (changed || !scene)) {
      scene = buildScene(key);
      spawnSmoke();
    }
    layoutCamera();
  }

  function layoutCamera() {
    if (!scene) return;
    const s = scene;
    const sc = Math.max(cw / s.w, ch / s.h);
    cam.sc = sc;
    cam.ox = (cw - s.w * sc) / 2;
    cam.oy = (ch - s.h * sc) / 2;
    if (s.h * sc > ch + 0.5) cam.oy = ch - s.h * sc;   // 아래(광장)를 기준으로
  }

  let camT = 0;
  function updateCamera(dt) {
    camT += dt;
    cam.z = 1 + 0.008 * Math.sin(camT * 0.037);
    cam.dx = Math.sin(camT * 0.051 + 0.7) * 5;
    cam.dy = Math.cos(camT * 0.043) * 3;
    cam.cx = cw / 2 + cam.dx;
    cam.cy = ch / 2 + cam.dy;
  }
  const sx = nx => cam.cx + cam.z * (cam.ox + nx * scene.w * cam.sc - cw / 2);
  const sy = ny => cam.cy + cam.z * (cam.oy + ny * scene.h * cam.sc - ch / 2);

  // ─────────────────────────────── assets
  const assets = {};
  function loadImage(src) {
    return new Promise((res, rej) => {
      const im = new Image();
      im.decoding = 'async';
      im.onload = () => { assets[src] = im; res(im); };
      im.onerror = () => rej(new Error('load ' + src));
      im.src = src;
    });
  }

  // ─────────────────────────────── glow sprites
  function makeGlow(size, r, g, b) {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const x = c.getContext('2d');
    const grad = x.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    grad.addColorStop(0, `rgba(${r},${g},${b},1)`);
    grad.addColorStop(0.18, `rgba(${r},${g},${b},.72)`);
    grad.addColorStop(0.42, `rgba(${r},${g},${b},.28)`);
    grad.addColorStop(0.72, `rgba(${r},${g},${b},.07)`);
    grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
    x.fillStyle = grad;
    x.fillRect(0, 0, size, size);
    return c;
  }
  const GLOW = {
    warm: makeGlow(128, 255, 214, 150),
    gold: makeGlow(128, 255, 236, 190),
    soft: makeGlow(128, 255, 226, 176)
  };
  const PUFF = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const x = c.getContext('2d');
    const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(226,232,244,.34)');
    g.addColorStop(0.45, 'rgba(210,220,236,.16)');
    g.addColorStop(1, 'rgba(200,212,232,0)');
    x.fillStyle = g; x.fillRect(0, 0, 128, 128);
    return c;
  })();
  const FLAKE = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const x = c.getContext('2d');
    const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.35, 'rgba(255,255,255,.85)');
    g.addColorStop(0.7, 'rgba(246,250,255,.22)');
    g.addColorStop(1, 'rgba(240,246,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    return c;
  })();
  const BOKEH = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const x = c.getContext('2d');
    const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,252,244,.5)');
    g.addColorStop(0.55, 'rgba(255,250,240,.22)');
    g.addColorStop(1, 'rgba(255,250,240,0)');
    x.fillStyle = g; x.fillRect(0, 0, 128, 128);
    return c;
  })();

  // ─────────────────────────────── snow
  const snow = { far: [], mid: [], near: [], bokeh: [] };
  function seedSnow() {
    snow.far = []; snow.mid = []; snow.near = []; snow.bokeh = [];
    const mk = (n, layer, cfg) => {
      for (let i = 0; i < n; i++) {
        layer.push({
          x: Math.random() * cw, y: Math.random() * ch,
          r: rnd(cfg.r[0], cfg.r[1]), v: rnd(cfg.v[0], cfg.v[1]),
          a: rnd(cfg.a[0], cfg.a[1]), sway: rnd(6, 22), ph: Math.random() * TAU,
          sp: rnd(0.4, 1.5)
        });
      }
    };
    mk(Math.round(cw * ch / 22000), snow.far, { r: [0.5, 1.1], v: [10, 20], a: [0.22, 0.45] });
    mk(Math.round(cw * ch / 34000), snow.mid, { r: [1.1, 2.1], v: [22, 38], a: [0.35, 0.7] });
    mk(Math.round(cw * ch / 56000), snow.near, { r: [2.2, 3.8], v: [42, 68], a: [0.5, 0.9] });
    mk(Math.round(cw * ch / 190000), snow.bokeh, { r: [5, 11], v: [18, 30], a: [0.10, 0.22] });
    snow.bokeh.forEach(f => f.sp *= 0.5);
  }

  function drawSnow(dt, t) {
    const wind = Math.sin(t * 0.13) * 0.55 + Math.sin(t * 0.41 + 1.7) * 0.28;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const layer of [snow.far, snow.mid, snow.near]) {
      for (const f of layer) {
        f.y += f.v * dt;
        f.x += (wind * f.v * 0.42 + Math.sin(t * f.sp + f.ph) * f.sway * dt);
        if (f.y > ch + 12) { f.y = -12; f.x = Math.random() * cw; }
        if (f.x < -14) f.x = cw + 10; else if (f.x > cw + 14) f.x = -10;
        const s = f.r * 2.6;
        ctx.globalAlpha = f.a;
        ctx.drawImage(FLAKE, f.x - s / 2, f.y - s / 2, s, s);
      }
    }
    // 가까운 보케 눈송이 (살짝 흐릿하고 느리게)
    ctx.globalCompositeOperation = 'source-over';
    for (const f of snow.bokeh) {
      f.y += f.v * dt; f.x += Math.sin(t * 0.3 + f.ph) * 4 * dt + wind * 6 * dt;
      if (f.y > ch + 30) { f.y = -30; f.x = Math.random() * cw; }
      const s = f.r * 2.2;
      ctx.globalAlpha = f.a;
      ctx.drawImage(BOKEH, f.x - s / 2, f.y - s / 2, s, s);
    }
    ctx.restore();
  }

  // ─────────────────────────────── lights
  let lightT = 0;
  function drawLights(dt) {
    if (!scene) return;
    lightT += dt;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const p of scene.lights) {
      const kind = p.k;
      let base, amp, rad;
      if (kind === 'tree') { base = 0.13; amp = 0.26; rad = p.r * 1.5; }
      else if (kind === 'lamp') { base = 0.16; amp = 0.10; rad = p.r * 1.6; }
      else { base = 0.085; amp = 0.075; rad = p.r * 1.15; }
      const tw = 0.5 + 0.5 * Math.sin(lightT * p.sp + p.ph);
      const flick = 0.85 + 0.15 * Math.sin(lightT * 7.3 + p.ph * 3.1);
      const a = (base + amp * tw * p.i) * flick;
      if (a <= 0.004) continue;
      const X = sx(p.x), Y = sy(p.y);
      const R = Math.max(2.5, rad * scene.h * cam.sc * cam.z);
      if (X < -R || X > cw + R || Y < -R || Y > ch + R) continue;
      ctx.globalAlpha = Math.min(0.85, a);
      ctx.drawImage(GLOW.soft, X - R, Y - R, R * 2, R * 2);
    }
    // 가로등 큰 번짐
    for (const lp of scene.lamps) {
      const pulse = 0.94 + 0.06 * Math.sin(lightT * 0.9 + lp.x * 20);
      const R = lp.r * scene.h * cam.sc * cam.z;
      const X = sx(lp.x), Y = sy(lp.y);
      ctx.globalAlpha = 0.20 * lp.i * pulse;
      ctx.drawImage(GLOW.warm, X - R, Y - R, R * 2, R * 2);
      ctx.globalAlpha = 0.32 * lp.i;
      const r2 = R * 0.34;
      ctx.drawImage(GLOW.gold, X - r2, Y - r2, r2 * 2, r2 * 2);
    }
    // 트리 꼭대기 별
    const st = scene.star;
    const pulse = 0.72 + 0.28 * Math.sin(lightT * 0.85);
    const R = scene.h * cam.sc * cam.z * 0.055 * (0.9 + 0.1 * pulse);
    ctx.globalAlpha = 0.34 * pulse;
    ctx.drawImage(GLOW.gold, sx(st.x) - R, sy(st.y) - R, R * 2, R * 2);
    ctx.restore();
  }

  // ─────────────────────────────── chimney smoke
  const smoke = [];
  function spawnSmoke() {
    smoke.length = 0;
    if (!scene) return;
    for (const c of scene.chimneys) {
      const n = 5;
      for (let i = 0; i < n; i++) {
        smoke.push({ cx: c.x, cy: c.y, s: c.s, t: i / n, speed: rnd(0.055, 0.085), drift: rnd(-0.004, 0.012), wob: Math.random() * TAU });
      }
    }
  }
  function drawSmoke(dt, t) {
    ctx.save();
    for (const p of smoke) {
      p.t += dt * p.speed;
      if (p.t > 1) { p.t -= 1; p.wob = Math.random() * TAU; }
      const life = p.t;
      const y = p.cy - life * 0.16;
      const x = p.cx + life * life * p.drift * 8 + Math.sin(t * 0.6 + p.wob) * 0.004 * life;
      const R = (0.012 + life * 0.05) * p.s * scene.h * cam.sc * cam.z;
      const a = Math.sin(Math.min(1, life) * Math.PI) * 0.5;
      if (a <= 0.01) continue;
      ctx.globalAlpha = a * 0.5;
      const X = sx(x), Y = sy(y);
      ctx.drawImage(PUFF, X - R, Y - R, R * 2, R * 2);
    }
    ctx.restore();
  }

  // ─────────────────────────────── walkers
  const WALKERS = [
    { s: 'monsieur',    y: 0.918, x: 0.14, dir: 1,  spd: 0.0175, k: 1.00, pause: 0 },
    { s: 'maman-fille', y: 0.962, x: 0.66, dir: -1, spd: 0.0140, k: 1.02, pause: 0 },
    { s: 'chien',       y: 0.876, x: 0.42, dir: 1,  spd: 0.0210, k: 0.97, pause: 0 },
    { s: 'mamie',       y: 0.940, x: 0.30, dir: -1, spd: 0.0125, k: 0.94, pause: 0 },
    { s: 'accordeon',   y: 0.898, x: 0.86, dir: -1, spd: 0.0090, k: 1.00, pause: 1.6 }
  ];
  const walkers = WALKERS.map(w => ({
    ...w, phase: Math.random() * TAU, bob: 0, sway: 0, wait: Math.random() * 2
  }));

  function walkerHeight(w) {
    const wk = scene.walk;
    const t = clamp((w.y - wk.yFar) / (wk.yNear - wk.yFar), 0, 1);
    return lerp(wk.hFar, wk.hNear, t) * scene.h * w.k;
  }

  function updateWalkers(dt) {
    const wk = scene.walk;
    for (const w of walkers) {
      if (w.wait > 0) {
        w.wait -= dt;
        w.sway *= 0.94;
        w.bob *= 0.9;
        continue;
      }
      const h = walkerHeight(w);
      const stride = Math.max(40, h * 0.62);
      w.x += w.dir * (w.spd * dt);
      const stepsPerSec = clamp(w.spd * scene.w / stride, 0.55, 1.5);
      w.phase += stepsPerSec * Math.PI * dt;
      const sp = Math.abs(Math.sin(w.phase));
      w.bob = -sp * h * 0.016;
      w.sway = Math.sin(w.phase) * 0.021;
      if (w.x > wk.x1) { w.x = wk.x1; w.dir = -1; w.wait = rnd(0.3, 1.4); }
      if (w.x < wk.x0) { w.x = wk.x0; w.dir = 1; w.wait = rnd(0.3, 1.4); }
      if (Math.random() < dt * 0.045) w.wait = rnd(1.2, 3.6);
    }
  }

  function drawWalkers() {
    if (!scene) return;
    const order = [...walkers].sort((a, b) => a.y - b.y);
    for (const w of order) {
      const img = assets[SPRITES[w.s]];
      if (!img) continue;
      const h = walkerHeight(w) * cam.sc * cam.z;
      const wd = h * img.width / img.height;
      const X = sx(w.x), Y = sy(w.y);
      if (X < -wd || X > cw + wd) continue;

      // 발밑 그림자
      const sa = 0.34 * (1 - Math.min(0.5, Math.abs(w.bob) / (h * 0.04)));
      const sw = wd * 0.62, sh = h * 0.055;
      ctx.save();
      ctx.translate(X, Y);
      ctx.scale(1, sh / sw);
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, sw);
      g.addColorStop(0, `rgba(24,30,58,${sa})`);
      g.addColorStop(0.55, `rgba(24,30,58,${sa * 0.45})`);
      g.addColorStop(1, 'rgba(24,30,58,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(0, 0, sw, 0, TAU); ctx.fill();
      ctx.restore();

      // 아이 랜턴 불빛
      if (w.s === 'maman-fille') {
        const lx = X + w.dir * (0.70 - 0.5) * wd;
        const ly = Y - h * 0.25;
        const R = h * 0.13 * (1 + 0.06 * Math.sin(lightT * 2.1));
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.30;
        ctx.drawImage(GLOW.warm, lx - R, ly - R, R * 2, R * 2);
        ctx.restore();
      }

      ctx.save();
      ctx.translate(X, Y + w.bob);
      ctx.rotate(w.sway);
      ctx.scale(w.dir, 1);
      ctx.drawImage(img, -wd / 2, -h, wd, h);
      ctx.restore();
    }
  }

  // ─────────────────────────────── frame
  let last = 0, raf = 0, running = false, tGlobal = 0;

  function frame(now) {
    if (!running) return;
    const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
    last = now;
    tGlobal += dt;
    render(dt, tGlobal);
    raf = requestAnimationFrame(frame);
  }

  function render(dt, t) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#070d1c';
    ctx.fillRect(0, 0, cw, ch);
    updateCamera(dt);

    if (scene && scene.img) {
      const s = scene;
      ctx.save();
      ctx.translate(cam.cx, cam.cy);
      ctx.scale(cam.z, cam.z);
      ctx.translate(-cw / 2, -ch / 2);
      ctx.drawImage(s.img, cam.ox, cam.oy, s.w * cam.sc, s.h * cam.sc);
      ctx.restore();

      drawLights(dt);
      drawSmoke(dt, t);
      updateWalkers(dt);
      drawWalkers();
      drawSnow(dt, t);
    }
  }

  function startLoop() {
    if (running) return;
    running = true;
    last = performance.now();
    raf = requestAnimationFrame(frame);
  }
  function stopLoop() {
    running = false;
    cancelAnimationFrame(raf);
  }

  // ─────────────────────────────── AUDIO
  const TRACKS = [
    {
      id: 'waltz', name: '발스 드 노엘 · 크리스마스 왈츠',
      bpm: 108, meter: 3, swing: 0,
      prog: [[0, 'maj7'], [9, 'm7'], [2, 'm7'], [7, '7'], [0, 'maj7'], [9, '7'], [2, 'm7'], [7, '7']],
      style: 'waltz'
    },
    {
      id: 'swing', name: '샹젤리제 스윙',
      bpm: 122, meter: 4, swing: 0.64,
      prog: [[5, '6'], [2, 'm7'], [7, 'm7'], [0, '7'], [9, 'm7'], [2, '7'], [7, 'm7'], [0, '7']],
      style: 'swing'
    },
    {
      id: 'slow', name: '몽마르트르의 자정',
      bpm: 78, meter: 3, swing: 0,
      prog: [[4, 'm9'], [0, 'maj7'], [9, 'm7'], [11, '7'], [4, 'm9'], [9, 'm7'], [0, 'maj7'], [11, '7']],
      style: 'slow'
    },
    {
      id: 'bossa', name: '눈송이 보사노바',
      bpm: 96, meter: 4, swing: 0,
      prog: [[0, 'maj7'], [9, '7'], [2, 'm7'], [7, '7'], [4, 'm7'], [9, '7'], [2, 'm7'], [7, '7']],
      style: 'bossa'
    }
  ];
  const QUAL = {
    'maj7': [0, 4, 7, 11], 'm7': [0, 3, 7, 10], '7': [0, 4, 7, 10],
    'm9': [0, 3, 7, 10, 14], '6': [0, 4, 7, 9]
  };

  const Music = {
    ctx: null, master: null, comp: null, analyser: null, revSend: null,
    playing: false, started: false, trackIdx: 0, ready: false,
    n: 0, startAt: 0, timer: 0, melody: [], gen: 0,
    fire: null, fireOn: false, fireTimer: 0, noiseBuf: null,

    init() {
      if (this.ctx) return;
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const a = new AC({ latencyHint: 'playback' });
      this.ctx = a;

      const master = a.createGain(); master.gain.value = 0;
      const comp = a.createDynamicsCompressor();
      comp.threshold.value = -18; comp.knee.value = 22; comp.ratio.value = 3.4;
      comp.attack.value = 0.008; comp.release.value = 0.28;
      const ana = a.createAnalyser(); ana.fftSize = 2048; ana.smoothingTimeConstant = 0.75;
      master.connect(comp); comp.connect(ana); ana.connect(a.destination);
      this.master = master; this.comp = comp; this.analyser = ana;

      // 따뜻한 룸 리버브
      const conv = a.createConvolver();
      conv.buffer = this.makeIR(2.9, 2.4);
      const rev = a.createGain(); rev.gain.value = 0.30;
      const revFilt = a.createBiquadFilter(); revFilt.type = 'lowpass'; revFilt.frequency.value = 4200;
      conv.connect(revFilt); revFilt.connect(rev); rev.connect(master);
      this.revSend = conv;

      // 화이트 노이즈 버퍼 (드럼 브러시/벽난로)
      const len = Math.floor(a.sampleRate * 2);
      const nb = a.createBuffer(1, len, a.sampleRate);
      const nd = nb.getChannelData(0);
      for (let i = 0; i < len; i++) nd[i] = Math.random() * 2 - 1;
      this.noiseBuf = nb;

      this.ready = true;
    },

    makeIR(dur, decay) {
      const a = this.ctx, rate = a.sampleRate, len = Math.floor(rate * dur);
      const buf = a.createBuffer(2, len, rate);
      for (let ch = 0; ch < 2; ch++) {
        const d = buf.getChannelData(ch);
        let lp = 0;
        for (let i = 0; i < len; i++) {
          const k = i / len;
          const env = Math.pow(1 - k, decay) * 0.7;
          lp = lp * 0.72 + (Math.random() * 2 - 1) * 0.28;   // 부드럽게 깎인 잔향
          d[i] = lp * env;
        }
        // 초기 반사 몇 개
        for (let r = 0; r < 7; r++) {
          const idx = Math.floor((0.012 + Math.random() * 0.05) * rate);
          d[idx] += (Math.random() * 0.6 + 0.2) * (Math.random() < 0.5 ? -1 : 1);
        }
      }
      return buf;
    },

    // ── 악기 ────────────────────────────────────────────
    env(g, t, peak, atk, dec, sus, dur) {
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + atk);
      if (sus !== undefined) {
        g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak * sus), t + atk + dec);
        g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(atk + dur, atk + dec + 0.05));
      } else {
        g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(atk + dec, dur));
      }
    },

    ep(t, midi, dur, vel, pan = 0) {
      const a = this.ctx, f = 440 * Math.pow(2, (midi - 69) / 12);
      const o1 = a.createOscillator(), o2 = a.createOscillator(), o3 = a.createOscillator();
      o1.type = 'sine'; o1.frequency.value = f;
      o2.type = 'sine'; o2.frequency.value = f * 2.002;
      o3.type = 'triangle'; o3.frequency.value = f * 3.997;
      const g1 = a.createGain(); g1.gain.value = 1;
      const g2 = a.createGain(); g2.gain.value = 0.16;
      const g3 = a.createGain(); g3.gain.value = 0.05;
      const filt = a.createBiquadFilter(); filt.type = 'lowpass';
      filt.frequency.setValueAtTime(Math.min(4800, f * 9), t);
      filt.frequency.exponentialRampToValueAtTime(Math.max(400, f * 3.2), t + dur * 0.9);
      const env = a.createGain();
      const p = a.createStereoPanner(); p.pan.value = pan;
      const peak = 0.19 * vel;
      env.gain.setValueAtTime(0.0001, t);
      env.gain.exponentialRampToValueAtTime(peak, t + 0.01);
      env.gain.exponentialRampToValueAtTime(peak * 0.42, t + 0.14);
      env.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(0.55, dur));
      o1.connect(g1); o2.connect(g2); o3.connect(g3);
      g1.connect(filt); g2.connect(filt); g3.connect(filt);
      filt.connect(env); env.connect(p); p.connect(this.master);
      const send = a.createGain(); send.gain.value = 0.22;
      env.connect(send); send.connect(this.revSend);
      [o1, o2, o3].forEach(o => { o.start(t); o.stop(t + Math.max(0.8, dur) + 0.3); });
    },

    vibes(t, midi, dur, vel, pan = 0) {
      const a = this.ctx, f = 440 * Math.pow(2, (midi - 69) / 12);
      const o1 = a.createOscillator(), o2 = a.createOscillator();
      o1.type = 'sine'; o1.frequency.value = f;
      o2.type = 'sine'; o2.frequency.value = f * 4.01;
      const g2 = a.createGain(); g2.gain.value = 0.045;
      const env = a.createGain();
      const p = a.createStereoPanner(); p.pan.value = pan;
      const peak = 0.115 * vel;
      env.gain.setValueAtTime(0.0001, t);
      env.gain.exponentialRampToValueAtTime(peak, t + 0.014);
      env.gain.exponentialRampToValueAtTime(peak * 0.3, t + 0.5);
      env.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(1.4, dur + 0.6));
      // 트레몰로
      const lfo = a.createOscillator(), lg = a.createGain();
      lfo.frequency.value = 4.4 + Math.random() * 0.8; lg.gain.value = peak * 0.34;
      const trem = a.createGain(); trem.gain.value = 0.7;
      lfo.connect(lg); lg.connect(trem.gain);
      o1.connect(env); o2.connect(g2); g2.connect(env);
      env.connect(trem); trem.connect(p); p.connect(this.master);
      const send = a.createGain(); send.gain.value = 0.32;
      trem.connect(send); send.connect(this.revSend);
      [o1, o2, lfo].forEach(o => { o.start(t); o.stop(t + Math.max(1.6, dur + 0.8)); });
    },

    bass(t, midi, dur, vel) {
      const a = this.ctx, f = 440 * Math.pow(2, (midi - 69) / 12);
      const o1 = a.createOscillator(), o2 = a.createOscillator();
      o1.type = 'triangle'; o1.frequency.value = f;
      o2.type = 'sine'; o2.frequency.value = f * 0.5;
      const g2 = a.createGain(); g2.gain.value = 0.5;
      const lp = a.createBiquadFilter(); lp.type = 'lowpass';
      lp.frequency.setValueAtTime(1100, t);
      lp.frequency.exponentialRampToValueAtTime(320, t + 0.5);
      const env = a.createGain();
      const peak = 0.30 * vel;
      env.gain.setValueAtTime(0.0001, t);
      env.gain.exponentialRampToValueAtTime(peak, t + 0.014);
      env.gain.exponentialRampToValueAtTime(peak * 0.5, t + 0.16);
      env.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(0.35, dur));
      o1.connect(lp); o2.connect(g2); g2.connect(lp);
      lp.connect(env); env.connect(this.master);
      const send = a.createGain(); send.gain.value = 0.10;
      env.connect(send); send.connect(this.revSend);
      [o1, o2].forEach(o => { o.start(t); o.stop(t + Math.max(0.5, dur) + 0.2); });
    },

    pad(t, notes, dur, vel) {
      const a = this.ctx;
      const out = a.createGain();
      out.gain.setValueAtTime(0.0001, t);
      out.gain.linearRampToValueAtTime(0.020 * vel, t + 0.5);
      out.gain.setValueAtTime(0.020 * vel, t + Math.max(0.6, dur * 0.62));
      out.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(1.2, dur + 0.8));
      const lp = a.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1500;
      const lfo = a.createOscillator(), lg = a.createGain();
      lfo.frequency.value = 3.1; lg.gain.value = 0.006 * vel;
      lfo.connect(lg); lg.connect(out.gain);
      out.connect(lp); lp.connect(this.master);
      const send = a.createGain(); send.gain.value = 0.5;
      lp.connect(send); send.connect(this.revSend);
      notes.forEach((m, i) => {
        const o = a.createOscillator();
        o.type = i % 2 ? 'sawtooth' : 'square';
        o.frequency.value = 440 * Math.pow(2, (m - 69) / 12) * (i ? 1.002 : 0.998);
        const g = a.createGain(); g.gain.value = 0.28 / notes.length;
        o.connect(g); g.connect(out);
        o.start(t); o.stop(t + Math.max(1.4, dur + 1));
      });
      lfo.start(t); lfo.stop(t + Math.max(1.4, dur + 1));
    },

    drum(t, kind, vel) {
      const a = this.ctx;
      if (kind === 'kick') {
        const o = a.createOscillator(), g = a.createGain();
        o.type = 'sine';
        o.frequency.setValueAtTime(115, t);
        o.frequency.exponentialRampToValueAtTime(46, t + 0.11);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.20 * vel, t + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
        o.connect(g); g.connect(this.master); o.start(t); o.stop(t + 0.3);
        return;
      }
      const src = a.createBufferSource(); src.buffer = this.noiseBuf; src.loop = true;
      const g = a.createGain();
      let filt;
      if (kind === 'ride') {
        filt = a.createBiquadFilter(); filt.type = 'highpass'; filt.frequency.value = 6800;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.052 * vel, t + 0.005);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.55);
      } else if (kind === 'brush') {
        filt = a.createBiquadFilter(); filt.type = 'bandpass'; filt.frequency.value = 2300; filt.Q.value = 0.6;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.085 * vel, t + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.17);
      } else { // shaker
        filt = a.createBiquadFilter(); filt.type = 'highpass'; filt.frequency.value = 5200;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.035 * vel, t + 0.004);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.085);
      }
      src.connect(filt); filt.connect(g); g.connect(this.master);
      const send = a.createGain(); send.gain.value = 0.12;
      g.connect(send); send.connect(this.revSend);
      src.start(t, Math.random()); src.stop(t + 0.7);
    },

    // ── 멜로디 생성 ─────────────────────────────────────
    buildMelody(track) {
      const R = mulberry32(20261225 + this.gen * 97 + this.trackIdx * 13);
      const steps = track.meter * 2;
      const rhythm = {
        waltz: [[0, 2], [2, 1], [4, 2], [3, 1]],
        swing: [[0, 1], [2, 1], [3, 1], [4, 2], [6, 1], [7, 1]],
        slow: [[0, 3], [3, 1], [4, 2]],
        bossa: [[0, 1], [1, 1], [3, 2], [5, 1], [6, 1]]
      }[track.style];
      const events = [];
      let idx = 3;
      for (let bar = 0; bar < 32; bar++) {
        const ch = track.prog[bar % track.prog.length];
        const iv = QUAL[ch[1]];
        const pool = iv.map(i => 72 + ch[0] + i).sort((a, b) => a - b);
        const phraseEnd = (bar % 4 === 3);
        const density = track.style === 'slow' ? 0.55 : 0.72;
        for (const [s, d] of rhythm) {
          if (s >= steps) continue;
          if (R() > (phraseEnd ? density * 0.5 : density)) continue;
          if (R() < 0.12) continue;
          idx = clamp(idx + Math.round((R() * 2 - 1) * 2), 0, pool.length - 1);
          if (R() < 0.18) idx = 0;
          let midi = pool[idx];
          if (R() < 0.14) midi += 12;
          events.push({ bar, step: s, midi, dur: d * (60 / track.bpm) * 0.5, vel: 0.5 + R() * 0.4 });
        }
      }
      return events;
    },

    // ── 스케줄러 ────────────────────────────────────────
    startClock() {
      this.n = 0;
      this.startAt = this.ctx.currentTime + 0.15;
      clearInterval(this.timer);
      this.timer = setInterval(() => this.tick(), 40);
      this.tick();
    },

    tick() {
      if (!this.playing || !this.ctx) return;
      const track = TRACKS[this.trackIdx];
      const barLen = (60 / track.bpm) * track.meter;
      const eighth = barLen / (track.meter * 2);
      const swOff = (track.swing - 0.5) * 2 * eighth;
      const now = this.ctx.currentTime;
      let guard = 0;
      while (guard++ < 200) {
        const stepAbs = this.n;
        const time = this.startAt + stepAbs * eighth + (stepAbs % 2 ? swOff : 0);
        if (time > now + 0.30) break;
        if (time > now - 0.02) this.scheduleStep(stepAbs, time, track);
        this.n++;
        if (this.n > 1e7) { this.n = 0; this.startAt = now; }
      }
    },

    scheduleStep(stepAbs, t, track) {
      const meter = track.meter;
      const steps = meter * 2;
      const bar = Math.floor(stepAbs / steps);
      const s = stepAbs % steps;
      const ch = track.prog[bar % track.prog.length];
      const root = 48 + ch[0];
      const iv = QUAL[ch[1]];
      const comp = iv.map(i => 60 + ch[0] + i).map(m => m > 84 ? m - 12 : m);
      const style = track.style;

      // 베이스
      if (style === 'waltz') {
        if (s === 0) this.bass(t, root, 0.42, 0.95);
        else if (s === 4 && (bar % 2 === 1)) this.bass(t, root + 7, 0.24, 0.55);
      } else if (style === 'swing') {
        const walk = [0, 1, 2, 3][(bar * 4 + s / 2) % 4];
        if (s % 2 === 0) {
          const target = s === 6 ? root + [5, 10, 7][bar % 3] : root + [0, 4, 7, 10][(s / 2 + bar) % 4];
          this.bass(t, target, 0.30, s === 0 ? 1 : 0.78);
        }
      } else if (style === 'slow') {
        if (s === 0) this.bass(t, root, 1.1, 0.9);
        else if (s === 4 && bar % 4 === 2) this.bass(t, root + 7, 0.6, 0.5);
      } else { // bossa
        if (s === 0) this.bass(t, root, 0.55, 0.95);
        else if (s === 4) this.bass(t, root + 7, 0.42, 0.7);
      }

      // 컴핑
      const compHit = (vel, dur) => {
        comp.forEach((m, i) => this.ep(t + i * 0.004, m, dur, vel * (i === 0 ? 1 : 0.85), (i - 1) * 0.12));
      };
      if (style === 'waltz') {
        if (s === 2) compHit(0.50, 0.38);
        if (s === 4) compHit(0.42, 0.42);
      } else if (style === 'swing') {
        if (s === 3) compHit(0.5, 0.20);
        if (s === 7 && bar % 2 === 0) compHit(0.45, 0.22);
        if (s === 0 && bar % 4 === 0) compHit(0.36, 0.3);
      } else if (style === 'slow') {
        if (s === 0) compHit(0.4, 1.4);
        if (s === 3 && bar % 2 === 0) compHit(0.3, 0.9);
      } else {
        if (s === 0) compHit(0.42, 0.7);
        if (s === 4) compHit(0.36, 0.55);
        if (s === 6 && bar % 4 === 3) compHit(0.3, 0.35);
      }

      // 드럼
      if (style === 'waltz') {
        if (s === 2) this.drum(t, 'brush', 0.5);
        if (s === 4) this.drum(t, 'brush', 0.32);
      } else if (style === 'swing') {
        if (s % 2 === 0) this.drum(t, 'ride', s === 0 ? 0.8 : 0.55);
        if (s === 3 || s === 7) this.drum(t, 'brush', 0.4);
        if (s === 0) this.drum(t, 'kick', 0.5);
      } else if (style === 'slow') {
        if (s === 0) this.drum(t, 'brush', 0.25);
      } else {
        if (s === 1 || s === 3 || s === 5 || s === 7) this.drum(t, 'shaker', 0.6);
        if (s === 0) this.drum(t, 'kick', 0.42);
        if (s === 4) this.drum(t, 'brush', 0.28);
      }

      // 멜로디
      for (const e of this.melody) {
        if (e.bar === bar % 32 && e.step === s) {
          if (style === 'slow') this.vibes(t, e.midi, e.dur * 1.4, e.vel * 0.9, 0.08);
          else this.vibes(t, e.midi, e.dur, e.vel * 0.72, 0.06);
        }
      }

      // 패드 (느린 트랙에만)
      if (style === 'slow' && s === 0 && bar % 2 === 0) {
        this.pad(t, comp.map(m => m - 12), (60 / track.bpm) * meter * 2 * 0.92, 0.9);
      }
    },

    // ── 벽난로 ─────────────────────────────────────────
    startFire() {
      if (!this.ctx || this.fire) return;
      const a = this.ctx;
      // (crackle은 setFire에서 한 번만 시작한다)
      const src = a.createBufferSource(); src.buffer = this.noiseBuf; src.loop = true;
      const lp = a.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 420; lp.Q.value = 0.4;
      const lp2 = a.createBiquadFilter(); lp2.type = 'lowpass'; lp2.frequency.value = 260;
      const g = a.createGain(); g.gain.value = 0.0001;
      src.connect(lp); lp.connect(lp2); lp2.connect(g); g.connect(this.master);
      const send = a.createGain(); send.gain.value = 0.25; g.connect(send); send.connect(this.revSend);
      src.start();
      this.fire = { src, g, lp };
    },
    crackle() {
      if (!this.fire || !this.fireOn) { this.fireTimer = 0; return; }
      const a = this.ctx;
      const t = a.currentTime + 0.02;
      const src = a.createBufferSource(); src.buffer = this.noiseBuf;
      const bp = a.createBiquadFilter(); bp.type = 'bandpass';
      bp.frequency.value = 900 + Math.random() * 2600; bp.Q.value = 1.6 + Math.random() * 2;
      const g = a.createGain();
      const v = 0.05 + Math.random() * 0.13;
      g.gain.setValueAtTime(v, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.012 + Math.random() * 0.05);
      const p = a.createStereoPanner(); p.pan.value = (Math.random() * 2 - 1) * 0.5;
      src.connect(bp); bp.connect(g); g.connect(p); p.connect(this.master);
      src.start(t, Math.random()); src.stop(t + 0.1);
      this.fireTimer = setTimeout(() => this.crackle(), 120 + Math.random() * 900);
    },
    setFire(on) {
      this.fireOn = on;
      if (!this.ctx) return;
      if (on) {
        this.startFire();
        if (this.fire) this.fire.g.gain.setTargetAtTime(0.055, this.ctx.currentTime, 0.5);
        this.crackle();
      } else if (this.fire) {
        this.fire.g.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.35);
        clearTimeout(this.fireTimer);
      }
    },

    // ── 제어 ───────────────────────────────────────────
    async start() {
      this.init();
      if (!this.ctx) return;
      if (this.ctx.state === 'suspended') await this.ctx.resume();
      this.started = true;
      this.melody = this.buildMelody(TRACKS[this.trackIdx]);
      this.master.gain.cancelScheduledValues(this.ctx.currentTime);
      this.master.gain.setValueAtTime(0.0001, this.ctx.currentTime);
      this.master.gain.exponentialRampToValueAtTime(0.8, this.ctx.currentTime + 2.2);
      this.playing = true;
      this.startClock();
      if (this.fireOn) this.setFire(true);
    },
    async on() {
      if (!this.ctx) return this.start();
      if (this.ctx.state === 'suspended') await this.ctx.resume();
      this.playing = true;
      const now = this.ctx.currentTime;
      this.master.gain.cancelScheduledValues(now);
      this.master.gain.setValueAtTime(Math.max(0.0001, this.master.gain.value), now);
      this.master.gain.exponentialRampToValueAtTime(0.8, now + 0.9);
      this.startClock();
    },
    async off() {
      this.playing = false;
      clearInterval(this.timer);
      if (this.ctx) {
        this.master.gain.cancelScheduledValues(this.ctx.currentTime);
        this.master.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.15);
        await new Promise(r => setTimeout(r, 380));
        if (!this.playing && this.ctx.state === 'running') this.ctx.suspend();
      }
    },
    next() {
      this.trackIdx = (this.trackIdx + 1) % TRACKS.length;
      if (!this.ctx) return TRACKS[this.trackIdx];
      this.gen++;
      const a = this.ctx;
      this.master.gain.cancelScheduledValues(a.currentTime);
      this.master.gain.setTargetAtTime(0.0001, a.currentTime, 0.12);
      const idx = this.trackIdx;
      setTimeout(() => {
        if (!this.ctx) return;
        this.melody = this.buildMelody(TRACKS[idx]);
        this.n = 0;
        this.startAt = this.ctx.currentTime + 0.1;
        this.master.gain.cancelScheduledValues(this.ctx.currentTime);
        this.master.gain.setValueAtTime(0.0001, this.ctx.currentTime);
        this.master.gain.exponentialRampToValueAtTime(0.8, this.ctx.currentTime + 1.1);
        this.tick();
      }, 300);
      return TRACKS[this.trackIdx];
    },
    level() {
      if (!this.analyser) return 0;
      const buf = new Uint8Array(this.analyser.fftSize);
      this.analyser.getByteTimeDomainData(buf);
      let sum = 0;
      for (let i = 0; i < buf.length; i++) { const v = (buf[i] - 128) / 128; sum += v * v; }
      return Math.sqrt(sum / buf.length);
    }
  };

  // ─────────────────────────────── UI
  const body = document.body;
  const el = id => document.getElementById(id);
  const startEl = el('start'), controls = el('controls'), clock = el('clock');
  const toast = el('trackToast');
  let toastTimer = 0, hideTimer = 0, clockOn = true;

  const prefs = {
    load() {
      try {
        const p = JSON.parse(localStorage.getItem('noel-paris') || '{}');
        if (typeof p.fire === 'boolean') Music.fireOn = p.fire;
        if (typeof p.clock === 'boolean') clockOn = p.clock;
        if (typeof p.track === 'number') Music.trackIdx = p.track % TRACKS.length;
      } catch (e) {}
    },
    save() {
      try {
        localStorage.setItem('noel-paris', JSON.stringify({
          fire: Music.fireOn, clock: clockOn, track: Music.trackIdx
        }));
      } catch (e) {}
    }
  };

  function showUI() {
    body.classList.remove('ui-hidden');
    clearTimeout(hideTimer);
    if (!Music.started) return;
    hideTimer = setTimeout(() => body.classList.add('ui-hidden'), 4200);
  }
  function hideUI() {
    body.classList.add('ui-hidden');
  }

  function showToast(text) {
    toast.textContent = text;
    toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('show'), 2600);
  }

  function updateClock() {
    const d = new Date();
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    el('clockTime').textContent = `${hh}:${mm}`;
    const days = ['일', '월', '화', '수', '목', '금', '토'];
    el('clockDate').textContent = `${d.getMonth() + 1}월 ${d.getDate()}일 ${days[d.getDay()]}요일`;
    const fr = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
    el('clockFr').textContent = `le ${d.getDate()} ${fr[d.getMonth()]}`;
  }

  function applyPrefs() {
    clock.classList.toggle('hidden', !clockOn);
    el('btnClock').setAttribute('aria-pressed', String(clockOn));
    el('btnFire').setAttribute('aria-pressed', String(Music.fireOn));
  }

  let starting = false;
  async function begin() {
    if (starting || Music.started) return;
    starting = true;
    startEl.classList.add('gone');
    body.classList.add('started');
    body.classList.remove('ui-hidden');
    Music.started = true;
    try { await Music.start(); } catch (e) { console.warn(e); }
    updateClock();
    applyPrefs();
    showToast(Music.playing ? '♪ ' + TRACKS[Music.trackIdx].name : '음악을 시작할 수 없어요');    showUI();
    startLoop();
    requestWakeLock();
  }

  // wake lock (상시 거치)
  let wakeLock = null;
  async function requestWakeLock() {
    try {
      if ('wakeLock' in navigator) {
        wakeLock = await navigator.wakeLock.request('screen');
        wakeLock.addEventListener('release', () => { wakeLock = null; });
      }
    } catch (e) {}
  }

  function bindUI() {
    el('btnStart').addEventListener('click', begin);
    startEl.addEventListener('click', e => { if (e.target === startEl) begin(); });

    el('btnPlay').addEventListener('click', async () => {
      if (!Music.ctx) { begin(); return; }
      if (Music.playing) { await Music.off(); body.classList.add('paused'); el('btnPlay').setAttribute('aria-label', '재생'); }
      else { await Music.on(); body.classList.remove('paused'); el('btnPlay').setAttribute('aria-label', '일시정지'); }
      showUI();
    });

    el('btnTrack').addEventListener('click', () => {
      if (!Music.ctx) { begin(); return; }
      const t = Music.next();
      prefs.save();
      showToast('♪ ' + t.name);
      showUI();
    });

    el('btnFire').addEventListener('click', () => {
      Music.setFire(!Music.fireOn);
      el('btnFire').setAttribute('aria-pressed', String(Music.fireOn));
      showToast(Music.fireOn ? '🔥 벽난로 소리 켜짐' : '벽난로 소리 꺼짐');
      prefs.save();
      showUI();
    });

    el('btnClock').addEventListener('click', () => {
      clockOn = !clockOn;
      applyPrefs();
      prefs.save();
      showUI();
    });

    el('btnFull').addEventListener('click', async () => {
      try {
        if (!document.fullscreenElement) {
          await (document.documentElement.requestFullscreen?.() ||
                 document.documentElement.webkitRequestFullscreen?.());
        } else {
          await (document.exitFullscreen?.() || document.webkitExitFullscreen?.());
        }
      } catch (e) { showToast('이 브라우저에서는 전체화면을 지원하지 않아요'); }
      showUI();
    });

    // 화면 어디를 눌러도 컨트롤이 돌아온다
    window.addEventListener('pointerdown', () => { if (Music.started) showUI(); }, { passive: true });
    window.addEventListener('pointermove', () => { if (Music.started) showUI(); }, { passive: true });

    // 키보드 (데스크톱 확인용)
    window.addEventListener('keydown', e => {
      if (e.code === 'Space') { e.preventDefault(); el('btnPlay').click(); }
      else if (e.key === 't' || e.key === 'T') el('btnTrack').click();
      else if (e.key === 'f' || e.key === 'F') el('btnFull').click();
      else if (e.key === 'c' || e.key === 'C') el('btnClock').click();
    });

    document.addEventListener('contextmenu', e => e.preventDefault());
    document.addEventListener('dblclick', e => e.preventDefault(), { passive: false });

    window.addEventListener('resize', () => {
      resize();
      seedSnow();
    });

    window.addEventListener('orientationchange', () => setTimeout(() => window.dispatchEvent(new Event('resize')), 260));

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        stopLoop();
        if (Music.playing) Music.ctx && Music.ctx.suspend();
        if (wakeLock) { wakeLock.release().catch(() => {}); wakeLock = null; }
      } else {
        if (Music.started) {
          startLoop();
          if (Music.playing && Music.ctx) {
            Music.ctx.resume();
            Music.startClock();
          }
        }
        requestWakeLock();
      }
    });
  }

  // ─────────────────────────────── boot
  async function boot() {
    prefs.load();
    updateClock();
    setInterval(updateClock, 1000);
    applyPrefs();
    bindUI();

    resize();
    seedSnow();

    // 두 장면 모두 미리 받아 두어 회전 시 즉시 전환
    const wanted = [SCENE_DEF.wide.src, SCENE_DEF.portrait.src, ...Object.values(SPRITES)];
    try {
      await Promise.all(wanted.map(loadImage));
    } catch (e) {
      console.warn('asset failed', e);
    }
    scene = buildScene(sceneKey);
    layoutCamera();
    spawnSmoke();
    seedSnow();

    startLoop();
    // 시작 화면 뒤에서도 장면은 조용히 살아 있다

    // 검증용 훅
    window.__paris = {
      get scene() { return sceneKey; },
      get ready() { return !!scene; },
      get audio() { return { state: Music.ctx?.state, playing: Music.playing, track: TRACKS[Music.trackIdx].name, level: +Music.level().toFixed(4), fire: Music.fireOn }; },
      walkers, cam
    };
  }

  boot();
})();
