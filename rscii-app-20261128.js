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
  shell: 'powershell', lastAns: null,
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
  charRatio = s.getBoundingClientRect().width / 5000 || 0.55;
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
  Object.assign(state, { source: src, sw: w, sh: h, label, slug, zoom: 1, cx: 0.5, cy: 0.5 });
  $('zoom').value = 1;
  $('zoom-out').textContent = '1.0×';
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

// ------------------------------------------------------------ crop
function cropRect() {
  const { sw, sh } = state;
  const a = state.aspect === 'original' ? sw / sh : state.aspect;
  let w = sw, h = sw / a;
  if (h > sh) { h = sh; w = sh * a; }
  w /= state.zoom; h /= state.zoom;
  const x = clamp(state.cx * sw - w / 2, 0, sw - w);
  const y = clamp(state.cy * sh - h / 2, 0, sh - h);
  state.cx = (x + w / 2) / sw; state.cy = (y + h / 2) / sh;
  return { x, y, w, h };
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
  g.fillStyle = 'rgba(15,17,21,0.62)';
  g.beginPath(); g.rect(0, 0, cssW, cssH); g.rect(ox + r.x * s, oy + r.y * s, r.w * s, r.h * s); g.fill('evenodd');
  g.strokeStyle = '#3ff3ff'; g.lineWidth = 2;
  g.strokeRect(ox + r.x * s, oy + r.y * s, r.w * s, r.h * s);
  state.view = { s };
}

function wireCropDrag() {
  const cv = $('crop');
  let last = null;
  cv.addEventListener('pointerdown', (e) => { last = [e.clientX, e.clientY]; cv.setPointerCapture(e.pointerId); });
  cv.addEventListener('pointermove', (e) => {
    if (!last || !state.view) return;
    const [lx, ly] = last;
    last = [e.clientX, e.clientY];
    state.cx += (e.clientX - lx) / (state.view.s * state.sw);
    state.cy += (e.clientY - ly) / (state.view.s * state.sh);
    schedule();
  });
  const end = () => { last = null; };
  cv.addEventListener('pointerup', end);
  cv.addEventListener('pointercancel', end);
  cv.addEventListener('wheel', (e) => {
    e.preventDefault();
    state.zoom = clamp(state.zoom * (e.deltaY < 0 ? 1.08 : 1 / 1.08), 1, 4);
    $('zoom').value = state.zoom;
    $('zoom-out').textContent = `${state.zoom.toFixed(1)}×`;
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

function fit() {
  const res = state.result;
  if (!res) return;
  const scr = $('screen');
  const w = scr.clientWidth - 20, h = scr.clientHeight - 20;
  const cols = widthOf(res.lines) || 1, rows = res.lines.length || 1;
  const fs = clamp(Math.min(w / (cols * charRatio), h / (rows * 2 * charRatio)), 2, 16);
  const art = $('art');
  art.style.fontSize = `${fs}px`;
  art.style.lineHeight = `${2 * charRatio * fs}px`; // cells twice as tall as wide, like a terminal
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
  return `rscii-${slugify($('name').value || state.slug)}-${stamp()}`;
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

const NOTES = {
  powershell: 'If the last line says <code>Restricted</code>, Windows blocks every profile script, so the greeting cannot run. Allowing your own scripts is your call: <code>Set-ExecutionPolicy -Scope CurrentUser RemoteSigned</code> does it for your account only.',
  zsh: 'macOS Terminal cannot show 24-bit color, so the .ans looks odd there. Use iTerm2 (or Ghostty, WezTerm), or download the plain .txt and change <code>.ans</code> to <code>.txt</code> in these lines.',
  bash: 'Most Linux terminals show 24-bit color. If yours does not, download the plain .txt and change <code>.ans</code> to <code>.txt</code> in these lines.',
};

function showGreeting() {
  const file = state.lastAns || `${baseName()}.ans`;
  const code = greetingSetup(file)[state.shell];
  $('greet-code').textContent = code;
  $('greet-file').textContent = state.lastAns ? `Uses ${file}` : 'Download the Color .ans first; these lines use its name.';
  $('greet-note').innerHTML = NOTES[state.shell];
  document.querySelectorAll('.tabs [role=tab]').forEach((t) => t.setAttribute('aria-selected', String(t.dataset.shell === state.shell)));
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
  for (const id of ['charset', 'color', 'name', 'layout', 'dots', 'color-a', 'color-b']) $(id).addEventListener('input', schedule);
  $('aspect').addEventListener('input', (e) => { state.aspect = e.target.value === 'original' ? 'original' : +e.target.value; schedule(); });
  $('zoom').addEventListener('input', (e) => { state.zoom = +e.target.value; $('zoom-out').textContent = `${state.zoom.toFixed(1)}×`; schedule(); });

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

  const dlg = $('greeting');
  $('greet').addEventListener('click', () => { showGreeting(); dlg.showModal(); });
  document.querySelectorAll('.tabs [role=tab]').forEach((t) => t.addEventListener('click', () => { state.shell = t.dataset.shell; showGreeting(); }));
  $('copy-greet').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText($('greet-code').textContent); $('greet-file').textContent = 'Copied. Paste it into your terminal.'; }
    catch { $('greet-file').textContent = 'Copy blocked: select the lines and copy them yourself.'; }
  });

  new ResizeObserver(fit).observe($('screen'));
  new ResizeObserver(() => { if (state.source) drawCrop(); }).observe($('crop'));
}

measureRatio();
wire();
const demo = makeDemo();
useSource(demo, demo.width, demo.height, 'Demo: moonlit sky', 'demo');
