#!/usr/bin/env node
/* Renders an MP4.
   node render.mjs film/index.html --out out/film.mp4 [--from 0 --to 20] [--fps 60] [--scale 0.5] [--audio music.m4a]
   --scale 0.5 is faster for drafts, --scale 2 gives 4K. --crf, --preset and --tune go straight to x264.
   --blur 16 adds motion blur: up to 16 subframes within a 180-degree shutter, averaged in linear light. How many depends on how fast the picture moves; a still frame is captured only once. Use 16 for the final film; drafts don't need it.
   One full picture is captured at each end of the shutter to find what changed, and the subframes in between capture only that area. Everything else is identical in both pictures anyway, so the result is the same as capturing full pictures every time, only much faster.
   Renders in parallel in 5-second chunks and can be resumed: after an interruption, run the same command again and only the missing chunks are rendered. */
import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os'; import { spawn, fork, execFileSync } from 'node:child_process'; import { fileURLToPath } from 'node:url';
import { args, launch, serve, hashDir, open } from './lib.mjs'; import { Blender } from './blend.mjs';
const a = args(), file = a._[0]; if (!file) { console.error('Usage: node render.mjs film/index.html --out out/film.mp4'); process.exit(2); }
const scale = +(a.scale || 1), crf = String(a.crf || 16), sub = Math.max(1, +(a.blur || 1)), shutter = +(a.shutter || 0.5), preset = a.preset || 'medium', tune = a.tune || '';
if (process.env.RENDER_WORKER) await worker(JSON.parse(process.env.RENDER_WORKER)); else await main();

/* How many subframes to take when something moves at most d pixels within the shutter. The eye can follow slow motion, so it needs denser subframes: at most 2 pixels between neighbors. Fast motion gets up to 3.25 pixels. */
function count(d) { if (sub === 1 || d < 1) return 1; const gap = d < 4 ? 2 : d < 11 ? 2 + (d - 4) * 0.107 : d < 26 ? 2.75 + (d - 11) * 0.033 : 3.25; return Math.min(sub, Math.max(2, Math.ceil(d / gap))); }

async function worker({ url, fps, dir }) { const b = await launch(), v = await open(b, url, { scale }), W = Math.round(v.meta.width * scale), H = Math.round(v.meta.height * scale), last = v.meta.duration; if (W % 2 || H % 2) throw new Error(`--scale ${scale} gives ${W}×${H}, but width and height must be even`);
  const B = new Blender(W, H, sub), PAD = 12; let u = 1; while (u < 64 && Math.abs(u * scale - Math.round(u * scale)) > 1e-6) u++;   // u page pixels are a whole number of output pixels, and the captured area is aligned to that
  const region = ([x0, y0, x1, y1]) => { const lo = x => Math.max(0, Math.floor((x / scale - PAD) / u) * u), hi = (x, m) => Math.min(m, Math.ceil((x / scale + PAD) / u) * u), l = lo(x0), t = lo(y0), r = hi(x1, v.meta.width), q = hi(y1, v.meta.height); return [[l, t, r - l, q - t], [l, t, r, q].map(x => Math.round(x * scale))]; };
  const draw = async (t, n) => { const at = k => Math.min(last, Math.max(0, t + (((k + 0.5) / n - 0.5) * shutter) / fps)); B.start(); B.add(await v.grab(at(0), 'png')); if (n === 1) return;
    B.add(await v.grab(at(n - 1), 'png')); const d = B.diff(); if (!d) return; const [css, px] = region(d); B.box = px; for (let k = 1; k < n - 1; k++) B.add(await v.grab(at(k), 'png', 96, css)); };
  process.on('message', async c => { try { if (!c) { if (v.errors.length) console.log('Page errors:\n  ' + [...new Set(v.errors)].slice(0, 5).join('\n  ')); await b.close(); process.exit(0); }
    const [s, e] = c, out = path.join(dir, name(c)), tmp = out + '.tmp.mp4', times = Array.from({ length: e - s }, (_, i) => (s + i) / fps), need = sub === 1 ? times.map(() => 1) : (await v.move(times, shutter / fps / 2)).map(count), bt = ['-color_range', 'tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709'];
    const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'yuv420p', '-s', `${W}x${H}`, '-framerate', String(fps), ...bt, '-i', '-', '-c:v', 'libx264', '-preset', preset, '-crf', crf, ...(tune ? ['-tune', tune] : []), '-g', String(fps * 2), '-flags', '+cgop', ...bt, '-video_track_timescale', String(fps * 512), '-an', tmp], { stdio: ['pipe', 'inherit', 'inherit'] });
    const end = new Promise((ok, no) => ff.on('close', k => (k ? no(new Error('ffmpeg exit code ' + k)) : ok()))); ff.stdin.on('error', () => {});
    const put = [null, null]; for (let i = 0; i < times.length; i++) { await draw(times[i], need[i]); await Promise.race([put[i & 1], end]); const f = B.frame(); put[i & 1] = new Promise(r => ff.stdin.write(f, r)); }   // the same output buffer: wait until the last write is done before using it again
    ff.stdin.end(); await end; fs.renameSync(tmp, out); process.send({ done: e - s, shots: need.reduce((x, y) => x + y, 0) }); } catch (x) { console.error(x); process.exit(1); } });
  process.on('disconnect', () => process.exit(1)); process.send({ ready: 1 }); await new Promise(() => {}); }   // exit when the main process is gone, so that no idle browser is left behind

function name([s, e]) { return `${String(s).padStart(6, '0')}-${String(e).padStart(6, '0')}.mp4`; }

async function main() { const out = path.resolve(a.out || 'out/film.mp4'), workers = +(a.workers || Math.min(4, os.cpus().length)); fs.mkdirSync(path.dirname(out), { recursive: true });
  const srv = await serve(file), probe = await launch(), p0 = await open(probe, srv.url, { scale }), meta = p0.meta; await probe.close(); if (p0.errors.length) console.log('The page reports errors. Look at these first:\n  ' + p0.errors.slice(0, 5).join('\n  '));
  const fps = +(a.fps || meta.fps), f0 = Math.round(+(a.from || 0) * fps), f1 = Math.round(Math.min(+(a.to || meta.duration), meta.duration) * fps), size = 5 * fps, chunks = []; for (let s = f0; s < f1; s += size) chunks.push([s, Math.min(f1, s + size)]);
  const dir = path.join(path.dirname(out), '.chunks', hashDir(file, `2|${fps}|${scale}|${crf}|${preset}|${tune}|${sub}|${shutter}`)); fs.mkdirSync(dir, { recursive: true });
  const todo = chunks.filter(c => !fs.existsSync(path.join(dir, name(c)))), total = todo.reduce((n, [s, e]) => n + e - s, 0), t0 = Date.now(); let done = 0, shots = 0;
  console.log(`Total: ${f1 - f0} frames in ${chunks.length} chunks. Done: ${chunks.length - todo.length} chunks. To render: ${total} frames with ${Math.min(workers, todo.length)} parallel processes`);
  /* Every process has its own browser and also unpacks and blends by itself, so none waits for another. If one fails, all of them stop; finished chunks are kept. */
  await Promise.all(Array.from({ length: Math.min(workers, todo.length) }, () => new Promise((ok, no) => { const w = fork(fileURLToPath(import.meta.url), process.argv.slice(2), { env: { ...process.env, RENDER_WORKER: JSON.stringify({ url: srv.url, fps, dir }) } });
    w.on('message', m => { if (m.done) { done += m.done; shots += m.shots; const el = (Date.now() - t0) / 1000; console.log(`${done}/${total} frames  ${(done / el).toFixed(1)} frames/s  ${shots} subframes  about ${Math.ceil((total - done) / (done / el))} s left`); } w.send(todo.shift() || null); }); w.on('exit', k => (k ? no(new Error('A render process failed with exit code ' + k)) : ok())); }))).catch(e => { console.error(e.message); process.exit(1); });
  const list = path.join(dir, 'list.txt'); fs.writeFileSync(list, chunks.map(c => `file '${path.join(dir, name(c))}'`).join('\n'));
  /* If the soundtrack is already AAC it is copied as it is, not compressed a second time; when rendering starts in the middle, it jumps to the matching position. */
  const audio = a.audio ? [...(f0 ? ['-ss', String(f0 / fps)] : []), '-i', path.resolve(a.audio), '-map', '0:v', '-map', '1:a', ...(/\.(m4a|aac)$/i.test(a.audio) && !f0 ? ['-c:a', 'copy'] : ['-c:a', 'aac', '-b:a', '192k']), '-shortest'] : [];
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', list, ...audio, '-c:v', 'copy', '-movflags', '+faststart', out], { stdio: 'inherit' });
  srv.close(); const pr = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-count_packets', '-show_entries', 'stream=codec_name,width,height,pix_fmt,r_frame_rate,nb_read_packets,color_space:format=duration,size', '-of', 'json', out]));
  const s = pr.streams[0]; console.log(`Done: ${out}\n  ${s.width}×${s.height} ${s.codec_name} ${s.pix_fmt} ${s.color_space} ${s.r_frame_rate} fps, ${s.nb_read_packets} frames, ${(+pr.format.duration).toFixed(2)} s, ${(pr.format.size / 1048576).toFixed(1)} MB, took ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  if (+s.nb_read_packets !== f1 - f0) { console.error(`Wrong number of frames, expected ${f1 - f0}`); process.exit(1); } }
