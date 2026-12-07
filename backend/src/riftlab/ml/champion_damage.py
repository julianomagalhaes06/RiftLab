"""Fração de dano mágico de cada campeão pelas compras (auditoria de 01/12/2026, T1).

As notas editoriais do Data Dragon (`info.attack` e `info.magic`) dão a Qiyana 1,00 de dano
mágico (ela compra 0% de itens de dano AP) e a Locke 0,25 (100% AP). Elas alimentam a fração de
dano do time inimigo, que entra no modelo e nas frases. Aqui a fração vem do que o próprio
campeão compra no treino: cada item principal comprado conta pela parte mágica dos seus
atributos de dano (Poder de Habilidade e penetração mágica contra Dano de Ataque, crítico,
velocidade de ataque, letalidade e penetração de armadura). Itens sem atributo de dano não
contam. Só o treino entra; campeão com menos de `MIN_PURCHASES` compras de dano fica com a nota
editorial.

Só depende dos perfis de item: entra no pacote do Colab.
"""

from __future__ import annotations

import json
from collections import Counter, defaultdict
from collections.abc import Iterable, Mapping, Sequence
from pathlib import Path
from typing import Any

from riftlab.profiles.domain import ItemProfile

CHAMPION_DAMAGE_VERSION = "champion_damage_v1"
CHAMPION_DAMAGE_FILE = "champion-damage.json"
MIN_PURCHASES = 20
# Quanto de cada atributo equivale a "um item de dano" (os mesmos pesos do objetivo Dano).
AP_SCALE = {"ap": 90.0, "magic_pen": 15.0, "magic_pen_pct": 30.0}
AD_SCALE = {"ad": 55.0, "crit": 25.0, "attack_speed": 35.0, "lethality": 15.0, "armor_pen": 30.0}


def item_magic_fraction(profile: ItemProfile | None) -> float | None:
    """Parte mágica dos atributos de dano do item; None quando ele não tem dano."""
    if profile is None:
        return None
    ap = sum(profile.stat(k) / v for k, v in AP_SCALE.items())
    ad = sum(profile.stat(k) / v for k, v in AD_SCALE.items())
    total = ap + ad
    return ap / total if total > 0 else None


def observed_shares(
    rows: Iterable[Mapping[str, Any]],
    items: Mapping[int, ItemProfile],
    *,
    splits: Sequence[str] = ("train",),
    min_purchases: int = MIN_PURCHASES,
) -> dict[str, Any]:
    """Documento com a fração por campeão. Cada (partida, participante) conta cada item uma vez:
    as linhas de uma mesma build repetem os itens já feitos."""
    bought: dict[tuple[str, int], tuple[int, set[int]]] = {}
    for row in rows:
        if row["split"] not in splits:
            continue
        key = (str(row["matchId"]), int(row["participantId"]))
        _, owned = bought.setdefault(key, (int(row["championId"]), set()))
        owned.update(int(i) for i in row.get("ownedMainItemIds") or ())
        owned.add(int(row["targetItemId"]))
    sums: dict[int, float] = defaultdict(float)
    counts: Counter[int] = Counter()
    for champion, owned in bought.values():
        for item_id in owned:
            fraction = item_magic_fraction(items.get(item_id))
            if fraction is None:
                continue
            sums[champion] += fraction
            counts[champion] += 1
    shares = {
        c: round(sums[c] / counts[c], 4) for c in sorted(counts) if counts[c] >= min_purchases
    }
    return {
        "version": CHAMPION_DAMAGE_VERSION,
        "minPurchases": min_purchases,
        "splits": list(splits),
        "builds": len(bought),
        "shares": {str(c): v for c, v in shares.items()},
        "purchases": {str(c): counts[c] for c in sorted(counts)},
    }


def load_shares(path: Path) -> dict[int, float]:
    document = json.loads(path.read_text(encoding="utf-8"))
    if document.get("version") != CHAMPION_DAMAGE_VERSION:
        raise ValueError(f"tabela de dano de outra versão: {document.get('version')}")
    return {int(k): float(v) for k, v in document["shares"].items()}


__all__ = [
    "AD_SCALE",
    "AP_SCALE",
    "CHAMPION_DAMAGE_FILE",
    "CHAMPION_DAMAGE_VERSION",
    "MIN_PURCHASES",
    "item_magic_fraction",
    "load_shares",
    "observed_shares",
]
