import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RouterProvider } from "../../shared/router/RouterProvider";
import { createMockApi, json, type MockApi } from "../../test/mockApi";
import { DecisionExperience } from "./DecisionExperience";

const decisionId = "22222222-2222-4222-8222-222222222222";
const result = {
  analysisId: "33333333-3333-4333-8333-333333333333", decisionId, status: "AVAILABLE", engine: "RULES",
  objective: { priority: "BALANCED" }, versions: { catalog: "16.19/16.19.1", features: "f", candidates: "c" },
  support: { level: "LIMITED", reasonCodes: [] }, quality: {},
  candidates: [{ itemId: 3031, name: "Gume do Infinito", rank: 1, remainingCost: 2000,
    explanations: [{ text: "Faltam 2000 de ouro.", source: "candidates.remainingCost" }] }],
};
let mock: MockApi;
beforeEach(() => {
  window.history.replaceState(null, "", `/decisions/${decisionId}?mode=analysis`);
  mock = createMockApi();
  vi.stubGlobal("fetch", mock.fetch);
});
afterEach(() => { vi.unstubAllGlobals(); window.history.replaceState(null, "", "/"); });
function open() { render(<RouterProvider><DecisionExperience decisionId={decisionId} /></RouterProvider>); }

describe("Análise por ?mode=analysis; a decisão abre no desafio", () => {
  it("compara diretamente com objetivo equilibrado sem criar tentativa ou exigir resposta", async () => {
    mock.on("POST", /^\/api\/v1\/analyses$/, () => json(201, result));
    open();
    await screen.findByText("Gume do Infinito");
    expect(screen.getByText(/faltam 2000 de ouro/)).toBeInTheDocument();
    expect(screen.queryByText(/Qual destas você compraria/)).not.toBeInTheDocument();
    expect(mock.callsTo("POST", /learning-attempts/)).toHaveLength(0);
    expect(mock.callsTo("POST", /^\/api\/v1\/analyses$/)[0].body).toEqual({ decisionId, objective: { priority: "BALANCED" } });
    // Downloads crus saíram da tela (05/12/2026): o relatório continua na API.
    expect(screen.queryByRole("link", { name: /Baixar análise/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Reanalisar com outro objetivo" })).not.toBeInTheDocument();
  });

  it("os termos ficam no 'Como ler', depois dos cartões, sem glossário solto antes da comparação", async () => {
    mock.on("POST", /^\/api\/v1\/analyses$/, () => json(201, result));
    open();
    await screen.findByText("Gume do Infinito");
    expect(screen.queryByText("Glossário")).not.toBeInTheDocument();
    const howTo = screen.getByText("Como ler esta comparação").closest("details") as HTMLDetailsElement;
    expect(howTo).not.toHaveAttribute("open");
    expect(howTo.querySelector("dl")).toHaveTextContent("Faltam X de ouro");
    // Análise de 1º/2º item: sem os termos do late game.
    expect(howTo).not.toHaveTextContent("Padrão do campeão");
    expect(howTo).not.toHaveTextContent("% nesta partida");
    const card = screen.getByText("Gume do Infinito");
    expect(card.compareDocumentPosition(howTo) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("o assistente troca o objetivo e a própria comparação é refeita com ele", async () => {
    mock.on("POST", /^\/api\/v1\/analyses$/, (call) =>
      json(201, { ...result, objective: (call.body as { objective: unknown }).objective }));
    open();
    await screen.findByText("Gume do Infinito");
    fireEvent.click(screen.getByRole("button", { name: "Abrir assistente" }));
    const dialog = screen.getByRole("dialog", { name: "Assistente" });
    expect(dialog).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Dano" }));
    expect(await screen.findByText("Pronto: a comparação agora usa o objetivo Dano.")).toBeInTheDocument();
    await screen.findByText("Objetivo: Dano");
    expect(mock.callsTo("POST", /^\/api\/v1\/analyses$/).map((c) => c.body)).toEqual([
      { decisionId, objective: { priority: "BALANCED" } },
      { decisionId, objective: { priority: "DAMAGE" } },
    ]);
    expect(mock.callsTo("POST", /learning-attempts/)).toHaveLength(0);
  });

  it("sem modo na URL, a decisão abre no desafio: nada analisado nem revelado, e dá para pular", () => {
    window.history.replaceState(null, "", `/decisions/${decisionId}`);
    open();
    expect(screen.getByRole("heading", { name: "Desafio desta decisão" })).toBeInTheDocument();
    expect(mock.callsTo("POST", /analyses|learning-attempts/)).toHaveLength(0);
    expect(screen.queryByRole("heading", { name: "Comparação" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Praticar decisão" })).toHaveAttribute("aria-pressed", "true");
    // Praticar vem primeiro também na ordem dos cartões de modo.
    const modes = screen.getAllByRole("button", { name: /decisão$/ }).map((button) => button.textContent);
    expect(modes[0]).toContain("Praticar decisão");
    fireEvent.click(screen.getByRole("link", { name: "Pular para a análise" }));
    expect(window.location.search).toBe("?mode=analysis");
    expect(screen.getByRole("button", { name: "Analisar decisão" })).toHaveAttribute("aria-pressed", "true");
  });

  it("preserva abstenção sem inventar uma recomendação", async () => {
    mock.on("POST", /^\/api\/v1\/analyses$/, () => json(201, { ...result, status: "UNSUPPORTED", candidates: [], support: { level: "NONE", reasonCodes: ["PATCH_UNSUPPORTED"] } }));
    open();
    await screen.findByText("Não há comparação disponível para esta decisão.");
    expect(screen.getByText("Não há regras de itens para o patch desta partida.")).toBeInTheDocument();
    expect(screen.queryByText("Gume do Infinito")).not.toBeInTheDocument();
  });

  it("permite repetir uma análise que falhou", async () => {
    let failed = true;
    mock.on("POST", /^\/api\/v1\/analyses$/, () => failed ? json(503, {}) : json(201, result));
    open();
    const retry = await screen.findByRole("button", { name: "Tentar análise novamente" });
    failed = false;
    fireEvent.click(retry);
    await screen.findByText("Gume do Infinito");
    expect(mock.callsTo("POST", /^\/api\/v1\/analyses$/)).toHaveLength(2);
  });

  it("cancelar a análise ao entrar na prática impede resultado tardio nessa experiência", async () => {
    let resolve!: (response: Response) => void;
    mock.on("POST", /^\/api\/v1\/analyses$/, () => new Promise<Response>((done) => { resolve = done; }));
    open();
    fireEvent.click(screen.getByRole("button", { name: "Praticar decisão" }));
    expect(mock.callsTo("POST", /^\/api\/v1\/analyses$/)[0].signal?.aborted).toBe(true);
    await act(async () => { resolve(json(201, result)); });
    expect(screen.queryByRole("heading", { name: "Comparação" })).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Desafio desta decisão" })).toBeInTheDocument();
  });
});
