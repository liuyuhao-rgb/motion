/* 确定性影片运行时。画面只由 seek(t) 决定：同一个 t 永远得到同一帧。
   所以画面不能由 CSS animation / transition、定时器、Date.now() 或 Math.random() 驱动。 */
(() => {
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const ease = {
    linear: p => p,
    in: p => p * p * p,
    out: p => 1 - Math.pow(1 - p, 3),
    inOut: p => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2),
    outQuint: p => 1 - Math.pow(1 - p, 5),
    inOutQuint: p => (p < 0.5 ? 16 * p ** 5 : 1 - Math.pow(-2 * p + 2, 5) / 2),
    outExpo: p => (p >= 1 ? 1 : 1 - Math.pow(2, -10 * p)),
    /* 阻尼弹簧。z = 阻尼比（小于 1 会过冲），w = 速度。p = 1 时正好落在 1。 */
    spring: (z = 0.8, w = 12) => p => {
      if (p <= 0) return 0; if (p >= 1) return 1;
      const d = w * Math.sqrt(1 - z * z), f = q => 1 - Math.exp(-z * w * q) * (Math.cos(d * q) + ((z * w) / d) * Math.sin(d * q));
      return f(p) + (1 - f(1)) * p;
    },
  };

  /* 颜色在 OKLab 里混合，象牙色到近黑色之间不会经过脏灰色。 */
  const hex = h => { h = h.replace('#', ''); if (h.length === 3) h = [...h].map(c => c + c).join('');
    return [0, 2, 4, 6].map(i => (i < h.length ? parseInt(h.slice(i, i + 2), 16) / 255 : 1)); };
  const lin = c => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const srgb = c => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
  const lab = h => { const [R, G, B, A] = hex(h), r = lin(R), g = lin(G), b = lin(B);
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s, A]; };
  const css = ([L, a, b, A]) => { const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
    const v = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
    return `rgba(${v.map(c => Math.round(clamp(srgb(Math.max(0, c))) * 255)).join(',')},${+A.toFixed(4)})`; };
  /* 可混合：数字、#hex 颜色、数组，以及由它们组成的对象。其他值在一半处切换。 */
  const mix = (a, b, p) => {
    if (p <= 0) return a; if (p >= 1) return b;
    if (typeof a === 'number') return a + (b - a) * p;
    if (Array.isArray(a)) return a.map((v, i) => mix(v, b[i], p));
    if (a && typeof a === 'object') return Object.fromEntries(Object.keys(a).map(k => [k, mix(a[k], b[k], p)]));
    if (typeof a === 'string' && a[0] === '#' && typeof b === 'string' && b[0] === '#') { const x = lab(a), y = lab(b); return css(x.map((v, i) => v + (y[i] - v) * p)); }
    return p < 0.5 ? a : b;
  };

  /* track([[0, 0], [1.2, 100, ease.out], [3, 100]]) 返回 f(t)。第三项是到达这个关键帧所用的缓动。 */
  const track = keys => t => {
    if (t <= keys[0][0]) return keys[0][1];
    for (let i = 1; i < keys.length; i++) if (t < keys[i][0]) { const [t0, a] = keys[i - 1], [t1, b, e] = keys[i]; return mix(a, b, (e || ease.inOut)(clamp((t - t0) / (t1 - t0)))); }
    return keys[keys.length - 1][1];
  };
  const span = (t, a, b, e = ease.inOut) => e(clamp((t - a) / (b - a)));
  /* 带种子的随机数：看起来不规则，但每次结果相同。 */
  const rng = seed => () => { seed = (seed + 0x6d2b79f5) | 0; let x = Math.imul(seed ^ (seed >>> 15), 1 | seed); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
  /* 打字：返回 t 时刻应显示的那一段。cps = 每秒字符数。 */
  const typed = (s, t, start, cps = 26) => [...s].slice(0, Math.max(0, Math.floor((t - start) * cps))).join('');

  /* 镜头：让内容坐标 (x, y) 落在取景框中心，放大 k 倍，转 r 弧度。keys = [[t, { x, y, k, r }, ease], …]，k 默认 1，r 默认 0。
     k 按对数插值，位置跟着 1/k 走，所以推拉时始终对准目标，推进几百倍也不会跑偏。文字用 transform 放大，每帧重新栅格化，保持清晰（不要加 will-change）。
     返回的函数还接受第二个参数 { dx, dy, k, r }，叠加在镜头上，用来做震动和跟拍。 */
  const camera = (el, viewW, viewH, keys) => { const K = keys.map(([t, c, e]) => ({ t, x: c.x, y: c.y, k: c.k || 1, r: c.r || 0, e: e || ease.inOut })), f = t => { if (t <= K[0].t) return K[0]; for (let i = 1; i < K.length; i++) if (t < K[i].t) { const a = K[i - 1], b = K[i], p = b.e((t - a.t) / (b.t - a.t)), k = a.k * (b.k / a.k) ** p, q = Math.abs(b.k / a.k - 1) < 0.01 ? p : (1 / a.k - 1 / k) / (1 / a.k - 1 / b.k); return { x: a.x + (b.x - a.x) * q, y: a.y + (b.y - a.y) * q, k, r: a.r + (b.r - a.r) * p }; } return K[K.length - 1]; };
    return (t, { dx = 0, dy = 0, k: kk = 1, r = 0 } = {}) => { const c = f(t), k = c.k * kk, a = c.r + r; el.style.transformOrigin = '0 0'; el.style.transform = `translate(${viewW / 2 + dx}px, ${viewH / 2 + dy}px) rotate(${a}rad) scale(${k}) translate(${-c.x}px, ${-c.y}px)`; return k; }; };

  function createFilm({ duration, fps = 30, width = 1920, height = 1080 }) {
    const scenes = [], always = [], cues = [], chapters = [], sounds = [], ticks = [], setups = []; let now = 0, playing = false, last = 0;
    const film = {
      duration, fps, width, height, cues, chapters, sounds,
      /* el 只在 [start, end) 内显示。draw(t, p) 收到影片时间和本场景 0..1 的进度。 */
      scene(el, start, end, draw = () => {}) { scenes.push({ el, start, end, draw }); el.style.display = 'none'; return film; },
      /* 字体加载完之后、第一帧之前执行一次。凡是要量文字尺寸的准备工作（例如 FX.letters）都放在这里。 */
      setup(f) { setups.push(f); return film; },
      /* 每一帧都执行。用于贯穿全片的东西：窗口、镜头、日期。 */
      always(draw) { always.push(draw); return film; },
      /* 登记一条时间线事件在片中的出现区间：{ id, start, end, text }。text = 观众需要读完的那句话。
         check.mjs 靠它核对覆盖率、顺序和阅读时间。 */
      cue(c) { cues.push(c); return film; },
      chapter(c) { chapters.push(c); return film; }, // { t, title }
      /* 拍子。全片用一个速度，重音都落在拍点上：film.beat(16) = 第 16 拍的时刻，可以取 16.5。120 BPM 时一拍 0.5 秒，30 帧下正好 15 帧。 */
      bpm: 120, tempo(b) { film.bpm = b; return film; }, beat(n) { return (n * 60) / film.bpm; },
      /* 和弦进行 [[拍, 'C'], [拍, 'Am7'], …] 和伴奏强弱 [[拍, 0 到 1], …]。sound.mjs 据此生成伴奏；登记音效时写 deg（音级），音高就自动落在当时的和弦里。 */
      chords: [], energy: [], harmony(c, e = []) { film.chords = c; film.energy = e; return film; },
      /* 登记一个音效：{ t, name, gain, deg 或 pitch, x, d }。x = 屏幕横坐标，决定声音偏左还是偏右。
         sound.mjs 读取这些登记来合成音轨，所以声音永远对得上画面。可用的 name 见 sound.mjs 开头。 */
      sound(s) { sounds.push(s); return film; },
      seek(t) {
        now = clamp(t, 0, film.duration); if (setups.length && !film.isReady) return;
        for (const s of scenes) { const on = now >= s.start && (now < s.end || (s.end >= film.duration && now === film.duration)), d = on ? '' : 'none';
          if (s.el.style.display !== d) s.el.style.display = d; if (on) s.draw(now, clamp((now - s.start) / (s.end - s.start))); }
        for (const f of always) f(now); for (const f of ticks) f(now);
      },
      get time() { return now; }, get playing() { return playing; }, onTick(f) { ticks.push(f); },
      /* 播放。给了 film.audio（<audio> 元素）就以声音的时钟为准，画面跟着声音走，永远对得上。 */
      play() { if (playing) return; if (now >= film.duration) now = 0; playing = true; last = performance.now(); const A = film.audio; let live = false; if (A) { A.currentTime = now; A.play().then(() => { live = true; }).catch(() => {}); }
        const loop = n => { if (!playing) return; const free = now + (n - last) / 1000, a = A ? A.currentTime : 0; last = n; film.seek(live && !A.paused && a > 0 ? (Math.abs(a - free) > 0.12 ? a : free + (a - free) * 0.1) : free); if (now >= film.duration - 0.001) { if (film.loop) { now = 0; if (A) { A.currentTime = 0; A.play().catch(() => {}); } film.seek(0); requestAnimationFrame(loop); } else { playing = false; if (A) A.pause(); film.seek(now); } } else requestAnimationFrame(loop); }; requestAnimationFrame(loop); },
      pause() { playing = false; if (film.audio) film.audio.pause(); },
      ready: Promise.all([document.fonts.ready, new Promise(r => (document.readyState === 'complete' ? r() : addEventListener('load', r)))])
        .then(() => Promise.all([...document.fonts].map(f => f.load().catch(() => {})))).then(() => Promise.all([...document.images].map(i => i.decode().catch(() => {})))).then(async () => { for (const f of setups) await f(); film.isReady = true; }),
    };
    return (window.FILM = film);
  }
  /* 网页版的播放器：舞台随窗口缩放，带播放键、章节刻度、进度条和键盘控制。渲染视频时（地址带 ?render=1）什么也不做。
     键盘：空格播放或暂停，← → 前后 5 秒，[ ] 上一章和下一章，数字键 1–9 跳到第几章，M 静音，F 全屏。 */
  function player(film, stage) {
    if (new URLSearchParams(location.search).has('render')) return;
    document.head.insertAdjacentHTML('beforeend', `<style>
      .fk-bar { position: fixed; inset: auto 0 0 0; display: flex; align-items: center; gap: 16px; padding: 28px 24px 18px; color: #fff; background: linear-gradient(transparent, rgba(0,0,0,.62)); font: 500 14px/1 system-ui, sans-serif; font-variant-numeric: tabular-nums; transition: opacity .25s; z-index: 9; }
      .fk-bar.off { opacity: 0; } .fk-bar:focus-within { opacity: 1; }
      .fk-bar button, .fk-start { appearance: none; border: 0; color: #fff; cursor: pointer; display: grid; place-items: center; }
      .fk-bar button { width: 36px; height: 36px; border-radius: 8px; background: none; } .fk-bar button:hover { background: rgba(255,255,255,.16); }
      .fk-start { position: fixed; inset: 0; margin: auto; width: 96px; height: 96px; border-radius: 50%; background: rgba(0,0,0,.6); z-index: 9; }
      .fk-line { position: relative; flex: 1; height: 24px; } .fk-line input { position: absolute; inset: 0; width: 100%; margin: 0; accent-color: #fff; cursor: pointer; }
      .fk-line i { position: absolute; top: 2px; width: 2px; height: 5px; background: rgba(255,255,255,.75); pointer-events: none; }
      .fk-bar :focus-visible, .fk-start:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
    </style>`);
    const icon = d => `<svg width="20" height="20" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path d="${d}"/></svg>`, PLAY = icon('M5 3l12 7-12 7z'), PAUSE = icon('M5 3h3.6v14H5zM11.4 3H15v14h-3.6z'), LOUD = icon('M3 7.5h3.2L10.5 4v12l-4.3-3.5H3zM12.6 7l1.1-1.1a5.8 5.8 0 0 1 0 8.2L12.6 13a4.2 4.2 0 0 0 0-6z'), MUTE = icon('M3 7.5h3.2L10.5 4v12l-4.3-3.5H3zM12.5 8.1l1-1 1.9 1.9 1.9-1.9 1 1-1.9 1.9 1.9 1.9-1 1-1.9-1.9-1.9 1.9-1-1 1.9-1.9z');
    const clock = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`, D = film.duration;
    document.body.insertAdjacentHTML('beforeend', `<button class="fk-start" aria-label="Play">${PLAY.replace(/20"/g, (m, i) => (i < 30 ? '38"' : m))}</button>
      <div class="fk-bar"><button aria-label="Play"></button><span class="fk-time"></span><div class="fk-line"><input type="range" min="0" max="${D}" step="0.05" value="0" aria-label="Timeline">${film.chapters.map(c => `<i style="left:calc(8px + (100% - 16px) * ${c.t / D})" title="${c.title}"></i>`).join('')}</div><span class="fk-ch"></span>${film.audio ? `<button class="fk-mute" aria-label="Mute">${LOUD}</button>` : ''}</div>`);
    const q = s => document.querySelector(s), start = q('.fk-start'), bar = q('.fk-bar'), btn = q('.fk-bar button'), line = q('.fk-line input'); let timer;
    const fit = () => { const k = Math.min(innerWidth / film.width, innerHeight / film.height); stage.style.transformOrigin = '0 0'; stage.style.transform = `translate(${(innerWidth - film.width * k) / 2}px, ${(innerHeight - film.height * k) / 2}px) scale(${k})`; };
    const wake = () => { bar.classList.remove('off'); clearTimeout(timer); timer = setTimeout(() => film.playing && bar.classList.add('off'), 2200); };
    const show = t => { if (document.activeElement !== line || film.playing) line.value = t; line.setAttribute('aria-valuetext', clock(t)); q('.fk-time').textContent = `${clock(t)} / ${clock(D)}`; q('.fk-ch').textContent = [...film.chapters].reverse().find(c => t >= c.t)?.title || '';
      const on = film.playing; if (btn._on !== on) { btn._on = on; btn.innerHTML = on ? PAUSE : PLAY; btn.setAttribute('aria-label', on ? 'Pause' : 'Play'); if (!on) bar.classList.remove('off'); } if (on) start.hidden = true, start.style.display = 'none'; };
    const toggle = () => { film.playing ? film.pause() : film.play(); show(film.time); wake(); }, jump = t => { film.seek(t); if (film.audio) film.audio.currentTime = film.time; wake(); };
    const hush = () => { const A = film.audio, b = q('.fk-mute'); if (!A) return; A.muted = !A.muted; b.innerHTML = A.muted ? MUTE : LOUD; b.setAttribute('aria-label', A.muted ? 'Unmute' : 'Mute'); wake(); }; if (film.audio) q('.fk-mute').onclick = e => { e.stopPropagation(); hush(); };
    film.onTick(show); start.onclick = btn.onclick = e => { e.stopPropagation(); toggle(); }; line.oninput = () => jump(+line.value); stage.addEventListener('click', toggle);
    addEventListener('resize', fit); addEventListener('mousemove', wake); addEventListener('keydown', e => { if (e.metaKey || e.ctrlKey || e.altKey) return; const k = e.key;
      if (k === ' ') { if (e.target.tagName === 'BUTTON') return; e.preventDefault(); toggle(); } else if (k === 'ArrowLeft' || k === 'ArrowRight') { e.preventDefault(); jump(film.time + (k === 'ArrowLeft' ? -5 : 5)); }
      else if (/^[1-9]$/.test(k) && film.chapters[k - 1]) jump(film.chapters[k - 1].t); else if (k === '[' || k === ']') { const T = film.chapters.map(c => c.t).sort((a, b) => a - b), x = k === ']' ? T.find(s => s > film.time + 0.01) : T.filter(s => s < film.time - 1).pop(); jump(x ?? (k === ']' ? film.time : 0)); } else if (k === 'm' || k === 'M') hush(); else if (k === 'f' || k === 'F') document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.().catch(() => {}); });
    fit(); film.seek(0); film.ready.then(() => film.seek(film.time));
  }
  window.FilmKit = { createFilm, player, camera, track, span, ease, mix, clamp, rng, typed };
})();
