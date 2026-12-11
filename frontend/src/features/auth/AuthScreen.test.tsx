import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "../../app/App";
import { createMockApi, json, problem } from "../../test/mockApi";

afterEach(() => {
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

const USER = { id: "11111111-1111-4111-8111-111111111111", email: "jogadora@example.test" };
const CODE_SENT = { status: "CODE_SENT" };
const PASSWORD = "Senha-Correta-1";

function fill(email: string, password: string) {
  fireEvent.change(screen.getByLabelText("E-mail"), { target: { value: email } });
  fireEvent.change(screen.getByLabelText("Senha"), { target: { value: password } });
}

function typeCode(code: string) {
  fireEvent.change(screen.getByLabelText("Código de 6 dígitos"), { target: { value: code } });
}

describe("Contas locais: leitura pública e conta para guardar", () => {
  it("sem conta, abre o início com a busca e oferece entrar ou criar conta", async () => {
    const mock = createMockApi();
    mock.on("GET", /^\/api\/v1\/auth\/session$/, () => json(200, { authRequired: true, user: null }));
    vi.stubGlobal("fetch", mock.fetch);
    render(<App />);

    expect(await screen.findByRole("heading", { name: /Entenda cada compra/ })).toBeInTheDocument();
    expect(screen.getByRole("search", { name: "Buscar jogador" })).toHaveClass("player-search--hero");
    // Só a busca da vitrine: a do topo some no início.
    expect(screen.getAllByRole("search", { name: "Buscar jogador" })).toHaveLength(1);
    const nav = screen.getByRole("navigation", { name: "Áreas principais" });
    expect(nav).toHaveTextContent("Início");
    expect(nav).toHaveTextContent("Campeões");
    expect(nav).not.toHaveTextContent("Painel");
    expect(screen.getAllByRole("link", { name: "Entrar" })[0]).toHaveAttribute("href", "/entrar");
    expect(screen.getAllByRole("link", { name: "Criar conta" })[0]).toHaveAttribute("href", "/criar-conta");
    // Nenhuma chamada da conta própria sem sessão.
    expect(mock.callsTo("GET", /^\/api\/v1\/players\/me$/)).toHaveLength(0);
    expect(mock.callsTo("GET", /^\/api\/v1\/dashboard$/)).toHaveLength(0);
  });

  it("área da conta sem sessão mostra o convite e volta para ela depois de entrar", async () => {
    window.history.replaceState(null, "", "/historico");
    const mock = createMockApi();
    let session: { authRequired: boolean; user: typeof USER | null } = { authRequired: true, user: null };
    mock.on("GET", /^\/api\/v1\/auth\/session$/, () => json(200, session));
    mock.on("POST", /^\/api\/v1\/auth\/login$/, () => {
      session = { authRequired: true, user: USER };
      return json(200, session);
    });
    mock.on("GET", /^\/api\/v1\/matches$/, () => json(200, { items: [], nextCursor: null }));
    vi.stubGlobal("fetch", mock.fetch);
    render(<App />);

    // Sem sessão, a área da conta vai direto para a tela de entrar, guardando o destino.
    expect(await screen.findByRole("heading", { name: "Entrar no RiftLab" })).toBeInTheDocument();
    expect(window.location.pathname + window.location.search).toBe("/entrar?next=%2Fhistorico");
    expect(mock.callsTo("GET", /^\/api\/v1\/matches$/)).toHaveLength(0);
    fill("jogadora@example.test", PASSWORD);
    fireEvent.click(screen.getByRole("button", { name: "Entrar" }));
    expect(await screen.findByRole("heading", { name: "Partidas para estudar" })).toBeInTheDocument();
    expect(window.location.pathname).toBe("/historico");
  });

  it("entra com a conta, mostra o erro de senha e sai sem perder a navegação", async () => {
    window.history.replaceState(null, "", "/entrar");
    const mock = createMockApi();
    let session: { authRequired: boolean; user: typeof USER | null } = { authRequired: true, user: null };
    mock.on("GET", /^\/api\/v1\/auth\/session$/, () => json(200, session));
    mock.on("POST", /^\/api\/v1\/auth\/login$/, ({ body }) => {
      const { password } = body as { password: string };
      if (password !== PASSWORD) return problem(401, "INVALID_CREDENTIALS");
      session = { authRequired: true, user: USER };
      return json(200, session);
    });
    mock.on("POST", /^\/api\/v1\/auth\/logout$/, () => {
      session = { authRequired: true, user: null };
      return new Response(null, { status: 204 });
    });
    vi.stubGlobal("fetch", mock.fetch);
    render(<App />);

    expect(await screen.findByRole("heading", { name: "Entrar no RiftLab" })).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "Continuar sem conta" })[0]).toHaveAttribute("href", "/");
    expect(screen.queryByText(/visitante/i)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Entrar" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Preencha e-mail e senha.");

    fill("jogadora@example.test", "Senha-Errada-1");
    fireEvent.click(screen.getByRole("button", { name: "Entrar" }));
    expect(await screen.findByText("E-mail ou senha incorretos.")).toBeInTheDocument();
    expect(screen.getByLabelText("Senha")).toHaveAttribute("aria-invalid", "true");

    fill("jogadora@example.test", PASSWORD);
    fireEvent.click(screen.getByRole("button", { name: "Entrar" }));
    // Com sessão, o topo tem um menu da conta só: Minha conta (ou Vincular) e Sair ficam dentro dele.
    const account = await screen.findByRole("button", { name: "Conta: jogadora@example.test" });
    expect(account).toHaveAttribute("aria-haspopup", "menu");
    expect(window.location.pathname).toBe("/painel");
    // Toda chamada leva o cabeçalho anti-CSRF.
    const login = mock.callsTo("POST", /^\/api\/v1\/auth\/login$/);
    expect(login.at(-1)?.body).toEqual({ email: "jogadora@example.test", password: PASSWORD });
    const init = mock.fetch.mock.calls.find(([url]) => String(url).endsWith("/api/v1/auth/login"))?.[1];
    expect((init?.headers as Record<string, string>)["X-RiftLab-Request"]).toBe("1");

    fireEvent.click(account);
    expect(account).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("menuitem", { name: "Vincular conta Riot" })).toHaveAttribute("href", "/conta");
    fireEvent.click(screen.getByRole("menuitem", { name: "Sair" }));
    // Sair leva ao início, com a navegação de quem não tem conta.
    expect(await screen.findByRole("heading", { name: /Entenda cada compra/ })).toBeInTheDocument();
    expect(window.location.pathname).toBe("/");
    expect(screen.queryByRole("heading", { name: "Entrar no RiftLab" })).not.toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Áreas principais" })).toBeInTheDocument();
    expect(mock.callsTo("POST", /^\/api\/v1\/auth\/logout$/)).toHaveLength(1);
  });

  it("cria a conta, confirma o e-mail pelo código e só então abre a sessão", async () => {
    window.history.replaceState(null, "", "/entrar");
    const mock = createMockApi();
    let session: { authRequired: boolean; user: typeof USER | null } = { authRequired: true, user: null };
    mock.on("GET", /^\/api\/v1\/auth\/session$/, () => json(200, session));
    mock.on("POST", /^\/api\/v1\/auth\/register$/, () => json(202, CODE_SENT));
    mock.on("POST", /^\/api\/v1\/auth\/resend-code$/, () => json(202, CODE_SENT));
    mock.on("POST", /^\/api\/v1\/auth\/verify-email$/, ({ body }) => {
      if ((body as { code: string }).code !== "123456") return problem(422, "INVALID_CODE");
      session = { authRequired: true, user: USER };
      return json(200, session);
    });
    vi.stubGlobal("fetch", mock.fetch);
    render(<App />);
    fireEvent.click(await screen.findByRole("tab", { name: "Criar conta" }));
    expect(await screen.findByRole("heading", { name: "Criar conta no RiftLab" })).toBeInTheDocument();
    expect(window.location.pathname).toBe("/criar-conta");
    // Requisitos conferidos enquanto digita, com estado em texto (não só cor).
    expect(screen.getByText(/8\+ caracteres/)).toHaveTextContent("(pendente)");
    expect(screen.getByText(/1 letra maiúscula/)).toHaveTextContent("(pendente)");
    fill("jogadora@example.test", "Abcdef1!");
    expect(screen.getByText(/8\+ caracteres/)).toHaveTextContent("(atendido)");
    expect(screen.getByText(/1 letra maiúscula/)).toHaveTextContent("(atendido)");
    expect(screen.getByText(/1 símbolo/)).toHaveTextContent("(atendido)");
    fireEvent.click(screen.getByRole("button", { name: "Criar conta" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Informe seu nome.");
    fireEvent.change(screen.getByLabelText("Nome"), { target: { value: "  Jogadora " } });
    fireEvent.change(screen.getByLabelText("Confirmar senha"), { target: { value: "Abcdef1?" } });
    fireEvent.click(screen.getByRole("button", { name: "Criar conta" }));
    expect(await screen.findByText("As senhas não são iguais.")).toBeInTheDocument();
    expect(mock.callsTo("POST", /auth\/register$/)).toHaveLength(0);
    fireEvent.change(screen.getByLabelText("Confirmar senha"), { target: { value: "Abcdef1!" } });
    fireEvent.click(screen.getByRole("button", { name: "Criar conta" }));

    const heading = await screen.findByRole("heading", { name: "Confirme seu e-mail" });
    await waitFor(() => expect(heading).toHaveFocus());
    expect(screen.getByText("jogadora@example.test")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Reenviar código em \d+ s/ })).toBeDisabled();
    expect(screen.queryByRole("button", { name: /^Conta: / })).not.toBeInTheDocument();
    expect(mock.callsTo("POST", /auth\/register$/)[0].body).toEqual({ name: "Jogadora", email: "jogadora@example.test", password: "Abcdef1!" });

    const field = screen.getByLabelText("Código de 6 dígitos");
    expect(field).toHaveAttribute("autocomplete", "one-time-code");
    typeCode("12a34");
    expect(field).toHaveValue("1234"); // só dígitos
    fireEvent.click(screen.getByRole("button", { name: "Confirmar e-mail" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Digite os 6 dígitos");

    typeCode("999999");
    fireEvent.click(screen.getByRole("button", { name: "Confirmar e-mail" }));
    expect(await screen.findByText(/Código inválido ou vencido/)).toBeInTheDocument();

    typeCode("123456");
    fireEvent.click(screen.getByRole("button", { name: "Confirmar e-mail" }));
    expect(await screen.findByRole("heading", { name: "Conta criada" })).toHaveFocus();
    // A confirmação leva a senha do cadastro junto com o código.
    expect(mock.callsTo("POST", /verify-email$/).at(-1)?.body).toEqual({ email: "jogadora@example.test", code: "123456", password: "Abcdef1!" });
    fireEvent.click(screen.getByRole("button", { name: "Agora não" }));
    expect(await screen.findByRole("button", { name: /^Conta: / })).toBeInTheDocument();
    expect(window.location.pathname).toBe("/");
  });

  it("login de conta não confirmada vai para o código, reenviado, e depois entra", async () => {
    window.history.replaceState(null, "", "/entrar?next=%2Fconta");
    const mock = createMockApi();
    let session: { authRequired: boolean; user: typeof USER | null } = { authRequired: true, user: null };
    mock.on("GET", /^\/api\/v1\/auth\/session$/, () => json(200, session));
    mock.on("GET", /^\/api\/v1\/riot-link$/, () => json(200, { state: "NONE" }));
    mock.on("POST", /^\/api\/v1\/auth\/login$/, () => problem(403, "EMAIL_NOT_VERIFIED"));
    mock.on("POST", /^\/api\/v1\/auth\/resend-code$/, () => json(202, CODE_SENT));
    mock.on("POST", /^\/api\/v1\/auth\/verify-email$/, () => {
      session = { authRequired: true, user: USER };
      return json(200, session);
    });
    vi.stubGlobal("fetch", mock.fetch);
    render(<App />);
    await screen.findByRole("heading", { name: "Entrar no RiftLab" });
    fill("jogadora@example.test", PASSWORD);
    fireEvent.click(screen.getByRole("button", { name: "Entrar" }));
    expect(await screen.findByRole("heading", { name: "Confirme seu e-mail" })).toBeInTheDocument();
    await waitFor(() => expect(mock.callsTo("POST", /resend-code$/)).toHaveLength(1));
    expect(screen.getByRole("status")).toHaveTextContent("Confirme seu e-mail para entrar.");
    typeCode("123456");
    fireEvent.click(screen.getByRole("button", { name: "Confirmar e-mail" }));
    await waitFor(() => expect(window.location.pathname).toBe("/conta"));
    // Quem já tinha conta não vê a tela de boas-vindas do cadastro.
    expect(screen.queryByRole("heading", { name: "Conta criada" })).not.toBeInTheDocument();
  });

  it("esqueci minha senha: pede o código, troca a senha e volta para entrar", async () => {
    window.history.replaceState(null, "", "/entrar");
    const mock = createMockApi();
    mock.on("GET", /^\/api\/v1\/auth\/session$/, () => json(200, { authRequired: true, user: null }));
    mock.on("POST", /^\/api\/v1\/auth\/password\/forgot$/, () => json(202, CODE_SENT));
    let tries = 0;
    mock.on("POST", /^\/api\/v1\/auth\/password\/reset$/, () => {
      tries += 1;
      return tries === 1 ? problem(422, "INVALID_CODE") : new Response(null, { status: 204 });
    });
    vi.stubGlobal("fetch", mock.fetch);
    render(<App />);
    fireEvent.click(await screen.findByRole("link", { name: "Esqueci minha senha" }));
    expect(await screen.findByRole("heading", { name: "Redefinir a senha" })).toBeInTheDocument();
    expect(window.location.pathname).toBe("/esqueci-senha");
    expect(screen.queryByRole("tab")).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("E-mail"), { target: { value: "jogadora@example.test" } });
    fireEvent.click(screen.getByRole("button", { name: "Enviar código" }));

    expect(await screen.findByRole("heading", { name: "Crie uma senha nova" })).toBeInTheDocument();
    expect(screen.getByText(/Se houver uma conta/)).toBeInTheDocument();
    typeCode("000000");
    fireEvent.change(screen.getByLabelText("Senha nova"), { target: { value: "Senha-Nova-2" } });
    expect(screen.getByText(/1 símbolo/)).toHaveTextContent("(atendido)");
    fireEvent.click(screen.getByRole("button", { name: "Salvar senha nova" }));
    expect(await screen.findByText(/Código inválido ou vencido/)).toBeInTheDocument();

    typeCode("123456");
    fireEvent.click(screen.getByRole("button", { name: "Salvar senha nova" }));
    expect(await screen.findByText("Senha alterada. Entre com a senha nova.")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Entrar no RiftLab" })).toBeInTheDocument();
    expect(window.location.pathname).toBe("/entrar");
    expect(mock.callsTo("POST", /password\/reset$/).at(-1)?.body).toEqual({ email: "jogadora@example.test", code: "123456", newPassword: "Senha-Nova-2" });
  });

  it("sessão que termina no meio do uso leva ao início", async () => {
    const mock = createMockApi();
    let session: { authRequired: boolean; user: typeof USER | null } = { authRequired: true, user: USER };
    mock.on("GET", /^\/api\/v1\/auth\/session$/, () => json(200, session));
    mock.on("GET", /^\/api\/v1\/matches$/, () => {
      session = { authRequired: true, user: null };
      return problem(401, "AUTH_REQUIRED");
    });
    vi.stubGlobal("fetch", mock.fetch);
    window.history.replaceState(null, "", "/historico");
    render(<App />);
    expect(await screen.findByRole("heading", { name: /Entenda cada compra/ })).toBeInTheDocument();
    expect(window.location.pathname).toBe("/");
    await waitFor(() => expect(mock.callsTo("GET", /^\/api\/v1\/auth\/session$/).length).toBeGreaterThan(1));
  });

  it("sem exigência de login, a interface abre direto e sem menu de usuário", async () => {
    const mock = createMockApi();
    mock.on("GET", /^\/api\/v1\/auth\/session$/, () => json(200, { authRequired: false, user: null }));
    vi.stubGlobal("fetch", mock.fetch);
    render(<App />);
    await waitFor(() => expect(mock.callsTo("GET", /^\/api\/v1\/auth\/session$/)).toHaveLength(1));
    expect(await screen.findByRole("heading", { name: /Entenda cada compra/ })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Entrar" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Conta: / })).not.toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Áreas principais" })).toHaveTextContent("Painel");
  });
});

describe("Login social e nome da conta", () => {
  function withSession(session: Record<string, unknown>) {
    const mock = createMockApi();
    mock.on("GET", /^\/api\/v1\/auth\/session$/, () => json(200, session));
    vi.stubGlobal("fetch", mock.fetch);
    render(<App />);
  }

  it("mostra só os provedores configurados e leva o destino junto", async () => {
    window.history.replaceState(null, "", "/entrar?next=%2Fhistorico");
    withSession({ authRequired: true, user: null, socialProviders: ["google"] });
    const google = await screen.findByRole("link", { name: "Continuar com Google" });
    expect(google).toHaveAttribute("href", "/api/v1/auth/social/google/start?next=%2Fhistorico");
    expect(screen.queryByRole("link", { name: "Continuar com Discord" })).not.toBeInTheDocument();
    expect(screen.getByText("ou com e-mail")).toBeInTheDocument();
  });

  it("sem provedor configurado, fica só o formulário", async () => {
    window.history.replaceState(null, "", "/criar-conta");
    withSession({ authRequired: true, user: null, socialProviders: [] });
    await screen.findByRole("heading", { name: "Criar conta no RiftLab" });
    expect(screen.queryByRole("link", { name: /Continuar com (Google|Discord)/ })).not.toBeInTheDocument();
    expect(screen.queryByText("ou com e-mail")).not.toBeInTheDocument();
  });

  it("redefinir a senha não oferece login social", async () => {
    window.history.replaceState(null, "", "/esqueci-senha");
    withSession({ authRequired: true, user: null, socialProviders: ["google", "discord"] });
    await screen.findByRole("heading", { name: "Redefinir a senha" });
    expect(screen.queryByRole("link", { name: "Continuar com Google" })).not.toBeInTheDocument();
  });

  it("avisa o motivo da volta sem sucesso e limpa o endereço", async () => {
    window.history.replaceState(null, "", "/entrar?social=cancelado&next=%2Fhistorico");
    withSession({ authRequired: true, user: null, socialProviders: ["discord"] });
    expect(await screen.findByText(/^Login cancelado\./)).toHaveAttribute("role", "status");
    await waitFor(() => expect(window.location.search).toBe("?next=%2Fhistorico"));
    // O aviso não marca os campos como errados.
    expect(screen.getByLabelText("Senha")).toHaveAttribute("aria-invalid", "false");
  });

  it("o menu mostra o nome e cai no e-mail quando a conta não tem nome", async () => {
    window.history.replaceState(null, "", "/entrar");
    withSession({ authRequired: true, user: { ...USER, name: "Jogadora" }, socialProviders: [] });
    const account = await screen.findByRole("button", { name: "Conta: Jogadora" });
    expect(account).toHaveTextContent("Jogadora");
    expect(account).not.toHaveTextContent("example.test");
    // O e-mail fica no cabeçalho do menu, não no topo.
    fireEvent.click(account);
    expect(screen.getByRole("menu", { name: "Conta" })).toHaveTextContent("jogadora@example.test");
  });
});

describe("Login social e conta nova", () => {
  function setup(path: string, session: { authRequired: boolean; user: typeof USER | null; socialProviders?: string[] }) {
    window.history.replaceState(null, "", path);
    const mock = createMockApi();
    mock.on("GET", /^\/api\/v1\/auth\/session$/, () => json(200, session));
    mock.on("GET", /^\/api\/v1\/riot-link$/, () => json(200, { state: "NONE" }));
    vi.stubGlobal("fetch", mock.fetch);
    render(<App />);
    return mock;
  }

  it.each(["/entrar", "/criar-conta"])("em %s, os botões sociais ficam uma vez só, acima das abas", async (path) => {
    setup(path, { authRequired: true, user: null, socialProviders: ["google", "discord"] });
    const google = await screen.findByRole("link", { name: "Continuar com Google" });
    expect(screen.getAllByRole("link", { name: /Continuar com (Google|Discord)/ })).toHaveLength(2);
    const tabs = screen.getByRole("tablist", { name: "Acesso ao RiftLab" });
    expect(google.compareDocumentPosition(tabs) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("conta nova sem destino vê as boas-vindas, e Agora não vai à home", async () => {
    setup("/boas-vindas", { authRequired: true, user: USER });
    await screen.findByRole("heading", { name: "Conta criada" });
    // O foco chega num efeito depois da pintura: espera por ele em vez de checar no mesmo instante.
    await waitFor(() => expect(screen.getByRole("heading", { name: "Conta criada" })).toHaveFocus());
    expect(screen.getByRole("button", { name: "Vincular conta Riot" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Agora não" }));
    expect(await screen.findByRole("heading", { name: /Entenda cada compra/ })).toBeInTheDocument();
    expect(window.location.pathname).toBe("/");
  });

  it("Vincular conta Riot, nas boas-vindas, abre Minha conta", async () => {
    setup("/boas-vindas", { authRequired: true, user: USER });
    fireEvent.click(await screen.findByRole("button", { name: "Vincular conta Riot" }));
    await waitFor(() => expect(window.location.pathname).toBe("/conta"));
  });

  it("boas-vindas sem sessão vai à home", async () => {
    setup("/boas-vindas", { authRequired: true, user: null });
    expect(await screen.findByRole("heading", { name: /Entenda cada compra/ })).toBeInTheDocument();
    expect(window.location.pathname).toBe("/");
  });

  it("conta nova que veio de uma página volta a ela com um aviso, e a marca sai do endereço", async () => {
    setup("/campeoes?conta=nova", { authRequired: true, user: USER });
    const notice = await screen.findByText("Conta criada");
    expect(screen.getByRole("link", { name: "Vincular agora" })).toHaveAttribute("href", "/conta");
    await waitFor(() => expect(window.location.search).toBe(""));
    expect(window.location.pathname).toBe("/campeoes");
    fireEvent.click(screen.getByRole("button", { name: "Agora não" }));
    // Sai com uma animação curta (200 ms) e então deixa a página.
    expect(notice.closest(".account-toast")).toHaveClass("account-toast--leaving");
    await waitFor(() => expect(notice).not.toBeInTheDocument());
  });

  it("serviço ligado a uma conta que já existia mostra um aviso com o nome dele, e a marca sai do endereço", async () => {
    setup("/painel?conta=ligada&via=discord", { authRequired: true, user: USER });
    const notice = await screen.findByText("Discord ligado à sua conta");
    expect(screen.getByText(/Agora você também entra com o Discord/)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Vincular agora" })).not.toBeInTheDocument();
    await waitFor(() => expect(window.location.search).toBe(""));
    expect(window.location.pathname).toBe("/painel");
    fireEvent.click(screen.getByRole("button", { name: "Entendi" }));
    await waitFor(() => expect(notice).not.toBeInTheDocument());
  });

  it("marca de serviço desconhecido não mostra aviso", async () => {
    setup("/campeoes?conta=ligada&via=outro", { authRequired: true, user: USER });
    expect(await screen.findByRole("heading", { level: 1 })).toBeInTheDocument();
    expect(screen.queryByRole("status", { name: /ligado/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/ligado à sua conta/)).not.toBeInTheDocument();
  });
});

describe("Site sem demonstração", () => {
  function setup(path: string, user: typeof USER | null = USER) {
    window.history.replaceState(null, "", path);
    const mock = createMockApi();
    mock.on("GET", /^\/api\/v1\/auth\/session$/, () => json(200, { authRequired: true, user, demoEnabled: false }));
    vi.stubGlobal("fetch", mock.fetch);
    render(<App />);
    return mock;
  }
  const noRank = { status: "UNAVAILABLE", reason: "ACCOUNT_NOT_LINKED", position: null, change: null };

  it("conta sem vínculo vê só o convite no Painel, sem partida nenhuma", async () => {
    const mock = setup("/painel");
    mock.on("GET", /^\/api\/v1\/ranked\/me$/, () => json(200, noRank));
    mock.on("GET", /^\/api\/v1\/dashboard$/, () => json(200, { origin: "REAL", status: "IDENTITY_UNAVAILABLE", window: 20, queue: 420, queueSelection: "AUTO", queues: [], totalMatches: 0, sampledMatches: 0, wins: 0, losses: 0, winSamples: 0, winRate: null, kda: null, kdaSamples: 0, distinctChampions: 0, champions: [], recentMatches: [], progress: { attempts: 0, revealed: 0, reflections: 0, matches: 0 } }));
    const heading = await screen.findByRole("heading", { name: "Vincule sua conta Riot" });
    expect(heading).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Vincular conta Riot" })).toHaveAttribute("href", "/conta");
    expect(screen.queryByLabelText("Origem")).not.toBeInTheDocument();
    expect(screen.queryByText(/BR1_/)).not.toBeInTheDocument();
    expect(mock.callsTo("GET", /^\/api\/v1\/matches$/)).toHaveLength(0);
  });

  it("Importar não oferece demonstração nem protótipo", async () => {
    setup("/importar");
    expect(await screen.findByRole("heading", { name: "Analisar uma partida" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Explorar demonstração" })).not.toBeInTheDocument();
    expect(screen.queryByText(/protótipo/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Partidas DEMO/)).not.toBeInTheDocument();
  });

  it("Histórico não tem filtro de origem e pede só as partidas da conta", async () => {
    const mock = setup("/historico");
    mock.on("GET", /^\/api\/v1\/matches$/, () => json(200, { items: [], nextCursor: null }));
    expect(await screen.findByRole("heading", { name: "Partidas para estudar" })).toBeInTheDocument();
    await waitFor(() => expect(mock.callsTo("GET", /^\/api\/v1\/matches$/).length).toBeGreaterThan(0));
    expect(mock.callsTo("GET", /^\/api\/v1\/matches$/)[0].search.get("scope")).toBe("account");
    expect(screen.queryByRole("group", { name: "Origem da partida" })).not.toBeInTheDocument();
  });

  it("o protótipo com dados ilustrativos não abre", async () => {
    setup("/prototipo", null);
    expect(await screen.findByRole("heading", { name: "Página não encontrada" })).toBeInTheDocument();
  });
});

describe("Tela de entrada: abas e senha", () => {
  it("alterna as abas pelo teclado e mostra ou oculta a senha", async () => {
    window.history.replaceState(null, "", "/entrar");
    const mock = createMockApi();
    mock.on("GET", /^\/api\/v1\/auth\/session$/, () => json(200, { authRequired: true, user: null }));
    vi.stubGlobal("fetch", mock.fetch);
    render(<App />);
    const login = await screen.findByRole("tab", { name: "Entrar" });
    login.focus();
    fireEvent.keyDown(login, { key: "ArrowRight" });
    expect(screen.getByRole("tab", { name: "Criar conta" })).toHaveFocus();
    expect(screen.getByRole("tab", { name: "Criar conta" })).toHaveAttribute("aria-selected", "true");
    const password = screen.getByLabelText("Senha");
    expect(password).toHaveAttribute("type", "password");
    fireEvent.click(screen.getByRole("button", { name: "Mostrar senha" }));
    expect(password).toHaveAttribute("type", "text");
    expect(screen.getByRole("button", { name: "Ocultar senha" })).toHaveAttribute("aria-pressed", "true");
  });
});
