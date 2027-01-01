# Claude, so far

[![十二章各取一格](docs/frames.jpg)](dist/claude-so-far.mp4)

Claude 从 2023 年 3 月问世到 2026 年 12 月，产品一步一步的变化：模型、界面、功能、平台。二维动画，从头到尾由 Clawd 来演。片中文字是英文，制作说明和代码注释是中文。

> 非官方作品，与 Anthropic 没有关联，也未经其认可。Claude、Anthropic 及片中出现的其他名称归各自的权利人所有。界面是照公开资料重画的，其中一部分是示意，见[下文](#哪些画面是示意)。

## 看片

- **[dist/claude-so-far.mp4](dist/claude-so-far.mp4)**：成片，1920×1080，30 帧，带声音，76 MB。GitHub 页面上放不出来的话，下载后再看。
- **[dist/claude-so-far.html](dist/claude-so-far.html)**：同一部片子的网页版，一个文件，下载后用浏览器打开，不联网也能放。画面是实时画的，放多大都清楚。
- **[dist/cover-3x4.png](dist/cover-3x4.png)**：3:4 竖版封面，2160×2880。[cover-3x4-original.png](dist/cover-3x4-original.png) 是第一稿，片名右边被裁掉一点。

网页版的按键：空格播放或暂停，`←` `→` 前后 5 秒，`[` `]` 上一章和下一章，`1`–`9` 跳到第几章，`M` 静音，`F` 全屏。

| | |
|---|---|
| 时长 | 5 分 52 秒，首尾相接，可以循环播放 |
| 事件 | 154 件：36 件主要，65 件次要，53 件以 macOS 通知的形式带过 |
| 章节 | 12 章，按时间先后 |
| 速度 | 120 BPM，全片 704 拍，动作和声音用同一份时间表 |

## 目录

```
film/            影片本身。index.html 是入口，ch/ 里一章一个文件
  events.js      每件事的日期、字幕和重要程度
  clawd.js       Clawd 的身体和动作
  kit.js         章节、镜头、字幕、换场这些公用部分
  fx.js          剪纸、墨线、底纹
  ui.js          Claude 产品界面的零件
  apple.js       鼠标、窗口、通知、iPhone 等苹果系统的零件
  runtime.js     时间线和网页播放器
  sound.m4a      配乐和音效
cover/           3:4 封面，用影片自己的零件拼的
tools/           渲染、配乐、检查用的脚本
timeline.json    154 件事的出处、日期依据和界面变化说明
dist/            成片和封面
docs/            说明文件里用的图
```

画面只由时间决定：同一个时刻永远画出同一帧，所以渲染可以分块并行，声音也能和动作对到帧。

## 自己渲染

需要 Node.js 22、ffmpeg 和 Playwright 的 Chromium。重做配乐还需要 fluidsynth 和 MuseScore 的音色库。以下命令都在 `claude-so-far/` 里执行。

```bash
sudo apt install ffmpeg fluidsynth musescore-general-soundfont
```

```bash
npm install && npx playwright install chromium
```

| 命令 | 做什么 | 什么时候用 |
|---|---|---|
| `npm run check` | 核对 154 件事是否都出现、顺序对不对、字幕来不来得及读完、有没有互相遮挡 | 每次改完 |
| `npm run sound` | 重做配乐。音轨由影片里登记的动作、和弦、强弱算出来，不用手工对位 | 改了动作或节奏 |
| `npm run wall` | 重做片尾的照片墙，它用的是影片自己的画面 | 改了 337 秒之前的画面 |
| `npm run render` | 渲染高码率母版到 `out/master.mp4`。中途断了，再跑一次会接着做 | 出成片 |
| `npm run compress` | 把母版压成 `dist/claude-so-far.mp4` | 渲染之后 |
| `npm run bundle` | 打包成单个网页文件 `dist/claude-so-far.html` | 出网页版 |
| `npm run cover` | 截出封面 `dist/cover-3x4.png` | 改了 `cover/` |

取几张静帧看效果：

```bash
node tools/stills.mjs film/index.html --at 12,95.5 --out out/stills
```

每个脚本开头的注释里写着全部参数。例如渲染时加 `--scale 2` 出 4K，加 `--from 60 --to 70` 只出一段。

## 加一件新的事

1. 在 `timeline.json` 里加一条，写清日期和出处。
2. 在 `film/events.js` 里加同一个 id，写日期、字幕和重要程度。字幕文字要和 `timeline.json` 一致。
3. 在对应的章节里用 `c.cap('id', 从第几拍, 到第几拍)` 放字幕，次要的用 `c.note('id', 第几拍)` 放成通知。拿不准的界面加 `{ ill: 1 }`，画面右下角会标上 “Illustrative”。
4. 跑一遍 `npm run check`。

## 资料来源

`timeline.json` 里每件事都有出处：129 件来自官方页面，14 件来自官方内容的存档，11 件来自媒体报道。日期对不上的地方，取舍理由写在那一条的 `note` 里。

已知的缺口：

- 2023 年 7 月 claude.ai 开放之前，没有找到公开的界面图。那一段不画界面，由 Clawd 变成对话气泡和花括号，代表聊天和 API。
- 2024 年 3 月到 5 月的网页版，没有找到能确定日期的截图。
- 2025 年 2 月 Claude Code 刚发布时的终端画面、2026 年 12 月的新侧栏、Claude Duet 和 iPhone 新外观，没有找到能核实的截图。
- 2023 年 Slack 应用的上线日不明，只知道不晚于 5 月 4 日。2024 年 6 月侧边菜单的日期由文章发布时间推算，可能差几天。

### 哪些画面是示意

有 16 处界面没有足够的资料照着画，按文字说明画成示意，片中右下角标了 “Illustrative”：

Claude Code（2025-02）、Claude Code 2 与 VS Code 扩展（2025-09）、Slack（2025-10）、网页版 Claude Code（2025-10）、Excel（2025-11）、对话里的应用（2026-01）、Dispatch（2026-03）、Auto mode（2026-03）、Routines（2026-04）、Office 三件套（2026-05）、Claude Code 的活页面（2026-06）、Claude Tag（2026-06）、Claude Science（2026-06）、Claude Duet（2026-10）、iPhone 新外观（2026-11）、新侧栏（2026-12）。

## 素材和许可

- **字体**：Newsreader、DM Sans、JetBrains Mono、Inter，都是 SIL Open Font License 1.1，许可证原文在 `film/fonts/`。Anthropic 的官方字体和苹果的 SF Pro 不能随片分发，没有使用，也没有放进仓库。
- **配乐用的音色**：MuseScore_General（MIT，部分样本为公有领域或 CC0），© 2018–2021 S. Christian Collins；它基于 Fluid (R3) Mono，© 2014–2017 Michael Cowgill，原版 © 2000–2002, 2008 Frank Wen。音色库没有放进仓库。像素音、合成器、响指和界面音效由 `tools/sound.mjs` 直接算出来。
- **画面**：全部是代码画的 SVG 和 HTML，没有使用官方图片、视频截图或第三方素材。Clawd 是 Anthropic 的角色，这里照它的样子重画。
