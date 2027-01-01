#!/usr/bin/env node
/* 核对影片与时间线是否一致，以及观众是否跟得上。
   node check.mjs film/index.html --timeline ../timeline.json [--video out/film.mp4]
   它只负责测量，判断不了好不好看。好不好看要用 stills.mjs 亲眼看画面。 */
import fs from 'node:fs'; import path from 'node:path'; import { spawnSync } from 'node:child_process'; import { createHash } from 'node:crypto';
import { args, launch, serve, open } from './lib.mjs';
const a = args(), file = a._[0]; if (!file) { console.error('用法：node check.mjs film/index.html --timeline ../timeline.json [--video out/film.mp4]'); process.exit(2); }
let failed = 0; const show = (n, title, list = [], bad = list.length > 0) => { if (bad) failed++; console.log(`${bad ? '不通过' : '通过  '}  ${title}`); list.slice(0, n).forEach(x => console.log('        ' + x)); if (list.length > n) console.log(`        另有 ${list.length - n} 条`); };
const srv = await serve(file), browser = await launch(), v = await open(browser, srv.url);
const { duration, cues, chapters } = v.meta, at = t => `${t.toFixed(1)} 秒`; console.log(`影片 ${duration} 秒，${cues.length} 条 cue，${chapters.length} 个章节\n`);

/* 1. 覆盖率和顺序 */
const seen = new Map(); for (const c of [...cues].sort((x, y) => x.start - y.start)) if (!seen.has(c.id)) seen.set(c.id, c.start);
if (a.timeline) { const ev = JSON.parse(fs.readFileSync(a.timeline, 'utf8')).events, by = new Map(ev.map(e => [e.id, e]));
  for (const tier of ['major', 'secondary', 'minor']) { const all = ev.filter(e => e.tier === tier), miss = all.filter(e => !seen.has(e.id)).map(e => `${e.id}  ${e.title}`); show(tier === 'minor' ? 8 : 40, `${tier} 事件已出现 ${all.length - miss.length} / ${all.length}`, miss); }
  show(20, '每个 cue 的 id 都在时间线里', [...seen.keys()].filter(id => !by.has(id)));
  const norm = x => (x || '').replace(/[’‘]/g, "'").replace(/\s+/g, ' ').trim().toLowerCase(), odd = cues.filter(c => c.text && by.get(c.id)?.tier !== 'minor' && by.get(c.id)?.caption && norm(by.get(c.id).caption) !== norm(c.text));
  if (odd.length) { console.log('看一眼  这些字幕和时间线的措辞不同，确认没有改变事实：'); odd.forEach(c => console.log(`        ${c.id}\n          片中：${c.text}\n          资料：${by.get(c.id).caption}`)); }
  const order = [...seen].filter(([id]) => by.has(id) && by.get(id).tier !== 'minor'), wrong = []; let latest = null;
  for (const [id, t] of order) { const d = Date.parse(by.get(id).date); if (latest && Date.parse(by.get(latest).date) - d > 31 * 864e5) wrong.push(`${at(t)}  ${id} 排在了 ${latest} 之后`); if (!latest || d > Date.parse(by.get(latest).date)) latest = id; }
  show(20, '事件按日期先后出现（允许一个月内的调换）', wrong); } else console.log('提示    没有给 --timeline，未核对覆盖率');

/* 2. 阅读时间：假设观众一次只读一句，并且总是先读最快消失的那句 */
const words = s => (s || '').trim().split(/\s+/).filter(Boolean).length, need = c => 0.4 + 0.27 * words(c.text), jobs = cues.filter(c => words(c.text)).map(c => ({ c, left: need(c) })), late = [];
for (let t = 0; t < duration; t += 0.05) { const j = jobs.filter(j => j.left > 0 && t >= j.c.start && t < j.c.end).sort((x, y) => x.c.end - y.c.end)[0]; if (j) j.left -= 0.05; }
for (const j of jobs) if (j.left > 0.1) late.push(`${at(j.c.start)}–${at(j.c.end)}  “${j.c.text}” 需要 ${at(need(j.c))}，还差 ${at(j.left)}`); show(25, '每句话都来得及读完', late);

/* 3. 登记的文字确实在画面里：够大、没出框、没有互相压住 */
const cap = []; for (const { c } of jobs) { const m = (c.start + c.end) / 2, r = await v.page.evaluate(([t, id, text]) => { window.FILM.seek(t); const norm = s => s.replace(/\s+/g, ' ').trim().toLowerCase(), out = [];
  const vis = el => { let o = 1; for (let e = el; e; e = e.parentElement) { const s = getComputedStyle(e); if (s.display === 'none' || s.visibility === 'hidden') return 0; o *= +s.opacity; } return o; };
  const els = [...document.querySelectorAll('[data-cue]')].filter(e => vis(e) > 0.6), me = els.filter(e => e.dataset.cue.split(' ').includes(id)); if (!me.length) return ['画面上没有可见的 data-cue="' + id + '" 元素'];
  const rect = e => { const r = document.createRange(); r.selectNodeContents(e); return r.getBoundingClientRect(); }, el = me.find(e => norm(e.innerText).includes(norm(text))); if (!el) return ['对应元素里没有登记的那句文字'];
  const r = rect(el), k = el.offsetHeight ? el.getBoundingClientRect().height / el.offsetHeight : 1, px = parseFloat(getComputedStyle(el).fontSize) * k;
  if (r.left < 40 || r.top < 30 || r.right > innerWidth - 40 || r.bottom > innerHeight - 30) out.push('离边缘太近或出框'); if (px < 26) out.push(`字号只有 ${px.toFixed(0)} px，低于 26`);
  for (const o of els) if (o !== el && !el.contains(o) && !o.contains(el)) { const q = rect(o); if (Math.min(r.right, q.right) - Math.max(r.left, q.left) > 2 && Math.min(r.bottom, q.bottom) - Math.max(r.top, q.top) > 2) { out.push('与 ' + o.dataset.cue + ' 重叠'); break; } } return out; }, [m, c.id, c.text]);
  for (const x of r) cap.push(`${at(m)}  ${c.id}: ${x}`); } show(25, '字幕可见、够大、互不遮挡', cap);

/* 4. 同一时间必须是同一帧；不能联网 */
const hash = b => createHash('sha1').update(b).digest('hex'), ts = Array.from({ length: 8 }, (_, i) => +((i + 0.37) * duration / 8).toFixed(3)), first = []; for (const t of ts) first.push(hash(await v.grab(t, 'png')));
const w = await open(browser, srv.url); await w.grab(duration, 'png'); const drift = []; for (const [i, t] of [...ts.entries()].reverse()) if (hash(await w.grab(t, 'png')) !== first[i]) drift.push(at(t));
show(8, '重复跳到同一时间，画面完全相同', drift); show(8, '页面没有报错', [...new Set(v.errors)]); show(8, '没有从网络加载任何东西', [...new Set(v.external)]); await browser.close(); srv.close();

/* 5. 渲染好的视频：下面列的是值得看一眼的位置，不算不通过 */
if (a.video) { const ff = f => spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', a.video, '-an', '-vf', f, '-f', 'null', '-'], { encoding: 'utf8', maxBuffer: 1 << 28 }).stderr;
  const fr = ff('scale=640:-2,freezedetect=n=0.0006:d=2.5'), st = [...fr.matchAll(/freeze_start: ([\d.]+)/g)].map(m => +m[1]), du = [...fr.matchAll(/freeze_duration: ([\d.]+)/g)].map(m => +m[1]);
  console.log(`看一眼  画面静止 2.5 秒以上：${st.length ? '' : '没有'}`); st.forEach((s, i) => console.log(`        从 ${at(s)} 起${du[i] ? `，持续 ${at(du[i])}` : '直到结尾'}`));
  const sc = [...ff('scale=640:-2,scdet=t=6').matchAll(/lavfi\.scd\.score: ([\d.]+), lavfi\.scd\.time: ([\d.]+)/g)].map(m => [+m[2], +m[1]]); console.log(`看一眼  相邻两帧突变：${sc.length ? '' : '没有'}`); sc.slice(0, 40).forEach(([t, s]) => console.log(`        ${t.toFixed(2)} 秒，强度 ${s.toFixed(0)}`)); }
console.log(failed ? `\n有 ${failed} 项不通过` : '\n全部通过'); process.exit(failed ? 1 : 0);
