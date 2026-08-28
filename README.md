---
title: flagz
emoji: 🚩
colorFrom: blue
colorTo: green
sdk: static
pinned: false
license: mit
---

# flagz

Guess the country from its flag's color breakdown, shown as a pie chart. Chain
correct guesses to build a streak.

The game logic is theme-agnostic: a "pack" is just a `manifest.json` (items with
name + precomputed color slices) plus an `images/` folder. Flags are the first
pack; logos or anything else with a distinctive color palette can be added the
same way, with no code changes.

The whole game runs client-side — packs are static data, fetched and played
entirely in the browser. No backend, no server cost: it deploys anywhere that
serves static files (a Hugging Face Static Space included, for free).

## Run

```bash
uv run flagz
```

Open http://127.0.0.1:8000. (Any static file server works too, e.g.
`python -m http.server` from the repo root — `uv run flagz` just saves typing
and reads `PORT`/`FLAGZ_HOST` if you want to change the bind address.)

## Add a pack

Any Hugging Face dataset with an image column and a label column works:

```bash
uv sync --extra ingest
uv run python scripts/build_pack_from_hf.py \
  --dataset <hf-repo-id> \
  --pack-id <short-id> \
  --label "<Display Name>" \
  --image-col image --label-col label --id-col <optional-id-column>
```

This writes `data/packs/<short-id>/{manifest.json,images/}` and regenerates
`data/packs/index.json` (the listing the frontend fetches to populate the pack
selector). No restart needed for a static deploy — just re-publish the updated
`data/` folder.

The flags pack was built from
[`Aniket96/country-flags-dataset`](https://huggingface.co/datasets/Aniket96/country-flags-dataset)
(CC0):

```bash
uv run python scripts/build_pack_from_hf.py \
  --dataset Aniket96/country-flags-dataset \
  --pack-id flags --label "World Flags" \
  --image-col image --label-col label --id-col country_code
```

## Architecture

- `index.html` / `style.css` / `app.js` — the entire game. `app.js` fetches
  `data/packs/index.json` and `data/packs/<id>/manifest.json` directly, then
  does everything else in the browser:
  - color-histogram distance (a fixed 12-bucket palette) to pick distractors
    from a color-similarity neighborhood of the answer, skipping near-duplicate
    palettes (e.g. Ireland / Cote d'Ivoire share one, so they never coexist as
    answer + distractor)
  - accent/case/punctuation-insensitive matching for the "type the name" mode
  - streak/best, scoped to the browser tab via `sessionStorage` (a new tab
    starts a fresh streak) — theme/mode preferences persist via `localStorage`
- `src/flagz/colors.py` — palette quantization (image -> dominant colors with
  ratios), used only at ingestion time.
- `scripts/build_pack_from_hf.py` — generic ingestion: any HF image dataset in,
  a ready-to-serve pack (`manifest.json` + `images/`) out, plus the regenerated
  `data/packs/index.json`.
- `src/flagz/__init__.py` — `flagz` CLI: a plain static file server for local
  preview (stdlib only, no third-party runtime dependencies).

Since there's no backend, there's also no server-side anti-cheat: the answer
is knowable to anyone reading the page's JS state. Fine for a casual game with
no leaderboard; if that ever matters, the round-token / grading logic that
used to live in a FastAPI backend is straightforward to bring back.

## Deploy to Hugging Face Spaces

Static Spaces are free. Push this repo as-is — the `sdk: static` frontmatter
above is all Spaces needs (it serves `index.html` from the repo root):

```bash
uv run hf auth login                      # once, if not already logged in
uv run hf repo create <your-username>/<your-space-name> --type space --sdk static
git remote add space https://huggingface.co/spaces/<your-username>/<your-space-name>
git push space main
```

Any other static host works the same way (GitHub Pages, Netlify, Vercel, S3 —
just publish the repo root).
