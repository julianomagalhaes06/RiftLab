import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "../../app/App";
import { createMockApi, json } from "../../test/mockApi";

const USER = { id: "11111111-1111-4111-8111-111111111111", email: "jogadora@example.test", name: "Jogadora" };

const rank = (queue: string, state: string, tier: string | null, division: string | null, leaguePoints: number | null) => ({
  queue, state, tier, division, leaguePoints, wins: null, losses: null, observedAt: "2026-10-20T00:00:00Z",
});

function setup() {
  window.history.replaceState(null, "", "/historico");
  const mock = createMockApi();
  mock.on("GET", /^\/api\/v1\/auth\/session$/, () => json(200, { authRequired: true, user: USER, socialProviders: [] }));
  mock.on("GET", /^\/api\/v1\/catalog\/current$/, () => json(200, { gamePatch: "16.23", dataDragonVersion: "16.23.1" }));
  mock.on("GET", /^\/api\/v1\/players\/me$/, () => json(200, { reason: null, profile: {
    id: "00000000-0000-4000-8000-000000000001", gameName: "Conta Própria", tagLine: "BR1",
    profileIconId: 29, summonerLevel: 120, refreshedAt: "2026-10-20T00:00:00Z", dataDragonVersion: "16.23.1",
    solo: rank("RANKED_SOLO_5x5", "READY", "GOLD", "II", 41),
    flex: rank("RANKED_FLEX_SR", "UNRANKED", null, null, null),
    staleReason: null,
  } }));
  mock.on("POST", /^\/api\/v1\/auth\/logout$/, () => new Response(null, { status: 204 }));
  vi.stubGlobal("fetch", mock.fetch);
  render(<App />);
  return mock;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Menu da conta no topo", () => {
  it("um botão com retrato, Riot ID e elo abre o menu com perfil, Minha conta e Sair", async () => {
    const mock = setup();
    // O rótulo muda quando o perfil chega; no notebook carregado isso passa de 1 s.
    const button = await screen.findByRole("button", { name: "Conta: Conta Própria#BR1, Ouro II · 41 PDL" }, { timeout: 4000 });
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(button).toHaveTextContent("Conta Própria");
    expect(button).not.toHaveTextContent("jogadora@example.test");
    // Nada do topo antigo: nome solto, chip do perfil à parte e botão Sair.
    expect(screen.queryByRole("link", { name: /^Minha conta \(/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /^Seu perfil:/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Sair" })).not.toBeInTheDocument();

    fireEvent.click(button);
    const menu = screen.getByRole("menu", { name: "Conta" });
    expect(button).toHaveAttribute("aria-expanded", "true");
    expect(menu).toHaveTextContent("Conta Própria#BR1");
    expect(menu).toHaveTextContent("Ouro II · 41 PDL · BR1");
    expect(menu).toHaveTextContent("jogadora@example.test");
    const items = within(menu).getAllByRole("menuitem");
    expect(items.map((item) => item.textContent?.trim())).toEqual(["Meu perfil de jogador", "Minha conta", "Sair"]);
    expect(items[0]).toHaveAttribute("href", "/jogador/Conta%20Pr%C3%B3pria-BR1");
    expect(items[1]).toHaveAttribute("href", "/conta");
    expect(items[0]).toHaveFocus();

    fireEvent.click(items[1]);
    expect(window.location.pathname).toBe("/conta");
    expect(button).toHaveAttribute("aria-expanded", "false");

    fireEvent.click(button);
    fireEvent.click(within(screen.getByRole("menu", { name: "Conta" })).getByRole("menuitem", { name: "Sair" }));
    expect(await screen.findByRole("heading", { name: /Entenda cada compra/ }, { timeout: 4000 })).toBeInTheDocument();
    expect(mock.callsTo("POST", /^\/api\/v1\/auth\/logout$/)).toHaveLength(1);
  });

  it("teclado: ↓ abre no primeiro item, as setas andam em volta e Esc fecha devolvendo o foco", async () => {
    setup();
    const button = await screen.findByRole("button", { name: /^Conta: Conta Própria#BR1/ }, { timeout: 4000 });
    button.focus();
    fireEvent.keyDown(button, { key: "ArrowDown" });
    const menu = screen.getByRole("menu", { name: "Conta" });
    const [profile, account, out] = within(menu).getAllByRole("menuitem");
    expect(profile).toHaveFocus();
    fireEvent.keyDown(menu, { key: "ArrowDown" });
    expect(account).toHaveFocus();
    fireEvent.keyDown(menu, { key: "End" });
    expect(out).toHaveFocus();
    fireEvent.keyDown(menu, { key: "ArrowDown" });
    expect(profile).toHaveFocus();
    fireEvent.keyDown(menu, { key: "ArrowUp" });
    expect(out).toHaveFocus();
    fireEvent.keyDown(menu, { key: "Escape" });
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(button).toHaveFocus();
  });
});
