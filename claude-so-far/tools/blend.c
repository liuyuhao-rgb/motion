/* The computation for blend.mjs, compiled to WebAssembly. After changing it, compile again:
   clang --target=wasm32 -O3 -msimd128 -mbulk-memory -nostdlib -Wl,--no-entry -Wl,--export=__heap_base -o tools/blend.wasm tools/blend.c */
#include <stdint.h>
#include <wasm_simd128.h>
typedef uint8_t u8; typedef uint16_t u16; typedef uint32_t u32; typedef uint64_t u64; typedef int32_t i32;
#define EX(f) __attribute__((export_name(#f)))
#define L(p) wasm_v128_load(p)
#define S(p, v) wasm_v128_store(p, v)

/* ---- Two conversion tables, filled in by blend.mjs ---- */
static u32 LIN[256]; static u16 GAM[1 << 18];
EX(lin) u32 *lin(void) { return LIN; }
EX(gam) u16 *gam(void) { return GAM; }

/* ---- Decompressing zlib data ---- */
static u32 LT[1 << 15], DT[1 << 15], CT[1 << 7];                      /* Table entry: bits 0–4 code length, bits 5–9 number of extra bits, bit 10 literal, bit 11 end of block, value from bit 16 */
enum { LIT = 1 << 10, END = 1 << 11 };
static const u16 LB[] = {3,4,5,6,7,8,9,10,11,13,15,17,19,23,27,31,35,43,51,59,67,83,99,115,131,163,195,227,258}, DB[] = {1,2,3,4,5,7,9,13,17,25,33,49,65,97,129,193,257,385,513,769,1025,1537,2049,3073,4097,6145,8193,12289,16385,24577};
static const u8 LE[] = {0,0,0,0,0,0,0,0,1,1,1,1,2,2,2,2,3,3,3,3,4,4,4,4,5,5,5,5,0}, DE[] = {0,0,0,0,1,1,2,2,3,3,4,4,5,5,6,6,7,7,8,8,9,9,10,10,11,11,12,12,13,13}, ORD[] = {16,17,18,0,8,7,9,6,10,5,11,4,12,3,13,2,14,1,15};
static u32 build(u32 *T, const u8 *len, u32 n, int kind) {            /* kind: 0 code length table, 1 literals and lengths, 2 distances. Returns the mask for lookups */
  u32 cnt[16] = {0}, next[16], code = 0, max = 15; for (u32 i = 0; i < n; i++) cnt[len[i]]++; cnt[0] = 0; while (max > 1 && !cnt[max]) max--;
  next[0] = 0; for (u32 b = 1; b < 16; b++) { code = (code + cnt[b - 1]) << 1; next[b] = code; } u32 N = 1u << max; for (u32 i = 0; i < N; i++) T[i] = 0;
  for (u32 i = 0; i < n; i++) { u32 l = len[i]; if (!l) continue; u32 c = next[l]++, r = 0; for (u32 b = 0; b < l; b++) r |= ((c >> b) & 1) << (l - 1 - b);
    u32 e = kind == 0 ? i << 16 | l : kind == 2 ? (i < 30 ? (u32)DB[i] << 16 | DE[i] << 5 | l : 0) : i < 256 ? i << 16 | LIT | l : i == 256 ? END | l : i < 286 ? (u32)LB[i - 257] << 16 | LE[i - 257] << 5 | l : 0; for (u32 j = r; j < N; j += 1u << l) T[j] = e; }
  return N - 1; }
static u8 IDX[16][16]; static u32 STEP[16]; static int ready;
EX(inflate) i32 inflate(const u8 *in, u32 n, u8 *out, u32 m) {        /* Input and output both need 32 spare bytes at the end */
  if (!ready) { for (u32 d = 1; d < 16; d++) { STEP[d] = 16 - 16 % d; for (u32 i = 0; i < 16; i++) IDX[d][i] = i % d; } ready = 1; }
  const u8 *ie = in + n; u8 *o = out, *oe = out + m; u64 bb = 0; u32 bc = 0, last, lm, dm; in += 2;
#define FILL do { bb |= *(const u64 *)in << bc; in += (63 - bc) >> 3; bc |= 56; } while (0)
#define DROP(k) do { u32 k_ = (k); bb >>= k_; bc -= k_; } while (0)
#define BITS(k) ((u32)bb & ((1u << (k)) - 1))
  do { if (in > ie + 8) return -1; FILL; last = BITS(1); u32 type = (bb >> 1) & 3; DROP(3); u8 len[320];
    if (type == 0) { DROP(bc & 7); in -= bc >> 3; bb = 0; bc = 0; u32 k = in[0] | in[1] << 8; in += 4; if (in + k > ie || k > (u32)(oe - o)) return -2; __builtin_memcpy(o, in, k); o += k; in += k; continue; }
    if (type == 3) return -3;
    if (type == 1) { u32 i = 0; for (; i < 144; i++) len[i] = 8; for (; i < 256; i++) len[i] = 9; for (; i < 280; i++) len[i] = 7; for (; i < 288; i++) len[i] = 8; lm = build(LT, len, 288, 1); for (i = 0; i < 30; i++) len[i] = 5; dm = build(DT, len, 30, 2); }
    else { u32 hl = BITS(5) + 257, hd = ((bb >> 5) & 31) + 1, hc = ((bb >> 10) & 15) + 4; DROP(14); u8 cl[19] = {0}; for (u32 i = 0; i < hc; i++) { FILL; cl[ORD[i]] = BITS(3); DROP(3); } u32 cm = build(CT, cl, 19, 0);
      for (u32 i = 0; i < hl + hd; ) { FILL; u32 e = CT[bb & cm], s = e >> 16, r = 1, v = s; if (!e) return -4; DROP(e & 31); if (s == 16) { if (!i) return -5; v = len[i - 1]; r = 3 + BITS(2); DROP(2); } else if (s == 17) { v = 0; r = 3 + BITS(3); DROP(3); } else if (s == 18) { v = 0; r = 11 + BITS(7); DROP(7); } if (i + r > hl + hd) return -6; while (r--) len[i++] = v; }
      lm = build(LT, len, hl, 1); dm = build(DT, len + hl, hd, 2); }
    for (;;) { if (in > ie + 8 || o > oe) return -7; FILL; u32 e = LT[bb & lm]; DROP(e & 31); if (e & LIT) { *o++ = e >> 16; e = LT[bb & lm]; DROP(e & 31); if (e & LIT) { *o++ = e >> 16; e = LT[bb & lm]; DROP(e & 31); if (e & LIT) { *o++ = e >> 16; continue; } } }
      if (e & END) break; if (!(e & 31)) return -8; FILL; u32 x = (e >> 5) & 31, k = (e >> 16) + BITS(x); DROP(x); u32 d = DT[bb & dm]; if (!(d & 31)) return -9; DROP(d & 31); x = (d >> 5) & 31; d = (d >> 16) + BITS(x); DROP(x);
      if (o > oe || d > (u32)(o - out) || k > (u32)(oe - o)) return -10; u8 *to = o + k; const u8 *s = o - d;
      if (d >= 16) do { S(o, L(s)); o += 16; s += 16; } while (o < to); else { v128_t v = wasm_i8x16_swizzle(L(s), L(IDX[d])); u32 st = STEP[d]; do { S(o, v); o += st; } while (o < to); } o = to; }
  } while (!last); return o - out; }

/* ---- Undoing the PNG filter of each row, 3 bytes per pixel ---- */
EX(unfilter) i32 unfilter(u8 *d, u32 w, u32 h) { u32 st = w * 3 + 1;
  for (u32 y = 0; y < h; y++) { u8 *a = d + y * st, *e = a + st, f = *a; const u8 *u = a + 1 - st; if (!f) continue; if (f > 4) return -1; *a++ = 0; if (!y && f == 2) continue;
    if (f == 1) for (u8 *p = a + 3; p < e; p++) *p += p[-3];
    else if (f == 2) for (u32 i = 0; i < w * 3; i++) a[i] += u[i];
    else for (u32 i = 0; i < w * 3; i++) { i32 l = i > 2 ? a[i - 3] : 0, t = y ? u[i] : 0, c = y && i > 2 ? u[i - 3] : 0; if (f == 3) { a[i] += (l + t) >> 1; continue; } i32 q = l + t - c, x = q > l ? q - l : l - q, z = q > t ? q - t : t - q, v = q > c ? q - c : c - q; a[i] += x <= z && x <= v ? l : z <= v ? t : c; } }
  return 0; }

/* ---- Where two full images differ: writes the pixel range [left, top, right, bottom]; returns 0 if they are identical ---- */
EX(diff) i32 diff(const u8 *A, const u8 *B, u32 w, u32 h, i32 *box) { i32 st = w * 3 + 1, n = w * 3, x0 = n, x1 = -1, y0 = -1, y1 = -1;
  for (i32 y = 0; y < (i32)h; y++) { const u8 *a = A + y * st + 1, *b = B + y * st + 1; i32 i = 0, j = n; while (i + 16 <= n && !wasm_v128_any_true(wasm_v128_xor(L(a + i), L(b + i)))) i += 16; while (i < n && a[i] == b[i]) i++; if (i == n) continue;
    while (j - 16 > i && !wasm_v128_any_true(wasm_v128_xor(L(a + j - 16), L(b + j - 16)))) j -= 16; while (a[j - 1] == b[j - 1]) j--; if (i < x0) x0 = i; if (j - 1 > x1) x1 = j - 1; if (y0 < 0) y0 = y; y1 = y; }
  if (y0 < 0) return 0; box[0] = x0 / 3; box[1] = y0; box[2] = x1 / 3 + 1; box[3] = y1 + 1; return 1; }

/* ---- Blending one frame: A is the base image; P[0..n) point to the top left pixel of the moving area in each subframe, and Q are their row strides. Done row by row, so everything stays in the cache ---- */
#define PAD 16
static u16 R0[8192], G0[8192], B0[8192], R1[8192], G1[8192], B1[8192];
static void row(const u8 *a, u32 W, u32 n, const u8 **P, const u32 *Q, i32 dy, u32 x0, u32 x1, u16 *R, u16 *G, u16 *B) { R += PAD; G += PAD; B += PAD;
  for (u32 x = 0; x < W; x += 16) { v128_t p = L(a + x * 3), q = L(a + x * 3 + 16), s = L(a + x * 3 + 32);
    v128_t r = wasm_i8x16_shuffle(wasm_i8x16_shuffle(p, q, 0,3,6,9,12,15,18,21,24,27,30,0,0,0,0,0), s, 0,1,2,3,4,5,6,7,8,9,10,17,20,23,26,29), g = wasm_i8x16_shuffle(wasm_i8x16_shuffle(p, q, 1,4,7,10,13,16,19,22,25,28,31,0,0,0,0,0), s, 0,1,2,3,4,5,6,7,8,9,10,18,21,24,27,30), b = wasm_i8x16_shuffle(wasm_i8x16_shuffle(p, q, 2,5,8,11,14,17,20,23,26,29,0,0,0,0,0,0), s, 0,1,2,3,4,5,6,7,8,9,16,19,22,25,28,31);
#define W2(D, v) S(D + x, wasm_i16x8_shl(wasm_u16x8_extend_low_u8x16(v), 6)); S(D + x + 8, wasm_i16x8_shl(wasm_u16x8_extend_high_u8x16(v), 6))
    W2(R, r); W2(G, g); W2(B, b); }
  if (n > 1 && dy >= 0) { const u8 *c[64]; double inv = 1.0 / n; for (u32 k = 0; k < n; k++) c[k] = P[k] + dy * Q[k];
    for (u32 x = x0, o = 0; x < x1; x += 16, o += 48) { u32 m = x1 - x < 16 ? x1 - x : 16; if (m == 16) { v128_t d = wasm_i32x4_splat(0), p = L(c[0] + o), q = L(c[0] + o + 16), s = L(c[0] + o + 32); for (u32 k = 1; k < n; k++) d = wasm_v128_or(d, wasm_v128_or(wasm_v128_xor(p, L(c[k] + o)), wasm_v128_or(wasm_v128_xor(q, L(c[k] + o + 16)), wasm_v128_xor(s, L(c[k] + o + 32))))); if (!wasm_v128_any_true(d)) continue; }   /* these 16 pixels didn't change: use the base image */
      for (u32 i = 0, t = o; i < m; i++, t += 3) { u32 r = 0, g = 0, b = 0; for (u32 k = 0; k < n; k++) { const u8 *z = c[k] + t; r += LIN[z[0]]; g += LIN[z[1]]; b += LIN[z[2]]; } R[x + i] = GAM[(u32)(r * inv + 0.5)]; G[x + i] = GAM[(u32)(g * inv + 0.5)]; B[x + i] = GAM[(u32)(b * inv + 0.5)]; } } }
  R[-1] = R[0]; G[-1] = G[0]; B[-1] = B[0]; }
static void luma(const u16 *R, const u16 *G, const u16 *B, u32 W, const i32 *k, u8 *o) { R += PAD; G += PAD; B += PAD; v128_t c = wasm_i32x4_splat(k[0] | k[1] << 16), e = wasm_i32x4_splat(k[2]), f = wasm_i32x4_splat(k[3]), z = wasm_i32x4_splat(0);
  for (u32 x = 0; x < W; x += 8) { v128_t r = L(R + x), g = L(G + x), b = L(B + x), lo = wasm_i32x4_add(wasm_i32x4_add(wasm_i32x4_dot_i16x8(wasm_i16x8_shuffle(r, g, 0,8,1,9,2,10,3,11), c), wasm_i32x4_dot_i16x8(wasm_i16x8_shuffle(b, z, 0,8,1,9,2,10,3,11), e)), f), hi = wasm_i32x4_add(wasm_i32x4_add(wasm_i32x4_dot_i16x8(wasm_i16x8_shuffle(r, g, 4,12,5,13,6,14,7,15), c), wasm_i32x4_dot_i16x8(wasm_i16x8_shuffle(b, z, 4,12,5,13,6,14,7,15), e)), f);
    v128_t y = wasm_i16x8_narrow_i32x4(wasm_i32x4_shr(lo, 20), wasm_i32x4_shr(hi, 20)); wasm_v128_store64_lane(o + x, wasm_u8x16_narrow_i16x8(y, y), 0); } }
EX(yuv) void yuv(const u8 *A, u32 W, u32 H, u32 n, const u8 **P, const u32 *Q, const u32 *box, const i32 *K, u8 *out) { u32 st = W * 3 + 1, N = W * H; v128_t M = wasm_i32x4_splat(0xffff), co = wasm_i32x4_splat(K[10]);
  for (u32 y = 0; y < H; y += 2) { for (u32 j = 0; j < 2; j++) { u32 t = y + j; i32 dy = n > 1 && t >= box[1] && t < box[3] ? (i32)(t - box[1]) : -1; row(A + t * st + 1, W, n, P, Q, dy, box[0], box[2], j ? R1 : R0, j ? G1 : G0, j ? B1 : B0); luma(j ? R1 : R0, j ? G1 : G0, j ? B1 : B0, W, K, out + t * W); }
    u8 *u = out + N + (y >> 1) * (W >> 1), *v = u + (N >> 2);                                                   /* Chroma: 1 2 1 horizontally, aligned to even columns; vertically the average of two rows */
#define E1(D, o) wasm_v128_and(L(D + PAD + x + o), M)
#define SUM(a, b) wasm_i32x4_add(wasm_i32x4_add(wasm_i32x4_add(E1(a, -1), E1(a, 1)), wasm_i32x4_shl(E1(a, 0), 1)), wasm_i32x4_add(wasm_i32x4_add(E1(b, -1), E1(b, 1)), wasm_i32x4_shl(E1(b, 0), 1)))
#define MIX(k) wasm_i32x4_shr(wasm_i32x4_add(wasm_i32x4_add(wasm_i32x4_mul(r, wasm_i32x4_splat(K[k])), wasm_i32x4_mul(g, wasm_i32x4_splat(K[k + 1]))), wasm_i32x4_add(wasm_i32x4_mul(b, wasm_i32x4_splat(K[k + 2])), co)), 21)
    for (u32 x = 0; x < W; x += 8) { v128_t r = SUM(R0, R1), g = SUM(G0, G1), b = SUM(B0, B1), a = wasm_i16x8_narrow_i32x4(MIX(4), MIX(7)), c = wasm_u8x16_narrow_i16x8(a, a); wasm_v128_store32_lane(u + (x >> 1), c, 0); wasm_v128_store32_lane(v + (x >> 1), c, 1); } } }
