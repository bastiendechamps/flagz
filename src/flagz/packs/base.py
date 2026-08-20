from __future__ import annotations

import json
from pathlib import Path

from flagz.domain import ColorSlice, Item


class Pack:
    """A themed collection of guessable items (flags, logos, ...) loaded from a manifest.json."""

    def __init__(self, id: str, label: str, root: Path, items: list[Item]) -> None:
        self.id = id
        self.label = label
        self.root = root
        self.items = items
        self._by_id = {item.id: item for item in items}

    @property
    def images_dir(self) -> Path:
        return self.root / "images"

    def image_path(self, item: Item) -> Path:
        return self.images_dir / item.image

    def get_item(self, item_id: str) -> Item:
        return self._by_id[item_id]


def load_pack(root: Path) -> Pack:
    manifest = json.loads((root / "manifest.json").read_text())
    items = [
        Item(
            id=raw["id"],
            name=raw["name"],
            image=raw["image"],
            colors=[ColorSlice(**c) for c in raw["colors"]],
        )
        for raw in manifest["items"]
    ]
    return Pack(id=manifest["id"], label=manifest["label"], root=root, items=items)
