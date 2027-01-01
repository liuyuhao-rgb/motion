/* The 2D rig for Clawd. Load runtime.js first, then this file.
   The shape was measured from real footage, in blocks: body 9×6; eyes 1×1, in row 3, columns 2 and 8; two hands of 1×2; four legs of 1×2, in columns 1, 3, 7 and 9.
   Clawd has no mouth, eyebrows or fingers. Feelings come only from squash and stretch, weight, where the eyes look and how far they open, and the angle of the hands.
   The special trick: the whole body is 66 blocks that can come apart and form something else (a cursor, a folder, a bar chart…). The two eyes always stay.

   const clawd = Clawd.create(svg, { cell: 14 });                     // height = 8 blocks
   const play = Clawd.act({ x: 400, y: 800 }, [                       // x, y = the point on the ground between the feet
     ['look', 0.4, { x: 1, y: -0.5 }],                                // [move, start time, options]
     ['hop', 0.9, { to: [700, 640], id: 'desk' }],                    // play.at.desk = landing time, for lining up other things
     ['walk', 2.1, { to: 1100 }],
     ['morph', 3.6, { to: 'folder' }], ['back', 4.8] ]);              // to can also be your own character drawing, see SHAPES below
   film.always(t => clawd.draw(play(t)));                             // to adjust on top: clawd.draw({ ...play(t), rot: 0.1 })
   play.sounds.forEach(film.sound);                                   // footsteps and landings come with sound

   On the beat: hop / dash / morph / back / walk all take on, the moment of landing (arriving, being complete). The start time is worked out backwards, and the second item is null:
     ['hop', null, { on: film.beat(16), to: [700, 640], deg: 2 }]      // deg = scale degree that sounds on landing

   Blinking, breathing, feet that don't slide, and the upper body lagging behind on starts and stops are all handled automatically. */
(() => {
  const { clamp, ease, mix, rng } = FilmKit, NS = 'http://www.w3.org/2000/svg', LEGS = [-4, -2, 2, 4], legX = (i, w) => (w < 9 ? (LEGS[i] * w) / 9 : Math.sign(LEGS[i]) * (w / 2 - (i % 3 ? 2.5 : 0.5))); // when the body gets longer, legs and eyes stay at the two ends
  const make = (parent, tag, attrs = {}) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); parent.append(e); return e; };
  const path = pts => 'M' + pts.map(p => p[0].toFixed(2) + ' ' + p[1].toFixed(2)).join('L') + 'Z';
  let uid = 0;

  /* Target shapes for morphing, one character per block: # body block, o eye, space and . are empty. The bottom row sits on the ground, centered left to right.
     When adding a shape: the silhouette must read at a glance, use 40 to 90 blocks, and always include two o. */
  const SHAPES = {
    clawd: ['.#########.', '.#########.', '##o#####o##', '###########', '.#########.', '.#########.', '.#.#...#.#.', '.#.#...#.#.'],
    cursor: ['#.........', '##........', '###.......', '####......', '#####.....', '######....', '#######...', '#o##o###..', '#########.', '##########', '######....', '###.###...', '##..###...', '#....###..', '.....###..', '......##..'],
    hand: ['...##.......', '...##.......', '...##.......', '...##.......', '...##.......', '...##.##....', '...##.##.##.', '...########.', '##.#########', '############', '.###########', '.###o###o###', '..##########', '..#########.', '...#######..', '...#######..'],
    folder: ['#####.......', '######......', '############', '############', '###o####o###', '############', '############', '############'],
    chart: ['........##', '........##', '........##', '....##..##', '....##..##', '##..##..o#', '##..o#..##', '##..##..##', '##..##..##'],
    prompt: ['##...........', '.##..........', '..##.........', '...o#........', '...##........', '..##.........', '.##...##o####', '##....#######'],
    bulb: ['...####...', '.########.', '##########', '##o####o##', '##########', '.########.', '..######..', '...####...', '..........', '...####...', '....##....'],
    heart: ['.###...###.', '#####.#####', '###########', '###o###o###', '###########', '.#########.', '..#######..', '...#####...', '....###....', '.....#.....'],
    doc: ['########..', '#########.', '##########', '##o####o##', '##########', '##......##', '##########', '##....####', '##########', '##########'],
    cloud: ['.....####....', '...########..', '..##########.', '.############', '####o###o####', '#############', '.###########.'],
    plug: ['...######...', '..########..', '.##o####o##.', '.##########.', '..########..', '...##..##...', '...##..##...', '...##..##...'],
    plane: ['..........##', '.......#####', '....#######.', '.####o##o##.', '..########..', '....#####...', '....##.##...', '.....#..#...'],
    phone: ['.########.', '.#......#.', '.#......#.', '.#.o..o.#.', '.#......#.', '.#......#.', '.#......#.', '.#......#.', '.#......#.', '.########.', '.########.'],
    haiku: ['..#####..', '.........', '.#o###o#.', '.........', '..#####..'],
    lens: ['..#####...', '.##...##..', '##.....##.', '#.o...o.#.', '##.....##.', '.##...##..', '..#######.', '......####', '.......###', '........##'],
  };
  /* The three cursor shapes, traced from the reference picture: an arrow with rounded corners, a small hand with a slightly tilted index finger, and a bone-shaped text cursor. White inside, black outside.
     The reference picture is 900 high; S0 converts its coordinates to blocks. poly = outline of the inside, lw = thickness of the outer edge in blocks, tip = the click point (relative to the ground point).
     To click at (bx, by), set to to Clawd.aim('hand', bx, by, cell, k). */
  const trace = (d, f, n = 150) => { const e = document.createElementNS(NS, 'path'); e.setAttribute('d', d); const L = e.getTotalLength(); return Array.from({ length: n }, (_, i) => { const q = e.getPointAtLength((L * i) / n); return f(q.x, q.y); }); };
  const S0 = 16 / 620, fit = (cx, y1) => (x, y) => [(x - cx) * S0, (y - y1) * S0], A1 = fit(330, 769), H1 = fit(430, 785);
  const SKIN = {
    cursor: { fill: '#FFFFFF', line: '#000000', lw: 42 * S0, tip: A1(150, 122), eyeFill: '#000000', eyes: [A1(262, 452), A1(374, 452)], poly: [trace('M170 168 C169 152 182 148 192 159 L512 477 C536 502 526 541 494 541 L388 541 L452 712 C466 756 398 792 373 742 L296 576 L211 638 C192 651 170 640 170 614 Z', A1)] },
    hand: { fill: '#FFFFFF', line: '#000000', lw: 42 * S0, tip: H1(306, 112), eyeFill: '#000000', eyes: [H1(400, 560), H1(548, 560)], poly: [trace('M278 190 C275 160 290 142 314 141 C337 140 351 153 355 178 L394 427 C397 445 424 446 425 428 L426 366 C426 347 440 337 456 337 C472 337 483 347 486 362 L502 428 C506 444 529 445 530 429 L534 386 C536 372 547 365 560 365 C576 365 586 376 590 391 L604 438 C609 453 623 452 629 439 C637 419 646 406 660 406 C684 406 698 446 698 516 C698 660 634 785 492 785 C410 785 364 757 330 722 C288 680 258 646 232 606 L168 506 C150 478 166 460 192 460 C210 460 222 466 236 482 L306 565 C318 578 339 573 336 553 Z', H1, 260)] },
    text: { fill: '#FFFFFF', line: '#000000', d: 'M171 151C226 155 262 182 272 232L272 672C262 724 226 751 171 755M373 151C318 155 282 182 272 232M373 755C318 751 282 724 272 672', at: [272, 452], s: S0, w: [44, 128] },
  };
  const shapeCells = v => { const rows = Array.isArray(v) ? v : typeof v === 'string' && SHAPES[v] ? SHAPES[v] : String(v).split('\n').filter(r => r.trim()), W = Math.max(...rows.map(r => r.length)), H = rows.length, out = { eye: [], cell: [] };
    rows.forEach((r, j) => [...r].forEach((ch, i) => { if (ch === 'o') out.eye.push([i - W / 2 + 0.5, -(H - j) + 0.5]); else if (ch !== '.' && ch !== ' ') out.cell.push([i - W / 2 + 0.5, -(H - j) + 0.5]); }));
    if (out.eye.length < 2) throw new Error('A morph shape needs two o (the eyes)'); out.cell.sort((a, b) => a[0] - b[0] || a[1] - b[1]); out.eye.sort((a, b) => a[0] - b[0]); return out; };
  const cache = new Map(), shapeOf = v => { const k = String(v); if (!cache.has(k)) cache.set(k, shapeCells(v)); return cache.get(k); };

  /* Default pose. w, h = width and height of the body in blocks; eyes / hands / legs = 0 to 1, how far they have grown out.
     { w: 1, h: 1, eyes: 0, hands: 0, legs: 0 } is a single pixel; { w: 0.32, h: 2.1, … } is a text cursor.
     mark = the chest block turns gold (memory), ghost = only a dashed outline is left (incognito chat), round = rounded corners; all 0 to 1.
     ek = eye size (by default from the body size), eq = height of the eyes on the body (0 bottom, 1 top), ew = distance of the eyes from the center in blocks, ex = shifts the whole face right by that many blocks: for very flat or very long bodies.
     w can be very large: when one block of body stands for 1K tokens, 9 is 9K and 100 is 100K. */
  const REST = { x: 0, y: 0, k: 1, w: 9, h: 6, eyes: 1, hands: 1, legs: 1, e: 0, lean: 0, bend: 0, rot: 0, crouch: 0, bob: 0, air: 0, face: 0, lookX: 0, lookY: 0, open: 1, smile: 0,
    la: 0, lr: 1, ra: 0, rr: 1, front: 0, feet: null, alpha: 1, morph: null, mark: 0, ghost: 0, round: 0 };

  /* Drawn like the official Clawd: flat clay color, pure black square eyes, no gradients, highlights or shadows.
     Poses snap to the pixel grid: body, eyes and hands move by at least half a block, and a tilted head is the left and right halves offset by half a block, not a rotated drawing.
     The timing of the motion is still continuous, so the rhythm is soft and the outline is hard. No snapping when the body is very small, rounded or only a dashed outline. */
  const CLAY = '#D97757', BLACK = '#000000', GOLD = '#F0AC54', half = v => (Math.sign(v) * Math.floor(Math.abs(v) * 2 + 0.5)) / 2;
  function create(parent, { cell = 14, color = CLAY, ink = BLACK } = {}) {
    const g = make(parent, 'g'), part = () => make(g, 'path', { fill: color }), legs = part(), back = part(), body = part(), front = part(), halo = make(g, 'path', { 'stroke-linejoin': 'round' }), bits = part(), memo = make(g, 'path', { fill: GOLD }), skin = make(g, 'path'), eye = [0, 1].map(() => make(g, 'path', { fill: ink })), seed = rng(4242), rnd = Array.from({ length: 240 }, () => [seed(), seed(), seed()]); let last = null;
    const api = { el: g, cell, color, light: {},
      draw(pose) {
        const P = { ...REST, ...pose }, c = cell * P.k, { w, h } = P, sy = Math.max(0.2, 1 + P.e), sx = 1 / sy, L = 2 * P.legs * (1 - 0.72 * P.crouch) + P.bob, bulge = clamp(-P.e, 0, 1) * 0.35;
        const cy = -L - (h * sy) / 2, cos = Math.cos(P.rot), sin = Math.sin(P.rot);
        const world = (X, Y) => { const dy = Y - cy; return [P.x + (X * cos - dy * sin) * c, P.y + (cy + X * sin + dy * cos) * c]; };
        const at = (u, q) => [u * sx * (1 + bulge * 4 * q * (1 - q)) + P.lean * q + P.bend * q * q, -L - q * h * sy], on = (u, q) => world(...at(u, q)), shoulder = clamp(1 - 3 / h, 0.2, 0.9);
        /* Arrow to hand: switches on the spot as in macOS. The tip stays put, with one small bounce */
        const M0 = P.morph && (P.morph.m > 0 || P.morph.a !== 'clawd') ? P.morph : null, swap = M0 && M0.a !== M0.b && SKIN[M0.a] && SKIN[M0.b], now = swap && (M0.m < 0.2 ? M0.a : M0.b), M = swap ? { a: now, b: now, m: 1 } : M0, back3 = q => 1 + 2.7 * (q - 1) ** 3 + 1.7 * (q - 1) ** 2, pop = swap ? (M0.m < 0.2 ? 1 - M0.m : mix(0.8, 1, back3((M0.m - 0.2) / 0.8))) : 1, grid = !M && w >= 4 && h >= 3 && P.ghost < 0.02 && P.round < 0.01;
        /* A hand that reaches far has to reach exactly, so it is drawn at its true angle. A normal hand is a 1 × 2 block that moves up and down. */
        const longArm = (s, a, r, X0, Y0, pt) => { const th = Math.max(0.42, 1 / Math.sqrt(Math.max(0.5, r))), ca = Math.cos(a), sa = Math.sin(a); return path([[-0.5, -th], [r, -th], [r, th], [-0.5, th]].map(([X, Y]) => pt(X0 + s * (X * ca + Y * sa), Y0 - (X * sa - Y * ca)))); };
        const es = P.ek || clamp(Math.min(w / 7, h / 4), 0.3, 1), lim = Math.max(0, w / 2 - 0.85 * es), look = [(P.lookX * 0.85 + P.face * 1.15) * es, P.lookY * 0.75 * es], eyeU = s => clamp(s * (P.ew || Math.max(w / 3, w / 2 - 1.5)) + (P.ex || 0) + look[0], -lim, lim), eyeQ = P.eq != null ? P.eq : clamp(1 - ((2.5 * h) / 6 + look[1]) / h, 0.12, 0.88);
        for (const e of [legs, back, body, front]) e.style.display = M ? 'none' : '';
        if (grid) {
          const Hq = Math.max(1, half(h * sy)), Lq = half(L + P.bob * 0.6), tilt = Math.abs(P.rot) < 0.3 ? sin : 0, mid = -Lq - Hq / 2, pt = tilt || Math.abs(P.rot) < 1e-4 ? (X, Y) => [P.x + X * c, P.y + Y * c] : world;
          const off = q => half(P.lean * q + P.bend * q * q + (q - 0.5) * Hq * tilt), wide = q => Math.max(1, half((w / 2) * sx * (1 + bulge * 4 * q * (1 - q)))), lift = X => half(X * tilt);
          const rect = (x0, y0, x1, y1) => path([pt(x0 - 0.01, y0 - 0.01), pt(x1 + 0.01, y0 - 0.01), pt(x1 + 0.01, y1 + 0.01), pt(x0 - 0.01, y1 + 0.01)]);
          const slab = (x0, x1, y0, y1) => { if (!tilt) return rect(x0, y0, x1, y1); let d = '', a = x0, s = lift(x0 + 0.25); for (let x = x0 + 0.5; x <= x1 + 1e-6; x += 0.5) { const n = x < x1 - 1e-6 ? lift(x + 0.25) : NaN; if (n !== s) { d += rect(a, y0 + s, x, y1 + s); a = x; s = n; } } return d; };
          let d = '', N = Math.round(Hq * 2), j0 = 0, o0 = off(0.5 / N), w0 = wide(0.5 / N); for (let j = 1; j <= N; j++) { const q = (j + 0.5) / N, o1 = j < N ? off(q) : NaN, w1 = j < N ? wide(q) : NaN; if (o1 !== o0 || w1 !== w0) { d += slab(o0 - w0, o0 + w0, -Lq - j / 2, -Lq - j0 / 2); j0 = j; o0 = o1; w0 = w1; } } body.setAttribute('d', d);
          legs.setAttribute('d', P.legs < 0.02 ? '' : [0, 1, 2, 3].map(i => { const f = (P.feet && P.feet[i]) || [0, 0], u = legX(i, w), fx = (P.air ? half(u * sx) : half(u * Math.min(1, sx))) + f[0], hw = wide(0) - 0.5, X = clamp(fx, off(0) - hw, off(0) + hw), top = -Lq - 0.25 + lift(X), fy = -half(f[1]), knee = (top + fy) / 2; return rect(X - 0.5, top, X + 0.5, Math.max(top, knee)) + rect(fx - 0.5, Math.min(knee, fy - 0.5), fx + 0.5, fy); }).join(''));
          const arm = (s, a, r) => { const R = r * P.hands; if (R < 0.02) return ''; const X = off(shoulder) + s * wide(shoulder), Y = -Lq - half(shoulder * Hq) + lift(X); if (R > 1.7) return longArm(s, a, R, X, Y, pt); const up = half(2.2 * Math.sin(a) * Math.min(1.2, R)), out = Math.max(0.5, half(R * (0.35 + 0.65 * Math.max(0, Math.cos(a))))), x1 = X + s * out; return rect(Math.min(X - s * 0.5, x1), Y - up - 1, Math.max(X - s * 0.5, x1), Y - up + 1); };
          const A = arm(-1, P.la, P.lr) + arm(1, P.ra, P.rr); back.setAttribute('d', P.front ? '' : A); front.setAttribute('d', P.front ? A : '');
          [-1, 1].forEach((s, i) => { if (P.eyes < 0.02) return eye[i].setAttribute('d', ''); const X = half(eyeU(s) * sx) + off(eyeQ), Y = -Lq - Hq + half(Hq * (1 - eyeQ)) + lift(X), far = clamp(s * P.face), z = Math.max(0.5, half(es)) * P.eyes, W = (z * (far > 0.8 ? 0.75 : 1)) / 2, o = P.open, H = (o > 0.75 ? Math.max(0.5, half(z * o)) : o > 0.35 ? z / 2 : 0.2 * z) / 2, n = z / 2;
            eye[i].setAttribute('d', P.smile > 0.5 ? rect(X - 1.8 * n, Y - 0.1 * n, X - 0.5 * n, Y + n) + rect(X - n, Y - n, X + n, Y) + rect(X + 0.5 * n, Y - 0.1 * n, X + 1.8 * n, Y + n) : rect(X - W, Y - H, X + W, Y + H)); });
          const z = 0.5 * P.mark, mx = half(1 * sx) + off(0.42), my = -Lq - half(0.42 * Hq); memo.setAttribute('d', P.mark > 0.01 && w > 5 ? rect(mx - z, my - z, mx + z, my + z) : '');
        } else if (!M) {
          const side = 8, row = Array.from({ length: side + 1 }, (_, i) => i / side), bodyPts = [...row.map(q => on(-w / 2, q)), ...[...row].reverse().map(q => on(w / 2, q))];
          const leg = i => { const f = (P.feet && P.feet[i]) || [0, 0], u = legX(i, w), t = 0.5 * Math.min(1, w / 4), a = at(u, 0), fx = u * (P.air ? sx : 1) + f[0], fy = -f[1]; return P.legs < 0.02 ? '' : path([world(a[0] - t * sx, a[1] - 0.3), world(a[0] + t * sx, a[1] - 0.3), world(fx + t, fy), world(fx - t, fy)]); };
          const arm = (s, a, r) => (P.hands < 0.02 ? '' : longArm(s, a, r * P.hands, ...at((s * w) / 2, shoulder), world)), A = arm(-1, P.la, P.lr) + arm(1, P.ra, P.rr);
          legs.setAttribute('d', [0, 1, 2, 3].map(leg).join('')); body.setAttribute('d', path(bodyPts)); back.setAttribute('d', P.front ? '' : A); front.setAttribute('d', P.front ? A : ''); memo.setAttribute('d', '');
          const sq = [[-0.5, -0.5], [0, -0.5], [0.5, -0.5], [0.5, 0.5], [0, 0.5], [-0.5, 0.5]], arc = [[-0.72, 0.22], [0, -0.5], [0.72, 0.22], [0.72, 0.68], [0, -0.02], [-0.72, 0.68]];
          [-1, 1].forEach((s, i) => { const W = (1 - 0.28 * clamp(s * P.face)) * P.eyes * es, H = P.open * P.eyes * es, [bx, by] = at(eyeU(s), eyeQ); eye[i].setAttribute('d', P.eyes > 0.02 ? path(sq.map((p, k) => { const m = mix(p, arc[k], P.smile), y = m[1] * mix(Math.max(0.1 * es, H), P.eyes * es, P.smile); return world(bx + m[0] * W * sx, by + y * mix(1, sy, 0.5)); })) : ''); });
        }
        /* Morph: every block flies along an arc to its new place, the left ones first. Squash, tilt and jumps still affect the whole shape. Once complete there are no gaps between the blocks: it is one flat piece of pixel art. */
        if (M) { const A0 = shapeOf(M.a), B0 = shapeOf(M.b), N = Math.max(A0.cell.length, B0.cell.length), warp = ([X, Y]) => world(X * sx + (P.lean * -Y) / 8 + P.bend * (Y / 8) ** 2, Y * sy + 2 * 0.72 * P.crouch * 0.6 * (Y / -8)), box = ([X, Y], r, a) => [[-r, -r], [r, -r], [r, r], [-r, r]].map(([p, q]) => warp([X + p * Math.cos(a) - q * Math.sin(a), Y + p * Math.sin(a) + q * Math.cos(a)]));
          const move = (from, tt, i, n) => { const R = rnd[i % 240], late = 0.38 * (0.75 * (i / Math.max(1, n - 1)) + 0.25 * R[0]), q = clamp((M.m - late) / (1 - 0.38)), e = ease.inOut(q), s = Math.sin(Math.PI * q); return { p: [from[0] + (tt[0] - from[0]) * e + (R[1] - 0.5) * 2.6 * s, from[1] + (tt[1] - from[1]) * e - (0.6 + 1.8 * R[2]) * s], r: 0.51 - 0.1 * s, a: (R[0] - 0.5) * 2.4 * s }; };
          let d1 = '', d3 = ''; for (let i = 0; i < N; i++) { const v = move(A0.cell[Math.floor((i * A0.cell.length) / N)], B0.cell[Math.floor((i * B0.cell.length) / N)], i, N), q = path(box(v.p, v.r, v.a)); if (P.mark > 0.5 && i === Math.floor(N * 0.56)) d3 = q; else d1 += q; }
          bits.setAttribute('d', d1); memo.setAttribute('d', d3);
          [0, 1].forEach(j => { const v = move(A0.eye[j], B0.eye[j], j * 60, 61), o = Math.max(0.12, P.open); eye[j].setAttribute('d', path([[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]].map(([X, Y]) => warp([v.p[0] + X, v.p[1] + Y * o])))); });
          /* Putting on the cursor shape: the blocks fly over in orange, and the moment they are in place the whole thing snaps into a white cursor with a black edge. On the way back it first turns into blocks again, then they fly. */
          const S = SKIN[M.b] || SKIN[M.a], into = S && SKIN[M.b], sk = !S ? 0 : M.a === M.b ? 1 : into ? clamp((M.m - 0.76) / 0.06) : clamp(1 - M.m / 0.08), solid = into ? sk : 0;
          if (S) { if (sk >= 1) { bits.setAttribute('d', ''); memo.setAttribute('d', ''); } /* A cursor is rigid: it never stretches or squashes. A press only shrinks it slightly around the tip, so the proportions always match the reference */
            const z = (M.a === M.b ? pop : into ? mix(0.72, 1, back3(clamp((M.m - 0.76) / 0.24))) : 1) * (1 + 0.5 * clamp(P.e, -0.2, 0.2)), near = ([X, Y]) => world(S.tip[0] + (X - S.tip[0]) * z, S.tip[1] + (Y - S.tip[1]) * z), d = sk > 0.02 ? S.poly.map(q => path(q.map(near))).join('') : ''; halo.setAttribute('d', d); halo.setAttribute('fill', S.line); halo.setAttribute('stroke', S.line); halo.setAttribute('stroke-width', 2 * S.lw * c * z); halo.setAttribute('opacity', sk); skin.setAttribute('d', d); skin.setAttribute('fill', S.fill); skin.setAttribute('opacity', sk);
            if (solid > 0) [0, 1].forEach(j => { const o = Math.max(0.12, P.open), v = move(A0.eye[j], B0.eye[j], j * 60, 61), p = [v.p[0] + (S.eyes[j][0] + P.lookX * 0.4 - v.p[0]) * solid, v.p[1] + (S.eyes[j][1] + P.lookY * 0.4 - v.p[1]) * solid]; eye[j].setAttribute('d', path([[-0.62, -0.62], [0.62, -0.62], [0.62, 0.62], [-0.62, 0.62]].map(([X, Y]) => near([p[0] + X, p[1] + Y * o])))); }); } }
        if (!M) bits.setAttribute('d', ''); if (!M || !(SKIN[M.a] || SKIN[M.b])) for (const e of [halo, skin]) e.setAttribute('d', '');
        for (const e of [legs, back, body, front, bits]) { const rd = P.round > 0.01 && !P.ghost; e.setAttribute('fill-opacity', 1 - P.ghost); e.setAttribute('stroke', rd || P.ghost > 0.02 ? color : 'none'); e.setAttribute('stroke-width', rd ? c * 1.5 * P.round : c * 0.16); e.setAttribute('stroke-linejoin', rd ? 'round' : 'miter'); e.setAttribute('stroke-opacity', rd ? 1 : P.ghost); e.setAttribute('stroke-dasharray', rd ? 'none' : `${c * 0.5} ${c * 0.34}`); }
        g.setAttribute('opacity', P.alpha); g.style.display = P.alpha > 0.002 ? '' : 'none';
        last = { hand: s => { const a = s < 0 ? P.la : P.ra, r = (s < 0 ? P.lr : P.rr) * P.hands, [ox, oy] = at((s * w) / 2, shoulder); return world(ox + s * r * Math.cos(a), oy - r * Math.sin(a)); }, top: on(0, 1), mid: on(0, 0.5), c };
      },
      /* For the frame just drawn: hand(-1) / hand(1) = coordinates of the left / right hand tip, top = middle of the top of the head. For attaching props. */
      get hand() { return last.hand; }, get top() { return last.top; }, get mid() { return last.mid; } };
    return api;
  }

  /* Walking speed curve: accelerate, constant speed, slow down and stop. */
  const cruise = a => p => (p < a ? (p * p) / (2 * a * (1 - a)) : p <= 1 - a ? (p - a / 2) / (1 - a) : 1 - ((1 - p) * (1 - p)) / (2 * a * (1 - a)));
  const ring = (s, rate, freq) => (s < 0 ? 0 : Math.exp(-rate * s) * Math.cos(freq * s)), G = 78; // gravity, in blocks/s². The body is small, so it falls fast.

  function act(start, moves = [], { cell = 14, seed = 7 } = {}) {
    const ch = {}, legsOf = [], hops = [], hits = [], blinks = [], sounds = [], marks = {}, morphs = [], base = { ...REST, ...start };
    const chan = n => ch[n] || (ch[n] = { v0: base[n], tw: [] });
    const val = (n, t) => { const c = ch[n]; if (!c) return base[n]; for (let i = c.tw.length - 1; i >= 0; i--) { const k = c.tw[i]; if (t >= k.t) return t >= k.t + k.d ? k.to : k.from + (k.to - k.from) * k.e((t - k.t) / k.d); } return c.v0; };
    const to = (n, t, v, d = 0.3, e = ease.inOut) => { const c = chan(n), from = val(n, t); while (c.tw.length && c.tw[c.tw.length - 1].t >= t) c.tw.pop(); c.tw.push({ t, d, from, to: v, e }); };
    const set = (t, o, d, e) => { for (const n in o) to(n, t, o[n], d, e); }, blink = (t, d = 0.17) => blinks.push([t, d]), sound = (t, name, o = {}) => sounds.push({ t, name, ...o });
    /* Movement is recorded separately: every section gives x, y and the height above the ground. */
    const segs = [], posAt = t => { let r = { x: base.x, y: base.y, air: 0 }; for (const s of segs) { if (t < s.t) break; r = s.f(Math.min(t, s.t + s.d)); } return r; };
    const lookAt = (t, x, y = 0, d = 0.12) => { if (Math.abs(x - val('lookX', t)) + Math.abs(y - val('lookY', t)) > 0.9) blink(t - 0.02, 0.15); set(t, { lookX: x, lookY: y }, d, ease.out); };

    const V = {
      /* Controls any value of the pose directly, by = easing. With x or y it is a plain move (no jump). */
      to(t, { d = 0.3, by = ease.inOut, x: X, y: Y, ...v } = {}) { if (X != null || Y != null) { const p0 = posAt(1e9), A = X ?? p0.x, B = Y ?? p0.y; segs.push({ t, d, f: q => { const e = by(clamp((q - t) / d)); return { x: p0.x + (A - p0.x) * e, y: p0.y + (B - p0.y) * e, air: 0 }; } }); } set(t, v, d, by); },
      look(t, { x = 0, y = 0, face = clamp(x) - clamp(-x), d = 0.12 } = {}) { lookAt(t, x, y, d); to('face', t + 0.06, face * 0.7, 0.26, ease.out); },
      blink(t) { blink(t); },
      eyes(t, { open = 1, smile = 0, d = 0.14 } = {}) { set(t, { open, smile }, d, ease.out); },
      /* Walk to x. Feet don't move while they are on the ground: the stride is adjusted to a whole number of steps, and foot positions come from the distance walked. speed is in blocks/s. */
      walk(t, { to: X, speed = 9, effort = 0, on, id } = {}) { const p0 = posAt(1e9), dist = Math.abs(X - p0.x) / cell, dir = Math.sign(X - p0.x) || 1, acc = clamp(1.1 / Math.max(1.2, dist), 0.08, 0.5), d = dist / (speed * (1 - acc)), n = Math.max(1, Math.round((2 * dist) / (effort ? 2.2 : 3.1))), S = (2 * dist) / n, f = cruise(acc), duty = effort ? 0.68 : 0.56; if (on != null) t = on - d;
        segs.push({ t, d, f: q => ({ x: p0.x + (X - p0.x) * f(clamp((q - t) / d)), y: p0.y, air: 0 }) });
        legsOf.push({ t, d, dir, S, dist, duty, off: [0, 0.5, 0, 0.5], D: q => dist * f(clamp((q - t) / d)), effort });
        if (!effort) { lookAt(t - 0.1, dir * 0.8, 0); to('face', t - 0.04, dir * 0.85, 0.2, ease.out); to('lean', t, dir * 0.55, 0.2, ease.out); to('lean', t + d - 0.16, 0, 0.22); to('face', t + d - 0.05, dir * 0.35, 0.35); }
        for (let k = 1; k <= n; k++) { let a = t, b = t + d; for (let i = 0; i < 18; i++) { const m = (a + b) / 2; dist * f((m - t) / d) < (k * S) / 2 ? (a = m) : (b = m); } sound(a, 'step', { x: p0.x + (dir * k * S * cell) / 2, gain: effort ? 0.6 : 0.45, pitch: k % 2 ? 0 : 2 }); }
        if (id) marks[id] = t + d; return t + d; },
      /* Jump. Crouch first (anticipation), then spring up, squash on landing and rebound. height = how many blocks above the higher of the two ends; dur = seconds in the air, worked out from gravity if left out (too long for very far or high jumps, so set it there). */
      hop(t, { to: T, height = 2.2, antic = 0.24, on, id, deg, quiet = 0, dur } = {}) { const p0 = posAt(1e9), [X, Y] = T || [p0.x, p0.y], dx = (X - p0.x) / cell, up = Math.max(0.3, height + Math.max(0, (p0.y - Y) / cell)), down = Math.max(0.3, up - (p0.y - Y) / cell), G0 = Math.sqrt((2 * up) / G) + Math.sqrt((2 * down) / G), g1 = dur ? G * (G0 / dur) ** 2 : G, a = Math.sqrt((2 * up) / g1), b = Math.sqrt((2 * down) / g1), T1 = a + b, dir = Math.sign(dx); if (on != null) t = on - T1 - antic; const t1 = t + antic, t2 = t1 + T1;
        if (antic > 0.05) { set(t, { crouch: 0.62, e: -0.13, la: -0.85, ra: -0.85 }, antic * 0.72, ease.out); if (dir) { to('lean', t, -dir * 0.3, antic * 0.7, ease.out); lookAt(t - 0.06, dir * 0.8, clamp((Y - p0.y) / (cell * 10), -0.9, 0.6)); } }
        set(t1, { crouch: 0, e: 0.17, la: -1.15, ra: -1.15 }, 0.06, ease.out); to('lean', t1, dir * 0.35, 0.1, ease.out); to('e', t1 + 0.07, -0.02, a, ease.inOut); to('e', t1 + a, 0.1, b, ease.in); set(t1 + a * 0.7, { la: 0.75, ra: 0.75 }, b, ease.inOut);
        segs.push({ t: t1, d: T1, f: q => { const s = q - t1, y = s < a ? up - 0.5 * g1 * (a - s) ** 2 : up - 0.5 * g1 * (s - a) ** 2, x = clamp(s / T1), g = p0.y + (Y - p0.y) * (x < 1 ? 0 : 1); return { x: p0.x + (X - p0.x) * x, y: p0.y - y * cell, air: x >= 1 ? 0 : Math.max(0, (g - (p0.y - y * cell)) / cell), rot: dir * 0.13 * Math.sin(Math.PI * 2 * x) * -1 * clamp(Math.abs(dx) / 8, 0.25, 1), tuck: Math.sin(Math.PI * x) ** 0.7 }; } });
        hops.push({ t: t1, d: T1, far: Math.hypot(X - p0.x, Y - p0.y) }); const hit = clamp(Math.sqrt(down) / 2.1, 0.35, 1.25); hits.push({ t: t2, k: hit }); set(t2, { e: 0, lean: 0 }, 0.05); set(t2 + 0.05, { la: 0, ra: 0 }, 0.3, ease.inOut);
        if (!quiet) { sound(t1, 'hop', { x: p0.x, gain: 0.35 }); } sound(t2, 'land', { x: X, gain: 0.3 + 0.35 * hit, deg }); if (id) marks[id] = t2; return t2; },
      /* Dash: pull back slightly first, then slide to [x, y] at high speed, stretched into a streak, overshoot and spring back. There is no walking, so it suits morphed shapes and sliders. */
      dash(t, { to: T, d = 0.2, antic = 0.1, smear = 1, on, id } = {}) { if (on != null) t = on - d - antic; const p0 = posAt(1e9), [X, Y] = Array.isArray(T) ? T : [T, p0.y], dir = Math.sign(X - p0.x) || 1, t1 = t + antic; if (antic) { to('lean', t, -dir * 0.7, antic, ease.out); to('e', t, -0.08, antic, ease.out); } set(t1, { lean: 0, e: 0 }, 0.05);
        segs.push({ t: t1, d, dash: smear, f: q => { const e = ease.inOut(clamp((q - t1) / d)); return { x: p0.x + (X - p0.x) * e, y: p0.y + (Y - p0.y) * e, air: 0 }; } }); sound(t1, 'whoosh', { x: X, gain: 0.35, d }); hits.push({ t: t1 + d, k: 0.16 }); if (id) marks[id] = t1 + d; return t1 + d; },
      /* Push something heavy: lean back, brace, get stuck for a moment (stall), then shove it along bit by bit. Put the pushed object at play.edge(t). */
      push(t, { to: X, stall = 0.45, speed = 4.2, id } = {}) { const p0 = posAt(1e9), dir = Math.sign(X - p0.x) || 1, near = dir > 0 ? ['ra', 'rr'] : ['la', 'lr'], far = dir > 0 ? ['la', 'lr'] : ['ra', 'rr'];
        to('face', t, dir, 0.2, ease.out); lookAt(t, dir * 0.9, 0.1); to('lean', t, -dir * 0.5, 0.16, ease.out); to('lean', t + 0.16, dir * 1.5, 0.12, ease.in); set(t + 0.1, { [near[0]]: 0.05, [near[1]]: 1.5, [far[0]]: -0.7, [far[1]]: 0.8 }, 0.16, ease.in); set(t + 0.28, { open: 0.45, crouch: 0.3 }, 0.12, ease.out); hits.push({ t: t + 0.28, k: 0.3 }); sound(t + 0.28, 'thud', { x: p0.x, gain: 0.4 });
        const t1 = t + 0.28 + stall, t2 = V.walk(t1, { to: X, speed, effort: 1 }); legsOf.push({ slip: 1, t: t + 0.3, d: stall, dir }); set(t2, { lean: 0, crouch: 0, open: 1, la: 0, ra: 0, lr: 1, rr: 1 }, 0.3, ease.inOut); to('face', t2 + 0.1, dir * 0.3, 0.3); if (id) marks[id] = t2; return t2; },
      /* Typing: the hands tap down in turn and the body bobs with them. Every tap makes a sound; times can be the real times at which characters appear. */
      type(t, { d = 1, cps = 11, x = 0.2 } = {}) { const n = Math.round(d * cps), r = rng(Math.round(t * 1000) + seed); lookAt(t - 0.1, x, 0.75); set(t - 0.1, { la: -0.95, ra: -0.95, lr: 1.25, rr: 1.25, front: 1, crouch: 0.12 }, 0.14, ease.out);
        for (let i = 0, q = t; i < n; i++) { q = t + ((i + (r() - 0.5) * 0.5) / n) * d; const a = i % 2 ? 'la' : 'ra'; to(a, q - 0.05, -0.5, 0.05, ease.out); to(a, q, -1.15, 0.045, ease.in); hits.push({ t: q, k: 0.055 }); sound(q, 'key', { gain: 0.3 + 0.2 * r(), pitch: Math.floor(r() * 4) }); }
        set(t + d + 0.08, { la: 0, ra: 0, lr: 1, rr: 1, crouch: 0 }, 0.22); to('front', t + d + 0.2, 0, 0.001); return t + d; },
      reach(t, { hand = 1, a = 0, r = 2.2, d = 0.28 } = {}) { const s = hand < 0 ? ['la', 'lr'] : ['ra', 'rr']; to(s[1], t, 0.7, 0.1, ease.out); to(s[1], t + 0.1, r, d, ease.spring(0.72, 9)); to(s[0], t + 0.04, a, d, ease.out); lookAt(t - 0.05, (hand < 0 ? -1 : 1) * 0.9 * Math.cos(a), -Math.sin(a) * 0.9); to('lean', t + 0.08, (hand < 0 ? -1 : 1) * 0.5 * Math.cos(a), d, ease.out); },
      relax(t, { d = 0.32 } = {}) { set(t, { la: 0, ra: 0, lr: 1, rr: 1, lean: 0, crouch: 0, front: 0, open: 1, smile: 0, face: 0, lookX: 0, lookY: 0 }, d, ease.inOut); },
      wave(t, { hand = 1, n = 3 } = {}) { const a = hand < 0 ? 'la' : 'ra'; to(a, t, -0.4, 0.1, ease.out); to(a, t + 0.1, 1.25, 0.16, ease.out); for (let i = 0; i < n; i++) { to(a, t + 0.28 + i * 0.26, 0.65, 0.13); to(a, t + 0.41 + i * 0.26, 1.25, 0.13); } to(a, t + 0.4 + n * 0.26, 0, 0.26); set(t, { smile: 1 }, 0.12); set(t + 0.4 + n * 0.26, { smile: 0 }, 0.12); },
      /* Holding something up: both hands push upward, and the prop hangs above clawd.top. */
      lift(t, { d = 0.3 } = {}) { set(t, { crouch: 0.55, la: -0.6, ra: -0.6, lookY: 0.6 }, 0.16, ease.out); set(t + 0.2, { crouch: 0.08, la: 1.32, ra: 1.32, lr: 1.9, rr: 1.9, lookY: -0.7 }, d, ease.spring(0.7, 9)); hits.push({ t: t + 0.2 + d, k: 0.18 }); },
      think(t, { d = 1.6, side = 1 } = {}) { lookAt(t, side * 0.8, -1); set(t, { lean: -side * 0.28, face: side * 0.4 }, 0.3, ease.out); const s = side < 0 ? ['la', 'lr'] : ['ra', 'rr']; to(s[0], t + 0.05, 1.05, 0.25, ease.out); to(s[1], t + 0.05, 1.35, 0.25, ease.out); legsOf.push({ tap: 1, t: t + 0.2, d: d - 0.2, i: side < 0 ? 0 : 3 }); set(t + d, { lean: 0, face: 0, [s[0]]: 0, [s[1]]: 1 }, 0.22); lookAt(t + d, 0, 0); return t + d; },
      /* Surprise, or an idea: squash first, then spring straight with wide eyes, and slowly settle back. */
      wow(t, { k = 1 } = {}) { set(t, { e: -0.14 * k, crouch: 0.35 * k, open: 0.5 }, 0.09, ease.out); set(t + 0.1, { e: 0.13 * k, crouch: 0, open: 1.38, la: 0.55 * k, ra: 0.55 * k }, 0.1, ease.out); set(t + 0.24, { e: 0 }, 0.5, ease.spring(0.45, 14)); set(t + 0.75, { open: 1, la: 0, ra: 0 }, 0.35); },
      cheer(t, { n = 2, height = 1.5, on } = {}) { if (on != null) t = on - 0.2 - 2 * Math.sqrt((2 * height) / G); let q = t; for (let i = 0; i < n; i++) q = V.hop(q, { height, antic: i ? 0.1 : 0.2 }) + 0.02; set(t + 0.16, { smile: 1 }, 0.1); set(t + 0.22, { la: 1.25, ra: 1.25, lr: 1.35, rr: 1.35 }, 0.12, ease.out); set(q + 0.3, { la: 0, ra: 0, lr: 1, rr: 1 }, 0.3); set(q + 0.5, { smile: 0 }, 0.14); return q; },
      sad(t, { k = 1, d = 0.7 } = {}) { set(t, { crouch: 0.42 * k, e: -0.07 * k, la: -1.1 * k, ra: -1.1 * k, open: 1 - 0.35 * k, lookY: 0.95 * k, lookX: 0, lean: 0 }, d, ease.inOut); },
      sleep(t) { set(t, { open: 0, crouch: 0.5, la: -1, ra: -1, e: -0.05 }, 0.8); blinks.push([t, -1]); }, wake(t) { set(t, { open: 0.3 }, 0.25); set(t + 0.5, { open: 0 }, 0.2); set(t + 0.85, { open: 1, crouch: 0, e: 0, la: 0, ra: 0 }, 0.3, ease.spring(0.6, 10)); },
      /* Growing: from a pixel into Clawd, or only eyes, hands or legs. d is short; the overshoot makes it feel alive. */
      grow(t, o = {}) { const { d = 0.55, ...v } = o; set(t, v, d, ease.spring(0.52, 11)); hits.push({ t: t + 0.05, k: 0.22 }); sound(t, 'pop', { gain: 0.5 }); },
      /* Talking: with no mouth, it is a few pixel tones and small body movements. mood: yes rises, no sinks, ask ends on a rise, oh is surprise, hm is a mutter. */
      say(t, { mood = 'yes' } = {}) { const n = { yes: 2, no: 2, ask: 3, oh: 1, hm: 4 }[mood] || 2; for (let i = 0; i < n; i++) { to('e', t + i * 0.1, 0.06, 0.04, ease.out); to('e', t + i * 0.1 + 0.04, 0, 0.06); } if (mood === 'no') { to('lookX', t, -0.7, 0.07); to('lookX', t + 0.12, 0.7, 0.09); to('lookX', t + 0.26, 0, 0.09); } sound(t, 'voice', { mood, gain: 0.4 }); return t + n * 0.1; },
      hit(t, { k = 0.6 } = {}) { hits.push({ t, k }); },
      /* Morph: crouch to gather energy, then burst apart and reassemble. to = a name in SHAPES, or your own character drawing (an array with one string per row). back turns into Clawd again. */
      morph(t, { to: S, d = 0.62, on, id } = {}) { if (on != null) t = on - d * 0.92; const prev = morphs.length ? morphs[morphs.length - 1].b : 'clawd'; shapeOf(S); set(t - 0.14, { e: -0.12, crouch: 0.3 }, 0.12, ease.out); set(t, { e: 0, crouch: 0 }, 0.1, ease.out); morphs.push({ t, d, a: prev, b: S }); hits.push({ t: t + d * 0.92, k: 0.4 }); sound(t, 'scatter', { gain: 0.5, d }); sound(t + d * 0.92, 'snap', { gain: 0.5 }); if (id) marks[id] = t + d; return t + d; },
      /* The macOS "shake the mouse and the pointer gets bigger": a few quick shakes left and right while growing to k. Morph into cursor first. */
      shake(t, { d = 0.5, amp = 60, k = 1.6 } = {}) { const p0 = posAt(1e9); segs.push({ t, d, f: q => { const s = clamp((q - t) / d); return { x: p0.x + Math.sin(s * Math.PI * 6) * amp * Math.sin(Math.PI * s), y: p0.y, air: 0 }; } }); to('k', t + d * 0.35, k, d * 0.65, ease.spring(0.6, 9)); sound(t, 'shake', { gain: 0.35, d }); return t + d; },
      back(t, o = {}) { return V.morph(t, { ...o, to: 'clawd' }); },
    };
    for (const [verb, t, o] of moves) { if (!V[verb]) throw new Error(`Clawd has no move called ${verb}. Available: ${Object.keys(V).join(' ')}`); V[verb](t, o); }

    /* Blinks even when nothing is scheduled, at irregular intervals. */
    const r = rng(seed * 977); for (let t = 0.9 + r() * 2; t < 1200; t += 1.9 + r() * 3.2) if (!blinks.some(b => Math.abs(b[0] - t) < 0.8)) { blinks.push([t, 0.17]); if (r() < 0.16) blinks.push([t + 0.26, 0.15]); }
    const shut = t => { let m = 0; for (const [a, d] of blinks) if (d > 0 && t > a && t < a + d) m = Math.max(m, Math.sin((Math.PI * (t - a)) / d) ** 0.6); return m; };
    /* The upper body is a spring on the lower body: sideways acceleration goes through a damped spring, so it leans back on starts and pitches forward on sudden stops. */
    const drag = t => { const h = 0.03; let s = 0; for (let i = 0; i < 20; i++) { const q = t - i * h, a = (posAt(q).x - 2 * posAt(q - h).x + posAt(q - 2 * h).x) / (h * h * cell); s += a * Math.exp(-7 * i * h) * Math.sin(17 * i * h) * h; } return clamp(-s * 0.022, -1.5, 1.5); };

    const pose = t => {
      const P = { ...base }; for (const n in ch) P[n] = val(n, t); const p = posAt(t); P.x = p.x; P.y = p.y; P.air = p.air || 0; P.rot += p.rot || 0;
      for (const k of morphs) if (t >= k.t) P.morph = t < k.t + k.d ? { a: k.a, b: k.b, m: (t - k.t) / k.d } : k.b === 'clawd' ? null : { a: k.b, b: k.b, m: 1 };
      const M = P.morph, stiff = !M ? 0 : SKIN[M.a] && SKIN[M.b] ? 1 : SKIN[M.b] ? clamp(M.m) : SKIN[M.a] ? 1 - clamp(M.m) : 0; // a cursor is rigid: it hardly deforms on dashes and sudden stops
      for (const g of segs) if (g.dash && t > g.t && t < g.t + g.d) { const a = posAt(t - 0.012), b = posAt(t + 0.012), vx = (b.x - a.x) / 0.024 / cell, vy = (b.y - a.y) / 0.024 / cell, G = g.dash * (1 - 0.9 * stiff), k = Math.min(1.6, Math.abs(vx) / 90) * G; P.w *= 1 + k; P.e += Math.min(0.9, Math.abs(vy) / 110) * G - 0.14 * k; }
      let squash = 0; for (const h of hits) if (t >= h.t && t < h.t + 1) squash += h.k * ring(t - h.t, 9.5, 19); P.e += -0.24 * squash; P.crouch = clamp(P.crouch + Math.max(0, squash) * 0.6);
      P.e += 0.011 * Math.sin(t * 2.05 + seed) * (P.air ? 0 : 1); P.open *= 1 - 0.94 * shut(t); P.bend += drag(t) * (1 - 0.85 * stiff);
      const feet = [[0, 0], [0, 0], [0, 0], [0, 0]];
      if (p.tuck) feet.forEach((f, i) => { f[1] = p.tuck * (i % 3 ? 0.55 : 0.8); f[0] = Math.sign(LEGS[i]) * p.tuck * 0.25; });
      for (const L of legsOf) if (t >= L.t && t <= L.t + L.d) { const q = t - L.t;
        if (L.tap) feet[L.i][1] += 0.55 * Math.max(0, Math.sin(q * 15)) ** 2;
        else if (L.slip) feet.forEach((f, i) => { const c = (q * 5 + i * 0.25) % 1; f[0] -= L.dir * (c < 0.7 ? c / 0.7 : (1 - c) / 0.3) * 0.9; f[1] += c < 0.7 ? 0 : 0.35; });
        else { const D = L.D(t), u0 = D / L.S, env = clamp(Math.min(D, L.dist - D) / (0.3 * L.S)); feet.forEach((f, i) => { const u = u0 + L.duty / 2 + L.off[i], z = u - Math.floor(u); if (z < L.duty) f[0] += L.dir * L.S * (L.duty / 2 - z); else { const s = (z - L.duty) / (1 - L.duty); f[0] += L.dir * L.S * L.duty * (ease.inOut(s) - 0.5); f[1] += Math.sin(Math.PI * s) * (L.effort ? 0.45 : 0.95) * env; } });
          P.bob += 0.2 * (1 - Math.cos(4 * Math.PI * u0)) * 0.5 * env; if (!L.effort) { const sw = 0.4 * Math.sin(2 * Math.PI * u0) * env; P.la += sw; P.ra -= sw; P.rot += 0.02 * Math.sin(2 * Math.PI * u0) * env; } else P.lean += 0.12 * Math.sin(4 * Math.PI * u0); } }
      if (legsOf.some(L => L.slip && t >= L.t && t <= L.t + L.d)) P.lean += 0.07 * Math.sin(t * 74); P.feet = feet; return P; };
    /* While pushing: where the edge of the pushed object that touches the hands is. */
    pose.edge = (t, dir = 1) => { const P = pose(t); return P.x + dir * (P.w / 2 + (dir > 0 ? P.rr : P.lr)) * cell; };
    pose.at = marks; pose.hops = hops; pose.sounds = sounds; pose.pos = posAt; return pose;
  }
  /* Puts the tip of a cursor shape exactly at (x, y): returns the ground point. */
  const aim = (shape, x, y, cell, k = 1) => [x - SKIN[shape].tip[0] * cell * k, y - SKIN[shape].tip[1] * cell * k];
  /* Whether it is a cursor right now (not while the blocks are still flying) */
  const isTip = P => !!(P.morph && SKIN[P.morph.b] && (P.morph.a === P.morph.b || SKIN[P.morph.a]));
  window.Clawd = { create, act, aim, isTip, REST, SHAPES, SKIN };
})();
