#!/usr/bin/env node
/* Look at the picture without rendering a video.
   node stills.mjs film/index.html --at 3,7.5,12                              one picture per time, saved to out/stills
   node stills.mjs film/index.html --every 2 [--from 0 --to 60]                contact sheets of 20 frames each, labelled with the time
   node stills.mjs film/index.html --burst 12.4 [--step 0.1]                   20 consecutive frames on one sheet, for judging a transition
   node stills.mjs film/index.html --at 12 --crop 600,300,800,450 --scale 2    enlarges one area to show the details */
import fs from 'node:fs'; import path from 'node:path';
import { args, launch, serve, open } from './lib.mjs';
const a = args(), file = a._[0]; if (!file) { console.error('Usage: node stills.mjs film/index.html --at 3,7.5 | --every 2 | --burst 12.4'); process.exit(2); }
const out = path.resolve(a.out || 'out/stills'); fs.mkdirSync(out, { recursive: true });
const srv = await serve(file), browser = await launch();
const v = await open(browser, srv.url, { scale: +(a.scale || 1) }), D = v.meta.duration, label = t => t.toFixed(2).padStart(6, '0');
if (v.errors.length) console.log('Page errors:\n  ' + v.errors.slice(0, 8).join('\n  '));
let times, sheet = false;
if (a.at) times = String(a.at).split(',').map(Number);
else if (a.burst) { const s = +(a.step || 0.1); times = Array.from({ length: 20 }, (_, i) => +a.burst + i * s); sheet = true; }
else { const s = +(a.every || 2); times = []; for (let t = +(a.from || 0); t < Math.min(D, +(a.to || D)); t += s) times.push(t); sheet = true; }
times = times.filter(t => t >= 0 && t <= D); const clip = a.crop && String(a.crop).split(',').map(Number);
if (!sheet) for (const t of times) { const f = path.join(out, `t${label(t)}${clip ? '-crop' : ''}.png`);
  if (clip) { await v.page.evaluate(t => { window.FILM.seek(t); }, t); await v.page.screenshot({ path: f, clip: { x: clip[0], y: clip[1], width: clip[2], height: clip[3] } }); } else fs.writeFileSync(f, await v.grab(t, 'png')); console.log(f); }
else { const p2 = await browser.newPage({ viewport: { width: 2000, height: 1200 } });
  for (let i = 0; i < times.length; i += 20) { const part = times.slice(i, i + 20), cells = [];
    for (const t of part) cells.push(`<figure><figcaption>${label(t)} s</figcaption><img src="data:image/jpeg;base64,${(await v.grab(t, 'jpeg', 88)).toString('base64')}"></figure>`);
    await p2.setContent(`<style>body{margin:0;padding:6px;width:1988px;background:#777;display:grid;grid-template-columns:repeat(4,1fr);gap:6px}figure{margin:0;position:relative}img{width:100%;display:block}figcaption{font:600 14px sans-serif;background:#222;color:#fff;padding:1px 6px}</style>${cells.join('')}`);
    const f = path.join(out, `${a.burst ? 'burst' : 'sheet'}-${label(part[0])}.jpg`); await p2.screenshot({ path: f, fullPage: true, type: 'jpeg', quality: 88 }); console.log(f); } }
await browser.close(); srv.close();
