"""POST /api/v1/learning-attempts e sub-rotas (CC-304, docs/learning-design.md).

Escolha antes da revelação: antes de REVEALED o estado não tem posição, pontuação,
custo nem compra histórica; pistas mostram só fatos disponíveis; revelar é
explícito, idempotente e cria (uma vez) a análise da tentativa.
"""

from __future__ import annotations

import uuid
from pathlib import Path
from typing import Annotated

from fastapi import APIRouter, Header, Query, Request, Response

from riftlab.api.routes.analyses import _configs
from riftlab.errors import ProblemDetail
from riftlab.learning.application import (
    answer_attempt,
    create_attempt,
    get_attempt,
    hint_attempt,
    list_attempts,
    progress,
    reflect_attempt,
    reveal_attempt,
)
from riftlab.learning.gamification import gamification
from riftlab.shared.api.common import PAGINATION_DEFAULT_LIMIT, PAGINATION_MAX_LIMIT, CursorPage
from riftlab.shared.api.learning import (
    LearningAttemptAnswerRequest,
    LearningAttemptCreateRequest,
    LearningAttemptHintRequest,
    LearningAttemptPublicState,
    LearningAttemptReflectionRequest,
    LearningAttemptRevealRequest,
    LearningAttemptSummary,
    LearningGamification,
    LearningProgress,
)

router = APIRouter(prefix="/api/v1/learning-attempts", tags=["learning"])


def _owner(request: Request) -> uuid.UUID | None:
    """Usuário da sessão (Sprint 2, #11): cada um só vê e altera as próprias tentativas."""
    user = getattr(request.state, "user", None)
    return user.id if user is not None else None


def _artifacts(request: Request) -> Path:
    """Modelo do late game por patch: o mesmo caminho da rota de análise."""
    return Path(request.app.state.settings.late_artifacts_dir)


_ERRORS: dict[int | str, dict[str, object]] = {
    404: {"model": ProblemDetail},
    409: {"model": ProblemDetail},
    422: {"model": ProblemDetail},
}


@router.post("", status_code=201, response_model=LearningAttemptPublicState, responses=_ERRORS)
async def post_attempt(
    body: LearningAttemptCreateRequest,
    request: Request,
    response: Response,
    idempotency_key: Annotated[str, Header(alias="Idempotency-Key", min_length=8, max_length=200)],
) -> LearningAttemptPublicState:
    payload = body.model_dump(mode="json", by_alias=True)
    state, created = await create_attempt(
        request.app.state.session_factory,
        payload,
        idempotency_key,
        _configs(request),
        owner=_owner(request),
        artifacts_dir=_artifacts(request),
    )
    if not created:
        response.status_code = 200
    return LearningAttemptPublicState.model_validate(state)


@router.get(
    "", response_model=CursorPage[LearningAttemptSummary], responses={422: {"model": ProblemDetail}}
)
async def list_own_attempts(
    request: Request,
    cursor: Annotated[str | None, Query()] = None,
    limit: Annotated[int, Query(ge=1, le=PAGINATION_MAX_LIMIT)] = PAGINATION_DEFAULT_LIMIT,
) -> CursorPage[LearningAttemptSummary]:
    """Biblioteca de decisões / minha evolução: só as tentativas do dono da sessão,
    mais recente primeiro. Metadado de localização e tempo, sem o conteúdo
    pedagógico (ver GET /{attemptId})."""
    page = await list_attempts(
        request.app.state.session_factory, owner=_owner(request), limit=limit, cursor=cursor
    )
    return CursorPage[LearningAttemptSummary](
        items=[
            LearningAttemptSummary.model_validate(
                {
                    "attemptId": row.attempt_id,
                    "decisionId": row.decision_id,
                    "matchId": row.match_id,
                    "participantId": row.participant_id,
                    "status": row.status,
                    "mode": row.mode,
                    "skipped": row.skipped,
                    "hasReflection": row.has_reflection,
                    "analysisId": row.analysis_id,
                    "createdAt": row.created_at,
                    "revealedAt": row.revealed_at,
                }
            )
            for row in page.items
        ],
        next_cursor=page.next_cursor,
    )


@router.get("/gamification", response_model=LearningGamification)
async def read_gamification(
    request: Request,
    match_id: Annotated[str | None, Query(alias="matchId", min_length=1, max_length=40)] = None,
) -> LearningGamification:
    """XP e nível, sequência, conquistas e missões da semana, das tentativas do usuário da
    sessão; com `matchId`, também as decisões já estudadas daquela partida."""
    return LearningGamification.model_validate(
        await gamification(
            request.app.state.session_factory, owner=_owner(request), match_id=match_id
        )
    )


@router.get("/progress", response_model=LearningProgress)
async def read_progress(request: Request) -> LearningProgress:
    """CC-505: contagens locais descritivas (não é nota nem estimativa de habilidade)."""
    return LearningProgress.model_validate(
        await progress(request.app.state.session_factory, owner=_owner(request))
    )


@router.get("/{attempt_id}", response_model=LearningAttemptPublicState, responses=_ERRORS)
async def read_attempt(attempt_id: uuid.UUID, request: Request) -> LearningAttemptPublicState:
    state = await get_attempt(
        request.app.state.session_factory, attempt_id, _configs(request), owner=_owner(request)
    )
    return LearningAttemptPublicState.model_validate(state)


@router.post("/{attempt_id}/answer", response_model=LearningAttemptPublicState, responses=_ERRORS)
async def post_answer(
    attempt_id: uuid.UUID, body: LearningAttemptAnswerRequest, request: Request
) -> LearningAttemptPublicState:
    state = await answer_attempt(
        request.app.state.session_factory,
        attempt_id,
        body.model_dump(mode="json", by_alias=True),
        _configs(request),
        owner=_owner(request),
    )
    return LearningAttemptPublicState.model_validate(state)


@router.post("/{attempt_id}/hint", response_model=LearningAttemptPublicState, responses=_ERRORS)
async def post_hint(
    attempt_id: uuid.UUID, body: LearningAttemptHintRequest, request: Request
) -> LearningAttemptPublicState:
    state = await hint_attempt(
        request.app.state.session_factory,
        attempt_id,
        body.level,
        _configs(request),
        owner=_owner(request),
    )
    return LearningAttemptPublicState.model_validate(state)


@router.post("/{attempt_id}/reveal", response_model=LearningAttemptPublicState, responses=_ERRORS)
async def post_reveal(
    attempt_id: uuid.UUID, body: LearningAttemptRevealRequest, request: Request
) -> LearningAttemptPublicState:
    state = await reveal_attempt(
        request.app.state.session_factory,
        attempt_id,
        _configs(request),
        owner=_owner(request),
        artifacts_dir=_artifacts(request),
    )
    return LearningAttemptPublicState.model_validate(state)


@router.post(
    "/{attempt_id}/reflection", response_model=LearningAttemptPublicState, responses=_ERRORS
)
async def post_reflection(
    attempt_id: uuid.UUID, body: LearningAttemptReflectionRequest, request: Request
) -> LearningAttemptPublicState:
    state = await reflect_attempt(
        request.app.state.session_factory,
        attempt_id,
        body.reflection,
        _configs(request),
        owner=_owner(request),
    )
    return LearningAttemptPublicState.model_validate(state)
