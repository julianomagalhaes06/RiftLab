"""CC-1501: seleção v3 — contexto do item principal na âncora de compromisso."""

from __future__ import annotations

from test_evaluation import (
    CATALOG_ROW,
    MATCH,
    PARTICIPANTS,
    TABLE,
    _buy,
    _ev,
    _scope,
    _states,
)

from riftlab.decisions.anchoring import anchor_points
from riftlab.decisions.selection import evaluate_decision


def _points(events, scope, restored=None):
    states = _states(events)
    points = [
        evaluate_decision(
            s,
            participants=PARTICIPANTS,
            match=MATCH,
            catalog=CATALOG_ROW,
            classification=TABLE,
            scope=scope,
        )
        for s in states
    ]
    return states, anchor_points(
        states,
        points,
        participants=PARTICIPANTS,
        match=MATCH,
        classification=TABLE,
        scope=scope,
        restored=restored,
    )


def test_first_main_item_keeps_the_purchase_instant_and_the_second_uses_the_anchor():
    # 1º item: 1001 + 1002 -> 3001. Depois 1001 (componente do 3002) e 3002.
    events = [
        _buy(0, 60_000, 1001),
        _buy(1, 61_000, 1002),
        _buy(2, 62_000, 3001),
        _buy(3, 300_000, 1001),
        _buy(4, 420_000, 3002),
    ]
    states, out = _points(events, _scope())
    first, second = [(p, a) for p, a in out]
    assert first[1] is None and first[0].main_item_ordinal == 1
    point, anchor = second
    assert anchor is not None and anchor.event_source_index == 3  # 1ª compra depois do 3001
    assert anchor.timestamp_ms == 300_000 and point.event_source_index == 4
    assert point.eligible and point.main_item_ordinal == 2
    # Na âncora o componente do 3002 ainda não estava no inventário.
    assert point.features is not None
    assert point.features.values["inventory_items"] == [[3001, 1]]


def test_late_scope_ignores_champion_and_role_only_from_the_late_ordinal():
    events = [
        _buy(0, 60_000, 3002),
        _buy(1, 200_000, 3003),
        _buy(2, 400_000, 1001),
        _buy(3, 500_000, 3001),
    ]
    other_champion = _scope(champion_ids=frozenset({999}), late_from_ordinal=3)
    _, out = _points(events, other_champion)
    ordinals = {p.main_item_ordinal: p for p, _ in out}
    assert not ordinals[2].eligible  # 2º item: o campeão está fora do recorte
    assert any(r.code == "OUT_OF_SCOPE" for r in ordinals[2].reasons)
    assert ordinals[3].eligible and ordinals[3].reasons == ()  # 3º item: qualquer campeão


# Troca de amuleto desfeita na forma da Riot (beforeId=0, afterId=amuleto, 0 de ouro): o estado
# guarda o item 0 e, sem o item do evento, nenhuma compra seguinte tinha análise.
TRINKET_UNDO = [
    _buy(0, 10_000, 3340),
    _ev(1, 11_000, "ITEM_UNDO", participantId=1, beforeId=0, afterId=3340, goldGain=0),
    _buy(2, 60_000, 3002),
    _buy(3, 200_000, 2003),
    _buy(4, 300_000, 3003),
    _buy(5, 400_000, 1001),
    _buy(6, 500_000, 3001),
]


def test_trinket_undo_named_by_its_event_leaves_later_items_analyzable():
    _, blocked = _points(TRINKET_UNDO, _scope())
    later = [(p, a) for p, a in blocked if p.main_item_ordinal in (2, 3)]
    assert len(later) == 2
    assert all(not p.eligible for p, _ in later)
    assert all(r.code == "INVENTORY_UNCERTAIN" for p, _ in later for r in p.reasons)

    _, fixed = _points(TRINKET_UNDO, _scope(), restored={1: 3340})
    later = [(p, a) for p, a in fixed if p.main_item_ordinal in (2, 3)]
    assert [p.eligible for p, _ in later] == [True, True]
    assert all(a is not None and a.tolerated and a.removed_item_ids == (3340,) for _, a in later)


def test_uncertain_late_item_blames_the_inventory_not_champion_or_role():
    other_champion = _scope(champion_ids=frozenset({999}), late_from_ordinal=3)
    _, out = _points(TRINKET_UNDO, other_champion)
    third = next(p for p, _ in out if p.main_item_ordinal == 3)
    assert not third.eligible
    assert [r.code for r in third.reasons] == ["INVENTORY_UNCERTAIN"]
