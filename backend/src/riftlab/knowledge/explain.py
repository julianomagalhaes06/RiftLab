"""Explicação fundamentada (CC-1505): fatos recuperados e resposta montada deles. Puro.

O ranking decide; a explicação só pode dizer o que está nos fatos. Desde a v3 (auditoria de
01/12/2026, M2), "fatos primeiro": sem pergunta, a resposta é a determinística, instantânea e
montada dos fatos. Com uma pergunta livre, o modelo local só ESCOLHE os fatos que respondem a
ela, devolvendo os rótulos curtos (F1, F2…) da lista. O texto mostrado é sempre o do próprio
fato. Antes ele redigia frases: na CPU do notebook, só 42% passavam no validador, com português
truncado às vezes, e cada resposta levava ~37 s.
"""

from __future__ import annotations

import json
import re
from collections.abc import Mapping, Sequence
from dataclasses import dataclass, field
from typing import Any

from riftlab.knowledge.base import Bm25, KnowledgeBase
from riftlab.profiles.domain import ChampionProfile, ItemProfile

EXPLANATION_VERSION = "explanation_v3"  # v3: fatos primeiro; o modelo só escolhe os fatos
MAX_FACTS = 12
MAX_SENTENCES = 4
MAX_SENTENCE_CHARS = 380
MAX_QUESTION_CHARS = 300


@dataclass(frozen=True, slots=True)
class Fact:
    id: str
    kind: str
    title: str
    text: str
    # Só nas situações parecidas (CASE): amostra, situação e as porcentagens, para a tela.
    breakdown: Mapping[str, Any] | None = field(default=None, compare=False, hash=False)

    def to_payload(self) -> dict[str, Any]:
        payload: dict[str, Any] = {
            "id": self.id,
            "kind": self.kind,
            "title": self.title,
            "text": self.text,
        }
        if self.breakdown is not None:
            payload["breakdown"] = dict(self.breakdown)
        return payload


def gather_facts(
    kb: KnowledgeBase,
    analysis: Mapping[str, Any],
    context: Mapping[str, Any],
    *,
    champion_id: int,
    role: str | None,
    enemy_champion_ids: Sequence[int],
    names: Mapping[int, str | None],
    items: Mapping[int, ItemProfile],
    champions: Mapping[int, ChampionProfile],
) -> list[Fact]:
    """Fatos da decisão, em ordem de importância: resumo do modelo, gatilhos, cartões,
    situações parecidas, itens e habilidades inimigas relevantes."""
    candidates = list(analysis.get("candidates") or [])
    late = analysis.get("late") or {}
    ordinal = int(late.get("ordinal") or 0)
    facts: list[Fact] = []
    if not candidates:
        return facts
    top = candidates[0]
    default = next((c for c in candidates if c.get("isDefault")), None)

    def name(candidate: Mapping[str, Any]) -> str:
        return kb.item_name(int(candidate["itemId"]), candidate.get("name"))

    summary = (
        f"Para esta partida, o {ordinal}º item principal mais indicado é {name(top)}"
        + (f" ({top['probability']:.0%})" if isinstance(top.get("probability"), float) else "")
        + "."
    )
    if default is not None and default["itemId"] != top["itemId"]:
        summary += f" O item mais comum para este campeão nesta etapa é {default.get('name')}" + (
            f" ({default['baseProbability']:.0%} no padrão)."
            if isinstance(default.get("baseProbability"), float)
            else "."
        )
    facts.append(Fact("analysis:summary", "ANALYSIS", "Resultado da análise", summary))
    for candidate in candidates:
        for explanation in candidate.get("explanations") or []:
            source = str(explanation.get("source", ""))
            if ".m_" in source or source.startswith("late_analysis_v1."):
                facts.append(
                    Fact(
                        f"trigger:{candidate['itemId']}:{source.rsplit('.', 1)[-1]}",
                        "TRIGGER",
                        f"Gatilho de {name(candidate)}",
                        str(explanation["text"]),
                    )
                )
    context_with_ordinal = {**context, "ordinal": ordinal}
    focus = [top] + ([default] if default is not None and default is not top else [])
    seen_cards: set[str] = set()
    for candidate in focus:
        profile = items.get(int(candidate["itemId"]))
        if profile is None:
            continue
        for card in kb.cards:
            if card.id in seen_cards:
                continue
            if card.triggered(context_with_ordinal) and card.fits(profile.mechanics, profile.stats):
                card_chunk = card.chunk()
                facts.append(Fact(card_chunk.id, "CARD", card_chunk.title, card_chunk.text))
                seen_cards.add(card.id)
    for candidate in focus:
        case = kb.case_fact(champion_id, role, ordinal, context, int(candidate["itemId"]), names)
        if case is not None:
            facts.append(
                Fact(case["id"], "CASE", case["title"], case["text"], case.get("breakdown"))
            )
    for candidate in focus:
        chunk = kb.chunks.get(f"item:{candidate['itemId']}")
        if chunk is not None:
            facts.append(Fact(chunk.id, "ITEM", chunk.title, chunk.text))
    if "antiheal" in seen_cards:
        healers = [c for c in enemy_champion_ids if "HEALING" in champions.get(c, _NO).traits]
        for champion in healers[:2]:
            evidence = set(champions[champion].evidence.get("HEALING", ()))
            for slot in ("P", "Q", "W", "E", "R"):
                chunk = kb.chunks.get(f"ability:{champion}:{slot}")
                if chunk is not None and any(name in chunk.title for name in evidence):
                    facts.append(Fact(chunk.id, "ABILITY", chunk.title, chunk.text))
                    break
    unique: dict[str, Fact] = {}
    for fact in facts:
        unique.setdefault(fact.id, fact)
    return list(unique.values())[:MAX_FACTS]


_NO = ChampionProfile(0, "", (), 0, 0, 0, 0, 0.0)


def question_facts(
    kb: KnowledgeBase, question: str, base: Sequence[Fact], limit: int = 3
) -> list[Fact]:
    """Trechos extras para uma pergunta livre (BM25 sobre itens, habilidades e cartões)."""
    have = {f.id for f in base}
    index = Bm25(list(kb.chunks.values()))
    extra = [
        Fact(c.id, c.kind, c.title, c.text)
        for c in index.search(question, limit + len(have))
        if c.id not in have
    ]
    return extra[:limit]


def deterministic_answer(facts: Sequence[Fact]) -> list[dict[str, Any]]:
    """Até 4 frases: resumo, gatilhos, um cartão e uma situação parecida, sempre com a fonte."""
    out: list[dict[str, Any]] = []
    by_kind: dict[str, list[Fact]] = {}
    for fact in facts:
        by_kind.setdefault(fact.kind, []).append(fact)
    seen: set[str] = set()
    for kind, take in (("ANALYSIS", 1), ("TRIGGER", 2), ("CARD", 1), ("CASE", 1)):
        taken = 0
        for fact in by_kind.get(kind, []):
            text = fact_sentence(fact)
            if taken >= take or text in seen:  # o mesmo gatilho registrado para dois itens
                continue
            seen.add(text)
            taken += 1
            out.append({"text": text, "sources": [fact.id]})
    return out[: MAX_SENTENCES + 1]


def fact_label(index: int) -> str:
    """Rótulo do fato na posição `index` (0-based) da lista enviada ao modelo."""
    return f"F{index + 1}"


_LABEL = re.compile(r"\[?\s*[Ff](\d{1,2})\s*\]?")


def fact_sentence(fact: Fact) -> str:
    """O texto do fato como frase de resposta: sem a linha de fonte e cortado numa frase inteira
    quando passa de MAX_SENTENCE_CHARS (descrições de item e habilidade são longas)."""
    text = fact.text.split(" Fonte:")[0].strip()
    if len(text) <= MAX_SENTENCE_CHARS:
        return text
    cut = text[:MAX_SENTENCE_CHARS]
    end = max(cut.rfind(". "), cut.rfind("; "))
    return cut[: end + 1] if end > 80 else cut.rsplit(" ", 1)[0] + "…"


def build_selection_prompt(
    facts: Sequence[Fact], question: str, ordinal: int
) -> list[dict[str, str]]:
    """Mensagens para o modelo escolher, entre os fatos numerados, os que respondem à pergunta."""
    numbered = "\n".join(f"[{fact_label(i)}] {f.text}" for i, f in enumerate(facts))
    return [
        {
            "role": "system",
            "content": (
                "Você ajuda um jogador de League of Legends a entender uma decisão de compra. "
                "Recebe fatos numerados (F1, F2, F3...) e uma pergunta. Escolha os fatos que "
                "respondem à pergunta, do mais ao menos relevante, no máximo 4. Se nenhum fato "
                "responde, devolva a lista vazia. Não escreva texto: responda apenas JSON, por "
                'exemplo {"fatos":["F2","F5"]} ou {"fatos":[]}.'
            ),
        },
        {
            "role": "user",
            "content": f"Fatos:\n{numbered}\n\nDecisão: {ordinal}º item principal.\n"
            f"Pergunta: {question}",
        },
    ]


def parse_selection(raw: str, facts: Sequence[Fact]) -> tuple[list[Fact], list[str]]:
    """(fatos escolhidos na ordem dada, sem repetir; códigos de problema). Aceita o rótulo (F1…)
    ou o id real; rótulo fora da lista é ignorado e contado."""
    by_id = {f.id: f for f in facts}
    try:
        payload = json.loads(raw.strip())
    except ValueError:
        return [], ["INVALID_JSON"]
    labels = payload.get("fatos") if isinstance(payload, dict) else None
    if not isinstance(labels, list):
        return [], ["INVALID_SHAPE"]
    chosen: list[Fact] = []
    problems: list[str] = []
    for label in labels[:MAX_SENTENCES]:
        fact: Fact | None = None
        if isinstance(label, str) and label in by_id:
            fact = by_id[label]
        elif isinstance(label, str) and (match := _LABEL.fullmatch(label.strip())):
            index = int(match.group(1)) - 1
            fact = facts[index] if 0 <= index < len(facts) else None
        if fact is None:
            problems.append("UNKNOWN_FACT")
        elif fact_sentence(fact) not in {fact_sentence(c) for c in chosen}:
            chosen.append(fact)  # sem repetir a mesma frase (gatilho igual de dois itens)
    return chosen, problems


__all__ = [
    "EXPLANATION_VERSION",
    "MAX_QUESTION_CHARS",
    "Fact",
    "build_selection_prompt",
    "deterministic_answer",
    "fact_label",
    "fact_sentence",
    "gather_facts",
    "parse_selection",
    "question_facts",
]
