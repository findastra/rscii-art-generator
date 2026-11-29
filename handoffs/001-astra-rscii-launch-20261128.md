# 001 · rscii launch (for Astra, any assistant) · 2026-11-28

## What I did
- Built the site on `claude/website-draft-20261128`, PR #1: converter engine, one-screen page (phone, tablet, computer),
  downloads (.txt, color .ans, .png), terminal greeting lines for PowerShell, zsh and bash. 11 engine tests pass.
- Crop box: drag to move, corner handles to resize, click to jump (the first draft never hooked up the drag; fixed in f20d479).
- Portfolio: Astra wants rscii as a **Polaroid in Web & More**, not a chapter of its own (2026-11-28, "it needs to be in a
  polaroid with the other Web and more"). It is public, so findastra.github.io already lists it there live from GitHub,
  showing "still developing…" until it has a picture. No portfolio change was made.

## Left
1. Merge PR #1 (Astra's OK).
2. Turn on GitHub Pages: Settings › Pages, branch `main`, folder `/` (her OK; repo settings change).
3. Give the Polaroid its picture: once the site answers at https://findastra.github.io/rscii-art-generator/, run GitHub
   Goldfish's `scripts/project-image-generator-20261017.mjs` (findastra/github-goldfish `main`) with `--only
   rscii-art-generator --screenshots --update <findastra.github.io>/project-images.js` and open a PR on findastra.github.io
   (its AGENTS.md: never hand-edit `project-images.js`). A worktree for it exists on this PC:
   `Astra's PetOS\findastra-site-rscii-20261128` (branch `claude/rscii-section-20261128`, clean, never pushed).
4. Not checked: the zsh greeting lines (no zsh on Astra's PC; they mirror the bash ones, which were run).
