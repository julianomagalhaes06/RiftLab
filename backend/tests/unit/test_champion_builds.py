from riftlab.champions.builds import champion_roles, most_common_build
from riftlab.match_review.reference import parse_reference


def _reference(purchases, *, skills=None, participations=None):
    return parse_reference(
        {
            "schemaVersion": "match_review_reference_v1",
            "referenceVersion": "teste",
            "patch": "16.23",
            "queueId": 420,
            "source": {"dataDragonVersion": "16.23.1", "matches": 500},
            "purchases": {
                key: {"n": sum(count for _, count in items), "items": items}
                for key, items in purchases.items()
            },
            "skills": skills or {},
            "participations": participations or {},
        }
    )


def test_rotas_com_corte_de_partidas_e_de_parcela():
    reference = _reference(
        {},
        participations={"10:TOP": 120, "10:MIDDLE": 30, "10:JUNGLE": 9, "10:UTILITY": 12},
    )
    # MIDDLE tem 30 de 171 (17,5%); UTILITY 12 (7%) e JUNGLE 9 ficam de fora.
    assert [(p.role, p.matches) for p in champion_roles(reference, 10)] == [
        ("TOP", 120),
        ("MIDDLE", 30),
    ]
    assert reference.matches == 500


def test_sem_rota_acima_do_corte_fica_a_mais_jogada_e_sem_partida_nenhuma():
    reference = _reference({}, participations={"7:MIDDLE": 4, "7:TOP": 3})
    assert [(p.role, p.matches) for p in champion_roles(reference, 7)] == [("MIDDLE", 4)]
    assert champion_roles(reference, 8) == ()


def test_build_sem_repetir_item_com_alternativas_comuns_e_corte_de_amostra():
    reference = _reference(
        {
            "22:BOTTOM:1": [[3031, 60], [3006, 25], [3085, 10], [3072, 5]],
            # 3031 já foi o 1º: o 2º passa a ser o mais comum que ainda não entrou.
            "22:BOTTOM:2": [[3031, 30], [3046, 50], [3036, 15], [3094, 5]],
            "22:BOTTOM:3": [[3036, 40], [3072, 2]],
            # Menos de 20 compras: a build para no 3º item.
            "22:BOTTOM:4": [[3072, 15]],
        },
        skills={
            "22:BOTTOM": {"n": 100, "priorities": [["W>Q>E", 70], ["Q>W>E", 25], ["W>E>Q", 5]]}
        },
        participations={"22:BOTTOM": 120},
    )
    build = most_common_build(reference, 22, "BOTTOM")
    assert build.matches == 120
    assert [(s.ordinal, s.item_id, s.count, s.n) for s in build.steps] == [
        (1, 3031, 60, 100),
        (2, 3046, 50, 100),
        (3, 3036, 40, 42),
    ]
    # Alternativas: até duas, com pelo menos 10% da etapa (3072 com 5% fica de fora).
    assert [(a.item_id, a.count) for a in build.steps[0].alternatives] == [(3006, 25), (3085, 10)]
    assert [(a.item_id, a.count) for a in build.steps[1].alternatives] == [(3036, 15)]
    assert build.steps[2].alternatives == ()
    assert build.skill_orders == (("W>Q>E", 70), ("Q>W>E", 25))


def test_build_vazia_e_habilidades_ocultas_com_pouca_amostra():
    reference = _reference(
        {"5:JUNGLE:1": [[6692, 12]]},
        skills={"5:JUNGLE": {"n": 12, "priorities": [["Q>W>E", 12]]}},
        participations={"5:JUNGLE": 14},
    )
    build = most_common_build(reference, 5, "JUNGLE")
    assert build.steps == ()
    assert build.skills_n == 12
    assert build.skill_orders == ()
