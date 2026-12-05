import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMockApi, json, type MockApi } from "../../test/mockApi";
import { CommitmentNote, LateChance, LateExplanation } from "./LateInsight";
import { lateRole, lateSummaryText } from "./lateText";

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

  it("o resumo dos fatos aparece sozinho e a pergunta mostra os fatos escolhidos pelo modelo", async () => {
    const selected = { ...SUMMARY, provider: "LOCAL_MODEL", status: "SELECTED" };
    mock.on("POST", /\/explanation$/, (call) => json(200, (call.body as { question?: string })?.question ? selected : SUMMARY));
    const { container } = render(<LateExplanation analysisId={ANALYSIS} />);
    await waitFor(() => expect(container.querySelector(".late-explanation__answer")).not.toBeNull());
    const summary = container.querySelector(".late-explanation__answer") as HTMLElement;
    expect(within(summary).getByText(FACT.text).closest("li")).toHaveAttribute("title", "Fonte: Gatilho de Lembrete Mortal");
    expect(screen.queryByRole("button", { name: "Explicar com as fontes" })).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Pergunte sobre esta decisão"), { target: { value: "por que não armadura?" } });
    fireEvent.click(screen.getByRole("button", { name: "Perguntar" }));
    expect(await screen.findByText("“por que não armadura?”")).toBeInTheDocument();
    expect(screen.getByText(/Fatos escolhidos pelo modelo local/)).toBeInTheDocument();
    expect(mock.calls.filter((c) => c.path.endsWith("/explanation")).at(-1)?.body).toEqual({ question: "por que não armadura?" });
  });

  it("diz quando nenhum fato responde ou o modelo não respondeu", async () => {
    const uncovered = { ...SUMMARY, reasonCodes: ["QUESTION_NOT_COVERED"] };
    mock.on("POST", /\/explanation$/, (call) => json(200, (call.body as { question?: string })?.question ? uncovered : SUMMARY));
    const { container } = render(<LateExplanation analysisId={ANALYSIS} />);
    await waitFor(() => expect(container.querySelector(".late-explanation__answer")).not.toBeNull());
    fireEvent.change(screen.getByLabelText("Pergunte sobre esta decisão"), { target: { value: "qual skin?" } });
    fireEvent.click(screen.getByRole("button", { name: "Perguntar" }));
    expect(await screen.findByText(/Nenhum fato desta decisão responde/)).toBeInTheDocument();
    await waitFor(() => expect(mock.calls.filter((c) => c.path.endsWith("/explanation"))).toHaveLength(2));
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
});
