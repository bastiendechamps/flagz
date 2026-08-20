from __future__ import annotations

from PIL import Image

from flagz.domain import ColorSlice

_THUMB_SIZE = (160, 107)


def extract_color_slices(
    image: Image.Image, max_colors: int = 6, min_ratio: float = 0.015
) -> list[ColorSlice]:
    """Quantize an image's palette and return its dominant colors as ratios summing to 1."""
    rgb = image.convert("RGB").resize(_THUMB_SIZE)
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
    kept_total = sum(ratio for ratio, _ in kept) or 1
    return [ColorSlice(hex=hexcode, ratio=ratio / kept_total) for ratio, hexcode in kept]
