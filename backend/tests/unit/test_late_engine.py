"""CC-1504: escolha do artefato por patch e frases de gatilho com os números reais."""

from __future__ import annotations

from pathlib import Path

import numpy as np

from riftlab.ranking.late_engine import TRIGGERS, LateSetup, _explain, _latest_dir


def test_nearest_patch_wins_and_ties_go_to_the_earlier(tmp_path: Path):
    for patch in ("16.19", "16.23"):
        (tmp_path / "late" / patch).mkdir(parents=True)
        (tmp_path / "late" / patch / "prior.json").write_text("{}")
    chosen = {p: _latest_dir(tmp_path, p)[0] for p in ("16.19", "16.20", "16.21", "16.22")}
    assert chosen == {"16.19": "16.19", "16.20": "16.19", "16.21": "16.19", "16.22": "16.23"}
    assert _latest_dir(tmp_path, "DEMO-1") is None


def test_trigger_sentences_use_context_numbers_and_skip_without_data():
    antiheal = TRIGGERS["m_antiheal_vs_sustain"]
    text = antiheal({"enemy_healers": 3.0, "enemy_items_sustain": 18.0}, "Lembrete Mortal")
    assert text == (
        "O time inimigo tem 3 campeões com cura no kit e 18% de vampirismo em itens; "
        "Lembrete Mortal aplica Feridas Dolorosas."
    )
    assert antiheal({"enemy_healers": 0.0, "enemy_items_sustain": 0.0}, "X") is None
    armor = TRIGGERS["m_armor_vs_physical"]
    assert armor({"enemy_magic_share": 0.8}, "X") is None  # dano mágico: frase de armadura não cabe
    assert "70% físico" in armor({"enemy_magic_share": 0.3, "enemy_items_ad": 250.0}, "X")


class _Model:
    feature_names_ = ["m_armor_vs_physical", "m_mr_vs_magic", "enemy_items_armor", "team_gold_diff"]


class _Artifact:
    """Como no caso real do Tormento de Liandry: sem armadura (valor 0), mas com o maior SHAP
    em m_armor_vs_physical por interação com as outras features."""

    model = _Model()

    def contributions_with_values(self, row):
        shap = np.array([[0.9, 0.5, 0.4, 0.1], [0.0, 0.0, 0.0, 0.0]])
        values = {
            "m_armor_vs_physical": np.array([0.0, 0.0]),
            "m_mr_vs_magic": np.array([25.0, 0.0]),
            "m_armorpen_vs_armor": np.array([0.0, 0.0]),
            "team_gold_diff": np.array([-5000.0, -5000.0]),
        }
        return [6653, 3073], shap, values

    def contributions(self, row):
        ids, shap, _values = self.contributions_with_values(row)
        return ids, shap


def test_sentences_only_claim_what_the_item_has():
    """Auditoria de 01/12/2026: 103 de 276 frases atribuíam ao item uma propriedade que ele não
    tem ("Tormento de Liandry dá Armadura") e 66 citavam um contexto sem relação com ele."""
    setup = LateSetup(_Artifact(), None, True, "16.23", True)
    context = {
        "enemy_magic_share": 0.4,
        "enemy_items_ad": 135.0,
        "enemy_items_ap": 80.0,
        "enemy_items_armor": 105.0,
        "team_gold_diff": -5000.0,
    }
    out = _explain(setup, {"context": context}, [6653, 3073], 6653, 3073, {6653: "Item X"})
    texts = [o["text"] for o in out]
    assert not any("dá Armadura" in t for t in texts)
    assert not any("de Armadura em itens" in t for t in texts)  # sem penetração de armadura
    assert texts == ["Seu time está 5000 de ouro atrás."]


# M1 (auditoria de 01/12/2026): objetivo do jogador sobre todos os candidatos plausíveis.
from types import SimpleNamespace  # noqa: E402

from riftlab.profiles.domain import ItemProfile  # noqa: E402
from riftlab.ranking.late_engine import (  # noqa: E402
    champion_lean,
    late_candidates,
    objective_fit,
    objective_pick,
)

ITEMS = {
    1: ItemProfile(1, {"ad": 55.0, "crit": 25.0}, frozenset()),  # dano físico
    2: ItemProfile(2, {"ap": 110.0, "magic_pen": 15.0}, frozenset()),  # dano mágico forte
    3: ItemProfile(3, {"ap": 20.0}, frozenset()),  # dano mágico fraco (Mejai)
    4: ItemProfile(4, {"armor": 75.0, "hp": 150.0}, frozenset()),
    5: ItemProfile(5, {"mr": 60.0, "hp": 400.0}, frozenset()),
}
PROFILES = SimpleNamespace(items=ITEMS)


def _setup(artifact=None):
    return LateSetup(artifact, PROFILES, True, "16.23", True)


def test_champion_lean_comes_from_what_the_champion_buys():
    """As notas do Data Dragon dizem que a Qiyana é mágica; o padrão dela é todo físico."""
    assert champion_lean([1, 2], [0.8, 0.1], ITEMS) == "AD"
    assert champion_lean([1, 2], [0.1, 0.7], ITEMS) == "AP"
    assert champion_lean([1, 2], [0.4, 0.4], ITEMS) == "MISTO"


def test_champion_lean_prefers_the_champions_own_purchases_over_the_smoothed_stage():
    """Mordekaiser (06/12/2026): no padrão suavizado com o topo, a Hexoplaca deixava o 3º item
    MISTO (AP 0,37 x AD 0,28); as compras dele mesmo são 74 de AP contra 25 de AD."""
    smoothed = ([1, 2], [0.28, 0.37])
    assert champion_lean(*smoothed, ITEMS) == "MISTO"
    assert champion_lean(*smoothed, ITEMS, {2: 74, 1: 25}) == "AP"
    # Pouca compra própria (campeão raro): vale o padrão desta etapa.
    assert champion_lean(*smoothed, ITEMS, {2: 9, 1: 1}) == "MISTO"


def test_damage_pick_follows_the_champions_own_purchases():
    """Com o padrão suavizado MISTO, o item físico de Dano vencia o mágico; com as compras do
    próprio campeão (AP), o item de Dano é o de Poder de Habilidade."""
    from collections import Counter

    class _OwnPrior:
        champion_counts = {(82, 3): Counter({2: 45, 1: 21}), (82, 4): Counter({2: 22, 1: 3})}

    row = {"context": {"enemy_magic_share": 0.3}, "championId": 82}
    ids, base, probs = [1, 2], [0.28, 0.37], [0.30, 0.25]
    mixed = objective_pick(_setup(), row, ids, probs, base, "DAMAGE")
    own = objective_pick(
        _setup(SimpleNamespace(prior=_OwnPrior())), row, ids, probs, base, "DAMAGE"
    )
    assert mixed is not None and mixed[0] == 1  # antes: o físico
    assert own == (2, "110 de Poder de Habilidade e 15 de Penetração Mágica")


def test_survival_fit_follows_the_enemy_damage_type():
    armor_fit, armor_why = objective_fit(ITEMS[4], "SURVIVAL", "AD", 0.8)
    mr_fit, mr_why = objective_fit(ITEMS[5], "SURVIVAL", "AD", 0.8)
    assert mr_fit > armor_fit
    assert mr_why == "60 de Resistência Mágica e 400 de Vida"
    assert "Armadura" not in armor_why  # contra dano 80% mágico, armadura não é o motivo


def test_objective_pick_respects_the_champion_and_plausibility():
    row = {"context": {"enemy_magic_share": 0.3}}
    ids, base = [1, 2, 3, 4], [0.05, 0.6, 0.3, 0.05]  # campeão de dano mágico
    probs = [0.50, 0.20, 0.25, 0.05]
    assert objective_pick(_setup(), row, ids, probs, base, "DAMAGE") == (
        2,
        "110 de Poder de Habilidade e 15 de Penetração Mágica",
    )
    assert objective_pick(_setup(), row, ids, [0.50, 0.04, 0.41, 0.05], base, "DAMAGE") is None
    assert objective_pick(_setup(), row, ids, probs, base, "BALANCED") is None


class _Prior:
    version = "late_prior_test"

    def support(self, champion_id, ordinal):
        return 50


class _ScoringArtifact:
    """Campeão de dano mágico (o padrão concentra o dano no item 2), mas o top 3 do contexto não
    tem item de dano: 4 e 5 defensivos e 1 físico; o item mágico forte fica em 4º."""

    model = None
    prior = _Prior()

    def score(self, row):
        ids = [4, 5, 1, 2]
        return ids, np.array([0.5, 0.1, 0.05, 0.35]), np.array([0.4, 0.3, 0.2, 0.1])


def _late(priority):
    ids = [1, 2, 4, 5]
    row = {"context": {"enemy_magic_share": 0.2}, "ordinal": 3, "championId": 7}
    _, entries, _ = late_candidates(
        _setup(_ScoringArtifact()),
        row,
        {i: f"Item {i}" for i in ids},
        {},
        dict.fromkeys(ids, 1000),
        dict.fromkeys(ids, "UNKNOWN"),
        {i: () for i in ids},
        priority=priority,
    )
    return entries


def test_objective_item_outside_the_top_three_is_added_and_marked():
    damage = _late("DAMAGE")
    assert [e["itemId"] for e in damage] == [4, 5, 1, 2]  # o 2 entra só pelo objetivo
    assert [e["isObjectivePick"] for e in damage] == [False, False, False, True]
    assert damage[-1]["explanations"][0]["text"] == (
        "Para o seu objetivo (dano): 110 de Poder de Habilidade e 15 de Penetração Mágica."
    )
    survival = _late("SURVIVAL")
    assert [e["itemId"] for e in survival] == [4, 5, 1]  # já estava entre os 3: só marca
    assert [e["isObjectivePick"] for e in survival] == [True, False, False]
    assert all(not e["isObjectivePick"] for e in _late("BALANCED"))


# Auditoria de 01/12/2026 (M3 e M4) -------------------------------------------------------

from riftlab.ml.late_gate import prior_ordinals  # noqa: E402
from riftlab.ranking.late_engine import confidence  # noqa: E402


def test_confidence_marks_ties_and_low_top_probability():
    ids = [10, 11, 12, 13]
    split = confidence(ids, np.array([0.31, 0.29, 0.10, 0.05]))
    assert split == {"level": "SPLIT", "itemIds": [10, 11], "topProbability": 0.31}
    three = confidence(ids, np.array([0.24, 0.22, 0.20, 0.01]))
    assert three is not None and three["itemIds"] == [10, 11, 12]
    low = confidence(ids, np.array([0.26, 0.15, 0.10, 0.05]))
    assert low == {"level": "LOW", "itemIds": [10], "topProbability": 0.26}
    clear = confidence(ids, np.array([0.55, 0.20, 0.10, 0.05]))
    assert clear is not None and clear["level"] == "CLEAR"
    assert confidence([], np.array([])) is None


def test_prior_ordinals_follow_the_test_report_with_a_margin():
    def point(base, model):
        return {"point": {"base_hit3": base, "model_hit3": model}}

    report = {
        "ordinal:3": point(0.70, 0.76),
        "ordinal:4": point(0.68, 0.675),  # dentro da margem de 1 p.p.: fica o modelo
        "ordinal:5": point(0.59, 0.65),
        "ordinal:6": point(0.60, 0.567),
    }
    assert prior_ordinals(report) == [6]
    assert prior_ordinals({}) == []


def test_marked_ordinal_serves_the_prior_without_context_claims():
    ids = [1, 2, 4, 5]
    setup = LateSetup(_ScoringArtifact(), PROFILES, True, "16.23", True, frozenset({6}))

    def run(ordinal):
        row = {"context": {"enemy_magic_share": 0.2}, "ordinal": ordinal, "championId": 7}
        return late_candidates(
            setup,
            row,
            {i: f"Item {i}" for i in ids},
            {},
            dict.fromkeys(ids, 1000),
            dict.fromkeys(ids, "UNKNOWN"),
            {i: () for i in ids},
        )

    engine, entries, block = run(6)
    assert engine == "LATE_PRIOR"
    assert [e["itemId"] for e in entries] == [4, 2, 5]  # ordem do padrão
    assert block["gatePassed"] is True and block["contextUsed"] is False
    assert block["priorReason"] == "ORDINAL_BELOW_PRIOR"
    assert block["deviationItemIds"] == []
    assert block["confidence"]["topProbability"] == 0.5
    engine, entries, block = run(5)
    assert engine == "LATE_CONTEXT" and block["contextUsed"] is True
    assert block["priorReason"] is None
    assert block["confidence"] == {"level": "CLEAR", "itemIds": [4], "topProbability": 0.4}
