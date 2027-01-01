/* Deterministic film runtime. The picture is decided only by seek(t): the same t always gives the same frame.
   So nothing may be driven by CSS animation / transition, timers, Date.now() or Math.random(). */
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
    /* Damped spring. z = damping ratio (below 1 it overshoots), w = speed. At p = 1 it is exactly 1. */
    spring: (z = 0.8, w = 12) => p => {
      if (p <= 0) return 0; if (p >= 1) return 1;
      const d = w * Math.sqrt(1 - z * z), f = q => 1 - Math.exp(-z * w * q) * (Math.cos(d * q) + ((z * w) / d) * Math.sin(d * q));
      return f(p) + (1 - f(1)) * p;
    },
  };

  /* Colors are mixed in OKLab, so going from ivory to near-black doesn't pass through a muddy gray. */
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
  /* Can mix numbers, #hex colors, arrays, and objects made of these. Other values switch halfway. */
  const mix = (a, b, p) => {
    if (p <= 0) return a; if (p >= 1) return b;
    if (typeof a === 'number') return a + (b - a) * p;
    if (Array.isArray(a)) return a.map((v, i) => mix(v, b[i], p));
    if (a && typeof a === 'object') return Object.fromEntries(Object.keys(a).map(k => [k, mix(a[k], b[k], p)]));
    if (typeof a === 'string' && a[0] === '#' && typeof b === 'string' && b[0] === '#') { const x = lab(a), y = lab(b); return css(x.map((v, i) => v + (y[i] - v) * p)); }
    return p < 0.5 ? a : b;
  };

  /* track([[0, 0], [1.2, 100, ease.out], [3, 100]]) returns f(t). The third item is the easing used to arrive at that keyframe. */
  const track = keys => t => {
    if (t <= keys[0][0]) return keys[0][1];
    for (let i = 1; i < keys.length; i++) if (t < keys[i][0]) { const [t0, a] = keys[i - 1], [t1, b, e] = keys[i]; return mix(a, b, (e || ease.inOut)(clamp((t - t0) / (t1 - t0)))); }
    return keys[keys.length - 1][1];
  };
  const span = (t, a, b, e = ease.inOut) => e(clamp((t - a) / (b - a)));
  /* Seeded random numbers: they look irregular but are the same every time. */
  const rng = seed => () => { seed = (seed + 0x6d2b79f5) | 0; let x = Math.imul(seed ^ (seed >>> 15), 1 | seed); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
  /* Typing: returns the part of the text visible at time t. cps = characters per second. */
  const typed = (s, t, start, cps = 26) => [...s].slice(0, Math.max(0, Math.floor((t - start) * cps))).join('');

  /* Camera: puts content coordinate (x, y) at the center of the viewfinder, magnified k times and rotated r radians. keys = [[t, { x, y, k, r }, ease], …]; k defaults to 1 and r to 0.
     k is interpolated logarithmically and the position follows 1/k, so zooms stay on target even at several hundred times. Text is enlarged with transform and rasterized again every frame, so it stays sharp (don't add will-change).
     The returned function also takes a second argument { dx, dy, k, r }, added on top of the camera for shakes and follow shots. */
  const camera = (el, viewW, viewH, keys) => { const K = keys.map(([t, c, e]) => ({ t, x: c.x, y: c.y, k: c.k || 1, r: c.r || 0, e: e || ease.inOut })), f = t => { if (t <= K[0].t) return K[0]; for (let i = 1; i < K.length; i++) if (t < K[i].t) { const a = K[i - 1], b = K[i], p = b.e((t - a.t) / (b.t - a.t)), k = a.k * (b.k / a.k) ** p, q = Math.abs(b.k / a.k - 1) < 0.01 ? p : (1 / a.k - 1 / k) / (1 / a.k - 1 / b.k); return { x: a.x + (b.x - a.x) * q, y: a.y + (b.y - a.y) * q, k, r: a.r + (b.r - a.r) * p }; } return K[K.length - 1]; };
    return (t, { dx = 0, dy = 0, k: kk = 1, r = 0 } = {}) => { const c = f(t), k = c.k * kk, a = c.r + r; el.style.transformOrigin = '0 0'; el.style.transform = `translate(${viewW / 2 + dx}px, ${viewH / 2 + dy}px) rotate(${a}rad) scale(${k}) translate(${-c.x}px, ${-c.y}px)`; return k; }; };

  function createFilm({ duration, fps = 30, width = 1920, height = 1080 }) {
    const scenes = [], always = [], cues = [], chapters = [], sounds = [], ticks = [], setups = []; let now = 0, playing = false, last = 0;
    const film = {
      duration, fps, width, height, cues, chapters, sounds,
      /* el is only shown in [start, end). draw(t, p) receives the film time and the progress of this scene, 0..1. */
      scene(el, start, end, draw = () => {}) { scenes.push({ el, start, end, draw }); el.style.display = 'none'; return film; },
      /* Runs once, after the fonts have loaded and before the first frame. Put any preparation that measures text here (FX.letters, for example). */
      setup(f) { setups.push(f); return film; },
      /* Runs on every frame. For things that last the whole film: windows, camera, dates. */
      always(draw) { always.push(draw); return film; },
      /* Records when a timeline event is on screen: { id, start, end, text }. text = the sentence the viewer has to be able to read.
         check.mjs uses this to check coverage, order and reading time. */
      cue(c) { cues.push(c); return film; },
      chapter(c) { chapters.push(c); return film; }, // { t, title }
      /* Beats. The whole film has one tempo and the accents fall on the beat: film.beat(16) = the time of beat 16; 16.5 works too. At 120 BPM a beat is 0.5 seconds, exactly 15 frames at 30 fps. */
      bpm: 120, tempo(b) { film.bpm = b; return film; }, beat(n) { return (n * 60) / film.bpm; },
      /* The chord progression [[beat, 'C'], [beat, 'Am7'], …] and the energy of the accompaniment [[beat, 0 to 1], …]. sound.mjs builds the accompaniment from these. Give a sound effect a deg (scale degree) and its pitch follows the chord of the moment. */
      chords: [], energy: [], harmony(c, e = []) { film.chords = c; film.energy = e; return film; },
      /* Registers a sound effect: { t, name, gain, deg or pitch, x, d }. x = horizontal position on screen, which decides left or right.
         sound.mjs builds the soundtrack from these entries, so the sound always matches the picture. For the available names see the top of sound.mjs. */
      sound(s) { sounds.push(s); return film; },
      seek(t) {
        now = clamp(t, 0, film.duration); if (setups.length && !film.isReady) return;
        for (const s of scenes) { const on = now >= s.start && (now < s.end || (s.end >= film.duration && now === film.duration)), d = on ? '' : 'none';
          if (s.el.style.display !== d) s.el.style.display = d; if (on) s.draw(now, clamp((now - s.start) / (s.end - s.start))); }
        for (const f of always) f(now); for (const f of ticks) f(now);
      },
      get time() { return now; }, get playing() { return playing; }, onTick(f) { ticks.push(f); },
      /* Playback. With film.audio (an <audio> element) the clock of the sound is in charge and the picture follows it, so they never drift apart. */
      play() { if (playing) return; if (now >= film.duration) now = 0; playing = true; last = performance.now(); const A = film.audio; let live = false; if (A) { A.currentTime = now; A.play().then(() => { live = true; }).catch(() => {}); }
        const loop = n => { if (!playing) return; const free = now + (n - last) / 1000, a = A ? A.currentTime : 0; last = n; film.seek(live && !A.paused && a > 0 ? (Math.abs(a - free) > 0.12 ? a : free + (a - free) * 0.1) : free); if (now >= film.duration - 0.001) { if (film.loop) { now = 0; if (A) { A.currentTime = 0; A.play().catch(() => {}); } film.seek(0); requestAnimationFrame(loop); } else { playing = false; if (A) A.pause(); film.seek(now); } } else requestAnimationFrame(loop); }; requestAnimationFrame(loop); },
      pause() { playing = false; if (film.audio) film.audio.pause(); },
      ready: Promise.all([document.fonts.ready, new Promise(r => (document.readyState === 'complete' ? r() : addEventListener('load', r)))])
        .then(() => Promise.all([...document.fonts].map(f => f.load().catch(() => {})))).then(() => Promise.all([...document.images].map(i => i.decode().catch(() => {})))).then(async () => { for (const f of setups) await f(); film.isReady = true; }),
    };
    return (window.FILM = film);
  }
  /* The browser player: the stage scales with the window, with a play button, chapter marks, a timeline and keyboard control. Does nothing while a video is being rendered (when the address has ?render=1).
     Keys: space plays or pauses, ← → move 5 seconds, [ ] previous and next chapter, 1–9 jump to a chapter, M mutes, F full screen. note = a line of text shown below the play button until the film starts. */
  function player(film, stage, { note = '' } = {}) {
    if (new URLSearchParams(location.search).has('render')) return;
    /* The sound starts loading only now, so that it doesn't hold up the scripts and fonts */
    if (film.audio && film.audio.preload === 'none') { film.audio.preload = 'auto'; film.audio.load(); }
    document.head.insertAdjacentHTML('beforeend', `<style>
      .fk-bar { position: fixed; inset: auto 0 0 0; display: flex; align-items: center; gap: 16px; padding: 28px 24px 18px; color: #fff; background: linear-gradient(transparent, rgba(0,0,0,.62)); font: 500 14px/1 system-ui, sans-serif; font-variant-numeric: tabular-nums; transition: opacity .25s; z-index: 9; }
      .fk-bar.off { opacity: 0; } .fk-bar:focus-within { opacity: 1; }
      .fk-bar button, .fk-start { appearance: none; border: 0; color: #fff; cursor: pointer; display: grid; place-items: center; }
      .fk-bar button { width: 36px; height: 36px; border-radius: 8px; background: none; } .fk-bar button:hover { background: rgba(255,255,255,.16); }
      .fk-start { position: fixed; inset: 0; margin: auto; width: 96px; height: 96px; border-radius: 50%; background: rgba(0,0,0,.6); z-index: 9; }
      .fk-note { position: fixed; left: 50%; top: calc(50% + 68px); transform: translateX(-50%); box-sizing: border-box; width: max-content; max-width: calc(100% - 32px); margin: 0; padding: 9px 16px; border-radius: 14px; background: rgba(0,0,0,.6); color: #fff; font: 500 15px/1.45 system-ui, sans-serif; text-align: center; pointer-events: none; z-index: 9; }
      .fk-line { position: relative; flex: 1; height: 24px; } .fk-line input { position: absolute; inset: 0; width: 100%; margin: 0; accent-color: #fff; cursor: pointer; }
      .fk-line i { position: absolute; top: 2px; width: 2px; height: 5px; background: rgba(255,255,255,.75); pointer-events: none; }
      .fk-bar :focus-visible, .fk-start:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
    </style>`);
    const icon = d => `<svg width="20" height="20" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path d="${d}"/></svg>`, PLAY = icon('M5 3l12 7-12 7z'), PAUSE = icon('M5 3h3.6v14H5zM11.4 3H15v14h-3.6z'), LOUD = icon('M3 7.5h3.2L10.5 4v12l-4.3-3.5H3zM12.6 7l1.1-1.1a5.8 5.8 0 0 1 0 8.2L12.6 13a4.2 4.2 0 0 0 0-6z'), MUTE = icon('M3 7.5h3.2L10.5 4v12l-4.3-3.5H3zM12.5 8.1l1-1 1.9 1.9 1.9-1.9 1 1-1.9 1.9 1.9 1.9-1 1-1.9-1.9-1.9 1.9-1-1 1.9-1.9z');
    const clock = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`, D = film.duration;
    document.body.insertAdjacentHTML('beforeend', `<button class="fk-start" aria-label="Play">${PLAY.replace(/20"/g, (m, i) => (i < 30 ? '38"' : m))}</button>${note && `<p class="fk-note">${note}</p>`}
      <div class="fk-bar"><button aria-label="Play"></button><span class="fk-time"></span><div class="fk-line"><input type="range" min="0" max="${D}" step="0.05" value="0" aria-label="Timeline">${film.chapters.map(c => `<i style="left:calc(8px + (100% - 16px) * ${c.t / D})" title="${c.title}"></i>`).join('')}</div><span class="fk-ch"></span>${film.audio ? `<button class="fk-mute" aria-label="Mute">${LOUD}</button>` : ''}</div>`);
    const q = s => document.querySelector(s), start = q('.fk-start'), bar = q('.fk-bar'), btn = q('.fk-bar button'), line = q('.fk-line input'); let timer, tag = q('.fk-note');
    const fit = () => { const k = Math.min(innerWidth / film.width, innerHeight / film.height); stage.style.transformOrigin = '0 0'; stage.style.transform = `translate(${(innerWidth - film.width * k) / 2}px, ${(innerHeight - film.height * k) / 2}px) scale(${k})`; };
    const wake = () => { bar.classList.remove('off'); clearTimeout(timer); timer = setTimeout(() => film.playing && bar.classList.add('off'), 2200); };
    const show = t => { if (document.activeElement !== line || film.playing) line.value = t; line.setAttribute('aria-valuetext', clock(t)); q('.fk-time').textContent = `${clock(t)} / ${clock(D)}`; q('.fk-ch').textContent = [...film.chapters].reverse().find(c => t >= c.t)?.title || '';
      const on = film.playing; if (btn._on !== on) { btn._on = on; btn.innerHTML = on ? PAUSE : PLAY; btn.setAttribute('aria-label', on ? 'Pause' : 'Play'); if (!on) bar.classList.remove('off'); } if (on) { start.hidden = true; start.style.display = 'none'; if (tag) tag.remove(), tag = null; } };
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
