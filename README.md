# flagz

Guess the country from a pie chart of its flag's colors.

Each slice is one of the flag's colors, sized by the share of the flag it
covers (at most 7 slices). Pick among 4 countries with similar palettes.
Chain correct answers to build a streak.

Available in English and French (language menu in the header; defaults to the
browser's language).

A fully static site — no build step, no dependencies, no backend.

## Run locally

```bash
python3 -m http.server
```

Then open http://localhost:8000.

## Files

- `index.html`, `style.css`, `app.js` — the game.
- `flags.json` — per country: id, names (`en`, `fr`), and colors (`hex` + `ratio`, summing to 1).
- `flags/<code>.png` — flag images shown after each guess.
- `scripts/build_flags.py` — regenerates `flags.json` and `flags/`.
- `scripts/countries.json` — the country list (ISO code → English and French names).

## How the proportions are computed

`scripts/build_flags.py` downloads each flag rendered at 2560 px wide, with its
official aspect ratio, from [flagcdn](https://flagcdn.com) (built from Wikimedia
Commons SVGs). Then:

1. Count the exact color of every pixel. Transparent pixels, such as around
   Nepal's flag, are ignored.
2. Exact colors covering at least 0.3% of the flag are its real colors. Near
   duplicates (CIELAB distance under 12) are merged.
3. Every other pixel (anti-aliased edges, emblem details, gradients) is
   counted toward its nearest real color.
4. While there are more than 7 colors, or one covers less than 1%, the
   smallest is dropped and its pixels go to the nearest remaining color.

Checks: France gives ⅓ per color; Japan's disc gives 18.9% (π·0.3² / 1.5).

To rebuild (needs [uv](https://docs.astral.sh/uv/); high-res sources are
cached in `.cache/`):

```bash
uv run scripts/build_flags.py
```

## Deploy to GitHub Pages

`.github/workflows/pages.yml` publishes the site on every push to `main`
(only the site files; `scripts/` stays out). One-time setup: in the GitHub
repo, **Settings → Pages → Source: GitHub Actions**.

All paths are relative, so the site works from a project subpath
(`https://<user>.github.io/flagz/`).
