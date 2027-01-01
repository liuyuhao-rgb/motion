/* Subframe blending: unpacks lossless PNG subframes, averages them in linear light and converts them to yuv420p in BT.709 video range. render.mjs uses it for motion blur.
   The computation is in blend.c; the compiled blend.wasm is next to it, so no compiler is needed. */
import fs from 'node:fs';
const { instance: { exports: X } } = await WebAssembly.instantiate(fs.readFileSync(new URL('./blend.wasm', import.meta.url))), mem = X.memory;
let top = (X.__heap_base.value + 63) & ~63; const alloc = n => { const p = top; top += (n + 127) & ~63; const more = top - mem.buffer.byteLength; if (more > 0) mem.grow(Math.ceil(more / 65536)); return p; };
/* Conversion tables: LIN turns 8-bit coded values into 18-bit linear light, GAM turns them back into 8.6 fixed point. Pixels that didn't move must survive the round trip exactly, and that takes 18 bits: with fewer, the two darkest levels would merge into one */
const TOP = (1 << 18) - 1, LIN = new Uint32Array(mem.buffer, X.lin(), 256), GAM = new Uint16Array(mem.buffer, X.gam(), TOP + 1);
for (let i = 0; i <= TOP; i++) GAM[i] = Math.round(255 * 64 * (i / TOP) ** (1 / 2.2)); for (let v = 0; v < 256; v++) { LIN[v] = Math.round(TOP * (v / 255) ** 2.2); GAM[LIN[v]] = v * 64; }

export class Blender {
  /* slots is the highest number of subframes in a frame. Memory is reserved all at once but only really taken up when it is used */
  constructor(W, H, slots = 16) { const size = (W * 3 + 1) * H; Object.assign(this, { W, H, slots, size, n: 0, box: null, img: Array.from({ length: slots }, () => ({ p: alloc(size + 64), w: 0, h: 0 })), src: alloc(size * 1.02 + 4096), P: alloc(slots * 4), Q: alloc(slots * 4), B: alloc(16), K: alloc(64), outs: [alloc(W * H * 1.5), alloc(W * H * 1.5)], turn: 0 });
    const y = x => Math.round(x * (219 / 255) * 16384), c = x => Math.round(x * (224 / 255) * 4096), yr = y(0.2126), yb = y(0.0722), ur = c(-0.2126 / 1.8556), ub = c(0.5), vr = c(0.5), vb = c(-0.0722 / 1.5748); new Int32Array(mem.buffer, this.K, 11).set([yr, y(1) - yr - yb, yb, (16 << 20) + (1 << 19), ur, -ur - ub, ub, vr, -vr - vb, vb, 128 * 2097152 + 1048576]); }
  start() { this.n = 0; this.box = null; }
  /* Adds a subframe. The first one is the base image and must be a full image; once box is set, the rest can be just that area */
  add(b) { const w = b.readUInt32BE(16), h = b.readUInt32BE(20), im = this.img[this.n], full = w === this.W && h === this.H, q = this.box; if (!im) throw new Error(`At most ${this.slots} subframes per frame`); if (b[24] !== 8 || b[25] !== 2 || b[28]) throw new Error(`Unexpected PNG format: ${b[24]} bits, type ${b[25]}`); if (!full && !(q && w === q[2] - q[0] && h === q[3] - q[1])) throw new Error(`Wrong subframe size: ${w}×${h}`);
    const src = Buffer.from(mem.buffer, this.src, this.size * 1.02 + 4096); let m = 0; for (let p = 8; p < b.length; ) { const n = b.readUInt32BE(p), k = b.toString('latin1', p + 4, p + 8); if (k === 'IDAT') m += b.copy(src, m, p + 8, p + 8 + n); if (k === 'IEND') break; p += n + 12; }
    const size = (w * 3 + 1) * h, r = X.inflate(this.src, m, im.p, size); if (r !== size) throw new Error(`PNG decompression failed: ${r}`); if (X.unfilter(im.p, w, h)) throw new Error('Invalid PNG filter type'); im.w = w; im.h = h; this.n++; }
  /* Where the first two full images differ: [left, top, right, bottom], or null if they are identical */
  diff() { return X.diff(this.img[0].p, this.img[1].p, this.W, this.H, this.B) ? [...new Int32Array(mem.buffer, this.B, 4)] : null; }
  /* Blends one frame. Without a box the base image is used as it is. Two output buffers take turns, so the previous frame isn't overwritten while it is still being written out */
  frame() { const q = this.box, n = q ? this.n : 1; if (q) { const P = new Uint32Array(mem.buffer, this.P, n), Q = new Uint32Array(mem.buffer, this.Q, n); for (let k = 0; k < n; k++) { const { p, w, h } = this.img[k], s = w * 3 + 1; P[k] = p + 1 + (w === this.W && h === this.H ? q[1] * s + q[0] * 3 : 0); Q[k] = s; } new Uint32Array(mem.buffer, this.B, 4).set(q); }
    const o = this.outs[(this.turn ^= 1)]; X.yuv(this.img[0].p, this.W, this.H, n, this.P, this.Q, this.B, this.K, o); return Buffer.from(mem.buffer, o, this.W * this.H * 1.5); }
}
