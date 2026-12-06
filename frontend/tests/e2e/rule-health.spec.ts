import { expect, test, type Page } from "@playwright/test";
import {
  DECISION_1,
  decisionState,
  decisionSummary,
  matchDetail,
  mockApi,
  ok,
} from "./support/mock-api";

const MATCH_ID = "BR1_3120345678";

test.describe("saúde das regras herdadas", () => {
  async function openDecision(page: Page, health: "SUSPENDED" | "UNVERIFIED", retainedReject = false, mainAccept = false) {
    const calls = await mockApi(page, {
      "GET /api/v1/matches/:id": () => ok(matchDetail({ matchId: MATCH_ID, patch: "16.20" })),
      "GET /api/v1/matches/:id/decisions": () =>
        ok({
          items: [decisionSummary({ eligible: true, reconstructionRulesHealth: health,
            ...(mainAccept ? { reconstructionRulesMainVerdict: "ACCEPT" } : {}) })],
          nextCursor: null,
        }),
      "GET /api/v1/decisions/:id": () =>
        ok(
          decisionState({
            matchId: MATCH_ID,
            versions: {
              ...decisionState().versions,
              reconstructionRules: "INHERITED",
              reconstructionRulesPatch: "16.19",
              reconstructionRulesHealth: health,
              reconstructionRulesCleanParticipants: health === "SUSPENDED" ? 35 : 0,
              reconstructionRulesFailures: health === "SUSPENDED" ? 8 : 0,
              reconstructionRulesVerdict: health === "SUSPENDED" && !retainedReject ? "REJECT" : "NO_SAMPLE",
              ...(mainAccept ? { reconstructionRulesMainVerdict: "ACCEPT" } : {}),
            },
          }),
        ),
    });
    await page.goto(`/matches/${MATCH_ID}?participant=1&aba=compras`);
    const blockedLink = page.getByRole("link", { name: /Decisão em 7:52/ });
    await expect(blockedLink).toBeVisible();
    await blockedLink.focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(new RegExp(`/decisions/${DECISION_1}`));
    return calls;
  }

  /** A decisão abre no desafio; quem só quer consultar pula para a análise. */
  async function skipToAnalysis(page: Page) {
    await page.getByRole("link", { name: "Pular para a análise" }).click();
    await expect(page).toHaveURL(/mode=analysis/);
  }

  test("REJECT bloqueia o estudo sem ocultar o contexto, acessível pelo teclado", async ({ page }) => {
    const calls = await openDecision(page, "SUSPENDED");
    // Uma linha curta visível; os números ficam recolhidos e abrem pelo teclado.
    const notice = page.locator("details.decision-inherited");
    await expect(notice.locator("summary")).toHaveText(/Análise bloqueada: as regras de itens herdadas do patch 16\.19 não conferem/);
    await expect(page.getByText(/8 divergências em 35 participantes limpos/)).toBeHidden();
    await notice.locator("summary").focus();
    await page.keyboard.press("Enter");
    await expect(page.getByText(/8 divergências em 35 participantes limpos/)).toBeVisible();
    await expect(page.getByRole("heading", { name: "Inventário antes da decisão" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Desafio desta decisão" })).toHaveCount(0);
    expect(calls.count("POST /api/v1/learning-attempts")).toBe(0);
    expect(calls.count("POST /api/v1/analyses")).toBe(0);
  });

  test("NO_SAMPLE atual mantém a suspensão anterior e explica que falta recontar", async ({ page }) => {
    const calls = await openDecision(page, "SUSPENDED", true);
    await expect(page.getByText(/Análise bloqueada: as regras de itens do patch 16\.19 precisam ser recontadas/)).toBeVisible();
    await page.locator("details.decision-inherited summary").click();
    await expect(page.getByText(/amostra atual foi invalidada e precisa de recontagem/)).toBeVisible();
    await expect(page.getByRole("heading", { name: "Desafio desta decisão" })).toHaveCount(0);
    expect(calls.count("POST /api/v1/learning-attempts")).toBe(0);
    expect(calls.count("POST /api/v1/analyses")).toBe(0);
  });

  test("suspensa só fora dos itens principais: aviso de uma linha e análise disponível", async ({ page }) => {
    const calls = await openDecision(page, "SUSPENDED", false, true);
    await skipToAnalysis(page);
    const notice = page.getByTestId("rules-main-items-confirmed");
    await expect(notice.locator("summary")).toHaveText("Regras de itens herdadas do patch 16.19, conferidas nos itens principais.");
    await expect(notice).not.toHaveAttribute("open");
    await expect(page.getByRole("heading", { name: "Análise da decisão" })).toBeVisible();
    await expect.poll(() => calls.count("POST /api/v1/analyses")).toBe(1);
    await notice.locator("summary").click();
    await expect(notice.getByText(/8 divergências em 35 participantes limpos/)).toBeVisible();
  });

  test("NO_SAMPLE com itens principais conferidos não diz bloqueada e mantém a análise", async ({ page }) => {
    const calls = await openDecision(page, "SUSPENDED", true, true);
    await skipToAnalysis(page);
    const notice = page.getByTestId("rules-main-items-confirmed");
    await expect(notice.locator("summary")).toHaveText("Regras de itens herdadas do patch 16.19, conferidas nos itens principais.");
    await expect(page.getByText(/Análise bloqueada/)).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Análise da decisão" })).toBeVisible();
    await expect.poll(() => calls.count("POST /api/v1/analyses")).toBe(1);
    await notice.locator("summary").click();
    await expect(notice.getByText(/precisa de recontagem/)).toBeVisible();
  });

  test("UNVERIFIED mantém o fluxo disponível em viewport móvel sem rolagem horizontal", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    const calls = await openDecision(page, "UNVERIFIED");
    await expect(page.getByText(/Ainda sem amostra para conferir/)).toBeVisible();
    // Abre no desafio; a análise continua disponível pelo atalho.
    await expect(page.getByRole("heading", { name: "Desafio desta decisão" })).toBeVisible();
    await skipToAnalysis(page);
    await expect(page.getByRole("heading", { name: "Análise da decisão" })).toBeVisible();
    await expect.poll(() => calls.count("POST /api/v1/analyses")).toBe(1);
    await page.getByRole("button", { name: "Praticar decisão" }).click();
    await expect(page.getByRole("heading", { name: "Desafio desta decisão" })).toBeVisible();
    await page.getByRole("button", { name: "Equilibrado", exact: true }).click();
    await expect.poll(() => calls.count("POST /api/v1/learning-attempts")).toBe(1);
    const widths = await page.evaluate(() => ({
      viewport: document.documentElement.clientWidth,
      document: document.documentElement.scrollWidth,
    }));
    expect(widths.document).toBeLessThanOrEqual(widths.viewport);
  });
});
