from __future__ import annotations

import random
import time
import uuid
from dataclasses import dataclass

from flagz.domain import ColorSlice
from flagz.packs.base import Pack

_ROUND_TTL_SECONDS = 300.0


@dataclass(frozen=True)
class Choice:
    id: str
    name: str


@dataclass(frozen=True)
class Round:
    round_id: str
    pack_id: str
    colors: list[ColorSlice]
    choices: list[Choice]


@dataclass(frozen=True)
class GuessResult:
    correct: bool
    correct_item: Choice


class GameEngine:
    """Picks rounds and grades guesses. Rounds are single-use, expiring server-side tokens."""

    def __init__(self, round_ttl_seconds: float = _ROUND_TTL_SECONDS) -> None:
        self._round_ttl_seconds = round_ttl_seconds
        self._rounds: dict[str, tuple[str, str, float]] = {}

    def _evict_expired(self) -> None:
        now = time.time()
        expired = [rid for rid, (_, _, expires_at) in self._rounds.items() if expires_at < now]
        for rid in expired:
            del self._rounds[rid]

    def new_round(self, pack: Pack, num_choices: int = 4) -> Round:
        self._evict_expired()
        num_choices = max(2, min(num_choices, len(pack.items)))
        answer = random.choice(pack.items)
        pool = [item for item in pack.items if item.id != answer.id]
        distractors = random.sample(pool, num_choices - 1)
        choices = [Choice(id=item.id, name=item.name) for item in (*distractors, answer)]
        random.shuffle(choices)

        round_id = uuid.uuid4().hex
        self._rounds[round_id] = (pack.id, answer.id, time.time() + self._round_ttl_seconds)

        return Round(round_id=round_id, pack_id=pack.id, colors=answer.colors, choices=choices)

    def check_guess(self, pack: Pack, round_id: str, item_id: str) -> GuessResult:
        entry = self._rounds.pop(round_id, None)
        if entry is None or entry[0] != pack.id:
            raise KeyError(round_id)
        _, correct_id, _ = entry
        correct_item = pack.get_item(correct_id)
        return GuessResult(
            correct=item_id == correct_id,
            correct_item=Choice(id=correct_item.id, name=correct_item.name),
        )
