"""Build mais comum por campeão e rota (tela de Campeões, 11/12/2026).

Lida da referência agregada de elo alto do patch (`configs/match-review/reference-<patch>-
solo-v1.json`), contada offline pelo mesmo caminho do produto que a revisão da partida usa:
compras principais por campeão × rota × etapa e ordem de habilidades. Popularidade, não
qualidade: a tela descreve o que jogadores de elo alto compraram, nunca a build certa.
"""

from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass
from typing import Literal

from pydantic import Field

from riftlab.match_review.reference import (
    COMMON_MIN_SHARE,
    MIN_REFERENCE_SUPPORT,
    MatchReviewReference,
    ReferenceShare,
)
from riftlab.shared.api.common import CamelModel
from riftlab.shared.api.matches import ChampionAsset

Role = Literal["TOP", "JUNGLE", "MIDDLE", "BOTTOM", "UTILITY"]
ROLES: tuple[Role, ...] = ("TOP", "JUNGLE", "MIDDLE", "BOTTOM", "UTILITY")
MAX_BUILD_STEPS = 5
MAX_ALTERNATIVES = 2
MAX_SKILL_ORDERS = 2
# Rota em que o campeão aparece no filtro: pelo menos 10 partidas e 10% das partidas dele.
MIN_ROLE_MATCHES = 10
MIN_ROLE_SHARE = 0.10


@dataclass(frozen=True, slots=True)
class RolePlay:
    role: Role
    matches: int


@dataclass(frozen=True, slots=True)
class BuildStep:
    ordinal: int
    item_id: int
    count: int
    n: int
    alternatives: tuple[ReferenceShare, ...]


@dataclass(frozen=True, slots=True)
class ChampionBuild:
    role: Role
    matches: int
    steps: tuple[BuildStep, ...]
    skills_n: int
    skill_orders: tuple[tuple[str, int], ...]


def champion_roles(reference: MatchReviewReference, champion_id: int) -> tuple[RolePlay, ...]:
    """Rotas do campeão, da mais jogada à menos. Sem rota acima do corte, fica a mais jogada."""
    plays = sorted(
        (
            RolePlay(role, reference.participations.get(f"{champion_id}:{role}", 0))
            for role in ROLES
        ),
        key=lambda play: (-play.matches, ROLES.index(play.role)),
    )
    total = sum(play.matches for play in plays)
    if not total:
        return ()
    main = tuple(
        play
        for play in plays
        if play.matches >= MIN_ROLE_MATCHES and play.matches / total >= MIN_ROLE_SHARE
    )
    return main or tuple(plays[:1])


def most_common_build(
    reference: MatchReviewReference, champion_id: int, role: Role
) -> ChampionBuild:
    """Item mais comprado em cada etapa (1º ao 5º item principal), sem repetir item de etapa
    anterior. Para na primeira etapa com menos de 20 compras: abaixo disso a revisão também não
    compara. Alternativas: até duas outras compras com pelo menos 10% da etapa (as mesmas que a
    revisão chama de comuns)."""
    steps: list[BuildStep] = []
    chosen: set[int] = set()
    for ordinal in range(1, MAX_BUILD_STEPS + 1):
        cell = reference.purchase_cell(champion_id, role, ordinal)
        if cell is None or cell.n < MIN_REFERENCE_SUPPORT:
            break
        fresh = [entry for entry in cell.items if entry.item_id not in chosen]
        if not fresh:
            break
        pick, *others = fresh
        chosen.add(pick.item_id)
        alternatives = tuple(entry for entry in others if entry.count / cell.n >= COMMON_MIN_SHARE)[
            :MAX_ALTERNATIVES
        ]
        steps.append(BuildStep(ordinal, pick.item_id, pick.count, cell.n, alternatives))
    skills_n, orders = reference.skills.get(f"{champion_id}:{role}", (0, ()))
    if skills_n < MIN_REFERENCE_SUPPORT:
        orders = ()
    return ChampionBuild(
        role,
        reference.participations.get(f"{champion_id}:{role}", 0),
        tuple(steps),
        skills_n,
        tuple(orders[:MAX_SKILL_ORDERS]),
    )


# ---- contrato da API ----


class BuildRole(CamelModel):
    role: Role
    matches: int


class BuildChampion(CamelModel):
    champion_id: int
    champion: ChampionAsset | None
    matches: int
    roles: list[BuildRole]


class BuildItemShare(CamelModel):
    item_id: int
    name: str | None = None
    count: int


class BuildStepOut(CamelModel):
    """`count` de `n` compras principais nesta etapa foram este item."""

    ordinal: int
    item_id: int
    name: str | None = None
    count: int
    n: int
    alternatives: list[BuildItemShare]


class BuildSkillOrder(CamelModel):
    order: str = Field(pattern=r"^[QWE]>[QWE]>[QWE]$")
    count: int


class ChampionBuildOut(CamelModel):
    role: Role
    matches: int
    steps: list[BuildStepOut]
    skills_n: int
    skill_orders: list[BuildSkillOrder]


class ChampionBuilds(CamelModel):
    """Todos os campeões do catálogo com as rotas jogadas na referência, e a build do escolhido.

    `matches`: partidas da referência (elo alto, Solo/Duo). `dataDragonVersion`: versão dos
    retratos de item da build. `status`: `EMPTY` sem referência configurada; `NO_DATA` quando o
    campeão escolhido não tem partida na rota; `AVAILABLE` com a build."""

    reference_version: str | None
    patch: str | None
    queue_id: int | None
    data_dragon_version: str | None
    matches: int
    champions: list[BuildChampion]
    champion_id: int | None
    role: Role | None
    status: Literal["AVAILABLE", "NO_DATA", "EMPTY"]
    build: ChampionBuildOut | None = None
    min_support: int = MIN_REFERENCE_SUPPORT


def build_item_ids(build: ChampionBuild) -> set[int]:
    return {
        item
        for step in build.steps
        for item in (step.item_id, *(entry.item_id for entry in step.alternatives))
    }


def build_contract(build: ChampionBuild, names: Mapping[int, str]) -> ChampionBuildOut:
    """`names`: nomes do catálogo do banco (reserva enquanto a tela traduz pelo Data Dragon)."""
    return ChampionBuildOut(
        role=build.role,
        matches=build.matches,
        steps=[
            BuildStepOut(
                ordinal=step.ordinal,
                item_id=step.item_id,
                name=names.get(step.item_id),
                count=step.count,
                n=step.n,
                alternatives=[
                    BuildItemShare(
                        item_id=entry.item_id, name=names.get(entry.item_id), count=entry.count
                    )
                    for entry in step.alternatives
                ],
            )
            for step in build.steps
        ],
        skills_n=build.skills_n,
        skill_orders=[
            BuildSkillOrder(order=order, count=count) for order, count in build.skill_orders
        ],
    )
