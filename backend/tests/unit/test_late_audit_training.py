"""Auditoria de 01/12/2026, próximo treino: dano observado (T1), caminho de build (T3), perda e
NDCG (T4) e comparação pareada no teste novo (T6)."""

from __future__ import annotations

import gzip
import hashlib
import json
import random
from pathlib import Path

import numpy as np
import pytest
from typer.testing import CliRunner

from riftlab.cli.late import late_app
from riftlab.ml.champion_damage import item_magic_fraction, load_shares, observed_shares
from riftlab.ml.late_eval import Scored, paired, per_decision
from riftlab.ml.late_model import (
    PATH_NUMERIC,
    FeatureSpace,
    LateArtifact,
    LatePrior,
    decision_block,
)
from riftlab.ml.situation import _side_champions
from riftlab.profiles.domain import ChampionProfile, ItemProfile, Profiles

AP = ItemProfile(1, {"ap": 90.0}, frozenset())
AD = ItemProfile(2, {"ad": 55.0}, frozenset())
HYBRID = ItemProfile(3, {"ap": 90.0, "attack_speed": 35.0}, frozenset())
TANK = ItemProfile(4, {"armor": 60.0}, frozenset())
ITEMS = {1: AP, 2: AD, 3: HYBRID, 4: TANK}


def _champion(cid: int, attack: int, magic: int) -> ChampionProfile:
    return ChampionProfile(cid, str(cid), ("Fighter",), attack, 5, magic, 5, 150.0)


def test_item_damage_fraction_ignores_items_without_damage():
    assert item_magic_fraction(AP) == 1.0 and item_magic_fraction(AD) == 0.0
    assert item_magic_fraction(HYBRID) == pytest.approx(0.5)
    assert item_magic_fraction(TANK) is None and item_magic_fraction(None) is None


def test_observed_share_counts_each_build_once_and_only_the_chosen_splits():
    def row(match: str, champion: int, owned: list[int], target: int, split: str = "train"):
        return {
            "matchId": match,
            "participantId": 1,
            "championId": champion,
            "ownedMainItemIds": owned,
            "targetItemId": target,
            "split": split,
        }

    rows = [
        # Qiyana fictícia: notas editoriais dizem mágico, mas compra Dano de Ataque.
        row("M1", 246, [2, 2], 4),
        row("M1", 246, [2, 2, 4], 2),  # mesma build: o item 2 conta uma vez
        row("M2", 246, [2], 3),
        row("M3", 246, [1], 1, split="test"),  # fora das divisões pedidas
    ]
    document = observed_shares(rows, ITEMS, min_purchases=2)
    assert document["shares"] == {"246": 0.1667}  # (0 + 0 + 0,5) / 3 compras de dano
    assert document["purchases"] == {"246": 3} and document["builds"] == 2
    assert observed_shares(rows, ITEMS, min_purchases=4)["shares"] == {}


def test_observed_share_replaces_the_editorial_note_in_the_enemy_damage(tmp_path: Path):
    profiles = Profiles(
        "16.23", "16.23.1", ITEMS, {246: _champion(246, 0, 10), 7: _champion(7, 10, 0)}
    )
    editorial = _side_champions([246, 7], profiles.champions, "enemy")
    assert editorial["enemy_magic_share"] == pytest.approx(0.5)
    table = tmp_path / "damage.json"
    table.write_text(json.dumps({"version": "champion_damage_v1", "shares": {"246": 0.0}}))
    observed = profiles.with_observed_damage(load_shares(table))
    assert observed.champions[246].magic_share == 0.0
    assert observed.champions[7] is profiles.champions[7]
    assert _side_champions([246, 7], observed.champions, "enemy")["enemy_magic_share"] == 0.0
    # Os totais editoriais continuam os mesmos: só a fração muda.
    assert _side_champions([246, 7], observed.champions, "enemy")["enemy_magic"] == 10.0


def _path_row(champion: int, owned: list[int], target: int, split: str = "train") -> dict:
    return {
        "matchId": f"M{random.random()}",
        "participantId": 1,
        "split": split,
        "championId": champion,
        "role": "TOP",
        "ordinal": len(owned) + 1,
        "ownedMainItemIds": owned,
        "targetItemId": target,
        "targetLegal": True,
        "candidates": [
            {"itemId": i, "remainingCost": 3000, "ownedComponent": False} for i in (10, 20, 30)
        ],
        "context": {"minute": 30.0, "self_champion_id": str(champion)},
        "completion": {"kind": "FORCED"},
    }


def test_build_path_learns_what_follows_each_item_and_survives_the_document():
    rows = [_path_row(1, [5, 6], 10)] * 12 + [_path_row(1, [7, 6], 20)] * 12
    prior = LatePrior.fit(rows, path=True)
    base = np.array([0.4, 0.4, 0.2])
    after_5, support = prior.path_probabilities(1, "TOP", [5], [10, 20, 30], base)
    after_7, _ = prior.path_probabilities(1, "TOP", [7], [10, 20, 30], base)
    assert after_5.argmax() == 0 and after_7.argmax() == 1 and support == 12
    assert after_5.sum() == pytest.approx(1.0)
    unknown, none = prior.path_probabilities(1, "TOP", [99], [10, 20, 30], base)
    assert np.allclose(unknown, base) and none == 0.0
    loaded = LatePrior.from_document(json.loads(json.dumps(prior.to_document())))
    again, _ = loaded.path_probabilities(1, "TOP", [5], [10, 20, 30], base)
    assert np.allclose(again, after_5)
    plain = LatePrior.fit(rows)
    assert not plain.has_path and "path" not in plain.to_document()


def test_path_columns_only_in_spaces_that_ask_for_them():
    rows = [_path_row(1, [5, 6], 10)] * 12 + [_path_row(1, [7, 6], 20)] * 12
    prior = LatePrior.fit(rows, path=True)
    profiles = {i: ItemProfile(i, {}, frozenset()) for i in (10, 20, 30)}
    prices = {10: 3000, 20: 3000, 30: 3000}
    old = FeatureSpace.build(["minute"], profiles, prices)
    new = FeatureSpace.build(["minute"], profiles, prices, path_features=True)
    assert new.numeric_names[-3:] == PATH_NUMERIC and len(new.numeric_names) == (
        len(old.numeric_names) + 3
    )
    assert new.to_document()["pathFeatures"] is True and "pathFeatures" not in old.to_document()
    q = np.array([0.4, 0.4, 0.2])
    numeric, _ = decision_block(_path_row(1, [5, 6], 10), [10, 20, 30], q, new, prior)
    lift = numeric[:, new.numeric_names.index("path_lift")]
    assert lift[0] > 0 > lift[1]
    with pytest.raises(ValueError):
        decision_block(_path_row(1, [5, 6], 10), [10, 20, 30], q, new)


def test_ndcg_and_paired_comparison_between_two_models():
    scored = Scored(
        {"targetItemId": 20}, [10, 20, 30], np.array([0.5, 0.3, 0.2]), np.array([0.2, 0.7, 0.1])
    )
    metrics = per_decision(scored)
    assert metrics["base_ndcg3"] == pytest.approx(1 / np.log2(3))
    assert metrics["model_ndcg3"] == 1.0

    def decision(match: int, hit: float, nll: float) -> dict:
        return {
            "matchId": f"M{match}",
            "participantId": 1,
            "ordinal": 5,
            "targetItemId": 10,
            **{f"model_{m}": hit for m in ("hit1", "hit3", "rr", "ndcg3")},
            "model_nll": nll,
        }

    a = [decision(i, 1.0, 1.0) for i in range(40)]
    b = [decision(i, 0.0, 2.0) for i in range(39)] + [decision(99, 0.0, 2.0)]
    report = paired(a, b)
    assert report["decisions"] == 39 and report["onlyA"] == 1 and report["onlyB"] == 1
    everything = report["slices"]["all"]
    assert everything["point"]["a_hit3"] == 1.0 and everything["point"]["b_hit3"] == 0.0
    assert everything["ci95"]["delta_nll"] == [-1.0, -1.0]
    assert "ordinal:5+" in report["slices"]


ITEM_IDS = (3031, 3036, 3072, 3094, 3153, 6672)


def _rows(path: Path, seed: int, splits=(("train", 160), ("validation", 48), ("test", 48))) -> Path:
    rng = random.Random(seed)
    path.parent.mkdir(parents=True, exist_ok=True)
    with gzip.open(path, "wt") as handle:
        n = 0
        for split, count in splits:
            for _ in range(count):
                target = ITEM_IDS[(n * 7 + rng.randrange(2)) % len(ITEM_IDS)]
                owned = [ITEM_IDS[(n + 1) % len(ITEM_IDS)], ITEM_IDS[(n + 2) % len(ITEM_IDS)]]
                owned = [i for i in owned if i != target]
                row = {
                    "matchId": f"BR1_{n // 4}",
                    "participantId": 1 + n % 4,
                    "split": split,
                    "championId": 222 if n % 2 else 51,
                    "role": "BOTTOM",
                    "ordinal": len(owned) + 1,
                    "ownedMainItemIds": owned,
                    "targetItemId": target,
                    "targetTimestampMs": 60_000 * (n + 1),
                    "targetLegal": True,
                    "candidates": [
                        {"itemId": i, "remainingCost": 2500, "ownedComponent": False}
                        for i in ITEM_IDS
                        if i not in owned
                    ],
                    "context": {
                        "minute": 20.0 + n % 15,
                        "enemy_healers": float(n % 3),
                        "self_champion_id": "222" if n % 2 else "51",
                        "self_role": "BOTTOM",
                        "self_primary_tag": "Marksman",
                        "top_enemy_tag": "Fighter",
                    },
                    "completion": {"kind": "FORCED"},
                    "patch": "16.23",
                    "elo": "MASTER_PLUS",
                }
                handle.write(json.dumps(row) + "\n")
                n += 1
    return path


def test_training_with_path_damage_and_loss_grid_then_compare_on_a_new_test(tmp_path: Path):
    private = tmp_path / ".private"
    rows = _rows(private / "late.jsonl.gz", 1)
    items = tmp_path / "item.json"
    items.write_text(
        json.dumps({"data": {str(i): {"name": str(i), "gold": {"total": 3000}} for i in ITEM_IDS}})
    )
    damage = private / "damage.json"
    damage.write_text(json.dumps({"version": "champion_damage_v1", "shares": {"222": 0.1}}))
    artifact = private / "artifact"
    runner = CliRunner()
    result = runner.invoke(
        late_app,
        [
            "train",
            *("--rows", str(rows), "--item-json", str(items), "--patch", "16.23"),
            *("--output-dir", str(artifact), "--iterations", "5", "--threads", "1"),
            *("--top-k", "5", "--loss", "QuerySoftMax,YetiRank", "--path-features"),
            *("--champion-damage", str(damage)),
        ],
    )
    assert result.exit_code == 0, result.output
    metadata = json.loads((artifact / "metadata.json").read_text())
    assert metadata["space"]["pathFeatures"] is True
    assert metadata["championDamage"]["file"] == "champion-damage.json"
    assert (artifact / "champion-damage.json").read_bytes() == damage.read_bytes()
    grid = json.loads((artifact / "validation-report.json").read_text())["grid"]
    assert [g["loss"] for g in grid] == ["QuerySoftMax", "YetiRank"]
    assert "path" in json.loads((artifact / "prior.json").read_text())

    loaded = LateArtifact.load(artifact, {}, dict.fromkeys(ITEM_IDS, 3000))
    assert loaded.space.path_features is True
    with gzip.open(rows, "rt") as handle:
        sample = json.loads(next(handle))
    ids, _, ctx = loaded.score(sample)
    assert len(ids) == 4 and ctx.sum() == pytest.approx(1.0)

    prereg = tmp_path / "05.md"
    prereg.write_text("gate")
    (tmp_path / "05.md.sha256").write_text(hashlib.sha256(b"gate").hexdigest() + "  05.md\n")
    fresh = _rows(private / "novo.jsonl.gz", 7, splits=(("test", 40),))
    # Mesmo item comprado duas vezes na mesma ordem: só o horário separa as duas decisões.
    with gzip.open(fresh, "rt") as handle:
        fresh_rows = [json.loads(line) for line in handle]
    fresh_rows.append({**fresh_rows[0], "targetTimestampMs": 9_999_000})
    with gzip.open(fresh, "wt") as handle:
        handle.writelines(json.dumps(row) + "\n" for row in fresh_rows)
    decisions = private / "decisoes.jsonl.gz"
    opened = runner.invoke(
        late_app,
        [
            "evaluate-test",
            *("--rows", str(fresh), "--item-json", str(items), "--patch", "16.23"),
            *("--artifact", str(artifact), "--preregistration", str(prereg)),
            *("--decisions-output", str(decisions)),
        ],
    )
    assert opened.exit_code == 0, opened.output
    with gzip.open(decisions, "rt") as handle:
        written = [json.loads(line) for line in handle]
    assert len(written) == 41 and {"model_ndcg3", "base_nll", "elo"} <= set(written[0])
    assert [w["targetTimestampMs"] for w in written] == [r["targetTimestampMs"] for r in fresh_rows]
    report = json.loads((artifact / "test-report.json").read_text())
    assert "delta_ndcg3" in report["all"]["ci95"]
    compared = runner.invoke(
        late_app,
        [
            "compare",
            "--a",
            str(decisions),
            "--b",
            str(decisions),
            "--output",
            str(private / "c.json"),
        ],
    )
    assert compared.exit_code == 0, compared.output
    same = json.loads((private / "c.json").read_text())
    assert same["decisions"] == 41 and same["slices"]["all"]["ci95"]["delta_hit3"] == [0.0, 0.0]


def test_promotion_needs_the_gate_and_not_falling_behind_the_published_model():
    from riftlab.ml.late_gate import decide_promotion

    def compared(a_nll: float, b_nll: float, a_hit3: float, b_hit3: float) -> dict:
        point = {"a_nll": a_nll, "b_nll": b_nll, "a_hit3": a_hit3, "b_hit3": b_hit3}
        return {"slices": {"all": {"point": point}}}

    passed, failed = {"passed": True}, {"passed": False}
    assert decide_promotion(passed, compared(2.0, 2.1, 0.70, 0.704), passed)["promote"]
    assert not decide_promotion(passed, compared(2.0, 2.1, 0.69, 0.70), passed)["P3"]
    assert not decide_promotion(passed, compared(2.2, 2.1, 0.75, 0.70), passed)["P2"]
    assert not decide_promotion(failed, compared(2.0, 2.1, 0.75, 0.70), passed)["promote"]
