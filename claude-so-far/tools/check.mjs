#!/usr/bin/env node
/* Checks that the film matches the timeline and that viewers can keep up.
   node check.mjs film/index.html --timeline ../timeline.json [--video out/film.mp4]
   It only measures; it can't tell whether something looks good. For that, look at the picture with stills.mjs. */
import fs from 'node:fs'; import path from 'node:path'; import { spawnSync } from 'node:child_process'; import { createHash } from 'node:crypto';
import { args, launch, serve, open } from './lib.mjs';
const a = args(), file = a._[0]; if (!file) { console.error('Usage: node check.mjs film/index.html --timeline ../timeline.json [--video out/film.mp4]'); process.exit(2); }
let failed = 0; const show = (n, title, list = [], bad = list.length > 0) => { if (bad) failed++; console.log(`${bad ? 'FAIL' : 'pass'}  ${title}`); list.slice(0, n).forEach(x => console.log('        ' + x)); if (list.length > n) console.log(`        and ${list.length - n} more`); };
const srv = await serve(file), browser = await launch(), v = await open(browser, srv.url);
const { duration, cues, chapters } = v.meta, at = t => `${t.toFixed(1)} s`; console.log(`Film: ${duration} s, ${cues.length} cues, ${chapters.length} chapters\n`);

/* 1. Coverage and order */
const seen = new Map(); for (const c of [...cues].sort((x, y) => x.start - y.start)) if (!seen.has(c.id)) seen.set(c.id, c.start);
if (a.timeline) { const ev = JSON.parse(fs.readFileSync(a.timeline, 'utf8')).events, by = new Map(ev.map(e => [e.id, e]));
  for (const tier of ['major', 'secondary', 'minor']) { const all = ev.filter(e => e.tier === tier), miss = all.filter(e => !seen.has(e.id)).map(e => `${e.id}  ${e.title}`); show(tier === 'minor' ? 8 : 40, `${tier} events shown: ${all.length - miss.length} / ${all.length}`, miss); }
  show(20, 'Every cue id is in the timeline', [...seen.keys()].filter(id => !by.has(id)));
  const norm = x => (x || '').replace(/[’‘]/g, "'").replace(/\s+/g, ' ').trim().toLowerCase(), odd = cues.filter(c => c.text && by.get(c.id)?.tier !== 'minor' && by.get(c.id)?.caption && norm(by.get(c.id).caption) !== norm(c.text));
  if (odd.length) { console.log('look  These captions are worded differently from the timeline. Make sure the facts are the same:'); odd.forEach(c => console.log(`        ${c.id}\n          film:     ${c.text}\n          timeline: ${by.get(c.id).caption}`)); }
  const order = [...seen].filter(([id]) => by.has(id) && by.get(id).tier !== 'minor'), wrong = []; let latest = null;
  for (const [id, t] of order) { const d = Date.parse(by.get(id).date); if (latest && Date.parse(by.get(latest).date) - d > 31 * 864e5) wrong.push(`${at(t)}  ${id} comes after ${latest}`); if (!latest || d > Date.parse(by.get(latest).date)) latest = id; }
  show(20, 'Events appear in date order (swaps within a month are allowed)', wrong); } else console.log('note  No --timeline given, so coverage was not checked');

/* 2. Reading time: assumes that viewers read one sentence at a time and always start with the one that disappears first */
const words = s => (s || '').trim().split(/\s+/).filter(Boolean).length, need = c => 0.4 + 0.27 * words(c.text), jobs = cues.filter(c => words(c.text)).map(c => ({ c, left: need(c) })), late = [];
for (let t = 0; t < duration; t += 0.05) { const j = jobs.filter(j => j.left > 0 && t >= j.c.start && t < j.c.end).sort((x, y) => x.c.end - y.c.end)[0]; if (j) j.left -= 0.05; }
for (const j of jobs) if (j.left > 0.1) late.push(`${at(j.c.start)}–${at(j.c.end)}  “${j.c.text}” needs ${at(need(j.c))}, short by ${at(j.left)}`); show(25, 'Every sentence stays up long enough to read', late);

/* 3. The registered text is really on screen: large enough, inside the frame, not covered */
const cap = []; for (const { c } of jobs) { const m = (c.start + c.end) / 2, r = await v.page.evaluate(([t, id, text]) => { window.FILM.seek(t); const norm = s => s.replace(/\s+/g, ' ').trim().toLowerCase(), out = [];
  const vis = el => { let o = 1; for (let e = el; e; e = e.parentElement) { const s = getComputedStyle(e); if (s.display === 'none' || s.visibility === 'hidden') return 0; o *= +s.opacity; } return o; };
  const els = [...document.querySelectorAll('[data-cue]')].filter(e => vis(e) > 0.6), me = els.filter(e => e.dataset.cue.split(' ').includes(id)); if (!me.length) return ['no visible element with data-cue="' + id + '"'];
  const rect = e => { const r = document.createRange(); r.selectNodeContents(e); return r.getBoundingClientRect(); }, el = me.find(e => norm(e.innerText).includes(norm(text))); if (!el) return ['the registered sentence is not in the element'];
  const r = rect(el), k = el.offsetHeight ? el.getBoundingClientRect().height / el.offsetHeight : 1, px = parseFloat(getComputedStyle(el).fontSize) * k;
  if (r.left < 40 || r.top < 30 || r.right > innerWidth - 40 || r.bottom > innerHeight - 30) out.push('too close to the edge, or outside the frame'); if (px < 26) out.push(`font size is only ${px.toFixed(0)} px, below 26`);
  for (const o of els) if (o !== el && !el.contains(o) && !o.contains(el)) { const q = rect(o); if (Math.min(r.right, q.right) - Math.max(r.left, q.left) > 2 && Math.min(r.bottom, q.bottom) - Math.max(r.top, q.top) > 2) { out.push('overlaps ' + o.dataset.cue + ''); break; } } return out; }, [m, c.id, c.text]);
  for (const x of r) cap.push(`${at(m)}  ${c.id}: ${x}`); } show(25, 'Captions are visible, large enough and not covered', cap);

/* 4. The same time must give the same frame, and nothing may come from the network */
const hash = b => createHash('sha1').update(b).digest('hex'), ts = Array.from({ length: 8 }, (_, i) => +((i + 0.37) * duration / 8).toFixed(3)), first = []; for (const t of ts) first.push(hash(await v.grab(t, 'png')));
const w = await open(browser, srv.url); await w.grab(duration, 'png'); const drift = []; for (const [i, t] of [...ts.entries()].reverse()) if (hash(await w.grab(t, 'png')) !== first[i]) drift.push(at(t));
show(8, 'Jumping back to the same time gives exactly the same picture', drift); show(8, 'The page reports no errors', [...new Set(v.errors)]); show(8, 'Nothing is loaded from the network', [...new Set(v.external)]); await browser.close(); srv.close();

/* 5. The rendered video: the places listed below are worth a look, they don't count as failures */
if (a.video) { const ff = f => spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', a.video, '-an', '-vf', f, '-f', 'null', '-'], { encoding: 'utf8', maxBuffer: 1 << 28 }).stderr;
  const fr = ff('scale=640:-2,freezedetect=n=0.0006:d=2.5'), st = [...fr.matchAll(/freeze_start: ([\d.]+)/g)].map(m => +m[1]), du = [...fr.matchAll(/freeze_duration: ([\d.]+)/g)].map(m => +m[1]);
  console.log(`look  Picture still for more than 2.5 s: ${st.length ? '' : 'none'}`); st.forEach((s, i) => console.log(`        from ${at(s)}${du[i] ? `, for ${at(du[i])}` : ' to the end'}`));
  const sc = [...ff('scale=640:-2,scdet=t=6').matchAll(/lavfi\.scd\.score: ([\d.]+), lavfi\.scd\.time: ([\d.]+)/g)].map(m => [+m[2], +m[1]]); console.log(`look  Sudden change between two frames: ${sc.length ? '' : 'none'}`); sc.slice(0, 40).forEach(([t, s]) => console.log(`        ${t.toFixed(2)} s, strength ${s.toFixed(0)}`)); }
console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed'); process.exit(failed ? 1 : 0);
