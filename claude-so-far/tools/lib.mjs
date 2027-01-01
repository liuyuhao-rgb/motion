import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { createHash } from 'node:crypto';
import { createRequire } from 'node:module'; import { execSync } from 'node:child_process';
const req = createRequire(import.meta.url);
export function playwright() {
  try { return req('playwright'); } catch {}
  const root = execSync('npm root -g').toString().trim(); return req(path.join(root, 'playwright'));
}
/* Turns off font hinting and partial repaints: the first keeps moving text from jittering, the second makes sure the same time always gives the same frame. */
export const launch = () => playwright().chromium.launch({ args: ['--font-render-hinting=none', '--disable-partial-raster'] });
export const args = () => { const o = { _: [] }, a = process.argv.slice(2);
  for (let i = 0; i < a.length; i++) if (a[i].startsWith('--')) { const k = a[i].slice(2); o[k] = a[i + 1] && !a[i + 1].startsWith('--') ? a[++i] : true; } else o._.push(a[i]);
  return o; };
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.m4a': 'audio/mp4', '.mp4': 'video/mp4' };
export async function serve(file) { const dir = path.dirname(path.resolve(file));
  const s = http.createServer((q, r) => { const p = path.join(dir, decodeURIComponent(new URL(q.url, 'http://x').pathname));
    if (!p.startsWith(dir) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { r.writeHead(404); return r.end(); }
    r.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' }); fs.createReadStream(p).pipe(r); });
  await new Promise(ok => s.listen(0, '127.0.0.1', ok));
  return { url: `http://127.0.0.1:${s.address().port}/${encodeURIComponent(path.basename(file))}?render=1`, origin: `http://127.0.0.1:${s.address().port}`, close: () => s.close() }; }
export function hashDir(file, extra = '') { const dir = path.dirname(path.resolve(file)), h = createHash('sha1').update(extra);
  const walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
    if (e.name.startsWith('.') || ['node_modules', 'out'].includes(e.name)) continue; const p = path.join(d, e.name);
    if (e.isDirectory()) walk(p); else if (/\.(html|js|mjs|css|json|svg|woff2|ttf|png|jpe?g|webp)$/.test(e.name)) h.update(path.relative(dir, p)).update(fs.readFileSync(p)); } };
  walk(dir); return h.digest('hex').slice(0, 12); }
export async function open(browser, url, { scale = 1 } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: scale });
  const page = await ctx.newPage(); const errors = [], external = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message)); page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  page.on('request', q => { const u = q.url(); if (!u.startsWith(new URL(url).origin) && !/^(data|blob|about):/.test(u)) external.push(u); });
  page.on('requestfailed', q => { const why = q.failure()?.errorText || ''; if (why === 'net::ERR_ABORTED' && q.resourceType() === 'media') return; errors.push(`request failed (${why}): ${q.url()}`); }); // the browser stops by itself once enough sound is buffered; that is not an error
  page.on('response', r => { if (r.status() >= 400) errors.push(`HTTP ${r.status()}: ${r.url()}`); });
  await page.goto(url, { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => window.FILM && typeof window.FILM.seek === 'function', null, { timeout: 30000 });
  await page.evaluate(async () => { await window.FILM.ready; });
  const meta = await page.evaluate(() => { const f = window.FILM; return { duration: f.duration, fps: f.fps, width: f.width, height: f.height, cues: f.cues, chapters: f.chapters }; });
  if (meta.width !== 1920 || meta.height !== 1080) await page.setViewportSize({ width: meta.width, height: meta.height });
  const cdp = await ctx.newCDPSession(page);
  /* Captures one frame. box is [left, top, width, height] in page pixels; if given, only that area is captured, with exactly the same pixels as in the full picture. */
  const grab = async (t, format = 'jpeg', quality = 96, box = null) => { await page.evaluate(t => { window.FILM.seek(t); }, t); const [x, y, width, height] = box || [0, 0, meta.width, meta.height];
    const { data } = await cdp.send('Page.captureScreenshot', { format, ...(format === 'png' ? {} : { quality }), optimizeForSpeed: true, ...(scale === 1 && !box ? {} : { clip: { x, y, width, height, scale } }) });
    return Buffer.from(data, 'base64'); };
  /* Measures how many pixels the fastest element on screen moves between t0 and t1, to decide how many subframes the motion blur needs. */
  await page.evaluate(() => { const E = [...document.querySelectorAll('body *')], snap = () => E.map(e => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; }), W = innerWidth, H = innerHeight, seen = r => r[2] - r[0] > 0.5 && r[3] - r[1] > 0.5 && r[2] > 0 && r[3] > 0 && r[0] < W && r[1] < H;
    window.__move = (t0, t1) => { FILM.seek(t0); const a = snap(); FILM.seek(t1); const b = snap(); let m = 0; for (let i = 0; i < a.length; i++) if (seen(a[i]) && seen(b[i])) for (let k = 0; k < 4; k++) { const d = Math.abs(a[i][k] - b[i][k]); if (d > m && a[i][k] > -W && a[i][k] < 2 * W) m = d; } return m; }; });
  const move = (list, half) => page.evaluate(([l, h]) => l.map(t => window.__move(Math.max(0, t - h), t + h)), [list, half]);
  return { page, ctx, meta, errors, external, grab, move };
}
