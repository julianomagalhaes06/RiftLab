"""Diário de reflexões (06/12/2026, docs/learning-design.md "Diário").

Uma entrada é uma tentativa respondida com algo escrito: o porquê de antes da resposta, a
reflexão de depois, ou os dois. Ela guarda o retrato do momento (campeão, minuto, objetivo,
inimigos), a escolha, a nota e o melhor item, e os temas automáticos do contexto. O texto
original nunca muda; a pessoa acrescenta notas datadas e responde às revisitas.

- Revisitas (repetição espaçada): 3, 10 e 30 dias depois da reflexão (ou da revisita anterior),
  "mantenho" ou "mudei de ideia"; cada uma vale XP_REVISIT na gamificação.
- Padrões: só com PATTERN_MIN_TOTAL desafios com nota, e cada grupo (tema, objetivo, campeão)
  só com PATTERN_MIN_GROUP; um padrão é citado quando a taxa de acerto do grupo se afasta da
  geral em PATTERN_GAP ou mais. São contagens da própria pessoa, não estimativa de habilidade.
- Apagar: some o texto (porquê, reflexão e notas) e a entrada sai do diário; o XP já ganho fica.
"""

from __future__ import annotations

import uuid
from collections import Counter
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from riftlab.champions.application import latest_champion_assets
from riftlab.champions.models import ChampionModel
from riftlab.decisions.models import DecisionPointModel
from riftlab.ingestion.models import ParticipantModel
from riftlab.learning.application import _profiles, _threat_numbers
from riftlab.learning.gamification import TIMEZONE
from riftlab.learning.models import JournalNoteModel, LearningAttemptModel
from riftlab.shared.errors import ConflictError, NotFoundError

REVISIT_DAYS = (3, 10, 30)
NOTE_LIMIT = 20
ENTRY_CAP = 1000
PATTERN_MIN_TOTAL = 10
PATTERN_MIN_GROUP = 5
PATTERN_GAP = 0.15
PATTERN_INSIGHTS = 4
PATTERN_MONTHS = 6
LATE_MINUTE = 30

THEMES: dict[str, tuple[str, str]] = {
    # código: (rótulo do chip, como a frase do padrão cita o contexto)
    "MAGIC_DAMAGE": ("Dano mágico", "quando o time inimigo tem muito dano mágico"),
    "PHYSICAL_DAMAGE": ("Dano físico", "quando o time inimigo tem muito dano físico"),
    "HEALING": ("Cura", "quando o inimigo tem bastante cura"),
    "TANKS": ("Tanques", "contra times com tanques"),
    "HARD_CC": ("Muito controle", "contra muito controle"),
    "ASSASSINS": ("Assassinos", "contra assassinos"),
    "LOW_GOLD": ("Pouco ouro", "quando falta ouro para fechar qualquer opção"),
    "LATE_GAME": ("Fim de jogo", "no fim de jogo (30 min ou mais)"),
}
OBJECTIVES = {
    "BALANCED": "Equilibrado",
    "SURVIVAL": "Sobrevivência",
    "DAMAGE": "Dano",
    "UTILITY": "Utilidade",
}
GRADES = {"BEST": "Melhor", "GOOD": "Boa", "WEAK": "Serve menos aqui", "SKIPPED": "Não sei"}


@dataclass(slots=True)
class _Row:
    attempt: LearningAttemptModel
    point: DecisionPointModel
    champion_id: int | None
    notes: list[JournalNoteModel] = field(default_factory=list)
    themes: list[str] = field(default_factory=list)


@dataclass(frozen=True, slots=True)
class JournalFilters:
    champion: int | None = None
    objective: str | None = None
    grade: str | None = None
    theme: str | None = None
    query: str | None = None
    days: int | None = None


def _aware(moment: datetime) -> datetime:
    return moment if moment.tzinfo else moment.replace(tzinfo=UTC)


def _priority(row: LearningAttemptModel) -> str:
    value = (row.objective or {}).get("priority")
    return value if isinstance(value, str) else "BALANCED"


def _grade(row: LearningAttemptModel) -> str | None:
    """A nota do veredito (study_v2); None em tentativas antigas sem nota."""
    if row.status == "OPEN" or not any("grade" in o for o in row.options or []):
        return None
    if row.skipped or row.selected_item_id is None:
        return "SKIPPED"
    chosen = next((o for o in row.options if o.get("itemId") == row.selected_item_id), None)
    grade = chosen.get("grade") if chosen else None
    return grade if isinstance(grade, str) else None


def _best(row: LearningAttemptModel) -> dict[str, Any] | None:
    return next((o for o in row.options or [] if o.get("grade") == "BEST"), None)


def _option(row: LearningAttemptModel, item_id: int | None) -> dict[str, Any] | None:
    return next((o for o in row.options or [] if o.get("itemId") == item_id), None)


def themes_for(
    point: DecisionPointModel, options: list[dict[str, Any]], configs: Path | None
) -> list[str]:
    """Temas do contexto com os mesmos números das pistas e da análise."""
    values = (point.features or {}).get("values", {})
    themes: list[str] = []
    enemies = values.get("enemy_champion_ids")
    patch = values.get("patch")
    profiles = _profiles(configs, patch) if configs is not None and isinstance(patch, str) else None
    if isinstance(enemies, list) and enemies:
        numbers = _threat_numbers(enemies, profiles)
        if numbers is not None:
            if numbers["magicShare"] >= 0.6:
                themes.append("MAGIC_DAMAGE")
            elif numbers["magicShare"] <= 0.4:
                themes.append("PHYSICAL_DAMAGE")
            if (numbers.get("healers") or 0) >= 2:
                themes.append("HEALING")
            if (numbers.get("tanks") or 0) >= 2:
                themes.append("TANKS")
            if (numbers.get("hardCc") or 0) >= 3:
                themes.append("HARD_CC")
            if (numbers.get("assassins") or 0) >= 2:
                themes.append("ASSASSINS")
    gold = values.get("gold_estimate")
    costs = [o["remainingCost"] for o in options if isinstance(o.get("remainingCost"), int | float)]
    if isinstance(gold, int | float) and costs and gold < min(costs):
        themes.append("LOW_GOLD")
    if point.event_timestamp_ms >= LATE_MINUTE * 60_000:
        themes.append("LATE_GAME")
    return themes


def _listed(row: LearningAttemptModel) -> bool:
    """Entrada do diário (10/12/2026): toda decisão estudada (respondida ou revelada) que a pessoa
    não apagou, com ou sem texto. Antes só as com porquê ou reflexão; as demais ficavam numa
    "biblioteca" à parte, sem campeão, momento nem nota."""
    return row.journal_erased_at is None


def _written(row: LearningAttemptModel) -> bool:
    return row.journal_erased_at is None and bool(
        (row.reflection or "").strip() or (row.rationale or "").strip()
    )


async def _load_rows(
    session: AsyncSession,
    owner: uuid.UUID | None,
    configs: Path | None,
    *,
    attempt_id: uuid.UUID | None = None,
    lock: bool = False,
) -> list[_Row]:
    statement = (
        select(LearningAttemptModel, DecisionPointModel, ParticipantModel.champion_id)
        .join(DecisionPointModel, DecisionPointModel.id == LearningAttemptModel.decision_id)
        .outerjoin(
            ParticipantModel,
            (ParticipantModel.match_id == DecisionPointModel.match_id)
            & (ParticipantModel.participant_id == DecisionPointModel.participant_id),
        )
        .where(
            LearningAttemptModel.user_id.is_not_distinct_from(owner),
            LearningAttemptModel.status != "OPEN",
        )
        .order_by(LearningAttemptModel.created_at.desc(), LearningAttemptModel.id.desc())
        .limit(ENTRY_CAP)
    )
    if attempt_id is not None:
        statement = statement.where(LearningAttemptModel.id == attempt_id)
        if lock:
            statement = statement.with_for_update(of=LearningAttemptModel)
    rows = [
        _Row(attempt=a, point=p, champion_id=c)
        for a, p, c in (await session.execute(statement)).all()
    ]
    if rows:
        notes = (
            (
                await session.execute(
                    select(JournalNoteModel)
                    .where(JournalNoteModel.attempt_id.in_([r.attempt.id for r in rows]))
                    .order_by(JournalNoteModel.created_at, JournalNoteModel.id)
                )
            )
            .scalars()
            .all()
        )
        by_attempt: dict[uuid.UUID, list[JournalNoteModel]] = {}
        for note in notes:
            by_attempt.setdefault(note.attempt_id, []).append(note)
        for row in rows:
            row.notes = by_attempt.get(row.attempt.id, [])
            row.themes = themes_for(row.point, row.attempt.options or [], configs)
    return rows


async def _champions(session: AsyncSession, ids: set[int]) -> dict[int, dict[str, Any]]:
    if not ids:
        return {}
    assets = await latest_champion_assets(session, sorted(ids))
    names = dict(
        (
            await session.execute(
                select(ChampionModel.champion_key, ChampionModel.name).where(
                    ChampionModel.champion_key.in_(ids)
                )
            )
        )
        .tuples()
        .all()
    )
    names.update({key: asset.name for key, asset in assets.items()})
    return {
        key: {
            "championId": key,
            "name": names[key],
            "dataDragonVersion": assets[key].data_dragon_version if key in assets else None,
            "imageFile": assets[key].image_file if key in assets else None,
        }
        for key in ids
        if key in names
    }


def _revisits(row: _Row) -> list[JournalNoteModel]:
    return [n for n in row.notes if n.kind == "REVISIT"]


def revisit_due_at(row: _Row) -> datetime | None:
    """Quando a próxima revisita vence; None sem reflexão ou depois das três."""
    attempt = row.attempt
    if not _written(attempt) or not (attempt.reflection or "").strip():
        return None
    done = _revisits(row)
    if len(done) >= len(REVISIT_DAYS):
        return None
    base = done[-1].created_at if done else (attempt.reflected_at or attempt.created_at)
    return _aware(base) + timedelta(days=REVISIT_DAYS[len(done)])


def _enemy_ids(row: _Row) -> list[int]:
    enemies = (row.point.features or {}).get("values", {}).get("enemy_champion_ids")
    return [e for e in enemies if isinstance(e, int)] if isinstance(enemies, list) else []


def _entry(row: _Row, champions: dict[int, dict[str, Any]]) -> dict[str, Any]:
    attempt = row.attempt
    best = _best(attempt)
    chosen = _option(attempt, attempt.selected_item_id)
    due = revisit_due_at(row)
    return {
        "attemptId": attempt.id,
        "decisionId": attempt.decision_id,
        "matchId": row.point.match_id,
        "participantId": row.point.participant_id,
        "createdAt": attempt.created_at,
        "reflectedAt": attempt.reflected_at,
        "timestampMs": row.point.event_timestamp_ms,
        "objective": _priority(attempt),
        "champion": champions.get(row.champion_id) if row.champion_id is not None else None,
        "enemies": [champions[e] for e in _enemy_ids(row) if e in champions],
        "selectedItemId": attempt.selected_item_id,
        "selectedName": chosen.get("name") if chosen else None,
        "skipped": attempt.skipped,
        "grade": _grade(attempt),
        "bestItemId": best.get("itemId") if best else None,
        "bestName": best.get("name") if best else None,
        "rationale": attempt.rationale,
        "reflection": attempt.reflection,
        "themes": [{"code": t, "label": THEMES[t][0]} for t in row.themes],
        "notes": [
            {
                "noteId": n.id,
                "kind": n.kind,
                "stance": n.stance,
                "text": n.text,
                "createdAt": n.created_at,
            }
            for n in row.notes
        ],
        "revisit": {"done": len(_revisits(row)), "total": len(REVISIT_DAYS), "dueAt": due},
    }


def _matches(row: _Row, filters: JournalFilters, now: datetime) -> bool:
    attempt = row.attempt
    if filters.champion is not None and row.champion_id != filters.champion:
        return False
    if filters.objective and _priority(attempt) != filters.objective:
        return False
    if filters.grade and _grade(attempt) != filters.grade:
        return False
    if filters.theme and filters.theme not in row.themes:
        return False
    if filters.days and _aware(attempt.created_at) < now - timedelta(days=filters.days):
        return False
    if filters.query:
        needle = filters.query.casefold()
        texts = [attempt.rationale or "", attempt.reflection or ""]
        texts += [n.text or "" for n in row.notes]
        chosen = _option(attempt, attempt.selected_item_id)
        best = _best(attempt)
        texts += [str((chosen or {}).get("name") or ""), str((best or {}).get("name") or "")]
        if not any(needle in text.casefold() for text in texts):
            return False
    return True


def _facets(rows: list[_Row], champions: dict[int, dict[str, Any]]) -> dict[str, Any]:
    champion_counts = Counter(r.champion_id for r in rows if r.champion_id in champions)
    objective_counts = Counter(_priority(r.attempt) for r in rows)
    grade_counts = Counter(g for r in rows if (g := _grade(r.attempt)) is not None)
    theme_counts = Counter(t for r in rows for t in r.themes)
    return {
        "champions": [
            {"championId": key, "name": champions[key]["name"], "count": count}
            for key, count in sorted(
                champion_counts.items(), key=lambda kv: champions[kv[0]]["name"]
            )
        ],
        "objectives": [
            {"value": key, "label": OBJECTIVES.get(key, key), "count": objective_counts[key]}
            for key in OBJECTIVES
            if objective_counts[key]
        ],
        "grades": [
            {"value": key, "label": GRADES[key], "count": grade_counts[key]}
            for key in GRADES
            if grade_counts[key]
        ],
        "themes": [
            {"value": key, "label": THEMES[key][0], "count": theme_counts[key]}
            for key in THEMES
            if theme_counts[key]
        ],
    }


async def _journal_rows(
    session: AsyncSession, owner: uuid.UUID | None, configs: Path | None
) -> tuple[list[_Row], dict[int, dict[str, Any]]]:
    rows = [r for r in await _load_rows(session, owner, configs) if _listed(r.attempt)]
    ids = {r.champion_id for r in rows if r.champion_id is not None}
    ids |= {e for r in rows for e in _enemy_ids(r)}
    return rows, await _champions(session, ids)


async def list_journal(
    session_factory: async_sessionmaker[AsyncSession],
    configs: Path | None,
    *,
    owner: uuid.UUID | None = None,
    filters: JournalFilters | None = None,
    limit: int = 20,
    offset: int = 0,
    now: datetime | None = None,
) -> dict[str, Any]:
    """Entradas do mais recente ao mais antigo, filtradas; facetas sobre o diário inteiro."""
    moment = now or datetime.now(UTC)
    async with session_factory() as session:
        rows, champions = await _journal_rows(session, owner, configs)
    chosen = [r for r in rows if _matches(r, filters or JournalFilters(), moment)]
    return {
        "items": [_entry(r, champions) for r in chosen[offset : offset + limit]],
        "total": len(chosen),
        "entries": len(rows),
        "facets": _facets(rows, champions),
    }


async def revisit_queue(
    session_factory: async_sessionmaker[AsyncSession],
    configs: Path | None,
    *,
    owner: uuid.UUID | None = None,
    now: datetime | None = None,
    limit: int = 5,
) -> dict[str, Any]:
    """Reflexões cuja revisita venceu (a mais atrasada primeiro) e quando vence a próxima."""
    moment = now or datetime.now(UTC)
    async with session_factory() as session:
        rows, champions = await _journal_rows(session, owner, configs)
    scheduled = [(when, r) for r in rows if (when := revisit_due_at(r)) is not None]
    overdue = sorted((pair for pair in scheduled if pair[0] <= moment), key=lambda pair: pair[0])
    upcoming = [d for d, _ in scheduled if d > moment]
    return {
        "items": [_entry(r, champions) for _, r in overdue[:limit]],
        "due": len(overdue),
        "nextDueAt": min(upcoming) if upcoming else None,
    }


async def _entry_for_update(
    session: AsyncSession, owner: uuid.UUID | None, attempt_id: uuid.UUID, configs: Path | None
) -> _Row:
    rows = await _load_rows(session, owner, configs, attempt_id=attempt_id, lock=True)
    if not rows or not _listed(rows[0].attempt):
        raise NotFoundError(f"entrada {attempt_id} não está no diário")
    return rows[0]


async def get_entry(
    session_factory: async_sessionmaker[AsyncSession],
    attempt_id: uuid.UUID,
    configs: Path | None,
    *,
    owner: uuid.UUID | None = None,
) -> dict[str, Any]:
    async with session_factory() as session:
        rows = await _load_rows(session, owner, configs, attempt_id=attempt_id)
        if not rows or not _listed(rows[0].attempt):
            raise NotFoundError(f"entrada {attempt_id} não está no diário")
        row = rows[0]
        ids = {row.champion_id} if row.champion_id is not None else set()
        champions = await _champions(session, ids | set(_enemy_ids(row)))
    return _entry(row, champions)


async def add_note(
    session_factory: async_sessionmaker[AsyncSession],
    attempt_id: uuid.UUID,
    text: str,
    configs: Path | None,
    *,
    owner: uuid.UUID | None = None,
) -> dict[str, Any]:
    """Nota posterior datada; o texto original da entrada não muda."""
    async with session_factory.begin() as session:
        row = await _entry_for_update(session, owner, attempt_id, configs)
        if sum(n.kind == "NOTE" for n in row.notes) >= NOTE_LIMIT:
            raise ConflictError("JOURNAL_NOTE_LIMIT")
        session.add(JournalNoteModel(attempt_id=attempt_id, user_id=owner, kind="NOTE", text=text))
    return await get_entry(session_factory, attempt_id, configs, owner=owner)


async def revisit(
    session_factory: async_sessionmaker[AsyncSession],
    attempt_id: uuid.UUID,
    stance: str,
    text: str | None,
    configs: Path | None,
    *,
    owner: uuid.UUID | None = None,
    now: datetime | None = None,
) -> dict[str, Any]:
    """Responde à revisita vencida: "mantenho" (KEEP) ou "mudei de ideia" (CHANGED)."""
    moment = now or datetime.now(UTC)
    async with session_factory.begin() as session:
        row = await _entry_for_update(session, owner, attempt_id, configs)
        due = revisit_due_at(row)
        if due is None or due > moment:
            raise ConflictError("JOURNAL_REVISIT_NOT_DUE")
        session.add(
            JournalNoteModel(
                attempt_id=attempt_id,
                user_id=owner,
                kind="REVISIT",
                stance=stance,
                text=text,
                created_at=moment,
            )
        )
    return await get_entry(session_factory, attempt_id, configs, owner=owner)


async def erase_entry(
    session_factory: async_sessionmaker[AsyncSession],
    attempt_id: uuid.UUID,
    configs: Path | None,
    *,
    owner: uuid.UUID | None = None,
) -> None:
    """Apaga o texto da entrada (porquê, reflexão e notas). O XP já ganho fica."""
    async with session_factory.begin() as session:
        row = await _entry_for_update(session, owner, attempt_id, configs)
        _erase(row.attempt)
        await session.execute(
            delete(JournalNoteModel).where(JournalNoteModel.attempt_id == attempt_id)
        )


def _erase(attempt: LearningAttemptModel) -> None:
    attempt.rationale = None
    attempt.reflection = None
    attempt.journal_erased_at = datetime.now(UTC)


async def erase_all(
    session_factory: async_sessionmaker[AsyncSession], *, owner: uuid.UUID | None = None
) -> int:
    """Apaga o diário inteiro da pessoa; devolve quantas entradas saíram."""
    async with session_factory.begin() as session:
        attempts = (
            (
                await session.execute(
                    select(LearningAttemptModel)
                    .where(
                        LearningAttemptModel.user_id.is_not_distinct_from(owner),
                        LearningAttemptModel.journal_erased_at.is_(None),
                    )
                    .with_for_update()
                )
            )
            .scalars()
            .all()
        )
        erased = [a for a in attempts if a.status != "OPEN"]
        for attempt in erased:
            _erase(attempt)
        if erased:
            await session.execute(
                delete(JournalNoteModel).where(
                    JournalNoteModel.attempt_id.in_([a.id for a in erased])
                )
            )
    return len(erased)


def _rate(best: int, count: int) -> float:
    return best / count if count else 0.0


async def patterns(
    session_factory: async_sessionmaker[AsyncSession],
    configs: Path | None,
    *,
    owner: uuid.UUID | None = None,
    now: datetime | None = None,
) -> dict[str, Any]:
    """Padrões das próprias respostas com nota (escritas ou não). Abaixo do mínimo, só diz
    quantos desafios faltam; nenhuma conclusão sai de amostra pequena."""
    moment = now or datetime.now(UTC)
    async with session_factory() as session:
        rows = [r for r in await _load_rows(session, owner, configs) if _grade(r.attempt)]
        champions = await _champions(
            session, {r.champion_id for r in rows if r.champion_id is not None}
        )
    graded = len(rows)
    best_total = sum(_grade(r.attempt) == "BEST" for r in rows)
    base = {
        "graded": graded,
        "best": best_total,
        "needed": PATTERN_MIN_TOTAL,
        "minGroup": PATTERN_MIN_GROUP,
    }
    if graded < PATTERN_MIN_TOTAL:
        return {**base, "status": "INSUFFICIENT", "groups": [], "insights": [], "months": []}
    overall = _rate(best_total, graded)

    tallies: dict[tuple[str, str], list[int]] = {}
    for row in rows:
        hit = int(_grade(row.attempt) == "BEST")
        keys = [("OBJECTIVE", _priority(row.attempt))]
        keys += [("THEME", t) for t in row.themes]
        if row.champion_id in champions:
            keys.append(("CHAMPION", str(row.champion_id)))
        for key in keys:
            tally = tallies.setdefault(key, [0, 0])
            tally[0] += 1
            tally[1] += hit

    def label(dimension: str, key: str) -> str:
        if dimension == "OBJECTIVE":
            return OBJECTIVES.get(key, key)
        if dimension == "THEME":
            return THEMES[key][0]
        return str(champions[int(key)]["name"])

    def phrase(dimension: str, key: str) -> str:
        if dimension == "OBJECTIVE":
            return f"com o objetivo {OBJECTIVES.get(key, key)}"
        if dimension == "THEME":
            return THEMES[key][1]
        return f"jogando de {champions[int(key)]['name']}"

    groups: list[dict[str, Any]] = [
        {
            "dimension": dimension,
            "key": key,
            "label": label(dimension, key),
            "count": count,
            "best": best,
            "rate": round(_rate(best, count), 3),
        }
        for (dimension, key), (count, best) in sorted(tallies.items())
        if count >= PATTERN_MIN_GROUP
    ]
    insights: list[dict[str, Any]] = []
    for group in sorted(groups, key=lambda g: -abs(g["rate"] - overall)):
        gap = group["rate"] - overall
        if abs(gap) < PATTERN_GAP or len(insights) == PATTERN_INSIGHTS:
            continue
        direction = "mais" if gap > 0 else "menos"
        insights.append(
            {
                "kind": "STRONGER" if gap > 0 else "WEAKER",
                "dimension": group["dimension"],
                "key": group["key"],
                "text": (
                    f"Você acha a melhor opção {direction} vezes "
                    f"{phrase(group['dimension'], group['key'])}: {group['best']} de "
                    f"{group['count']} ({group['rate']:.0%}), contra {overall:.0%} no geral."
                ),
            }
        )

    months: list[dict[str, Any]] = []
    local = moment.astimezone(TIMEZONE)  # meses no horário de Brasília, como a sequência
    year, month = local.year, local.month
    for _ in range(PATTERN_MONTHS):
        month_key = f"{year:04d}-{month:02d}"
        part = [
            r
            for r in rows
            if _aware(r.attempt.created_at).astimezone(TIMEZONE).strftime("%Y-%m") == month_key
        ]
        months.append(
            {
                "month": month_key,
                "count": len(part),
                "best": sum(_grade(r.attempt) == "BEST" for r in part),
            }
        )
        year, month = (year, month - 1) if month > 1 else (year - 1, 12)
    months.reverse()
    return {
        **base,
        "status": "READY",
        "rate": round(overall, 3),
        "groups": groups,
        "insights": insights,
        "months": months,
    }


def _clock(ms: int) -> str:
    seconds = ms // 1000
    return f"{seconds // 60}:{seconds % 60:02d}"


def _md(text: str) -> str:
    """Texto do usuário como citação Markdown, sem virar marcação."""
    escaped = "".join(f"\\{c}" if c in "\\`*_[]<>#|" else c for c in text.strip())
    return "\n".join(f"> {line}" if line else ">" for line in escaped.splitlines())


async def export_markdown(
    session_factory: async_sessionmaker[AsyncSession],
    configs: Path | None,
    *,
    owner: uuid.UUID | None = None,
    filters: JournalFilters | None = None,
    now: datetime | None = None,
) -> str:
    moment = now or datetime.now(UTC)
    page = await list_journal(
        session_factory, configs, owner=owner, filters=filters, limit=ENTRY_CAP, now=moment
    )
    lines = [
        "# Diário do RiftLab",
        "",
        f"Exportado em {moment:%d/%m/%Y}. {page['total']} entrada(s).",
        "",
    ]
    for entry in page["items"]:
        champion = (entry["champion"] or {}).get("name") or "Campeão"
        when = _aware(entry["createdAt"]).strftime("%d/%m/%Y")
        lines += [f"## {champion} aos {_clock(entry['timestampMs'])} · {when}", ""]
        lines.append(f"- Objetivo: {OBJECTIVES.get(entry['objective'], entry['objective'])}")
        if entry["enemies"]:
            lines.append("- Inimigos: " + ", ".join(e["name"] for e in entry["enemies"]))
        if entry["themes"]:
            lines.append("- Temas: " + ", ".join(t["label"] for t in entry["themes"]))
        choice = "Não sei" if entry["skipped"] else entry["selectedName"] or "—"
        grade = GRADES.get(entry["grade"] or "", "")
        lines.append(f"- Sua escolha: {choice}" + (f" ({grade})" if grade else ""))
        if entry["bestName"] and entry["bestItemId"] != entry["selectedItemId"]:
            lines.append(f"- Melhor nesta partida: {entry['bestName']}")
        lines.append("")
        if entry["rationale"]:
            lines += ["**Antes — seu porquê**", "", _md(entry["rationale"]), ""]
        if entry["reflection"]:
            lines += ["**Depois — sua reflexão**", "", _md(entry["reflection"]), ""]
        for note in entry["notes"]:
            day = _aware(note["createdAt"]).strftime("%d/%m/%Y")
            if note["kind"] == "REVISIT":
                stance = "mantenho" if note["stance"] == "KEEP" else "mudei de ideia"
                lines.append(f"*Revisita em {day}: {stance}.*")
            else:
                lines.append(f"*Nota em {day}:*")
            if note["text"]:
                lines += ["", _md(note["text"])]
            lines.append("")
    return "\n".join(lines).rstrip() + "\n"
