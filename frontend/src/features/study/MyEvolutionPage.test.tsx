import { render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "../../app/App";
import { createMockApi, json } from "../../test/mockApi";

afterEach(() => {
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

const PROGRESS = {
  study: { attempts: 5, answered: 5, skipped: 0, revealed: 4, usedHints: 1, reflections: 2 },
  transfer: { attempts: 0, answered: 0, skipped: 0, revealed: 0, usedHints: 0, reflections: 0 },
};

function attempt(id: string, daysBack: number, hasReflection: boolean) {
  const created = new Date();
  created.setDate(created.getDate() - daysBack);
  created.setHours(10, 0, 0, 0);
  return {
    attemptId: id,
    decisionId: `d-${id}`,
    matchId: "DEMO-0008",
    participantId: 1,
    status: "REVEALED",
    mode: "STUDY",
    skipped: false,
    hasReflection,
    analysisId: null,
    createdAt: created.toISOString(),
    revealedAt: null,
  };
}

const GAME = {
  xp: 100, level: 2, levelXp: 0, levelTarget: 150, studiedDecisions: 3,
  streak: { current: 1, best: 2, studiedToday: true },
  achievements: [
    { key: "first_study", title: "Primeira decisão", description: "Estude a primeira.", progress: 1, target: 1, unlocked: true },
    { key: "study_10", title: "Estudioso", description: "Estude 10 decisões diferentes.", progress: 3, target: 10, unlocked: false },
    { key: "streak_3", title: "Três dias seguidos", description: "Estude em 3 dias seguidos.", progress: 2, target: 3, unlocked: false },
  ],
  missions: [{ key: "study_3", title: "Estude 3 decisões", description: "Três nesta semana.", progress: 2, target: 3, completed: false }],
  weekStart: "2026-12-07",
  match: null,
};

describe("Minha evolução", () => {
  it("faixa com nível, sequência e próxima conquista; calendário com os dias e os totais", async () => {
    window.history.replaceState(null, "", "/estudo/evolucao");
    const api = createMockApi();
    api.on("GET", /^\/api\/v1\/learning-attempts\/progress$/, () => json(200, PROGRESS));
    api.on("GET", /^\/api\/v1\/learning-attempts\/gamification$/, () => json(200, GAME));
    api.on("GET", /^\/api\/v1\/learning-attempts$/, () =>
      json(200, { items: [attempt("a1", 0, true), attempt("a2", 0, false), attempt("a3", 9, false)], nextCursor: null }));
    vi.stubGlobal("fetch", api.fetch);
    render(<App />);

    expect(await screen.findByRole("heading", { name: "Minha evolução" })).toBeInTheDocument();
    const summary = await screen.findByRole("region", { name: "Nível, sequência e próxima conquista" });
    expect(within(summary).getByText("Faltam 150 XP para o nível 3")).toBeInTheDocument();
    // A próxima conquista é a mais perto de sair: 2 de 3 dias seguidos, não 3 de 10 decisões.
    expect(within(summary).getByText("Três dias seguidos")).toBeInTheDocument();
    expect(within(summary).getByText("2/3 · falta 1")).toBeInTheDocument();

    const activity = screen.getByRole("region", { name: "Atividade" });
    const stats = await within(activity).findByText("Dias com estudo");
    expect(stats.nextElementSibling).toHaveTextContent("2");
    expect(within(activity).getByText("Tentativas").nextElementSibling).toHaveTextContent("3");
    expect(within(activity).getByText("Reflexões").nextElementSibling).toHaveTextContent("1");
    expect(within(activity).getByText("Desde o início: 5 tentativas · 2 reflexões")).toBeInTheDocument();
    // Leitor de tela: cada semana com estudo, com a contagem (a grade é só visual).
    const weeks = within(activity).getByRole("list", { name: "Estudo por semana" });
    expect(within(weeks).getAllByRole("listitem").map((li) => li.textContent).join(" | ")).toMatch(/2 tentativas, 1 reflexão, 1 dia com estudo/);
    expect(activity.querySelectorAll(".activity__day.is-today")).toHaveLength(1);
    expect(activity.querySelectorAll(".activity__grid .has-reflection")).toHaveLength(1);

    // Conquistas: a desbloqueada vem primeiro.
    const achievements = screen.getByRole("list", { name: "Conquistas" });
    expect(within(achievements).getAllByRole("listitem")[0]).toHaveTextContent("Primeira decisão");
  });

  it("sem estudo na janela: estado vazio leva ao Histórico", async () => {
    window.history.replaceState(null, "", "/estudo/evolucao");
    const api = createMockApi();
    api.on("GET", /^\/api\/v1\/learning-attempts\/progress$/, () =>
      json(200, {
        study: { attempts: 0, answered: 0, skipped: 0, revealed: 0, usedHints: 0, reflections: 0 },
        transfer: { attempts: 0, answered: 0, skipped: 0, revealed: 0, usedHints: 0, reflections: 0 },
      }));
    api.on("GET", /^\/api\/v1\/learning-attempts$/, () => json(200, { items: [], nextCursor: null }));
    vi.stubGlobal("fetch", api.fetch);
    render(<App />);
    expect(await screen.findByText("Sem estudo nas últimas 12 semanas")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Estudar uma decisão" })).toHaveAttribute("href", "/historico");
  });
});
