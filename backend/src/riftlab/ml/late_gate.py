"""Decisão do gate do late game (CC-1503) a partir do relatório do teste único. Puro.

Regras do pré-registro `validation/sprint-15/CC-1503/01-pre-registro.md` (mantidas no
`04-pre-registro-16.23.md`, que passa o gate para o teste do 16.23):
- G1: Δ log-perda (modelo − padrão) em todas as decisões, limite superior do IC 95% < 0.
- G2: Δ acerto@3 nos desvios, limite inferior do IC 95% > 0.
- G3: no 5º+ item, Δ acerto@3 pontual ≥ −0,01 e Δ log-perda pontual < 0.
Frase forte do desvio: taxa observada ≥ 1,25 × a esperada pelo padrão.
"""

from __future__ import annotations

from collections.abc import Mapping
from typing import Any


def decide_gate(
    report: Mapping[str, Any],
    preregistration: str = "validation/sprint-15/CC-1503/01-pre-registro.md",
) -> dict[str, Any]:
    all_ = report["all"]
    deviation = report["deviation"]
    late = report["ordinal:5+"]
    g1 = all_["ci95"]["delta_nll"][1] < 0
    g2 = deviation["ci95"]["delta_hit3"][0] > 0
    point = late["point"]
    g3 = (point["model_hit3"] - point["base_hit3"]) >= -0.01 and (
        point["model_nll"] - point["base_nll"]
    ) < 0
    claims = report.get("deviationClaims") or {}
    observed, expected = claims.get("observedRate"), claims.get("expectedByBase")
    strong = bool(observed is not None and expected and observed >= 1.25 * expected)
    return {
        "G1": g1,
        "G2": g2,
        "G3": g3,
        "passed": bool(g1 and g2 and g3),
        "claimStrong": strong,
        "preregistration": preregistration,
    }


# Auditoria de 01/12/2026 (M4): numa etapa em que o modelo acertou menos que o padrão no teste
# único, a análise serve o padrão. Margem de 1 p.p. (a mesma do G3) para não reagir a empate.
PRIOR_MARGIN = 0.01


def prior_ordinals(report: Mapping[str, Any]) -> list[int]:
    """Ordens de item (3–6) em que o acerto@3 do modelo ficou abaixo do padrão no teste."""
    out = []
    for ordinal in (3, 4, 5, 6):
        point = (report.get(f"ordinal:{ordinal}") or {}).get("point")
        if point and point["model_hit3"] < point["base_hit3"] - PRIOR_MARGIN:
            out.append(ordinal)
    return out


# Treino de 07/12/2026 (pré-registro 05): o candidato só substitui o modelo publicado se, no
# mesmo teste novo, passar no gate e não ficar atrás dele. Margem de 0,5 p.p. no acerto@3.
PROMOTION_HIT3_MARGIN = 0.005


def decide_promotion(
    gate: Mapping[str, Any], compared: Mapping[str, Any], published_gate: Mapping[str, Any]
) -> dict[str, Any]:
    """Candidato (A) × publicado (B) no teste novo (`late_eval.paired`): P1 gate do candidato,
    P2 log-perda pontual de A abaixo da de B, P3 acerto@3 pontual de A ≥ o de B − 0,5 p.p."""
    point = compared["slices"]["all"]["point"]
    p1 = bool(gate["passed"])
    p2 = point["a_nll"] < point["b_nll"]
    p3 = point["a_hit3"] >= point["b_hit3"] - PROMOTION_HIT3_MARGIN
    return {
        "P1": p1,
        "P2": p2,
        "P3": p3,
        "promote": bool(p1 and p2 and p3),
        "candidateGate": dict(gate),
        "publishedGateOnNewTest": dict(published_gate),
        "deltaNll": point["a_nll"] - point["b_nll"],
        "deltaHit3": point["a_hit3"] - point["b_hit3"],
    }


__all__ = [
    "PRIOR_MARGIN",
    "PROMOTION_HIT3_MARGIN",
    "decide_gate",
    "decide_promotion",
    "prior_ordinals",
]
