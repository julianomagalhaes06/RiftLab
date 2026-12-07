"""Motor de análise do late game (CC-1504): padrão, escolha da partida e desvios com gatilho.

A decisão é montada exatamente como no treino (`dataset.late_v2` + `ml.situation`): candidatos
legais na âncora de compromisso e contexto situacional anterior a ela. O artefato tem duas
partes: o padrão (contagens agregadas, versionado em `configs/late/<patch>/`) e o modelo
CatBoost (arquivo local em `late_artifacts_dir/<patch>/model.cbm`, fora do Git). Sem modelo, ou
com o gate reprovado, o motor serve só o padrão (LATE_PRIOR) e diz isso.

Cada gatilho é uma frase com o número real do contexto e a feature de onde veio; nenhuma frase
sem dado. O gatilho vem da diferença das contribuições (SHAP) entre o item recomendado e o item
padrão: só features de contexto ou de confronto que puxam a favor do recomendado.
"""

from __future__ import annotations

import json
import math
from collections import Counter
from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from typing import Any

import numpy as np

from riftlab.ml.champion_damage import AD_SCALE, AP_SCALE
from riftlab.ml.late_eval import LIFT_THRESHOLD, MIN_DEVIATION_P
from riftlab.profiles.domain import ItemProfile, Profiles, load_profiles

LATE_CONTEXT = "LATE_CONTEXT"
LATE_PRIOR = "LATE_PRIOR"
LATE_ANALYSIS_VERSION = "late_analysis_v1"
MAX_TRIGGERS = 3


def _n(value: Any) -> float:
    return (
        float(value)
        if isinstance(value, (int, float)) and not isinstance(value, bool)
        else math.nan
    )


def _plural(n: float, one: str, many: str) -> str:
    return one if round(n) == 1 else many


Template = Callable[[Mapping[str, Any], str], str | None]


def _t(fmt: Callable[[Mapping[str, Any], str], str | None]) -> Template:
    return fmt


def _share(ctx: Mapping[str, Any], key: str) -> float:
    value = _n(ctx.get(key))
    return 0.5 if math.isnan(value) else value


# Feature -> frase (português, com os números reais). None = sem dado para afirmar.
TRIGGERS: Mapping[str, Template] = {
    "m_antiheal_vs_sustain": _t(
        lambda c, item: (
            (
                f"O time inimigo tem {c['enemy_healers']:.0f} "
                f"{_plural(c['enemy_healers'], 'campeão', 'campeões')} com cura no kit"
                + (
                    f" e {c['enemy_items_sustain']:.0f}% de vampirismo em itens"
                    if _n(c.get("enemy_items_sustain")) > 0
                    else ""
                )
                + f"; {item} aplica Feridas Dolorosas."
            )
            if _n(c.get("enemy_healers")) > 0 or _n(c.get("enemy_items_sustain")) > 0
            else None
        )
    ),
    "m_armor_vs_physical": _t(
        lambda c, item: (
            f"O dano inimigo é {1 - _share(c, 'enemy_magic_share'):.0%} físico, com "
            f"{_n(c.get('enemy_items_ad')):.0f} de Dano de Ataque já em itens; {item} dá Armadura."
            if _share(c, "enemy_magic_share") < 0.5
            else None
        )
    ),
    "m_mr_vs_magic": _t(
        lambda c, item: (
            f"O dano inimigo é {_share(c, 'enemy_magic_share'):.0%} mágico, com "
            f"{_n(c.get('enemy_items_ap')):.0f} de Poder de Habilidade já em itens; {item} dá "
            "Resistência Mágica."
            if _share(c, "enemy_magic_share") > 0.5
            else None
        )
    ),
    "m_armorpen_vs_armor": _t(
        lambda c, item: (
            f"Os inimigos já somam {_n(c.get('enemy_items_armor')):.0f} de Armadura em "
            f"itens; {item} atravessa armadura."
            if _n(c.get("enemy_items_armor")) > 0
            else None
        )
    ),
    "m_magicpen_vs_mr": _t(
        lambda c, item: (
            f"Os inimigos já somam {_n(c.get('enemy_items_mr')):.0f} de Resistência "
            f"Mágica em itens; {item} atravessa resistência mágica."
            if _n(c.get("enemy_items_mr")) > 0
            else None
        )
    ),
    "m_stasis_vs_threat": _t(
        lambda c, item: (
            f"O time inimigo tem {_n(c.get('enemy_assassin')):.0f} assassino(s)"
            + (
                f" e você morreu {_n(c.get('deaths_to_assassin')):.0f} vez(es) para eles"
                if _n(c.get("deaths_to_assassin")) > 0
                else ""
            )
            + f"; {item} dá Estase."
        )
    ),
    "m_spellshield_vs_cc": _t(
        lambda c, item: (
            f"Os inimigos têm {_n(c.get('enemy_hard_cc')):.0f} habilidades de controle "
            f"de grupo; {item} bloqueia uma habilidade."
        )
    ),
    "m_cleanse_vs_cc": _t(
        lambda c, item: (
            f"Os inimigos têm {_n(c.get('enemy_hard_cc')):.0f} habilidades de controle "
            f"de grupo; {item} remove controle de grupo."
        )
    ),
    "m_revive_vs_deaths": _t(
        lambda c, item: (
            f"Você já morreu {_n(c.get('self_deaths')):.0f} vezes; {item} revive."
            if _n(c.get("self_deaths")) > 0
            else None
        )
    ),
    "m_antishield_vs_shields": _t(
        lambda c, item: (
            f"O time inimigo tem {_n(c.get('enemy_shielders')):.0f} campeão(ões) com "
            f"escudo; {item} reduz escudos."
            if _n(c.get("enemy_shielders")) > 0
            else None
        )
    ),
    "m_anti_as_vs_attackers": _t(
        lambda c, item: (
            f"O time inimigo tem {_n(c.get('enemy_marksman')):.0f} atirador(es); {item} "
            "reduz a velocidade de ataque deles."
            if _n(c.get("enemy_marksman")) > 0
            else None
        )
    ),
    "m_hp_vs_burst": _t(
        lambda c, item: (
            f"O inimigo mais forte já tem {_n(c.get('top_enemy_kills')):.0f} abates; "
            f"{item} dá vida."
            if _n(c.get("top_enemy_kills")) > 0
            else None
        )
    ),
    "deaths_to_magic": _t(
        lambda c, item: (
            f"{_n(c.get('deaths_to_magic')):.0f} das suas mortes foram para dano mágico."
            if _n(c.get("deaths_to_magic")) > 0
            else None
        )
    ),
    "deaths_to_physical": _t(
        lambda c, item: (
            f"{_n(c.get('deaths_to_physical')):.0f} das suas mortes foram para dano físico."
            if _n(c.get("deaths_to_physical")) > 0
            else None
        )
    ),
    "enemy_healers": _t(
        lambda c, item: (
            f"O time inimigo tem {_n(c.get('enemy_healers')):.0f} campeão(ões) com cura."
            if _n(c.get("enemy_healers")) > 0
            else None
        )
    ),
    "enemy_items_armor": _t(
        lambda c, item: (
            f"Os inimigos já somam {_n(c.get('enemy_items_armor')):.0f} de Armadura em itens."
            if _n(c.get("enemy_items_armor")) > 0
            else None
        )
    ),
    "enemy_items_mr": _t(
        lambda c, item: (
            f"Os inimigos já somam {_n(c.get('enemy_items_mr')):.0f} de Resistência Mágica "
            "em itens."
            if _n(c.get("enemy_items_mr")) > 0
            else None
        )
    ),
    "enemy_magic_share": _t(
        lambda c, item: f"O dano inimigo é {_share(c, 'enemy_magic_share'):.0%} mágico."
    ),
    "team_gold_diff": _t(
        lambda c, item: (
            (
                f"Seu time está {abs(_n(c.get('team_gold_diff'))):.0f} de ouro "
                + ("à frente." if _n(c.get("team_gold_diff")) >= 0 else "atrás.")
            )
            if not math.isnan(_n(c.get("team_gold_diff")))
            else None
        )
    ),
    "self_deaths": _t(
        lambda c, item: (
            f"Você já morreu {_n(c.get('self_deaths')):.0f} vezes."
            if _n(c.get("self_deaths")) > 0
            else None
        )
    ),
}


@dataclass(frozen=True)
class LateSetup:
    """O que o motor precisa de um patch: artefato (padrão + modelo opcional) e perfis."""

    artifact: Any
    profiles: Profiles
    gate_passed: bool
    source_patch: str
    claim_strong: bool
    # M4 (auditoria de 01/12/2026): etapas em que o padrão acertou mais que o modelo no teste.
    prior_ordinals: frozenset[int] = frozenset()


def late_dir(configs: Path, patch: str) -> Path:
    return configs / "late" / patch


def _latest_dir(configs: Path, patch: str) -> tuple[str, Path] | None:
    """O artefato do próprio patch; senão o do patch mais próximo (empate: o anterior). Itens
    mudam nos dois sentidos, então o vizinho mais perto representa melhor a partida."""
    from riftlab.shared.numeric import patch_order_key

    own = late_dir(configs, patch)
    if (own / "prior.json").exists():
        return patch, own
    key = patch_order_key(patch)
    if key is None:
        return None

    def distance(other: tuple[int, int]) -> tuple[int, int]:
        major, minor = key
        gap = abs((other[0] - major) * 30 + (other[1] - minor))
        return gap, 0 if other < key else 1

    candidates = sorted(
        (distance(k), p.name, p)
        for p in (configs / "late").glob("*")
        if (p / "prior.json").exists() and (k := patch_order_key(p.name)) is not None
    )
    return (candidates[0][1], candidates[0][2]) if candidates else None


def _observed(profiles: Profiles, directory: Path, metadata: Mapping[str, Any]) -> Profiles:
    """T1: um artefato treinado com a fração de dano observada serve com a mesma tabela."""
    if not metadata.get("championDamage"):
        return profiles
    from riftlab.ml.champion_damage import CHAMPION_DAMAGE_FILE, load_shares

    return profiles.with_observed_damage(load_shares(directory / CHAMPION_DAMAGE_FILE))


def late_profiles(configs: Path, patch: str) -> Profiles | None:
    """Os perfis com que o late game deste patch monta o contexto (com a tabela de dano do
    artefato publicado, quando ele foi treinado com ela). Explicação e estudo usam os mesmos."""
    found = _latest_dir(configs, patch)
    profiles = load_profiles(configs, found[0] if found else patch)
    if profiles is None or found is None:
        return profiles
    metadata = json.loads((found[1] / "metadata.json").read_text())
    return _observed(profiles, found[1], metadata)


@lru_cache(maxsize=8)
def _load(
    configs: str, artifacts: str, patch: str, prices_key: tuple[tuple[int, int], ...]
) -> LateSetup | None:
    from riftlab.ml.late_model import LateArtifact

    found = _latest_dir(Path(configs), patch)
    if found is None:
        return None
    source_patch, directory = found
    profiles = load_profiles(Path(configs), source_patch)
    if profiles is None:
        return None
    metadata = json.loads((directory / "metadata.json").read_text())
    profiles = _observed(profiles, directory, metadata)
    model_dir = Path(artifacts) / source_patch
    gate = metadata.get("gate") or {}
    gate_passed = bool(gate.get("passed"))
    staging = directory
    if gate_passed and (model_dir / "model.cbm").exists():
        staging = model_dir
        # O metadado do diretório local precisa ser o mesmo artefato do versionado.
        local = json.loads((model_dir / "metadata.json").read_text())
        if local.get("rowsSha256") != metadata.get("rowsSha256"):
            staging = directory
    artifact = LateArtifact.load(staging, profiles.items, dict(prices_key))
    if staging is directory:
        artifact.model = None
    return LateSetup(
        artifact,
        profiles,
        gate_passed and artifact.model is not None,
        source_patch,
        bool(gate.get("claimStrong")),
        frozenset(int(o) for o in metadata.get("priorOrdinals") or ()),
    )


def load_setup(
    configs: Path, artifacts: Path, patch: str, prices: Mapping[int, int]
) -> LateSetup | None:
    return _load(str(configs), str(artifacts), patch, tuple(sorted(prices.items())))


# Propriedade do item que cada frase pressupõe, pelo valor da feature de casamento (m_*) do
# candidato: produto da propriedade do item (armadura, RM, antecura...) pelo contexto, 0 quando
# o item não a tem. Sem esta exigência, o SHAP positivo de uma feature com valor 0 fazia
# aparecer "Tormento de Liandry dá Armadura" (01/12/2026). Frases de contexto que apontam para
# uma defesa ou penetração só aparecem para itens que a têm; ouro e mortes ficam livres.
_REQUIRES: Mapping[str, tuple[str, ...]] = {
    **{name: (name,) for name in TRIGGERS if name.startswith("m_")},
    "deaths_to_magic": ("m_mr_vs_magic",),
    "deaths_to_physical": ("m_armor_vs_physical",),
    "enemy_healers": ("m_antiheal_vs_sustain",),
    "enemy_items_armor": ("m_armorpen_vs_armor",),
    "enemy_items_mr": ("m_magicpen_vs_mr",),
    "enemy_magic_share": ("m_mr_vs_magic", "m_armor_vs_physical"),
}


def _item_fits(
    feature: str, values: Mapping[str, np.ndarray], chosen_row: int, reference_row: int
) -> bool:
    """O candidato da linha `chosen_row` tem a propriedade que a frase de `feature` lhe
    atribui (e, numa frase sobre o próprio item, em grau maior que o de referência)."""
    required = _REQUIRES.get(feature)
    if not required:
        return True
    present = [name for name in required if name in values]
    if not present:
        return False  # sem o valor para conferir, a frase não é afirmada
    if feature.startswith("m_"):
        column = values[feature]
        return bool(column[chosen_row] > 0 and column[chosen_row] > column[reference_row])
    return any(bool(values[name][chosen_row] > 0) for name in present)


def _explain(
    setup: LateSetup,
    row: Mapping[str, Any],
    ids: Sequence[int],
    chosen: int,
    reference: int,
    names: Mapping[int, str | None],
) -> list[dict[str, str]]:
    """Frases do porquê `chosen` sobe acima de `reference` nesta partida."""
    if setup.artifact.model is None or chosen == reference:
        return []
    try:
        shap_ids, shap, values = setup.artifact.contributions_with_values(row)
    except Exception:  # noqa: BLE001 — sem SHAP, a análise segue sem gatilho
        return []
    feature_names = list(setup.artifact.model.feature_names_)
    a, b = list(shap_ids).index(chosen), list(shap_ids).index(reference)
    diff = shap[a] - shap[b]
    order = np.argsort(-diff)
    out: list[dict[str, str]] = []
    item = names.get(chosen) or f"o item {chosen}"
    context = row["context"]
    for index in order:
        if diff[index] <= 0 or len(out) >= MAX_TRIGGERS:
            break
        feature = feature_names[index]
        template = TRIGGERS.get(feature)
        if template is None or not _item_fits(feature, values, a, b):
            continue
        try:
            text = template(context, item)
        except (KeyError, TypeError, ValueError):
            text = None
        if text:
            out.append({"text": text, "source": f"{LATE_ANALYSIS_VERSION}.{feature}"})
    return out


# Objetivo do jogador sobre TODOS os candidatos plausíveis (auditoria de 01/12/2026, M1): o
# bônus por tags só reordenava os 3–4 itens já mostrados e mudava o 1º item em 1,6% das
# decisões com "dano". O item do objetivo é o plausível (P >= 5%) que mais casa com o objetivo
# pelos atributos reais, entre os fortes nele (encaixe >= metade do melhor).
OBJECTIVE_MIN_P = 0.05
# Encaixe mínimo absoluto (≈ 45 de Poder de Habilidade, 28 de Dano de Ataque, 25 de Armadura
# contra dano físico): sem ele, "Mejai — 20 de Poder de Habilidade" virava o item de dano.
OBJECTIVE_MIN_FIT = 0.5
OBJECTIVE_LABEL = {"DAMAGE": "dano", "SURVIVAL": "sobrevivência", "UTILITY": "utilidade"}
_STAT_PT = {
    "ap": "de Poder de Habilidade",
    "ad": "de Dano de Ataque",
    "magic_pen": "de Penetração Mágica",
    "magic_pen_pct": "% de Penetração Mágica",
    "lethality": "de Letalidade",
    "armor_pen": "% de Penetração de Armadura",
    "crit": "% de Chance de Acerto Crítico",
    "attack_speed": "% de Velocidade de Ataque",
    "armor": "de Armadura",
    "mr": "de Resistência Mágica",
    "hp": "de Vida",
    "haste": "de Aceleração de Habilidade",
    "mana": "de Mana",
    "move_speed": "de Velocidade de Movimento",
    "move_speed_pct": "% de Velocidade de Movimento",
    "heal_shield_power": "% de Poder de Cura e Escudo",
}
_AP_SCALE = AP_SCALE
_AD_SCALE = AD_SCALE
_UTILITY_SCALE = {
    "haste": 20.0,
    "mana": 500.0,
    "move_speed": 30.0,
    "move_speed_pct": 10.0,
    "heal_shield_power": 10.0,
}


# Compras do próprio campeão (todas as etapas) a partir das quais elas decidem AP/AD.
LEAN_MIN_PURCHASES = 20


def champion_purchases(setup: LateSetup, champion_id: int) -> Counter[int]:
    """Itens que o próprio campeão comprou no padrão, somando todas as etapas da build."""
    counts = getattr(getattr(setup.artifact, "prior", None), "champion_counts", None) or {}
    total: Counter[int] = Counter()
    for (champion, _ordinal), counter in counts.items():
        if champion == champion_id:
            total.update(counter)
    return total


def champion_lean(
    ids: Sequence[int],
    base: Sequence[float],
    items: Mapping[int, ItemProfile],
    own: Mapping[int, int] | None = None,
) -> str:
    """AP, AD ou MISTO pelo que o próprio campeão compra. As notas do Data Dragon
    (`info.attack/magic`) estão erradas para Qiyana e Locke (auditoria de 01/12/2026).

    Com `own` (compras do próprio campeão, todas as etapas) e amostra suficiente, elas decidem:
    o padrão desta etapa (`base`) é suavizado com a rota e o geral, e o topo cheio de lutadores
    físicos fazia o Mordekaiser parecer MISTO (37% AP x 28% AD pela Hexoplaca), embora ele
    mesmo compre 74 itens de Poder de Habilidade contra 25 de Dano de Ataque (06/12/2026)."""
    weights: list[tuple[int, float]] = (
        [(item, float(n)) for item, n in own.items()]
        if own and sum(own.values()) >= LEAN_MIN_PURCHASES
        else list(zip(ids, base, strict=True))
    )
    ap = sum(w for i, w in weights if i in items and items[i].stat("ap") > 0)
    ad = sum(w for i, w in weights if i in items and items[i].stat("ad") > 0)
    if ap >= 2 * ad and ap > 0:
        return "AP"
    if ad >= 2 * ap and ad > 0:
        return "AD"
    return "MISTO"


def _scaled(item: ItemProfile, scale: Mapping[str, float]) -> float:
    return sum(item.stat(key) / size for key, size in scale.items())


def _stat_words(item: ItemProfile, keys: Sequence[str]) -> str:
    parts = [f"{item.stat(k):g} {_STAT_PT[k]}" for k in keys if item.stat(k) > 0]
    if not parts:
        return ""
    return parts[0] if len(parts) == 1 else ", ".join(parts[:-1]) + " e " + parts[-1]


def item_stats(item: ItemProfile) -> list[dict[str, Any]]:
    """Atributos do item na ordem de exibição (ataque, defesa, utilidade), com rótulo em
    português sem a preposição e se o valor é percentual. Para pistas visuais do desafio."""
    out: list[dict[str, Any]] = []
    for key, words in _STAT_PT.items():
        value = item.stat(key)
        if value > 0:
            percent = words.startswith("%")
            label = words.removeprefix("% ").removeprefix("de ")
            out.append({"key": key, "value": value, "label": label, "percent": percent})
    return out


def objective_fit(
    item: ItemProfile, priority: str, lean: str, enemy_magic_share: float
) -> tuple[float, str]:
    """(encaixe no objetivo, os atributos que o justificam em palavras). Encaixe 0 = não serve."""
    if priority == "DAMAGE":
        ap, ad = _scaled(item, _AP_SCALE), _scaled(item, _AD_SCALE)
        if lean == "AP" or (lean == "MISTO" and ap >= ad):
            return ap, _stat_words(item, tuple(_AP_SCALE))
        return ad, _stat_words(item, tuple(_AD_SCALE))
    if priority == "SURVIVAL":
        magic = min(max(enemy_magic_share, 0.0), 1.0)
        resist = item.stat("armor") * (1 - magic) + item.stat("mr") * magic
        keys = [k for k in ("armor", "mr", "hp") if item.stat(k) > 0]
        if magic >= 0.6 and "armor" in keys and "mr" not in keys:
            keys.remove("armor")  # contra dano quase todo mágico, armadura não é o motivo
        if magic <= 0.4 and "mr" in keys and "armor" not in keys:
            keys.remove("mr")
        fit = resist / 50 + item.stat("hp") / 450
        return fit, _stat_words(item, keys)
    if priority == "UTILITY":
        return _scaled(item, _UTILITY_SCALE), _stat_words(item, tuple(_UTILITY_SCALE))
    return 0.0, ""


def _own(setup: LateSetup, row: Mapping[str, Any]) -> Counter[int] | None:
    champion = row.get("championId")
    return champion_purchases(setup, int(champion)) if champion is not None else None


def objective_pick(
    setup: LateSetup,
    row: Mapping[str, Any],
    ids: Sequence[int],
    probs: Sequence[float],
    base: Sequence[float],
    priority: str | None,
) -> tuple[int, str] | None:
    """(item que mais serve ao objetivo entre os plausíveis, frase com o porquê) ou None."""
    if priority not in OBJECTIVE_LABEL or setup.profiles is None:
        return None
    items = setup.profiles.items
    lean = champion_lean(ids, base, items, _own(setup, row))
    magic = _share(row.get("context") or {}, "enemy_magic_share")
    scored: list[tuple[float, float, int, str]] = []
    for item_id, p in zip(ids, probs, strict=True):
        profile = items.get(item_id)
        if profile is None or p < OBJECTIVE_MIN_P:
            continue
        fit, why = objective_fit(profile, priority, lean, magic)
        if fit >= OBJECTIVE_MIN_FIT and why:
            scored.append((float(p) * fit, fit, item_id, why))
    if not scored:
        return None
    strongest = max(fit for _, fit, _, _ in scored)
    _, _, item_id, why = max(entry for entry in scored if entry[1] >= 0.5 * strongest)
    return item_id, why


def _mark_practice(
    setup: LateSetup,
    row: Mapping[str, Any],
    ids: Sequence[int],
    base: Sequence[float],
    priority: str | None,
    out: list[dict[str, Any]],
    extra: set[int],
) -> None:
    """Desafio de prática: marca os distratores (`pool`) e, com um objetivo, o encaixe de cada
    item pelos atributos reais (`objectiveFit`, 0 quando não serve) e as palavras do porquê."""
    profiles = setup.profiles.items if setup.profiles is not None else {}
    lean = champion_lean(ids, base, profiles, _own(setup, row)) if profiles else "MISTO"
    magic = _share(row.get("context") or {}, "enemy_magic_share")
    for entry in out:
        entry["pool"] = entry["itemId"] in extra
        profile = profiles.get(entry["itemId"])
        if priority not in OBJECTIVE_LABEL or profile is None:
            continue
        fit, why = objective_fit(profile, priority, lean, magic)
        serves = fit >= OBJECTIVE_MIN_FIT and bool(why)
        entry["objectiveFit"] = round(fit, 3) if serves else 0.0
        entry["objectiveWhy"] = why if serves else None


# Confiança honesta (auditoria de 01/12/2026, M3). A probabilidade do 1º item é calibrada no
# teste (P 0,2–0,3 acertou 24,6%; 0,5–0,6, 52,4%), então ela mesma diz quando o modelo está em
# dúvida: itens a menos de 5 p.p. do 1º estão empatados; sem empate, 1º abaixo de 30% é dúvida.
CONFIDENCE_SPLIT_GAP = 0.05
CONFIDENCE_LOW_P = 0.30


def confidence(ids: Sequence[int], probs: Sequence[float]) -> dict[str, Any] | None:
    """{level: CLEAR | SPLIT | LOW, itemIds, topProbability} pela ordem do próprio modelo."""
    if not ids:
        return None
    order = sorted(range(len(ids)), key=lambda i: (-probs[i], ids[i]))[:3]
    top = float(probs[order[0]])
    tied = [ids[i] for i in order if top - float(probs[i]) < CONFIDENCE_SPLIT_GAP]
    if len(tied) >= 2:
        level = "SPLIT"
    elif top < CONFIDENCE_LOW_P:
        level = "LOW"
    else:
        level = "CLEAR"
    return {
        "level": level,
        "itemIds": tied if level == "SPLIT" else [ids[order[0]]],
        "topProbability": round(top, 4),
    }


def late_candidates(
    setup: LateSetup,
    row: Mapping[str, Any],
    names: Mapping[int, str | None],
    tags: Mapping[int, Sequence[str]],
    remaining: Mapping[int, int],
    affordability: Mapping[int, str],
    evidence: Mapping[int, Sequence[str]],
    priority: str | None = None,
    pool: int = 0,
) -> tuple[str, list[dict[str, Any]], dict[str, Any]]:
    """(motor, candidatos do contrato, bloco `late`). Com um objetivo (DAMAGE, SURVIVAL,
    UTILITY), o item plausível que mais serve a ele entra marcado, mesmo fora do top 3.
    `pool`: mais até `pool` plausíveis abaixo dos escolhidos, no fim e com `pool: True`
    (distratores do desafio de prática; a análise não os mostra)."""
    ids, base, ctx = setup.artifact.score(row)
    prior_ordinal = setup.gate_passed and int(row["ordinal"]) in setup.prior_ordinals
    use_context = setup.gate_passed and not prior_ordinal
    engine = LATE_CONTEXT if use_context else LATE_PRIOR
    probs = ctx if use_context else base
    if not ids:
        return engine, [], {}
    default = ids[int(np.argmax(base))]
    order = sorted(range(len(ids)), key=lambda i: (-probs[i], ids[i]))
    chosen = [ids[i] for i in order[:3]]
    if default not in chosen:
        chosen.append(default)
    pick = objective_pick(setup, row, ids, probs, base, priority)
    if pick is not None and pick[0] not in chosen:
        chosen.append(pick[0])
    extra = [ids[i] for i in order if ids[i] not in chosen][:pool]
    chosen.extend(extra)
    deviations = (
        [
            ids[i]
            for i in order
            if ids[i] != default
            and probs[i] >= MIN_DEVIATION_P
            and math.log(probs[i] / max(base[i], 1e-12)) >= LIFT_THRESHOLD
        ][:2]
        if use_context
        else []
    )
    out: list[dict[str, Any]] = []
    for rank, item_id in enumerate(chosen, start=1):
        i = ids.index(item_id)
        explanations = [
            {
                "text": f"Faltam {remaining[item_id]} de ouro para completar o item.",
                "source": "candidates.remainingCost",
            }
        ]
        if item_id == default:
            explanations.append(
                {
                    "text": f"É o item mais comum para este campeão como "
                    f"{row['ordinal']}º item principal ({base[i]:.0%} no padrão).",
                    "source": f"{setup.artifact.prior.version}",
                }
            )
        elif use_context:
            explanations.extend(_explain(setup, row, ids, item_id, default, names))
        is_pick = pick is not None and item_id == pick[0]
        if is_pick and pick is not None and priority is not None:
            explanations.insert(
                0,
                {
                    "text": f"Para o seu objetivo ({OBJECTIVE_LABEL[priority]}): {pick[1]}.",
                    "source": f"{LATE_ANALYSIS_VERSION}.objective",
                },
            )
        lift = math.log(max(probs[i], 1e-12) / max(base[i], 1e-12))
        out.append(
            {
                "itemId": item_id,
                "name": names.get(item_id),
                "rank": rank,
                "baseRank": sorted(range(len(ids)), key=lambda j: (-base[j], ids[j])).index(i) + 1,
                "score": round(float(probs[i]), 6),
                "remainingCost": remaining[item_id],
                "affordability": affordability[item_id],
                "evidenceCodes": list(evidence[item_id]),
                "tags": list(tags.get(item_id) or ()),
                "explanations": explanations[:4],
                "probability": round(float(probs[i]), 4),
                "baseProbability": round(float(base[i]), 4),
                "lift": round(lift, 4),
                "isDefault": item_id == default,
                "isDeviation": item_id in deviations,
                "isObjectivePick": is_pick,
            }
        )
    if pool:
        _mark_practice(setup, row, ids, base, priority, out, set(extra))
    block = {
        "version": LATE_ANALYSIS_VERSION,
        "ordinal": row["ordinal"],
        "defaultItemId": default,
        "deviationItemIds": deviations,
        "gatePassed": setup.gate_passed,
        "contextUsed": use_context,
        "priorReason": "ORDINAL_BELOW_PRIOR" if prior_ordinal else None,
        "confidence": confidence(ids, probs),
        "claimStrong": setup.claim_strong and setup.gate_passed,
        "sourcePatch": setup.source_patch,
        "plausibleCandidates": len(ids),
        "championSupport": setup.artifact.prior.support(
            int(row["championId"]), int(row["ordinal"])
        ),
    }
    return engine, out, block


__all__ = [
    "LATE_ANALYSIS_VERSION",
    "OBJECTIVE_LABEL",
    "champion_lean",
    "confidence",
    "champion_purchases",
    "item_stats",
    "objective_fit",
    "objective_pick",
    "LATE_CONTEXT",
    "LATE_PRIOR",
    "TRIGGERS",
    "LateSetup",
    "late_candidates",
    "late_dir",
    "late_profiles",
    "load_setup",
]
