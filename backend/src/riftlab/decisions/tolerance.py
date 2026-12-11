"""Incerteza tolerada do inventário (CC-1502): só itens que não mudam candidatos principais.

A reconstrução marca o estado inteiro como incerto ao primeiro evento sem explicação. No corpus
16.19 quase toda a perda do meio vem de botas destruídas sem posse (missão de rota) e a do
suporte, de Sentinelas de Controle. Bota, consumível e trinket não entram em receita de item
principal nem em grupo exclusivo de item principal: a dúvida sobre eles não muda quais itens
principais são legais nem quanto falta para cada um. Só muda a contagem de espaços, e por isso
eles saem do inventário usado para os candidatos e a decisão fica marcada.

Tolerância só vale quando TODOS os motivos pré-decisão trazem o item e esse item é bota,
consumível ou trinket. Qualquer outro motivo (sem item, item principal, componente, item
desconhecido) mantém a decisão inelegível. A validade da tolerância é medida contra os itens
finais oficiais antes de entrar no produto (relatório do CC-1502).

v3: o desfazer na forma `beforeId=0` (o item volta ao inventário) chega ao estado com o item 0,
porque a reconstrução registra o `beforeId`. O item que o desfazer mexe é o `afterId`, lido do
evento persistido (`restored_by_undo`). No corpus é quase sempre o desfazer da troca de amuleto
(51 eventos em 42 partidas, todos com 0 de ouro, logo depois de comprar o mesmo amuleto); sem o
nome do item, um amuleto deixava todas as compras seguintes da partida sem análise. Com o nome,
vale a mesma regra de cima: amuleto, bota ou consumível tolera; item principal ou componente
continua bloqueando."""

from __future__ import annotations

from collections.abc import Iterable, Mapping
from dataclasses import dataclass, replace

from riftlab.catalog.classification import ItemClass, ItemClassificationTable
from riftlab.decisions.features import PreDecisionView, PreReason
from riftlab.decisions.selection import LINEAGE_IDENTITY
from riftlab.timeline.domain import TimelineEvent

# v2: cadeia do item de suporte pela linhagem; v3: item do desfazer na forma beforeId=0.
TOLERANCE_VERSION = "inventory_tolerance_v3"
TOLERABLE_CLASSES = frozenset(
    {ItemClass.BOOTS, ItemClass.CONSUMABLE, ItemClass.TRINKET, ItemClass.NOT_PURCHASABLE}
)
TOLERATED_CODE = "INVENTORY_TOLERATED_NON_MAIN"
# Motivos da reconstrução que nomeiam o item pelo `beforeId` do desfazer.
UNDO_REASON_CODES = frozenset({"UNDO_UNCORRELATED", "UNVALIDATED_UNDO_SEMANTICS"})


@dataclass(frozen=True, slots=True)
class ToleratedView:
    view: PreDecisionView
    tolerated: bool
    removed_item_ids: tuple[int, ...] = ()


def _lineage(items: tuple[tuple[int, int], ...]) -> tuple[tuple[int, int], ...]:
    """Etapas da cadeia do item de suporte (e resultados de transformação) contam como o item de
    origem, classificável e fora de qualquer receita de item principal: o espaço continua
    ocupado e nenhum candidato principal muda."""
    merged: dict[int, int] = {}
    for item_id, count in items:
        identity = LINEAGE_IDENTITY.get(item_id, item_id)
        merged[identity] = merged.get(identity, 0) + count
    return tuple(sorted(merged.items()))


def restored_by_undo(events: Iterable[TimelineEvent]) -> dict[int, int]:
    """Item que cada desfazer na forma `beforeId=0` devolve ao inventário (`afterId`), pelo
    índice do evento."""
    restored: dict[int, int] = {}
    for event in events:
        if event.type != "ITEM_UNDO":
            continue
        before, after = event.payload.get("beforeId"), event.payload.get("afterId")
        if before == 0 and isinstance(after, int) and not isinstance(after, bool) and after > 0:
            restored[event.source_index] = after
    return restored


def _reason_item(reason: PreReason, restored: Mapping[int, int] | None) -> int | None:
    if reason.item_id not in (None, 0):
        return reason.item_id
    if (
        reason.code in UNDO_REASON_CODES
        and restored is not None
        and reason.event_source_index is not None
    ):
        return restored.get(reason.event_source_index)
    return None


def tolerate(
    view: PreDecisionView,
    classification: ItemClassificationTable,
    restored: Mapping[int, int] | None = None,
) -> ToleratedView | None:
    """A visão (com a linhagem aplicada) quando não há incerteza; a visão sem os itens duvidosos
    quando toda a incerteza é tolerável; None quando a incerteza alcança algo que importa.
    `restored` (de `restored_by_undo`) nomeia o item de um desfazer na forma `beforeId=0`."""
    normalized = _lineage(view.inventory_items)
    if not view.pre_decision_uncertain and not view.pre_decision_reasons:
        if normalized == view.inventory_items:
            return ToleratedView(view, False)
        return ToleratedView(replace(view, inventory_items=normalized), False)
    if not view.pre_decision_reasons:
        return None  # incerto sem motivo identificado
    doubtful: set[int] = set()
    for reason in view.pre_decision_reasons:
        item_id = _reason_item(reason, restored)
        if item_id is None:
            return None
        if classification.classify(item_id).item_class not in TOLERABLE_CLASSES:
            return None
        doubtful.add(item_id)
    inventory = tuple((i, n) for i, n in normalized if i not in doubtful)
    if any(
        classification.classify(i).item_class
        in (ItemClass.UNKNOWN, ItemClass.EXCLUDED, ItemClass.UNCLASSIFIED)
        for i, _ in inventory
    ):
        return None
    trinket = None if view.trinket_item_id in doubtful else view.trinket_item_id
    cleaned = replace(
        view,
        inventory_items=inventory,
        trinket_item_id=trinket,
        pre_decision_uncertain=False,
        pre_decision_reasons=(),
    )
    return ToleratedView(cleaned, True, tuple(sorted(doubtful)))


__all__ = [
    "TOLERANCE_VERSION",
    "TOLERATED_CODE",
    "UNDO_REASON_CODES",
    "ToleratedView",
    "restored_by_undo",
    "tolerate",
]
