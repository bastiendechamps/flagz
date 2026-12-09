# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy>=2.0", "pillow>=11.0"]
# ///
"""Build flags.json + flags/<code>.png from high-resolution flag renders.

Source: https://flagcdn.com (flags rendered from Wikimedia Commons SVGs, at
their official aspect ratio). High-res originals are cached in .cache/ so
re-runs are offline.

How proportions are computed:
  1. Render at 2560px wide, count every pixel's exact color (transparent
     pixels — e.g. around Nepal's pennant — are ignored).
  2. Exact colors covering at least SEED_MIN of the flag are the flag's "true"
     colors (seeds). Near-identical seeds are merged (CIELAB distance).
  3. Every pixel (anti-aliased edges, emblem details, gradients) is assigned
     to its perceptually nearest seed.
  4. While there are more than MAX_COLORS seeds or one covers less than
     MIN_RATIO, the smallest seed is dropped and its pixels re-assigned to the
     nearest remaining one.

Usage:
    uv run scripts/build_flags.py
"""

from __future__ import annotations

import json
import urllib.request
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
COUNTRIES = Path(__file__).resolve().parent / "countries.json"
CACHE = ROOT / ".cache" / "flags-2560"
OUT_IMAGES = ROOT / "flags"
OUT_JSON = ROOT / "flags.json"

HIRES_URL = "https://flagcdn.com/w2560/{code}.png"
THUMB_URL = "https://flagcdn.com/w320/{code}.png"

MAX_COLORS = 7
SEED_MIN = 0.003  # an exact color must cover 0.3% of the flag to be a "true" color
MERGE_DELTA_E = 12.0  # seeds closer than this (CIE76) are the same color
MIN_RATIO = 0.01  # slices under 1% are unreadable in a pie


def fetch(url: str, dest: Path) -> Path:
    if not dest.exists():
        dest.parent.mkdir(parents=True, exist_ok=True)
        req = urllib.request.Request(url, headers={"User-Agent": "flagz-build/1.0"})
        with urllib.request.urlopen(req, timeout=60) as resp:
            dest.write_bytes(resp.read())
    return dest


def srgb_to_lab(rgb: np.ndarray) -> np.ndarray:
    c = rgb.astype(np.float64) / 255.0
    c = np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
    m = np.array(
        [
            [0.4124564, 0.3575761, 0.1804375],
            [0.2126729, 0.7151522, 0.0721750],
            [0.0193339, 0.1191920, 0.9503041],
        ]
    )
    xyz = c @ m.T / np.array([0.95047, 1.0, 1.08883])
    f = np.where(xyz > (6 / 29) ** 3, np.cbrt(xyz), xyz / (3 * (6 / 29) ** 2) + 4 / 29)
    return np.stack(
        [116 * f[:, 1] - 16, 500 * (f[:, 0] - f[:, 1]), 200 * (f[:, 1] - f[:, 2])], axis=1
    )


def color_slices(path: Path) -> list[dict]:
    img = np.asarray(Image.open(path).convert("RGBA"))
    px = img.reshape(-1, 4)
    px = px[px[:, 3] >= 128, :3]

    packed = (px[:, 0].astype(np.uint32) << 16) | (px[:, 1].astype(np.uint32) << 8) | px[:, 2]
    uniq, counts = np.unique(packed, return_counts=True)
    rgb = np.stack([(uniq >> 16) & 255, (uniq >> 8) & 255, uniq & 255], axis=1)
    lab = srgb_to_lab(rgb)
    total = counts.sum()

    # Seeds: dominant exact colors, biggest first; drop near-duplicates.
    order = np.argsort(-counts)
    seeds: list[int] = []
    for i in order:
        if counts[i] / total < SEED_MIN and seeds:
            break
        if all(np.linalg.norm(lab[i] - lab[s]) >= MERGE_DELTA_E for s in seeds):
            seeds.append(int(i))

    while True:
        seed_lab = lab[seeds]
        dist = np.linalg.norm(lab[:, None, :] - seed_lab[None, :, :], axis=2)
        owner = dist.argmin(axis=1)
        share = np.bincount(owner, weights=counts, minlength=len(seeds)) / total
        smallest = int(share.argmin())
        if len(seeds) > 1 and (len(seeds) > MAX_COLORS or share[smallest] < MIN_RATIO):
            seeds.pop(smallest)
            continue
        break

    slices = [
        {"hex": "#{:02x}{:02x}{:02x}".format(*rgb[s]), "ratio": float(r)}
        for s, r in zip(seeds, share)
    ]
    slices.sort(key=lambda s: -s["ratio"])
    # Round while keeping the sum at exactly 1.
    rounded = [round(s["ratio"], 4) for s in slices]
    rounded[0] = round(rounded[0] + 1 - sum(rounded), 4)
    for s, r in zip(slices, rounded):
        s["ratio"] = r
    return slices


def main() -> None:
    countries: dict[str, dict[str, str]] = json.loads(COUNTRIES.read_text())
    OUT_IMAGES.mkdir(exist_ok=True)
    flags = []
    for code, names in countries.items():
        hires = fetch(HIRES_URL.format(code=code), CACHE / f"{code}.png")
        fetch(THUMB_URL.format(code=code), OUT_IMAGES / f"{code}.png")
        colors = color_slices(hires)
        flags.append({"id": code, "names": names, "colors": colors})
        print(f"{code}  {names['en']:<35} " + " ".join(f"{c['hex']}:{c['ratio']:.3f}" for c in colors))

    OUT_JSON.write_text(json.dumps(flags, ensure_ascii=False, separators=(",", ":")) + "\n")
    print(f"\n{len(flags)} flags -> {OUT_JSON.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
