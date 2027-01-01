#!/usr/bin/env node
/* Captures the film itself as 13 × 13 = 169 tiles of 480×270 each (sharp even in 4K) and joins them into one image. The "whole film at a glance" shot near the end uses it, so run this again after changing any earlier scene:
   node wall.mjs film/index.html --to 337 --out film/wall.jpg          --to is when the ending starts; the tiles are spread evenly between 0 and --to */
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { execFileSync } from 'node:child_process';
import { args, launch, serve, open } from './lib.mjs';
const a = args(), file = a._[0]; if (!file) { console.error('Usage: node wall.mjs film/index.html --to 337 --out film/wall.jpg'); process.exit(2); }
const N = 13, W = 480, H = 270, to = +(a.to || 337), out = path.resolve(a.out || 'film/wall.jpg'), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wall-')), times = Array.from({ length: N * N }, (_, i) => ((i + 0.5) * to) / (N * N));
const srv = await serve(file), jobs = Math.max(1, Math.min(4, os.cpus().length)), errs = new Set();
await Promise.all(Array.from({ length: jobs }, async (_, j) => { const browser = await launch(), v = await open(browser, srv.url, { scale: 1 }); v.errors.forEach(e => errs.add(e)); for (let i = Math.floor((j * times.length) / jobs); i < Math.floor(((j + 1) * times.length) / jobs); i++) fs.writeFileSync(path.join(tmp, String(i).padStart(3, '0') + '.jpg'), await v.grab(times[i], 'jpeg', 92)); await browser.close(); }));
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', '1', '-i', path.join(tmp, '%03d.jpg'), '-vf', `scale=${W}:${H}:flags=lanczos,tile=${N}x${N}`, '-frames:v', '1', '-q:v', '4', out]);
fs.rmSync(tmp, { recursive: true, force: true }); srv.close(); if (errs.size) console.log('Page errors:\n  ' + [...errs].slice(0, 8).join('\n  ')); console.log(`${out}  ${(fs.statSync(out).size / 1e6).toFixed(2)} MB, one tile every ${(to / (N * N)).toFixed(3)} s`);
