import { expect, test, type Page } from "@playwright/test";
import { mockApi, ok } from "./support/mock-api";

/** Diário de reflexões (06/12/2026; reformulado em 13/12/2026): entradas, revisitar e padrões em 1440,
 * 1280 e 360 px, sem rede externa. */
const evidence = "../.private/validation/diario";
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a2ioAAAAASUVORK5CYII=", "base64");
const DECISION = "0f92d8d8-319c-4fa4-bca3-49157a1f9e00";

function champion(championId: number, name: string) {
  return { championId, name, dataDragonVersion: "16.19.1", imageFile: `${name.replace(/\W/g, "")}.png` };
}

function entry(n: number, overrides: Record<string, unknown> = {}) {
  return {
    attemptId: `11111111-1111-4111-8111-11111111111${n}`,
    decisionId: DECISION,
    matchId: "BR1_123",
    participantId: 3,
    createdAt: `2026-12-0${n}T15:00:00Z`,
    reflectedAt: `2026-12-0${n}T15:05:00Z`,
    timestampMs: 852_000 + n * 61_000,
    objective: n === 1 ? "SURVIVAL" : "DAMAGE",
    champion: champion(82, "Mordekaiser"),
    enemies: [champion(103, "Ahri"), champion(238, "Zed"), champion(99, "Lux"), champion(54, "Malphite"), champion(16, "Soraka")],
    selectedItemId: 3075,
    selectedName: "Armadura de Espinhos",
    skipped: false,
    grade: n === 1 ? "GOOD" : "BEST",
    bestItemId: n === 1 ? 3065 : 3075,
    bestName: n === 1 ? "Semblante Espiritual" : "Armadura de Espinhos",
    rationale: "Eles têm muito dano físico e o Zed vai me focar.",
    reflection: "Com mais magos do lado deles, eu iria de Semblante: a cura extra também ajuda contra a Soraka.",
    themes: [{ code: "MAGIC_DAMAGE", label: "Dano mágico" }, { code: "HEALING", label: "Cura" }],
    notes: n === 1 ? [
      { noteId: "n1", kind: "REVISIT", stance: "CHANGED", text: "Hoje eu iria direto de Semblante.", createdAt: "2026-12-05T12:00:00Z" },
    ] : [],
    revisit: { done: n === 1 ? 1 : 0, total: 3, dueAt: "2026-12-15T12:00:00Z" },
    ...overrides,
  };
}

const FACETS = {
  champions: [{ championId: 82, name: "Mordekaiser", count: 2 }],
  objectives: [{ value: "SURVIVAL", label: "Sobrevivência", count: 1 }, { value: "DAMAGE", label: "Dano", count: 1 }],
  grades: [{ value: "BEST", label: "Melhor", count: 1 }, { value: "GOOD", label: "Boa", count: 1 }],
  themes: [{ value: "MAGIC_DAMAGE", label: "Dano mágico", count: 2 }, { value: "HEALING", label: "Cura", count: 2 }],
};

const PATTERNS = {
  status: "READY", graded: 14, best: 7, needed: 10, minGroup: 5, rate: 0.5,
  groups: [
    { dimension: "THEME", key: "MAGIC_DAMAGE", label: "Dano mágico", count: 6, best: 1, rate: 0.167 },
    { dimension: "THEME", key: "LATE_GAME", label: "Fim de jogo", count: 5, best: 4, rate: 0.8 },
    { dimension: "OBJECTIVE", key: "SURVIVAL", label: "Sobrevivência", count: 8, best: 3, rate: 0.375 },
    { dimension: "OBJECTIVE", key: "DAMAGE", label: "Dano", count: 6, best: 4, rate: 0.667 },
    { dimension: "CHAMPION", key: "82", label: "Mordekaiser", count: 14, best: 7, rate: 0.5 },
  ],
  insights: [
    { kind: "WEAKER", dimension: "THEME", key: "MAGIC_DAMAGE", text: "Você acha a melhor opção menos vezes quando o time inimigo tem muito dano mágico: 1 de 6 (17%), contra 50% no geral." },
    { kind: "STRONGER", dimension: "THEME", key: "LATE_GAME", text: "Você acha a melhor opção mais vezes no fim de jogo (30 min ou mais): 4 de 5 (80%), contra 50% no geral." },
  ],
  months: [
    { month: "2026-07", count: 0, best: 0 }, { month: "2026-08", count: 0, best: 0 }, { month: "2026-09", count: 2, best: 0 },
    { month: "2026-10", count: 3, best: 1 }, { month: "2026-11", count: 5, best: 3 }, { month: "2026-12", count: 4, best: 3 },
  ],
};

async function setup(page: Page) {
  await page.route("https://ddragon.leagueoflegends.com/**", (route) =>
    /\.png$/.test(route.request().url()) ? route.fulfill({ contentType: "image/png", body: PNG }) : route.abort());
  const due = { items: [entry(2)], due: 1, nextDueAt: null };
  return mockApi(page, {
    "GET /api/v1/journal": () => ok({ items: [entry(1), entry(2)], total: 2, entries: 2, facets: FACETS }),
    "GET /api/v1/journal/revisit": () => ok(due),
    "GET /api/v1/journal/patterns": () => ok(PATTERNS),
    "POST /api/v1/journal/:id/revisit": () => {
      due.items = [];
      due.due = 0;
      return ok(entry(2, { revisit: { done: 1, total: 3, dueAt: "2026-12-16T12:00:00Z" } }));
    },
  });
}

async function noHorizontalScroll(page: Page) {
  const widths = await page.evaluate(() => ({ doc: document.documentElement.scrollWidth, view: document.documentElement.clientWidth }));
  expect(widths.doc).toBeLessThanOrEqual(widths.view);
}

for (const width of [1440, 1280, 360]) {
  test(`diário em ${width}px: entradas, revisitar e padrões`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 360 ? 780 : 900 });
    await setup(page);
    await page.goto("/diario");
    await expect(page.getByRole("heading", { name: "Diário", level: 2 })).toBeVisible();
    const first = page.getByRole("article", { name: /Mordekaiser aos 15:13/ });
    await expect(first).toBeVisible();
    await expect(first.getByText("Antes · seu porquê")).toBeVisible();
    await expect(first.getByText(/Revisita em 05\/12\/2026 · mudei de ideia/)).toBeVisible();
    await expect(page.getByRole("tab", { name: /Revisitar/ })).toContainText("1");
    // O ícone do item ocupa a própria caixa inteira, sem sobra à direita (10/12/2026).
    await expect(first.locator(".journal-choice .item-icon img").first()).toBeVisible();
    const offsets = await first.locator(".journal-choice .item-icon").evaluateAll((icons) =>
      icons.map((icon) => {
        const box = icon.getBoundingClientRect();
        const img = icon.querySelector("img")?.getBoundingClientRect();
        return img ? [Math.round(img.left - box.left), Math.round(box.width - img.width), Math.round(box.width)] : null;
      }));
    expect(offsets).toEqual([[0, 0, 40], [0, 0, 40]]);
    // Aviso de revisitas no topo das entradas; abas com o selo colado ao rótulo.
    await expect(page.getByRole("note")).toContainText("1 reflexão para revisitar hoje");
    const tab = page.getByRole("tab", { name: /Revisitar/ });
    const place = await tab.evaluate((node) => {
      const box = node.getBoundingClientRect();
      const label = node.querySelector(".learn-tabs__label")?.getBoundingClientRect();
      const badge = node.querySelector(".learn-tabs__badge")?.getBoundingClientRect();
      return label && badge
        ? { gap: Math.round(badge.left - label.right), inside: badge.left >= box.left && badge.right <= box.right && badge.bottom <= box.bottom, above: badge.bottom <= label.top + 1 }
        : null;
    });
    expect(place).not.toBeNull();
    expect(place?.inside).toBe(true);
    // Desktop: selo colado ao rótulo; celular: selo ao lado do ícone, acima do rótulo.
    if (width > 600) expect(place?.gap).toBeLessThanOrEqual(12);
    else expect(place?.above).toBe(true);
    await noHorizontalScroll(page);
    await page.screenshot({ path: `${evidence}/entradas-${width}.png`, fullPage: true, animations: "disabled" });

    await page.getByRole("tab", { name: /Revisitar/ }).click();
    await expect(page).toHaveURL(/\/diario\?aba=revisitar$/);
    const card = page.getByRole("article", { name: "Reflexão para revisitar" });
    await card.getByText("Mudei de ideia").click();
    await card.getByLabel("O que mudou? (opcional)").fill("Hoje eu iria de Zhonya.");
    await noHorizontalScroll(page);
    await page.screenshot({ path: `${evidence}/revisitar-${width}.png`, fullPage: true, animations: "disabled" });
    await card.getByRole("button", { name: /Registrar revisita/ }).click();
    await expect(page.getByRole("heading", { name: "Revisitas em dia" })).toBeVisible();

    await page.getByRole("tab", { name: /Padrões/ }).click();
    await expect(page.getByRole("heading", { name: "Onde você acerta menos" })).toBeVisible();
    await expect(page.locator(".journal-highlight--down")).toContainText("Contra muito dano mágicoDano mágico17%Sua média50%");
    await expect(page.getByRole("heading", { name: "Onde você acerta mais" })).toBeVisible();
    await expect(page.locator(".journal-highlight--up")).toContainText("No fim de jogo (30+ min)Fim de jogo80%Sua média50%");
    // O rótulo da média fica em cima da linha da média, em todas as larguras.
    const mid = await page.locator(".journal-compare__axis-mid").boundingBox();
    const track = await page.locator(".journal-compare__track").first().boundingBox();
    expect(Math.abs(mid!.x + mid!.width / 2 - (track!.x + track!.width / 2))).toBeLessThanOrEqual(2);
    await expect(page.getByRole("heading", { name: "Por mês" })).toBeVisible();
    await noHorizontalScroll(page);
    await page.screenshot({ path: `${evidence}/padroes-${width}.png`, fullPage: true, animations: "disabled" });

    // Teclado nas abas: setas e Home trocam a aba e o endereço.
    await page.getByRole("tab", { name: /Padrões/ }).focus();
    await page.keyboard.press("Home");
    await expect(page.getByRole("tab", { name: /Entradas/ })).toBeFocused();
    await expect(page).toHaveURL(/\/diario$/);

    // Apagar fica no menu da entrada e pede confirmação.
    const article = page.getByRole("article", { name: /Mordekaiser aos 15:13/ });
    await article.getByRole("button", { name: "Mais ações" }).click();
    await expect(article.getByRole("menuitem").first()).toBeFocused();
    await page.screenshot({ path: `${evidence}/menu-${width}.png`, animations: "disabled" });
    await article.getByRole("menuitem", { name: "Apagar entrada" }).click();
    const confirm = page.getByRole("dialog", { name: "Apagar esta entrada?" });
    await expect(confirm.getByRole("button", { name: "Cancelar" })).toBeFocused();
    await page.screenshot({ path: `${evidence}/apagar-${width}.png`, animations: "disabled" });
    await page.keyboard.press("Escape");
    await expect(confirm).toBeHidden();
  });
}
