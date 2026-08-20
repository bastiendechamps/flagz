from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class ColorSlice:
    hex: str
    ratio: float


@dataclass(frozen=True)
class Item:
    id: str
    name: str
    image: str
    colors: list[ColorSlice]
