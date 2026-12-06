import { expect, test } from "@playwright/test";
import { DECISION_1, mockApi } from "./support/mock-api";

for (const width of [1280, 360]) {
  test(`glossário em ${width}px: teclado, estudo e prática sem ajuda`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const api = await mockApi(page);
    await page.goto(`/decisions/${DECISION_1}`);
    const glossary = page.locator("details.glossary");
    const summary = glossary.locator("summary");
    await expect(summary).toBeVisible();
    await expect(glossary).not.toHaveAttribute("open");
    await summary.focus();
    await page.keyboard.press("Enter");
    await expect(glossary).toHaveAttribute("open", "");
    await expect(glossary.getByText("Item principal", { exact: true })).toBeVisible();
    await expect(glossary.getByText("Faltam X de ouro", { exact: true })).toBeVisible();
    await expect(glossary.getByText(/Muda a ordem das opções, não o preço/)).toBeVisible();
    expect(await summary.evaluate((element) => element.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);
    await page.screenshot({ path: `../.private/validation/sprint-3/CC-305/glossario-${width}.png`, fullPage: true });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.keyboard.press("Space");
    await expect(glossary).not.toHaveAttribute("open");
    await page.getByLabel(/Sem pistas/).check();
    await expect(summary).toHaveCount(0);
    await page.getByLabel(/Sem pistas/).uncheck();
    await expect(summary).toBeVisible();
    await page.getByRole("button", { name: "Equilibrado", exact: true }).click();
    await expect(page.getByText("Qual item você compraria neste momento?")).toBeVisible();
    await expect(summary).toBeVisible();
    await summary.click();
    expect(api.count("POST /api/v1/learning-attempts/:id/hint")).toBe(0);
    expect(api.count("POST /api/v1/learning-attempts/:id/reveal")).toBe(0);
    await page.getByRole("radio", { name: "Não sei" }).check();
    await page.getByRole("button", { name: "Confirmar escolha" }).click();
    await page.getByRole("button", { name: "Ver a análise completa" }).click();
    await expect(page.getByRole("heading", { name: "Comparação", exact: true })).toBeVisible();
    // Depois de revelar, os termos ficam no "Como ler", como na análise.
    await expect(summary).toHaveCount(0);
    await page.getByText("Como ler esta comparação").click();
    await expect(page.getByText("O que significa cada termo")).toBeVisible();
  });
}
