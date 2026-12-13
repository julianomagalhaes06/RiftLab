import "../design/tokens.css";
import "../design/arena.css";
import { useEffect, useRef, type ReactNode } from "react";
import { DecisionDetailPage } from "../features/matches/DecisionDetailPage";
import { HistoryPage } from "../features/history/HistoryPage";
import { MyEvolutionPage } from "../features/study/MyEvolutionPage";
import { JournalPage } from "../features/journal/JournalPage";
import { BackstagePage } from "../features/backstage/BackstagePage";
import { EntryPage } from "../features/imports/EntryPage";
import { ImportProgressPage } from "../features/imports/ImportProgressPage";
import { MatchPage } from "../features/matches/MatchPage";
import { ReviewPrototype } from "../features/review/ReviewPrototype";
import "../features/review/review.css";
import "../features/journal/journal.css";
import { useRouter } from "../shared/router/context";
import { Link } from "../shared/router/Link";
import { RouterProvider } from "../shared/router/RouterProvider";
import { DemoNoticeProvider } from "./DemoNotice";
import { ContextStrip } from "./ContextStrip";
import { LEGACY_POSITION_PATH, isDemoMatchId, loginPath, type Route } from "../shared/router/routes";
import { PanelPage } from "./AreaPages";
import { ChampionsPage } from "../features/champions/ChampionsPage";
import { MainNav } from "./MainNav";
import { PlayerPage } from "../features/players/PlayerPage";
import { LivePage } from "../features/live/LivePage";
import { PlayerSearch } from "../features/players/PlayerSearch";
import { ProfileChip } from "../features/players/ProfileChip";
import { LevelChip } from "../features/study/Gamification";
import { AuthProvider } from "../features/auth/AuthProvider";
import { useAuth } from "../features/auth/authContext";
import { AuthScreen } from "../features/auth/AuthScreen";
import { UserMenu } from "../features/auth/UserMenu";
import { AccountMenu } from "../features/auth/AccountMenu";
import { AccountPage } from "../features/auth/AccountPage";
import { AccountNotice } from "../features/auth/AccountNotice";
import { HomePage } from "../features/home/HomePage";
import { BrandMark } from "../shared/ui/BrandMark";
import "./App.css";
import "../design/concept-c.css";
import { BackLink } from "../shared/ui/BackLink";

const TITLES: Record<Route["name"], string> = {
  home: "RiftLab — revisão de partidas de League of Legends",
  login: "Entrar — RiftLab",
  register: "Criar conta — RiftLab",
  forgot: "Redefinir senha — RiftLab",
  welcome: "Conta criada — RiftLab",
  importEntry: "Importar partida — RiftLab",
  panel: "Painel — RiftLab",
  champions: "Campeões — RiftLab",
  account: "Minha conta — RiftLab",
  history: "Histórico — RiftLab",
  decisionLibrary: "Diário — RiftLab",
  myEvolution: "Minha evolução — RiftLab",
  journal: "Diário — RiftLab",
  backstage: "Bastidores — RiftLab",
  historyMatch: "Contexto da partida — RiftLab",
  import: "Importação — RiftLab",
  match: "Partida — RiftLab",
  decision: "Decisão — RiftLab",
  player: "Jogador — RiftLab",
  live: "Partida ao vivo — RiftLab",
  prototype: "Protótipo (dados ilustrativos) — RiftLab",
  notFound: "Página não encontrada — RiftLab",
};

// Áreas da conta própria: sem sessão, vão direto para entrar ou criar conta (e voltam depois).
const ACCOUNT_AREAS: ReadonlySet<Route["name"]> = new Set([
  "panel",
  "history",
  "account",
  "importEntry",
  "import",
  "decisionLibrary",
  "myEvolution",
  "journal",
  "backstage",
]);

/** Endereço antigo que mudou de lugar: troca a entrada (voltar não cai num laço). */
function RedirectTo({ to }: { to: string }) {
  const { navigate } = useRouter();
  useEffect(() => navigate(to, { replace: true }), [navigate, to]);
  return null;
}

function renderPage(route: Route): ReactNode {
  switch (route.name) {
    case "home":
      return <HomePage />;
    case "login":
    case "register":
    case "forgot":
    case "welcome":
      return null; // renderizadas fora do layout principal
    case "importEntry":
      return <EntryPage />;
    case "panel":
      return <PanelPage />;
    case "champions":
      return <ChampionsPage />;
    case "account":
      return <AccountPage />;
    case "history":
      return <HistoryPage />;
    case "decisionLibrary":
      // A Biblioteca de decisões virou o Diário (10/12/2026): ele lista toda decisão estudada.
      return <RedirectTo to="/diario" />;
    case "myEvolution":
      return <MyEvolutionPage />;
    case "journal":
      return <JournalPage tab={route.tab} />;
    case "backstage":
      return <BackstagePage />;
    case "historyMatch":
      return <MatchPage key={route.matchId} matchId={route.matchId} participantId={route.participantId} fromHistory />;
    case "import":
      return <ImportProgressPage key={route.jobId} jobId={route.jobId} />;
    case "match":
      return <MatchPage key={route.matchId} matchId={route.matchId} participantId={route.participantId} />;
    case "decision":
      // Sem key: trocar de momento mantém a tela montada e a decisão anterior até a nova chegar.
      return <DecisionDetailPage decisionId={route.decisionId} />;
    case "player":
      return (
        <PlayerPage
          key={`${route.gameName}#${route.tagLine}`}
          gameName={route.gameName}
          tagLine={route.tagLine}
          fromMatch={route.fromMatch ?? null}
          previousRiotId={route.previousRiotId ?? null}
        />
      );
    case "live":
      return <LivePage key={`${route.gameName}#${route.tagLine}`} gameName={route.gameName} tagLine={route.tagLine} />;
    case "notFound":
      return (
        <section className="area-page" aria-labelledby="not-found-heading">
          <h2 id="not-found-heading">Página não encontrada</h2>
          <p className="muted">O endereço não corresponde a nenhuma tela do RiftLab.</p>
          <p>
            <BackLink to="/">Voltar ao início</BackLink>
          </p>
        </section>
      );
    case "prototype":
      return null; // renderizado fora do layout principal
  }
}

function AppShell() {
  const { checked, user } = useAuth();
  const { route, navigate } = useRouter();
  const authRoute = route.name === "login" || route.name === "register" || route.name === "forgot" ? route : null;
  // Já com sessão, /entrar e /criar-conta levam direto ao destino.
  useEffect(() => {
    if (checked && user && authRoute) navigate(authRoute.next ?? "/painel", { replace: true });
    if (checked && !user && route.name === "welcome") navigate("/", { replace: true });
  }, [checked, user, authRoute, route.name, navigate]);
  // Até saber da sessão, nenhuma tela dispara chamadas (evita 401 nas áreas da conta).
  if (!checked) return <p className="app-loading" role="status">Carregando o RiftLab…</p>;
  if (authRoute) {
    return user ? null : <AuthScreen mode={authRoute.name} next={authRoute.next} />;
  }
  if (route.name === "welcome") {
    return user ? <AuthScreen mode="register" next={null} welcome={user} /> : null;
  }
  return <AppContent />;
}

function AppContent() {
  const { route, navigate, href } = useRouter();
  const { hasAccount, demoEnabled, user } = useAuth();
  const needsLogin = !hasAccount && ACCOUNT_AREAS.has(route.name);
  // Fora do ambiente de demonstração, o que é sintético simplesmente não existe.
  const hidden = !demoEnabled && (route.name === "prototype"
    || ((route.name === "match" || route.name === "historyMatch") && isDemoMatchId(route.matchId)));
  const legacyPosition = href.split("?")[0] === LEGACY_POSITION_PATH;
  useEffect(() => {
    // A antiga aba Minha posição virou o card de elo do Painel; links guardados continuam valendo.
    if (legacyPosition) navigate("/painel", { replace: true });
    else if (needsLogin) navigate(loginPath(href), { replace: true });
  }, [legacyPosition, needsLogin, href, navigate]);
  const mainRef = useRef<HTMLElement>(null);
  // Só o CAMINHO conta: trocar de participante (?participant=N) não devolve o foco ao
  // topo da página, senão quem navega por teclado perderia o lugar a cada seleção.
  const pathKey = href.split("?")[0];
  const firstRender = useRef(true);
  const previousRoute = useRef(route.name);

  useEffect(() => {
    document.title = TITLES[hidden ? "notFound" : route.name];
    const fromRoute = previousRoute.current;
    previousRoute.current = route.name;
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    // Troca de momento na faixa da decisão (decisão → decisão) é a mesma tela com outro momento:
    // mantém a rolagem e o foco no ponto clicado, como a troca de participante.
    if (fromRoute === "decision" && route.name === "decision" && !hidden) return;
    // Navegação por link: volta ao topo da página nova e leva o foco ao conteúdo (teclado/leitor
    // de tela). `preventScroll` evita que o focus() brigue com o scrollTo e deixe a página alguns
    // pixels abaixo do topo.
    window.scrollTo(0, 0);
    mainRef.current?.focus({ preventScroll: true });
  }, [pathKey, route.name, hidden]);

  if (route.name === "prototype" && demoEnabled) {
    return <ReviewPrototype onExit={() => navigate("/")} />;
  }

  return (
    <>
      <a className="skip-link" href="#conteudo">
        Ir para o conteúdo
      </a>
      <div className="app">
        <header>
          <div className="app__topbar">
            <h1>
              <Link to="/" className="app__brand">
                <BrandMark />RiftLab
              </Link>
            </h1>
            <MainNav route={route} />
            <div className="app__tools">
              {route.name === "home" ? null : <PlayerSearch />}
              {hasAccount ? <LevelChip /> : null}
              {/* Com sessão, um menu da conta só (retrato, Riot ID, Minha conta, Sair); sem login
                  exigido, o chip do perfil; sem sessão, Entrar e Criar conta. */}
              {user ? <AccountMenu /> : (
                <>
                  {hasAccount ? <ProfileChip /> : null}
                  <UserMenu />
                </>
              )}
            </div>
          </div>
          <ContextStrip />
        </header>
        <main id="conteudo" ref={mainRef} tabIndex={-1} className={route.name === "home" ? "app__main app__main--home" : "app__main"}>
          <AccountNotice />
          {needsLogin ? null : (
            <div key={hidden ? "notFound" : route.name} className="page-enter">
              {renderPage(hidden ? { name: "notFound", path: href.split("?")[0] } : route)}
            </div>
          )}
        </main>
        <footer className="app__footer">
          <div className="app__footer-row">
            <p>RiftLab</p>
            <p>Revisão de partidas concluídas e partida ao vivo sem placar (composição e elo).</p>
            <p>Retratos e ícones: Data Dragon · Emblemas: Ranked Emblems · © Riot Games</p>
          </div>
          <p lang="en" className="app__legal">
            RiftLab isn&apos;t endorsed by Riot Games and doesn&apos;t reflect the views or
            opinions of Riot Games or anyone officially involved in producing or managing Riot
            Games properties. Riot Games, and all associated properties are trademarks or
            registered trademarks of Riot Games, Inc.
          </p>
        </footer>
      </div>
    </>
  );
}

export default function App() {
  return (
    <RouterProvider>
      <AuthProvider>
        <DemoNoticeProvider>
          <AppShell />
        </DemoNoticeProvider>
      </AuthProvider>
    </RouterProvider>
  );
}
