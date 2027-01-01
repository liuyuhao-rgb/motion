/* 3:4 cover: Clawd balances the product's interfaces from 2023 to 2026 on its head while one small hand lifts the next one up. Everything is built from the film's own parts. Canvas 1080 × 1440. */
(async () => {
  await document.fonts.ready; await Promise.all(['500 180px "UI Serif"', '400 40px "UI Serif"', '400 30px "UI Sans"', '600 30px "UI Sans"', '500 24px "UI Mono"', '600 24px "UI System"'].map(f => document.fonts.load(f)));
  const q = new URLSearchParams(location.search), BG = '#' + (q.get('bg') || '6A9BCC'), { make, css, icon, spark, clawdIcon, blocks, art } = Kit, { txt, box, flex, win, composer } = UI, C = document.getElementById('cover'), W = 1080, H = 1440, INK = '#141413';
  UI.wall(C, BG, { w: W, h: H, k: 1.3, x: -260, y: -20, r: 0 }); const layer = z => { const s = FX.svg(C, 'svg', { width: W, height: H }); css(s, { left: 0, top: 0, overflow: 'visible', zIndex: z }); return s; };
  const SH = '0 0 0 1px rgba(20,20,19,.08), 0 8px 20px rgba(20,20,19,.10)';

  /* ---- The stack of interfaces. Each one: [height, width, tilt, sideways offset, how to draw it], bottom to top ---- */
  const CRAB = ['##.......##', '#.#.....#.#', '###.o.o.###', '.##.....##.', '..#######..', '.#########.', '.#.#...#.#.'];
  const S = [
    [104, 620, -1.4, -4, e => { const c = composer(e, 0, 0, 620, 104, { r: 24, hint: 'How can Claude help you today?', size: 30, font: 'serif', pad: 32, ty: 32, foot: 73, shadow: SH, send: { bg: '#D97757', r: 14 }, ss: 56 }); return c; }],
    [66, 500, 1.6, 18, e => { for (let i = 0; i < 7; i++) box(e, (i * 37) % 11, i * 9.4, 500 - ((i * 23) % 13), 9.6, { r: 2, bg: i % 2 ? '#FAF9F5' : '#F0EEE6', line: 'rgba(20,20,19,.16)', lw: 1 }); const t = box(e, 352, 9, 112, 48, { r: 8, bg: INK }); txt(t, 0, 3, '100K', 32, { w: 112, align: 'center', font: 'serif', color: '#FAF9F5', weight: 500, lh: 1.3 }); }],
    [86, 640, -1.6, -14, e => { [['Haiku', 0, 160, '#BCD1CA'], ['Sonnet', 160, 206, '#CBCADB'], ['Opus', 366, 274, '#F0AC54']].forEach(([s, x, w, c]) => { box(e, x, 0, w + 1, 86, { r: 0, bg: c }); txt(e, x, 14, s, 44, { w, align: 'center', font: 'serif', color: INK, weight: 450 }); }); }],
    [170, 570, 1.3, 22, e => { const w = win(e, 0, 0, 570, 170, { r: 16, s: 1.15, shadow: SH }); [[32, 60, 150], [32, 84, 176], [32, 108, 120]].forEach(([x, y, l]) => box(w, x, y, l, 11, { r: 6, bg: '#DEDCD1' })); const g = box(w, 250, 0, 320, 170, { r: 0, bg: '#9CCBF8', clip: true }); box(g, 0, 92, 320, 40, { r: 0, bg: '#4A86C5' }); box(g, 0, 124, 320, 50, { r: 0, bg: '#EBD9A0' }); [[40, 26, 56], [214, 44, 70]].forEach(([x, y, l]) => { box(g, x, y, l, 14, { r: 0, bg: '#fff' }); box(g, x + 14, y - 10, l - 28, 12, { r: 0, bg: '#fff' }); }); const s = FX.svg(g, 'svg', { width: 320, height: 170 }); css(s, { left: 0, top: 0 }); const b = blocks(s, { gap: 0 }), a = art(CRAB, 160, 152, 9.5); b.draw(a.cells.map(p => [p[0], p[1], p[2], 0, '#E0605E']), { eyes: a.eyes }); }],
    [134, 600, -1.8, -10, e => { const t = win(e, 0, 0, 600, 134, { r: 14, kind: 'terminal', title: 'claude', dark: true, bg: '#1A1918', s: 1.05, shadow: SH }); const m = (x, y, s, size, o) => txt(t, x, y, s, size, { font: 'mono', lh: 1.3, color: '#E8E6DC', ...o }); m(28, 46, '<span style="color:#D97757">✻</span> Welcome to Claude Code', 25); m(28, 86, '<span style="color:#87867F">&gt;</span> fix the failing test', 25); box(t, 370, 88, 13, 30, { r: 0, bg: '#D97757' }); }],
    [70, 520, 1.5, 16, e => { const t = box(e, 0, 0, 520, 70, { r: 4, bg: '#fff', clip: true, shadow: SH }); box(t, 0, 0, 520, 24, { r: 0, bg: '#217346' }); for (let i = 1; i < 6; i++) box(t, i * 87 - 1, 24, 2, 50, { r: 0, bg: '#DEDCD1' }); box(t, 0, 47, 520, 2, { r: 0, bg: '#DEDCD1' }); box(t, 174, 47, 87, 24, { r: 0, line: '#217346', lw: 3 }); }],
    [88, 480, -1.6, -8, e => { const p = box(e, 0, 0, 480, 88, { r: 44, bg: '#F0EEE6', shadow: SH }); box(p, 218, 8, 254, 72, { r: 36, bg: '#fff', shadow: '0 2px 8px rgba(20,20,19,.12)' }); txt(p, 0, 21, 'Chat', 36, { w: 226, align: 'center', color: '#73726C', weight: 500 }); txt(p, 218, 21, 'Cowork', 36, { w: 254, align: 'center', color: INK, weight: 600 }); }],
  ];
  const HEAD = 868; let y = HEAD; const at = []; S.forEach(([h, w, r, dx, f], i) => { y -= h + 5; const e = make(C, { left: W / 2 + dx - w / 2 + 40, top: y, width: w, height: h, zIndex: 20 + i, transform: `rotate(${r}deg)` }); f(e); at.push([y, h]); });

  /* ---- The one about to go on top ---- */
  const N = make(C, { left: 430, top: y - 176, width: 500, height: 108, zIndex: 40, transform: 'rotate(5deg)' }), n = box(N, 0, 0, 500, 108, { r: 28, bg: '#FAF9F5', shadow: SH }); make(n, { left: 20, top: 20 }, clawdIcon(68, '#F0EEE6')); txt(n, 106, 18, 'Claude Duet', 28, { font: 'sys', weight: 600, color: INK }); txt(n, 106, 54, 'Your 9:30 moved to 11.', 27, { font: 'sys', color: '#3D3D3A' });

  /* ---- Clawd, the ink line on the ground, the title ---- */
  const GY = 1150, line = layer(30), sag = x => 20 * Math.exp(-(((x - 580) / 250) ** 2)); FX.svg(line, 'path', { d: FX.ink(Array.from({ length: 12 }, (_, i) => { const x = 70 + i * 86; return [x, GY - 18 + sag(x)]; }), { w: 13, seed: 4, rough: 0.28 })(), fill: INK });
  const cs = layer(19), clawd = Clawd.create(cs, { cell: 36 }); clawd.draw({ x: 580, y: GY - 2, e: -0.06, la: 1.3, ra: 1.3, lookX: 0.6, lookY: -1, crouch: 0.3 });
  const T = txt(C, 0, 1166, 'Claude, so far', 176, { font: 'serif', color: INK, weight: 500, ls: '-.03em', lh: 1.2, z: 31 }); const k = 950 / T.offsetWidth; css(T, { fontSize: 176 * k, left: 64 });
  txt(C, 72, 1374, 'March 2023 to December 2026', 31, { color: INK, weight: 500, z: 31 });
  const cur = layer(60); Apple.cursor(cur).draw({ x: 852, y: y - 104, k: 13.5, kind: 'hand' });
  document.body.dataset.ready = '1';
})();
