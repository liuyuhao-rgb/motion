#!/usr/bin/env node
/* 把影片自己截成 13 × 13 = 169 格，每格 480×270（4K 下也清楚），拼成一张图。片尾“整部片子一眼看完”用的就是它，所以改过前面的画面后要重新跑一次：
   node wall.mjs film/index.html --to 337 --out film/wall.jpg          --to 是片尾开始的时间，格子在 0 到 --to 之间均匀取 */
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { execFileSync } from 'node:child_process';
import { args, launch, serve, open } from './lib.mjs';
const a = args(), file = a._[0]; if (!file) { console.error('用法：node wall.mjs film/index.html --to 337 --out film/wall.jpg'); process.exit(2); }
const N = 13, W = 480, H = 270, to = +(a.to || 337), out = path.resolve(a.out || 'film/wall.jpg'), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wall-')), times = Array.from({ length: N * N }, (_, i) => ((i + 0.5) * to) / (N * N));
const srv = await serve(file), jobs = Math.max(1, Math.min(4, os.cpus().length)), errs = new Set();
await Promise.all(Array.from({ length: jobs }, async (_, j) => { const browser = await launch(), v = await open(browser, srv.url, { scale: 1 }); v.errors.forEach(e => errs.add(e)); for (let i = Math.floor((j * times.length) / jobs); i < Math.floor(((j + 1) * times.length) / jobs); i++) fs.writeFileSync(path.join(tmp, String(i).padStart(3, '0') + '.jpg'), await v.grab(times[i], 'jpeg', 92)); await browser.close(); }));
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', '1', '-i', path.join(tmp, '%03d.jpg'), '-vf', `scale=${W}:${H}:flags=lanczos,tile=${N}x${N}`, '-frames:v', '1', '-q:v', '4', out]);
fs.rmSync(tmp, { recursive: true, force: true }); srv.close(); if (errs.size) console.log('页面报错：\n  ' + [...errs].slice(0, 8).join('\n  ')); console.log(`${out}  ${(fs.statSync(out).size / 1e6).toFixed(2)} MB，每格相隔 ${(to / (N * N)).toFixed(3)} 秒`);
