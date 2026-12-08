// rscii art generator: the page. By Astra.
// Everything runs in this tab: the picture is read, cropped and converted here and never uploaded.
import {
  CHARSETS, DEFAULTS, buildRamp, rowsFor, portrait, blockName, compose,
  toText, toAnsi, widthOf, greetingSetup,
} from './rscii-engine-20261128.js';

const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const MONO = getComputedStyle(document.documentElement).getPropertyValue('--mono').trim() || 'monospace';
const MAX_SIDE = 1600; // big photos are scaled down once, on load

const state = {
  source: null, sw: 0, sh: 0,
  label: 'Demo: moonlit sky', slug: 'demo',
  aspect: 1, zoom: 1, cx: 0.5, cy: 0.5,
  result: null, view: null,
  shell: 'powershell', lastAns: null, greetFile: null,
};

// ------------------------------------------------------------ how much ink each character really puts on screen
const inkCache = {};
function measureInks(chars) {
  if (inkCache[chars]) return inkCache[chars];
  const c = document.createElement('canvas');
  c.width = 24; c.height = 48;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.font = `40px ${MONO}`;
  g.textBaseline = 'top';
  g.fillStyle = '#fff';
  const inks = {};
  for (const ch of new Set(chars)) {
    g.clearRect(0, 0, 24, 48);
    g.fillText(ch, 0, 2);
    const d = g.getImageData(0, 0, 24, 48).data;
    let s = 0;
    for (let i = 3; i < d.length; i += 4) s += d[i];
    inks[ch] = s / (255 * 24 * 48);
  }
  return (inkCache[chars] = inks);
}

let charRatio = 0.55; // character width / font size, measured below
function measureRatio() {
  const s = document.createElement('span');
  s.style.cssText = `position:absolute;visibility:hidden;white-space:pre;font:100px ${MONO}`;
  s.textContent = 'M'.repeat(50);
  document.body.append(s);
  // Divide by the size the browser actually used: phone in-app browsers can zoom text for accessibility.
  const used = parseFloat(getComputedStyle(s).fontSize) || 100;
  charRatio = s.getBoundingClientRect().width / (50 * used) || 0.55;
  s.remove();
}

// ------------------------------------------------------------ demo picture, drawn here so the page works offline
function makeDemo() {
  const W = 960, H = 720;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  const sky = g.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#070b1f'); sky.addColorStop(0.55, '#1b2a5a'); sky.addColorStop(1, '#0c1024');
  g.fillStyle = sky; g.fillRect(0, 0, W, H);
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 260; i++) {
    g.fillStyle = `rgba(255,255,240,${0.4 + rnd() * 0.6})`;
    g.beginPath(); g.arc(rnd() * W, rnd() * H * 0.75, rnd() * 1.6 + 0.3, 0, 7); g.fill();
  }
  const mx = 560, my = 300, mr = 170;
  const glow = g.createRadialGradient(mx, my, mr * 0.8, mx, my, mr * 2.6);
  glow.addColorStop(0, 'rgba(210,220,255,0.35)'); glow.addColorStop(1, 'rgba(210,220,255,0)');
  g.fillStyle = glow; g.fillRect(0, 0, W, H);
  const disc = g.createRadialGradient(mx - 50, my - 60, 20, mx, my, mr);
  disc.addColorStop(0, '#fffdf2'); disc.addColorStop(0.7, '#ece4cf'); disc.addColorStop(1, '#c9bfa8');
  g.fillStyle = disc; g.beginPath(); g.arc(mx, my, mr, 0, 7); g.fill();
  g.save(); g.beginPath(); g.arc(mx, my, mr, 0, 7); g.clip();
  for (const [dx, dy, r] of [[-60, -40, 55], [40, -70, 35], [60, 30, 60], [-20, 60, 40], [-90, 40, 28], [100, -10, 22]]) {
    const m = g.createRadialGradient(mx + dx, my + dy, r * 0.2, mx + dx, my + dy, r);
    m.addColorStop(0, 'rgba(120,110,95,0.55)'); m.addColorStop(1, 'rgba(120,110,95,0)');
    g.fillStyle = m; g.beginPath(); g.arc(mx + dx, my + dy, r, 0, 7); g.fill();
  }
  const shade = g.createLinearGradient(mx - mr, my + mr, mx + mr * 0.3, my - mr * 0.3);
  shade.addColorStop(0, 'rgba(10,15,40,0.55)'); shade.addColorStop(0.5, 'rgba(10,15,40,0)');
  g.fillStyle = shade; g.fillRect(mx - mr, my - mr, mr * 2, mr * 2);
  g.restore();
  g.save(); g.filter = 'blur(18px)';
  for (const [x, y, rx, ry, col] of [[300, 430, 260, 60, 'rgba(70,90,150,0.85)'], [720, 470, 300, 70, 'rgba(55,70,125,0.9)'],
    [520, 410, 180, 40, 'rgba(150,165,215,0.55)'], [150, 250, 200, 40, 'rgba(60,75,130,0.6)']]) {
    g.fillStyle = col; g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, 7); g.fill();
  }
  g.restore();
  g.fillStyle = '#05070f';
  g.beginPath(); g.moveTo(0, H); g.lineTo(0, 560);
  g.bezierCurveTo(200, 500, 330, 600, 520, 575); g.bezierCurveTo(700, 550, 820, 610, 960, 560);
  g.lineTo(W, H); g.closePath(); g.fill();
  g.strokeStyle = '#05070f'; g.lineWidth = 7;
  g.beginPath(); g.moveTo(180, 540); g.lineTo(185, 450); g.stroke();
  g.beginPath(); g.ellipse(186, 430, 46, 40, 0, 0, 7); g.fill();
  return c;
}

// ------------------------------------------------------------ picture in
function useSource(src, w, h, label, slug) {
  const s = Math.min(1, MAX_SIDE / Math.max(w, h));
  if (s < 1) {
    const c = document.createElement('canvas');
    c.width = Math.round(w * s); c.height = Math.round(h * s);
    const g = c.getContext('2d');
    g.imageSmoothingQuality = 'high';
    g.drawImage(src, 0, 0, c.width, c.height);
    src = c; w = c.width; h = c.height;
  }
  Object.assign(state, { source: src, sw: w, sh: h, label, slug, cx: 0.5, cy: 0.5 });
  setZoom(1.25); // starts a little in, so the box can move every way
  $('picture-name').textContent = label;
  schedule();
}

async function loadFile(file) {
  if (!file || !file.type.startsWith('image/')) { say('That file is not a picture.'); return; }
  try {
    const bmp = await createImageBitmap(file);
    const base = file.name.replace(/\.[^.]+$/, '');
    useSource(bmp, bmp.width, bmp.height, file.name, base);
    say(`Loaded ${file.name}. Drag the crop box to frame the face.`);
  } catch {
    say('Could not read that picture. Try a PNG or JPG.');
  }
}

// ------------------------------------------------------------ crop: drag inside to move, drag a corner to resize,
// click outside to jump there, scroll to zoom
const ZOOM_MAX = 8;
const HANDLE = 14; // how close (px) to a corner counts as grabbing it

function baseSize() {
  const { sw, sh } = state;
  const a = state.aspect === 'original' ? sw / sh : state.aspect;
  let w = sw, h = sw / a;
  if (h > sh) { h = sh; w = sh * a; }
  return { w, h, a };
}

function cropRect() {
  const { sw, sh } = state;
  const b = baseSize();
  const w = b.w / state.zoom, h = b.h / state.zoom;
  const x = clamp(state.cx * sw - w / 2, 0, sw - w);
  const y = clamp(state.cy * sh - h / 2, 0, sh - h);
  state.cx = (x + w / 2) / sw; state.cy = (y + h / 2) / sh;
  return { x, y, w, h };
}

function setZoom(z) {
  state.zoom = clamp(z, 1, ZOOM_MAX);
  $('zoom').value = state.zoom;
  $('zoom-out').textContent = `${state.zoom.toFixed(1)}×`;
}

function drawCrop() {
  const cv = $('crop');
  const dpr = window.devicePixelRatio || 1;
  const cssW = cv.clientWidth || 320, cssH = cssW * 10 / 16;
  if (cv.width !== Math.round(cssW * dpr)) { cv.width = Math.round(cssW * dpr); cv.height = Math.round(cssH * dpr); }
  const g = cv.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, cssW, cssH);
  const s = Math.min(cssW / state.sw, cssH / state.sh);
  const ox = (cssW - state.sw * s) / 2, oy = (cssH - state.sh * s) / 2;
  g.drawImage(state.source, ox, oy, state.sw * s, state.sh * s);
  const r = cropRect();
  const box = { x: ox + r.x * s, y: oy + r.y * s, w: r.w * s, h: r.h * s };
  g.fillStyle = 'rgba(15,17,21,0.62)';
  g.beginPath(); g.rect(0, 0, cssW, cssH); g.rect(box.x, box.y, box.w, box.h); g.fill('evenodd');
  g.strokeStyle = '#3ff3ff'; g.lineWidth = 2;
  g.strokeRect(box.x, box.y, box.w, box.h);
  g.fillStyle = '#3ff3ff';
  for (const [hx, hy] of corners(box)) g.fillRect(hx - 5, hy - 5, 10, 10);
  state.view = { s, ox, oy, box };
}

function corners(b) {
  return [[b.x, b.y], [b.x + b.w, b.y], [b.x, b.y + b.h], [b.x + b.w, b.y + b.h]];
}

function wireCropDrag() {
  const cv = $('crop');
  let drag = null;
  const local = (e) => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const toImage = ([x, y]) => [(x - state.view.ox) / state.view.s, (y - state.view.oy) / state.view.s];
  const hit = (p) => {
    const b = state.view && state.view.box;
    if (!b) return { mode: null };
    const i = corners(b).findIndex(([hx, hy]) => Math.abs(p[0] - hx) <= HANDLE && Math.abs(p[1] - hy) <= HANDLE);
    if (i >= 0) return { mode: 'resize', corner: i };
    if (p[0] >= b.x && p[0] <= b.x + b.w && p[1] >= b.y && p[1] <= b.y + b.h) return { mode: 'move' };
    return { mode: 'jump' };
  };

  cv.addEventListener('pointerdown', (e) => {
    if (!state.view) return;
    const p = local(e);
    const h = hit(p);
    try { cv.setPointerCapture(e.pointerId); } catch { /* not every pointer can be captured */ }
    if (h.mode === 'resize') {
      const r = cropRect();
      const opposite = [[r.x + r.w, r.y + r.h], [r.x, r.y + r.h], [r.x + r.w, r.y], [r.x, r.y]][h.corner];
      drag = { mode: 'resize', anchor: opposite };
    } else {
      if (h.mode === 'jump') {
        const [ix, iy] = toImage(p);
        state.cx = ix / state.sw; state.cy = iy / state.sh;
        schedule();
      }
      drag = { mode: 'move', last: p };
    }
    cv.style.cursor = drag.mode === 'move' ? 'grabbing' : cv.style.cursor;
    e.preventDefault();
  });

  cv.addEventListener('pointermove', (e) => {
    if (!state.view) return;
    const p = local(e);
    if (!drag) {
      const h = hit(p);
      cv.style.cursor = h.mode === 'resize' ? (h.corner === 0 || h.corner === 3 ? 'nwse-resize' : 'nesw-resize')
        : h.mode === 'move' ? 'grab' : 'crosshair';
      return;
    }
    if (drag.mode === 'move') {
      state.cx += (p[0] - drag.last[0]) / (state.view.s * state.sw);
      state.cy += (p[1] - drag.last[1]) / (state.view.s * state.sh);
      drag.last = p;
    } else {
      const [px, py] = toImage(p);
      const [ax, ay] = drag.anchor;
      const b = baseSize();
      const want = Math.max(Math.abs(px - ax), Math.abs(py - ay) * b.a);
      const w = clamp(want, b.w / ZOOM_MAX, b.w);
      setZoom(b.w / w);
      const h = w / b.a;
      const cx = ax + (px >= ax ? w / 2 : -w / 2);
      const cy = ay + (py >= ay ? h / 2 : -h / 2);
      state.cx = cx / state.sw; state.cy = cy / state.sh;
    }
    schedule();
  });

  const end = () => { drag = null; cv.style.cursor = ''; };
  cv.addEventListener('pointerup', end);
  cv.addEventListener('pointercancel', end);
  cv.addEventListener('wheel', (e) => {
    e.preventDefault();
    setZoom(state.zoom * (e.deltaY < 0 ? 1.08 : 1 / 1.08));
    schedule();
  }, { passive: false });
}

// ------------------------------------------------------------ convert
const work = document.createElement('canvas');
const wg = work.getContext('2d', { willReadFrequently: true });

function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

// Name gradient from the picture: its two most used colors (near-black left out, colorful ones count a bit more),
// each washed with white so the letters stay light and readable on the dark screen.
const WHITE_WASH = 0.4; // 0 = the picture's color as is, 1 = pure white
function nameColors(data) {
  const bins = new Map();
  for (let i = 0; i < data.length; i += 16) { // every 4th pixel is plenty
    const r = data[i], g = data[i + 1], b = data[i + 2];
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    if (max < 28) continue; // shadows and black background
    const sat = max ? (max - min) / max : 0;
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    const bin = bins.get(key) || { w: 0, r: 0, g: 0, b: 0 };
    const w = 0.35 + sat;
    bin.w += w; bin.r += r * w; bin.g += g * w; bin.b += b * w;
    bins.set(key, bin);
  }
  const ranked = [...bins.values()].sort((p, q) => q.w - p.w).map((p) => [p.r / p.w, p.g / p.w, p.b / p.w]);
  if (!ranked.length) return ['#f6ecd0', '#8cbaff'];
  const a = ranked[0];
  const far = (c) => Math.hypot(c[0] - a[0], c[1] - a[1], c[2] - a[2]) > 70;
  const b = ranked.find(far) || a.map((v) => v * 0.7); // one-color picture: a deeper shade of it
  const wash = (c) => `#${c.map((v) => Math.round(v + (255 - v) * WHITE_WASH).toString(16).padStart(2, '0')).join('')}`;
  return [wash(a), wash(b)];
}

function readOpts() {
  return {
    ...DEFAULTS,
    cols: +$('cols').value,
    clip: +$('clip').value,
    contrast: +$('contrast').value,
    gamma: +$('gamma').value,
    sharpen: +$('sharpen').value,
    charset: $('charset').value,
    color: $('color').checked,
    saturation: +$('saturation').value,
    brightness: +$('brightness').value,
  };
}

let pending = false;
function schedule() {
  if (pending) return;
  pending = true;
  const run = () => { if (!pending) return; pending = false; render(); };
  requestAnimationFrame(run);
  setTimeout(run, 120); // background tabs pause animation frames; still draw
}

function render() {
  if (!state.source) return;
  drawCrop();
  const r = cropRect();
  const o = readOpts();
  const cols = o.cols, rows = rowsFor(r.w, r.h, cols, o.aspect);
  work.width = cols * 8; work.height = rows * 16;
  wg.imageSmoothingEnabled = true;
  wg.imageSmoothingQuality = 'high';
  wg.drawImage(state.source, r.x, r.y, r.w, r.h, 0, 0, work.width, work.height);
  const { data } = wg.getImageData(0, 0, work.width, work.height);
  if ($('auto-colors').checked) [$('color-a').value, $('color-b').value] = nameColors(data);
  const chars = CHARSETS[o.charset].chars;
  const ramp = buildRamp(measureInks(chars), Math.min(14, [...chars].length));
  const art = portrait(data, work.width, work.height, cols, rows, ramp, o);
  const name = blockName($('name').value, {
    dots: $('dots').checked, colorA: hexToRgb($('color-a').value), colorB: hexToRgb($('color-b').value),
  });
  const res = compose(art, name, $('layout').value);
  if (!o.color) res.colors = null;
  state.result = res;
  paint(res);
}

function esc(ch) {
  return ch === '<' ? '&lt;' : ch === '>' ? '&gt;' : ch === '&' ? '&amp;' : ch;
}

function paint({ lines, colors }) {
  let html = '';
  lines.forEach((line, r) => {
    let cur, open = false;
    for (let c = 0; c < line.length; c++) {
      const ch = line[c];
      const col = colors && colors[r] ? colors[r][c] : null;
      const key = col ? col.join(',') : '';
      if (ch !== ' ' && key !== cur) {
        if (open) html += '</span>';
        html += col ? `<span style="color:rgb(${key})">` : '<span>';
        open = true; cur = key;
      }
      html += esc(ch);
    }
    if (open) html += '</span>';
    html += '\n';
  });
  $('art').innerHTML = html;
  const w = widthOf(lines);
  $('size').textContent = `${w} × ${lines.length} characters`;
  $('fit').textContent = `needs a terminal ${w}+ wide`;
  fit();
}

// The art is drawn at a fixed, readable size and then scaled to fit with a transform. Phones refuse very small
// fonts (minimum font size, text zoom, font boosting), which used to squash the cells; a transform has no limit,
// and the unitless line height keeps every cell 1:2 whatever size the browser really uses.
const ART_FS = 12;
function fit() {
  const res = state.result;
  if (!res) return;
  const scr = $('screen'), art = $('art');
  art.style.fontSize = `${ART_FS}px`;
  art.style.lineHeight = String(2 * charRatio);
  art.style.transform = 'none';
  const pad = scr.clientWidth < 480 ? 8 : 20;
  const w = scr.clientWidth - pad, h = scr.clientHeight - pad;
  const aw = art.offsetWidth || 1, ah = art.offsetHeight || 1;
  const scale = Math.min(w / aw, h / ah, 16 / ART_FS);
  art.style.transform = `translate(-50%, -50%) scale(${scale})`;
}

// ------------------------------------------------------------ out
function stamp() {
  const d = new Date(), p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}
function slugify(s) {
  return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'banner';
}
function baseName() {
  const slug = slugify($('name').value || state.slug);
  return `${slug === 'rscii' ? 'rscii' : `rscii-${slug}`}-${stamp()}`;
}
function download(blob, file) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = file;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
function say(text) {
  $('status').textContent = text;
}

function savePng() {
  const { lines, colors } = state.result;
  const fs = 16, cw = fs * charRatio, lh = 2 * cw, pad = 24;
  const c = document.createElement('canvas');
  c.width = Math.ceil(widthOf(lines) * cw + pad * 2);
  c.height = Math.ceil(lines.length * lh + pad * 2);
  const g = c.getContext('2d');
  g.fillStyle = '#0f1115'; g.fillRect(0, 0, c.width, c.height);
  g.font = `${fs}px ${MONO}`;
  g.textBaseline = 'top';
  lines.forEach((line, r) => {
    for (let i = 0; i < line.length; i++) {
      if (line[i] === ' ') continue;
      const col = colors && colors[r] ? colors[r][i] : null;
      g.fillStyle = col ? `rgb(${col.join(',')})` : '#d6dcd6';
      g.fillText(line[i], pad + i * cw, pad + r * lh + (lh - fs) / 2);
    }
  });
  const file = `${baseName()}.png`;
  c.toBlob((b) => { download(b, file); say(`Saved ${file} to your downloads.`); }, 'image/png');
}

// Screen saver: the art centered on a picture the shape of this screen, at least 4K, saved as the best-quality .jpg.
function screenSize() {
  const dpr = window.devicePixelRatio || 1;
  let w = Math.round(screen.width * dpr), h = Math.round(screen.height * dpr);
  if (w < h) [w, h] = [h, w]; // screen savers run landscape
  const up = Math.max(1, 3840 / w); // never smaller than 4K across
  w = Math.round(w * up); h = Math.round(h * up);
  const down = Math.min(1, 8192 / w); // browsers refuse giant canvases
  const snap = (n, step) => Math.round((n * down) / step) * step; // 3842 × 2160 (scaled screens) → 3840 × 2160
  return [snap(w, 16), snap(h, 8)];
}

// Blank rows and columns around the art are cut off first, so the art itself touches the top and bottom.
function trimmed({ lines, colors }) {
  const used = (s) => /\S/.test(s);
  let top = lines.findIndex(used);
  if (top < 0) return { lines: [' '], colors: null };
  let bottom = lines.length - 1;
  while (!used(lines[bottom])) bottom--;
  const rowsIn = lines.slice(top, bottom + 1);
  const left = Math.min(...rowsIn.filter(used).map((l) => l.search(/\S/)));
  const right = Math.max(...rowsIn.map((l) => l.replace(/\s+$/, '').length));
  return {
    lines: rowsIn.map((l) => l.slice(left, right)),
    colors: colors ? colors.slice(top, bottom + 1).map((c) => (c ? c.slice(left, right) : c)) : null,
  };
}

function screensaverCanvas() {
  const { lines, colors } = trimmed(state.result);
  const [W, H] = screenSize();
  const cols = widthOf(lines) || 1, rows = lines.length || 1;
  // Top to bottom, centered side to side. Only art wider than the screen is shrunk, so nothing is cut off.
  const fs = Math.min(H / (rows * 2 * charRatio), W / (cols * charRatio));
  const cw = fs * charRatio, lh = 2 * cw;
  const x0 = (W - cols * cw) / 2, y0 = (H - rows * lh) / 2;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = '#0f1115'; g.fillRect(0, 0, W, H);
  g.font = `${fs}px ${MONO}`;
  g.textBaseline = 'top';
  lines.forEach((line, r) => {
    for (let i = 0; i < line.length; i++) {
      if (line[i] === ' ') continue;
      const col = colors && colors[r] ? colors[r][i] : null;
      g.fillStyle = col ? `rgb(${col.join(',')})` : '#d6dcd6';
      g.fillText(line[i], x0 + i * cw, y0 + r * lh + (lh - fs) / 2);
    }
  });
  return c;
}

// The picture's own file name with rscii- in front: moon.png → rscii-moon.jpg. Nothing to type.
function screensaverName() {
  const own = String(state.slug || 'picture').replace(/[<>:"/\\|?*\u0000-\u001f]/g, '').trim() || 'picture';
  return `rscii-${own}`;
}

// The folder you pick once is kept in this browser (IndexedDB), so later saves go straight into it, no save box.
const FOLDER_DB = 'rscii-screensaver-folder';
function folderStore(mode, fn) {
  return new Promise((ok, fail) => {
    const open = indexedDB.open(FOLDER_DB, 1);
    open.onupgradeneeded = () => open.result.createObjectStore('folder');
    open.onerror = () => fail(open.error);
    open.onsuccess = () => {
      try {
        const tx = open.result.transaction('folder', mode);
        const req = fn(tx.objectStore('folder'));
        tx.oncomplete = () => { open.result.close(); ok(req && req.result); };
        tx.onerror = () => { open.result.close(); fail(tx.error); };
      } catch (err) { open.result.close(); fail(err); } // e.g. a folder this browser cannot keep
    };
  });
}
const loadFolder = () => folderStore('readonly', (s) => s.get('dir')).catch(() => null);
const keepFolder = (dir) => folderStore('readwrite', (s) => s.put(dir, 'dir')).catch(() => null);

async function pickFolder() {
  const dir = await window.showDirectoryPicker({ id: 'rscii-screensavers', mode: 'readwrite', startIn: 'pictures' });
  await keepFolder(dir);
  return dir;
}

async function freeName(dir, base) {
  for (let n = 1; ; n++) {
    const name = n === 1 ? `${base}.jpg` : `${base}-${n}.jpg`;
    try { await dir.getFileHandle(name); } catch { return name; } // not there yet: use it
  }
}

async function saveJpg(e) {
  const c = screensaverCanvas();
  const base = screensaverName();
  const size = `${c.width} × ${c.height}`;
  if (window.showDirectoryPicker) {
    try {
      // Folder first, while the click still counts: browsers refuse folder boxes that open late.
      let dir = e && e.shiftKey ? null : await loadFolder();
      if (dir && (await dir.requestPermission({ mode: 'readwrite' })) !== 'granted') dir = null;
      if (!dir) dir = await pickFolder();
      const name = await freeName(dir, base);
      const blob = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 1));
      const out = await (await dir.getFileHandle(name, { create: true })).createWritable();
      await out.write(blob);
      await out.close();
      say(`Saved ${name} (${size}) in ${dir.name}. Shift-click the button to pick another folder.`);
      return;
    } catch (err) {
      if (err && err.name === 'AbortError') { say('Not saved.'); return; }
    }
  }
  // Brave, Firefox, Safari: a normal download, started right inside the click so the browser lets it through.
  download(jpegNow(c), `${base}.jpg`);
  say(`Saved ${base}.jpg (${size}) to your downloads folder.`);
}

function jpegNow(c) { // same as toBlob, but without waiting
  const bin = atob(c.toDataURL('image/jpeg', 1).split(',')[1]);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: 'image/jpeg' });
}

// ------------------------------------------------------------ terminal greeting: numbered steps for each computer
function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

function codeBox(text) {
  const wrap = el('div', 'codebox');
  const btn = el('button', 'copy-btn', 'Copy');
  btn.type = 'button';
  btn.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(text); btn.textContent = 'Copied ✓'; }
    catch { btn.textContent = 'Select it and copy'; }
    setTimeout(() => { btn.textContent = 'Copy'; }, 1800);
  });
  wrap.append(el('pre', 'code', text), btn);
  return wrap;
}

function step(title, ...parts) {
  const li = el('li');
  li.append(el('h3', null, title));
  for (const p of parts) li.append(typeof p === 'string' ? el('p', null, p) : p);
  return li;
}

function sentence(...parts) {
  const p = el('p');
  for (const part of parts) p.append(Array.isArray(part) ? el('code', null, part[0]) : part);
  return p;
}

function saveBanner(file) {
  download(new Blob([toAnsi(state.result.lines, state.result.colors)], { type: 'text/plain;charset=utf-8' }), file);
  state.lastAns = file;
  say(`Saved ${file} to your Downloads.`);
}

function showGreeting() {
  const file = state.greetFile;
  const setup = greetingSetup(file);
  const shell = state.shell;
  const width = widthOf(state.result.lines);
  const enter = shell === 'zsh' ? 'Return' : 'Enter';

  const saveRow = el('div', 'row');
  const saveBtn = el('button', 'neon', 'Save banner');
  saveBtn.type = 'button';
  const saved = el('span', 'saved', state.lastAns === file ? 'Saved ✓' : '');
  saveBtn.addEventListener('click', () => { saveBanner(file); saved.textContent = 'Saved ✓'; });
  saveRow.append(saveBtn, saved);
  const steps = [step('Save your banner', saveRow,
    sentence('It goes into your ', el('b', null, 'Downloads'), ' folder as ', [file], '. If your browser asks where to save it, pick Downloads and keep that name.'))];

  if (shell === 'powershell') {
    steps.push(step('Open PowerShell', 'Click Start, type PowerShell, and open Windows PowerShell.'));
    steps.push(step(`Paste this, then press ${enter}`, codeBox(setup.powershell),
      'It moves the banner into a folder called rscii-banners in your user folder and adds the greeting to your PowerShell profile. Pasting it again will not add it twice.'));
    steps.push(step('Check that Windows lets it run',
      `Paste this and press ${enter}:`, codeBox(setup.policy.check),
      'If it says RemoteSigned, Unrestricted or Bypass, you are done: skip to the next step.',
      `If it says Restricted (the Windows default), Windows blocks the greeting. To let scripts made on your own PC run, for your account only, paste this and press ${enter}:`,
      codeBox(setup.policy.allow),
      'That one is your call: it changes a Windows security setting for your account. Scripts downloaded from the internet still need a signature.'));
  } else if (shell === 'zsh') {
    steps.push(step('Open Terminal',
      'Press ⌘ Space, type Terminal and press Return. For color, use iTerm2, Ghostty or WezTerm: the Mac\'s own Terminal app cannot show 24-bit color.'));
    steps.push(step(`Paste this, then press ${enter}`, codeBox(setup.zsh),
      'It moves the banner into a hidden folder called .rscii-banners in your home folder and adds the greeting to ~/.zshrc. Pasting it again will not add it twice.'));
  } else {
    steps.push(step('Open your terminal', 'On most Linux desktops, press Ctrl Alt T.'));
    steps.push(step(`Paste this, then press ${enter}`, codeBox(setup.bash),
      'It moves the banner into a hidden folder called .rscii-banners in your home folder and adds the greeting to ~/.bashrc. Pasting it again will not add it twice.'));
  }
  steps.push(step('Open a new window',
    `Your banner shows at the top. It needs a window at least ${width} characters wide: if it does not show, make the window wider or the text smaller. Want more than one? Save another banner and paste step 3 again: each new window picks one at random.`));
  $('howto').replaceChildren(...steps);
  document.querySelectorAll('.tabs [role=tab]').forEach((t) => t.setAttribute('aria-selected', String(t.dataset.shell === shell)));
}

function guessShell() {
  const ua = navigator.userAgent;
  if (/Mac|iPhone|iPad/.test(ua)) return 'zsh';
  if (/Linux/.test(ua) && !/Android/.test(ua)) return 'bash';
  return 'powershell';
}

// ------------------------------------------------------------ wiring
function wire() {
  const charset = $('charset');
  for (const [key, { label }] of Object.entries(CHARSETS)) charset.add(new Option(label, key, key === DEFAULTS.charset, key === DEFAULTS.charset));

  const outs = { cols: (v) => v, clip: (v) => (+v ? (+v).toFixed(2).replace(/0$/, '') : 'off'), contrast: (v) => (+v).toFixed(2),
    gamma: (v) => (+v).toFixed(2), sharpen: (v) => (+v).toFixed(1), saturation: (v) => (+v).toFixed(1), brightness: (v) => (+v).toFixed(2) };
  for (const [id, fmt] of Object.entries(outs)) {
    $(id).addEventListener('input', (e) => { $(`${id}-out`).textContent = fmt(e.target.value); schedule(); });
  }
  for (const id of ['charset', 'color', 'name', 'layout', 'dots', 'color-a', 'color-b', 'auto-colors']) $(id).addEventListener('input', schedule);
  // Picking a color by hand turns the picture colors off, so your pick stays.
  for (const id of ['color-a', 'color-b']) $(id).addEventListener('input', () => { $('auto-colors').checked = false; });
  $('aspect').addEventListener('input', (e) => { state.aspect = e.target.value === 'original' ? 'original' : +e.target.value; schedule(); });
  $('zoom').addEventListener('input', (e) => { setZoom(+e.target.value); schedule(); });
  wireCropDrag();

  $('file').addEventListener('change', (e) => loadFile(e.target.files[0]));
  const drop = $('drop');
  ['dragenter', 'dragover'].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.add('over'); }));
  ['dragleave', 'drop'].forEach((t) => drop.addEventListener(t, () => drop.classList.remove('over')));
  drop.addEventListener('drop', (e) => { e.preventDefault(); loadFile(e.dataTransfer.files[0]); });
  window.addEventListener('dragover', (e) => e.preventDefault());
  window.addEventListener('drop', (e) => { e.preventDefault(); if (e.dataTransfer.files[0]) loadFile(e.dataTransfer.files[0]); });
  window.addEventListener('paste', (e) => {
    const item = [...(e.clipboardData?.items || [])].find((i) => i.type.startsWith('image/'));
    if (item) loadFile(item.getAsFile());
  });
  $('demo').addEventListener('click', () => { const d = makeDemo(); useSource(d, d.width, d.height, 'Demo: moonlit sky', 'demo'); });

  $('copy').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(toText(state.result.lines)); say('Copied the plain text.'); }
    catch { say('Your browser blocked copying. Use Plain .txt instead.'); }
  });
  $('save-txt').addEventListener('click', () => {
    const file = `${baseName()}.txt`;
    download(new Blob([toText(state.result.lines)], { type: 'text/plain;charset=utf-8' }), file);
    say(`Saved ${file} to your downloads.`);
  });
  $('save-ans').addEventListener('click', () => {
    const file = `${baseName()}.ans`;
    download(new Blob([toAnsi(state.result.lines, state.result.colors)], { type: 'text/plain;charset=utf-8' }), file);
    state.lastAns = file;
    say(`Saved ${file}. Print it with "cat" (or Get-Content -Raw in PowerShell).`);
  });
  $('save-png').addEventListener('click', savePng);
  $('save-jpg').addEventListener('click', saveJpg);

  const dlg = $('greeting');
  $('greet').addEventListener('click', () => {
    state.greetFile = state.lastAns || `${baseName()}.ans`; // the name step 1 saves and step 3 moves
    showGreeting();
    dlg.showModal();
  });
  document.querySelectorAll('.tabs [role=tab]').forEach((t) => t.addEventListener('click', () => { state.shell = t.dataset.shell; showGreeting(); }));

  new ResizeObserver(fit).observe($('screen'));
  new ResizeObserver(() => { if (state.source) drawCrop(); }).observe($('crop'));
}

measureRatio();
state.shell = guessShell();
wire();
const demo = makeDemo();
useSource(demo, demo.width, demo.height, 'Demo: moonlit sky', 'demo');
