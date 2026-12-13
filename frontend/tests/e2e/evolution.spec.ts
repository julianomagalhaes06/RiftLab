import { expect, test, type Page } from "@playwright/test";
import { mockApi, ok } from "./support/mock-api";

/** Minha evolução (reformulada em 13/12/2026): faixa de nível, sequência e próxima conquista;
 * calendário das últimas 12 semanas; missões e conquistas. 1440, 1280 e 360 px, sem rede externa. */
const evidence = "../.private/validation/evolucao";

function attempt(n: number, daysBack: number, hasReflection: boolean) {
  const created = new Date();
  created.setDate(created.getDate() - daysBack);
  created.setHours(11, 0, 0, 0);
  return {
    attemptId: `11111111-1111-4111-8111-${String(n).padStart(12, "0")}`,
    decisionId: `0f92d8d8-319c-4fa4-bca3-${String(n).padStart(12, "0")}`,
    matchId: "DEMO-0008",
    participantId: 1,
    status: "REVEALED",
    mode: "STUDY",
    skipped: false,
    hasReflection,
    analysisId: null,
    createdAt: created.toISOString(),
    revealedAt: null,
  };
}

// Uma sequência de 3 dias até hoje, uma semana cheia há um mês e dias soltos.
const ATTEMPTS = [
  ...[0, 0, 0, 1, 2, 2].map((days, i) => attempt(i, days, i === 0)),
  ...[9, 16, 16, 17].map((days, i) => attempt(10 + i, days, i === 1)),
  ...[29, 30, 31, 32, 33, 33, 33, 33, 34].map((days, i) => attempt(20 + i, days, i % 3 === 0)),
  ...[60, 75].map((days, i) => attempt(40 + i, days, false)),
];

const GAME = {
  xp: 340, level: 3, levelXp: 140, levelTarget: 200, studiedDecisions: 14,
  streak: { current: 3, best: 6, studiedToday: true },
  achievements: [
    { key: "first_study", title: "Primeira decisão", description: "Estude a primeira decisão.", progress: 1, target: 1, unlocked: true },
    { key: "first_reflection", title: "Primeira reflexão", description: "Escreva uma reflexão depois da comparação.", progress: 1, target: 1, unlocked: true },
    { key: "study_10", title: "Estudioso", description: "Estude 10 decisões diferentes.", progress: 10, target: 10, unlocked: true },
    { key: "streak_3", title: "Três dias seguidos", description: "Estude em 3 dias seguidos.", progress: 3, target: 3, unlocked: true },
    { key: "study_25", title: "Dedicado", description: "Estude 25 decisões diferentes.", progress: 14, target: 25, unlocked: false },
    { key: "streak_7", title: "Semana completa", description: "Estude em 7 dias seguidos.", progress: 3, target: 7, unlocked: false },
    { key: "reflections_10", title: "Pensador", description: "Escreva 10 reflexões.", progress: 7, target: 10, unlocked: false },
    { key: "transfer_5", title: "Na prática", description: "Responda 5 desafios de transferência.", progress: 1, target: 5, unlocked: false },
  ],
  missions: [
    { key: "study_3", title: "Estude 3 decisões", description: "Três decisões diferentes nesta semana.", progress: 3, target: 3, completed: true },
    { key: "reflect_2", title: "Escreva 2 reflexões", description: "Depois de ver a comparação.", progress: 1, target: 2, completed: false },
    { key: "days_3", title: "Estude em 3 dias", description: "Três dias diferentes nesta semana.", progress: 2, target: 3, completed: false },
  ],
  weekStart: "2026-12-07",
  match: null,
};

const PROGRESS = {
  study: { attempts: 24, answered: 22, skipped: 2, revealed: 24, usedHints: 3, reflections: 8 },
  transfer: { attempts: 1, answered: 1, skipped: 0, revealed: 1, usedHints: 0, reflections: 0 },
};

async function setup(page: Page, attempts = ATTEMPTS) {
  return mockApi(page, {
    "GET /api/v1/learning-attempts": () => ok({ items: attempts, nextCursor: null }),
    "GET /api/v1/learning-attempts/progress": () => ok(PROGRESS),
    "GET /api/v1/learning-attempts/gamification": () => ok(GAME),
  });
}

async function noHorizontalScroll(page: Page) {
  const widths = await page.evaluate(() => ({ doc: document.documentElement.scrollWidth, view: document.documentElement.clientWidth }));
  expect(widths.doc).toBeLessThanOrEqual(widths.view);
}

for (const width of [1440, 1280, 360]) {
  test(`minha evolução em ${width}px: faixa, calendário, missões e conquistas`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 360 ? 780 : 900 });
    await setup(page);
    await page.goto("/estudo/evolucao");
    await expect(page.getByRole("heading", { name: "Minha evolução", level: 2 })).toBeVisible();
    const summary = page.getByRole("region", { name: "Nível, sequência e próxima conquista" });
    await expect(summary.getByText("Faltam 60 XP para o nível 4")).toBeVisible();
    await expect(summary.getByText("Pensador")).toBeVisible();

    const activity = page.getByRole("region", { name: "Atividade" });
    await expect(activity.getByText("Dias com estudo", { exact: true })).toBeVisible();
    // 12 semanas x 7 dias, todos os quadrados do mesmo tamanho e dentro da superfície.
    const cells = activity.locator(".activity__grid .activity__day");
    await expect(cells).toHaveCount(84);
    const sizes = await cells.evaluateAll((nodes) => [...new Set(nodes.map((n) => Math.round(n.getBoundingClientRect().width)))]);
    expect(sizes).toHaveLength(1);
    expect(sizes[0]).toBeGreaterThanOrEqual(width === 360 ? 14 : 20);
    await expect(activity.locator(".activity__day.is-today")).toHaveCount(1);
    await noHorizontalScroll(page);
    await page.screenshot({ path: `${evidence}/evolucao-${width}.png`, fullPage: true, animations: "disabled" });

    await page.getByText("Como contamos").click();
    await expect(page.getByText(/não é nota nem estimativa de habilidade/)).toBeVisible();
  });
}

test("minha evolução sem estudo recente leva ao Histórico", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await setup(page, []);
  await page.goto("/estudo/evolucao");
  await expect(page.getByText("Sem estudo nas últimas 12 semanas")).toBeVisible();
  await expect(page.getByRole("link", { name: "Estudar uma decisão" })).toHaveAttribute("href", "/historico");
  await page.screenshot({ path: `${evidence}/evolucao-vazia-360.png`, fullPage: true, animations: "disabled" });
});
