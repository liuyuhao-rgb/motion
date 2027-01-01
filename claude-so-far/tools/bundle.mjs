#!/usr/bin/env node
/* Packs the film into one self-contained HTML file: local scripts, styles, fonts, images and sound are all inlined.
   node bundle.mjs film/index.html --out out/film.html */
import fs from 'node:fs'; import path from 'node:path'; import { args } from './lib.mjs';
const a = args(), file = path.resolve(a._[0] || ''), out = path.resolve(a.out || 'out/film.html'); if (!a._[0]) { console.error('Usage: node bundle.mjs film/index.html --out out/film.html'); process.exit(2); }
const MIME = { '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.m4a': 'audio/mp4' };
const remote = u => /^(https?:)?\/\//.test(u), skip = u => /^(data:|#|blob:)/.test(u), left = [];
const uri = (u, dir) => { if (skip(u)) return u; if (remote(u)) { left.push(u); return u; } const p = path.join(dir, u.split(/[?#]/)[0]); return `data:${MIME[path.extname(p).toLowerCase()] || 'application/octet-stream'};base64,${fs.readFileSync(p).toString('base64')}`; };
const css = p => fs.readFileSync(p, 'utf8').replace(/@import\s+(?:url\()?["']?([^"')]+)["']?\)?\s*;/g, (m, u) => (remote(u) ? (left.push(u), m) : css(path.join(path.dirname(p), u)))).replace(/url\(\s*["']?([^"')]+)["']?\s*\)/g, (m, u) => `url(${uri(u, path.dirname(p))})`);
const dir = path.dirname(file); let html = fs.readFileSync(file, 'utf8');
html = html.replace(/<link\b[^>]*rel=["']?stylesheet["']?[^>]*>/gi, m => { const u = /href=["']([^"']+)["']/i.exec(m)?.[1]; return !u || remote(u) ? (u && left.push(u), m) : `<style>\n${css(path.join(dir, u))}\n</style>`; });
html = html.replace(/<script\b([^>]*)\ssrc=["']([^"']+)["']([^>]*)>\s*<\/script>/gi, (m, x, u, y) => { if (remote(u)) { left.push(u); return m; }
  const js = fs.readFileSync(path.join(dir, u), 'utf8').replace(/(['"])([\w./-]+\.(?:jpe?g|png|webp|svg|m4a))\1/g, (m, q, f) => (fs.existsSync(path.join(dir, f)) ? q + uri(f, dir) + q : m)); if (/^\s*import\s.+from\s+["']\./m.test(js)) { console.error(`${u} imports other local modules. Use plain <script> files, or bundle it with esbuild first`); process.exit(1); }
  return `<script${x}${y}>\n${js.replace(/<\/script/gi, '<\\/script')}\n</script>`; });
html = html.replace(/(<(?:img|image|source|audio)\b[^>]*?\s(?:src|href)=)["']([^"']+)["']/gi, (m, h, u) => `${h}"${uri(u, dir)}"`);
/* The font licenses require the copyright notice to travel with the fonts, so the first line of each license in fonts/ goes into the file header */
const fonts = path.join(dir, 'fonts'), lic = fs.existsSync(fonts) ? fs.readdirSync(fonts).filter(f => /-OFL\.txt$/.test(f)).map(f => fs.readFileSync(path.join(fonts, f), 'utf8').split('\n')[0].trim()) : [];
if (lic.length) html = html.replace(/<head>/i, m => `${m}\n<!-- Embedded fonts are under the SIL Open Font License 1.1 (https://openfontlicense.org):\n${lic.join('\n')} -->`);
fs.mkdirSync(path.dirname(out), { recursive: true }); fs.writeFileSync(out, html);
console.log(`Done: ${out}  ${(fs.statSync(out).size / 1048576).toFixed(2)} MB` + (left.length ? `\nStill loaded from the network: ${[...new Set(left)].join(', ')}` : ', no network requests'));
