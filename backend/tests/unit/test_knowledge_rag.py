"""CC-1505: cartões por gatilho, busca BM25, agregados com amostra mínima e a explicação
montada dos fatos (v3: o modelo só escolhe os fatos)."""

from __future__ import annotations

import json
from pathlib import Path

from riftlab.knowledge.base import (
    MIN_CHAMPION_CASES,
    Bm25,
    Chunk,
    KnowledgeBase,
    build_cases,
    load_cards,
    plain,
)
from riftlab.knowledge.explain import (
    Fact,
    build_selection_prompt,
    deterministic_answer,
    fact_sentence,
    parse_selection,
)
from riftlab.ml.late_gate import decide_gate

ROOT = Path(__file__).resolve().parents[3]
if not (ROOT / "configs").is_dir():
    ROOT = Path(__file__).resolve().parents[2]
CARDS = ROOT / "configs" / "knowledge" / "cards-v1.yaml"


def test_cards_trigger_only_when_condition_holds_and_item_fits():
    _, cards = load_cards(CARDS)
    antiheal = next(c for c in cards if c.id == "antiheal")
    assert antiheal.triggered({"enemy_healers": 2.0})
    assert not antiheal.triggered({"enemy_healers": 1.0, "enemy_items_sustain": 0.0})
    assert not antiheal.triggered({"enemy_healers": float("nan")})
    assert antiheal.fits({"ANTIHEAL"}, {}) and not antiheal.fits({"STASIS"}, {"ad": 60})
    armor = next(c for c in cards if c.id == "armor_vs_physical")
    assert armor.fits(set(), {"armor": 45.0}) and not armor.fits(set(), {"armor": 10.0})


def test_plain_text_and_bm25_prefer_matching_chunks():
    assert plain("<stats>35 Dano</stats><br><br>Feridas") == "35 Dano. Feridas."
    chunks = [
        Chunk("item:1", "ITEM", "Lembrete Mortal", "Aplica Feridas Dolorosas e penetração."),
        Chunk("item:2", "ITEM", "Ampulheta", "Entra em Estase por alguns segundos."),
    ]
    found = Bm25(chunks).search("feridas contra cura", limit=1)
    assert [c.id for c in found] == ["item:1"]


def row(target: int, champion: int = 7, split: str = "train") -> dict:
    return {
        "split": split,
        "targetLegal": True,
        "championId": champion,
        "role": "TOP",
        "ordinal": 5,
        "targetItemId": target,
        "context": {"enemy_healers": 3.0},
    }


def test_cases_keep_only_cells_with_minimum_sample(tmp_path: Path):
    rows = [row(10)] * (MIN_CHAMPION_CASES - 1) + [row(20, champion=8)] * MIN_CHAMPION_CASES
    cases = build_cases(rows + [row(99, split="validation")])
    assert "7|5|cura" not in cases["champion"] and cases["champion"]["8|5|cura"]["_n"] == 20
    (tmp_path / "knowledge.json").write_text(json.dumps({"patch": "16.19", "chunks": []}))
    (tmp_path / "cases.json").write_text(json.dumps(cases))
    kb = KnowledgeBase.load(tmp_path, CARDS)
    fact = kb.case_fact(8, "TOP", 5, {"enemy_healers": 3.0}, 20, {20: "Item X"})
    assert (
        fact is not None and "Em 20 decisões parecidas" in fact["text"] and "100%" in fact["text"]
    )
    assert fact["breakdown"] == {  # os mesmos números da frase, como dado para as barras
        "sample": 20,
        "scope": "champion",
        "situation": fact["text"].split("(")[1].split(")")[0],
        "items": [{"itemId": 20, "name": "Item X", "share": 1.0}],
        "focus": {"itemId": 20, "name": "Item X", "share": 1.0},
    }
    assert "card:antiheal" in kb.chunks


FACTS = [
    Fact(
        "analysis:summary",
        "ANALYSIS",
        "Resultado",
        "Para esta partida, o 5º item é Lembrete Mortal (41%).",
    ),
    Fact("trigger:3033:m", "TRIGGER", "Gatilho", "O time inimigo tem 3 campeões com cura no kit."),
    Fact("card:antiheal", "CARD", "Cura", "Feridas Dolorosas reduzem a cura. Fonte: oficial."),
]


def test_deterministic_answer_uses_the_facts_without_the_source_line():
    answer = deterministic_answer(FACTS)
    assert answer[0]["sources"] == ["analysis:summary"]
    assert answer[-1] == {"text": "Feridas Dolorosas reduzem a cura.", "sources": ["card:antiheal"]}


def test_gate_requires_all_three_rules():
    def report(nll_hi: float, dev_lo: float, late_hit: float, late_nll: float) -> dict:
        return {
            "all": {"ci95": {"delta_nll": [-0.2, nll_hi]}},
            "deviation": {"ci95": {"delta_hit3": [dev_lo, 0.1]}},
            "ordinal:5+": {
                "point": {
                    "model_hit3": late_hit,
                    "base_hit3": 0.5,
                    "model_nll": late_nll,
                    "base_nll": 2.0,
                }
            },
            "deviationClaims": {"observedRate": 0.3, "expectedByBase": 0.2},
        }

    passed = decide_gate(report(-0.01, 0.02, 0.55, 1.9))
    assert passed["passed"] and passed["claimStrong"]
    assert not decide_gate(report(0.01, 0.02, 0.55, 1.9))["passed"]
    assert not decide_gate(report(-0.01, -0.01, 0.55, 1.9))["passed"]
    assert not decide_gate(report(-0.01, 0.02, 0.48, 1.9))["passed"]


def test_selection_prompt_numbers_the_facts_and_asks_only_for_labels():
    """v3 (auditoria de 01/12/2026): o modelo redigia frases (42% aceitas, português truncado);
    agora só escolhe os fatos, e o texto mostrado é o do próprio fato."""
    system, user = build_selection_prompt(FACTS, "por que não Ampulheta?", 5)
    assert '{"fatos":["F2","F5"]}' in system["content"] and "frases" not in system["content"]
    assert user["content"].splitlines()[1].startswith("[F1] Para esta partida")
    assert user["content"].endswith("Pergunta: por que não Ampulheta?")


def test_selection_maps_labels_to_facts_in_order_and_ignores_the_rest():
    chosen, problems = parse_selection('{"fatos":["F2","[F3]","f2","F9"]}', FACTS)
    assert [f.id for f in chosen] == ["trigger:3033:m", "card:antiheal"]  # sem repetir o F2
    assert problems == ["UNKNOWN_FACT"]
    assert parse_selection('{"fatos":["id","F1"]}', FACTS)[1] == ["UNKNOWN_FACT"]
    many = parse_selection('{"fatos":["F1","F2","F3","F1","F2"]}', FACTS)[0]
    assert len(many) == 3  # no máximo 4 rótulos lidos, como no esquema do sidecar
    assert parse_selection('{"fatos":[]}', FACTS) == ([], [])
    assert parse_selection("não é json", FACTS) == ([], ["INVALID_JSON"])
    assert parse_selection('{"frases":[]}', FACTS) == ([], ["INVALID_SHAPE"])


def test_long_item_text_is_cut_at_a_whole_sentence():
    long = Fact("item:1", "ITEM", "Item", "Primeira frase do item. " + "Detalhe longo. " * 40)
    sentence = fact_sentence(long)
    assert sentence.startswith("Primeira frase do item.") and sentence.endswith(".")
    assert len(sentence) <= 380


def test_same_sentence_from_two_facts_is_shown_once():
    """Validação em 01/12/2026: "Seu time está 5493 de ouro atrás." aparecia duas vezes, porque o
    mesmo gatilho fica registrado para dois itens com ids diferentes."""
    gold = "Seu time está 5493 de ouro atrás."
    facts = [
        Fact("trigger:6653:team_gold_diff", "TRIGGER", "Liandry", gold),
        Fact("trigger:3065:team_gold_diff", "TRIGGER", "Semblante", gold),
        Fact("card:behind_gold", "CARD", "Atrás no ouro", "Atributos defensivos ajudam."),
    ]
    chosen, _ = parse_selection('{"fatos":["F1","F2","F3"]}', facts)
    assert [f.id for f in chosen] == ["trigger:6653:team_gold_diff", "card:behind_gold"]
    shown = [sentence["text"] for sentence in deterministic_answer(facts)]
    assert shown == [gold, "Atributos defensivos ajudam."]
