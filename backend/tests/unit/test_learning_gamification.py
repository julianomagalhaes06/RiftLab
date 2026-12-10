"""Gamificação do estudo: XP por decisão (melhor tentativa), nível, sequência em horário de
Brasília, conquistas, missões da semana e progresso da partida, só de tentativas reais."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta

from riftlab.learning.gamification import AttemptFact, level_for, summarize

NOW = datetime(2026, 11, 11, 15, 0, tzinfo=UTC)  # quarta-feira, 12h em Brasília


def fact(
    decision: uuid.UUID,
    *,
    days_ago: int = 0,
    status: str = "REVEALED",
    hint: int = 0,
    reflected: bool = False,
    lost: bool = False,
    skipped: bool = False,
    match: str = "BR1_1",
    participant: int = 1,
    best: bool = False,
    minutes: int = 0,
    answered_minutes: int | None = None,
) -> AttemptFact:
    return AttemptFact(
        decision_id=decision,
        match_id=match,
        participant_id=participant,
        created_at=NOW - timedelta(days=days_ago) + timedelta(minutes=minutes),
        answered_at=None
        if answered_minutes is None
        else NOW - timedelta(days=days_ago) + timedelta(minutes=answered_minutes),
        status=status,
        skipped=skipped,
        hint_level=hint,
        reflected=reflected,
        lost=lost,
        best=best,
    )


def test_level_curve() -> None:
    assert level_for(0) == (1, 0, 100)
    assert level_for(99) == (1, 99, 100)
    assert level_for(100) == (2, 0, 150)
    assert level_for(260) == (3, 10, 200)


def test_xp_counts_the_best_attempt_per_decision_and_ignores_open_or_skipped() -> None:
    a, b, c = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()
    facts = [
        fact(a, status="ANSWERED"),  # 20
        # 45 (vence a de 20): revelou e refletiu, mas o bônus "sem dica" já não vale, porque a
        # decisão tinha sido respondida antes (10/12/2026)
        fact(a, status="REVEALED", reflected=True),
        fact(b, status="REVEALED", hint=1),  # 30 (revelou com dica)
        fact(c, status="OPEN"),  # 0
        fact(c, status="ANSWERED", skipped=True),  # 0
    ]
    game = summarize(facts, now=NOW, eligible_by_match={})
    assert game["xp"] == 75 and game["studiedDecisions"] == 2
    unlocked = {a["key"] for a in game["achievements"] if a["unlocked"]}
    assert {"first_study", "first_reflection"} <= unlocked and "no_hint_5" not in unlocked


def test_choosing_the_best_item_of_the_challenge_earns_extra_xp() -> None:
    a, b = uuid.uuid4(), uuid.uuid4()
    facts = [
        fact(a, status="ANSWERED", best=True),  # 20 + 15
        fact(b, status="ANSWERED"),  # 20 (respondeu outra opção)
        fact(b, status="ANSWERED", skipped=True, best=False),  # 0
    ]
    assert summarize(facts, now=NOW, eligible_by_match={})["xp"] == 55


def test_streak_survives_until_the_end_of_the_next_day() -> None:
    days = [uuid.uuid4() for _ in range(5)]
    facts = [
        fact(days[0], days_ago=1),
        fact(days[1], days_ago=2),
        fact(days[2], days_ago=3),
        fact(days[3], days_ago=6),
        fact(days[4], days_ago=7),
    ]
    streak = summarize(facts, now=NOW, eligible_by_match={})["streak"]
    assert streak == {"current": 3, "best": 3, "studiedToday": False}
    streak = summarize([*facts, fact(uuid.uuid4())], now=NOW, eligible_by_match={})["streak"]
    assert streak == {"current": 4, "best": 4, "studiedToday": True}
    stale = summarize([fact(uuid.uuid4(), days_ago=2)], now=NOW, eligible_by_match={})["streak"]
    assert stale["current"] == 0 and stale["best"] == 1


def test_full_match_loss_missions_and_match_progress() -> None:
    a, b, other = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()
    facts = [fact(a, lost=True), fact(b, reflected=True), fact(other, match="BR1_2", days_ago=9)]
    game = summarize(facts, now=NOW, eligible_by_match={("BR1_1", 1): {a, b}}, match_id="BR1_1")
    unlocked = {x["key"] for x in game["achievements"] if x["unlocked"]}
    assert {"full_match", "learn_from_loss"} <= unlocked
    assert game["weekStart"] == "2026-11-09"  # segunda-feira
    assert len({m["key"] for m in game["missions"]}) == 3
    # Missões só contam a semana: a decisão de 9 dias atrás fica de fora.
    progress = {m["key"]: m["progress"] for m in game["missions"]}
    if "matches_2" in progress:
        assert progress["matches_2"] == 1
    assert game["match"]["studiedDecisionIds"] == sorted([str(a), str(b)])
    assert game["match"]["xp"] == 40 + 55


def test_bonuses_only_count_on_the_first_answered_attempt_of_a_decision() -> None:
    """Depois do veredito a resposta já é conhecida: refazer o desafio não dá o bônus de melhor
    escolha nem o de revelar sem dica (10/12/2026)."""
    a, b = uuid.uuid4(), uuid.uuid4()
    facts = [
        fact(a, status="ANSWERED", minutes=0),  # 20: errou na primeira
        fact(a, status="REVEALED", best=True, minutes=5),  # 30: acertou já sabendo (sem bônus)
        fact(b, status="REVEALED", best=True, minutes=10),  # 20 + 15 + 10 + 10 = 55
    ]
    assert summarize(facts, now=NOW, eligible_by_match={})["xp"] == 30 + 55


def test_the_answer_time_orders_attempts_not_the_creation_time() -> None:
    """Uma tentativa criada antes, mas respondida depois do veredito de outra, não ganha bônus."""
    a = uuid.uuid4()
    facts = [
        fact(a, status="ANSWERED", best=True, minutes=0, answered_minutes=20),  # criada antes
        fact(a, status="ANSWERED", minutes=5, answered_minutes=6),  # respondida antes
    ]
    assert summarize(facts, now=NOW, eligible_by_match={})["xp"] == 20


def test_streak_counts_every_day_with_study_even_a_repeated_decision() -> None:
    a = uuid.uuid4()
    facts = [
        fact(a, status="ANSWERED", days_ago=2),
        fact(a, status="ANSWERED", days_ago=1),
        fact(a, status="REVEALED", reflected=True, days_ago=0),  # vira a melhor tentativa
    ]
    streak = summarize(facts, now=NOW, eligible_by_match={})["streak"]
    assert (streak["current"], streak["best"], streak["studiedToday"]) == (3, 3, True)


def test_weekly_missions_only_count_decisions_first_studied_this_week() -> None:
    old, new = uuid.uuid4(), uuid.uuid4()
    facts = [
        fact(old, status="ANSWERED", days_ago=9),  # semana passada
        fact(old, status="REVEALED", days_ago=0),  # refeita nesta semana: não conta
        fact(new, status="REVEALED", days_ago=0),
    ]
    missions = {m["key"]: m for m in summarize(facts, now=NOW, eligible_by_match={})["missions"]}
    checked = [key for key in ("study_3", "reveal_3", "matches_2") if key in missions]
    assert checked  # a semana de NOW tem pelo menos uma destas missões
    for key in checked:
        assert missions[key]["progress"] == 1
