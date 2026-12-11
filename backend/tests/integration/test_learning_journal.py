"""Diário de reflexões (06/12/2026): entradas, notas, revisitas, padrões, exportar e apagar."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta

import pytest
from auth_helpers import sign_in, unique_email
from sqlalchemy import update
from test_analyses import _decisions

from riftlab.learning.journal import PATTERN_MIN_TOTAL, patterns
from riftlab.learning.models import JournalNoteModel, LearningAttemptModel


async def _studied(
    app_client,
    decision_id: str,
    *,
    rationale: str | None = "aproveita meus componentes",
    reflection: str | None = "Com mais magos, eu iria de resistência mágica",
    priority: str = "BALANCED",
) -> str:
    created = await app_client.post(
        "/api/v1/learning-attempts",
        json={"decisionId": decision_id, "objective": {"priority": priority}},
        headers={"Idempotency-Key": f"attempt-{uuid.uuid4()}"},
    )
    attempt = created.json()["attemptId"]
    answer = {"itemId": 100010, "skipped": False, "rationale": rationale}
    assert (
        await app_client.post(f"/api/v1/learning-attempts/{attempt}/answer", json=answer)
    ).status_code == 200
    if reflection is not None:
        await app_client.post(
            f"/api/v1/learning-attempts/{attempt}/reveal", json={"explicit": True}
        )
        reflected = await app_client.post(
            f"/api/v1/learning-attempts/{attempt}/reflection", json={"reflection": reflection}
        )
        assert reflected.status_code == 200, reflected.text
    return attempt


@pytest.mark.asyncio
@pytest.mark.parametrize("_demo_match", ["DEMO-0008"], indirect=True)
async def test_journal_entry_snapshot_notes_and_filters(
    app_client, session_factory, tmp_path, _demo_match
) -> None:
    decision = (await _decisions(app_client, session_factory, tmp_path, _demo_match))[-1]
    await sign_in(app_client, session_factory, unique_email())
    empty = (await app_client.get("/api/v1/journal")).json()
    assert empty["items"] == [] and empty["total"] == 0 and empty["entries"] == 0

    attempt = await _studied(app_client, decision["decisionId"])
    # Sem nada escrito (nem porquê, nem reflexão), a tentativa também é entrada (10/12/2026): o
    # diário mostra toda decisão estudada; o texto é opcional.
    silent = await _studied(app_client, decision["decisionId"], rationale=None, reflection=None)

    page = (await app_client.get("/api/v1/journal")).json()
    assert page["total"] == 2 and page["entries"] == 2
    unwritten = next(item for item in page["items"] if item["attemptId"] == silent)
    assert unwritten["rationale"] is None and unwritten["reflection"] is None
    assert unwritten["grade"] == "BEST"
    entry = next(item for item in page["items"] if item["attemptId"] == attempt)
    assert entry["attemptId"] == attempt and entry["decisionId"] == decision["decisionId"]
    assert entry["matchId"] == "DEMO-0008" and entry["objective"] == "BALANCED"
    assert entry["selectedItemId"] == 100010 and entry["selectedName"] == "Item Composto Sintético"
    assert entry["grade"] == "BEST" and entry["bestItemId"] == 100010
    assert entry["rationale"] == "aproveita meus componentes"
    assert entry["reflection"] == "Com mais magos, eu iria de resistência mágica"
    assert entry["notes"] == [] and entry["revisit"]["done"] == 0
    assert entry["revisit"]["total"] == 3 and entry["revisit"]["dueAt"] is not None
    assert {"objectives": [{"value": "BALANCED", "label": "Equilibrado", "count": 2}]}.items() <= {
        "objectives": page["facets"]["objectives"]
    }.items()

    # Nota posterior: o original fica como foi escrito.
    noted = await app_client.post(
        f"/api/v1/journal/{attempt}/notes", json={"text": "  Revendo: a cura deles pesou.  "}
    )
    assert noted.status_code == 200, noted.text
    body = noted.json()
    assert body["reflection"] == entry["reflection"]
    assert [(n["kind"], n["text"]) for n in body["notes"]] == [
        ("NOTE", "Revendo: a cura deles pesou.")
    ]
    blank = await app_client.post(f"/api/v1/journal/{attempt}/notes", json={"text": ""})
    assert blank.status_code == 422

    # Busca no texto (inclui notas), nota e objetivo.
    async def total(**params) -> int:
        return (await app_client.get("/api/v1/journal", params=params)).json()["total"]

    assert await total(q="CURA DELES") == 1
    assert await total(q="nada disso") == 0
    assert await total(grade="BEST") == 2 and await total(grade="WEAK") == 0
    assert await total(objective="DAMAGE") == 0 and await total(days=7) == 2
    assert (await app_client.get("/api/v1/journal", params={"theme": "XYZ"})).status_code == 422

    # Outra conta não vê nem mexe na entrada.
    await sign_in(app_client, session_factory, unique_email())
    assert (await app_client.get("/api/v1/journal")).json()["total"] == 0
    crossed = await app_client.post(f"/api/v1/journal/{attempt}/notes", json={"text": "oi"})
    assert crossed.status_code == 404


@pytest.mark.asyncio
@pytest.mark.parametrize("_demo_match", ["DEMO-0008"], indirect=True)
async def test_revisit_is_spaced_and_counts_xp(
    app_client, session_factory, tmp_path, _demo_match
) -> None:
    decision = (await _decisions(app_client, session_factory, tmp_path, _demo_match))[-1]
    await sign_in(app_client, session_factory, unique_email())
    attempt = await _studied(app_client, decision["decisionId"])
    before = (await app_client.get("/api/v1/learning-attempts/gamification")).json()["xp"]

    queue = (await app_client.get("/api/v1/journal/revisit")).json()
    assert queue["items"] == [] and queue["due"] == 0 and queue["nextDueAt"] is not None
    early = await app_client.post(f"/api/v1/journal/{attempt}/revisit", json={"stance": "KEEP"})
    assert early.status_code == 409 and early.json()["code"] == "JOURNAL_REVISIT_NOT_DUE"

    # Quatro dias depois da reflexão, a primeira revisita (3 dias) venceu.
    async with session_factory.begin() as session:
        await session.execute(
            update(LearningAttemptModel)
            .where(LearningAttemptModel.id == uuid.UUID(attempt))
            .values(reflected_at=datetime.now(UTC) - timedelta(days=4))
        )
    queue = (await app_client.get("/api/v1/journal/revisit")).json()
    assert queue["due"] == 1 and queue["items"][0]["attemptId"] == attempt
    done = await app_client.post(
        f"/api/v1/journal/{attempt}/revisit",
        json={"stance": "CHANGED", "text": "Hoje eu iria de Zhonya."},
    )
    assert done.status_code == 200, done.text
    entry = done.json()
    assert entry["revisit"]["done"] == 1
    assert [(n["kind"], n["stance"], n["text"]) for n in entry["notes"]] == [
        ("REVISIT", "CHANGED", "Hoje eu iria de Zhonya.")
    ]
    # A próxima (10 dias) conta a partir desta revisita: não vence de novo agora.
    again = await app_client.post(f"/api/v1/journal/{attempt}/revisit", json={"stance": "KEEP"})
    assert again.status_code == 409
    after = (await app_client.get("/api/v1/learning-attempts/gamification")).json()["xp"]
    assert after == before + 5


@pytest.mark.asyncio
@pytest.mark.parametrize("_demo_match", ["DEMO-0008"], indirect=True)
async def test_export_and_erase_keep_xp(app_client, session_factory, tmp_path, _demo_match) -> None:
    decision = (await _decisions(app_client, session_factory, tmp_path, _demo_match))[-1]
    await sign_in(app_client, session_factory, unique_email())
    first = await _studied(app_client, decision["decisionId"], reflection="**negrito** <b>x</b>")
    await _studied(app_client, decision["decisionId"], reflection="segunda reflexão")
    await app_client.post(f"/api/v1/journal/{first}/notes", json={"text": "nota antiga"})
    xp = (await app_client.get("/api/v1/learning-attempts/gamification")).json()["xp"]

    exported = await app_client.get("/api/v1/journal/export")
    assert exported.status_code == 200
    assert exported.headers["content-type"].startswith("text/markdown")
    assert "diario-riftlab.md" in exported.headers["content-disposition"]
    text = exported.text
    assert text.startswith("# Diário do RiftLab") and "2 entrada(s)" in text
    assert "Item Composto Sintético" in text and "**Depois — sua reflexão**" in text
    # Texto do usuário vira citação escapada, não marcação.
    assert r"> \*\*negrito\*\* \<b\>x\</b\>" in text and "nota antiga" in text

    erased = await app_client.delete(f"/api/v1/journal/{first}")
    assert erased.status_code == 204
    page = (await app_client.get("/api/v1/journal")).json()
    assert [e["attemptId"] for e in page["items"]] != [first] and page["total"] == 1
    async with session_factory() as session:
        row = await session.get(LearningAttemptModel, uuid.UUID(first))
        assert row is not None and row.reflection is None and row.rationale is None
        assert row.journal_erased_at is not None
        notes = await session.scalars(
            JournalNoteModel.__table__.select().where(
                JournalNoteModel.attempt_id == uuid.UUID(first)
            )
        )
        assert notes.all() == []
    # Apagado não volta pela reflexão, e o XP fica.
    rewrite = await app_client.post(
        f"/api/v1/learning-attempts/{first}/reflection", json={"reflection": "de novo"}
    )
    assert rewrite.status_code == 409
    assert (await app_client.get("/api/v1/learning-attempts/gamification")).json()["xp"] == xp
    assert (await app_client.get(f"/api/v1/journal/{first}/notes")).status_code in {404, 405}

    refused = await app_client.delete("/api/v1/journal")
    assert refused.status_code == 422
    everything = await app_client.delete("/api/v1/journal", params={"confirm": "true"})
    assert everything.json() == {"erased": 1}
    assert (await app_client.get("/api/v1/journal")).json()["entries"] == 0


@pytest.mark.asyncio
@pytest.mark.parametrize("_demo_match", ["DEMO-0008"], indirect=True)
async def test_patterns_need_a_minimum_sample(
    app_client, session_factory, tmp_path, _demo_match
) -> None:
    decision = (await _decisions(app_client, session_factory, tmp_path, _demo_match))[-1]
    owner = await sign_in(app_client, session_factory, unique_email())
    await _studied(app_client, decision["decisionId"], reflection=None)
    few = (await app_client.get("/api/v1/journal/patterns")).json()
    assert few["status"] == "INSUFFICIENT" and few["graded"] == 1
    assert few["needed"] == PATTERN_MIN_TOTAL and few["insights"] == []

    for _ in range(PATTERN_MIN_TOTAL - 1):
        await _studied(app_client, decision["decisionId"], rationale=None, reflection=None)
    ready = await patterns(session_factory, None, owner=owner)
    assert ready["status"] == "READY" and ready["graded"] == PATTERN_MIN_TOTAL
    assert ready["rate"] == 1.0
    objective = next(g for g in ready["groups"] if g["dimension"] == "OBJECTIVE")
    assert objective == {
        "dimension": "OBJECTIVE",
        "key": "BALANCED",
        "label": "Equilibrado",
        "count": PATTERN_MIN_TOTAL,
        "best": PATTERN_MIN_TOTAL,
        "rate": 1.0,
    }
    # Todo grupo igual à taxa geral: nenhum padrão a citar.
    assert ready["insights"] == []
    assert len(ready["months"]) == 6 and ready["months"][-1]["count"] == PATTERN_MIN_TOTAL
