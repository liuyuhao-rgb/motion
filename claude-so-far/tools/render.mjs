#!/usr/bin/env node
/* 渲染 MP4。
   node render.mjs film/index.html --out out/film.mp4 [--from 0 --to 20] [--fps 60] [--scale 0.5] [--audio music.m4a]
   --scale 0.5 出小样更快，--scale 2 出 4K。--crf、--preset、--tune 直接交给 x264。
   --blur 16 加运动模糊：在 180 度快门内取最多 16 个子帧，在线性光里平均。取几个由画面动得多快决定，静止的帧只截一次。成片用 16，小样不用加。
   快门起点和终点各截一张整图，比出哪里变了，中间的子帧只截那一块。没变的地方两张图本来就一样，所以结果和每次都截整图相同，只是快得多。
   按 5 秒一块并行渲染，可以续跑：被打断后用同一条命令再跑一次，只补没完成的块。 */
import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os'; import { spawn, fork, execFileSync } from 'node:child_process'; import { fileURLToPath } from 'node:url';
import { args, launch, serve, hashDir, open } from './lib.mjs'; import { Blender } from './blend.mjs';
const a = args(), file = a._[0]; if (!file) { console.error('用法：node render.mjs film/index.html --out out/film.mp4'); process.exit(2); }
const scale = +(a.scale || 1), crf = String(a.crf || 16), sub = Math.max(1, +(a.blur || 1)), shutter = +(a.shutter || 0.5), preset = a.preset || 'medium', tune = a.tune || '';
if (process.env.RENDER_WORKER) await worker(JSON.parse(process.env.RENDER_WORKER)); else await main();

/* 一帧在快门内最多移动 d 个像素时取几个子帧。动得慢，眼睛跟得上，子帧要密一些：相邻两个子帧最多隔 2 像素；动得快时放宽到 3.25 像素。 */
function count(d) { if (sub === 1 || d < 1) return 1; const gap = d < 4 ? 2 : d < 11 ? 2 + (d - 4) * 0.107 : d < 26 ? 2.75 + (d - 11) * 0.033 : 3.25; return Math.min(sub, Math.max(2, Math.ceil(d / gap))); }

async function worker({ url, fps, dir }) { const b = await launch(), v = await open(b, url, { scale }), W = Math.round(v.meta.width * scale), H = Math.round(v.meta.height * scale), last = v.meta.duration; if (W % 2 || H % 2) throw new Error(`--scale ${scale} 得到 ${W}×${H}，宽高必须是偶数`);
  const B = new Blender(W, H, sub), PAD = 12; let u = 1; while (u < 64 && Math.abs(u * scale - Math.round(u * scale)) > 1e-6) u++;   // u 个网页像素正好是整数个输出像素，截取范围按它对齐
  const region = ([x0, y0, x1, y1]) => { const lo = x => Math.max(0, Math.floor((x / scale - PAD) / u) * u), hi = (x, m) => Math.min(m, Math.ceil((x / scale + PAD) / u) * u), l = lo(x0), t = lo(y0), r = hi(x1, v.meta.width), q = hi(y1, v.meta.height); return [[l, t, r - l, q - t], [l, t, r, q].map(x => Math.round(x * scale))]; };
  const draw = async (t, n) => { const at = k => Math.min(last, Math.max(0, t + (((k + 0.5) / n - 0.5) * shutter) / fps)); B.start(); B.add(await v.grab(at(0), 'png')); if (n === 1) return;
    B.add(await v.grab(at(n - 1), 'png')); const d = B.diff(); if (!d) return; const [css, px] = region(d); B.box = px; for (let k = 1; k < n - 1; k++) B.add(await v.grab(at(k), 'png', 96, css)); };
  process.on('message', async c => { try { if (!c) { if (v.errors.length) console.log('页面报错：\n  ' + [...new Set(v.errors)].slice(0, 5).join('\n  ')); await b.close(); process.exit(0); }
    const [s, e] = c, out = path.join(dir, name(c)), tmp = out + '.tmp.mp4', times = Array.from({ length: e - s }, (_, i) => (s + i) / fps), need = sub === 1 ? times.map(() => 1) : (await v.move(times, shutter / fps / 2)).map(count), bt = ['-color_range', 'tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709'];
    const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'yuv420p', '-s', `${W}x${H}`, '-framerate', String(fps), ...bt, '-i', '-', '-c:v', 'libx264', '-preset', preset, '-crf', crf, ...(tune ? ['-tune', tune] : []), '-g', String(fps * 2), '-flags', '+cgop', ...bt, '-video_track_timescale', String(fps * 512), '-an', tmp], { stdio: ['pipe', 'inherit', 'inherit'] });
    const end = new Promise((ok, no) => ff.on('close', k => (k ? no(new Error('ffmpeg 退出码 ' + k)) : ok()))); ff.stdin.on('error', () => {});
    const put = [null, null]; for (let i = 0; i < times.length; i++) { await draw(times[i], need[i]); await Promise.race([put[i & 1], end]); const f = B.frame(); put[i & 1] = new Promise(r => ff.stdin.write(f, r)); }   // 同一块输出内存，等上次写完才再用
    ff.stdin.end(); await end; fs.renameSync(tmp, out); process.send({ done: e - s, shots: need.reduce((x, y) => x + y, 0) }); } catch (x) { console.error(x); process.exit(1); } });
  process.on('disconnect', () => process.exit(1)); process.send({ ready: 1 }); await new Promise(() => {}); }   // 主进程没了就跟着退出，不留下空转的浏览器

function name([s, e]) { return `${String(s).padStart(6, '0')}-${String(e).padStart(6, '0')}.mp4`; }

async function main() { const out = path.resolve(a.out || 'out/film.mp4'), workers = +(a.workers || Math.min(4, os.cpus().length)); fs.mkdirSync(path.dirname(out), { recursive: true });
  const srv = await serve(file), probe = await launch(), p0 = await open(probe, srv.url, { scale }), meta = p0.meta; await probe.close(); if (p0.errors.length) console.log('页面有报错，先看这些：\n  ' + p0.errors.slice(0, 5).join('\n  '));
  const fps = +(a.fps || meta.fps), f0 = Math.round(+(a.from || 0) * fps), f1 = Math.round(Math.min(+(a.to || meta.duration), meta.duration) * fps), size = 5 * fps, chunks = []; for (let s = f0; s < f1; s += size) chunks.push([s, Math.min(f1, s + size)]);
  const dir = path.join(path.dirname(out), '.chunks', hashDir(file, `2|${fps}|${scale}|${crf}|${preset}|${tune}|${sub}|${shutter}`)); fs.mkdirSync(dir, { recursive: true });
  const todo = chunks.filter(c => !fs.existsSync(path.join(dir, name(c)))), total = todo.reduce((n, [s, e]) => n + e - s, 0), t0 = Date.now(); let done = 0, shots = 0;
  console.log(`共 ${f1 - f0} 帧、${chunks.length} 块；已完成 ${chunks.length - todo.length} 块，还需渲染 ${total} 帧，${Math.min(workers, todo.length)} 个并行进程`);
  /* 每个进程自带一个浏览器，解图和合成也在自己的进程里做，互不等待。任何一个出错就全部停下，已完成的块留着。 */
  await Promise.all(Array.from({ length: Math.min(workers, todo.length) }, () => new Promise((ok, no) => { const w = fork(fileURLToPath(import.meta.url), process.argv.slice(2), { env: { ...process.env, RENDER_WORKER: JSON.stringify({ url: srv.url, fps, dir }) } });
    w.on('message', m => { if (m.done) { done += m.done; shots += m.shots; const el = (Date.now() - t0) / 1000; console.log(`${done}/${total} 帧  ${(done / el).toFixed(1)} 帧/秒  ${shots} 张子帧  剩余约 ${Math.ceil((total - done) / (done / el))} 秒`); } w.send(todo.shift() || null); }); w.on('exit', k => (k ? no(new Error('渲染进程出错，退出码 ' + k)) : ok())); }))).catch(e => { console.error(e.message); process.exit(1); });
  const list = path.join(dir, 'list.txt'); fs.writeFileSync(list, chunks.map(c => `file '${path.join(dir, name(c))}'`).join('\n'));
  /* 音轨已经是 AAC 时原样拷进去，不再压第二遍；从中间开始渲染时跳到对应的位置。 */
  const audio = a.audio ? [...(f0 ? ['-ss', String(f0 / fps)] : []), '-i', path.resolve(a.audio), '-map', '0:v', '-map', '1:a', ...(/\.(m4a|aac)$/i.test(a.audio) && !f0 ? ['-c:a', 'copy'] : ['-c:a', 'aac', '-b:a', '192k']), '-shortest'] : [];
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', list, ...audio, '-c:v', 'copy', '-movflags', '+faststart', out], { stdio: 'inherit' });
  srv.close(); const pr = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-count_packets', '-show_entries', 'stream=codec_name,width,height,pix_fmt,r_frame_rate,nb_read_packets,color_space:format=duration,size', '-of', 'json', out]));
  const s = pr.streams[0]; console.log(`完成：${out}\n  ${s.width}×${s.height} ${s.codec_name} ${s.pix_fmt} ${s.color_space} ${s.r_frame_rate} fps，${s.nb_read_packets} 帧，${(+pr.format.duration).toFixed(2)} 秒，${(pr.format.size / 1048576).toFixed(1)} MB，用时 ${((Date.now() - t0) / 1000).toFixed(0)} 秒`);
  if (+s.nb_read_packets !== f1 - f0) { console.error(`帧数不符，应为 ${f1 - f0}`); process.exit(1); } }
