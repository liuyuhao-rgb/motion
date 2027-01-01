#!/usr/bin/env node
/* 渲染 MP4。
   node render.mjs film/index.html --out out/film.mp4 [--from 0 --to 20] [--fps 60] [--scale 0.5] [--audio music.m4a]
   --scale 0.5 出小样更快，--scale 2 出 4K。
   --blur 16 加运动模糊：在 180 度快门内取最多 16 个子帧，在线性光里平均。取几个由画面动得多快决定，静止的帧只截一次。成片用 16，小样不用加。
   按 5 秒一块并行渲染，可以续跑：被打断后用同一条命令再跑一次，只补没完成的块。 */
import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os'; import { spawn, execFileSync } from 'node:child_process';
import { args, launch, serve, hashDir, open } from './lib.mjs';
const a = args(), file = a._[0]; if (!file) { console.error('用法：node render.mjs film/index.html --out out/film.mp4'); process.exit(2); }
const out = path.resolve(a.out || 'out/film.mp4'), workers = +(a.workers || Math.min(4, os.cpus().length)), scale = +(a.scale || 1), crf = String(a.crf || 16), sub = Math.max(1, +(a.blur || 1)), shutter = +(a.shutter || 0.5);
fs.mkdirSync(path.dirname(out), { recursive: true });
const srv = await serve(file);
const probe = await launch(), p0 = await open(probe, srv.url, { scale }); const meta = p0.meta; await probe.close();
if (p0.errors.length) console.log('页面有报错，先看这些：\n  ' + p0.errors.slice(0, 5).join('\n  '));
const fps = +(a.fps || meta.fps), f0 = Math.round(+(a.from || 0) * fps), f1 = Math.round(Math.min(+(a.to || meta.duration), meta.duration) * fps);
const size = 5 * fps, chunks = []; for (let s = f0; s < f1; s += size) chunks.push([s, Math.min(f1, s + size)]);
const dir = path.join(path.dirname(out), '.chunks', hashDir(file, `${fps}|${scale}|${crf}|${sub}|${shutter}`)); fs.mkdirSync(dir, { recursive: true });
const name = ([s, e]) => path.join(dir, `${String(s).padStart(6, '0')}-${String(e).padStart(6, '0')}.mp4`);
const todo = chunks.filter(c => !fs.existsSync(name(c))); const t0 = Date.now(); let done = 0; const total = todo.reduce((n, [s, e]) => n + e - s, 0);
console.log(`共 ${f1 - f0} 帧、${chunks.length} 块；已完成 ${chunks.length - todo.length} 块，还需渲染 ${total} 帧，${workers} 个并行进程`);
async function work() { const b = await launch(); const v = await open(b, srv.url, { scale });
  for (let c; (c = todo.shift()); ) { const tmp = name(c) + '.tmp.mp4', times = Array.from({ length: c[1] - c[0] }, (_, i) => (c[0] + i) / fps);
    /* 每帧按实际运动幅度取 1、2、4 或 8 个子帧；整块都不需要时走普通流程。 */
    const need = sub === 1 ? times.map(() => 1) : (await v.move(times, shutter / fps / 2)).map(d => Math.min(sub, d < 1 ? 1 : d < 4 ? 2 : d < 11 ? 4 : d < 26 ? 8 : 16)), S = Math.max(...need);
    /* 截出的 JPEG 是全范围 BT.601，这里显式转成 BT.709 电视范围，否则象牙色背景会偏色。 */
    const pow = p => ['r', 'g', 'b'].map(k => `${k}='65535*pow(val/65535,${p})'`).join(':'), out709 = 'scale=trunc(iw/2)*2:trunc(ih/2)*2:out_range=tv:out_color_matrix=bt709';
    const vf = S > 1 ? `scale=in_range=pc:in_color_matrix=bt601,format=gbrp16le,lutrgb=${pow('2.2')},tmix=frames=${S},select='not(mod(n+1,${S}))',lutrgb=${pow('1/2.2')},setpts=N/(${fps}*TB),${out709},format=yuv420p` : `${out709}:in_range=pc:in_color_matrix=bt601,format=yuv420p`;
    const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(fps * S), '-c:v', 'mjpeg', '-i', '-', '-vf', vf, '-r', String(fps), '-c:v', 'libx264', '-preset', a.preset || 'medium', '-crf', crf,
      '-g', String(fps * 2), '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', '-video_track_timescale', String(fps * 512), '-an', tmp], { stdio: ['pipe', 'inherit', 'inherit'] });
    const end = new Promise((ok, no) => ff.on('close', k => (k ? no(new Error('ffmpeg 退出码 ' + k)) : ok()))), put = async b => { if (!ff.stdin.write(b)) await new Promise(r => ff.stdin.once('drain', r)); };
    for (let i = 0; i < times.length; i++) { const n = need[i]; for (let k = 0; k < n; k++) { const buf = await v.grab(Math.min(meta.duration, Math.max(0, times[i] + (((k + 0.5) / n - 0.5) * shutter) / fps))); for (let r = 0; r < S / n; r++) await put(buf); } done++; }
    ff.stdin.end(); await end; fs.renameSync(tmp, name(c));
    const el = (Date.now() - t0) / 1000; console.log(`${done}/${total} 帧  ${(done / el).toFixed(1)} 帧/秒  剩余约 ${Math.ceil((total - done) / (done / el))} 秒`); }
  await b.close(); }
await Promise.all(Array.from({ length: Math.min(workers, Math.max(1, todo.length)) }, () => (todo.length ? work() : null)));
const list = path.join(dir, 'list.txt'); fs.writeFileSync(list, chunks.map(c => `file '${name(c)}'`).join('\n'));
/* 音轨已经是 AAC 时原样拷进去，不再压第二遍；从中间开始渲染时跳到对应的位置。 */
const audio = a.audio ? [...(f0 ? ['-ss', String(f0 / fps)] : []), '-i', path.resolve(a.audio), '-map', '0:v', '-map', '1:a', ...(/\.(m4a|aac)$/i.test(a.audio) && !f0 ? ['-c:a', 'copy'] : ['-c:a', 'aac', '-b:a', '192k']), '-shortest'] : [];
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', list, ...audio, '-c:v', 'copy', '-movflags', '+faststart', out], { stdio: 'inherit' });
srv.close(); const pr = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-count_packets', '-show_entries', 'stream=codec_name,width,height,pix_fmt,r_frame_rate,nb_read_packets,color_space:format=duration,size', '-of', 'json', out]));
const s = pr.streams[0]; console.log(`完成：${out}\n  ${s.width}×${s.height} ${s.codec_name} ${s.pix_fmt} ${s.color_space} ${s.r_frame_rate} fps，${s.nb_read_packets} 帧，${(+pr.format.duration).toFixed(2)} 秒，${(pr.format.size / 1048576).toFixed(1)} MB，用时 ${((Date.now() - t0) / 1000).toFixed(0)} 秒`);
if (+s.nb_read_packets !== f1 - f0) { console.error(`帧数不符，应为 ${f1 - f0}`); process.exit(1); }
