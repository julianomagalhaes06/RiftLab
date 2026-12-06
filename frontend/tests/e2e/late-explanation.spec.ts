import { expect, test, type Page } from "@playwright/test";
import { ANALYSIS_ID, DECISION_1, comparison, mockApi, ok } from "./support/mock-api";

/**
 * A resposta do modelo ("Por que esta recomendação?") chega depois dos cartões. Ela não pode
 * empurrar a página ao chegar nem sumir e voltar ao trocar de objetivo (06/12/2026).
 */

function lateAnalysis(objective: Record<string, unknown>, n: number) {
  const base = comparison(objective);
  return {
    ...base,
    analysisId: n === 0 ? ANALYSIS_ID : `a7a10000-0000-4000-8000-00000000000${n + 1}`,
    late: { ordinal: 3, gatePassed: true, sourcePatch: "16.23", championSupport: 412, claimStrong: false,
      defaultItemId: 200001, plausibleCandidates: 8, version: "late_v3" },
    candidates: base.candidates.map((candidate, index) => ({
      ...candidate, probability: 0.19 - index * 0.02, baseProbability: 0.2 - index * 0.05,
    })),
  };
}

const explanation = (analysisId: string) => ({
  analysisId, provider: "LOCAL_MODEL", status: "SELECTED", version: "v3",
  facts: [
    { id: "t1", kind: "TRIGGER", title: "Ouro", text: "Seu time está 5493 de ouro atrás." },
    { id: "t2", kind: "TRIGGER", title: "Mortes", text: "1 das suas mortes foram para dano mágico." },
    { id: "c1", kind: "CASE", title: "Partidas parecidas", text: "190 partidas",
      breakdown: { sample: 190, scope: "champion", situation: "inimigos com cura, time atrás no ouro",
        items: [
          { itemId: 200001, name: "Item Composto Sintético", share: 0.12 },
          { itemId: 200002, name: "Outro Composto Sintético", share: 0.09 },
          { itemId: 200003, name: "Terceiro Composto Sintético", share: 0.06 },
        ] } },
    { id: "k1", kind: "CARD", title: "Dica", text: "Vida aumenta o dano necessário para abater você." },
  ],
  sentences: [
    { text: "Seu time está 5493 de ouro atrás.", sources: ["t1"], grade: null },
    { text: "1 das suas mortes foram para dano mágico.", sources: ["t2"], grade: null },
    { text: "Em 190 partidas parecidas.", sources: ["c1"], grade: null },
    { text: "Vida aumenta o dano necessário para abater você.", sources: ["k1"], grade: null },
  ],
});

async function openLateDecision(page: Page) {
  let n = 0;
  await mockApi(page, {
    "POST /api/v1/analyses": ({ body }) =>
      ok(lateAnalysis((body as { objective: Record<string, unknown> }).objective, n++), 201),
  });
  await page.route("**/api/v1/analyses/*/explanation", async (route) => {
    const id = route.request().url().split("/analyses/")[1].split("/")[0];
    await new Promise((resolve) => setTimeout(resolve, 1200));
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(explanation(id)) });
  });
  await page.goto(`/decisions/${DECISION_1}?mode=analysis`);
  await expect(page.getByRole("heading", { name: "Comparação", exact: true })).toBeVisible();
}

const whyHeight = (page: Page) =>
  page.locator(".late-why").evaluate((el) => Math.round(el.getBoundingClientRect().height));

for (const width of [1280, 360]) {
  test(`explicação do modelo entra no lugar reservado em ${width}px, sem sumir ao trocar o objetivo`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await openLateDecision(page);
    await expect(page.locator(".late-why__block--skeleton")).toHaveCount(3);
    const reserved = await whyHeight(page);
    await expect(page.getByText("O que pesou nesta partida")).toBeVisible();
    await expect(page.locator(".late-why__block--skeleton")).toHaveCount(0);
    const final = await whyHeight(page);
    // O esqueleto guarda quase toda a altura: antes, a seção crescia de ~70 px para a altura final.
    expect(Math.abs(final - reserved)).toBeLessThanOrEqual(width < 600 ? 80 : 30);
    // Blocos entram com a animação de subida.
    expect(await page.locator(".late-why__block").first().evaluate((el) => getComputedStyle(el).animationName)).toBe("late-why-in");

    // Troca de objetivo: a explicação anterior fica até a nova chegar (nada de voltar ao esqueleto).
    await page.getByRole("button", { name: "Abrir assistente" }).click();
    await page.getByRole("button", { name: "Dano", exact: true }).click();
    await page.keyboard.press("Escape");
    const heights = await page.evaluate(async () => {
      const out: number[] = [];
      for (let i = 0; i < 40; i++) {
        const why = document.querySelector(".late-why");
        out.push(why ? Math.round(why.getBoundingClientRect().height) : 0);
        if (document.querySelector(".late-why__block--skeleton")) out.push(-1);
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      return out;
    });
    expect(heights).not.toContain(-1);
    expect(Math.min(...heights)).toBeGreaterThanOrEqual(final - 10);
    await expect(page.locator(".late-why")).toHaveAttribute("aria-busy", "false");
  });
}

test("com movimento reduzido, a explicação aparece pronta, sem animação", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openLateDecision(page);
  await expect(page.getByText("O que pesou nesta partida")).toBeVisible();
  const animations = await page.evaluate(() => [
    getComputedStyle(document.querySelector(".late-why__grid > .late-why__block") as Element).animationName,
    getComputedStyle(document.querySelector(".share-bars__fill") as Element).animationName,
  ]);
  expect(animations).toEqual(["none", "none"]);
});
