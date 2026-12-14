import json
import uuid

from httpx import ASGITransport, AsyncClient
from pipeline_helpers import write_prepare_configs
from sqlalchemy import delete

from riftlab.api.app import create_app
from riftlab.catalog.models import CatalogVersionModel, ItemModel
from riftlab.champions.models import ChampionCatalogModel, ChampionModel
from riftlab.shared.db import unit_of_work


def _reference(patch: str) -> dict:
    def cell(items):
        return {"n": sum(count for _, count in items), "items": items}

    return {
        "schemaVersion": "match_review_reference_v1",
        "referenceVersion": f"{patch}-solo-v1",
        "patch": patch,
        "queueId": 420,
        "source": {"dataDragonVersion": f"{patch}.1", "matches": 300},
        "purchases": {
            "22:BOTTOM:1": cell([[3031, 60], [3006, 30]]),
            "22:BOTTOM:2": cell([[3046, 50]]),
            "10:TOP:1": cell([[3115, 70]]),
            "10:MIDDLE:1": cell([[3089, 25]]),
        },
        "skills": {"22:BOTTOM": {"n": 90, "priorities": [["W>Q>E", 80], ["Q>W>E", 10]]}},
        "participations": {"22:BOTTOM": 120, "10:TOP": 100, "10:MIDDLE": 30, "1:MIDDLE": 3},
    }


async def test_builds_listam_o_catalogo_inteiro_e_a_build_do_escolhido(session_factory, tmp_path):
    # Patch sintético mais novo que os dos outros testes: o catálogo de nomes é o deste teste.
    n = uuid.uuid4().int
    patch = f"{950 + n % 49}.{n // 49 % 90 + 10}"
    settings = write_prepare_configs(tmp_path, scope_patch=patch, mapped_patches=(patch,))
    reference = tmp_path / "reference.json"
    reference.write_text(json.dumps(_reference(patch)))
    settings = settings.model_copy(update={"champion_builds_reference_path": str(reference)})
    async with unit_of_work(session_factory) as session:
        catalog = ChampionCatalogModel(
            data_dragon_version=f"{patch}.1", locale="pt_BR", raw_sha256="0" * 64
        )
        session.add(catalog)
        await session.flush()
        catalog_id = catalog.id
        items = CatalogVersionModel(
            game_patch=patch,
            data_dragon_version=f"{patch}.1",
            sha256=uuid.uuid4().hex * 2,
            mapping_version="v1",
            raw_hash="0" * 64,
            curation_rules_version="teste",
        )
        session.add(items)
        await session.flush()
        items_id = items.id
        session.add_all(
            ItemModel(catalog_id=items_id, item_id=item, price=3000, attributes={"name": name})
            for item, name in ((3031, "Infinity Edge"), (3006, "Berserker's Greaves"))
        )
        session.add_all(
            ChampionModel(
                catalog_id=catalog_id,
                champion_key=key,
                champion_text_id=name,
                name=name,
                image_file=f"{name}.png",
            )
            for key, name in ((22, "Ashe"), (10, "Kayle"), (1, "Annie"), (950, "Zaahen"))
        )
    try:
        app = create_app(settings)
        async with (
            app.router.lifespan_context(app),
            AsyncClient(transport=ASGITransport(app=app), base_url="http://127.0.0.1") as client,
        ):
            response = await client.get("/api/v1/champions/builds")
            assert response.status_code == 200, response.text
            body = response.json()
            assert (body["patch"], body["matches"], body["dataDragonVersion"]) == (
                patch,
                300,
                f"{patch}.1",
            )
            # Catálogo inteiro em ordem de nome, inclusive quem não tem partida.
            roster = [
                (c["champion"]["name"], c["matches"], [r["role"] for r in c["roles"]])
                for c in body["champions"]
            ]
            assert roster == [
                ("Annie", 3, ["MIDDLE"]),
                ("Ashe", 120, ["BOTTOM"]),
                ("Kayle", 130, ["TOP", "MIDDLE"]),
                ("Zaahen", 0, []),
            ]
            # Sem campeão no pedido: o primeiro da grade com partida (Annie, antes da Ashe, mais
            # jogada), na rota principal dele, mesmo com pouca amostra.
            assert (body["championId"], body["role"], body["status"]) == (1, "MIDDLE", "NO_DATA")

            body = (await client.get("/api/v1/champions/builds?championId=22")).json()
            assert (body["championId"], body["role"], body["status"]) == (22, "BOTTOM", "AVAILABLE")
            steps = body["build"]["steps"]
            assert [(s["ordinal"], s["itemId"], s["count"], s["n"]) for s in steps] == [
                (1, 3031, 60, 90),
                (2, 3046, 50, 50),
            ]
            # Nome do catálogo do banco como reserva; item fora dele fica sem nome.
            assert (steps[0]["name"], steps[1]["name"]) == ("Infinity Edge", None)
            assert steps[0]["alternatives"] == [
                {"itemId": 3006, "name": "Berserker's Greaves", "count": 30}
            ]
            assert body["build"]["skillOrders"][0] == {"order": "W>Q>E", "count": 80}

            # Rota pedida: o primeiro da grade que a joga, não o mais jogado nela (Annie antes
            # da Kayle no meio); rota que o campeão não joga cai na principal.
            body = (await client.get("/api/v1/champions/builds?role=TOP")).json()
            assert (body["championId"], body["role"]) == (10, "TOP")
            body = (await client.get("/api/v1/champions/builds?role=MIDDLE")).json()
            assert (body["championId"], body["role"]) == (1, "MIDDLE")
            body = (await client.get("/api/v1/champions/builds?role=BOTTOM")).json()
            assert (body["championId"], body["role"]) == (22, "BOTTOM")
            body = (await client.get("/api/v1/champions/builds?championId=10&role=BOTTOM")).json()
            assert (body["role"], body["build"]["steps"][0]["itemId"]) == ("TOP", 3115)
            body = (await client.get("/api/v1/champions/builds?championId=10&role=MIDDLE")).json()
            assert (body["role"], body["build"]["steps"][0]["itemId"]) == ("MIDDLE", 3089)

            # Pouca amostra na rota: sem build, com a contagem para a tela explicar.
            body = (await client.get("/api/v1/champions/builds?championId=1")).json()
            assert (body["status"], body["role"], body["build"]["matches"]) == (
                "NO_DATA",
                "MIDDLE",
                3,
            )
            assert body["build"]["steps"] == []
            body = (await client.get("/api/v1/champions/builds?championId=950")).json()
            assert (body["status"], body["role"], body["build"]) == ("NO_DATA", None, None)

            assert (await client.get("/api/v1/champions/builds?role=ADC")).status_code == 422

        # Sem a referência: o catálogo continua, sem build.
        missing = settings.model_copy(
            update={"champion_builds_reference_path": str(tmp_path / "ausente.json")}
        )
        app = create_app(missing)
        async with (
            app.router.lifespan_context(app),
            AsyncClient(transport=ASGITransport(app=app), base_url="http://127.0.0.1") as client,
        ):
            body = (await client.get("/api/v1/champions/builds")).json()
            assert body["status"] == "EMPTY"
            assert body["matches"] == 0
            assert body["build"] is None
    finally:
        async with unit_of_work(session_factory) as session:
            await session.execute(
                delete(ChampionModel).where(ChampionModel.catalog_id == catalog_id)
            )
            await session.execute(
                delete(ChampionCatalogModel).where(ChampionCatalogModel.id == catalog_id)
            )
            await session.execute(delete(ItemModel).where(ItemModel.catalog_id == items_id))
            await session.execute(
                delete(CatalogVersionModel).where(CatalogVersionModel.id == items_id)
            )
