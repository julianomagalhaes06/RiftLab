import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "../../app/App";
import { championBuilds } from "../../test/championBuilds";
import { createMockApi, json, problem } from "../../test/mockApi";

const BUILDS = /^\/api\/v1\/champions\/builds$/;

const kayle = (role: "TOP" | "MIDDLE", overrides = {}) => championBuilds({
  championId: 10, role,
  build: {
    role, matches: role === "TOP" ? 140 : 30, skillsN: 132, skillOrders: [{ order: "E>Q>W", count: 69 }],
    steps: [{ ordinal: 1, itemId: 3115, name: "Nashor's Tooth", count: 103, n: 127, alternatives: [] }],
  },
  ...overrides,
});

afterEach(() => {
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

function picker() {
  return screen.getByRole("navigation", { name: "Escolha o campeão" });
}

describe("Campeões com a build mais comum do elo alto", () => {
  it("lista todos os campeões, filtra por rota e por busca e mostra a build do escolhido", async () => {
    window.history.replaceState(null, "", "/campeoes");
    const mock = createMockApi();
    mock.on("GET", BUILDS, ({ search }) => json(200, search.get("role") === "TOP" ? kayle("TOP") : championBuilds()));
    vi.stubGlobal("fetch", mock.fetch);
    render(<App />);
    expect(await screen.findByText("Infinity Edge")).toBeInTheDocument();
    expect(document.querySelector(".champions-head")).toHaveTextContent("5.390 partidas de Solo/Duo do Diamante ao Desafiante, patch 16.23, coletadas pelo RiftLab no servidor BR.");
    // Etapas na ordem, com o percentual sobre quem chegou a cada uma e a alternativa comum.
    const steps = within(screen.getByRole("list", { name: "Build mais comum de Ashe" })).getAllByRole("listitem")
      .filter((item) => item.classList.contains("build-step"));
    expect(steps.map((step) => step.querySelector(".build-step__name")?.textContent)).toEqual(["Infinity Edge", "Phantom Dancer", "Lord Dominik's Regards"]);
    expect(steps[0]).toHaveTextContent("1º item");
    expect(steps[0]).toHaveTextContent("64%");
    expect(steps[0]).toHaveTextContent("219 de 341");
    expect(within(steps[0]).getByRole("list", { name: "Outras compras comuns no 1º item" })).toHaveTextContent("Kraken Slayer16%");
    expect(screen.getAllByRole("img", { name: "W, depois Q, depois E" }).length).toBeGreaterThan(0);
    expect(screen.getByText(/94% evoluem/)).toBeInTheDocument();
    // Todos os campeões do catálogo, em ordem; o escolhido marcado e quem não tem partida esmaecido.
    const all = within(picker()).getAllByRole("button").filter((button) => button.classList.contains("champion-pick"));
    expect(all.map((button) => button.textContent)).toEqual(["Ashe", "Kai'Sa", "Kayle", "Lee Sin", "Zaahen"]);
    expect(within(picker()).getByRole("button", { name: "Ashe" })).toHaveAttribute("aria-pressed", "true");
    expect(within(picker()).getByRole("button", { name: "Zaahen" })).toHaveAttribute("data-rare", "true");
    // Busca sem acento nem pontuação.
    fireEvent.change(within(picker()).getByRole("searchbox", { name: "Buscar campeão" }), { target: { value: "kaisa" } });
    expect(within(picker()).getAllByRole("button").filter((button) => button.classList.contains("champion-pick")).map((b) => b.textContent)).toEqual(["Kai'Sa"]);
    fireEvent.change(within(picker()).getByRole("searchbox", { name: "Buscar campeão" }), { target: { value: "" } });
    // Rota: a grade fica com quem joga nela e a página abre o mais jogado dela.
    fireEvent.click(within(picker()).getByRole("button", { name: "Topo" }));
    await waitFor(() => expect(window.location.search).toBe("?role=TOP"));
    expect(await screen.findByText("Nashor's Tooth")).toBeInTheDocument();
    expect(within(picker()).getAllByRole("button").filter((button) => button.classList.contains("champion-pick")).map((b) => b.textContent)).toEqual(["Kayle"]);
    expect(within(picker()).getByRole("button", { name: "Topo" })).toHaveAttribute("aria-pressed", "true");
    // Campeão de duas rotas: a troca fica no cabeçalho, com a parcela de cada uma.
    const roles = screen.getByRole("group", { name: "Rotas de Kayle" });
    expect(within(roles).getByRole("button", { name: /Topo/ })).toHaveTextContent("82%");
    expect(within(roles).getByRole("button", { name: /Meio/ })).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(within(roles).getByRole("button", { name: /Meio/ }));
    await waitFor(() => expect(window.location.search).toBe("?role=MIDDLE&champion=10"));
    expect(mock.calls.some((call) => call.search.get("role") === "MIDDLE" && call.search.get("championId") === "10")).toBe(true);
  });

  it("troca de campeão sem esvaziar a tela enquanto o novo carrega", async () => {
    window.history.replaceState(null, "", "/campeoes");
    const mock = createMockApi();
    let release: () => void = () => undefined;
    const pending = new Promise<void>((resolve) => { release = resolve; });
    mock.on("GET", BUILDS, async ({ search }) => {
      if (search.get("championId") !== "10") return json(200, championBuilds());
      await pending;
      return json(200, kayle("TOP"));
    });
    vi.stubGlobal("fetch", mock.fetch);
    render(<App />);
    expect(await screen.findByText("Infinity Edge")).toBeInTheDocument();
    fireEvent.click(within(picker()).getByRole("button", { name: "Kayle" }));
    // Durante a espera: a build anterior fica (marcada ocupada) e o retrato já aparece escolhido.
    await waitFor(() => expect(document.querySelector(".champions-detail")).toHaveAttribute("aria-busy", "true"));
    expect(screen.getByText("Infinity Edge")).toBeInTheDocument();
    expect(within(picker()).getByRole("button", { name: "Kayle" })).toHaveAttribute("aria-pressed", "true");
    release();
    expect(await screen.findByText("Nashor's Tooth")).toBeInTheDocument();
    expect(screen.queryByText("Infinity Edge")).not.toBeInTheDocument();
    expect(document.querySelector(".champions-detail")).toHaveAttribute("aria-busy", "false");
  });

  it("poucas partidas na rota: explica e leva à outra rota do campeão", async () => {
    window.history.replaceState(null, "", "/campeoes?role=MIDDLE&champion=10");
    const mock = createMockApi();
    mock.on("GET", BUILDS, ({ search }) => json(200, search.get("role") === "TOP" ? kayle("TOP")
      : kayle("MIDDLE", { status: "NO_DATA", build: { role: "MIDDLE", matches: 3, steps: [], skillsN: 3, skillOrders: [] } })));
    vi.stubGlobal("fetch", mock.fetch);
    render(<App />);
    expect(await screen.findByText("Poucas partidas de Kayle no meio")).toBeInTheDocument();
    expect(screen.getByText(/3 partidas na amostra; a build aparece quando pelo menos 20 jogadores/)).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: /Build mais comum/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Ver build no topo" }));
    await waitFor(() => expect(window.location.search).toBe("?role=TOP&champion=10"));
    expect(await screen.findByText("Nashor's Tooth")).toBeInTheDocument();
  });

  it("campeão fora da amostra e servidor sem a amostra instalada", async () => {
    window.history.replaceState(null, "", "/campeoes?champion=950");
    const mock = createMockApi();
    let installed = true;
    mock.on("GET", BUILDS, () => json(200, installed
      ? championBuilds({ championId: 950, role: null, status: "NO_DATA", build: null })
      : championBuilds({ championId: null, role: null, status: "EMPTY", build: null, matches: 0, patch: null })));
    vi.stubGlobal("fetch", mock.fetch);
    const { unmount } = render(<App />);
    expect(await screen.findByText("Zaahen não aparece na amostra")).toBeInTheDocument();
    expect(screen.getByText("Nenhuma partida entre as 5.390 coletadas do patch 16.23.")).toBeInTheDocument();
    unmount();
    installed = false;
    window.history.replaceState(null, "", "/campeoes");
    render(<App />);
    expect(await screen.findByText("Builds indisponíveis no momento")).toBeInTheDocument();
    expect(within(picker()).getByRole("button", { name: "Ashe" })).toBeInTheDocument();
  });

  it("recupera falha de rede", async () => {
    window.history.replaceState(null, "", "/campeoes");
    const mock = createMockApi();
    let available = false;
    mock.on("GET", BUILDS, () => available ? json(200, championBuilds()) : problem(503, "SERVICE_UNAVAILABLE"));
    vi.stubGlobal("fetch", mock.fetch);
    render(<App />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Não foi possível carregar");
    available = true;
    fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
    expect(await screen.findByText("Infinity Edge")).toBeInTheDocument();
  });
});
