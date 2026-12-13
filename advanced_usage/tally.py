"""A running total of model use: calls, the four kinds of token and cost."""

from __future__ import annotations

from dataclasses import dataclass, fields

TOKEN_KINDS = ("input_tokens", "output_tokens", "cache_read_tokens", "cache_write_tokens")


@dataclass
class Tally:
    calls: float = 0.0
    input_tokens: float = 0.0
    output_tokens: float = 0.0
    cache_read_tokens: float = 0.0
    cache_write_tokens: float = 0.0
    cost: float = 0.0

    @property
    def tokens(self) -> float:
        return sum(getattr(self, kind) for kind in TOKEN_KINDS)

    def add(self, other: Tally, share: float = 1.0) -> None:
        """Adds ``share`` (0 to 1) of another tally."""
        for field in fields(self):
            setattr(self, field.name, getattr(self, field.name) + getattr(other, field.name) * share)

    def counts(self) -> dict:
        """Calls and tokens as whole numbers, for the wire."""
        return {
            "calls": round(self.calls),
            "tokens": round(self.tokens),
            **{kind: round(getattr(self, kind)) for kind in TOKEN_KINDS},
        }


Group = dict[str, Tally]


def add_to(group: Group, label: str, tally: Tally, share: float = 1.0) -> None:
    group.setdefault(label, Tally()).add(tally, share)


def by_tokens(group: Group) -> list[tuple[str, Tally]]:
    """A group's entries, the one with the most tokens first."""
    return sorted(group.items(), key=lambda entry: (-entry[1].tokens, entry[0]))
