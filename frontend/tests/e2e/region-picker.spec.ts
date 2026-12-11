import { expect, test } from "@playwright/test";
import { mockApi } from "./support/mock-api";

/** Seletor de servidor da busca (10/12/2026): abrir a lista não rola a página nem a vitrine
 * (antes, scrollIntoView empurrava a imagem e deixava uma faixa clara), a lista aparece inteira
 * fora do corte da vitrine e tudo volta ao lugar ao fechar. */
for (const width of [360, 1280]) {
  test(`seletor de servidor na vitrine em ${width}px não desloca a página`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await mockApi(page);
    await page.goto("/");
    const hero = page.locator(".home-hero");
    const bar = page.locator(".player-search--hero");
    await expect(bar).toBeVisible();
    const before = await page.evaluate(() => ({
      page: window.scrollY,
      hero: document.querySelector(".home-hero")?.scrollTop ?? 0,
    }));

    await bar.getByRole("button", { name: "Servidor: BR (Brasil)" }).click();
    const list = page.getByRole("listbox", { name: "Servidor" });
    await expect(list).toBeVisible();
    await expect(list).toBeFocused();
    const during = await page.evaluate(() => ({
      page: window.scrollY,
      hero: document.querySelector(".home-hero")?.scrollTop ?? 0,
    }));
    expect(during).toEqual(before);
    const barBox = (await bar.boundingBox())!;
    const listBox = (await list.boundingBox())!;
    // Abaixo da barra quando há espaço (ou acima, se faltar); nunca por cima dela e sempre na tela.
    const below = listBox.y >= barBox.y + barBox.height;
    const above = listBox.y + listBox.height <= barBox.y;
    expect(below || above).toBe(true);
    expect(below).toBe(true); // nesta altura de janela há espaço embaixo
    expect(listBox.x).toBeGreaterThanOrEqual(0);
    expect(listBox.x + listBox.width).toBeLessThanOrEqual(width);
    expect(listBox.y + listBox.height).toBeLessThanOrEqual(900);
    expect(await list.evaluate((el) => getComputedStyle(el).textAlign)).toBe("left");
    await page.screenshot({ path: `../.private/validation/busca/vitrine-aberta-${width}.png` });

    await page.keyboard.press("End");
    await page.keyboard.press("Escape");
    await expect(list).toHaveCount(0);
    const after = await page.evaluate(() => ({
      page: window.scrollY,
      hero: document.querySelector(".home-hero")?.scrollTop ?? 0,
    }));
    expect(after).toEqual(before);
    await expect(hero).toBeVisible();
  });
}
