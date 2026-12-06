"""Desafio de prática (study_v2): o melhor item e distratores coerentes, nota e veredito."""

from __future__ import annotations

import uuid
from typing import Any

from riftlab.learning.application import _verdict, practice_options
from riftlab.learning.models import LearningAttemptModel


def _entry(item: int, *, fit: float = 0.0, p: float | None = None, why: str | None = None):
    return {
        "itemId": item,
        "name": f"Item {item}",
        "remainingCost": 1000 + item,
        "tags": [],
        "objectiveFit": fit,
        "probability": p,
        "objectiveWhy": why,
    }


def _analysis(main: list[dict[str, Any]], pool: list[dict[str, Any]]) -> dict[str, Any]:
    return {"candidates": main, "practicePool": pool}


def test_best_is_first_of_analysis_and_distractors_serve_the_objective() -> None:
    main = [_entry(1, fit=1.2, p=0.19, why="425 de Vida"), _entry(2, fit=0.9, p=0.12), _entry(3)]
    pool = [_entry(10, fit=0.0, p=0.08), _entry(11, fit=0.7, p=0.06), _entry(12, fit=0.6, p=0.04)]
    options = practice_options(_analysis(main, pool), "SURVIVAL")
    assert [(o["itemId"], o["grade"]) for o in options] == [
        (1, "BEST"),
        (11, "WEAK"),  # plausível que serve ao objetivo, com chance menor
        (12, "WEAK"),
        (2, "GOOD"),  # o 2º da análise: boa resposta, mas não a melhor
    ]
    assert options[0]["share"] == 0.19 and options[0]["why"] == "425 de Vida"
    assert 10 not in {o["itemId"] for o in options}  # não serve à sobrevivência


def test_with_an_objective_the_best_is_the_item_the_analysis_marks_for_it() -> None:
    """Mordekaiser com Sobrevivência: a análise marca Semblante (3º por chance) como o item do
    objetivo; ele é o melhor do desafio e o 1º por chance vira uma resposta boa."""
    main = [_entry(1, fit=1.0, p=0.19), _entry(2, fit=0.7, p=0.19), _entry(3, fit=1.6, p=0.10)]
    main[2]["isObjectivePick"] = True
    pool = [_entry(10, fit=0.7, p=0.14), _entry(11, fit=0.6, p=0.07)]
    options = practice_options(_analysis(main, pool), "SURVIVAL")
    assert [(o["itemId"], o["grade"]) for o in options] == [
        (3, "BEST"),
        (10, "WEAK"),
        (11, "WEAK"),
        (1, "GOOD"),
    ]
    # Equilibrado ignora a marca: o melhor é o 1º da análise.
    assert practice_options(_analysis(main, pool), "BALANCED")[0]["itemId"] == 1


def test_without_fitting_pool_items_the_analysis_completes_then_any_plausible() -> None:
    main = [_entry(1), _entry(2), _entry(3)]
    pool = [_entry(10, p=0.05)]
    options = practice_options(_analysis(main, pool), "DAMAGE")
    assert [(o["itemId"], o["grade"]) for o in options] == [
        (1, "BEST"),
        (2, "GOOD"),
        (3, "GOOD"),
        (10, "WEAK"),
    ]


def test_balanced_counts_every_plausible_item_and_no_candidates_means_no_options() -> None:
    options = practice_options(
        _analysis([_entry(1)], [_entry(10), _entry(11), _entry(12)]), "BALANCED"
    )
    assert [o["itemId"] for o in options] == [1, 10, 11, 12]
    assert practice_options(_analysis([], [_entry(10)]), "BALANCED") == []


def _row(status: str, selected: int | None, skipped: bool = False, graded: bool = True):
    options = [{"itemId": 1, "grade": "BEST"}, {"itemId": 2, "grade": "WEAK"}]
    if not graded:
        options = [{"itemId": 1}, {"itemId": 2}]
    return LearningAttemptModel(
        id=uuid.uuid4(), status=status, selected_item_id=selected, skipped=skipped, options=options
    )


def test_verdict_only_after_answering_and_only_for_graded_attempts() -> None:
    assert _verdict(_row("OPEN", None)) is None
    assert _verdict(_row("ANSWERED", 2)) == {"grade": "WEAK", "bestItemId": 1}
    assert _verdict(_row("REVEALED", 1)) == {"grade": "BEST", "bestItemId": 1}
    assert _verdict(_row("ANSWERED", None, skipped=True)) == {"grade": "SKIPPED", "bestItemId": 1}
    assert _verdict(_row("ANSWERED", 1, graded=False)) is None  # study_v1
