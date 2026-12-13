import { render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { MatchParticipant, MatchReview } from "../../shared/api/client";
import { createMockApi, json } from "../../test/mockApi";
import { RouterProvider } from "../../shared/router/RouterProvider";
import { PurchaseComparison } from "./PurchaseComparison";
import { useMatchReview } from "./useMatchReview";

/** Como a página: busca a revisão da partida e entrega ao cartão. */
function Card(props: { decisionId: string; ordinal?: number; timestampMs?: number }) {
  const review = useMatchReview("BR1_9", 3);
  return <PurchaseComparison review={review} participant={kayle} {...props} />;
}

afterEach(() => vi.unstubAllGlobals());

const kayle = {
  participantId: 3, championId: 10, team: 100, role: "TOP",
  champion: { name: "Kayle", dataDragonVersion: "16.23.1", imageFile: "Kayle.png" },
} as unknown as MatchParticipant;

const FIRST = "00000000-0000-4000-8000-000000000001";
const SECOND = "00000000-0000-4000-8000-000000000002";
const THIRD = "00000000-0000-4000-8000-000000000003";

function review(): MatchReview {
  return {
    matchId: "BR1_9", participantId: 3, championId: 10, role: "TOP", patch: "16.23", queue: 440,
    referenceVersion: "16.19-solo-v1", referenceInherited: true,
    purchases: [
      { decisionId: FIRST, timestampMs: 600_000, ordinal: 1, itemId: 3115, status: "READY", label: "COMMON", share: 0.81, rank: 1, support: 127,
        referenceTop: [{ itemId: 3115, share: 0.81 }, { itemId: 6672, share: 0.06 }, { itemId: 3302, share: 0.04 }] },
      { decisionId: SECOND, timestampMs: 900_000, ordinal: 2, itemId: 3742, status: "READY", label: "UNCOMMON", share: 0.01, rank: 9, support: 100,
        referenceTop: [{ itemId: 2510, share: 0.66 }, { itemId: 3115, share: 0.13 }, { itemId: 4645, share: 0.06 }] },
      { decisionId: THIRD, timestampMs: 1_200_000, ordinal: 3, itemId: 3089, status: "NOT_READY", label: null, share: null, rank: null, support: null, referenceTop: [] },
    ],
    skills: null, lane: null, winProbability: null, winProbabilityUnavailable: null,
    counts: { purchases: 3, ready: 2, common: 1, alternative: 0, uncommon: 1, noReference: 0 },
  };
}

function renderFor(decisionId: string) {
  const api = createMockApi();
  api.on("GET", /^\/api\/v1\/matches\/BR1_9\/review$/, () => json(200, review()));
  vi.stubGlobal("fetch", api.fetch);
  return render(<RouterProvider><Card decisionId={decisionId} /></RouterProvider>);
}

describe("comparação da compra sem análise", () => {
  it("mostra a compra entre as mais comuns do mesmo campeão e rota, com o rótulo da revisão", async () => {
    renderFor(FIRST);
    const card = await screen.findByRole("region", { name: "Como outros jogadores de Kayle (topo) compraram o 1º item" });
    expect(within(card).getByText("Comum")).toBeInTheDocument();
    expect(card).toHaveTextContent("81% de 127 jogadores, a mais comum.");
    const bars = within(within(card).getByRole("list", { name: "Mais comprados no 1º item" })).getAllByRole("listitem");
    expect(bars).toHaveLength(3);
    expect(bars[0]).toHaveClass("is-mine");
    expect(bars[0]).toHaveTextContent("sua compra");
    expect(within(card).getByRole("link", { name: "Ver a revisão da partida" })).toHaveAttribute("href", "/matches/BR1_9?participant=3&aba=revisao");
  });

  it("compra fora das três mais comuns entra como quarta linha", async () => {
    renderFor(SECOND);
    const card = await screen.findByRole("region", { name: /compraram o 2º item/ });
    expect(within(card).getByText("Incomum")).toBeInTheDocument();
    expect(card).toHaveTextContent("1% de 100 jogadores, 9ª mais comum.");
    const bars = within(card).getAllByRole("listitem");
    expect(bars).toHaveLength(4);
    expect(bars[3]).toHaveClass("is-mine");
  });

  it("link de uma extração anterior acha a mesma compra pela etapa e pelo instante", async () => {
    const api = createMockApi();
    api.on("GET", /^\/api\/v1\/matches\/BR1_9\/review$/, () => json(200, review()));
    vi.stubGlobal("fetch", api.fetch);
    render(<RouterProvider><Card decisionId="99999999-0000-4000-8000-000000000001" ordinal={2} timestampMs={900_000} /></RouterProvider>);
    expect(await screen.findByRole("region", { name: /compraram o 2º item/ })).toHaveTextContent("Incomum");
  });

  it("sem comparação pronta não mostra nada", async () => {
    const { container } = renderFor(THIRD);
    await vi.waitFor(() => expect(container.querySelector(".purchase-compare--loading")).toBeNull());
    expect(container).toBeEmptyDOMElement();
  });
});
