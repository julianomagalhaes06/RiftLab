import { expect, test, type Page } from "@playwright/test";

/**
 * Demonstração ponta a ponta contra a stack REAL (api + worker + PostgreSQL +
 * frontend, migrations aplicadas): nada simulado. Só roda no projeto `real-stack`
 * (`npm run test:e2e:stack`) com E2E_BASE_URL apontando para o frontend da stack
 * (ex.: http://127.0.0.1:5173). Sem E2E_BASE_URL falha em vez de passar em branco.
 */
/** Código enviado ao e-mail, lido na API do Mailpit do compose. */
async function codeFromMailpit(page: Page, email: string): Promise<string> {
  const base = process.env.E2E_MAILPIT_URL ?? "http://127.0.0.1:8025";
  for (let attempt = 0; attempt < 60; attempt += 1) {
    const found = await (await page.request.get(`${base}/api/v1/search`, { params: { query: `to:"${email}"`, limit: 1 } })).json();
    if (found.messages?.length) {
      const message = await (await page.request.get(`${base}/api/v1/message/${found.messages[0].ID}`)).json();
      const code = /\b[0-9]{6}\b/.exec(message.Text as string);
      if (code) return code[0];
    }
    await page.waitForTimeout(500);
  }
  throw new Error("nenhum código chegou ao Mailpit");
}

test.describe("Demonstração ponta a ponta na stack real", () => {
  test.beforeAll(() => {
    if (!process.env.E2E_BASE_URL) {
      throw new Error("real-stack exige E2E_BASE_URL (frontend da stack compose com migrations).");
    }
  });

  test("explorar demonstração → preparação → participante → decisões → detalhe → deep links → voltar", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));
    page.on("console", (message) => {
      if (message.type() === "error") {
        consoleErrors.push(message.text());
      }
    });
    // CC-601: a demonstração não depende de nada fora da máquina (sem Riot, CDN ou nuvem)
    const baseHost = new URL(process.env.E2E_BASE_URL ?? "http://127.0.0.1:5173").hostname;
    const externalRequests: string[] = [];
    page.on("request", (request) => {
      const host = new URL(request.url()).hostname;
      if (!["127.0.0.1", "localhost", baseHost].includes(host) && !request.url().startsWith("data:")) {
        externalRequests.push(host);
      }
    });

    // Login exigido por padrão: importar é da conta, então a página mostra o convite. Cria a
    // conta por ele e volta para /importar (o roteiro termina removendo a partida, que também
    // exige conta).
    await page.goto("/importar");
    const gate = page.getByRole("tab", { name: "Criar conta" });
    const ready = page.getByText("Serviço disponível");
    await expect(gate.or(ready)).toBeVisible();
    if (await gate.isVisible()) {
      await gate.click();
      const email = `e2e_${Date.now()}@example.test`;
      await page.getByLabel("Nome", { exact: true }).fill("Jogadora E2E");
      await page.getByLabel("E-mail").fill(email);
      await page.getByLabel("Senha", { exact: true }).fill("Senha-E2e-Stack-1");
      await page.getByLabel("Confirmar senha", { exact: true }).fill("Senha-E2e-Stack-1");
      await page.getByRole("button", { name: "Criar conta" }).click();
      await page.getByLabel("Código de 6 dígitos").fill(await codeFromMailpit(page, email));
      await page.getByRole("button", { name: "Confirmar e-mail" }).click();
      await page.getByRole("button", { name: "Voltar para onde eu estava" }).click();
    }

    // Entrada
    await expect(page.getByText("Serviço disponível")).toBeVisible();
    await expect(
      page.getByText("Analise partidas concluídas. O RiftLab não acompanha jogos em andamento."),
    ).toBeVisible();

    // Importação e preparação automática (o worker faz tudo sozinho)
    await page.getByRole("button", { name: "Explorar demonstração" }).click();
    await expect(page.getByRole("heading", { name: /^Partida DEMO-0008/ })).toBeVisible({ timeout: 90_000 });
    await expect(page.getByRole("status")).toContainText("Partida pronta", { timeout: 90_000 });
    await expect(page).toHaveURL(/\/matches\/DEMO-0008$/);
    const matchUrl = "/matches/DEMO-0008";

    // Participante → decisões. A análise é em abas: o placar fica em "Placar" e as decisões
    // em "Compras"; escolher um jogador no placar mantém o Placar aberto.
    await page.getByRole("tab", { name: "Placar" }).click();
    await page.getByRole("link", { name: /^Participante 1 —/ }).click();
    await expect(page).toHaveURL(/\/matches\/DEMO-0008\?participant=1&aba=placar$/);
    await page.getByRole("tab", { name: "Compras" }).click();
    await expect(page.getByRole("heading", { name: /^(Suas decisões — |Decisões de )/ })).toBeVisible();
    const decisionLink = page.getByRole("link", { name: /^Decisão em / }).first();
    await expect(decisionLink).toBeVisible();
    await expect(page.getByText("Analisar", { exact: true }).first()).toBeVisible();

    // Detalhe: inventário com nomes do catálogo fixado, orçamento e elegibilidade
    await decisionLink.click();
    await expect(page).toHaveURL(/\/decisions\/[0-9a-f-]{36}$/);
    await expect(page.getByRole("heading", { name: /^(Sua decisão|Decisão de .+) em / })).toBeVisible();
    // No inventário (o caminho da Riot até a análise também cita os itens comprados antes).
    const inventory = page.getByRole("region", { name: "Inventário antes da decisão" });
    await expect(inventory.getByText("Componente Sintético A")).toBeVisible();
    await expect(inventory.getByText("Componente Sintético B")).toBeVisible();
    await expect(
      page.getByText(/^(Aproximadamente .* de ouro|Snapshot antigo; orçamento não confirmável|Orçamento desconhecido)$/),
    ).toBeVisible();
    await expect(page.getByText("Elegível para análise")).toBeVisible();
    await page.getByRole("button", { name: "Praticar decisão", exact: true }).click();
    await expect(page.locator("body")).not.toContainText(/item comprado|nome indisponível/);

    // Desafio (06/12/2026): a decisão abre no Praticar; a mini aba do objetivo monta o desafio
    // (o objetivo por texto ficou no assistente, depois de revelar).
    await expect(page.getByRole("heading", { name: "Desafio desta decisão" })).toBeVisible();
    await page.getByRole("button", { name: "Sobrevivência", exact: true }).click();
    await expect(page.getByText("Qual item serve melhor a sobrevivência nesta partida?")).toBeVisible();
    await expect(page.getByRole("radio", { name: "Item Composto Sintético" })).toBeVisible();
    await expect(page.locator("body")).not.toContainText(/[Ff]altam \d+ de ouro|histórico|comprado na partida/);
    await page.getByRole("radio", { name: "Item Composto Sintético" }).check();
    await page.getByRole("button", { name: "Confirmar escolha" }).click();
    // Veredito antes da análise: a nota da escolha e qual era a melhor.
    await expect(page.locator(".practice-verdict h4")).toBeVisible();
    // "Continuar aprendendo" (06/12/2026): revela e abre o modal; a comparação inteira não volta
    // no desafio (fica em "Ver a análise completa").
    const [revealResponse] = await Promise.all([
      page.waitForResponse((response) => /\/learning-attempts\/[^/]+\/reveal$/.test(new URL(response.url()).pathname)),
      page.getByRole("button", { name: "Continuar aprendendo" }).click(),
    ]);
    const revealed = (await revealResponse.json()) as { analysisId: string; attemptId: string };
    const learn = page.getByRole("dialog", { name: "Continue aprendendo" });
    await expect(learn).toBeVisible();
    await expect(page.getByRole("heading", { name: "Comparação" })).toHaveCount(0);
    await expect(learn.getByText(/Na partida, a compra foi/)).toBeVisible();

    // Reflexão e julgamento (CC-505) no modal: o HTML baixado abre sem rede e escapa texto
    const hostile = '<img src=x onerror="alert(1)">';
    await learn.getByRole("tab", { name: /Refletir/ }).click();
    await learn.getByLabel(/O que mudaria na sua escolha/).fill(`Com mais magos ${hostile}`);
    await learn.getByRole("button", { name: "Registrar reflexão" }).click();
    await expect(learn.getByText(/Sua reflexão registrada/)).toBeVisible();
    await learn.getByRole("tab", { name: /Entender a resposta/ }).click();
    await learn.getByText("Avaliação de revisor (opcional)").click();
    await learn.getByLabel("Nota").selectOption("abstain");
    await learn.getByLabel("Motivo").fill("sem rubrica suficiente para este caso");
    await learn.getByLabel("Pseudônimo do revisor").fill("revisor-e2e");
    await learn.getByRole("button", { name: "Registrar julgamento" }).click();
    await expect(learn.getByText(/abstenção \(revisor [0-9a-f]{12}\)/)).toBeVisible();
    await learn.getByRole("button", { name: "Voltar ao desafio" }).click();
    await expect(learn).toBeHidden();

    // Assistente (05/12/2026, substitui o "Reanalisar"): texto ambíguo não muda nada; a opção
    // direta mostra no chat a ordem com outro objetivo, sem trocar o desafio respondido.
    await page.getByRole("button", { name: "Abrir assistente" }).click();
    const assistant = page.getByRole("dialog", { name: "Assistente" });
    await assistant.getByLabel("Mensagem para o assistente").fill("quero dano e vida");
    await assistant.getByRole("button", { name: "Enviar" }).click();
    await expect(assistant.getByText(/O objetivo não mudou\./)).toBeVisible();
    await assistant.getByRole("button", { name: "Dano", exact: true }).click();
    await expect(assistant.getByText(/Com o objetivo Dano, a ordem seria: 1\./)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(assistant).toHaveCount(0);
    await expect(page.locator(".practice-verdict h4")).toBeVisible();
    // O botão de download saiu da decisão (05/12/2026); o relatório segue na API e em "Ver relatório".
    const report = await page.request.get(`/api/v1/analyses/${revealed.analysisId}/report?format=html&attemptId=${revealed.attemptId}`);
    expect(report.ok()).toBe(true);
    const reportHtml = await report.text();
    expect(reportHtml).toContain("Resposta inicial");
    expect(reportHtml).toContain("Item Composto Sintético");
    expect(reportHtml).toContain("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;");
    expect(reportHtml).not.toContain("<script");
    expect(reportHtml).not.toContain("DEMO-0008");
    expect(reportHtml).not.toContain("revisor-e2e");
    const reportPage = await page.context().newPage();
    await reportPage.setContent(reportHtml);
    await expect(reportPage.getByRole("heading", { name: "Relatório de análise de compra" })).toBeVisible();
    await reportPage.close();

    // A comparação completa fica no modo Analisar decisão, a um clique do veredito.
    await page.getByRole("button", { name: "Ver a análise completa" }).click();
    await expect(page.getByRole("heading", { name: "Comparação" })).toBeVisible();
    await expect(page.getByText(/faltam 150 de ouro/)).toBeVisible();
    await expect(page.getByText(/comprado na partida/)).toBeVisible();
    const detailUrl = page.url();

    // Retomada por URL: recarregar o detalhe e abrir o deep link da partida
    await page.reload();
    // No inventário: o caminho da Riot, carregado junto com a decisão, também cita o item.
    await expect(inventory.getByText("Componente Sintético A")).toBeVisible();
    expect(page.url()).toBe(detailUrl);
    await page.goto(`${matchUrl}?participant=1&aba=compras`);
    await expect(page.getByRole("heading", { name: /^(Suas decisões — |Decisões de )/ })).toBeVisible();
    await expect(page.getByRole("link", { name: /^Decisão em / }).first()).toBeVisible();

    // Voltar / avançar do navegador
    await page.goBack(); // do deep link para o detalhe recarregado
    await expect(inventory.getByText("Componente Sintético A")).toBeVisible();
    await page.goForward();
    await expect(page.getByRole("heading", { name: /^(Suas decisões — |Decisões de )/ })).toBeVisible();

    // Outro participante da partida (o 6, do time 200): 200 com lista vazia, que é
    // diferente de "não preparado" (409)
    await page.getByRole("tab", { name: "Placar" }).click();
    await page.getByRole("link", { name: /^Participante 6 —/ }).click();
    await expect(page).toHaveURL(/\?participant=6&aba=placar$/);
    await page.getByRole("tab", { name: "Compras" }).click();
    await expect(
      page.getByText("Nenhuma decisão de compra foi encontrada para este participante nesta partida."),
    ).toBeVisible();

    // Retomar pelo Histórico (a entrada não lista mais as partidas, CC-903)
    await page.goto("/historico");
    await page.getByRole("button", { name: "DEMO", exact: true }).click();
    const row = page.getByRole("link", { name: "Contexto da partida DEMO-0008" }).first();
    await expect(row).toBeVisible();
    await row.click();
    await expect(page.getByRole("heading", { name: /^Partida DEMO-0008/ })).toBeVisible();

    // Remoção (CC-603): prévia, confirmação digitada e job PURGE processado pelo worker real
    await page.getByText("Remover esta partida do RiftLab").click();
    await page.getByRole("button", { name: "Ver o que será removido" }).click();
    await expect(page.getByText(/eventos da linha do tempo/)).toBeVisible();
    await page.getByLabel(/Digite o id da partida/).fill("DEMO-0008");
    await page.getByRole("button", { name: "Remover definitivamente" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Partida removida" })).toBeVisible({ timeout: 60_000 });
    const gone = await page.request.get("/api/v1/matches/DEMO-0008");
    expect(gone.status()).toBe(404);

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
    expect(externalRequests).toEqual([]);
  });
});
