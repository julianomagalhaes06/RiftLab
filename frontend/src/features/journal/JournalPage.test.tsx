import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "../../app/App";
import { parseRoute, routeToPath } from "../../shared/router/routes";
import { createMockApi, json, type MockApi } from "../../test/mockApi";

const ATTEMPT = "11111111-1111-4111-8111-111111111111";
const DECISION = "22222222-2222-4222-8222-222222222222";

function entry(overrides: Record<string, unknown> = {}) {
  return {
    attemptId: ATTEMPT,
    decisionId: DECISION,
    matchId: "BR1_123",
    participantId: 3,
    createdAt: "2026-12-01T15:00:00Z",
    reflectedAt: "2026-12-01T15:05:00Z",
    timestampMs: 852_000,
    objective: "SURVIVAL",
    champion: { championId: 82, name: "Mordekaiser", dataDragonVersion: null, imageFile: null },
    enemies: [{ championId: 103, name: "Ahri", dataDragonVersion: null, imageFile: null }],
    selectedItemId: 3075,
    selectedName: "Thornmail",
    skipped: false,
    grade: "GOOD",
    bestItemId: 3065,
    bestName: "Spirit Visage",
    rationale: "Eles têm muito físico",
    reflection: "Com mais magos, eu iria de Semblante",
    themes: [{ code: "MAGIC_DAMAGE", label: "Dano mágico" }],
    notes: [],
    revisit: { done: 0, total: 3, dueAt: "2026-12-04T15:05:00Z" },
    ...overrides,
  };
}

const FACETS = {
  champions: [{ championId: 82, name: "Mordekaiser", count: 1 }],
  objectives: [{ value: "SURVIVAL", label: "Sobrevivência", count: 1 }],
  grades: [{ value: "GOOD", label: "Boa", count: 1 }],
  themes: [{ value: "MAGIC_DAMAGE", label: "Dano mágico", count: 1 }],
};

function page(items: unknown[], overrides: Record<string, unknown> = {}) {
  return { items, total: items.length, entries: items.length, facets: FACETS, ...overrides };
}

function at(path: string): MockApi {
  window.history.replaceState(null, "", path);
  const api = createMockApi();
  api.on("GET", /^\/api\/v1\/journal\/revisit$/, () => json(200, { items: [], due: 0, nextDueAt: null }));
  vi.stubGlobal("fetch", api.fetch);
  return api;
}

afterEach(() => {
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

describe("Diário: rota", () => {
  it("abas com endereço próprio", () => {
    expect(parseRoute("/diario", "")).toEqual({ name: "journal", tab: "entries" });
    expect(parseRoute("/diario", "?aba=padroes")).toEqual({ name: "journal", tab: "patterns" });
    expect(parseRoute("/diario", "?aba=xyz")).toEqual({ name: "journal", tab: "entries" });
    expect(routeToPath({ name: "journal", tab: "revisit" })).toBe("/diario?aba=revisitar");
    expect(routeToPath({ name: "journal", tab: "entries" })).toBe("/diario");
  });
});

describe("Diário: entradas", () => {
  it("retrato do momento, escolha e nota, antes e depois, notas datadas e filtros", async () => {
    const api = at("/diario");
    api.on("GET", /^\/api\/v1\/journal$/, ({ search }) =>
      json(200, search.get("grade") === "GOOD" ? page([], { entries: 1 }) : page([entry()])),
    );
    api.on("POST", /\/api\/v1\/journal\/[^/]+\/notes$/, () =>
      json(200, entry({ notes: [{ noteId: "n1", kind: "NOTE", stance: null, text: "A cura deles pesou.", createdAt: "2026-12-06T12:00:00Z" }] })),
    );
    render(<App />);

    const card = await screen.findByRole("article", { name: "Mordekaiser aos 14:12" });
    expect(screen.getByRole("link", { name: /Diário/ })).toHaveAttribute("aria-current", "page");
    expect(within(card).getByText(/Objetivo Sobrevivência/)).toBeInTheDocument();
    expect(within(card).getByRole("list", { name: "Inimigos: Ahri" })).toBeInTheDocument();
    expect(within(card).getByText("Dano mágico")).toBeInTheDocument();
    expect(within(card).getByText("Boa")).toBeInTheDocument();
    expect(within(card).getByText("Melhor nesta partida").parentElement).toHaveTextContent("Spirit Visage");
    expect(within(card).getByText("Sua escolha").parentElement).toHaveTextContent("Thornmail");
    expect(within(card).getByText("Eles têm muito físico")).toBeInTheDocument();
    expect(within(card).getByText("Com mais magos, eu iria de Semblante")).toBeInTheDocument();
    expect(within(card).getByRole("link", { name: "Abrir a decisão" })).toHaveAttribute("href", `/decisions/${DECISION}`);
    expect(screen.getByRole("tab", { name: /Entradas/ })).toHaveAttribute("aria-selected", "true");

    fireEvent.click(within(card).getByRole("button", { name: /Acrescentar nota/ }));
    fireEvent.change(within(card).getByLabelText("Nota de hoje"), { target: { value: "  A cura deles pesou.  " } });
    fireEvent.click(within(card).getByRole("button", { name: "Salvar nota" }));
    expect(await within(card).findByText("A cura deles pesou.", { selector: "p" })).toBeInTheDocument();
    expect(api.callsTo("POST", /\/notes$/)[0].body).toEqual({ text: "A cura deles pesou." });
    // O original não muda: a reflexão continua a mesma.
    expect(within(card).getByText("Com mais magos, eu iria de Semblante")).toBeInTheDocument();

    // A nota é um seletor sempre à vista; a exportação (no menu) usa os mesmos filtros da tela.
    const grades = screen.getByRole("group", { name: "Nota" });
    expect(within(grades).getByRole("button", { name: "Todas" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(within(grades).getByRole("button", { name: /Boa/ }));
    expect(await screen.findByText("Nenhuma entrada com esses filtros.")).toBeInTheDocument();
    expect(within(grades).getByRole("button", { name: /Boa/ })).toHaveAttribute("aria-pressed", "true");
    expect(api.callsTo("GET", /^\/api\/v1\/journal$/).at(-1)?.search.get("grade")).toBe("GOOD");
    expect(screen.getByRole("heading", { name: "0 de 1 entradas" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Exportar" }));
    expect(screen.getByRole("menuitem", { name: "Baixar em Markdown" })).toHaveAttribute("href", "/api/v1/journal/export?grade=GOOD");
    expect(screen.getByRole("menuitem", { name: "Imprimir ou salvar PDF" })).toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole("menu", { name: "Exportar" }), { key: "Escape" });
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Exportar" })).toHaveFocus();
    fireEvent.click(screen.getByRole("button", { name: "Limpar filtros (1)" }));
    expect(await screen.findByRole("article", { name: "Mordekaiser aos 14:12" })).toBeInTheDocument();
  });

  it("os ícones da escolha e da melhor opção usam a versão do catálogo da entrada", async () => {
    const api = at("/diario");
    api.on("GET", /^\/api\/v1\/journal$/, () =>
      json(200, page([entry({ champion: { championId: 82, name: "Mordekaiser", dataDragonVersion: "16.23.1", imageFile: "Mordekaiser.png" } })])),
    );
    render(<App />);
    const card = await screen.findByRole("article", { name: "Mordekaiser aos 14:12" });
    const sources = [...card.querySelectorAll(".journal-choice img")].map((img) => img.getAttribute("src"));
    expect(sources).toEqual([
      "https://ddragon.leagueoflegends.com/cdn/16.23.1/img/item/3075.png",
      "https://ddragon.leagueoflegends.com/cdn/16.23.1/img/item/3065.png",
    ]);
  });

  it("o endereço antigo da Biblioteca leva ao Diário, que mostra também decisões sem texto", async () => {
    const api = at("/estudo/biblioteca");
    api.on("GET", /^\/api\/v1\/journal$/, () => json(200, page([entry({ rationale: null, reflection: null, reflectedAt: null })])));
    render(<App />);
    const card = await screen.findByRole("article", { name: "Mordekaiser aos 14:12" });
    expect(window.location.pathname).toBe("/diario");
    expect(within(card).getByText(/Sua escolha/)).toBeInTheDocument();
    expect(within(card).queryByText(/Antes · seu porquê/i)).not.toBeInTheDocument();
    expect(within(card).queryByText(/Depois · sua reflexão/i)).not.toBeInTheDocument();
  });

  it("apagar pede confirmação, foca o cancelar e diz que o XP fica", async () => {
    const api = at("/diario");
    let erased = false;
    api.on("GET", /^\/api\/v1\/journal$/, () => json(200, erased ? page([]) : page([entry()])));
    api.on("DELETE", /^\/api\/v1\/journal\/[^/]+$/, () => {
      erased = true;
      return new Response(null, { status: 204 });
    });
    render(<App />);
    const card = await screen.findByRole("article", { name: "Mordekaiser aos 14:12" });
    // Apagar fica no menu da entrada, não ao lado das ações do dia a dia.
    expect(within(card).queryByRole("button", { name: /Apagar/ })).not.toBeInTheDocument();
    fireEvent.click(within(card).getByRole("button", { name: "Mais ações" }));
    expect(within(card).getByRole("menuitem", { name: "Ver a partida" })).toBeInTheDocument();
    fireEvent.click(within(card).getByRole("menuitem", { name: "Apagar entrada" }));
    const dialog = screen.getByRole("dialog", { name: "Apagar esta entrada?" });
    expect(within(dialog).getByText(/O XP que você já ganhou fica/)).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Cancelar" })).toHaveFocus();
    fireEvent.click(within(dialog).getByRole("button", { name: "Apagar entrada" }));
    expect(await screen.findByText("Seu diário começa no primeiro desafio")).toBeInTheDocument();
    expect(api.callsTo("DELETE", /^\/api\/v1\/journal\//)).toHaveLength(1);
  });

  it("aviso de revisitas no topo das entradas leva à aba Revisitar", async () => {
    const api = at("/diario");
    api.on("GET", /^\/api\/v1\/journal\/revisit$/, () => json(200, { items: [entry()], due: 1, nextDueAt: null }));
    api.on("GET", /^\/api\/v1\/journal$/, () => json(200, page([entry()])));
    render(<App />);
    const note = await screen.findByRole("note");
    expect(note).toHaveTextContent("1 reflexão para revisitar hoje");
    expect(screen.getByRole("tab", { name: /Revisitar/ })).toHaveTextContent("1 para revisitar hoje");
    fireEvent.click(within(note).getByRole("button", { name: "Revisitar" }));
    expect(await screen.findByRole("heading", { name: "1 reflexão para revisitar" })).toBeInTheDocument();
    expect(window.location.search).toBe("?aba=revisitar");
  });

  it("trocar de aba e voltar não recarrega as entradas", async () => {
    const api = at("/diario");
    api.on("GET", /^\/api\/v1\/journal$/, () => json(200, page([entry()])));
    api.on("GET", /^\/api\/v1\/journal\/patterns$/, () =>
      json(200, { status: "INSUFFICIENT", graded: 1, best: 0, needed: 10, minGroup: 5, groups: [], insights: [], months: [] }),
    );
    render(<App />);
    await screen.findByRole("article", { name: "Mordekaiser aos 14:12" });
    fireEvent.click(screen.getByRole("tab", { name: /Padrões/ }));
    expect(await screen.findByRole("heading", { name: /Os padrões aparecem/ })).toBeInTheDocument();
    expect(screen.queryByRole("article", { name: "Mordekaiser aos 14:12" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: /Entradas/ }));
    expect(screen.getByRole("article", { name: "Mordekaiser aos 14:12" })).toBeVisible();
    expect(api.callsTo("GET", /^\/api\/v1\/journal$/)).toHaveLength(1);
  });

  it("entradas por semana, mais filtros em fichas removíveis, texto longo recolhido e notas antigas recolhidas", async () => {
    const api = at("/diario");
    const now = new Date().toISOString();
    const long = "Eu fui de Armadura porque eles tinham muito físico. ".repeat(8).trim();
    api.on("GET", /^\/api\/v1\/journal$/, () =>
      json(200, page([
        entry({
          createdAt: now,
          rationale: long,
          notes: [
            { noteId: "n1", kind: "NOTE", stance: null, text: "Primeira nota.", createdAt: "2026-12-02T12:00:00Z" },
            { noteId: "n2", kind: "REVISIT", stance: "KEEP", text: "Ainda concordo.", createdAt: "2026-12-05T12:00:00Z" },
          ],
        }),
      ])),
    );
    render(<App />);
    const card = await screen.findByRole("article", { name: "Mordekaiser aos 14:12" });
    expect(screen.getByRole("region", { name: "Esta semana" })).toContainElement(card);

    const readMore = within(card).getByRole("button", { name: "Ler tudo" });
    expect(within(card).getByText(long)).toHaveClass("is-clamped");
    fireEvent.click(readMore);
    expect(within(card).getByText(long)).not.toHaveClass("is-clamped");

    // Só a nota mais recente à vista; as anteriores com um toque.
    expect(within(card).getByText("Primeira nota.").closest("li")).toHaveClass("is-older");
    expect(within(card).getByText("Ainda concordo.").closest("li")).not.toHaveClass("is-older");
    fireEvent.click(within(card).getByRole("button", { name: "Ver as 2 notas" }));
    expect(within(card).getByText("Primeira nota.").closest("li")).not.toHaveClass("is-older");

    const more = screen.getByRole("button", { name: "Mais filtros" });
    expect(more).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(more);
    fireEvent.change(screen.getByLabelText("Campeão"), { target: { value: "82" } });
    await waitFor(() => expect(api.callsTo("GET", /^\/api\/v1\/journal$/).at(-1)?.search.get("champion")).toBe("82"));
    expect(screen.getByRole("button", { name: "Mais filtros (1)" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Remover filtro Campeão: Mordekaiser" }));
    await waitFor(() => expect(api.callsTo("GET", /^\/api\/v1\/journal$/).at(-1)?.search.get("champion")).toBeNull());
    expect(screen.queryByRole("list", { name: "Filtros ativos" })).not.toBeInTheDocument();
  });

  it("apagar o diário fica no fim da página", async () => {
    const api = at("/diario");
    api.on("GET", /^\/api\/v1\/journal$/, () => json(200, page([entry()])));
    render(<App />);
    const card = await screen.findByRole("article", { name: "Mordekaiser aos 14:12" });
    const erase = screen.getByRole("button", { name: "Apagar o diário" });
    expect(card.compareDocumentPosition(erase) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(erase);
    expect(screen.getByRole("dialog", { name: "Apagar o diário inteiro?" })).toBeInTheDocument();
  });

  it("diário vazio leva ao Histórico", async () => {
    const api = at("/diario");
    api.on("GET", /^\/api\/v1\/journal$/, () => json(200, page([])));
    render(<App />);
    expect(await screen.findByText("Seu diário começa no primeiro desafio")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ir ao Histórico" })).toHaveAttribute("href", "/historico");
  });
});

describe("Diário: revisitar", () => {
  it("uma reflexão por vez: mantenho ou mudei de ideia, comentário opcional e +5 XP", async () => {
    const api = at("/diario?aba=revisitar");
    let done = false;
    api.on("GET", /^\/api\/v1\/journal\/revisit$/, () =>
      json(200, done ? { items: [], due: 0, nextDueAt: "2026-12-16T15:05:00Z" } : { items: [entry()], due: 1, nextDueAt: null }),
    );
    api.on("POST", /\/api\/v1\/journal\/[^/]+\/revisit$/, () => {
      done = true;
      return json(200, entry({ revisit: { done: 1, total: 3, dueAt: "2026-12-16T15:05:00Z" } }));
    });
    api.on("GET", /^\/api\/v1\/learning-attempts\/gamification/, () => json(404, {}));
    render(<App />);

    expect(await screen.findByRole("heading", { name: "1 reflexão para revisitar" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Revisitar/ })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("0 de 1 hoje")).toBeInTheDocument();
    const card = screen.getByRole("article", { name: "Reflexão para revisitar" });
    expect(within(card).getByText("Com mais magos, eu iria de Semblante")).toBeInTheDocument();
    const submit = within(card).getByRole("button", { name: /Registrar revisita/ });
    expect(submit).toBeDisabled();
    fireEvent.click(within(card).getByLabelText(/Mudei de ideia/));
    fireEvent.change(within(card).getByLabelText("O que mudou? (opcional)"), { target: { value: "Hoje eu iria de Zhonya" } });
    fireEvent.click(submit);
    expect(await screen.findByRole("heading", { name: "Revisitas em dia" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Revisita registrada · +5 XP");
    expect(screen.getByText(/A próxima revisita vence em 16\/12\/2026/)).toBeInTheDocument();
    expect(api.callsTo("POST", /\/revisit$/)[0].body).toEqual({ stance: "CHANGED", text: "Hoje eu iria de Zhonya" });
  });
});

describe("Diário: padrões", () => {
  it("abaixo do mínimo diz quantos faltam, sem conclusão", async () => {
    const api = at("/diario?aba=padroes");
    api.on("GET", /^\/api\/v1\/journal\/patterns$/, () =>
      json(200, { status: "INSUFFICIENT", graded: 4, best: 2, needed: 10, minGroup: 5, groups: [], insights: [], months: [] }),
    );
    render(<App />);
    expect(await screen.findByRole("heading", { name: "Os padrões aparecem com 10 desafios respondidos" })).toBeInTheDocument();
    expect(screen.getByRole("progressbar", { name: "Desafios com nota" })).toHaveAttribute("aria-valuenow", "4");
    expect(screen.getByText(/Você tem 4 de 10\. Faltam 6\./)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Estudar uma decisão" })).toHaveAttribute("href", "/historico");
  });

  it("com amostra: anel da sua média, destaques em cartões que se leem sozinhos, comparação por dimensão e meses só com evolução", async () => {
    const api = at("/diario?aba=padroes");
    api.on("GET", /^\/api\/v1\/journal\/patterns$/, () =>
      json(200, {
        status: "READY",
        graded: 12,
        best: 6,
        needed: 10,
        minGroup: 5,
        rate: 0.5,
        groups: [
          { dimension: "THEME", key: "MAGIC_DAMAGE", label: "Dano mágico", count: 6, best: 1, rate: 0.167 },
          { dimension: "THEME", key: "LATE_GAME", label: "Fim de jogo", count: 5, best: 3, rate: 0.6 },
          { dimension: "THEME", key: "TANKS", label: "Tanques", count: 8, best: 4, rate: 0.5 },
          { dimension: "CHAMPION", key: "82", label: "Mordekaiser", count: 12, best: 6, rate: 0.5 },
        ],
        insights: [
          {
            kind: "WEAKER",
            dimension: "THEME",
            key: "MAGIC_DAMAGE",
            text: "Você acha a melhor opção menos vezes quando o time inimigo tem muito dano mágico: 1 de 6 (17%), contra 50% no geral.",
          },
        ],
        months: [{ month: "2026-11", count: 0, best: 0 }, { month: "2026-12", count: 12, best: 6 }],
      }),
    );
    render(<App />);
    expect(await screen.findByText("Achou a melhor opção")).toBeInTheDocument();
    const score = screen.getByText("Achou a melhor opção").closest(".journal-score") as HTMLElement;
    expect(within(score).getByText("50%")).toBeInTheDocument();
    expect(within(score).getByText("em 6 de 12 desafios")).toBeInTheDocument();
    expect(screen.getByText("Como ler estes números").closest("details")).toHaveTextContent(/não é nota nem estimativa de habilidade/);

    // Destaque em cartão, sob o título do sentido: a situação, o contexto × sua média e a contagem por extenso.
    expect(screen.getByRole("heading", { name: "Sua média" })).toBeInTheDocument();
    const weaker = screen.getByRole("heading", { name: "Onde você acerta menos" }).parentElement as HTMLElement;
    const card = within(weaker).getByRole("listitem");
    expect(card).toHaveTextContent("Contra muito dano mágicoDano mágico17%Sua média50%Acertou 1 de 6 desafios");
    expect(within(card).getAllByRole("term").map((term) => term.textContent)).toEqual(["Dano mágico", "Sua média"]);
    expect(screen.queryByRole("heading", { name: "Onde você acerta mais" })).not.toBeInTheDocument();
    expect(screen.queryByText(/menos vezes quando o time inimigo/)).not.toBeInTheDocument();

    // Comparação: uma dimensão por vez, da maior taxa para a menor, com a contagem no nome acessível.
    const rows = screen.getByRole("list", { name: "Por tema" });
    expect(within(rows).getAllByRole("listitem").map((row) => row.textContent)).toEqual([
      "Fim de jogo60%3/5, 3 de 5 desafios, 10 pontos acima da sua média",
      "Tanques50%4/8, 4 de 8 desafios, na sua média",
      "Dano mágico17%1/6, 1 de 6 desafios, 33 pontos abaixo da sua média",
    ]);
    const dims = screen.getByRole("group", { name: "Agrupar por" });
    expect(within(dims).getAllByRole("button").map((b) => b.textContent)).toEqual(["Tema", "Campeão"]);
    fireEvent.click(within(dims).getByRole("button", { name: "Campeão" }));
    expect(within(dims).getByRole("button", { name: "Campeão" })).toHaveAttribute("aria-pressed", "true");
    expect(within(screen.getByRole("list", { name: "Por campeão" })).getByText("Mordekaiser")).toBeInTheDocument();

    // Um mês só com desafios: ainda não há evolução para desenhar.
    expect(screen.queryByRole("heading", { name: "Por mês" })).not.toBeInTheDocument();
  });

  it("meses a partir do primeiro com desafio, quando há pelo menos dois", async () => {
    const api = at("/diario?aba=padroes");
    api.on("GET", /^\/api\/v1\/journal\/patterns$/, () =>
      json(200, {
        status: "READY", graded: 10, best: 5, needed: 10, minGroup: 5, rate: 0.5, groups: [], insights: [],
        months: [
          { month: "2026-09", count: 0, best: 0 }, { month: "2026-10", count: 4, best: 2 },
          { month: "2026-11", count: 0, best: 0 }, { month: "2026-12", count: 6, best: 3 },
        ],
      }),
    );
    render(<App />);
    const months = (await screen.findByRole("heading", { name: "Por mês" })).parentElement as HTMLElement;
    expect(within(months).getAllByRole("listitem").map((m) => m.querySelector(".journal-month__label")?.textContent)).toEqual(["out/26", "nov/26", "dez/26"]);
    expect(screen.getByText(/Nenhum contexto fica 15 pontos longe da sua média/)).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Comparado com a sua média" })).not.toBeInTheDocument();
  });
});
