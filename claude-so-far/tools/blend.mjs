/* 子帧合成：解开无损的 PNG 子帧，在线性光里平均，转成 BT.709 电视范围的 yuv420p。render.mjs 用它做运动模糊。
   计算部分是 blend.c，编译好的 blend.wasm 放在旁边，不需要装编译器。 */
import fs from 'node:fs';
const { instance: { exports: X } } = await WebAssembly.instantiate(fs.readFileSync(new URL('./blend.wasm', import.meta.url))), mem = X.memory;
let top = (X.__heap_base.value + 63) & ~63; const alloc = n => { const p = top; top += (n + 127) & ~63; const more = top - mem.buffer.byteLength; if (more > 0) mem.grow(Math.ceil(more / 65536)); return p; };
/* 换算表：LIN 把 8 位编码值换成 18 位线性光，GAM 换回 8.6 位定点。没动的像素来回换算后必须一点不差，所以要 18 位：再少，最暗的两级会并成一级 */
const TOP = (1 << 18) - 1, LIN = new Uint32Array(mem.buffer, X.lin(), 256), GAM = new Uint16Array(mem.buffer, X.gam(), TOP + 1);
for (let i = 0; i <= TOP; i++) GAM[i] = Math.round(255 * 64 * (i / TOP) ** (1 / 2.2)); for (let v = 0; v < 256; v++) { LIN[v] = Math.round(TOP * (v / 255) ** 2.2); GAM[LIN[v]] = v * 64; }

export class Blender {
  /* slots 是一帧最多几个子帧。内存一次要够，用到才真正占用 */
  constructor(W, H, slots = 16) { const size = (W * 3 + 1) * H; Object.assign(this, { W, H, slots, size, n: 0, box: null, img: Array.from({ length: slots }, () => ({ p: alloc(size + 64), w: 0, h: 0 })), src: alloc(size * 1.02 + 4096), P: alloc(slots * 4), Q: alloc(slots * 4), B: alloc(16), K: alloc(64), outs: [alloc(W * H * 1.5), alloc(W * H * 1.5)], turn: 0 });
    const y = x => Math.round(x * (219 / 255) * 16384), c = x => Math.round(x * (224 / 255) * 4096), yr = y(0.2126), yb = y(0.0722), ur = c(-0.2126 / 1.8556), ub = c(0.5), vr = c(0.5), vb = c(-0.0722 / 1.5748); new Int32Array(mem.buffer, this.K, 11).set([yr, y(1) - yr - yb, yb, (16 << 20) + (1 << 19), ur, -ur - ub, ub, vr, -vr - vb, vb, 128 * 2097152 + 1048576]); }
  start() { this.n = 0; this.box = null; }
  /* 加一张子帧。第一张是底图，要整图；定了 box 之后可以只给那一块 */
  add(b) { const w = b.readUInt32BE(16), h = b.readUInt32BE(20), im = this.img[this.n], full = w === this.W && h === this.H, q = this.box; if (!im) throw new Error(`一帧最多 ${this.slots} 个子帧`); if (b[24] !== 8 || b[25] !== 2 || b[28]) throw new Error(`没料到的 PNG 格式：${b[24]} 位，类型 ${b[25]}`); if (!full && !(q && w === q[2] - q[0] && h === q[3] - q[1])) throw new Error(`子帧大小不对：${w}×${h}`);
    const src = Buffer.from(mem.buffer, this.src, this.size * 1.02 + 4096); let m = 0; for (let p = 8; p < b.length; ) { const n = b.readUInt32BE(p), k = b.toString('latin1', p + 4, p + 8); if (k === 'IDAT') m += b.copy(src, m, p + 8, p + 8 + n); if (k === 'IEND') break; p += n + 12; }
    const size = (w * 3 + 1) * h, r = X.inflate(this.src, m, im.p, size); if (r !== size) throw new Error(`PNG 解压出错：${r}`); if (X.unfilter(im.p, w, h)) throw new Error('PNG 滤波类型不对'); im.w = w; im.h = h; this.n++; }
  /* 前两张整图哪里不一样：[左, 上, 右, 下]，完全相同时返回 null */
  diff() { return X.diff(this.img[0].p, this.img[1].p, this.W, this.H, this.B) ? [...new Int32Array(mem.buffer, this.B, 4)] : null; }
  /* 合成一帧。没定 box 就直接用底图。两块输出内存轮着用，上一帧还在写出时不会被盖掉 */
  frame() { const q = this.box, n = q ? this.n : 1; if (q) { const P = new Uint32Array(mem.buffer, this.P, n), Q = new Uint32Array(mem.buffer, this.Q, n); for (let k = 0; k < n; k++) { const { p, w, h } = this.img[k], s = w * 3 + 1; P[k] = p + 1 + (w === this.W && h === this.H ? q[1] * s + q[0] * 3 : 0); Q[k] = s; } new Uint32Array(mem.buffer, this.B, 4).set(q); }
    const o = this.outs[(this.turn ^= 1)]; X.yuv(this.img[0].p, this.W, this.H, n, this.P, this.Q, this.B, this.K, o); return Buffer.from(mem.buffer, o, this.W * this.H * 1.5); }
}
