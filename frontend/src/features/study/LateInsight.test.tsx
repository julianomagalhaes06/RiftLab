import { render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMockApi, json, type MockApi } from "../../test/mockApi";
import { CommitmentNote, LateChance, LateExplanation } from "./LateInsight";
import { confidenceText, lateRole, lateSummaryText } from "./lateText";

const ANALYSIS = "33333333-3333-4333-8333-333333333333";
const LATE = {
  version: "late_analysis_v1",
  ordinal: 5,
  defaultItemId: 3031,
  deviationItemIds: [3033],
  gatePassed: true,
  claimStrong: true,
  sourcePatch: "16.19",
  plausibleCandidates: 30,
  championSupport: 214,
  contextUsed: true,
};
const BASE = { rank: 1, score: 0.41, remainingCost: 3000, affordability: "UNKNOWN", evidenceCodes: [], tags: [], explanations: [] };
const FACT = { id: "trigger:3033:m", kind: "TRIGGER", title: "Gatilho de Lembrete Mortal", text: "O time inimigo tem 3 campeões com cura no kit." };
const SUMMARY = {
  analysisId: ANALYSIS,
  version: "explanation_v3",
  provider: "RULES",
  status: "DETERMINISTIC",
  sentences: [{ text: FACT.text, sources: [FACT.id] }],
  facts: [FACT],
  reasonCodes: [],
};

let mock: MockApi;
beforeEach(() => {
  mock = createMockApi();
  vi.stubGlobal("fetch", mock.fetch);
});
afterEach(() => vi.unstubAllGlobals());

describe("LateInsight (CC-1504/1505)", () => {
  it("mostra a chance nesta partida e a do padrão, e um papel por item", () => {
    const deviation = { ...BASE, itemId: 3033, probability: 0.41, baseProbability: 0.09, isDeviation: true, isDefault: false };
    const { rerender } = render(<LateChance late={LATE} candidate={deviation} />);
    expect(screen.getByText("41%")).toBeInTheDocument();
    expect(screen.getByText("nesta partida · 9% no padrão")).toBeInTheDocument();
    expect(lateRole(deviation, LATE)).toBe("mais comprado nesta situação");
    expect(lateRole(deviation, { ...LATE, claimStrong: false })).toBe("vale considerar nesta situação");
    const usual = { ...BASE, itemId: 3031, probability: 0.5, baseProbability: 0.5, isDefault: true, isDeviation: false };
    rerender(<LateChance late={{ ...LATE, gatePassed: false }} candidate={usual} />);
    expect(screen.getByText("50%")).toBeInTheDocument();
    expect(screen.getByText("no padrão")).toBeInTheDocument();
    expect(lateRole(usual, LATE)).toBe("padrão do campeão");
  });

  it("resume a etapa e diz quando não há modelo aprovado (para o Como ler)", () => {
    const text = lateSummaryText({ ...LATE, gatePassed: false });
    expect(text).toContain("5º item principal");
    expect(text).toContain("sem modelo contextual aprovado");
    expect(text).toContain("214 decisões deste campeão");
  });

  it("mostra o porquê em blocos: o que pesou, partidas parecidas em barras e uma dica", async () => {
    const caseFact = {
      id: "case:role:4:cura:3065",
      kind: "CASE",
      title: "Situações parecidas (da mesma rota)",
      text: "Em 200 decisões parecidas da mesma rota como 4º item principal (inimigos com cura), os mais comprados foram Dança da Morte (8%), Presságio de Randuin (6%), Ampulheta de Zhonya (6%). Semblante Espiritual apareceu em 5%.",
      breakdown: {
        sample: 200,
        scope: "role",
        situation: "inimigos com cura",
        items: [
          { itemId: 6333, name: "Dança da Morte", share: 0.08 },
          { itemId: 3143, name: "Presságio de Randuin", share: 0.06 },
          { itemId: 3157, name: "Ampulheta de Zhonya", share: 0.06 },
        ],
        focus: { itemId: 3065, name: "Semblante Espiritual", share: 0.05 },
      },
    };
    const card = { id: "card:hp_vs_burst", kind: "CARD", title: "Vida contra explosão", text: "Vida aumenta o dano necessário para abater você." };
    const analysis = { id: "analysis:summary", kind: "ANALYSIS", title: "Resultado", text: "Para esta partida, o 4º item principal mais indicado é Semblante Espiritual (23%)." };
    mock.on("POST", /\/explanation$/, () => json(200, {
      ...SUMMARY,
      sentences: [
        { text: analysis.text, sources: [analysis.id] },
        { text: FACT.text, sources: [FACT.id] },
        { text: card.text, sources: [card.id] },
        { text: caseFact.text, sources: [caseFact.id] },
      ],
      facts: [analysis, FACT, card, caseFact],
    }));
    render(<LateExplanation analysisId={ANALYSIS} />);
    expect(await screen.findByText("O que pesou nesta partida")).toBeInTheDocument();
    expect(screen.getByText(FACT.text).closest("li")).toHaveAttribute("title", "Fonte: Gatilho de Lembrete Mortal");
    expect(screen.getByText("Em 200 partidas parecidas")).toBeInTheDocument();
    expect(screen.getByText("inimigos com cura · da mesma rota")).toBeInTheDocument();
    const focus = screen.getByText("Semblante Espiritual").closest("li") as HTMLElement;
    expect(focus).toHaveClass("is-focus");
    expect(within(focus).getByText("5%")).toBeInTheDocument();
    expect(screen.getByText("Dica")).toBeInTheDocument();
    // O resumo repetiria o cartão do 1º item, e a frase longa virou barras.
    expect(screen.queryByText(analysis.text)).not.toBeInTheDocument();
    expect(screen.queryByText(caseFact.text)).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Pergunte sobre esta decisão")).not.toBeInTheDocument();
  });

  it("enquanto o modelo responde, guarda o lugar com um esqueleto dos blocos", async () => {
    let release: (response: Response) => void = () => undefined;
    mock.on("POST", /\/explanation$/, () => new Promise<Response>((resolve) => { release = resolve; }));
    const { container } = render(<LateExplanation analysisId={ANALYSIS} />);
    const section = container.querySelector(".late-why") as HTMLElement;
    expect(section).toHaveAttribute("aria-busy", "true");
    expect(screen.getByRole("status")).toHaveTextContent("Juntando os fatos desta decisão…");
    expect(container.querySelectorAll(".late-why__block--skeleton")).toHaveLength(3);
    release(json(200, SUMMARY));
    expect(await screen.findByText("O que pesou nesta partida")).toBeInTheDocument();
    expect(container.querySelector(".late-why__block--skeleton")).toBeNull();
    expect(container.querySelector(".late-why")).toHaveAttribute("aria-busy", "false");
  });

  it("ao trocar de análise, a explicação anterior fica até a nova chegar, sem voltar ao esqueleto", async () => {
    const NEXT = "44444444-4444-4444-8444-444444444444";
    let release: (response: Response) => void = () => undefined;
    mock.on("POST", /\/explanation$/, (call) => call.path.includes(NEXT)
      ? new Promise<Response>((resolve) => { release = resolve; })
      : json(200, SUMMARY));
    const { container, rerender } = render(<LateExplanation analysisId={ANALYSIS} />);
    expect(await screen.findByText(FACT.text)).toBeInTheDocument();
    rerender(<LateExplanation analysisId={NEXT} />);
    expect(screen.getByText(FACT.text)).toBeInTheDocument();
    expect(container.querySelector(".late-why__block--skeleton")).toBeNull();
    expect(container.querySelector(".late-why")).toHaveAttribute("aria-busy", "true");
    const next = { id: "trigger:3075:m", kind: "TRIGGER", title: "Gatilho de Armadura de Espinhos", text: "O inimigo mais forte causa dano físico." };
    release(json(200, { ...SUMMARY, analysisId: NEXT, sentences: [{ text: next.text, sources: [next.id] }], facts: [next] }));
    expect(await screen.findByText(next.text)).toBeInTheDocument();
    expect(screen.queryByText(FACT.text)).not.toBeInTheDocument();
  });

  it("se o modelo falhar, o esqueleto sai e a comparação segue sem a seção", async () => {
    mock.on("POST", /\/explanation$/, () => json(503, {}));
    const { container } = render(<LateExplanation analysisId={ANALYSIS} />);
    expect(container.querySelector(".late-why")).not.toBeNull();
    await vi.waitFor(() => expect(container.querySelector(".late-why")).toBeNull());
  });

  it("depois de revelar, diz numa linha quando a escolha foi feita e quanto já estava pago", () => {
    render(
      <CommitmentNote
        commitment={{ kind: "FORCED", sharePaid: 0.68, anchorTimestampMs: 680000, completedAtMs: 845000, pathStartItemName: "Adaga Serrilhada", pathStartTimestampMs: 700000 }}
      />,
    );
    const note = screen.getByTestId("commitment-note");
    expect(note).toHaveTextContent("Quando você decidiu: decisão em 11:20 · começou com Adaga Serrilhada em 11:40 · pronto em 14:05 · 68% já pago.");
    expect(note).toHaveTextContent("Já estava decidido");
  });

  it("diz quando o modelo está dividido ou sem opção que se destaque, e cala quando está claro", () => {
    const name = (id: number) => ({ 3031: "Gume do Infinito", 3033: "Lembrete Mortal", 3036: "Lembranças do Lorde" })[id] ?? String(id);
    expect(confidenceText({ ...LATE, confidence: { level: "SPLIT", itemIds: [3031, 3033], topProbability: 0.31 } }, name)).toBe(
      "O modelo está dividido entre Gume do Infinito e Lembrete Mortal: as chances ficam a menos de 5 pontos uma da outra. Nesta situação, jogadores de elo alto se dividem; a ordem entre eles não diz muito.",
    );
    expect(confidenceText({ ...LATE, confidence: { level: "SPLIT", itemIds: [3031, 3033, 3036], topProbability: 0.24 } }, name)).toContain(
      "entre Gume do Infinito, Lembrete Mortal e Lembranças do Lorde",
    );
    expect(confidenceText({ ...LATE, confidence: { level: "LOW", itemIds: [3031], topProbability: 0.26 } }, name)).toBe(
      "Nenhuma opção se destaca: a mais provável tem 26% de chance. Use a comparação como referência, não como resposta.",
    );
    expect(confidenceText({ ...LATE, confidence: { level: "CLEAR", itemIds: [3031], topProbability: 0.6 } }, name)).toBeNull();
    expect(confidenceText(LATE, name)).toBeNull();
  });

  it("no 6º item com o modelo aprovado, a chance e o resumo são os do padrão", () => {
    const late = { ...LATE, ordinal: 6, contextUsed: false, priorReason: "ORDINAL_BELOW_PRIOR" as const };
    const item = { ...BASE, itemId: 3031, probability: 0.41, baseProbability: 0.33, isDeviation: false, isDefault: true };
    render(<LateChance candidate={item} late={late} />);
    expect(screen.getByText("33%")).toBeInTheDocument();
    expect(screen.getByText("no padrão")).toBeInTheDocument();
    expect(lateSummaryText(late)).toContain("nesta etapa a ordem é o padrão do campeão: no teste pré-registrado, o padrão acertou mais que o modelo contextual no 6º item");
  });
});
