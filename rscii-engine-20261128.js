// rscii engine: turns a picture into realistic ASCII art. By Astra.
// Pure functions on arrays, so the same code runs in the browser and in Node tests.
// Pipeline: crop -> luminance -> local contrast (CLAHE) -> light sharpen -> one value per character cell
// -> contrast stretch -> nearest level on an ink-measured character ramp. Color: photo color per cell,
// lifted like the shading, then saturated and kept bright (density already carries light and dark).

export const CHARSETS = {
  punctuation: { label: 'Punctuation only', chars: " .`',:;~-=+*!%#&@" },
  classic: { label: 'Classic', chars: ' .:-=+*#%@' },
  detailed: { label: 'Detailed (letters too)', chars: " .'`^\",:;Il!i><~+_-?][}{1)(|\\/tfjrxnuvczXYUJCLQ0OZmwqpdbkhao*#MW&8%B@$" },
  blocks: { label: 'Blocks', chars: ' ░▒▓█' },
};

export const DEFAULTS = {
  cols: 76,          // characters across the portrait
  aspect: 0.5,       // terminal cells are about twice as tall as wide
  clip: 2.5,         // CLAHE clip limit (0 = off): lifts faces out of shadow
  tiles: 6,          // CLAHE tiles per side
  sharpen: 1.4,      // unsharp amount
  contrast: 1.15,
  gamma: 1.0,
  levels: 10,        // ramp steps
  charset: 'punctuation',
  color: true,
  saturation: 2.3,
  brightness: 0.7,   // lowest color value; characters stay bright, density shows dark
};

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/** Rows for a crop of w x h at `cols` characters. */
export function rowsFor(w, h, cols, aspect = DEFAULTS.aspect) {
  return Math.max(1, Math.round((h / w) * cols * aspect));
}

/** Pick `levels` characters evenly spread by measured ink (inks: {char: 0..1}). Returns {chars, inks} light to dense. */
export function buildRamp(inks, levels = DEFAULTS.levels) {
  const entries = Object.entries(inks);
  const max = Math.max(...entries.map(([, v]) => v)) || 1;
  const norm = entries.map(([c, v]) => [c, v / max]);
  const picked = [];
  for (let k = 0; k < levels; k++) {
    const t = levels === 1 ? 1 : k / (levels - 1);
    let best = null;
    for (const [c, v] of norm) {
      if (picked.some((p) => p[0] === c)) continue;
      if (!best || Math.abs(v - t) < Math.abs(best[1] - t)) best = [c, v];
    }
    if (best) picked.push(best);
  }
  picked.sort((a, b) => a[1] - b[1]);
  return { chars: picked.map((p) => p[0]), inks: picked.map((p) => p[1]) };
}

/** Rec. 709 luminance, 0..1, from RGBA bytes. */
export function lumaFromRGBA(data, w, h) {
  const out = new Float32Array(w * h);
  for (let i = 0, p = 0; i < out.length; i++, p += 4) {
    out[i] = (0.2126 * data[p] + 0.7152 * data[p + 1] + 0.0722 * data[p + 2]) / 255;
  }
  return out;
}

/** Contrast-limited adaptive histogram equalization on a 0..1 luminance image. */
export function clahe(lum, w, h, clip = DEFAULTS.clip, tiles = DEFAULTS.tiles) {
  if (!clip || clip <= 0) return Float32Array.from(lum);
  const tx = Math.max(1, Math.round(tiles));
  const ty = tx;
  const bins = 256;
  const luts = [];
  for (let j = 0; j < ty; j++) {
    for (let i = 0; i < tx; i++) {
      const x0 = Math.floor((i * w) / tx), x1 = Math.max(x0 + 1, Math.floor(((i + 1) * w) / tx));
      const y0 = Math.floor((j * h) / ty), y1 = Math.max(y0 + 1, Math.floor(((j + 1) * h) / ty));
      const hist = new Float64Array(bins);
      let n = 0;
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          hist[Math.min(255, (lum[y * w + x] * 255) | 0)]++;
          n++;
        }
      }
      const limit = Math.max(1, (clip * n) / bins);
      let excess = 0;
      for (let b = 0; b < bins; b++) {
        if (hist[b] > limit) { excess += hist[b] - limit; hist[b] = limit; }
      }
      const add = excess / bins;
      const lut = new Float32Array(bins);
      let c = 0;
      for (let b = 0; b < bins; b++) { c += hist[b] + add; lut[b] = c / n; }
      luts.push(lut);
    }
  }
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const gy = ((y + 0.5) * ty) / h - 0.5;
    const jf = Math.floor(gy), fy = gy - jf;
    const j0 = clamp(jf, 0, ty - 1), j1 = clamp(jf + 1, 0, ty - 1);
    for (let x = 0; x < w; x++) {
      const gx = ((x + 0.5) * tx) / w - 0.5;
      const iff = Math.floor(gx), fx = gx - iff;
      const i0 = clamp(iff, 0, tx - 1), i1 = clamp(iff + 1, 0, tx - 1);
      const b = Math.min(255, (lum[y * w + x] * 255) | 0);
      const top = (1 - fx) * luts[j0 * tx + i0][b] + fx * luts[j0 * tx + i1][b];
      const bot = (1 - fx) * luts[j1 * tx + i0][b] + fx * luts[j1 * tx + i1][b];
      out[y * w + x] = (1 - fy) * top + fy * bot;
    }
  }
  return out;
}

function boxBlur(src, w, h, r) {
  const tmp = new Float32Array(w * h), out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    let acc = 0;
    for (let x = -r; x <= r; x++) acc += src[y * w + clamp(x, 0, w - 1)];
    for (let x = 0; x < w; x++) {
      tmp[y * w + x] = acc / (2 * r + 1);
      acc += src[y * w + clamp(x + r + 1, 0, w - 1)] - src[y * w + clamp(x - r, 0, w - 1)];
    }
  }
  for (let x = 0; x < w; x++) {
    let acc = 0;
    for (let y = -r; y <= r; y++) acc += tmp[clamp(y, 0, h - 1) * w + x];
    for (let y = 0; y < h; y++) {
      out[y * w + x] = acc / (2 * r + 1);
      acc += tmp[clamp(y + r + 1, 0, h - 1) * w + x] - tmp[clamp(y - r, 0, h - 1) * w + x];
    }
  }
  return out;
}

/** Unsharp mask: lum + amount * (lum - blur). */
export function unsharp(lum, w, h, amount = DEFAULTS.sharpen, radius = 3) {
  if (!amount) return Float32Array.from(lum);
  let blur = boxBlur(lum, w, h, radius);
  blur = boxBlur(blur, w, h, radius);
  const out = new Float32Array(w * h);
  for (let i = 0; i < out.length; i++) out[i] = clamp(lum[i] + amount * (lum[i] - blur[i]), 0, 1);
  return out;
}

/** Average a w x h image down to cols x rows cells. */
export function downsample(arr, w, h, cols, rows) {
  const out = new Float32Array(cols * rows);
  for (let r = 0; r < rows; r++) {
    const y0 = Math.floor((r * h) / rows), y1 = Math.max(y0 + 1, Math.floor(((r + 1) * h) / rows));
    for (let c = 0; c < cols; c++) {
      const x0 = Math.floor((c * w) / cols), x1 = Math.max(x0 + 1, Math.floor(((c + 1) * w) / cols));
      let s = 0, n = 0;
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { s += arr[y * w + x]; n++; }
      out[r * cols + c] = s / n;
    }
  }
  return out;
}

/** Average RGB per cell: returns Float32Array of cols*rows*3 (0..255). */
export function downsampleRGB(data, w, h, cols, rows) {
  const out = new Float32Array(cols * rows * 3);
  for (let r = 0; r < rows; r++) {
    const y0 = Math.floor((r * h) / rows), y1 = Math.max(y0 + 1, Math.floor(((r + 1) * h) / rows));
    for (let c = 0; c < cols; c++) {
      const x0 = Math.floor((c * w) / cols), x1 = Math.max(x0 + 1, Math.floor(((c + 1) * w) / cols));
      let R = 0, G = 0, B = 0, n = 0;
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const p = (y * w + x) * 4;
          R += data[p]; G += data[p + 1]; B += data[p + 2]; n++;
        }
      }
      const o = (r * cols + c) * 3;
      out[o] = R / n; out[o + 1] = G / n; out[o + 2] = B / n;
    }
  }
  return out;
}

function percentile(arr, p) {
  const s = Float32Array.from(arr).sort();
  return s[clamp(Math.round((p / 100) * (s.length - 1)), 0, s.length - 1)];
}

/** Stretch between the 1st and 99.5th percentile, then contrast around mid-grey, then gamma. */
export function tone(cells, contrast = DEFAULTS.contrast, gamma = DEFAULTS.gamma, lo = 1, hi = 99.5) {
  const p1 = percentile(cells, lo), p2 = percentile(cells, hi);
  const span = Math.max(1e-6, p2 - p1);
  const out = new Float32Array(cells.length);
  for (let i = 0; i < cells.length; i++) {
    let v = clamp((cells[i] - p1) / span, 0, 1);
    v = clamp((v - 0.5) * contrast + 0.5, 0, 1);
    out[i] = Math.pow(v, gamma);
  }
  return out;
}

/** Map each cell to the ramp level with the nearest ink. */
export function shade(cells, cols, rows, ramp) {
  const lines = [];
  for (let r = 0; r < rows; r++) {
    let line = '';
    for (let c = 0; c < cols; c++) {
      const v = cells[r * cols + c];
      let k = 0, best = Infinity;
      for (let i = 0; i < ramp.inks.length; i++) {
        const d = Math.abs(ramp.inks[i] - v);
        if (d < best) { best = d; k = i; }
      }
      line += ramp.chars[k];
    }
    lines.push(line);
  }
  return lines;
}

function rgbToHsv(r, g, b) {
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  let h = 0;
  if (d) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h /= 6;
    if (h < 0) h += 1;
  }
  return [h, max ? d / max : 0, max];
}

function hsvToRgb(h, s, v) {
  const i = Math.floor(h * 6), f = h * 6 - i;
  const p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  const m = [[v, t, p], [q, v, p], [p, v, t], [p, q, v], [t, p, v], [v, p, q]][((i % 6) + 6) % 6];
  return m.map((x) => Math.round(x * 255));
}

/** Per-cell colors: photo color lifted by the same contrast gain as the shading, then saturated and kept bright. */
export function cellColors(rgb, lumOrig, lumLift, saturation = DEFAULTS.saturation, brightness = DEFAULTS.brightness) {
  const n = lumOrig.length;
  const out = new Array(n);
  for (let i = 0; i < n; i++) {
    const gain = clamp(lumLift[i] / Math.max(0.02, lumOrig[i]), 0, 4);
    const r = clamp((rgb[i * 3] * gain) / 255, 0, 1);
    const g = clamp((rgb[i * 3 + 1] * gain) / 255, 0, 1);
    const b = clamp((rgb[i * 3 + 2] * gain) / 255, 0, 1);
    const [h, s, v] = rgbToHsv(r, g, b);
    out[i] = hsvToRgb(h, Math.min(1, s * saturation), brightness + (1 - brightness) * v);
  }
  return out;
}

/**
 * Whole portrait from an RGBA crop that was drawn at cols*8 x rows*16 pixels.
 * Returns {lines, colors (array of rows of [r,g,b] or null), cols, rows}.
 */
export function portrait(data, w, h, cols, rows, ramp, opts = {}) {
  const o = { ...DEFAULTS, ...opts };
  const lum = lumaFromRGBA(data, w, h);
  const lifted = clahe(lum, w, h, o.clip, o.tiles);
  const sharp = unsharp(lifted, w, h, o.sharpen);
  const cells = tone(downsample(sharp, w, h, cols, rows), o.contrast, o.gamma);
  const lines = shade(cells, cols, rows, ramp);
  let colors = null;
  if (o.color) {
    const flat = cellColors(downsampleRGB(data, w, h, cols, rows), downsample(lum, w, h, cols, rows),
      downsample(lifted, w, h, cols, rows), o.saturation, o.brightness);
    colors = [];
    for (let r = 0; r < rows; r++) colors.push(flat.slice(r * cols, (r + 1) * cols));
  }
  return { lines, colors, cols, rows };
}

// ---------------------------------------------------------------- name in block letters on a dot field
// 8 rows tall, strokes two characters thick. '#' = ink, '.' = background.
export const BLOCK_FONT = {
  A: ['.####.', '##..##', '##..##', '##..##', '######', '##..##', '##..##', '##..##'],
  B: ['#####.', '##..##', '##..##', '#####.', '##..##', '##..##', '##..##', '#####.'],
  C: ['.####.', '##..##', '##....', '##....', '##....', '##....', '##..##', '.####.'],
  D: ['####..', '##.##.', '##..##', '##..##', '##..##', '##..##', '##.##.', '####..'],
  E: ['######', '##....', '##....', '#####.', '##....', '##....', '##....', '######'],
  F: ['######', '##....', '##....', '#####.', '##....', '##....', '##....', '##....'],
  G: ['.####.', '##..##', '##....', '##....', '##.###', '##..##', '##..##', '.#####'],
  H: ['##..##', '##..##', '##..##', '######', '##..##', '##..##', '##..##', '##..##'],
  I: ['######', '..##..', '..##..', '..##..', '..##..', '..##..', '..##..', '######'],
  J: ['....##', '....##', '....##', '....##', '....##', '##..##', '##..##', '.####.'],
  K: ['##..##', '##.##.', '####..', '###...', '####..', '##.##.', '##..##', '##..##'],
  L: ['##....', '##....', '##....', '##....', '##....', '##....', '##....', '######'],
  M: ['##..##', '######', '######', '##..##', '##..##', '##..##', '##..##', '##..##'],
  N: ['##..##', '###.##', '###.##', '######', '##.###', '##.###', '##..##', '##..##'],
  O: ['.####.', '##..##', '##..##', '##..##', '##..##', '##..##', '##..##', '.####.'],
  P: ['#####.', '##..##', '##..##', '##..##', '#####.', '##....', '##....', '##....'],
  Q: ['.####.', '##..##', '##..##', '##..##', '##..##', '##.###', '##..##', '.###.#'],
  R: ['#####.', '##..##', '##..##', '##..##', '#####.', '##.##.', '##..##', '##..##'],
  S: ['.####.', '##..##', '##....', '.####.', '....##', '....##', '##..##', '.####.'],
  T: ['######', '..##..', '..##..', '..##..', '..##..', '..##..', '..##..', '..##..'],
  U: ['##..##', '##..##', '##..##', '##..##', '##..##', '##..##', '##..##', '.####.'],
  V: ['##..##', '##..##', '##..##', '##..##', '##..##', '##..##', '.####.', '..##..'],
  W: ['##..##', '##..##', '##..##', '##..##', '##..##', '######', '######', '##..##'],
  X: ['##..##', '##..##', '.####.', '..##..', '..##..', '.####.', '##..##', '##..##'],
  Y: ['##..##', '##..##', '##..##', '.####.', '..##..', '..##..', '..##..', '..##..'],
  Z: ['######', '....##', '...##.', '..##..', '.##...', '##....', '##....', '######'],
  0: ['.####.', '##..##', '##.###', '######', '###.##', '##..##', '##..##', '.####.'],
  1: ['..##..', '.###..', '..##..', '..##..', '..##..', '..##..', '..##..', '######'],
  2: ['.####.', '##..##', '....##', '...##.', '..##..', '.##...', '##....', '######'],
  3: ['.####.', '##..##', '....##', '..###.', '....##', '....##', '##..##', '.####.'],
  4: ['##..##', '##..##', '##..##', '######', '....##', '....##', '....##', '....##'],
  5: ['######', '##....', '##....', '#####.', '....##', '....##', '##..##', '.####.'],
  6: ['.####.', '##....', '##....', '#####.', '##..##', '##..##', '##..##', '.####.'],
  7: ['######', '....##', '...##.', '..##..', '..##..', '..##..', '..##..', '..##..'],
  8: ['.####.', '##..##', '##..##', '.####.', '##..##', '##..##', '##..##', '.####.'],
  9: ['.####.', '##..##', '##..##', '##..##', '.#####', '....##', '....##', '.####.'],
  ' ': ['....', '....', '....', '....', '....', '....', '....', '....'],
  '.': ['..', '..', '..', '..', '..', '..', '##', '##'],
  '!': ['##', '##', '##', '##', '##', '..', '##', '##'],
  '?': ['.####.', '##..##', '....##', '...##.', '..##..', '......', '..##..', '..##..'],
  '-': ['....', '....', '....', '####', '####', '....', '....', '....'],
  "'": ['##', '##', '..', '..', '..', '..', '..', '..'],
  ':': ['..', '##', '##', '..', '..', '##', '##', '..'],
  '/': ['....##', '....##', '...##.', '..##..', '..##..', '.##...', '##....', '##....'],
  '_': ['......', '......', '......', '......', '......', '......', '......', '######'],
};
const NAME_SHADE = ['@', '@', '&', '&', '%', '%', '#', '#'];

/** Block-letter name on a dot field. Returns {lines, colors}; colors fade colorA -> colorB across, dots dim. */
export function blockName(text, { dots = true, colorA = [246, 236, 208], colorB = [140, 186, 255], dotColor = [92, 96, 112] } = {}) {
  const glyphs = [...String(text).toUpperCase()].map((ch) => BLOCK_FONT[ch]).filter(Boolean);
  if (!glyphs.length) return { lines: [], colors: [] };
  const bg = dots ? '.' : ' ';
  const rows = [];
  for (let r = 0; r < 8; r++) {
    rows.push('..' + glyphs.map((g) => [...g[r]].map((p) => (p === '#' ? NAME_SHADE[r] : '.')).join('')).join('.') + '..');
  }
  const width = rows[0].length;
  const lines = ['.'.repeat(width), ...rows, '.'.repeat(width)].map((l) => l.replaceAll('.', bg));
  const colors = lines.map((l) => [...l].map((ch, i) => {
    if (ch === '.' || ch === ' ') return dotColor;
    const t = width > 1 ? i / (width - 1) : 0;
    return colorA.map((a, k) => Math.round(a + (colorB[k] - a) * t));
  }));
  return { lines, colors };
}

/** Put the portrait and the name together: layout 'right' | 'below' | 'none'. */
export function compose(art, name, layout = 'right', gap = 3) {
  const blankColor = null;
  const artW = Math.max(0, ...art.lines.map((l) => l.length));
  if (layout === 'none' || !name.lines.length) return { lines: art.lines.slice(), colors: art.colors ? art.colors.map((r) => r.slice()) : null };
  const lines = [], colors = [];
  const ac = (r) => (art.colors ? art.colors[r] : new Array(art.lines[r].length).fill(blankColor));
  if (layout === 'below') {
    const nameW = name.lines[0].length;
    const pad = Math.max(0, Math.floor((artW - nameW) / 2));
    art.lines.forEach((l, r) => { lines.push(l); colors.push(ac(r)); });
    lines.push(''); colors.push([]);
    name.lines.forEach((l, r) => { lines.push(' '.repeat(pad) + l); colors.push([...new Array(pad).fill(blankColor), ...name.colors[r]]); });
    return { lines, colors };
  }
  const total = Math.max(art.lines.length, name.lines.length);
  const top = Math.max(0, Math.floor((art.lines.length - name.lines.length) / 2));
  for (let r = 0; r < total; r++) {
    const left = r < art.lines.length ? art.lines[r].padEnd(artW) : ' '.repeat(artW);
    const leftC = r < art.lines.length ? [...ac(r), ...new Array(artW - art.lines[r].length).fill(blankColor)] : new Array(artW).fill(blankColor);
    const m = r - top;
    if (m >= 0 && m < name.lines.length) {
      lines.push(left + ' '.repeat(gap) + name.lines[m]);
      colors.push([...leftC, ...new Array(gap).fill(blankColor), ...name.colors[m]]);
    } else {
      lines.push(left.trimEnd());
      colors.push(leftC);
    }
  }
  return { lines, colors };
}

// ---------------------------------------------------------------- output formats
export function toText(lines) {
  return lines.map((l) => l.trimEnd()).join('\n') + '\n';
}

/** 24-bit ANSI: one color code per run, reset at the end of every line. Null color = terminal default. */
export function toAnsi(lines, colors) {
  const ESC = '\x1b';
  return lines.map((line, r) => {
    const text = line.trimEnd();
    let out = '', cur;
    for (let c = 0; c < text.length; c++) {
      const ch = text[c];
      const col = colors && colors[r] ? colors[r][c] : null;
      const key = col ? col.join(';') : '';
      if (ch !== ' ' && key !== cur) {
        out += col ? `${ESC}[38;2;${col[0]};${col[1]};${col[2]}m` : `${ESC}[39m`;
        cur = key;
      }
      out += ch;
    }
    return out + `${ESC}[0m`;
  }).join('\n') + '\n';
}

/** Longest line, in characters: the terminal must be at least this wide. */
export function widthOf(lines) {
  return Math.max(0, ...lines.map((l) => l.trimEnd().length));
}

/**
 * Paste-in setup for a terminal greeting that shows a random saved banner in interactive windows only.
 * Returns the command for each shell, plus PowerShell's two permission commands (check, allow).
 */
export function greetingSetup(fileName) {
  const powershell = [
    '# Moves the banner from your Downloads folder into a folder called rscii-banners',
    "$downloads = try { (New-Object -ComObject Shell.Application).NameSpace('shell:Downloads').Self.Path } catch { Join-Path $HOME 'Downloads' }",
    `$banner = Join-Path $downloads '${fileName}'`,
    "$dir = Join-Path $HOME 'rscii-banners'",
    'New-Item -ItemType Directory -Force -Path $dir | Out-Null',
    'if (Test-Path $banner) { Move-Item -Force $banner $dir } else { Write-Host "Could not find $banner. Save the banner first (step 1)." }',
    '',
    '# Adds the greeting to your PowerShell profile (only once, even if you paste this again)',
    'if (-not (Test-Path $PROFILE)) { New-Item -ItemType File -Force -Path $PROFILE | Out-Null }',
    "if (-not (Select-String -Path $PROFILE -Pattern 'rscii-banners' -Quiet)) {",
    "  Add-Content -Path $PROFILE -Value @'",
    '# rscii greeting: a random banner from ~/rscii-banners, only in interactive windows',
    '$rsciiArgs = [Environment]::GetCommandLineArgs()',
    "$rsciiOneShot = ($rsciiArgs -match '^-(c|com\\w*|f|file|e|ec|enc\\w*)$') -and -not ($rsciiArgs -match '^-noe')",
    "if ($Host.Name -eq 'ConsoleHost' -and -not [Console]::IsOutputRedirected -and -not ($rsciiArgs -match '^-noni') -and -not $rsciiOneShot) {",
    "  $rsciiEsc = [string][char]27 + '\\[[0-9;]*m'",
    "  $rsciiFits = Get-ChildItem (Join-Path $HOME 'rscii-banners') -Filter *.ans -ErrorAction SilentlyContinue | Where-Object {",
    "    ((([IO.File]::ReadAllText($_.FullName) -replace $rsciiEsc, '') -split \"`n\" | Measure-Object Length -Maximum).Maximum) -le $Host.UI.RawUI.WindowSize.Width",
    '  }',
    '  if ($rsciiFits) {',
    '    [Console]::OutputEncoding = [Text.Encoding]::UTF8',
    '    [Console]::Write([IO.File]::ReadAllText((Get-Random -InputObject @($rsciiFits)).FullName, [Text.Encoding]::UTF8))',
    '  }',
    '}',
    "'@",
    '}',
    "Write-Host 'Done. Banners live in' $dir",
  ].join('\n');

  const moveIt = `mkdir -p ~/.rscii-banners && { [ -f ~/Downloads/${fileName} ] && mv ~/Downloads/${fileName} ~/.rscii-banners/ || echo "Could not find ~/Downloads/${fileName}. Save the banner first (step 1)."; }`;
  const zsh = [
    moveIt,
    "grep -q rscii-banners ~/.zshrc 2>/dev/null || cat >> ~/.zshrc <<'EOF'",
    '# rscii greeting: a random banner, only in interactive terminals',
    'if [[ $- == *i* ]] && [ -t 1 ]; then',
    '  rscii_files=(~/.rscii-banners/*.ans(N))',
    '  if (( ${#rscii_files} )); then',
    '    rscii_f=${rscii_files[$(( RANDOM % ${#rscii_files} + 1 ))]}',
    "    rscii_w=$(sed $'s/\\e\\\\[[0-9;]*m//g' \"$rscii_f\" | awk '{ if (length > m) m = length } END { print m }')",
    '    [ "$rscii_w" -le "$(tput cols)" ] && cat "$rscii_f"',
    '  fi',
    'fi',
    'EOF',
    "echo 'Done. Banners live in ~/.rscii-banners'",
  ].join('\n');

  const bash = [
    moveIt,
    "grep -q rscii-banners ~/.bashrc 2>/dev/null || cat >> ~/.bashrc <<'EOF'",
    '# rscii greeting: a random banner, only in interactive terminals',
    'if [[ $- == *i* ]] && [ -t 1 ]; then',
    '  shopt -s nullglob',
    '  rscii_files=(~/.rscii-banners/*.ans)',
    '  if (( ${#rscii_files[@]} )); then',
    '    rscii_f=${rscii_files[RANDOM % ${#rscii_files[@]}]}',
    "    rscii_w=$(sed $'s/\\e\\\\[[0-9;]*m//g' \"$rscii_f\" | awk '{ if (length > m) m = length } END { print m }')",
    '    [ "$rscii_w" -le "$(tput cols)" ] && cat "$rscii_f"',
    '  fi',
    '  shopt -u nullglob',
    'fi',
    'EOF',
    "echo 'Done. Banners live in ~/.rscii-banners'",
  ].join('\n');

  const policy = {
    check: 'Get-ExecutionPolicy',
    allow: 'Set-ExecutionPolicy -Scope CurrentUser -ExecutionPolicy RemoteSigned',
  };
  return { powershell, zsh, bash, policy };
}
