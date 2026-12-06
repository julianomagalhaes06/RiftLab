import { expect, test, type Page } from "@playwright/test";
import { expectFocusVisible, tabTo } from "./support/focus";
import {
  DECISION_1,
  DECISION_2,
  decisionSummary,
  matchSummary,
  mockApi,
  ok,
  problem,
} from "./support/mock-api";

/**
 * Desafio de uma decisão (CC-504/505/506; desafio em etapas 06/12/2026), com API simulada:
 * mini abas de objetivo, escolha entre o melhor item e distratores, veredito, análise,
 * reflexão e assistente; 360 px, teclado e a jornada do conceito C. O objetivo por texto saiu
 * do desafio (fica no assistente, depois de revelar; o interpretador tem testes próprios). O
 * fluxo contra a stack real fica em real-stack.spec.ts.
 */
const evidence = "../.private/validation/sprint-5/CC-506";
const decisionUrl = `/decisions/${DECISION_1}`;

/** Registra e bloqueia qualquer requisição para fora da máquina (demo sem rede externa). */
async function blockExternal(page: Page): Promise<string[]> {
  const external: string[] = [];
  await page.route("**/*", (route) => {
    const host = new URL(route.request().url()).hostname;
    if (host === "127.0.0.1" || host === "localhost") {
      return route.fallback();
    }
    external.push(route.request().url());
    return route.abort();
  });
  return external;
}

async function noHorizontalScroll(page: Page) {
  const widths = await page.evaluate(() => ({
    document: document.documentElement.scrollWidth,
    viewport: document.documentElement.clientWidth,
  }));
  expect(widths.document).toBeLessThanOrEqual(widths.viewport);
}

test("desafio: objetivo → escolha → veredito → análise → reflexão → assistente, sem rede externa", async ({ page }) => {
  const external = await blockExternal(page);
  const api = await mockApi(page);
  await page.goto(decisionUrl);
  await expect(page.getByRole("heading", { name: "Desafio desta decisão" })).toBeVisible();
  // Sem chat no desafio: o objetivo é uma mini aba.
  await expect(page.getByRole("textbox", { name: /descreva em uma frase/ })).toHaveCount(0);

  await page.getByRole("button", { name: "Sobrevivência", exact: true }).click();
  await expect(page.getByText("Qual item serve melhor a sobrevivência nesta partida?")).toBeFocused();
  await expect(page.locator("body")).not.toContainText(/Faltam \d+ de ouro|histórico|nesta partida ·/);
  await page.getByRole("button", { name: "Pista: observar ameaças" }).click();
  // Pista visual: retratos (ou inicial) com nome, divisão do dano e traços em chips.
  await expect(page.getByRole("list", { name: "Campeões inimigos" }).getByText("Campeão Sintético A")).toBeVisible();
  await expect(page.getByText("Mágico 30%")).toBeVisible();
  await expect(page.getByText("Físico 70%")).toBeVisible();
  await expect(page.getByRole("list", { name: "Traços do time inimigo" })).toContainText("1 tanque");
  await page.getByRole("radio", { name: "Item Composto Sintético" }).check();
  // O porquê aparece depois da escolha, dizendo para que serve.
  await page.getByRole("textbox", { name: /Por que Item Composto Sintético\?/ }).fill("time inimigo físico");
  await page.locator(".practice-challenge").screenshot({ path: `${evidence}/desafio-cartoes-1280.png`, animations: "disabled" });
  await page.screenshot({ path: `${evidence}/desafio-escolha-1280.png`, fullPage: true, animations: "disabled" });
  await page.getByRole("button", { name: "Confirmar escolha" }).click();

  // Veredito antes da análise: a melhor escolha, o porquê e o XP.
  await expect(page.getByRole("heading", { name: "Melhor escolha!" })).toBeFocused();
  await expect(page.getByText(/Ele traz 70 de Armadura e 350 de Vida/)).toBeVisible();
  await expect(page.getByText("+15 XP pela melhor escolha")).toBeVisible();
  await expect(page.getByText("Sua escolha", { exact: true })).toBeVisible();
  await page.screenshot({ path: `${evidence}/desafio-veredito-1280.png`, fullPage: true });
  await page.getByRole("button", { name: "Ver a análise completa" }).click();
  await expect(page.getByRole("heading", { name: "Comparação" })).toBeFocused();
  await expect(page.getByText("Objetivo: Sobrevivência", { exact: true })).toBeVisible();
  await expect(page.locator(".comparison-list .tag-chosen")).toBeVisible();
  await expect(page.getByText(/comprado na partida/)).toBeVisible();
  await expect(page.getByText(/não é um gabarito/)).toBeVisible();
  await page.screenshot({ path: `${evidence}/comparacao-1280.png`, fullPage: true });

  // Continue aprendendo: uma atividade por vez, em abas; a reflexão vem primeiro.
  const hub = page.locator(".learn-hub");
  await expect(page.getByRole("tab", { name: /Refletir/ })).toHaveAttribute("aria-selected", "true");
  await page.getByRole("button", { name: "Com menos ouro, eu…" }).click();
  await expect(page.getByLabel(/O que mudaria na sua escolha/)).toBeFocused();
  await hub.screenshot({ path: `${evidence}/aprender-reflexao-1280.png`, animations: "disabled" });
  await page.getByLabel(/O que mudaria na sua escolha/).fill("Com mais magos eu iria de resistência mágica");
  await page.getByRole("button", { name: "Registrar reflexão" }).click();
  await expect(page.getByText(/Sua reflexão registrada/)).toBeFocused();
  await expect(page.getByRole("tab", { name: /Refletir/ })).toContainText("Feita");
  await page.getByRole("tab", { name: /E se o ouro fosse outro\?/ }).click();
  await page.getByRole("group", { name: /Atalhos/ }).getByRole("button").first().click();
  await page.getByRole("button", { name: "Simular cenário" }).click();
  await expect(page.getByText(/^Cenário com \d+ de ouro$/)).toBeVisible();
  await hub.screenshot({ path: `${evidence}/aprender-cenario-1280.png`, animations: "disabled" });

  // Downloads crus saíram da decisão (05/12/2026); o relatório segue na API (real-stack cobre).
  await expect(page.getByRole("link", { name: /Baixar (HTML|JSON)/ })).toHaveCount(0);
  // O assistente acompanha a rolagem: continua na tela no fim da página.
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await page.getByRole("button", { name: "Abrir assistente" }).click();
  const assistant = page.getByRole("dialog", { name: "Assistente" });
  await expect(assistant.getByLabel("Mensagem para o assistente")).toBeFocused();
  await page.screenshot({ path: `${evidence}/assistente-1280.png` });
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Abrir assistente" })).toBeFocused();

  expect(api.count("POST /api/v1/objectives/interpret")).toBe(0);
  expect(external).toEqual([]);
});

test("erro ao revelar: mensagem acessível e nova tentativa", async ({ page }) => {
  let reveals = 0;
  await mockApi(page, {
    "POST /api/v1/learning-attempts/:id/reveal": () => {
      reveals += 1;
      return problem(503, "SERVICE_UNAVAILABLE");
    },
  });
  await page.goto(decisionUrl);
  await page.getByRole("button", { name: "Equilibrado", exact: true }).click();
  await page.getByRole("radio", { name: "Não sei" }).check();
  await page.getByRole("button", { name: "Confirmar escolha" }).click();
  await expect(page.getByRole("heading", { name: "Sem resposta desta vez" })).toBeVisible();
  await page.getByRole("button", { name: "Ver a análise completa" }).click();
  const alert = page.getByRole("alert");
  await expect(alert).toBeVisible();
  await expect(alert).not.toContainText("detalhe-do-servidor-que-nao-pode-aparecer");
  await expect(page.getByRole("button", { name: "Ver a análise completa" })).toBeEnabled();
  expect(reveals).toBe(1);
});

test("360 px: desafio, veredito, análise e assistente sem rolagem horizontal", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await mockApi(page);
  await page.goto(decisionUrl);
  await noHorizontalScroll(page);
  await page.getByRole("button", { name: "Sobrevivência", exact: true }).click();
  await page.getByRole("button", { name: "Pista: custo e atributos" }).click();
  await expect(page.getByText(/faltam 150 de ouro/)).toBeVisible();
  await expect(page.getByRole("list", { name: "Atributos" }).first()).toContainText("40 Armadura");
  await noHorizontalScroll(page);
  await page.locator(".practice-hints").screenshot({ path: `${evidence}/desafio-pistas-360.png`, animations: "disabled" });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.locator(".practice-hints").screenshot({ path: `${evidence}/desafio-pistas-1280.png`, animations: "disabled" });
  await page.setViewportSize({ width: 360, height: 780 });
  await page.getByRole("radio", { name: "Terceiro Composto Sintético" }).check();
  await expect(page.getByRole("textbox", { name: /Por que Terceiro Composto Sintético\?/ })).toBeVisible();
  await noHorizontalScroll(page);
  await page.screenshot({ path: `${evidence}/desafio-escolha-360.png`, fullPage: true, animations: "disabled" });
  await page.getByRole("radio", { name: "Terceiro Composto Sintético" }).check();
  await page.getByRole("button", { name: "Confirmar escolha" }).click();
  await expect(page.getByRole("heading", { name: "Serve ao objetivo, mas pesa menos aqui" })).toBeVisible();
  await expect(page.getByText(/Terceiro Composto Sintético aparece em 6% das partidas parecidas; Item Composto Sintético, em 19%\./)).toBeVisible();
  await noHorizontalScroll(page);
  await page.screenshot({ path: `${evidence}/desafio-veredito-360.png`, fullPage: true });
  await page.getByRole("button", { name: "Ver a análise completa" }).click();
  await expect(page.getByRole("heading", { name: "Comparação" })).toBeVisible();
  await noHorizontalScroll(page);
  await page.locator(".learn-hub").screenshot({ path: `${evidence}/aprender-reflexao-360.png`, animations: "disabled" });
  await page.getByRole("tab", { name: /E se o ouro fosse outro\?/ }).click();
  await page.getByRole("group", { name: /Atalhos/ }).getByRole("button").first().click();
  await page.getByRole("button", { name: "Simular cenário" }).click();
  await expect(page.getByText(/^Cenário com \d+ de ouro$/)).toBeVisible();
  await noHorizontalScroll(page);
  await page.locator(".learn-hub").screenshot({ path: `${evidence}/aprender-cenario-360.png`, animations: "disabled" });

  // O objetivo por texto fica no assistente, depois de revelar.
  await page.getByRole("button", { name: "Abrir assistente" }).click();
  const assistant = page.getByRole("dialog", { name: "Assistente" });
  await assistant.getByLabel("Mensagem para o assistente").fill("prefiro aguentar o burst do que bater mais");
  await assistant.getByRole("button", { name: "Enviar" }).click();
  await assistant.getByRole("button", { name: "Usar este objetivo" }).click();
  await expect(assistant.getByText(/Com o objetivo Sobrevivência, a ordem seria: 1\./)).toBeVisible();
  const panel = await assistant.boundingBox();
  expect(panel && panel.x >= 0 && panel.x + panel.width <= 360).toBe(true);
  await noHorizontalScroll(page);
  await page.screenshot({ path: `${evidence}/assistente-360.png` });
  // O botão clicado sumiu e o foco voltou à caixa de texto; Esc fecha e devolve à bolinha.
  await expect(assistant.getByLabel("Mensagem para o assistente")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(assistant).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Abrir assistente" })).toBeFocused();
});

test("teclado: objetivo → escolher → confirmar → veredito → análise, com foco visível em cada passo", async ({ page }) => {
  await mockApi(page);
  await page.goto(decisionUrl);
  await expect(page.getByRole("heading", { name: "Desafio desta decisão" })).toBeVisible();

  await tabTo(page, "Sobrevivência");
  await expectFocusVisible(page);
  await page.keyboard.press("Enter");
  await expect(page.getByText("Qual item serve melhor a sobrevivência nesta partida?")).toBeFocused();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Space");
  await expect(page.getByRole("radio", { name: "Item Composto Sintético" })).toBeChecked();
  await expectFocusVisible(page);
  await tabTo(page, "Confirmar escolha");
  await expectFocusVisible(page);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Melhor escolha!" })).toBeFocused();
  await tabTo(page, "Ver a análise completa");
  await expectFocusVisible(page);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Comparação" })).toBeFocused();
  await tabTo(page, /^Como ler esta comparação$/);
  await expectFocusVisible(page);
});

for (const width of [1280, 360]) {
  test(`conceito C em ${width}px: Painel → Histórico → Contexto → Desafio → Análise → Sem pistas`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: width < 700 ? 780 : 900 });
    const api = await mockApi(page, {
      "GET /api/v1/matches": () => ok({ items: [matchSummary()], nextCursor: null }),
      "GET /api/v1/matches/:id/decisions": () =>
        ok({
          items: [decisionSummary(), decisionSummary({ decisionId: DECISION_2, timestampMs: 900_000, mainItemOrdinal: 2 })],
          nextCursor: null,
        }),
    });
    await page.goto("/painel");
    const nav = page.getByRole("navigation", { name: "Áreas principais" });
    await nav.getByRole("link", { name: /Histórico/ }).click();
    await expect(page.getByRole("heading", { name: "Partidas para estudar" })).toBeVisible();
    await page.getByRole("button", { name: "DEMO", exact: true }).click();
    await page.getByRole("link", { name: "Contexto da partida DEMO-0008" }).click();
    await expect(page.getByRole("heading", { name: /^Partida DEMO-0008/ })).toBeVisible();
    await page.getByRole("link", { name: /^Participante 1 —/ }).click();
    await page.getByRole("tab", { name: "Compras" }).click();
    await page.getByRole("link", { name: "Decisão em 7:52" }).click();
    // A decisão abre direto no desafio.
    await expect(page.getByRole("button", { name: "Praticar decisão", exact: true })).toHaveAttribute("aria-pressed", "true");

    await page.getByRole("button", { name: "Sobrevivência", exact: true }).click();
    await page.getByRole("radio", { name: "Item Composto Sintético" }).check();
    await page.getByRole("button", { name: "Confirmar escolha" }).click();
    await page.getByRole("button", { name: "Ver a análise completa" }).click();
    await expect(page.getByText("Objetivo: Sobrevivência", { exact: true })).toBeVisible();
    await noHorizontalScroll(page);
    await page.screenshot({ path: `${evidence}/jornada-comparacao-${width}.png`, fullPage: true });

    // Sem pistas numa decisão diferente
    await page.goBack();
    await page.getByRole("link", { name: "Decisão em 15:00" }).click();
    await page.getByLabel(/Sem pistas/).check();
    await page.getByRole("button", { name: "Equilibrado", exact: true }).click();
    await expect(page.getByText(/Sem pistas\. Todos são plausíveis/)).toBeVisible();
    await expect(page.getByRole("button", { name: /^Pista/ })).toHaveCount(0);
    await page.getByRole("radio", { name: "Outro Composto Sintético" }).check();
    await page.getByRole("button", { name: "Confirmar escolha" }).click();
    await expect(page.getByRole("heading", { name: "Boa escolha, mas havia uma melhor" })).toBeVisible();
    await page.getByRole("button", { name: "Ver a análise completa" }).click();
    await expect(page.getByRole("heading", { name: "Comparação" })).toBeVisible();
    await noHorizontalScroll(page);
    await page.screenshot({ path: `${evidence}/jornada-transferencia-${width}.png`, fullPage: true });

    expect(api.count("POST /api/v1/objectives/interpret")).toBe(0);
  });
}
