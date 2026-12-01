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
