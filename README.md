# flagz

Guess the country from its flag's color breakdown, shown as a pie chart. Chain
correct guesses to build a streak.

The game logic is theme-agnostic: a "pack" is just a `manifest.json` (items with
name + precomputed color slices) plus an `images/` folder. Flags are the first
pack; logos or anything else with a distinctive color palette can be added the
same way, with no code changes.

## Run

```bash
uv sync
uv run flagz
```

Open http://127.0.0.1:8000.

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

This writes `data/packs/<short-id>/{manifest.json,images/}`. The app picks up
every pack under `data/packs/` on startup — restart it and the new pack shows
up in the pack selector.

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

- `flagz/domain.py` — `Item` (id, name, image, color slices), `ColorSlice`.
- `flagz/colors.py` — palette quantization: image -> dominant colors with ratios.
- `flagz/packs/` — `Pack` (manifest + items) and `PackRegistry` (discovers every
  pack under `data/packs/`).
- `flagz/game.py` — `GameEngine`: picks a round (answer + distractor choices),
  grades guesses. Round tokens are single-use and expire server-side; nothing
  else is stateful, so the streak itself lives client-side (`web/app.js`,
  persisted to `localStorage` for the best score).
- `flagz/api.py` — FastAPI routes (`/api/packs`, `/api/packs/{id}/round`,
  `/api/packs/{id}/guess`) plus static hosting of `flagz/web/`.
- `scripts/build_pack_from_hf.py` — generic ingestion: any HF image dataset in,
  a ready-to-serve pack out.

Note: round state is an in-memory dict, so it only works with a single
uvicorn worker. Fine for local/single-instance use; swap in Redis or similar
before scaling out.
