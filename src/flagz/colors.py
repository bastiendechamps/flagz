from __future__ import annotations

from PIL import Image

from flagz.domain import ColorSlice

_THUMB_SIZE = (160, 107)

# Quantization on an anti-aliased/compressed source image often yields two
# palette entries that are really the same flag color (e.g. two shades of
# blue a few RGB units apart) — merge anything closer than this so the pie
# doesn't show near-indistinguishable slices side by side.
_MERGE_DISTANCE = 40.0


def _hex_to_rgb(hexcode: str) -> tuple[int, int, int]:
    h = hexcode.lstrip("#")
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16))


def _rgb_distance(a: tuple[int, int, int], b: tuple[int, int, int]) -> float:
    return sum((x - y) ** 2 for x, y in zip(a, b)) ** 0.5


def extract_color_slices(
    image: Image.Image, max_colors: int = 6, min_ratio: float = 0.015
) -> list[ColorSlice]:
    """Quantize an image's palette and return its dominant colors as ratios summing to 1."""
    # NEAREST avoids blending pixels across the edge between two flat color
    # bands (a smooth resample like BICUBIC invents blurred in-between colors
    # along thin stripes, which then get quantized into their own bogus slice).
    rgb = image.convert("RGB").resize(_THUMB_SIZE, Image.NEAREST)
    quantized = rgb.quantize(colors=max_colors, method=Image.MEDIANCUT, dither=Image.Dither.NONE)
    palette = quantized.getpalette() or []
    counts = quantized.getcolors() or []
    total = sum(count for count, _ in counts) or 1

    kept: list[tuple[float, str]] = []
    for count, idx in counts:
        ratio = count / total
        if ratio < min_ratio:
            continue
        r, g, b = palette[idx * 3 : idx * 3 + 3]
        kept.append((ratio, f"#{r:02x}{g:02x}{b:02x}"))

    kept.sort(reverse=True)

    merged: list[tuple[float, str]] = []
    for ratio, hexcode in kept:
        rgb_value = _hex_to_rgb(hexcode)
        match = next(
            (i for i, (_, mhex) in enumerate(merged) if _rgb_distance(rgb_value, _hex_to_rgb(mhex)) < _MERGE_DISTANCE),
            None,
        )
        if match is None:
            merged.append((ratio, hexcode))
        else:
            mratio, mhex = merged[match]
            merged[match] = (mratio + ratio, mhex)

    merged.sort(reverse=True)
    kept_total = sum(ratio for ratio, _ in merged) or 1
    return [ColorSlice(hex=hexcode, ratio=ratio / kept_total) for ratio, hexcode in merged]
