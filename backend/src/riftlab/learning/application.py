"""CC-304: study attempts — choice before reveal (docs/learning-design.md).

Desafio de prática (study_v2, 06/12/2026): as opções são o 1º item da análise para o
objetivo escolhido e até 3 distratores coerentes — itens plausíveis desta decisão que também
servem ao objetivo, mas com chance menor (`practicePool` do cálculo), completados pelos outros
candidatos da análise. Assim o desafio não repete a análise e não sorteia itens sem sentido.
Ordem neutra e estável por tentativa (embaralhada com o id como semente). Antes de responder,
o estado público não traz nota, chance, custo nem a compra histórica; ao responder, cada
opção ganha a nota (BEST, GOOD, WEAK) e o veredito diz qual era a melhor. A revelação cria a
análise de forma idempotente (uma por tentativa) e é monotônica. A resposta trava na primeira;
outra escolha pede outra tentativa.
"""

from __future__ import annotations

import base64
import binascii
import json
import math
import random
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime
from functools import lru_cache
from pathlib import Path
from typing import Any

from sqlalchemy import DateTime, Uuid, func, literal, select, tuple_
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from riftlab.analyses.application import _compute, create_analysis, request_hash
from riftlab.champions.application import latest_champion_assets
from riftlab.champions.models import ChampionModel
from riftlab.decisions.models import DecisionPointModel
from riftlab.learning.models import LearningAttemptModel
from riftlab.ml.situation import _side_champions
from riftlab.profiles.domain import Profiles, load_profiles
from riftlab.ranking.late_engine import item_stats
from riftlab.shared.errors import (
    ConflictError,
    InvalidCursorError,
    InvalidRequestError,
    NotFoundError,
)

EXERCISE_VERSION = "study_v2"
PRACTICE_POOL = 8  # plausíveis abaixo dos candidatos da análise, de onde saem os distratores
PRACTICE_DISTRACTORS = 3
ATTEMPTS_CURSOR_VERSION = 1
ATTEMPTS_MAX_CURSOR_CHARS = 512


def _option(entry: dict[str, Any], grade: str) -> dict[str, Any]:
    return {
        "itemId": entry["itemId"],
        "name": entry.get("name"),
        "remainingCost": entry["remainingCost"],
        "tags": entry.get("tags", []),
        "grade": grade,
        "share": entry.get("probability"),
        "why": entry.get("objectiveWhy"),
    }


def practice_options(analysis: dict[str, Any], priority: str) -> list[dict[str, Any]]:
    """O melhor item para o objetivo e até 3 distratores coerentes.

    O melhor é o item que a análise marca para o objetivo (`isObjectivePick`, o cartão "Para
    Sobrevivência" da comparação); sem essa marca (Equilibrado, motor de regras), o 1º da
    análise. Os outros candidatos da análise viram respostas boas (GOOD).

    Ordem de preferência dos distratores: até 2 plausíveis abaixo da análise que servem ao
    objetivo (WEAK); depois os outros da análise (GOOD), para haver uma resposta boa que não é
    a melhor; depois os demais. Plausíveis que não servem ao objetivo só completam. Com o
    objetivo Equilibrado, todo plausível conta como servindo."""
    main = list(analysis.get("candidates") or [])
    if not main:
        return []
    pool = list(analysis.get("practicePool") or [])
    pick = next((e for e in main if e.get("isObjectivePick")), None)
    best = pick if pick is not None and priority != "BALANCED" else main[0]
    others = [e for e in main if e is not best]

    def serves(entry: dict[str, Any]) -> bool:
        return priority == "BALANCED" or (entry.get("objectiveFit") or 0) > 0

    fitting = [(e, "WEAK") for e in pool if serves(e)]
    ordered = [
        *fitting[:2],
        *[(e, "GOOD") for e in others],
        *fitting[2:],
        *[(e, "WEAK") for e in pool if not serves(e)],
    ]
    distractors: list[dict[str, Any]] = []
    for entry, grade in ordered:
        if len(distractors) == PRACTICE_DISTRACTORS:
            break
        if all(d["itemId"] != entry["itemId"] for d in distractors):
            distractors.append(_option(entry, grade))
    return [_option(best, "BEST"), *distractors]


def _verdict(row: LearningAttemptModel, repeat: bool = False) -> dict[str, Any] | None:
    """Depois de responder: a nota da escolha, qual era a melhor (só tentativas study_v2) e se a
    tentativa repete uma decisão já respondida antes (sem XP novo)."""
    if row.status == "OPEN" or not any("grade" in o for o in row.options):
        return None
    best = next((o for o in row.options if o.get("grade") == "BEST"), None)
    chosen = next((o for o in row.options if o["itemId"] == row.selected_item_id), None)
    return {
        "grade": "SKIPPED" if row.skipped or chosen is None else chosen.get("grade"),
        "bestItemId": best["itemId"] if best else None,
        "repeat": repeat,
    }


async def _is_repeat(session: AsyncSession, row: LearningAttemptModel) -> bool:
    """Outra tentativa da mesma pessoa e decisão já tinha sido respondida antes desta."""
    if row.status == "OPEN":
        return False
    moment = row.answered_at or row.created_at
    earlier = await session.scalar(
        select(LearningAttemptModel.id)
        .where(
            LearningAttemptModel.decision_id == row.decision_id,
            LearningAttemptModel.user_id.is_not_distinct_from(row.user_id),
            LearningAttemptModel.id != row.id,
            LearningAttemptModel.status != "OPEN",
            func.coalesce(LearningAttemptModel.answered_at, LearningAttemptModel.created_at)
            < moment,
        )
        .limit(1)
    )
    return earlier is not None


def _public(row: LearningAttemptModel, extra: dict[str, Any] | None = None) -> dict[str, Any]:
    revealed = row.status == "REVEALED"
    answered = row.status != "OPEN"
    hints: list[dict[str, Any]] = []
    if row.hint_level >= 1:
        hints.extend((extra or {}).get("threatHints", []))
    if row.hint_level >= 2:
        stats_by_item = (extra or {}).get("itemStats", {})
        for option in row.options:
            hints.append(_item_hint(option, stats_by_item.get(option["itemId"], [])))
    return {
        "attemptId": str(row.id),
        "decisionId": str(row.decision_id),
        "status": row.status,
        "objective": row.objective,
        "context": (extra or {}).get("context", {}),
        "options": [
            {
                "itemId": o["itemId"],
                "name": o.get("name"),
                **(
                    {"grade": o.get("grade"), "share": o.get("share"), "why": o.get("why")}
                    if answered
                    else {}
                ),
            }
            for o in row.options
        ],
        "verdict": _verdict(row, bool((extra or {}).get("repeat"))),
        "hintLevel": row.hint_level,
        "hints": hints,
        "reasonCodes": row.reason_codes,
        "selectedItemId": row.selected_item_id,
        "skipped": row.skipped,
        "rationale": row.rationale,
        "analysisId": str(row.analysis_id) if revealed and row.analysis_id else None,
        "comparison": (extra or {}).get("comparison") if revealed else None,
        "historicalItemId": (extra or {}).get("historicalItemId") if revealed else None,
        "commitment": (extra or {}).get("commitment") if revealed else None,
        "mode": row.mode,
        "reflection": row.reflection,
    }


# Tags do Data Dragon em português, para a pista de atributos quando o item não tem perfil.
_TAG_PT = {
    "Armor": "Armadura",
    "SpellBlock": "Resistência Mágica",
    "Health": "Vida",
    "HealthRegen": "Regeneração de Vida",
    "SpellDamage": "Poder de Habilidade",
    "Damage": "Dano de Ataque",
    "AttackSpeed": "Velocidade de Ataque",
    "CriticalStrike": "Acerto Crítico",
    "AbilityHaste": "Aceleração de Habilidade",
    "CooldownReduction": "Aceleração de Habilidade",
    "Mana": "Mana",
    "ManaRegen": "Regeneração de Mana",
    "LifeSteal": "Roubo de Vida",
    "SpellVamp": "Vampirismo",
    "OnHit": "Efeito ao Acertar",
    "ArmorPenetration": "Penetração de Armadura",
    "MagicPenetration": "Penetração Mágica",
    "NonbootsMovement": "Velocidade de Movimento",
    "Boots": "Botas",
    "Active": "Ativo",
    "Slow": "Lentidão",
    "Tenacity": "Tenacidade",
    "Aura": "Aura",
}


def _join(parts: list[str]) -> str:
    return parts[0] if len(parts) == 1 else ", ".join(parts[:-1]) + " e " + parts[-1]


def _item_hint(option: dict[str, Any], stats: list[dict[str, Any]]) -> dict[str, Any]:
    """Pista 2 de um item: o ouro que falta e os atributos reais (perfil do patch), em números.
    Sem perfil, as tags do catálogo em português. O texto descreve o mesmo para leitor de tela."""
    if stats:
        words = [f"{s['value']:g}{'%' if s['percent'] else ''} de {s['label']}" for s in stats]
        source = "candidates.remainingCost, profiles.items"
    else:
        tags = [_TAG_PT[t] for t in option.get("tags") or [] if t in _TAG_PT]
        words = list(dict.fromkeys(tags))
        source = "candidates.remainingCost, catalog.items.tags"
    detail = _join(words) if words else "sem atributos no catálogo"
    return {
        "level": 2,
        "kind": "ITEM",
        "text": f"{option.get('name') or option['itemId']}: faltam "
        f"{option.get('remainingCost')} de ouro; {detail}.",
        "source": source,
        "itemId": option["itemId"],
        "remainingCost": option.get("remainingCost"),
        "stats": stats,
        "tags": words if not stats else [],
    }


@lru_cache(maxsize=4)
def _profiles(configs: Path, patch: str) -> Profiles | None:
    # Os mesmos perfis do late game (com a fração de dano observada, se o modelo usa).
    from riftlab.ranking.late_engine import late_profiles

    return late_profiles(configs, patch) or load_profiles(configs, patch)


def _count(value: float) -> int | None:
    return None if math.isnan(value) else round(value)


def _threat_numbers(enemies: list[int], profiles: Profiles | None) -> dict[str, Any] | None:
    """Mesmos números da análise (`_side_champions`): parte mágica do dano, cura, tanques,
    controles fortes e assassinos. None se algum inimigo não tem perfil (o lado fica ausente)."""
    if profiles is None:
        return None
    side = _side_champions(enemies, profiles.champions, "enemy")
    share = side["enemy_magic_share"]
    if math.isnan(share):
        return None
    return {
        "magicShare": round(share, 2),
        "healers": _count(side["enemy_healers"]),
        "tanks": _count(side["enemy_tank"]),
        "hardCc": _count(side["enemy_hard_cc"]),
        "assassins": _count(side["enemy_assassin"]),
    }


def _threat_text(names: list[str], numbers: dict[str, Any] | None) -> str:
    text = "Observe o time inimigo: " + ", ".join(names) + "."
    if numbers is None:
        return text
    magic = numbers["magicShare"]
    parts = [f"dano {magic:.0%} mágico e {1 - magic:.0%} físico"]
    for key, one, many in (
        ("healers", "campeão com cura", "campeões com cura"),
        ("tanks", "tanque", "tanques"),
        ("hardCc", "controle forte", "controles fortes"),
        ("assassins", "assassino", "assassinos"),
    ):
        if numbers.get(key):
            parts.append(f"{numbers[key]} {one if numbers[key] == 1 else many}")
    detail = _join(parts)
    return f"{text} {detail[0].upper()}{detail[1:]}."


async def _extra(
    session: AsyncSession, row: LearningAttemptModel, configs: Path | None = None
) -> dict[str, Any]:
    point = await session.get(DecisionPointModel, row.decision_id)
    assert point is not None
    values = (point.features or {}).get("values", {})
    context = {
        "matchId": point.match_id,
        "participantId": point.participant_id,
        "timestampMs": point.event_timestamp_ms,
        "mainItemOrdinal": point.main_item_ordinal,
    }
    patch = values.get("patch")
    profiles = _profiles(configs, patch) if configs is not None and isinstance(patch, str) else None
    threat: list[dict[str, Any]] = []
    enemies = values.get("enemy_champion_ids")
    if isinstance(enemies, list) and enemies:
        assets = await latest_champion_assets(session, enemies)
        names = (
            await session.execute(
                select(ChampionModel.champion_key, ChampionModel.name).where(
                    ChampionModel.champion_key.in_(enemies)
                )
            )
        ).all()
        by_key = {key: name for key, name in names}
        by_key.update({key: asset.name for key, asset in assets.items()})
        known = sorted({e for e in enemies if e in by_key}, key=lambda e: by_key[e])
        if known:
            numbers = _threat_numbers(enemies, profiles)
            threat.append(
                {
                    "level": 1,
                    "kind": "THREAT",
                    "text": _threat_text([by_key[e] for e in known], numbers),
                    "source": "features.enemy_champion_ids, profiles.champions",
                    "enemies": [
                        {
                            "championId": e,
                            "name": by_key[e],
                            "dataDragonVersion": assets[e].data_dragon_version
                            if e in assets
                            else None,
                            "imageFile": assets[e].image_file if e in assets else None,
                        }
                        for e in known
                    ],
                    "threat": numbers,
                }
            )
    item_profiles = profiles.items if profiles is not None else {}
    extra: dict[str, Any] = {
        "context": context,
        "threatHints": threat,
        "itemStats": {
            o["itemId"]: item_stats(item_profiles[o["itemId"]])
            for o in row.options
            if o["itemId"] in item_profiles
        },
    }
    if row.status == "REVEALED":
        extra["historicalItemId"] = point.target_item_id
        # CC-1501: quando a escolha foi feita e quanto do item já estava pago ao terminar.
        from riftlab.decisions.commitment_view import commitment_summary

        extra["commitment"] = (
            await commitment_summary(session, point, configs) if configs is not None else None
        )
    return extra


async def create_attempt(
    session_factory: async_sessionmaker[AsyncSession],
    body: dict[str, Any],
    idempotency_key: str,
    configs: Path,
    *,
    owner: uuid.UUID | None = None,
    artifacts_dir: Path | None = None,
) -> tuple[dict[str, Any], bool]:
    """`owner`: usuário da sessão (Sprint 2, #11); sem sessão, tentativa sem dono.

    As opções são os candidatos do MESMO cálculo da revelação (`create_analysis`): sem
    `session_factory`, o ramo do late game ficava de fora e, do 3º item em diante, o estudo
    mostrava o motor de regras enquanto a comparação mostrava o modelo de late game."""
    digest = request_hash(body)
    async with session_factory() as session:
        existing = await session.scalar(
            select(LearningAttemptModel).where(
                LearningAttemptModel.idempotency_key == idempotency_key
            )
        )
        if existing is not None:
            if existing.request_sha256 != digest or existing.user_id != owner:
                raise ConflictError("IDEMPOTENCY_CONFLICT")
            return _public(existing, await _extra(session, existing, configs)), False
        decision_id = uuid.UUID(str(body["decisionId"]))
        analysis = await _compute(
            session,
            decision_id,
            body,
            configs,
            session_factory=session_factory,
            artifacts_dir=artifacts_dir,
            pool=PRACTICE_POOL,
        )
    attempt_id = uuid.uuid4()
    options = practice_options(analysis, body["objective"].get("priority") or "BALANCED")
    random.Random(attempt_id.int).shuffle(options)
    row = LearningAttemptModel(
        id=attempt_id,
        decision_id=decision_id,
        idempotency_key=idempotency_key,
        request_sha256=digest,
        objective=body["objective"],
        options=options,
        reason_codes=[] if options else analysis["support"]["reasonCodes"],
        status="OPEN",
        hint_level=0,
        skipped=False,
        exercise_version=EXERCISE_VERSION,
        mode=body.get("mode") or "STUDY",
        user_id=owner,
    )
    try:
        async with session_factory.begin() as session:
            session.add(row)
    except IntegrityError:
        return await create_attempt(session_factory, body, idempotency_key, configs, owner=owner)
    async with session_factory() as session:
        stored = await session.get(LearningAttemptModel, attempt_id)
        assert stored is not None
        return _public(stored, await _extra(session, stored, configs)), True


async def _load(
    session: AsyncSession,
    attempt_id: uuid.UUID,
    owner: uuid.UUID | None,
    *,
    lock: bool = False,
) -> LearningAttemptModel:
    """Tentativa de outro usuário (ou com dono, pedida sem sessão) responde como inexistente."""
    statement = select(LearningAttemptModel).where(
        LearningAttemptModel.id == attempt_id,
        LearningAttemptModel.user_id.is_not_distinct_from(owner),
    )
    row = await session.scalar(statement.with_for_update() if lock else statement)
    if row is None:
        raise NotFoundError(f"tentativa {attempt_id} não encontrada")
    return row


async def get_attempt(
    session_factory: async_sessionmaker[AsyncSession],
    attempt_id: uuid.UUID,
    configs: Path,
    *,
    owner: uuid.UUID | None = None,
) -> dict[str, Any]:
    async with session_factory() as session:
        row = await _load(session, attempt_id, owner)
        extra = await _extra(session, row, configs)
        extra["repeat"] = await _is_repeat(session, row)
        if row.status == "REVEALED" and row.analysis_id is not None:
            from riftlab.analyses.application import get_analysis

            extra["comparison"] = await get_analysis(session_factory, row.analysis_id)
        return _public(row, extra)


async def answer_attempt(
    session_factory: async_sessionmaker[AsyncSession],
    attempt_id: uuid.UUID,
    body: dict[str, Any],
    configs: Path,
    *,
    owner: uuid.UUID | None = None,
) -> dict[str, Any]:
    item, skipped = body.get("itemId"), bool(body.get("skipped"))
    rationale = body.get("rationale")
    async with session_factory.begin() as session:
        row = await _load(session, attempt_id, owner, lock=True)
        same = (row.selected_item_id, row.skipped, row.rationale) == (item, skipped, rationale)
        if row.status != "OPEN":
            if row.status == "ANSWERED" and same:
                pass
            else:
                raise ConflictError("ATTEMPT_LOCKED")
        else:
            if not skipped and item not in {o["itemId"] for o in row.options}:
                raise InvalidRequestError("item fora das opções da tentativa")
            row.selected_item_id, row.skipped, row.rationale = (
                (None if skipped else item),
                skipped,
                rationale,
            )
            row.status = "ANSWERED"
            row.answered_at = datetime.now(UTC)
    return await get_attempt(session_factory, attempt_id, configs, owner=owner)


async def hint_attempt(
    session_factory: async_sessionmaker[AsyncSession],
    attempt_id: uuid.UUID,
    level: int,
    configs: Path,
    *,
    owner: uuid.UUID | None = None,
) -> dict[str, Any]:
    async with session_factory.begin() as session:
        row = await _load(session, attempt_id, owner, lock=True)
        if row.mode == "TRANSFER":
            raise ConflictError("HINTS_DISABLED")
        row.hint_level = max(row.hint_level, level)
    return await get_attempt(session_factory, attempt_id, configs, owner=owner)


async def reveal_attempt(
    session_factory: async_sessionmaker[AsyncSession],
    attempt_id: uuid.UUID,
    configs: Path,
    *,
    owner: uuid.UUID | None = None,
    artifacts_dir: Path | None = None,
) -> dict[str, Any]:
    async with session_factory() as session:
        row = await _load(session, attempt_id, owner)
        body = {"decisionId": str(row.decision_id), "objective": row.objective}
    analysis, _ = await create_analysis(
        session_factory, body, f"attempt:{attempt_id}", configs, artifacts_dir=artifacts_dir
    )
    async with session_factory.begin() as session:
        row = await _load(session, attempt_id, owner, lock=True)
        if row.status != "REVEALED":
            row.status = "REVEALED"
            row.analysis_id = uuid.UUID(analysis["analysisId"])
            row.revealed_at = datetime.now(UTC)
            row.answered_at = row.answered_at or row.revealed_at
    return await get_attempt(session_factory, attempt_id, configs, owner=owner)


async def reflect_attempt(
    session_factory: async_sessionmaker[AsyncSession],
    attempt_id: uuid.UUID,
    reflection: str,
    configs: Path,
    *,
    owner: uuid.UUID | None = None,
) -> dict[str, Any]:
    """CC-505: one reflection after the comparison; the same text again is idempotent."""
    async with session_factory.begin() as session:
        row = await _load(session, attempt_id, owner, lock=True)
        if row.status != "REVEALED":
            raise ConflictError("ATTEMPT_NOT_REVEALED")
        if row.journal_erased_at is not None:
            raise ConflictError("ATTEMPT_LOCKED")  # texto apagado no diário: não reescreve
        if row.reflection is None:
            row.reflection = reflection
            row.reflected_at = datetime.now(UTC)
        elif row.reflection != reflection:
            raise ConflictError("ATTEMPT_LOCKED")
    return await get_attempt(session_factory, attempt_id, configs, owner=owner)


async def progress(
    session_factory: async_sessionmaker[AsyncSession], *, owner: uuid.UUID | None = None
) -> dict[str, Any]:
    """CC-505: local, descriptive counts. No score, ranking or skill estimate. Só as
    tentativas do usuário da sessão (#11); sem sessão, as sem dono."""
    async with session_factory() as session:
        rows = (
            (
                await session.execute(
                    select(LearningAttemptModel).where(
                        LearningAttemptModel.user_id.is_not_distinct_from(owner)
                    )
                )
            )
            .scalars()
            .all()
        )

    def count(mode: str) -> dict[str, int]:
        part = [r for r in rows if r.mode == mode]
        return {
            "attempts": len(part),
            "answered": sum(r.status != "OPEN" and not r.skipped for r in part),
            "skipped": sum(r.skipped for r in part),
            "revealed": sum(r.status == "REVEALED" for r in part),
            "usedHints": sum(r.hint_level > 0 for r in part),
            "reflections": sum(r.reflected_at is not None for r in part),
        }

    return {"study": count("STUDY"), "transfer": count("TRANSFER")}


@dataclass(frozen=True, slots=True)
class AttemptsCursorPosition:
    """Posição de retomada da listagem, vinculada ao dono (owner)."""

    created_at_ms: int
    attempt_id: uuid.UUID


def _owner_key(owner: uuid.UUID | None) -> str:
    return str(owner) if owner is not None else ""


def encode_attempts_cursor(position: AttemptsCursorPosition, *, owner: uuid.UUID | None) -> str:
    """Cursor OPACO: base64url de JSON versionado (mesma técnica de
    decisions/queries.py). Não é assinado: adulterar só troca o ponto de
    retomada dentro do MESMO escopo já autorizado (o dono da sessão); o resto é
    validado estritamente na leitura."""
    payload = {
        "v": ATTEMPTS_CURSOR_VERSION,
        "o": _owner_key(owner),
        "t": position.created_at_ms,
        "i": str(position.attempt_id),
    }
    raw = json.dumps(payload, separators=(",", ":"), sort_keys=True).encode("utf-8")
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def decode_attempts_cursor(raw: str, *, owner: uuid.UUID | None) -> AttemptsCursorPosition:
    """Qualquer defeito (base64, JSON, chaves, tipos, escopo) levanta
    InvalidCursorError com texto fixo: o conteúdo recebido nunca é ecoado."""
    if not raw or len(raw) > ATTEMPTS_MAX_CURSOR_CHARS or not raw.isascii():
        raise InvalidCursorError("cursor inválido")
    try:
        padded = raw + "=" * (-len(raw) % 4)
        decoded = base64.b64decode(padded.encode("ascii"), altchars=b"-_", validate=True)
        payload = json.loads(decoded)
    except (binascii.Error, ValueError, UnicodeError) as exc:
        raise InvalidCursorError("cursor inválido") from exc
    if not isinstance(payload, dict) or set(payload) != {"v", "o", "t", "i"}:
        raise InvalidCursorError("cursor inválido")
    if payload["v"] != ATTEMPTS_CURSOR_VERSION or isinstance(payload["v"], bool):
        raise InvalidCursorError("cursor inválido")
    if payload["o"] != _owner_key(owner):
        raise InvalidCursorError("cursor inválido")  # de outro dono
    if not isinstance(payload["t"], int) or isinstance(payload["t"], bool) or payload["t"] < 0:
        raise InvalidCursorError("cursor inválido")
    if not isinstance(payload["i"], str):
        raise InvalidCursorError("cursor inválido")
    try:
        attempt_id = uuid.UUID(payload["i"])
    except ValueError as exc:
        raise InvalidCursorError("cursor inválido") from exc
    if str(attempt_id) != payload["i"]:  # só a forma canônica
        raise InvalidCursorError("cursor inválido")
    return AttemptsCursorPosition(created_at_ms=payload["t"], attempt_id=attempt_id)


@dataclass(frozen=True, slots=True)
class AttemptSummaryRow:
    attempt_id: uuid.UUID
    decision_id: uuid.UUID
    match_id: str
    participant_id: int
    status: str
    mode: str
    skipped: bool
    has_reflection: bool
    analysis_id: uuid.UUID | None
    created_at: datetime
    revealed_at: datetime | None


@dataclass(frozen=True, slots=True)
class AttemptsPage:
    items: list[AttemptSummaryRow]
    next_cursor: str | None = None


def _ms(value: datetime) -> int:
    return int(value.timestamp() * 1000)


async def list_attempts(
    session_factory: async_sessionmaker[AsyncSession],
    *,
    owner: uuid.UUID | None,
    limit: int,
    cursor: str | None,
) -> AttemptsPage:
    """CC-505: histórico das próprias tentativas (biblioteca de decisões, minha
    evolução), mais recente primeiro. Só metadados de localização/tempo — o
    conteúdo pedagógico continua atrás de GET /{attemptId}."""
    position = decode_attempts_cursor(cursor, owner=owner) if cursor else None
    async with session_factory() as session:
        stmt = (
            select(
                LearningAttemptModel.id,
                LearningAttemptModel.decision_id,
                DecisionPointModel.match_id,
                DecisionPointModel.participant_id,
                LearningAttemptModel.status,
                LearningAttemptModel.mode,
                LearningAttemptModel.skipped,
                LearningAttemptModel.reflection,
                LearningAttemptModel.analysis_id,
                LearningAttemptModel.created_at,
                LearningAttemptModel.revealed_at,
            )
            .join(DecisionPointModel, LearningAttemptModel.decision_id == DecisionPointModel.id)
            .where(LearningAttemptModel.user_id.is_not_distinct_from(owner))
        )
        if position is not None:
            cursor_created_at = datetime.fromtimestamp(position.created_at_ms / 1000, tz=UTC)
            stmt = stmt.where(
                tuple_(LearningAttemptModel.created_at, LearningAttemptModel.id)
                < tuple_(
                    literal(cursor_created_at, DateTime(timezone=True)),
                    literal(position.attempt_id, Uuid),
                )
            )
        stmt = stmt.order_by(
            LearningAttemptModel.created_at.desc(), LearningAttemptModel.id.desc()
        ).limit(limit + 1)
        rows = (await session.execute(stmt)).all()

    items = [
        AttemptSummaryRow(
            attempt_id=row.id,
            decision_id=row.decision_id,
            match_id=row.match_id,
            participant_id=row.participant_id,
            status=row.status,
            mode=row.mode,
            skipped=row.skipped,
            has_reflection=row.reflection is not None,
            analysis_id=row.analysis_id,
            created_at=row.created_at,
            revealed_at=row.revealed_at,
        )
        for row in rows[:limit]
    ]
    next_cursor: str | None = None
    if len(rows) > limit:
        last = items[-1]
        next_cursor = encode_attempts_cursor(
            AttemptsCursorPosition(created_at_ms=_ms(last.created_at), attempt_id=last.attempt_id),
            owner=owner,
        )
    return AttemptsPage(items=items, next_cursor=next_cursor)
