// Draws every profile card twice (light and dark) into profile/cards/ and writes README.md.
// Cards are animated SVGs: CSS keyframes only, fonts embedded, no scripts, no outside files.
import { readFile, writeFile, mkdir, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import sharp from 'sharp';
import subsetFont from 'subset-font';
import * as icons from 'simple-icons';
import { pixelWord } from './pixelfont.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const config = JSON.parse(await readFile(join(here, 'config.json'), 'utf8'));
const FONT = {
  400: await readFile(join(here, 'fonts', 'JetBrainsMono-Regular.ttf')),
  700: await readFile(join(here, 'fonts', 'JetBrainsMono-Bold.ttf')),
};
const PERIOD = 12; // seconds per build, hold, clear loop

// ---------- data ----------
const dataFile = join(here, 'data', 'github.json');
let data = existsSync(dataFile) ? JSON.parse(await readFile(dataFile, 'utf8')) : null;
const SAMPLE = !data;
if (SAMPLE) data = sampleData();

function sampleData() {
  const rnd = rng(7);
  const days = [];
  const end = new Date();
  for (let i = 370; i >= 0; i--) {
    const d = new Date(end); d.setUTCDate(d.getUTCDate() - i);
    const c = rnd() < 0.45 ? 0 : Math.floor(rnd() * 12);
    days.push({ date: d.toISOString().slice(0, 10), count: c, level: c === 0 ? 0 : Math.min(4, 1 + Math.floor(c / 3)) });
  }
  return {
    stats: { commits: 420, prs: 18, issues: 9, stars: 25, repos: 12, followers: 10 },
    totalContributions: days.reduce((a, d) => a + d.count, 0),
    days,
    languages: { Kotlin: 70, 'C#': 20, Python: 10 },
  };
}

// ---------- theme ----------
const THEMES = {
  light: {
    card: '#FBF3EC', border: '#EAD3CC', text: '#1E0B0C', sub: '#7A5E5A',
    sq: ['#F1E2DD', '#F7C6BF', '#F08A80', '#E1141A', '#9A0B10'],
    face: ['#F7C6BF', '#F2A49B', '#F08A80', '#E8474C', '#E1141A', '#B50E14', '#7A080C'],
    shine: '#FFFFFF',
  },
  dark: {
    card: '#140A0B', border: '#2E1A1C', text: '#FBF3EC', sub: '#A98F8B',
    sq: ['#24100F', '#5A0D12', '#9A1218', '#E1141A', '#FF5A5E'],
    face: ['#3A0D10', '#5A0D12', '#7A1016', '#9A1218', '#C3131A', '#E1141A', '#FF5A5E'],
    shine: '#FFD9D6',
  },
};

// ---------- helpers ----------
function rng(seed) {
  let a = seed >>> 0;
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const r2 = (n) => Math.round(n * 100) / 100;
const d = (s) => `style="animation-delay:${r2(s)}s"`;
const fmt = (n) => n >= 10000 ? `${r2(n / 1000).toFixed(1)}k` : String(n);
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const fmtDate = (iso, year = true) => { const [y, m, dd] = iso.split('-').map(Number); return `${MONTHS[m - 1]} ${dd}${year ? `, ${y}` : ''}`; };

class Card {
  constructor(name, w, h, theme, alt) { Object.assign(this, { name, w, h, theme, alt }); this.t = THEMES[theme]; this.parts = []; this.chars = { 400: new Set(), 700: new Set() }; }
  add(s) { this.parts.push(s); }
  text(x, y, str, o = {}) {
    const { size = 16, weight = 400, fill = this.t.text, anchor = 'start', cls = '', delay = null, opacity = null } = o;
    for (const ch of String(str)) this.chars[weight].add(ch);
    this.add(`<text x="${r2(x)}" y="${r2(y)}" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}"${opacity != null ? ` opacity="${opacity}"` : ''}${cls ? ` class="a ${cls}"` : ''}${delay != null ? ' ' + d(delay) : ''}>${esc(str)}</text>`);
  }
  label(str) { this.text(32, 46, str, { size: 15, fill: this.t.sub, cls: 'fade', delay: 0 }); }
  async render() {
    const faces = [];
    for (const w of [400, 700]) {
      const chars = [...this.chars[w]].join('');
      if (!chars) continue;
      const sub = await subsetFont(FONT[w], chars, { targetFormat: 'woff2' });
      faces.push(`@font-face{font-family:'JBM';font-weight:${w};src:url(data:font/woff2;base64,${sub.toString('base64')}) format('woff2');}`);
    }
    const sample = SAMPLE && this.usesData ? sampleTag(this) : '';
    const css = `${faces.join('')}
text{font-family:'JBM',ui-monospace,monospace;}
.a{transform-box:fill-box;transform-origin:center;animation-duration:${PERIOD}s;animation-iteration-count:infinite;animation-fill-mode:both;animation-timing-function:cubic-bezier(.2,.8,.2,1);}
.pop{animation-name:pop}.fade{animation-name:fade}.drop{animation-name:drop;transform-origin:bottom}.flip{animation-name:flip}.lit{animation-name:lit}.draw{animation-name:draw;stroke-dasharray:1;}.sweep{animation-name:sweep;animation-timing-function:linear}.glow{animation-name:glow}
@keyframes pop{0%{opacity:0;transform:scale(.2)}5%{opacity:1;transform:scale(1)}80%{opacity:1;transform:scale(1)}86%,100%{opacity:0;transform:scale(.2)}}
@keyframes fade{0%{opacity:0}5%{opacity:1}80%{opacity:1}86%,100%{opacity:0}}
@keyframes drop{0%{opacity:0;transform:translateY(-60px)}6%{opacity:1;transform:translateY(0)}80%{opacity:1;transform:translateY(0)}86%,100%{opacity:0;transform:translateY(0)}}
@keyframes flip{0%{opacity:0;transform:scaleX(0)}5%{opacity:1;transform:scaleX(1)}80%{opacity:1;transform:scaleX(1)}86%,100%{opacity:0;transform:scaleX(0)}}
@keyframes lit{0%{opacity:0}4%{opacity:1}76%{opacity:1}82%,100%{opacity:0}}
@keyframes draw{0%{stroke-dashoffset:1}12%{stroke-dashoffset:0}80%{stroke-dashoffset:0}88%,100%{stroke-dashoffset:1}}
@keyframes sweep{0%{opacity:0;transform:translateX(0)}2%{opacity:1}14%{opacity:1;transform:translateX(var(--sw))}16%,100%{opacity:0;transform:translateX(var(--sw))}}
@keyframes glow{0%{opacity:0;transform:scale(.4)}4%{opacity:1;transform:scale(1.25)}8%{transform:scale(1)}76%{opacity:1;transform:scale(1)}82%,100%{opacity:0;transform:scale(.4)}}
@media (prefers-reduced-motion:reduce){.a{animation:none!important}.sweep{opacity:0}}`;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${this.w}" height="${this.h}" viewBox="0 0 ${this.w} ${this.h}" role="img" aria-label="${esc(this.alt)}">
<title>${esc(this.alt)}</title>
<style>${css}</style>
<rect x="0.5" y="0.5" width="${this.w - 1}" height="${this.h - 1}" rx="16" fill="${this.t.card}" stroke="${this.t.border}"/>
${this.parts.join('\n')}${sample}
</svg>`;
  }
}

function sampleTag(c) {
  const w = 118, x = c.w - w - 24, y = 24;
  for (const ch of 'Sample data') c.chars[700].add(ch);
  return `\n<rect x="${x}" y="${y}" width="${w}" height="26" rx="13" fill="none" stroke="${c.t.sq[3]}"/><text x="${x + w / 2}" y="${y + 18}" font-size="13" font-weight="700" fill="${c.t.sq[3]}" text-anchor="middle">Sample data</text>`;
}

function iconPath(key) {
  const k = 'si' + key.charAt(0).toUpperCase() + key.slice(1).toLowerCase();
  return icons[k]?.path || null;
}
// Icon at (x,y) with size s. Falls back to a simple line icon with the tool's initials.
function icon(c, key, x, y, s, fill, fallbackText) {
  const p = iconPath(key);
  if (p) return `<g transform="translate(${r2(x)} ${r2(y)}) scale(${r2(s / 24)})"><path d="${p}" fill="${fill}"/></g>`;
  const t = (fallbackText || key).slice(0, 3);
  for (const ch of t) c.chars[700].add(ch);
  const fs = t.length > 2 ? s * 0.34 : s * 0.42;
  return `<rect x="${r2(x + 1)}" y="${r2(y + 1)}" width="${s - 2}" height="${s - 2}" rx="${s * 0.22}" fill="none" stroke="${fill}" stroke-width="2"/><text x="${r2(x + s / 2)}" y="${r2(y + s / 2 + fs * 0.36)}" font-size="${r2(fs)}" font-weight="700" fill="${fill}" text-anchor="middle">${esc(t)}</text>`;
}
const ABBR = { csharp: 'C#', wpf: 'WPF', ytdlp: 'yt', shizuku: 'SZ', linkedin: 'in', instagram: 'IG' };

// ---------- 1. header ----------
async function faceGrid() {
  const { file, crop } = config.photo;
  const img = sharp(join(here, file));
  const meta = await img.metadata();
  const S = Math.min(meta.width, meta.height);
  const left = Math.round(crop.left * meta.width), top = Math.round(crop.top * meta.height), size = Math.round(crop.size * S);
  const { data: px } = await sharp(join(here, file)).extract({ left, top, width: size, height: size }).resize(40, 40, { kernel: 'lanczos3' }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const cells = [];
  const lums = [];
  for (let i = 0; i < 1600; i++) {
    const r = px[i * 3], g = px[i * 3 + 1], b = px[i * 3 + 2];
    const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const bg = lum > 228 && Math.max(r, g, b) - Math.min(r, g, b) < 18;
    cells.push({ lum, bg });
    if (!bg) lums.push(lum);
  }
  // Rank-based equalization so all 7 shades are used and the features stay readable.
  lums.sort((a, b) => a - b);
  const rank = (v) => { let lo = 0, hi = lums.length; while (lo < hi) { const m = (lo + hi) >> 1; if (lums[m] < v) lo = m + 1; else hi = m; } return lo / Math.max(1, lums.length - 1); };
  for (const c of cells) c.v = c.bg ? 1 : Math.max(0, Math.min(1, rank(c.lum)));
  return cells;
}

async function header(theme, face) {
  const c = new Card('header', 1280, 420, theme, `${config.fullName}: ${config.role}`);
  const t = c.t;
  // face
  const pitch = 9, cs = 8, x0 = 40, y0 = 30;
  face.forEach((p, i) => {
    const col = i % 40, row = Math.floor(i / 40);
    let fill;
    if (p.bg) fill = t.sq[0];
    else {
      const idx = theme === 'light' ? Math.round((1 - p.v) * 6) : Math.round(p.v * 6);
      fill = t.face[idx];
    }
    c.add(`<rect class="a pop" ${d((col + row) * 0.022)} x="${x0 + col * pitch}" y="${y0 + row * pitch}" width="${cs}" height="${cs}" rx="1.6" fill="${fill}"/>`);
  });
  // name on a contribution grid
  const word = pixelWord(config.headerName);
  const cols = word.width + 4, rows = 9, p2 = 17, s2 = 14;
  const gx = 1280 - 40 - cols * p2 + (p2 - s2), gy = 66;
  const rnd = rng(42);
  const lit = new Set(word.cells.map(([x, y]) => `${x + 2},${y + 1}`));
  c.text(gx, 50, '$ whoami', { size: 15, fill: t.sub, cls: 'fade', delay: 0 });
  for (let x = 0; x < cols; x++) for (let y = 0; y < rows; y++) {
    const r = rnd();
    const lvl = r < 0.6 ? 0 : r < 0.9 ? 1 : 2;
    c.add(`<rect class="a pop" ${d(x * 0.03 + y * 0.01)} x="${gx + x * p2}" y="${gy + y * p2}" width="${s2}" height="${s2}" rx="3" fill="${t.sq[lvl]}"/>`);
  }
  for (const key of lit) {
    const [x, y] = key.split(',').map(Number);
    c.add(`<rect class="a lit" ${d(1.9 + x * 0.045)} x="${gx + x * p2}" y="${gy + y * p2}" width="${s2}" height="${s2}" rx="3" fill="${t.sq[4]}"/>`);
  }
  const gw = cols * p2, gh = rows * p2;
  c.add(`<defs><clipPath id="gclip"><rect x="${gx}" y="${gy}" width="${gw}" height="${gh}" rx="4"/></clipPath><linearGradient id="shine" x1="0" x2="1"><stop offset="0" stop-color="${t.shine}" stop-opacity="0"/><stop offset=".5" stop-color="${t.shine}" stop-opacity=".55"/><stop offset="1" stop-color="${t.shine}" stop-opacity="0"/></linearGradient></defs>`);
  c.add(`<g clip-path="url(#gclip)"><rect class="a sweep" style="--sw:${gw + 160}px;animation-delay:3.9s" x="${gx - 140}" y="${gy}" width="120" height="${gh}" fill="url(#shine)"/></g>`);
  // role and location
  const ty = gy + gh + 52;
  c.text(gx, ty, config.role, { size: 28, weight: 700, cls: 'fade', delay: 2.4 });
  c.text(gx, ty + 36, config.tagline, { size: 17, fill: t.sub, cls: 'fade', delay: 2.7 });
  c.text(gx, ty + 70, `> ${config.location}  ·  github.com/${config.username}`, { size: 16, fill: t.sq[3], cls: 'fade', delay: 3.0 });
  return c;
}

// ---------- 2. about ----------
function about(theme) {
  const items = config.about;
  const c = new Card('about', 1280, 96 + items.length * 58, theme, `About ${config.fullName}, as a git log`);
  const t = c.t;
  c.label('$ git log --graph --oneline');
  const gx = 56, y0 = 108;
  const yEnd = y0 + (items.length - 1) * 58;
  c.add(`<path class="a draw" ${d(0.2)} pathLength="1" d="M${gx} ${y0 - 6} V${yEnd + 6}" stroke="${t.sq[2]}" stroke-width="3" fill="none" stroke-linecap="round"/>`);
  items.forEach((it, i) => {
    const y = y0 + i * 58;
    const delay = 0.35 + i * 0.4;
    const hash = createHash('sha1').update(it.message).digest('hex').slice(0, 7);
    c.add(`<circle class="a pop" ${d(delay)} cx="${gx}" cy="${y}" r="8" fill="${i === 0 ? t.sq[4] : t.card}" stroke="${t.sq[3]}" stroke-width="3"/>`);
    let x = gx + 34;
    c.text(x, y + 6, hash, { size: 18, weight: 700, fill: t.sq[3], cls: 'fade', delay });
    x += 8 * 10.8 + 8;
    if (i === 0) { c.text(x, y + 6, '(HEAD -> main)', { size: 18, weight: 700, fill: t.sq[4], cls: 'fade', delay: delay + 0.1 }); x += 15 * 10.8 + 6; }
    c.text(x, y + 6, it.message, { size: 18, cls: 'fade', delay: delay + 0.15 });
    c.text(1240, y + 6, it.when, { size: 16, fill: t.sub, anchor: 'end', cls: 'fade', delay: delay + 0.2 });
  });
  return c;
}

// ---------- 3. stack ----------
function stack(theme) {
  const tools = config.stack.slice(0, 16);
  const per = 8, tw = 136, th = 112, gap = 12;
  const rows = Math.ceil(tools.length / per);
  const c = new Card('stack', 1280, 76 + rows * (th + gap) + 16, theme, `Tech stack: ${tools.map((x) => x.name).join(', ')}`);
  const t = c.t;
  c.label('$ ls ~/stack');
  const x0 = (1280 - (per * tw + (per - 1) * gap)) / 2, y0 = 72;
  tools.forEach((tool, i) => {
    const x = x0 + (i % per) * (tw + gap), y = y0 + Math.floor(i / per) * (th + gap);
    const ic = icon(c, tool.icon, x + tw / 2 - 20, y + 20, 40, t.sq[3], ABBR[tool.icon] || tool.name);
    for (const ch of tool.name) c.chars[400].add(ch);
    c.add(`<g class="a flip" ${d(0.15 + i * 0.12)}><rect x="${x}" y="${y}" width="${tw}" height="${th}" rx="12" fill="${t.sq[0]}" stroke="${t.border}"/>${ic}<text x="${x + tw / 2}" y="${y + 92}" font-size="15" font-weight="400" fill="${t.text}" text-anchor="middle">${esc(tool.name)}</text></g>`);
  });
  return c;
}

// ---------- 4. stats ----------
function stats(theme) {
  const s = data.stats;
  const items = [['Commits', s.commits], ['PRs', s.prs], ['Issues', s.issues], ['Stars', s.stars], ['Repos', s.repos]];
  const c = new Card('stats', 630, 340, theme, `GitHub stats: ${items.map(([k, v]) => `${v} ${k}`).join(', ')}`);
  c.usesData = true;
  const t = c.t;
  c.label('$ gh stats');
  const base = 280, bw = 50, bh = 14, gap = 3, step = 110, x0 = 44;
  items.forEach(([name, v], i) => {
    const cx = x0 + i * step + step / 2 - 15;
    const n = v <= 0 ? 0 : Math.min(12, Math.max(1, Math.round(Math.log10(v + 1) * 5)));
    if (n === 0) c.add(`<rect class="a pop" ${d(0.3 + i * 0.25)} x="${cx - bw / 2}" y="${base - bh}" width="${bw}" height="${bh}" rx="3" fill="none" stroke="${t.border}" stroke-width="2" stroke-dasharray="4 3"/>`);
    for (let k = 0; k < n; k++) {
      const lvl = 1 + Math.min(3, Math.floor((k / Math.max(1, n - 1)) * 3.99));
      c.add(`<rect class="a drop" ${d(0.3 + i * 0.25 + k * 0.08)} x="${cx - bw / 2}" y="${base - (k + 1) * (bh + gap) + gap}" width="${bw}" height="${bh}" rx="3" fill="${t.sq[lvl]}"/>`);
    }
    const top = base - Math.max(1, n) * (bh + gap) - 10;
    c.text(cx, top, fmt(v), { size: 22, weight: 700, anchor: 'middle', cls: 'fade', delay: 0.5 + i * 0.25 + n * 0.08 });
    c.text(cx, base + 30, name, { size: 14, fill: t.sub, anchor: 'middle', cls: 'fade', delay: 0.3 + i * 0.25 });
  });
  c.add(`<rect x="36" y="${base + 6}" width="558" height="2" fill="${t.border}"/>`);
  return c;
}

// ---------- 5. languages ----------
function languages(theme) {
  const entries = Object.entries(data.languages).sort((a, b) => b[1] - a[1]);
  const total = entries.reduce((a, [, v]) => a + v, 0) || 1;
  const raw = entries.map(([k, v]) => ({ k, pct: (v / total) * 100 }));
  raw.forEach((r) => { r.n = Math.floor(r.pct); r.rem = r.pct - r.n; });
  let left = 100 - raw.reduce((a, r) => a + r.n, 0);
  [...raw].sort((a, b) => b.rem - a.rem).forEach((r) => { if (left > 0) { r.n++; left--; } });
  const c = new Card('languages', 630, 340, theme, `Languages: ${raw.map((r) => `${r.k} ${r.pct.toFixed(1)}%`).join(', ')}`);
  c.usesData = true;
  const t = c.t;
  c.label('$ gh languages');
  const colorOf = (i) => t.sq[Math.max(1, 4 - i)];
  const order = [];
  raw.forEach((r, i) => { for (let k = 0; k < r.n; k++) order.push(i); });
  const pitch = 23, cs = 19, x0 = 40, y0 = 80;
  for (let q = 0; q < 100; q++) {
    const col = q % 10, row = Math.floor(q / 10);
    const li = order[q];
    c.add(`<rect x="${x0 + col * pitch}" y="${y0 + row * pitch}" width="${cs}" height="${cs}" rx="4" fill="${t.sq[0]}"/>`);
    if (li != null) c.add(`<rect class="a pop" ${d(0.2 + q * 0.03)} x="${x0 + col * pitch}" y="${y0 + row * pitch}" width="${cs}" height="${cs}" rx="4" fill="${colorOf(li)}"/>`);
  }
  raw.slice(0, 6).forEach((r, i) => {
    const y = 100 + i * 36;
    c.add(`<rect class="a pop" ${d(0.4 + i * 0.3)} x="320" y="${y - 14}" width="18" height="18" rx="4" fill="${colorOf(i)}"/>`);
    c.text(350, y, r.k, { size: 17, weight: 700, cls: 'fade', delay: 0.4 + i * 0.3 });
    c.text(592, y, `${r.pct < 1 ? r.pct.toFixed(1) : Math.round(r.pct)}%`, { size: 17, fill: t.sub, anchor: 'end', cls: 'fade', delay: 0.5 + i * 0.3 });
  });
  c.text(320, 318, '1 square = 1% of code', { size: 13, fill: t.sub, cls: 'fade', delay: 0.3 });
  return c;
}

// ---------- 6. streak ----------
function streaks(days) {
  let longest = { n: 0, start: null, end: null }, run = { n: 0, start: null };
  days.forEach((dd) => {
    if (dd.count > 0) { if (run.n === 0) run.start = dd.date; run.n++; if (run.n > longest.n) longest = { n: run.n, start: run.start, end: dd.date }; }
    else run = { n: 0, start: null };
  });
  let i = days.length - 1;
  if (i >= 0 && days[i].count === 0) i--; // today may still be empty
  let cur = { n: 0, start: null, end: null };
  while (i >= 0 && days[i].count > 0) { cur.n++; cur.start = days[i].date; if (!cur.end) cur.end = days[i].date; i--; }
  return { longest, cur };
}

function streak(theme) {
  const days = data.days.slice(-371);
  const { longest, cur } = streaks(days);
  const c = new Card('streak', 1280, 300, theme, `${data.totalContributions} contributions in the last year. Longest streak ${longest.n} days, current streak ${cur.n} days.`);
  c.usesData = true;
  const t = c.t;
  c.label('$ gh streak');
  const first = new Date(days[0].date + 'T00:00:00Z').getUTCDay();
  const pitch = 16, cs = 13, x0 = 40, y0 = 94;
  const inLongest = new Set();
  if (longest.n) { let on = false; for (const dd of days) { if (dd.date === longest.start) on = true; if (on) inLongest.add(dd.date); if (dd.date === longest.end) break; } }
  let lastMonth = Number(days[0].date.slice(8)) > 7 ? Number(days[0].date.slice(5, 7)) - 1 : -1, k = 0;
  days.forEach((dd, i) => {
    const idx = i + first, col = Math.floor(idx / 7), row = idx % 7;
    const x = x0 + col * pitch, y = y0 + row * pitch;
    const m = Number(dd.date.slice(5, 7)) - 1;
    if (row === 0 || i === 0) { if (m !== lastMonth && col < 52) { c.text(x, y0 - 10, MONTHS[m], { size: 11, fill: t.sub, cls: 'fade', delay: 0.1 }); lastMonth = m; } }
    c.add(`<rect class="a pop" ${d(0.1 + col * 0.025 + row * 0.01)} x="${x}" y="${y}" width="${cs}" height="${cs}" rx="3" fill="${t.sq[dd.level]}"/>`);
    if (inLongest.has(dd.date)) {
      c.add(`<rect class="a glow" ${d(2.0 + k * 0.3)} x="${x - 1.5}" y="${y - 1.5}" width="${cs + 3}" height="${cs + 3}" rx="4" fill="${t.sq[4]}" stroke="${t.text}" stroke-width="1.5"/>`);
      k++;
    }
  });
  const px = 930;
  const range = (s) => (s.n ? (s.start === s.end ? fmtDate(s.start) : `${fmtDate(s.start, false)} – ${fmtDate(s.end)}`) : 'commit today to start one');
  const block = (y, big, label, sub, delay) => {
    c.text(px, y, big, { size: 30, weight: 700, fill: t.sq[3], cls: 'fade', delay });
    c.text(px + 110, y - 8, label, { size: 15, weight: 700, cls: 'fade', delay: delay + 0.1 });
    c.text(px + 110, y + 12, sub, { size: 13, fill: t.sub, cls: 'fade', delay: delay + 0.15 });
  };
  block(110, fmt(data.totalContributions), 'contributions', 'in the last year', 1.2);
  block(180, `${longest.n}d`, 'longest streak', range(longest), 1.6);
  block(250, `${cur.n}d`, 'current streak', range(cur), 2.0);
  c.text(x0, 238, 'Less', { size: 11, fill: t.sub });
  t.sq.forEach((col, i) => c.add(`<rect x="${x0 + 36 + i * 16}" y="${228}" width="12" height="12" rx="3" fill="${col}"/>`));
  c.text(x0 + 36 + 5 * 16 + 4, 238, 'More', { size: 11, fill: t.sub });
  return c;
}

// ---------- 7. projects ----------
function projectsHead(theme) {
  const c = new Card('projects', 1280, 96, theme, 'Projects');
  const t = c.t;
  c.text(32, 58, '$ ls ~/projects', { size: 22, weight: 700, cls: 'fade', delay: 0 });
  c.text(1248, 58, `${config.projects.length} featured repos`, { size: 15, fill: t.sub, anchor: 'end', cls: 'fade', delay: 0.3 });
  for (let i = 0; i < 14; i++) c.add(`<rect class="a pop" ${d(0.2 + i * 0.07)} x="${380 + i * 20}" y="42" width="14" height="14" rx="3" fill="${t.sq[1 + (i % 4)]}"/>`);
  return c;
}

function wrap(str, max, lines) {
  const words = str.split(/\s+/), out = [];
  let cur = '';
  for (const w of words) {
    if ((cur + ' ' + w).trim().length > max) { out.push(cur.trim()); cur = w; } else cur += ' ' + w;
  }
  if (cur.trim()) out.push(cur.trim());
  if (out.length > lines) { out.length = lines; out[lines - 1] = out[lines - 1].replace(/\s*\S*$/, '') + '…'; }
  return out;
}

function project(theme, p, i) {
  const c = new Card(`project-${i + 1}`, 630, 210, theme, `${p.name}: ${p.description}`);
  const t = c.t;
  c.text(32, 52, p.name.length > 30 ? p.name.slice(0, 29) + '…' : p.name, { size: 21, weight: 700, cls: 'fade', delay: 0.1 });
  c.text(598, 52, '↗', { size: 21, weight: 700, fill: t.sq[3], anchor: 'end', cls: 'fade', delay: 0.3 });
  wrap(p.description, 60, 3).forEach((line, k) => c.text(32, 86 + k * 22, line, { size: 15, fill: t.sub, cls: 'fade', delay: 0.3 + k * 0.1 }));
  const by = 178;
  c.add(`<circle class="a pop" ${d(0.6)} cx="40" cy="${by - 5}" r="7" fill="${t.sq[p.language === 'Kotlin' ? 3 : 2]}"/>`);
  c.text(54, by, p.language, { size: 14, cls: 'fade', delay: 0.6 });
  let x = 54 + p.language.length * 8.4 + 24;
  (p.tags || []).slice(0, 3).forEach((tag, k) => {
    const w = tag.length * 8.4 + 22;
    c.add(`<rect class="a pop" ${d(0.7 + k * 0.12)} x="${x}" y="${by - 19}" width="${w}" height="26" rx="13" fill="${t.sq[0]}" stroke="${t.border}"/>`);
    c.text(x + w / 2, by - 1, tag, { size: 14, fill: t.text, anchor: 'middle', cls: 'fade', delay: 0.7 + k * 0.12 });
    x += w + 8;
  });
  for (let q = 0; q < 6; q++) c.add(`<rect class="a pop" ${d(0.1 + q * 0.08)} x="${598 - 6 * 14 + q * 14 - 22}" y="${by - 12}" width="10" height="10" rx="2" fill="${t.sq[1 + (q % 4)]}"/>`);
  return c;
}

// ---------- 8. links ----------
function link(theme, l, i) {
  const c = new Card(`link-${i + 1}`, 300, 96, theme, `${l.label} ${l.handle}`);
  const t = c.t;
  c.add(`<g class="a pop" ${d(0.1 + i * 0.15)}><rect x="18" y="22" width="52" height="52" rx="12" fill="${t.sq[0]}" stroke="${t.border}"/>${icon(c, l.icon, 30, 34, 28, t.sq[3], ABBR[l.icon] || l.label)}</g>`);
  c.text(86, 44, l.label, { size: 20, weight: 700, cls: 'fade', delay: 0.2 + i * 0.15 });
  c.text(86, 70, l.handle, { size: 14, fill: t.sub, cls: 'fade', delay: 0.3 + i * 0.15 });
  return c;
}

// ---------- 9. footer ----------
function footer(theme) {
  const c = new Card('footer', 1280, 210, theme, 'git push origin main: Everything up-to-date');
  const t = c.t;
  const cmd = '$ git push origin main';
  [...cmd].forEach((ch, i) => c.text(40 + i * 13.2, 60, ch, { size: 22, weight: 700, fill: i < 1 ? t.sq[3] : t.text, cls: 'fade', delay: 0.2 + i * 0.06 }));
  c.text(40, 96, 'Writing objects:', { size: 16, fill: t.sub, cls: 'fade', delay: 1.6 });
  const bx = 220, n = 40;
  for (let i = 0; i < n; i++) {
    c.add(`<rect x="${bx + i * 22}" y="${82}" width="18" height="18" rx="4" fill="${t.sq[0]}"/>`);
    c.add(`<rect class="a pop" ${d(1.8 + i * 0.05)} x="${bx + i * 22}" y="${82}" width="18" height="18" rx="4" fill="${t.sq[1 + Math.min(3, Math.floor((i / n) * 4))]}"/>`);
  }
  c.text(bx + n * 22 + 12, 96, '100%', { size: 16, weight: 700, fill: t.sq[3], cls: 'fade', delay: 3.9 });
  c.text(40, 148, 'Everything up-to-date', { size: 24, weight: 700, fill: t.sq[3], cls: 'fade', delay: 4.3 });
  const when = (data.fetchedAt || new Date().toISOString()).slice(0, 10);
  c.text(40, 180, `Cards rebuilt from live GitHub data · ${fmtDate(when)}`, { size: 13, fill: t.sub, cls: 'fade', delay: 4.6 });
  return c;
}

// ---------- build ----------
const outDir = join(here, 'cards');
await rm(outDir, { recursive: true, force: true });
await mkdir(outDir, { recursive: true });
const face = await faceGrid();
const built = {};
for (const theme of ['light', 'dark']) {
  const cards = [
    await header(theme, face), about(theme), stack(theme), stats(theme), languages(theme), streak(theme),
    projectsHead(theme), ...config.projects.slice(0, 4).map((p, i) => project(theme, p, i)),
    ...config.links.slice(0, 4).map((l, i) => link(theme, l, i)), footer(theme),
  ];
  for (const c of cards) {
    await writeFile(join(outDir, `${c.name}-${theme}.svg`), await c.render());
    built[c.name] = c.alt;
  }
}

const pic = (name, width, alt) => `<picture><source media="(prefers-color-scheme: dark)" srcset="profile/cards/${name}-dark.svg"><img src="profile/cards/${name}-light.svg" width="${width}" alt="${esc(alt)}"></picture>`;
const a = (url, inner) => `<a href="${esc(url)}">${inner}</a>`;
const readme = `<!-- Generated by profile/render.mjs. Edit profile/config.json instead. -->
<p align="center">
${pic('header', '100%', built.header)}
</p>
<p align="center">
${pic('about', '100%', built.about)}
</p>
<p align="center">
${pic('stack', '100%', built.stack)}
</p>
<p align="center">
${pic('stats', '49%', built.stats)}
${pic('languages', '49%', built.languages)}
</p>
<p align="center">
${pic('streak', '100%', built.streak)}
</p>
<p align="center">
${pic('projects', '100%', built.projects)}
</p>
<p align="center">
${config.projects.slice(0, 4).map((p, i) => a(p.url, pic(`project-${i + 1}`, '49%', built[`project-${i + 1}`]))).join('\n')}
</p>
<p align="center">
${config.links.slice(0, 4).map((l, i) => a(l.url, pic(`link-${i + 1}`, '23%', built[`link-${i + 1}`]))).join('\n')}
</p>
<p align="center">
${pic('footer', '100%', built.footer)}
</p>
`;
await writeFile(join(root, 'README.md'), readme);
console.log(`Rendered ${Object.keys(built).length} cards x 2 themes${SAMPLE ? ' (sample data)' : ''}.`);
