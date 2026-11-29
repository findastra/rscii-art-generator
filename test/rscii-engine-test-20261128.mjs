// Engine tests: npm test (node --test test/*-test-*.mjs)
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CHARSETS, buildRamp, rowsFor, clahe, unsharp, downsample, tone, shade, portrait,
  blockName, compose, toText, toAnsi, widthOf, greetingSetup, BLOCK_FONT,
} from '../rscii-engine-20261128.js';

// stand-in ink measurements: roughly how dense each punctuation glyph is
const INKS = { ' ': 0, '.': 0.04, '`': 0.05, "'": 0.06, ',': 0.07, ':': 0.09, ';': 0.11, '~': 0.12, '-': 0.1,
  '=': 0.18, '+': 0.2, '*': 0.24, '!': 0.17, '%': 0.36, '#': 0.42, '&': 0.45, '@': 0.55 };

test('ramp runs light to dense and starts with a space', () => {
  const ramp = buildRamp(INKS, 10);
  assert.equal(ramp.chars[0], ' ');
  assert.equal(ramp.chars.at(-1), '@');
  for (let i = 1; i < ramp.inks.length; i++) assert.ok(ramp.inks[i] >= ramp.inks[i - 1]);
  assert.equal(new Set(ramp.chars).size, ramp.chars.length);
});

test('rows keep the picture shape with cells twice as tall as wide', () => {
  assert.equal(rowsFor(800, 800, 76), 38);
  assert.equal(rowsFor(1000, 500, 100), 25);
});

test('CLAHE stays in 0..1 and is a copy when turned off', () => {
  const w = 64, h = 48, lum = new Float32Array(w * h).map((_, i) => ((i % w) / w) * 0.3);
  const off = clahe(lum, w, h, 0);
  assert.deepEqual(Array.from(off), Array.from(lum));
  const on = clahe(lum, w, h, 2.5, 4);
  assert.ok(on.every((v) => v >= 0 && v <= 1));
  // a dim ramp gets spread out: local contrast goes up
  assert.ok(Math.max(...on) - Math.min(...on) > Math.max(...lum) - Math.min(...lum));
});

test('sharpen and downsample keep values in range and size right', () => {
  const w = 40, h = 20, lum = new Float32Array(w * h).map((_, i) => (i % 2 ? 0.9 : 0.1));
  const s = unsharp(lum, w, h, 1.4, 2);
  assert.ok(s.every((v) => v >= 0 && v <= 1));
  assert.equal(downsample(s, w, h, 10, 5).length, 50);
});

test('shading maps dark to space and bright to the densest character', () => {
  const ramp = buildRamp(INKS, 10);
  const cells = tone(Float32Array.from([0, 0.25, 0.5, 0.75, 1, 1]), 1, 1, 0, 100);
  const [line] = shade(cells, 6, 1, ramp);
  assert.equal(line[0], ' ');
  assert.equal(line.at(-1), '@');
});

test('a whole portrait from a synthetic photo has the right size and only ramp characters', () => {
  const cols = 20, rows = 10, w = cols * 8, h = rows * 16;
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = (y * w + x) * 4, d = Math.hypot(x - w / 2, y - h / 2) < 40 ? 230 : 30;
      data[p] = d; data[p + 1] = d * 0.9; data[p + 2] = 60; data[p + 3] = 255;
    }
  }
  const ramp = buildRamp(INKS, 10);
  const art = portrait(data, w, h, cols, rows, ramp, { color: true });
  assert.equal(art.lines.length, rows);
  assert.ok(art.lines.every((l) => l.length === cols && [...l].every((c) => ramp.chars.includes(c))));
  assert.equal(art.colors.length, rows);
  assert.ok(art.colors.flat().every((c) => c.length === 3 && c.every((v) => v >= 0 && v <= 255)));
});

test('block name: 10 rows on a dot field, ASTRA is 38 wide', () => {
  const name = blockName('Astra');
  assert.equal(name.lines.length, 10);
  assert.equal(name.lines[0].length, 38);
  assert.ok(name.lines.every((l) => /^[.@&%#]+$/.test(l)));
  assert.equal(blockName('~~~').lines.length, 0); // nothing printable: no name
  for (const [ch, g] of Object.entries(BLOCK_FONT)) assert.equal(g.length, 8, `glyph ${ch} has 8 rows`);
});

test('compose puts the name beside or under the portrait', () => {
  const art = { lines: ['#####', '#####', '#####', '#####', '#####', '#####', '#####', '#####', '#####', '#####', '#####', '#####'], colors: null };
  const name = blockName('HI');
  const right = compose(art, name, 'right');
  assert.equal(widthOf(right.lines), 5 + 3 + name.lines[0].length);
  const below = compose(art, name, 'below');
  assert.equal(below.lines.length, art.lines.length + 1 + name.lines.length);
  assert.deepEqual(compose(art, name, 'none').lines, art.lines);
});

test('ANSI output colors runs and resets every line', () => {
  const ans = toAnsi(['ab', 'c'], [[[1, 2, 3], [1, 2, 3]], [[9, 9, 9]]]);
  const lines = ans.trimEnd().split('\n');
  assert.equal(lines.length, 2);
  assert.ok(lines.every((l) => l.endsWith('\x1b[0m')));
  assert.equal((ans.match(/\x1b\[38;2;1;2;3m/g) || []).length, 1); // one code for the run
  assert.equal(toText(['a  ', 'b']), 'a\nb\n');
});

test('every character set has a space for the darkest tone', () => {
  for (const { chars } of Object.values(CHARSETS)) assert.ok(chars.includes(' '));
});

test('greeting setup names the file and only runs in interactive windows', () => {
  const g = greetingSetup('rscii-me-20261128-120000.ans');
  assert.match(g.powershell, /rscii-me-20261128-120000\.ans/);
  assert.match(g.powershell, /IsOutputRedirected/);
  assert.match(g.powershell, /shell:Downloads/); // the real Downloads folder, even when it has moved
  assert.match(g.powershell, /Could not find/); // says so when the banner was not saved first
  assert.doesNotMatch(g.powershell, /Set-ExecutionPolicy/); // never changes the policy by itself
  assert.equal(g.policy.check, 'Get-ExecutionPolicy');
  assert.match(g.policy.allow, /-Scope CurrentUser/);
  for (const sh of [g.zsh, g.bash]) {
    assert.match(sh, /\$- == \*i\*/);
    assert.match(sh, /tput cols/);
    assert.match(sh, /grep -q rscii-banners/); // only added once
    assert.match(sh, /Could not find/);
  }
});
