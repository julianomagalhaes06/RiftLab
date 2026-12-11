import { expect, test } from "@playwright/test";
import { championBuilds } from "../../src/test/championBuilds";
import { mockApi, ok } from "./support/mock-api";

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGP4DwABAQEAG7buVgAAAABJRU5ErkJggg==", "base64");
const evidence = "../.private/validation/sprint-15/campeoes";

const kayle = (role: "TOP" | "MIDDLE") => championBuilds({
  championId: 10, role,
  build: {
    role, matches: role === "TOP" ? 140 : 30, skillsN: 132, skillOrders: [{ order: "E>Q>W", count: 69 }],
    steps: [{ ordinal: 1, itemId: 3115, name: "Nashor's Tooth", count: 103, n: 127, alternatives: [] }],
  },
});

function builds(url: URL) {
  const champion = url.searchParams.get("championId");
  const role = url.searchParams.get("role");
  if (champion === "10" || role === "TOP") return kayle(role === "MIDDLE" ? "MIDDLE" : "TOP");
  return championBuilds();
}

test("trocar de campeão e voltar: texto sem piscar, arte do escolhido e fade em toda troca", async ({ page }) => {
  await page.route("https://ddragon.leagueoflegends.com/**", (route) => route.fulfill({ contentType: "image/png", body: PNG }));
  await mockApi(page, { "GET /api/v1/champions/builds": ({ url }) => ok(builds(url)) });
  await page.goto("/campeoes");
  const art = page.locator(".champion-overview__art");
  await expect(art.last()).toHaveAttribute("data-state", "ready");
  const picker = page.getByRole("navigation", { name: "Escolha o campeão" });
  // Ida, volta (arte já em cache) e ida de novo: o fade da arte não pode depender do cache.
  for (const [name, file] of [["Kayle", "Kayle_0.jpg"], ["Ashe", "Ashe_0.jpg"], ["Kayle", "Kayle_0.jpg"]]) {
    // Em cada quadro da troca: o texto do cabeçalho não cai (era o piscar) e a arte nova passa por
    // opacidades intermediárias (o fade rodou).
    const frames = page.evaluate(() => new Promise<{ lowestText: number; artFaded: boolean }>((done) => {
      const inner = document.querySelector(".champion-overview__inner")!;
      let lowestText = 1;
      let artFaded = false;
      const start = performance.now();
      const tick = () => {
        lowestText = Math.min(lowestText, Number(getComputedStyle(inner).opacity));
        const top = [...document.querySelectorAll(".champion-overview__art")].at(-1);
        const opacity = top ? Number(getComputedStyle(top).opacity) : 1;
        if (opacity > 0.05 && opacity < 0.95) artFaded = true;
        if (performance.now() - start < 900) requestAnimationFrame(tick); else done({ lowestText, artFaded });
      };
      requestAnimationFrame(tick);
    }));
    await picker.getByRole("button", { name, exact: true }).click();
    expect(await frames).toEqual({ lowestText: 1, artFaded: true });
    await expect(page.locator(".champion-overview h3 .champion__name")).toHaveText(name);
    await expect(art.last()).toHaveAttribute("src", new RegExp(`${file}$`));
    await expect(art.last()).toHaveAttribute("data-state", "ready");
  }
});

for (const width of [1440, 1280, 1000, 360]) {
  test(`campeões em ${width}px: rota, busca, teclado, sem rolagem lateral e imagens fora do ar`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.route("https://ddragon.leagueoflegends.com/**", (route) => route.abort());
    await mockApi(page, { "GET /api/v1/champions/builds": ({ url }) => ok(builds(url)) });
    await page.goto("/campeoes");
    const steps = page.getByRole("list", { name: "Build mais comum de Ashe" });
    await expect(steps.getByText("Infinity Edge")).toBeVisible();
    await expect(steps.getByText("64%")).toBeVisible();
    // Sem imagem, a moldura do item e o retrato ficam no lugar (sem salto) e o nome continua.
    await expect(page.locator(".build-step .item-slot").first()).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.screenshot({ path: `${evidence}/campeoes-${width}.png`, fullPage: true });
    const picker = page.getByRole("navigation", { name: "Escolha o campeão" });
    const kayleButton = picker.getByRole("button", { name: "Kayle", exact: true });
    await kayleButton.focus();
    await page.keyboard.press("Enter");
    await expect(kayleButton).toHaveAttribute("aria-pressed", "true");
    await expect(kayleButton).toBeFocused();
    await expect(page.getByText("Nashor's Tooth")).toBeVisible();
    await expect(page).toHaveURL(/\/campeoes\?champion=10$/);
    await picker.getByRole("button", { name: "Selva" }).click();
    await expect(page).toHaveURL(/\/campeoes\?role=JUNGLE$/);
    await expect(picker.getByRole("button", { name: "Lee Sin", exact: true })).toBeVisible();
    await expect(picker.getByRole("button", { name: "Ashe", exact: true })).toHaveCount(0);
    await page.goBack();
    await expect(page).toHaveURL(/\/campeoes\?champion=10$/);
    await expect(picker.getByRole("button", { name: "Todas" })).toHaveAttribute("aria-pressed", "true");
    await picker.getByRole("searchbox", { name: "Buscar campeão" }).fill("lee");
    await expect(picker.getByRole("button", { name: "Lee Sin", exact: true })).toBeVisible();
    await expect(picker.getByRole("button", { name: "Kayle", exact: true })).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.screenshot({ path: `${evidence}/campeoes-kayle-${width}.png`, fullPage: true });
  });
}
