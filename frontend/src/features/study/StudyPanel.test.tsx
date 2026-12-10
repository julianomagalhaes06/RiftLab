import { createRef } from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMockApi, json, type MockApi } from "../../test/mockApi";
import type { AnalysisResult } from "../../shared/api/client";
import { Comparison, StudyPanel } from "./StudyPanel";
import { Scenario } from "./ScenarioExplorer";

const ATTEMPT = "11111111-1111-4111-8111-111111111111";
const DECISION = "22222222-2222-4222-8222-222222222222";

function attempt(overrides: Record<string, unknown> = {}) {
  return {
    attemptId: ATTEMPT,
    decisionId: DECISION,
    status: "OPEN",
    objective: { priority: "SURVIVAL" },
    context: {},
    options: [
      { itemId: 3075, name: "Thornmail" },
      { itemId: 3031, name: "Infinity Edge" },
    ],
    hintLevel: 0,
    hints: [],
    reasonCodes: [],
    selectedItemId: null,
    skipped: false,
    rationale: null,
    analysisId: null,
    comparison: null,
    historicalItemId: null,
    ...overrides,
  };
}

const COMPARISON = {
  analysisId: "33333333-3333-4333-8333-333333333333",
  decisionId: DECISION,
  status: "AVAILABLE",
  engine: "POPULARITY",
  objective: { priority: "SURVIVAL" },
  versions: { model: null, catalog: "16.19/16.19.1", features: "f", candidates: "c", ranking: "popularity_16_19_v1", objective: "objective_v1", itemRules: "16.19.json" },
  quality: { budgetSource: "FRAME_ESTIMATE", frameAgeMs: 1000, warnings: [] },
  support: { level: "SUPPORTED", reasonCodes: [], legalCandidates: 90, referenceDecisions: 128 },
  candidates: [
    { itemId: 3075, name: "Thornmail", rank: 1, baseRank: 2, score: 1.2, remainingCost: 1200, affordability: "UNKNOWN", evidenceCodes: [], tags: ["Armor"], explanations: [{ text: "Faltam 1200 de ouro para completar o item.", source: "candidates.remainingCost" }] },
    { itemId: 3031, name: "Infinity Edge", rank: 2, baseRank: 1, score: 1.0, remainingCost: 2000, affordability: "UNKNOWN", evidenceCodes: [], tags: ["Damage"], explanations: [] },
  ],
  scoreNote: "Pontuações são relativas a esta decisão; não são probabilidades.",
};

let mock: MockApi;
beforeEach(() => {
  mock = createMockApi();
  vi.stubGlobal("fetch", mock.fetch);
  vi.stubGlobal("crypto", { randomUUID: () => "key-0000-test" });
});
afterEach(() => vi.unstubAllGlobals());
beforeEach(() => {
  // Resposta padrão do desafio ("Não sei"); testes que respondem um item registram a sua.
  mock.on("POST", /\/answer$/, () => json(200, attempt({ status: "ANSWERED", skipped: true })));
});

/** O desafio só abre a análise depois de responder: "Não sei" e confirmar, se ainda aberto. */
async function reveal() {
  if (!screen.queryByRole("button", { name: "Continuar aprendendo" })) {
    fireEvent.click(screen.getByLabelText("Não sei"));
    fireEvent.click(screen.getByRole("button", { name: "Confirmar escolha" }));
  }
  fireEvent.click(await screen.findByRole("button", { name: "Continuar aprendendo" }));
}

describe("StudyPanel: pistas visuais", () => {
  it("pista 1 mostra inimigos, divisão do dano e traços; pista 2, ouro e atributos em chips", async () => {
    mock.on("POST", /^\/api\/v1\/learning-attempts$/, () => json(201, attempt()));
    mock.on("POST", /\/hint$/, () =>
      json(200, attempt({
        hintLevel: 2,
        hints: [
          {
            level: 1,
            kind: "THREAT",
            text: "Observe o time inimigo: Akali, Cho'Gath. Dano 46% mágico e 54% físico, 2 campeões com cura e 1 tanque.",
            source: "features.enemy_champion_ids, profiles.champions",
            enemies: [
              { championId: 84, name: "Akali", dataDragonVersion: "16.23.1", imageFile: "Akali.png" },
              { championId: 31, name: "Cho'Gath", dataDragonVersion: null, imageFile: null },
            ],
            threat: { magicShare: 0.46, healers: 2, tanks: 1, hardCc: 0, assassins: null },
          },
          {
            level: 2,
            kind: "ITEM",
            text: "Thornmail: faltam 1200 de ouro; 50 de Resistência Mágica e 400 de Vida.",
            source: "candidates.remainingCost, profiles.items",
            itemId: 3075,
            remainingCost: 1200,
            stats: [
              { key: "mr", value: 50, label: "Resistência Mágica", percent: false },
              { key: "attack_speed", value: 20, label: "Velocidade de Ataque", percent: true },
            ],
            tags: [],
          },
        ],
      })),
    );
    render(<StudyPanel decisionId={DECISION} />);
    fireEvent.click(screen.getByRole("button", { name: "Sobrevivência" }));
    fireEvent.click(await screen.findByRole("button", { name: /custo e atributos/ }));

    const enemies = await screen.findByRole("list", { name: "Campeões inimigos" });
    expect(within(enemies).getByText("Akali")).toBeInTheDocument();
    expect(within(enemies).getByText("Cho'Gath")).toBeInTheDocument();
    expect(screen.getByText(/Mágico 46%/)).toBeInTheDocument();
    expect(screen.getByText(/Físico 54%/)).toBeInTheDocument();
    const traits = screen.getByRole("list", { name: "Traços do time inimigo" });
    expect(traits).toHaveTextContent("2 com cura");
    expect(traits).toHaveTextContent("1 tanque");
    expect(traits).not.toHaveTextContent("controle");

    expect(screen.getByText("faltam 1200 de ouro")).toBeInTheDocument();
    const stats = screen.getByRole("list", { name: "Atributos" });
    expect(stats).toHaveTextContent("50 Resistência Mágica");
    expect(stats).toHaveTextContent("20% Velocidade de Ataque");
    // Nada de parágrafo de texto bruto nem de código de fonte.
    expect(screen.queryByText(/Observe o time inimigo/)).toBeNull();
    expect(screen.queryByText(/profiles\.items/)).toBeNull();
  });
});

describe("StudyPanel: escolha guiada", () => {
  it("o porquê só aparece depois de escolher um item, diz para que serve e volta no veredito", async () => {
    mock.on("POST", /^\/api\/v1\/learning-attempts$/, () => json(201, attempt()));
    mock.on("POST", /\/answer$/, () => json(200, attempt({
      status: "ANSWERED",
      selectedItemId: 3075,
      rationale: "muito dano físico",
      verdict: { grade: "BEST", bestItemId: 3075 },
      options: [{ itemId: 3075, name: "Thornmail", grade: "BEST", share: 0.2, why: "70 de Armadura" }],
    })));
    render(<StudyPanel decisionId={DECISION} />);
    fireEvent.click(screen.getByRole("button", { name: "Sobrevivência" }));
    await screen.findByLabelText("Thornmail");
    // Antes de escolher: sem caixa de texto; a ação explica o que falta.
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.getByText('Escolha um item ou "Não sei" para confirmar.')).toBeInTheDocument();
    // As pistas ficam logo abaixo dos cartões, junto do "Em dúvida?".
    expect(screen.getByText("Em dúvida? Abra uma pista:")).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText("Não sei"));
    expect(screen.queryByRole("textbox")).toBeNull();

    fireEvent.click(screen.getByLabelText("Thornmail"));
    const box = screen.getByRole("textbox", { name: /Por que Thornmail\?/ });
    expect(box).toHaveAccessibleDescription(/volta no veredito/);
    fireEvent.change(box, { target: { value: "  muito dano físico " } });
    fireEvent.click(screen.getByRole("button", { name: "Confirmar escolha" }));
    await waitFor(() => expect(mock.callsTo("POST", /\/answer$/)).toHaveLength(1));
    expect(mock.callsTo("POST", /\/answer$/)[0].body).toEqual({ itemId: 3075, skipped: false, rationale: "muito dano físico" });
    expect(await screen.findByText("Seu raciocínio")).toBeInTheDocument();
    expect(screen.getByText("muito dano físico")).toBeInTheDocument();
  });
});

describe("StudyPanel: continue aprendendo em modal", () => {
  it("abre do veredito, sem repetir a comparação; abas com teclado, reflexão e foco de volta ao fechar", async () => {
    mock.on("POST", /^\/api\/v1\/learning-attempts$/, () => json(201, attempt()));
    mock.on("POST", /\/reveal$/, () => json(200, attempt({ status: "REVEALED", analysisId: COMPARISON.analysisId, comparison: COMPARISON, historicalItemId: 3031 })));
    mock.on("POST", /\/reflection$/, () => json(200, attempt({ status: "REVEALED", analysisId: COMPARISON.analysisId, comparison: COMPARISON, historicalItemId: 3031, reflection: "Com menos ouro, eu iria de Thornmail" })));
    const openAnalysis = vi.fn();
    render(<StudyPanel decisionId={DECISION} onOpenAnalysis={openAnalysis} />);
    fireEvent.click(screen.getByRole("button", { name: "Equilibrado" }));
    await screen.findByText("Thornmail");
    await reveal();

    const dialog = await screen.findByRole("dialog", { name: "Continue aprendendo" });
    await waitFor(() => expect(screen.getByRole("heading", { name: "Continue aprendendo" })).toHaveFocus());
    // A comparação inteira não volta no desafio; o que foi comprado aparece numa linha.
    expect(screen.queryByRole("heading", { name: "Comparação" })).toBeNull();
    expect(within(dialog).getByText(/Na partida, a compra foi/)).toHaveTextContent("Infinity Edge");
    // Sem cenário de ouro no desafio: só entender e refletir.
    expect(within(dialog).queryByRole("tab", { name: /ouro/ })).toBeNull();

    const why = within(dialog).getByRole("tab", { name: /Entender a resposta/ });
    const reflect = within(dialog).getByRole("tab", { name: /Refletir/ });
    expect(why).toHaveAttribute("aria-selected", "true");
    expect(reflect).toHaveTextContent("+15 XP");
    fireEvent.keyDown(why, { key: "ArrowRight" });
    expect(reflect).toHaveAttribute("aria-selected", "true");
    expect(reflect).toHaveFocus();

    fireEvent.click(within(dialog).getByRole("button", { name: "Com menos ouro, eu…" }));
    const box = within(dialog).getByLabelText(/O que mudaria na sua escolha/);
    expect(box).toHaveValue("Com menos ouro, eu…");
    fireEvent.change(box, { target: { value: "Com menos ouro, eu iria de Thornmail" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Registrar reflexão" }));
    await within(dialog).findByText(/Sua reflexão registrada/);
    expect(reflect).toHaveTextContent("Feita");

    // Fechar devolve o foco ao botão, que reabre sem revelar de novo.
    fireEvent.click(within(dialog).getByRole("button", { name: "Voltar ao desafio" }));
    const again = screen.getByRole("button", { name: "Continuar aprendendo" });
    expect(again).toHaveFocus();
    expect(screen.queryByRole("dialog", { name: "Continue aprendendo" })).toBeNull();
    fireEvent.click(again);
    expect(await screen.findByRole("dialog", { name: "Continue aprendendo" })).toBeInTheDocument();
    expect(mock.callsTo("POST", /\/reveal$/)).toHaveLength(1);

    fireEvent.click(screen.getByRole("button", { name: "Ver a análise completa" }));
    expect(openAnalysis).toHaveBeenCalledTimes(1);
  });
});

describe("StudyPanel (CC-304/305): escolha antes da revelação", () => {
  it("enquanto o desafio é montado e a escolha é conferida, a tela mostra que o modelo está trabalhando", async () => {
    let releaseCreate: () => void = () => undefined;
    let releaseAnswer: () => void = () => undefined;
    mock.on("POST", /^\/api\/v1\/learning-attempts$/, () =>
      new Promise((resolve) => { releaseCreate = () => resolve(json(201, attempt())); }),
    );
    mock.on("POST", /\/answer$/, () =>
      new Promise((resolve) => { releaseAnswer = () => resolve(json(200, attempt({ status: "ANSWERED", selectedItemId: 3075 }))); }),
    );
    render(<StudyPanel decisionId={DECISION} />);

    fireEvent.click(screen.getByRole("button", { name: "Dano" }));
    expect(await screen.findByText("Montando o desafio de dano…")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Dano" })).toHaveAttribute("aria-busy", "true");
    expect(screen.getByRole("button", { name: "Sobrevivência" })).toBeDisabled();
    releaseCreate();
    await screen.findByText("Thornmail");
    expect(screen.queryByText("Montando o desafio de dano…")).not.toBeInTheDocument();

    fireEvent.click(screen.getByLabelText("Thornmail"));
    fireEvent.click(screen.getByRole("button", { name: "Confirmar escolha" }));
    expect(await screen.findByRole("button", { name: "Conferindo sua escolha…" })).toBeDisabled();
    releaseAnswer();
    await waitFor(() => expect(screen.queryByRole("button", { name: "Conferindo sua escolha…" })).not.toBeInTheDocument());
  });

  it("objetivo confirmado antes; nada de custo, posição ou histórico antes de revelar", async () => {
    mock.on("POST", /^\/api\/v1\/learning-attempts$/, () => json(201, attempt()));
    mock.on("POST", /\/hint$/, () =>
      json(200, attempt({ hintLevel: 2, hints: [{ level: 2, text: "Thornmail: faltam 1200 de ouro; Armadura.", source: "candidates.remainingCost" }] })),
    );
    mock.on("POST", /\/answer$/, () => json(200, attempt({ status: "ANSWERED", selectedItemId: 3075 })));
    mock.on("POST", /\/reveal$/, () =>
      json(200, attempt({ status: "REVEALED", selectedItemId: 3075, analysisId: COMPARISON.analysisId, comparison: COMPARISON, historicalItemId: 3031 })),
    );
    render(<StudyPanel decisionId={DECISION} />);

    fireEvent.click(screen.getByRole("button", { name: "Sobrevivência" }));
    await screen.findByText("Thornmail");
    const created = mock.callsTo("POST", /^\/api\/v1\/learning-attempts$/)[0];
    expect(created.body).toEqual({ decisionId: DECISION, objective: { priority: "SURVIVAL" }, mode: "STUDY" });
    expect(screen.queryByText(/1200/)).toBeNull();
    expect(screen.queryByText(/histórico/)).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /custo e atributos/ }));
    await screen.findByText(/faltam 1200 de ouro/);

    fireEvent.click(screen.getByLabelText("Thornmail"));
    fireEvent.click(screen.getByRole("button", { name: "Confirmar escolha" }));
    await waitFor(() => expect(mock.callsTo("POST", /\/answer$/)).toHaveLength(1));
    expect(mock.callsTo("POST", /\/answer$/)[0].body).toEqual({ itemId: 3075, skipped: false, rationale: null });

    await reveal();
    const dialog = await screen.findByRole("dialog", { name: "Continue aprendendo" });
    expect(within(dialog).getByText(/Na partida, a compra foi/)).toHaveTextContent("Infinity Edge");
    expect(within(dialog).getByText(/Não é um gabarito/)).toBeInTheDocument();
    expect(screen.queryByText("candidates.remainingCost")).toBeNull();
  });

  it("comparação (modo Analisar decisão): sua escolha, compra da partida, objetivo e custo sem código de fonte", () => {
    render(<Comparison comparison={COMPARISON as AnalysisResult} selectedItemId={3075} historicalItemId={3031} headingRef={createRef()} />);
    expect(screen.getByRole("heading", { name: "Comparação" })).toBeInTheDocument();
    expect(screen.getByText("sua escolha")).toBeInTheDocument();
    expect(screen.getByText(/comprado na partida/)).toBeInTheDocument();
    expect(screen.getByText(/subiu pelo objetivo/)).toBeInTheDocument();
    expect(screen.getByText(/faltam 1200 de ouro/)).toBeInTheDocument();
    expect(screen.queryByText("candidates.remainingCost")).toBeNull();
    expect(screen.getByText(/não são probabilidades/)).toBeInTheDocument();
  });

  it("modelo ativo recusado por hash aparece nas versões usadas", async () => {
    const refused = { ...COMPARISON, versions: { ...COMPARISON.versions, registryVersion: null, registryFallback: "ACTIVE_ARTIFACT_HASH_MISMATCH" } };
    render(<Comparison comparison={refused as AnalysisResult} historicalItemId={3031} headingRef={createRef()} />);
    expect(screen.getByText(/versão ativa do registro de modelos foi recusada porque o arquivo não confere com o hash/)).toBeInTheDocument();
  });
  it("identifica a popularidade herdada pela versão e origem recebidas da API", async () => {
    const inherited = {
      ...COMPARISON,
      support: {
        level: "LIMITED",
        reasonCodes: ["POPULARITY_INHERITED"],
        legalCandidates: 90,
        referenceDecisions: 19,
        referenceSource: {
          type: "INHERITED",
          patch: "16.19",
          rankingVersion: "popularity_16_19_v2",
          datasetSha256: "c".repeat(64),
          catalogId: "55555555-5555-4555-8555-555555555555",
          catalogSha256: "d".repeat(64),
          dataDragonVersion: "16.19.1",
          mappingVersion: "mapping-v1",
          rawHash: "e".repeat(64),
          curationRulesVersion: "data_dragon_v5",
        },
      },
    };
    render(<Comparison comparison={inherited as AnalysisResult} headingRef={createRef()} />);
    const source = await screen.findByTestId("reference-source");
    expect(source).toHaveTextContent(/patch 16\.19 \(herdada; filtrada pelo catálogo desta decisão\)/);
    // O UUID do catálogo fica na API para auditoria, não na frase para o jogador.
    expect(source).not.toHaveTextContent(/55555555/);
    expect(
      screen.getByText(/Critério: Popularidade nas decisões de referência do patch 16\.19 deste campeão/),
    ).toBeInTheDocument();
    expect(screen.getByText(/As contagens de referência foram herdadas/)).toBeInTheDocument();
  });

  it("explica o aviso de regras medidas em Solo/Duo numa decisão Flex", async () => {
    const flex = {
      ...COMPARISON,
      support: { ...COMPARISON.support, level: "LIMITED", reasonCodes: ["RECONSTRUCTION_RULES_INHERITED", "RULES_MEASURED_IN_SOLO_DUO"] },
    };
    render(<Comparison comparison={flex as AnalysisResult} headingRef={createRef()} />);
    expect(await screen.findByText(/foram medidas em Solo\/Duo; o Flex ainda não tem amostra suficiente/)).toBeInTheDocument();
  });

  it("traduz a confirmação das regras pelos itens principais em vez de mostrar o código", async () => {
    const main = {
      ...COMPARISON,
      support: { ...COMPARISON.support, level: "LIMITED", reasonCodes: ["RULES_CONFIRMED_FOR_MAIN_ITEMS"] },
    };
    render(<Comparison comparison={main as AnalysisResult} headingRef={createRef()} />);
    expect(await screen.findByText(/confirmadas nos itens principais e seus componentes/)).toBeInTheDocument();
    expect(screen.queryByText(/RULES_CONFIRMED_FOR_MAIN_ITEMS/)).not.toBeInTheDocument();
  });

  it("explica quando a referência anterior não pôde ser vinculada ao catálogo", async () => {
    const unavailable = {
      ...COMPARISON,
      engine: "RULES",
      support: {
        level: "LIMITED",
        reasonCodes: ["POPULARITY_SOURCE_CATALOG_IDENTITY_UNBOUND"],
        legalCandidates: 90,
        referenceDecisions: 0,
        referenceSource: {
          type: "UNAVAILABLE",
          patch: "16.19",
          rankingVersion: "popularity_16_19_v2",
          datasetSha256: "c".repeat(64),
          catalogId: null,
          catalogSha256: null,
        },
      },
    };
    render(<Comparison comparison={unavailable as AnalysisResult} headingRef={createRef()} />);
    expect(await screen.findByTestId("reference-source")).toHaveTextContent(/patch 16\.19/);
    expect(screen.getByLabelText("Motivo da referência indisponível")).toHaveTextContent(
      /não identifica exatamente o catálogo de origem/,
    );
  });

  it("sem alternativas mostra os motivos em vez de tela vazia", async () => {
    mock.on("POST", /^\/api\/v1\/learning-attempts$/, () =>
      json(201, attempt({ options: [], reasonCodes: ["PATCH_UNSUPPORTED"] })),
    );
    render(<StudyPanel decisionId={DECISION} />);
    fireEvent.click(screen.getByRole("button", { name: "Equilibrado" }));
    await screen.findByText(/Não há alternativas para estudar/);
    expect(screen.getByText(/Não há regras de itens para o patch/)).toBeInTheDocument();
  });

  it("decisão preparada com versão antiga da reconstrução pede nova preparação (CC-1207)", async () => {
    mock.on("POST", /^\/api\/v1\/learning-attempts$/, () =>
      json(201, attempt({ options: [], reasonCodes: ["STATE_VERSION_INCOMPATIBLE"] })),
    );
    render(<StudyPanel decisionId={DECISION} />);
    fireEvent.click(screen.getByRole("button", { name: "Equilibrado" }));
    await screen.findByText(/Não há alternativas para estudar/);
    expect(screen.getByText(/versão anterior da reconstrução\. Prepare a partida de novo/)).toBeInTheDocument();
  });

  it("menos de três alternativas é dito explicitamente na comparação", async () => {
    const one = { ...COMPARISON, candidates: [COMPARISON.candidates[0]] };
    render(<Comparison comparison={one as AnalysisResult} historicalItemId={3075} headingRef={createRef()} />);
    await screen.findByText(/Só 1 alternativa legal/);
  });

  it("cenário com ouro informado é separado e rotulado como cenário", async () => {
    // O cenário saiu do desafio (06/12/2026) e continua no modo Analisar decisão.
    mock.on("POST", /^\/api\/v1\/analyses$/, () =>
      json(201, { ...COMPARISON, candidates: [{ ...COMPARISON.candidates[0], affordability: "WITHIN_USER_BUDGET" }] }),
    );
    render(<Scenario decisionId={DECISION} comparison={COMPARISON as AnalysisResult} />);
    fireEvent.click(screen.getByRole("button", { name: /Thornmail · 1200/ }));
    expect(screen.getByLabelText("Ouro")).toHaveValue("1200");
    fireEvent.change(screen.getByLabelText("Ouro"), { target: { value: "1500" } });
    fireEvent.click(screen.getByRole("button", { name: "Simular cenário" }));
    await screen.findByText(/Cenário com 1500 de ouro/);
    expect(screen.getByText(/cabe no ouro informado/)).toBeInTheDocument();
    expect(mock.callsTo("POST", /^\/api\/v1\/analyses$/)[0].body).toEqual({
      decisionId: DECISION,
      objective: { priority: "SURVIVAL" },
      budget: { gold: 1500, source: "USER_PROVIDED" },
    });
  });
  it("depois de revelar, o assistente interpreta outro objetivo e responde a nova ordem sem trocar a comparação", async () => {
    mock.on("POST", /^\/api\/v1\/learning-attempts$/, () => json(201, attempt()));
    mock.on("POST", /\/reveal$/, () => json(200, attempt({ status: "REVEALED", analysisId: COMPARISON.analysisId, comparison: COMPARISON, historicalItemId: 3031 })));
    mock.on("POST", /^\/api\/v1\/objectives\/interpret$/, () =>
      json(200, { status: "INTERPRETED", objective: { priority: "DAMAGE", parserVersion: "rules_v1" }, parserVersion: "rules_v1", provider: "RULES", reasonCodes: [] }),
    );
    mock.on("POST", /^\/api\/v1\/analyses$/, () =>
      json(201, { ...COMPARISON, objective: { priority: "DAMAGE", parserVersion: "rules_v1" }, candidates: [{ ...COMPARISON.candidates[1], rank: 1 }, { ...COMPARISON.candidates[0], rank: 2 }] }),
    );
    render(<StudyPanel decisionId={DECISION} />);
    fireEvent.click(screen.getByRole("button", { name: "Equilibrado" }));
    await screen.findByText("Thornmail");
    // Antes de revelar não há assistente: perguntar entregaria a resposta do exercício.
    expect(screen.queryByRole("button", { name: "Abrir assistente" })).not.toBeInTheDocument();
    await reveal();
    fireEvent.click(within(await screen.findByRole("dialog", { name: "Continue aprendendo" })).getByRole("button", { name: "Voltar ao desafio" }));
    expect(screen.queryByRole("heading", { name: "Reanalisar com outro objetivo" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Abrir assistente" }));
    fireEvent.change(screen.getByLabelText("Mensagem para o assistente"), { target: { value: "quero bater mais" } });
    fireEvent.click(screen.getByRole("button", { name: "Enviar" }));
    fireEvent.click(await screen.findByRole("button", { name: "Usar este objetivo" }));
    expect(await screen.findByText("Com o objetivo Dano, a ordem seria: 1. Infinity Edge · 2. Thornmail. A sua comparação não muda.")).toBeInTheDocument();
    expect(mock.callsTo("POST", /^\/api\/v1\/analyses$/)[0].body).toEqual({
      decisionId: DECISION,
      objective: { priority: "DAMAGE", parserVersion: "rules_v1" },
    });
    fireEvent.keyDown(screen.getByRole("dialog", { name: "Assistente" }), { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Assistente" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Abrir assistente" })).toHaveFocus();
  });
  it("depois da comparação: reflexão uma vez, sem downloads crus e julgamento com abstenção", async () => {
    mock.on("POST", /^\/api\/v1\/learning-attempts$/, () => json(201, attempt()));
    mock.on("POST", /\/reveal$/, () => json(200, attempt({ status: "REVEALED", analysisId: COMPARISON.analysisId, comparison: COMPARISON, historicalItemId: 3031 })));
    mock.on("POST", /\/reflection$/, () =>
      json(200, attempt({ status: "REVEALED", analysisId: COMPARISON.analysisId, comparison: COMPARISON, historicalItemId: 3031, reflection: "<b>mais magos</b>" })),
    );
    mock.on("POST", /\/feedback$/, () =>
      json(201, { feedbackId: "44444444-4444-4444-8444-444444444444", analysisId: COMPARISON.analysisId, itemId: 3075, grade: null, reason: "ok", rubricVersion: "rubric_v1", reviewerRef: "abcdefabcdef" }),
    );
    render(<StudyPanel decisionId={DECISION} />);
    fireEvent.click(screen.getByRole("button", { name: "Equilibrado" }));
    await screen.findByText("Thornmail");
    await reveal();
    fireEvent.click(await screen.findByRole("tab", { name: /Refletir/ }));

    fireEvent.change(screen.getByLabelText(/O que mudaria na sua escolha/), { target: { value: "<b>mais magos</b>" } });
    fireEvent.click(screen.getByRole("button", { name: "Registrar reflexão" }));
    await screen.findByText(/Sua reflexão registrada/);
    expect(screen.getByText("<b>mais magos</b>")).toBeInTheDocument(); // texto, não HTML
    expect(mock.callsTo("POST", /\/reflection$/)[0].body).toEqual({ reflection: "<b>mais magos</b>" });

    // Os downloads HTML/JSON saíram da tela (05/12/2026); o relatório continua na API.
    expect(screen.queryByRole("link", { name: /Baixar (HTML|JSON)/ })).not.toBeInTheDocument();

    // A avaliação de revisor fica no fim de "Entender a resposta".
    fireEvent.click(screen.getByRole("tab", { name: /Entender a resposta/ }));
    fireEvent.click(screen.getByText("Avaliação de revisor (opcional)"));
    fireEvent.change(screen.getByLabelText("Nota"), { target: { value: "abstain" } });
    fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: "ok" } });
    fireEvent.change(screen.getByLabelText("Pseudônimo do revisor"), { target: { value: "rev-a" } });
    fireEvent.click(screen.getByRole("button", { name: "Registrar julgamento" }));
    await screen.findByText(/abstenção \(revisor abcdefabcdef\)/);
    expect(mock.callsTo("POST", /\/feedback$/)[0].body).toEqual({ itemId: 3075, grade: null, reason: "ok", rubricVersion: "rubric_v1", reviewerAlias: "rev-a" });
  });

  it("o foco acompanha cada passo quando o botão clicado some", async () => {
    mock.on("POST", /^\/api\/v1\/learning-attempts$/, () => json(201, attempt()));
    mock.on("POST", /\/hint$/, () =>
      json(200, attempt({ hintLevel: 1, hints: [{ level: 1, text: "O time inimigo tem dois atiradores.", source: "context.enemies" }] })),
    );
    mock.on("POST", /\/answer$/, () => json(200, attempt({ status: "ANSWERED", hintLevel: 1, hints: [{ level: 1, text: "O time inimigo tem dois atiradores.", source: "context.enemies" }], selectedItemId: 3075 })));
    mock.on("POST", /\/reveal$/, () =>
      json(200, attempt({ status: "REVEALED", selectedItemId: 3075, analysisId: COMPARISON.analysisId, comparison: COMPARISON, historicalItemId: 3031 })),
    );
    mock.on("POST", /\/reflection$/, () =>
      json(200, attempt({ status: "REVEALED", analysisId: COMPARISON.analysisId, comparison: COMPARISON, historicalItemId: 3031, reflection: "mais armadura" })),
    );
    render(<StudyPanel decisionId={DECISION} />);
    fireEvent.click(screen.getByRole("button", { name: "Equilibrado" }));
    await waitFor(() => expect(screen.getByText("Qual item serve melhor a sobrevivência nesta partida?")).toHaveFocus());

    fireEvent.click(screen.getByRole("button", { name: /observar ameaças/ }));
    await waitFor(() => expect(screen.getByRole("list", { name: "Pistas abertas" })).toHaveFocus());

    fireEvent.click(screen.getByLabelText("Thornmail"));
    fireEvent.click(screen.getByRole("button", { name: "Confirmar escolha" }));
    // Sem veredito (tentativa antiga), o foco vai direto para "Continuar aprendendo".
    await waitFor(() => expect(screen.getByRole("button", { name: "Continuar aprendendo" })).toHaveFocus());

    await reveal();
    await waitFor(() => expect(screen.getByRole("heading", { name: "Continue aprendendo" })).toHaveFocus());

    fireEvent.click(screen.getByRole("tab", { name: /Refletir/ }));
    fireEvent.change(screen.getByLabelText(/O que mudaria na sua escolha/), { target: { value: "mais armadura" } });
    fireEvent.click(screen.getByRole("button", { name: "Registrar reflexão" }));
    await waitFor(() => expect(screen.getByText(/Sua reflexão registrada/)).toHaveFocus());
  });

  it("glossário curado está disponível antes e durante o estudo sem abrir pistas ou revelar respostas", async () => {
    mock.on("POST", /^\/api\/v1\/learning-attempts$/, () => json(201, attempt()));
    render(<StudyPanel decisionId={DECISION} />);
    expect(screen.getByText("Glossário")).toBeInTheDocument();
    expect(screen.getByText("Faltam X de ouro")).toBeInTheDocument();
    expect(screen.getByText(/Muda a ordem das opções, não o preço/)).toBeInTheDocument();
    expect(mock.callsTo("POST", /^\/api\/v1\/learning-attempts$/)).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "Equilibrado" }));
    await screen.findByText("Thornmail");
    expect(screen.getByText("Glossário")).toBeInTheDocument();
    expect(mock.callsTo("POST", /\/hint$/)).toHaveLength(0);
    expect(mock.callsTo("POST", /\/reveal$/)).toHaveLength(0);
    expect(screen.queryByText(/Compra histórica/)).not.toBeInTheDocument();
  });

  it("modo sem pistas cria tentativa TRANSFER e não oferece pistas ou glossário", async () => {
    mock.on("POST", /^\/api\/v1\/learning-attempts$/, () => json(201, attempt({ mode: "TRANSFER" })));
    render(<StudyPanel decisionId={DECISION} />);
    fireEvent.click(screen.getByLabelText(/Sem pistas/));
    expect(screen.queryByText("Glossário")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Equilibrado" }));
    await screen.findByText("Thornmail");
    expect(mock.callsTo("POST", /^\/api\/v1\/learning-attempts$/)[0].body).toMatchObject({ mode: "TRANSFER" });
    expect(screen.getByText(/Sem pistas\. Todos são plausíveis/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Pista/ })).toBeNull();
    expect(screen.queryByText("Glossário")).not.toBeInTheDocument();
  });

  describe("desafio em etapas (06/12/2026)", () => {
    const graded = (selected: number | null, grade: string) => attempt({
      status: "ANSWERED",
      selectedItemId: selected,
      skipped: selected === null,
      verdict: { grade, bestItemId: 3075 },
      options: [
        { itemId: 3075, name: "Thornmail", grade: "BEST", share: 0.19, why: "70 de Armadura e 350 de Vida" },
        { itemId: 3031, name: "Infinity Edge", grade: "WEAK", share: 0.06, why: null },
      ],
    });

    it("mini abas montam o desafio do objetivo, travam durante a escolha e não há chat", async () => {
      mock.on("POST", /^\/api\/v1\/learning-attempts$/, () => json(201, attempt()));
      const { container } = render(<StudyPanel decisionId={DECISION} />);
      expect(screen.queryByRole("textbox", { name: /objetivo/i })).toBeNull();
      expect(screen.getByText("Escolha um objetivo para montar o desafio.")).toBeInTheDocument();
      expect(screen.getByRole("list", { name: "Etapas do desafio" }).querySelector("[aria-current='step']")).toHaveTextContent("Objetivo");
      fireEvent.click(screen.getByRole("button", { name: "Sobrevivência" }));
      expect(await screen.findByText("Qual item serve melhor a sobrevivência nesta partida?")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Sobrevivência" })).toHaveAttribute("aria-pressed", "true");
      expect(screen.getByRole("button", { name: "Dano" })).toBeDisabled();
      expect(screen.getByRole("list", { name: "Etapas do desafio" }).querySelector("[aria-current='step']")).toHaveTextContent("Escolha");
      // Antes de responder, nenhum selo de nota nem chance.
      expect(container.querySelector(".practice-choice__result")).toBeNull();
      expect(screen.queryByText("Melhor")).toBeNull();
    });

    it("refazer uma decisão já respondida não promete XP: o veredito diz que é treino", async () => {
      mock.on("POST", /^\/api\/v1\/learning-attempts$/, () => json(201, attempt()));
      mock.on("POST", /\/answer$/, () => {
        const repeated = graded(3075, "BEST");
        return json(200, { ...repeated, verdict: { ...repeated.verdict, repeat: true } });
      });
      render(<StudyPanel decisionId={DECISION} />);
      fireEvent.click(screen.getByRole("button", { name: "Sobrevivência" }));
      fireEvent.click(await screen.findByLabelText("Thornmail"));
      fireEvent.click(screen.getByRole("button", { name: "Confirmar escolha" }));
      await screen.findByRole("heading", { name: "Melhor escolha!" });
      expect(screen.getByText("Sem XP novo")).toBeInTheDocument();
      expect(screen.getByText(/Você já tinha respondido esta decisão/)).toBeInTheDocument();
      expect(screen.queryByText("+20 XP por estudar")).not.toBeInTheDocument();
      expect(screen.queryByText("+15 XP pela melhor escolha")).not.toBeInTheDocument();
    });

    it("veredito da melhor escolha: selo, porquê em atributos reais, XP e foco no veredito", async () => {
      mock.on("POST", /^\/api\/v1\/learning-attempts$/, () => json(201, attempt()));
      mock.on("POST", /\/answer$/, () => json(200, graded(3075, "BEST")));
      render(<StudyPanel decisionId={DECISION} />);
      fireEvent.click(screen.getByRole("button", { name: "Sobrevivência" }));
      fireEvent.click(await screen.findByLabelText("Thornmail"));
      fireEvent.click(screen.getByRole("button", { name: "Confirmar escolha" }));
      const heading = await screen.findByRole("heading", { name: "Melhor escolha!" });
      await waitFor(() => expect(heading).toHaveFocus());
      expect(screen.getByText(/Thornmail era o item que mais servia para sobrevivência nesta partida\. Ele traz 70 de Armadura e 350 de Vida\./)).toBeInTheDocument();
      expect(screen.getByText("+15 XP pela melhor escolha")).toBeInTheDocument();
      expect(screen.getByText("Sua escolha")).toBeInTheDocument();
      expect(screen.getByText("19% nesta partida")).toBeInTheDocument();
      expect(screen.getByText("Serve menos aqui")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Continuar aprendendo" })).toBeInTheDocument();
    });

    it("resposta boa mais comum que a melhor: o porquê vem dos atributos, sem contradizer o veredito", async () => {
      mock.on("POST", /^\/api\/v1\/learning-attempts$/, () => json(201, attempt()));
      mock.on("POST", /\/answer$/, () => json(200, attempt({
        status: "ANSWERED",
        selectedItemId: 3031,
        verdict: { grade: "GOOD", bestItemId: 3075 },
        options: [
          { itemId: 3075, name: "Semblante Espiritual", grade: "BEST", share: 0.16, why: "50 de Resistência Mágica e 400 de Vida" },
          { itemId: 3031, name: "Hexoplaca Experimental", grade: "GOOD", share: 0.19, why: "450 de Vida" },
        ],
      })));
      render(<StudyPanel decisionId={DECISION} />);
      fireEvent.click(screen.getByRole("button", { name: "Sobrevivência" }));
      fireEvent.click(await screen.findByLabelText("Infinity Edge"));
      fireEvent.click(screen.getByRole("button", { name: "Confirmar escolha" }));
      expect(await screen.findByRole("heading", { name: "Boa escolha, mas havia uma melhor" })).toBeInTheDocument();
      expect(screen.getByText(/Hexoplaca Experimental é mais comum em partidas parecidas \(19%\), mas Semblante Espiritual traz 50 de Resistência Mágica e 400 de Vida, contra 450 de Vida\./)).toBeInTheDocument();
      expect(screen.queryByText(/aparece em 19%/)).toBeNull();
    });

    it("escolha que serve menos: compara as chances e mostra a melhor; outra aba começa um desafio novo", async () => {
      let created = 0;
      mock.on("POST", /^\/api\/v1\/learning-attempts$/, () => json(201, attempt({ attemptId: created++ === 0 ? ATTEMPT : "44444444-4444-4444-8444-444444444444", objective: { priority: created === 1 ? "SURVIVAL" : "DAMAGE" } })));
      mock.on("POST", /\/answer$/, () => json(200, graded(3031, "WEAK")));
      render(<StudyPanel decisionId={DECISION} />);
      fireEvent.click(screen.getByRole("button", { name: "Sobrevivência" }));
      fireEvent.click(await screen.findByLabelText("Infinity Edge"));
      fireEvent.click(screen.getByRole("button", { name: "Confirmar escolha" }));
      expect(await screen.findByRole("heading", { name: "Serve ao objetivo, mas pesa menos aqui" })).toBeInTheDocument();
      expect(screen.getByText(/Infinity Edge aparece em 6% das partidas parecidas; Thornmail, em 19%\./)).toBeInTheDocument();
      expect(screen.queryByText("+15 XP pela melhor escolha")).toBeNull();
      const damage = screen.getByRole("button", { name: "Dano" });
      expect(damage).toBeEnabled();
      fireEvent.click(damage);
      expect(await screen.findByText("Qual item serve melhor a dano nesta partida?")).toBeInTheDocument();
      expect(mock.callsTo("POST", /^\/api\/v1\/learning-attempts$/)[1].body).toMatchObject({ objective: { priority: "DAMAGE" } });
      expect(screen.queryByRole("heading", { name: /pesa menos/ })).toBeNull();
    });
  });
});
