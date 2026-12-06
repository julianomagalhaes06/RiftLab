"""Diário de reflexões (06/12/2026): /api/v1/journal e sub-rotas.

Só as entradas do dono da sessão (como as tentativas, #11). O texto original nunca muda:
notas e revisitas só acrescentam; apagar remove o texto e mantém o XP.
"""

from __future__ import annotations

import uuid
from typing import Annotated

from fastapi import APIRouter, Query, Request, Response

from riftlab.api.routes.analyses import _configs
from riftlab.api.routes.learning import _owner
from riftlab.errors import ProblemDetail
from riftlab.learning.journal import (
    ENTRY_CAP,
    JournalFilters,
    add_note,
    erase_all,
    erase_entry,
    export_markdown,
    list_journal,
    patterns,
    revisit,
    revisit_queue,
)
from riftlab.shared.api.journal import (
    JournalEntry,
    JournalErased,
    JournalGrade,
    JournalNoteRequest,
    JournalObjective,
    JournalPage,
    JournalPatterns,
    JournalRevisitQueue,
    JournalRevisitRequest,
    JournalTheme,
)
from riftlab.shared.errors import InvalidRequestError

router = APIRouter(prefix="/api/v1/journal", tags=["journal"])

_ERRORS: dict[int | str, dict[str, object]] = {
    404: {"model": ProblemDetail},
    409: {"model": ProblemDetail},
    422: {"model": ProblemDetail},
}


def _filters(
    champion: int | None,
    objective: str | None,
    grade: str | None,
    theme: str | None,
    q: str | None,
    days: int | None,
) -> JournalFilters:
    query = (q or "").strip() or None
    return JournalFilters(
        champion=champion, objective=objective, grade=grade, theme=theme, query=query, days=days
    )


Champion = Annotated[int | None, Query(ge=1)]
Objective = Annotated[JournalObjective | None, Query()]
Grade = Annotated[JournalGrade | None, Query()]
Theme = Annotated[JournalTheme | None, Query()]
Search = Annotated[str | None, Query(max_length=100)]
Days = Annotated[int | None, Query(ge=1, le=3650)]


@router.get("", response_model=JournalPage, responses={422: {"model": ProblemDetail}})
async def get_journal(
    request: Request,
    champion: Champion = None,
    objective: Objective = None,
    grade: Grade = None,
    theme: Theme = None,
    q: Search = None,
    days: Days = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
    offset: Annotated[int, Query(ge=0, le=ENTRY_CAP)] = 0,
) -> JournalPage:
    """Entradas do mais recente ao mais antigo, com filtros e facetas do diário inteiro."""
    page = await list_journal(
        request.app.state.session_factory,
        _configs(request),
        owner=_owner(request),
        filters=_filters(champion, objective, grade, theme, q, days),
        limit=limit,
        offset=offset,
    )
    return JournalPage.model_validate(page)


@router.get("/revisit", response_model=JournalRevisitQueue)
async def get_revisits(request: Request) -> JournalRevisitQueue:
    """Reflexões com revisita vencida (3, 10 e 30 dias) e quando vence a próxima."""
    queue = await revisit_queue(
        request.app.state.session_factory, _configs(request), owner=_owner(request)
    )
    return JournalRevisitQueue.model_validate(queue)


@router.get("/patterns", response_model=JournalPatterns)
async def get_patterns(request: Request) -> JournalPatterns:
    """Padrões das próprias respostas com nota; INSUFFICIENT abaixo do mínimo."""
    found = await patterns(
        request.app.state.session_factory, _configs(request), owner=_owner(request)
    )
    return JournalPatterns.model_validate(found)


@router.get(
    "/export",
    response_class=Response,
    responses={200: {"content": {"text/markdown": {}}}, 422: {"model": ProblemDetail}},
)
async def export_journal(
    request: Request,
    champion: Champion = None,
    objective: Objective = None,
    grade: Grade = None,
    theme: Theme = None,
    q: Search = None,
    days: Days = None,
) -> Response:
    """O diário (com os mesmos filtros) em Markdown, para baixar."""
    text = await export_markdown(
        request.app.state.session_factory,
        _configs(request),
        owner=_owner(request),
        filters=_filters(champion, objective, grade, theme, q, days),
    )
    return Response(
        content=text,
        media_type="text/markdown; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="diario-riftlab.md"'},
    )


@router.post("/{attempt_id}/notes", response_model=JournalEntry, responses=_ERRORS)
async def post_note(
    attempt_id: uuid.UUID, body: JournalNoteRequest, request: Request
) -> JournalEntry:
    text = body.text.strip()
    entry = await add_note(
        request.app.state.session_factory,
        attempt_id,
        text,
        _configs(request),
        owner=_owner(request),
    )
    return JournalEntry.model_validate(entry)


@router.post("/{attempt_id}/revisit", response_model=JournalEntry, responses=_ERRORS)
async def post_revisit(
    attempt_id: uuid.UUID, body: JournalRevisitRequest, request: Request
) -> JournalEntry:
    text = (body.text or "").strip() or None
    entry = await revisit(
        request.app.state.session_factory,
        attempt_id,
        body.stance,
        text,
        _configs(request),
        owner=_owner(request),
    )
    return JournalEntry.model_validate(entry)


@router.delete("/{attempt_id}", status_code=204, responses=_ERRORS)
async def delete_entry(attempt_id: uuid.UUID, request: Request) -> Response:
    """Apaga o texto da entrada (porquê, reflexão e notas); o XP já ganho fica."""
    await erase_entry(
        request.app.state.session_factory, attempt_id, _configs(request), owner=_owner(request)
    )
    return Response(status_code=204)


@router.delete("", response_model=JournalErased, responses={422: {"model": ProblemDetail}})
async def delete_journal(
    request: Request, confirm: Annotated[bool, Query()] = False
) -> JournalErased:
    """Apaga o diário inteiro; pede `confirm=true` para não acontecer por engano."""
    if not confirm:
        raise InvalidRequestError("confirme com confirm=true para apagar o diário inteiro")
    erased = await erase_all(request.app.state.session_factory, owner=_owner(request))
    return JournalErased(erased=erased)
