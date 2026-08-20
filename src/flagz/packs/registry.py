from __future__ import annotations

from pathlib import Path

from flagz.packs.base import Pack, load_pack

REPO_ROOT = Path(__file__).resolve().parents[3]
DEFAULT_PACKS_DIR = REPO_ROOT / "data" / "packs"


class PackRegistry:
    """Discovers every pack (one manifest.json + images/ dir each) under a packs directory."""

    def __init__(self, packs_dir: Path = DEFAULT_PACKS_DIR) -> None:
        self._packs_dir = packs_dir
        self._packs: dict[str, Pack] = {}

    def load_all(self) -> None:
        self._packs = {}
        for manifest_path in sorted(self._packs_dir.glob("*/manifest.json")):
            pack = load_pack(manifest_path.parent)
            self._packs[pack.id] = pack

    def get(self, pack_id: str) -> Pack:
        return self._packs[pack_id]

    def list(self) -> list[Pack]:
        return list(self._packs.values())
