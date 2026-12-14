from __future__ import annotations

from functools import lru_cache
from pathlib import Path
from typing import Annotated, Literal

from fastapi import APIRouter, Query, Request
from sqlalchemy import distinct, func, select

from riftlab.catalog.infrastructure.catalog_mapping import CatalogMapping, load_catalog_mapping
from riftlab.catalog.models import CatalogVersionModel, ItemModel
from riftlab.catalog.patches import (
    PATCH_PATTERN,
    current_patch_window,
    persisted_mapping,
    published_patch,
)
from riftlab.catalog.repository import SqlAlchemyCatalogRepository
from riftlab.champions.application import catalog_champion_assets, champion_assets
from riftlab.champions.builds import (
    ROLES,
    BuildChampion,
    BuildRole,
    ChampionBuilds,
    Role,
    build_contract,
    build_item_ids,
    champion_roles,
    most_common_build,
)
from riftlab.champions.patterns import (
    MIN_PATTERN_SAMPLE,
    SAMPLE_LIMIT,
    ChampionChoice,
    ChampionPatterns,
    Observation,
    summarize_observations,
)
from riftlab.decisions.models import DecisionPointModel
from riftlab.decisions.scope import load_real_scope
from riftlab.decisions.selection import build_versions
from riftlab.ingestion.models import MatchModel, ParticipantModel
from riftlab.match_review.reference import MatchReviewReference, load_reference
from riftlab.shared.api.matches import ChampionAsset
from riftlab.shared.db import read_only_unit_of_work
from riftlab.shared.numeric import patch_order_key
from riftlab.timeline.application import RECONSTRUCTION_ALGORITHM_VERSION
from riftlab.timeline.models import MatchReconstructionModel

router = APIRouter(tags=["champions"])
# Patches oferecidos no filtro: o atual, a janela de análise e os mais recentes com partidas.
MAX_PATCH_OPTIONS = 12


def _newest(patches: set[str]) -> list[str]:
    valid = [patch for patch in patches if PATCH_PATTERN.fullmatch(patch)]
    return sorted(valid, key=lambda patch: patch_order_key(patch) or (0, 0), reverse=True)


@router.get("/api/v1/champions/patterns", response_model=ChampionPatterns)
async def get_champion_patterns(
    request: Request,
    champion_id: Annotated[int | None, Query(alias="championId", ge=1)] = None,
    patch: Annotated[str | None, Query(pattern=r"^\d{1,3}\.\d{1,3}$")] = None,
    phase: Literal["first", "second", "sequence"] = "sequence",
    role: Literal["BOTTOM"] = "BOTTOM",
) -> ChampionPatterns:
    settings = request.app.state.settings
    async with read_only_unit_of_work(request.app.state.session_factory) as session:
        window = await current_patch_window(session)
        if window is None:
            return ChampionPatterns(
                patches=[],
                patch=patch,
                phase=phase,
                champions=[],
                champion_id=champion_id,
                status="EMPTY",
            )
        scope = load_real_scope(Path(settings.scope_path), window)
        # Patch atual do jogo: o publicado (renovado pelo worker) ou, sem ele, o da janela.
        current = _newest({p for p in (await published_patch(session), window[0]) if p})[0]
        imported = await session.scalars(
            select(distinct(MatchModel.patch)).where(
                MatchModel.match_id.like("BR1_%"),
                MatchModel.queue.in_(scope.queues),
                MatchModel.map_id == scope.map_id,
            )
        )
        patches = _newest({current, *window[:2], *imported.all()})[:MAX_PATCH_OPTIONS]
        chosen_patch = patch or current
        mapping = await persisted_mapping(
            session, load_catalog_mapping(Path(settings.catalog_mappings_path))
        )
        # Nome e retrato: catálogo do patch escolhido ou, se ainda não sincronizado (patch novo),
        # o do patch mais recente disponível; a contagem continua do patch escolhido.
        assets = {}
        for candidate in dict.fromkeys([chosen_patch, *patches]):
            assets = await champion_assets(session, mapping, "BR1_1", candidate, scope.champion_ids)
            if assets:
                break
        base = (
            select(ParticipantModel.champion_id, func.count(distinct(ParticipantModel.match_id)))
            .join(MatchModel, MatchModel.match_id == ParticipantModel.match_id)
            .where(
                MatchModel.match_id.like("BR1_%"),
                MatchModel.patch == chosen_patch,
                MatchModel.queue.in_(scope.queues),
                MatchModel.map_id == scope.map_id,
                ParticipantModel.role == role,
                ParticipantModel.champion_id.in_(scope.champion_ids),
            )
            .group_by(ParticipantModel.champion_id)
        )
        totals = {champion: count for champion, count in (await session.execute(base)).all()}
        choices = [
            ChampionChoice(
                champion_id=champion,
                champion=ChampionAsset(
                    name=assets[champion].name,
                    data_dragon_version=assets[champion].data_dragon_version,
                    image_file=assets[champion].image_file,
                )
                if champion in assets
                else None,
                matches=totals.get(champion, 0),
            )
            for champion in sorted(
                scope.champion_ids,
                key=lambda champion: assets[champion].name if champion in assets else str(champion),
            )
        ]
        chosen = (
            champion_id
            if champion_id is not None
            else (choices[0].champion_id if choices else None)
        )
        response = ChampionPatterns(
            patches=patches,
            current_patch=current,
            analysis_patches=list(window[:2]),
            patch=chosen_patch,
            phase=phase,
            champions=choices,
            champion_id=chosen,
            status="EMPTY",
        )
        if chosen not in scope.champion_ids or chosen_patch not in scope.patches:
            return response.model_copy(update={"status": "OUT_OF_SCOPE"})
        response.total_participations = totals.get(chosen, 0)
        participants = (
            await session.execute(
                select(ParticipantModel.match_id, ParticipantModel.participant_id)
                .join(MatchModel, MatchModel.match_id == ParticipantModel.match_id)
                .where(
                    MatchModel.match_id.like("BR1_%"),
                    MatchModel.patch == chosen_patch,
                    MatchModel.queue.in_(scope.queues),
                    MatchModel.map_id == scope.map_id,
                    ParticipantModel.champion_id == chosen,
                    ParticipantModel.role == role,
                )
                .order_by(
                    MatchModel.start_at.desc(),
                    ParticipantModel.match_id,
                    ParticipantModel.participant_id,
                )
                .limit(SAMPLE_LIMIT)
            )
        ).all()
        response.sampled_participations = len(participants)
        if not participants:
            return response
        match_ids = [entry.match_id for entry in participants]
        points = (
            await session.scalars(
                select(DecisionPointModel)
                .join(
                    MatchReconstructionModel,
                    (MatchReconstructionModel.match_id == DecisionPointModel.match_id)
                    & (
                        MatchReconstructionModel.reconstruction_version
                        == DecisionPointModel.reconstruction_version
                    )
                    & (MatchReconstructionModel.catalog_id == DecisionPointModel.catalog_id),
                )
                .where(
                    DecisionPointModel.match_id.in_(match_ids),
                    DecisionPointModel.reconstruction_version == RECONSTRUCTION_ALGORITHM_VERSION,
                    DecisionPointModel.main_item_ordinal.in_([1, 2]),
                    DecisionPointModel.target_class == "MAIN",
                )
            )
        ).all()
        allowed = {(entry.match_id, entry.participant_id) for entry in participants}
        catalog_repo = SqlAlchemyCatalogRepository(session)
        observations = []
        catalogs = {}
        names = {}
        for point in points:
            if (point.match_id, point.participant_id) not in allowed or point.catalog_id is None:
                continue
            if point.catalog_id not in catalogs:
                catalogs[point.catalog_id] = await catalog_repo.get_catalog_version(
                    point.catalog_id
                )
                names[point.catalog_id] = {
                    item.item_id: item.attributes.get("name")
                    for item in (
                        await session.scalars(
                            select(ItemModel).where(ItemModel.catalog_id == point.catalog_id)
                        )
                    ).all()
                }
            catalog = catalogs[point.catalog_id]
            if catalog is None:
                continue
            versions = build_versions(scope, catalog)
            if any(
                getattr(point, field) != getattr(versions, field)
                for field in (
                    "selection_version",
                    "feature_schema_version",
                    "scope_version",
                    "classification_version",
                    "curation_rules_version",
                )
            ):
                continue
            observations.append(
                Observation(
                    point.match_id,
                    point.participant_id,
                    point.main_item_ordinal or 0,
                    point.target_item_id,
                    names[point.catalog_id].get(point.target_item_id),
                    catalog.data_dragon_version,
                    point.eligible,
                    point.id,
                    point.event_timestamp_ms,
                )
            )
        patterns, observed, eligible, denominator, situations = summarize_observations(
            observations, phase
        )
        response.observed_decisions = observed
        response.eligible_decisions = eligible
        response.pattern_denominator = denominator
        response.patterns = patterns
        response.situations = situations
        response.status = (
            "AVAILABLE"
            if denominator >= MIN_PATTERN_SAMPLE
            else ("SMALL_SAMPLE" if eligible else "NO_ELIGIBLE")
        )
        return response


@lru_cache(maxsize=4)
def _builds_reference(path: str, mtime: float) -> MatchReviewReference | None:
    return load_reference(Path(path))


def _mtime(path: str) -> float:
    try:
        return Path(path).stat().st_mtime
    except OSError:
        return -1.0


@router.get("/api/v1/champions/builds", response_model=ChampionBuilds)
async def get_champion_builds(
    request: Request,
    champion_id: Annotated[int | None, Query(alias="championId", ge=1)] = None,
    role: Role | None = None,
) -> ChampionBuilds:
    """Todos os campeões do catálogo, as rotas em que aparecem na referência de elo alto e a
    build mais comum do escolhido. Sem campeão no pedido, vale o primeiro da grade: em ordem de
    nome, o primeiro que joga a rota pedida (ou alguma rota, sem rota no pedido). Sem a rota
    pedida nas partidas do campeão, vale a rota principal dele."""
    settings = request.app.state.settings
    path = settings.champion_builds_reference_path
    reference = _builds_reference(path, _mtime(path))
    overrides_path = Path(settings.catalog_mappings_path)
    # Sem o arquivo de overrides (ex.: testes fora da imagem), valem só as resoluções do banco.
    overrides = (
        load_catalog_mapping(overrides_path)
        if overrides_path.exists()
        else CatalogMapping("v1", "v1", {})
    )
    async with read_only_unit_of_work(request.app.state.session_factory) as session:
        mapping = await persisted_mapping(session, overrides)
        window = await current_patch_window(session)
        published = await published_patch(session)
        # Nomes e retratos do catálogo mais novo já sincronizado (traz os campeões novos).
        candidates = {published, *(window or ()), reference.patch if reference else None}
        assets = {}
        for candidate in _newest({patch for patch in candidates if patch}):
            assets = await catalog_champion_assets(session, mapping, candidate)
            if assets:
                break
        item_catalog = (
            await session.scalar(
                select(CatalogVersionModel.id)
                .where(CatalogVersionModel.data_dragon_version == reference.data_dragon_version)
                .order_by(CatalogVersionModel.created_at.desc())
                .limit(1)
            )
            if reference
            else None
        )
    plays = {
        champion: champion_roles(reference, champion) if reference else ()
        for champion in {
            *assets,
            *(int(key.split(":")[0]) for key in (reference.participations if reference else {})),
        }
    }
    champions = [
        BuildChampion(
            champion_id=champion,
            champion=ChampionAsset(
                name=assets[champion].name,
                data_dragon_version=assets[champion].data_dragon_version,
                image_file=assets[champion].image_file,
            )
            if champion in assets
            else None,
            matches=sum(reference.participations.get(f"{champion}:{lane}", 0) for lane in ROLES)
            if reference
            else 0,
            roles=[BuildRole(role=play.role, matches=play.matches) for play in roles],
        )
        for champion, roles in plays.items()
    ]
    champions.sort(key=lambda c: (c.champion.name if c.champion else str(c.champion_id)).casefold())
    response = ChampionBuilds(
        reference_version=reference.reference_version if reference else None,
        patch=reference.patch if reference else None,
        queue_id=reference.queue_id if reference else None,
        data_dragon_version=reference.data_dragon_version if reference else None,
        matches=reference.matches if reference else 0,
        champions=champions,
        champion_id=champion_id,
        role=role,
        status="EMPTY",
    )
    if reference is None:
        return response
    if champion_id is None:
        # O mesmo que a tela mostra primeiro: a grade segue esta ordem e, com rota, só lista
        # quem a joga. Sem rota, pula quem não tem partida (ficaria sem build).
        first = next(
            (
                c.champion_id
                for c in champions
                if any(role is None or play.role == role for play in plays[c.champion_id])
            ),
            None,
        )
        if first is None:
            return response.model_copy(update={"status": "NO_DATA"})
        champion_id = first
    roles = plays.get(champion_id, ())
    chosen_role = role
    if role is None or not reference.participations.get(f"{champion_id}:{role}", 0):
        chosen_role = roles[0].role if roles else role
    if chosen_role is None:
        return response.model_copy(
            update={"champion_id": champion_id, "role": None, "status": "NO_DATA"}
        )
    build = most_common_build(reference, champion_id, chosen_role)
    names: dict[int, str] = {}
    if item_catalog is not None and build.steps:
        async with read_only_unit_of_work(request.app.state.session_factory) as session:
            rows = await session.scalars(
                select(ItemModel).where(
                    ItemModel.catalog_id == item_catalog,
                    ItemModel.item_id.in_(build_item_ids(build)),
                )
            )
            names = {
                row.item_id: name
                for row in rows
                if isinstance(name := row.attributes.get("name"), str) and name.strip()
            }
    return response.model_copy(
        update={
            "champion_id": champion_id,
            "role": chosen_role,
            "build": build_contract(build, names),
            "status": "AVAILABLE" if build.steps else "NO_DATA",
        }
    )
