#!/usr/bin/env node
/* Captures the cover. node cover.mjs cover/index.html --out dist/cover-3x4.png [--scale 2] [--query "bg=F0EEE6"] */
import path from 'node:path'; import { args, launch, serve } from './lib.mjs';
const a = args(), file = path.resolve(a._[0] || 'cover/index.html'), out = path.resolve(a.out || 'dist/cover-3x4.png'), srv = await serve(path.join(path.dirname(path.dirname(file)), 'x')), b = await launch(), p = await (await b.newContext({ viewport: { width: 1080, height: 1440 }, deviceScaleFactor: +(a.scale || 2) })).newPage(), err = [];
p.on('pageerror', e => err.push(e.message)); p.on('console', m => m.type() === 'error' && err.push(m.text()));
await p.goto(`${srv.origin}/${path.basename(path.dirname(file))}/${path.basename(file)}?${a.query || ''}`); await p.waitForSelector('body[data-ready]', { timeout: 20000 }).catch(() => {}); await p.locator('#cover').screenshot({ path: out }); await b.close(); srv.close();
if (err.length) console.log('Page errors:\n  ' + err.join('\n  ')); console.log(out);
