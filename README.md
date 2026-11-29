# Rscii Art Generator

*By Astra.*

Turn a picture into **realistic ASCII art**, in color, with your name beside it in block letters, and make it the
greeting your terminal shows every time it opens.

**Try it: <https://findastra.github.io/rscii-art-generator/>**

## Poppy, made with it

Astra's avatar Poppy, as two of her own terminal greetings: every character below is punctuation, picked by how much
ink it puts on screen and tinted with the photo's color.

![Poppy under a full moon, in colored ASCII art, with ASTRA in block letters](docs/images/rscii-poppy-moonlit-20261128.png)

![Poppy winking, finger to her lips, in colored ASCII art, with ASTRA in block letters](docs/images/rscii-poppy-shh-20261128.png)

## The site

![Rscii Art Generator: settings on the left, the terminal preview on the right](.github/readme/rscii-live-site-20261128.png)

## How it works

Every character's ink stands for a shade from your picture: dark is sparse (`` ` . : ``), bright is dense
(`% & @`). The steps:

1. **Crop** to head and shoulders (drag the box).
2. **Lift the face out of the shadows** with local contrast (CLAHE), then sharpen lightly.
3. **One value per character cell.** Terminal cells are about twice as tall as wide, so the picture is sampled that
   way: rows = height / width × columns × 0.5.
4. **Pick the character** whose measured ink is closest. The ramp is built by drawing each character in a monospace
   font and measuring how much of its cell it fills, so it matches what you see on screen.
5. **Color** (optional): each character takes the picture's color at that spot, saturated and kept bright, because the
   density already carries light and dark. Saved as 24-bit ANSI color (`.ans`).

Everything runs in your browser tab. **Your picture is never uploaded.**

## Use it

Open the site, choose a picture (or drop or paste one), frame the face, and download:

- **Plain .txt**: works anywhere.
- **Color .ans**: print it with `cat file.ans` (macOS, Linux) or `Get-Content -Raw file.ans` (PowerShell).
- **Picture .png**: to share.
- **Make it my terminal greeting**: lines to paste into Windows PowerShell, macOS (zsh) or Linux (bash). They show a
  random saved banner in each new window, only when the window is wide enough, and never when scripts or AI tools
  start a shell.

## Run it on your computer

It is a static site: any web server works.

```sh
npx serve .        # or: python -m http.server
npm test           # engine tests (Node 20+)
```

## Files

| File | What it is |
| --- | --- |
| `index.html` | The page |
| `rscii-engine-20261128.js` | The converter: pure functions, shared by the page and the tests |
| `rscii-app-20261128.js` | Picture loading, crop, preview, downloads |
| `rscii-styles-20261128.css` | One-screen layout for phone, tablet and computer |
| `test/rscii-engine-test-20261128.mjs` | Engine tests |
| `docs/images/` | Poppy's two banners: the portfolio Polaroid shows these |
| `.github/readme/` | The site screenshot, for this README only (kept out of the Polaroid) |
