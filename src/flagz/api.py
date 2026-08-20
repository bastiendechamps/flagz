from __future__ import annotations

from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from flagz.game import GameEngine
from flagz.packs.registry import PackRegistry

WEB_DIR = Path(__file__).resolve().parent / "web"

app = FastAPI(title="flagz")
registry = PackRegistry()
registry.load_all()
engine = GameEngine()


class PackOut(BaseModel):
    id: str
    label: str
    item_count: int


class ColorSliceOut(BaseModel):
    hex: str
    ratio: float


class ChoiceOut(BaseModel):
    id: str
    name: str


class RoundOut(BaseModel):
    round_id: str
    pack_id: str
    colors: list[ColorSliceOut]
    choices: list[ChoiceOut]


class GuessIn(BaseModel):
    round_id: str
    item_id: str


class GuessOut(BaseModel):
    correct: bool
    correct_item: ChoiceOut


def _get_pack(pack_id: str):
    try:
        return registry.get(pack_id)
    except KeyError:
        raise HTTPException(status_code=404, detail=f"unknown pack: {pack_id}") from None


@app.get("/api/packs", response_model=list[PackOut])
def list_packs() -> list[PackOut]:
    return [PackOut(id=p.id, label=p.label, item_count=len(p.items)) for p in registry.list()]


@app.get("/api/packs/{pack_id}/round", response_model=RoundOut)
def new_round(pack_id: str, choices: int = 4) -> RoundOut:
    pack = _get_pack(pack_id)
    round_ = engine.new_round(pack, num_choices=choices)
    return RoundOut(
        round_id=round_.round_id,
        pack_id=round_.pack_id,
        colors=[ColorSliceOut(hex=c.hex, ratio=c.ratio) for c in round_.colors],
        choices=[ChoiceOut(id=c.id, name=c.name) for c in round_.choices],
    )


@app.post("/api/packs/{pack_id}/guess", response_model=GuessOut)
def guess(pack_id: str, body: GuessIn) -> GuessOut:
    pack = _get_pack(pack_id)
    try:
        result = engine.check_guess(pack, body.round_id, body.item_id)
    except KeyError:
        raise HTTPException(status_code=404, detail="unknown or expired round") from None
    return GuessOut(
        correct=result.correct,
        correct_item=ChoiceOut(id=result.correct_item.id, name=result.correct_item.name),
    )


app.mount("/", StaticFiles(directory=WEB_DIR, html=True), name="web")
