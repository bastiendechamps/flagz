"""Build a flagz pack (manifest.json + images/) from a Hugging Face image dataset.

Any dataset with an image column and a label column works — this is what makes
new themes (flags, logos, ...) a one-command addition instead of new code.

Example (flags):
    uv run python scripts/build_pack_from_hf.py \\
        --dataset Aniket96/country-flags-dataset \\
        --pack-id flags --label "World Flags" \\
        --image-col image --label-col label --id-col country_code
"""

from __future__ import annotations

import argparse
import json
import re
from pathlib import Path

from datasets import load_dataset
from PIL import Image

from flagz.colors import extract_color_slices

REPO_ROOT = Path(__file__).resolve().parent.parent


def slugify(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")


def rebuild_index(packs_root: Path) -> None:
    """Regenerate the static pack listing the frontend fetches (no backend to serve it)."""
    index = []
    for manifest_path in sorted(packs_root.glob("*/manifest.json")):
        manifest = json.loads(manifest_path.read_text())
        index.append(
            {"id": manifest["id"], "label": manifest["label"], "item_count": len(manifest["items"])}
        )
    (packs_root / "index.json").write_text(json.dumps(index, ensure_ascii=False, indent=2))


def build(
    dataset: str,
    split: str,
    pack_id: str,
    label: str,
    image_col: str,
    label_col: str,
    id_col: str | None,
    out_dir: Path,
    max_colors: int,
    min_ratio: float,
) -> None:
    ds = load_dataset(dataset, split=split, verification_mode="no_checks")
    images_dir = out_dir / "images"
    images_dir.mkdir(parents=True, exist_ok=True)

    items = []
    seen_ids: set[str] = set()
    for row in ds:
        image: Image.Image = row[image_col]
        name: str = row[label_col]
        raw_id = row[id_col] if id_col else name
        item_id = slugify(str(raw_id))
        if item_id in seen_ids:
            item_id = f"{item_id}-{len(seen_ids)}"
        seen_ids.add(item_id)

        filename = f"{item_id}.png"
        image.convert("RGB").save(images_dir / filename)

        colors = extract_color_slices(image, max_colors=max_colors, min_ratio=min_ratio)
        items.append(
            {
                "id": item_id,
                "name": name,
                "image": filename,
                "colors": [{"hex": c.hex, "ratio": c.ratio} for c in colors],
            }
        )

    manifest = {"id": pack_id, "label": label, "items": items}
    (out_dir / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2))
    rebuild_index(out_dir.parent)
    print(f"built pack '{pack_id}': {len(items)} items -> {out_dir}")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--dataset", required=True, help="HF dataset repo id, e.g. Aniket96/country-flags-dataset")
    parser.add_argument("--split", default="train")
    parser.add_argument("--pack-id", required=True, help="short id used in URLs, e.g. flags")
    parser.add_argument("--label", required=True, help="human-readable pack name, e.g. 'World Flags'")
    parser.add_argument("--image-col", default="image")
    parser.add_argument("--label-col", default="label")
    parser.add_argument("--id-col", default=None, help="column to derive item id from (defaults to label)")
    parser.add_argument("--out-dir", type=Path, default=None)
    parser.add_argument("--max-colors", type=int, default=6)
    parser.add_argument("--min-ratio", type=float, default=0.015)
    args = parser.parse_args()

    out_dir = args.out_dir or REPO_ROOT / "data" / "packs" / args.pack_id
    build(
        dataset=args.dataset,
        split=args.split,
        pack_id=args.pack_id,
        label=args.label,
        image_col=args.image_col,
        label_col=args.label_col,
        id_col=args.id_col,
        out_dir=out_dir,
        max_colors=args.max_colors,
        min_ratio=args.min_ratio,
    )


if __name__ == "__main__":
    main()
