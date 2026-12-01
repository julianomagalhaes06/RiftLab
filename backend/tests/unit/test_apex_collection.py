"""CC-1506: coleta de elo alto — ordem da escada, deduplicação, patch e manifesto sem jogador."""

from __future__ import annotations

import hashlib
import json
from dataclasses import dataclass
from pathlib import Path

import pytest

from riftlab.collection.apex import (
    APEX_TIERS,
    MAX_CONSECUTIVE_FAILURES,
    ApexPlan,
    collect_apex,
    known_match_ids,
    split_of,
)
from riftlab.ingestion.infrastructure.raw_store import DurableRawMatchStore
from riftlab.shared.errors import (
    SourceAuthError,
    SourceError,
    SourceNotFoundError,
    SourceRateLimitedError,
    SourceSchemaError,
)


@dataclass
class _Body:
    body: bytes
    sha256: str


def _body(payload: dict) -> _Body:
    raw = json.dumps(payload).encode()
    return _Body(raw, hashlib.sha256(raw).hexdigest())


class FakeTransport:
    def __init__(self) -> None:
        self.requests_made = 0
        self.listed: list[str] = []

    async def fetch_apex_league(self, tier: str) -> list[dict]:
        self.requests_made += 1
        ladder = {
            "CHALLENGER": [
                {"puuid": "puuid-low", "leaguePoints": 900},
                {"puuid": "puuid-top", "leaguePoints": 1500},
            ],
            "GRANDMASTER": [{"puuid": "puuid-gm", "leaguePoints": 400}],
            "MASTER": [],
        }
        return ladder[tier]

    async def fetch_league_division(self, tier: str, division: str, page: int) -> list[dict]:
        self.requests_made += 1
        if division == "I" and page == 1:
            return [
                {"puuid": "puuid-d1b", "leaguePoints": 10},
                {"puuid": "puuid-d1a", "leaguePoints": 80},
            ]
        if division == "II" and page == 1:
            return [{"puuid": "puuid-d2", "leaguePoints": 50}]
        return []

    async def list_match_ids_by_puuid(self, puuid, *, queue, start, count, start_time):
        self.requests_made += 1
        self.listed.append(puuid)
        return {
            "puuid-top": ["BR1_1", "BR1_2"],
            "puuid-low": ["BR1_2", "BR1_3"],
            "puuid-gm": ["BR1_4"],
            "puuid-d1a": ["BR1_5"],
            "puuid-d1b": ["BR1_6"],
            "puuid-d2": ["BR1_7"],
        }[puuid]

    async def fetch_match(self, match_id: str) -> _Body:
        self.requests_made += 1
        version = "16.22.1.1" if match_id == "BR1_3" else "16.23.700.1"
        return _body({"metadata": {"matchId": match_id}, "info": {"gameVersion": version}})

    async def fetch_timeline(self, match_id: str) -> _Body:
        self.requests_made += 1
        return _body({"metadata": {"matchId": match_id}, "info": {"frames": []}})


@pytest.mark.asyncio
async def test_apex_collection_orders_by_points_dedupes_filters_patch_and_keeps_no_player_ids(
    tmp_path: Path,
):
    transport = FakeTransport()
    store = DurableRawMatchStore(tmp_path / "raw")
    manifest = await collect_apex(
        transport, store, ApexPlan("16.23", 1_700_000_000, 10, 20, 100), known={"BR1_4"}
    )
    assert transport.listed == ["puuid-top", "puuid-low", "puuid-gm"]  # maior pontuação primeiro
    stored = sorted(
        manifest["split"]["trainMatchIds"]
        + manifest["split"]["validationMatchIds"]
        + manifest["split"]["testMatchIds"]
    )
    assert stored == ["BR1_1", "BR1_2"]  # BR1_3 é de outro patch; BR1_4 já era conhecido
    assert manifest["counts"]["OTHER_PATCH"] == 1 and manifest["counts"]["DUPLICATE"] == 2
    assert store.read_if_valid("BR1_1", "timeline") is not None
    assert "puuid" not in json.dumps(manifest)
    assert all(split_of(m) == split_of(m) for m in stored)  # determinística


@pytest.mark.asyncio
async def test_second_round_skips_players_already_listed_and_goes_down_to_diamond(
    tmp_path: Path,
):
    transport = FakeTransport()
    store = DurableRawMatchStore(tmp_path / "raw")
    plan = ApexPlan(
        "16.23",
        1_700_000_000,
        3,
        20,
        100,
        ("CHALLENGER", "GRANDMASTER", "MASTER", "DIAMOND"),
        skip_players=2,
    )
    manifest = await collect_apex(transport, store, plan)
    # Elite pela pontuação (top, low, gm); Diamante com divisões intercaladas (d1a, d2, d1b);
    # pula 2.
    assert transport.listed == ["puuid-gm", "puuid-d1a", "puuid-d2"]
    assert manifest["matchTier"] == {
        "BR1_4": "GRANDMASTER",
        "BR1_5": "DIAMOND_I",
        "BR1_7": "DIAMOND_II",
    }
    assert manifest["counts"]["PLAYERS_DIAMOND_I"] == 1 and manifest["skipPlayers"] == 2
    assert "puuid" not in json.dumps(manifest)


class FlakyTransport(FakeTransport):
    """Rede cai em algumas chamadas de partida (como o Wi-Fi às 13h33 de 23/11)."""

    def __init__(self, failures: int) -> None:
        super().__init__()
        self.failures = failures

    async def fetch_match(self, match_id: str) -> _Body:
        if self.failures > 0:
            self.failures -= 1
            raise SourceError(code="UPSTREAM_UNAVAILABLE", detail="falha de rede após 5 tentativas")
        return await super().fetch_match(match_id)


@pytest.mark.asyncio
async def test_network_outage_waits_and_retries_then_stops_with_partial_manifest(tmp_path: Path):
    waits: list[float] = []

    async def fake_sleep(seconds: float) -> None:
        waits.append(seconds)

    plan = ApexPlan("16.23", 1_700_000_000, 10, 20, 100)
    short = await collect_apex(
        FlakyTransport(2), DurableRawMatchStore(tmp_path / "a"), plan, sleep=fake_sleep
    )
    assert waits == [30, 60] and short["counts"]["NETWORK_WAITS"] == 2
    assert short["counts"]["MATCHES_STORED"] == 3 and "STOPPED_NETWORK" not in short["counts"]

    waits.clear()
    long = await collect_apex(
        FlakyTransport(100), DurableRawMatchStore(tmp_path / "b"), plan, sleep=fake_sleep
    )
    assert long["counts"]["STOPPED_NETWORK"] == 1 and len(waits) == 7
    assert long["counts"].get("MATCHES_STORED", 0) == 0 and "split" in long


@pytest.mark.asyncio
async def test_diamond_only_round_spreads_players_across_divisions(tmp_path: Path):
    transport = FakeTransport()
    plan = ApexPlan("16.23", 1_700_000_000, 4, 20, 100, ("DIAMOND",))
    manifest = await collect_apex(transport, DurableRawMatchStore(tmp_path / "raw"), plan)
    assert transport.listed == ["puuid-d1a", "puuid-d2"]  # 1 por divisão; III e IV vazias
    assert manifest["counts"]["PLAYERS_DIAMOND_II"] == 1


@pytest.mark.asyncio
async def test_matches_from_other_platforms_are_skipped_without_fetching(tmp_path: Path):
    class TransferredAccount(FakeTransport):
        fetched: list[str]

        async def list_match_ids_by_puuid(self, puuid, *, queue, start, count, start_time):
            self.requests_made += 1
            return ["LA1_1599", "BR1_8"]

        async def fetch_match(self, match_id: str) -> _Body:
            self.fetched = [*getattr(self, "fetched", []), match_id]
            return await super().fetch_match(match_id)

    transport = TransferredAccount()
    plan = ApexPlan("16.23", 1_700_000_000, 1, 20, 100, ("DIAMOND",))
    manifest = await collect_apex(transport, DurableRawMatchStore(tmp_path / "raw"), plan)
    assert transport.fetched == ["BR1_8"]
    assert manifest["counts"]["OTHER_PLATFORM"] == 1
    assert manifest["counts"]["MATCHES_STORED"] == 1


class BrokenItems(FakeTransport):
    """Cada partida falha de um jeito: 404, formato inesperado e defeito no nosso código."""

    async def fetch_match(self, match_id: str) -> _Body:
        if match_id == "BR1_1":
            raise SourceNotFoundError(code="RIOT_NOT_FOUND", detail="match não encontrado")
        if match_id == "BR1_2":
            raise SourceSchemaError(code="SCHEMA_UNSUPPORTED", detail="corpo inválido")
        return await super().fetch_match(match_id)

    async def fetch_timeline(self, match_id: str) -> _Body:
        if match_id == "BR1_4":
            raise KeyError("frames")
        return await super().fetch_timeline(match_id)

    async def list_match_ids_by_puuid(self, puuid, *, queue, start, count, start_time):
        if puuid == "puuid-d1a":
            raise SourceSchemaError(code="SCHEMA_UNSUPPORTED", detail="lista inválida")
        return await super().list_match_ids_by_puuid(
            puuid, queue=queue, start=start, count=count, start_time=start_time
        )


@pytest.mark.asyncio
async def test_item_errors_skip_only_that_player_or_match_and_the_round_goes_on(tmp_path: Path):
    lines: list[str] = []
    plan = ApexPlan("16.23", 1_700_000_000, 10, 20, 100, (*APEX_TIERS, "DIAMOND"))
    manifest = await collect_apex(
        BrokenItems(), DurableRawMatchStore(tmp_path / "raw"), plan, log=lines.append
    )
    counts = manifest["counts"]
    assert counts["SKIPPED_MATCH_RIOT_NOT_FOUND"] == 1
    assert counts["SKIPPED_MATCH_SCHEMA_UNSUPPORTED"] == 1
    assert counts["SKIPPED_MATCH_UNEXPECTED"] == 1
    assert counts["SKIPPED_PLAYER_SCHEMA_UNSUPPORTED"] == 1
    assert sorted(manifest["matchTier"]) == ["BR1_6", "BR1_7"]  # as outras seguiram
    assert not any(k.startswith("STOPPED") for k in counts)
    assert any("KeyError em test_apex_collection.py" in line for line in lines)
    assert "puuid" not in json.dumps(manifest) and "puuid" not in "".join(lines)


class ExpiredKey(FakeTransport):
    async def fetch_match(self, match_id: str) -> _Body:
        if match_id == "BR1_2":
            raise SourceAuthError(code="RIOT_AUTH_FAILED", detail="status 403")
        return await super().fetch_match(match_id)


@pytest.mark.asyncio
async def test_rejected_key_stops_the_round_with_the_manifest_of_what_was_stored(tmp_path: Path):
    plan = ApexPlan("16.23", 1_700_000_000, 10, 20, 100)
    lines: list[str] = []
    manifest = await collect_apex(
        ExpiredKey(), DurableRawMatchStore(tmp_path / "raw"), plan, log=lines.append
    )
    assert manifest["counts"]["STOPPED_AUTH"] == 1
    assert list(manifest["matchTier"]) == ["BR1_1"]
    # O log da pausa diz o código e o status da recusa (antes só "STOPPED_AUTH").
    assert json.loads(lines[-1]) == {
        "encerrado": "STOPPED_AUTH",
        "detalhe": "RIOT_AUTH_FAILED: status 403",
    }


class LocalBudget(FakeTransport):
    """Como o transporte real: avisa o orçamento local esgotado e levanta o erro de rede."""

    def __init__(self) -> None:
        super().__init__()
        self.observer = None

    def set_local_budget_observer(self, observer) -> None:
        self.observer = observer

    async def fetch_match(self, match_id: str) -> _Body:
        if match_id == "BR1_2":
            self.observer("match", "LOCAL_TIME_BUDGET")
            raise SourceError(code="UPSTREAM_UNAVAILABLE", detail="orçamento local esgotado")
        return await super().fetch_match(match_id)


@pytest.mark.asyncio
async def test_local_budget_stops_at_once_without_network_waits(tmp_path: Path):
    waits: list[float] = []

    async def fake_sleep(seconds: float) -> None:
        waits.append(seconds)

    plan = ApexPlan("16.23", 1_700_000_000, 10, 20, 100)
    manifest = await collect_apex(
        LocalBudget(), DurableRawMatchStore(tmp_path / "raw"), plan, sleep=fake_sleep
    )
    assert manifest["counts"]["STOPPED_LOCAL_TIME_BUDGET"] == 1 and waits == []
    assert list(manifest["matchTier"]) == ["BR1_1"]


class RateLimitedOnce(FakeTransport):
    def __init__(self) -> None:
        super().__init__()
        self.limited = False

    async def fetch_timeline(self, match_id: str) -> _Body:
        if not self.limited:
            self.limited = True
            raise SourceRateLimitedError(
                code="RIOT_RATE_LIMITED", detail="limite", retry_after_seconds=90
            )
        return await super().fetch_timeline(match_id)


@pytest.mark.asyncio
async def test_rate_limit_waits_the_retry_after_and_repeats_the_call(tmp_path: Path):
    waits: list[float] = []

    async def fake_sleep(seconds: float) -> None:
        waits.append(seconds)

    plan = ApexPlan("16.23", 1_700_000_000, 10, 20, 100)
    manifest = await collect_apex(
        RateLimitedOnce(), DurableRawMatchStore(tmp_path / "raw"), plan, sleep=fake_sleep
    )
    assert waits == [90] and manifest["counts"]["RATE_LIMIT_WAITS"] == 1
    assert sorted(manifest["matchTier"]) == ["BR1_1", "BR1_2", "BR1_4"]


class AlwaysMissing(FakeTransport):
    async def list_match_ids_by_puuid(self, puuid, *, queue, start, count, start_time):
        return [f"BR1_{n}" for n in range(100, 140)]

    async def fetch_match(self, match_id: str) -> _Body:
        self.requests_made += 1
        raise SourceNotFoundError(code="RIOT_NOT_FOUND", detail="match não encontrado")


@pytest.mark.asyncio
async def test_many_consecutive_failures_stop_instead_of_burning_the_budget(tmp_path: Path):
    transport = AlwaysMissing()
    plan = ApexPlan("16.23", 1_700_000_000, 10, 20, 100)
    manifest = await collect_apex(transport, DurableRawMatchStore(tmp_path / "raw"), plan)
    assert manifest["counts"]["STOPPED_REPEATED_FAILURES"] == 1
    assert manifest["counts"]["SKIPPED_MATCH_RIOT_NOT_FOUND"] == MAX_CONSECUTIVE_FAILURES


def test_pairs_with_an_empty_ref_are_not_known_and_the_corpus_reads_the_valid_copy(
    tmp_path: Path,
):
    """Depois da queda do SSD, ponteiros de 0 bytes faziam a coleta tratar a partida como já
    baixada (nunca mais buscada) e o índice do corpus escolher a cópia quebrada."""
    from riftlab.dataset.late_corpus import RawIndex

    old, new = tmp_path / "a-rodada-da-queda", tmp_path / "b-rodada-seguinte"
    body = _body({"metadata": {"matchId": "BR1_2"}})
    for root in (old, new):
        store = DurableRawMatchStore(root)
        store.store("BR1_1", "match", body.body, body.sha256)
        store.store("BR1_1", "timeline", body.body, body.sha256)
    for kind in ("match", "timeline"):
        DurableRawMatchStore(old).store("BR1_2", kind, body.body, body.sha256)
        (old / f"BR1_2.{kind}.ref").write_bytes(b"")
    DurableRawMatchStore(old).store("BR1_3", "match", body.body, body.sha256)
    DurableRawMatchStore(old).store("BR1_3", "timeline", body.body, body.sha256)
    (old / "BR1_3.timeline.ref").write_bytes(b"")

    assert known_match_ids([old]) == {"BR1_1"}
    for kind in ("match", "timeline"):
        DurableRawMatchStore(new).store("BR1_2", kind, body.body, body.sha256)
    index = RawIndex([old, new])
    assert "BR1_3" not in index
    assert index.read("BR1_2") == (body.body, body.body)


@pytest.mark.asyncio
async def test_partial_manifest_is_saved_after_every_player(tmp_path: Path):
    """Com checkpoint a cada 25 jogadores, uma queda da máquina deixava fora do manifesto as
    partidas guardadas depois do último checkpoint (01/12: 1.953 na loja, 1.850 no parcial)."""
    partials: list[dict] = []
    manifest = await collect_apex(
        FakeTransport(),
        DurableRawMatchStore(tmp_path / "raw"),
        ApexPlan("16.23", 1_700_000_000, 10, 20, 100),
        checkpoint=partials.append,
    )
    assert [p["counts"]["PLAYERS_LISTED"] for p in partials] == [1, 2, 3]
    assert partials[-1]["matchTier"] == manifest["matchTier"]
