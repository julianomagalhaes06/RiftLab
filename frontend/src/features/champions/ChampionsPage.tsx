import { useEffect, useState } from "react";
import { api, type BuildRole, type ChampionBuilds } from "../../shared/api/client";
import { isAbortError } from "../../shared/api/errors";
import { useRouter } from "../../shared/router/context";
import { Link } from "../../shared/router/Link";
import { ChampionBadge } from "../matches/ChampionBadge";
import { ChampionAvatar } from "../history/ChampionAvatar";
import { ItemNames } from "../../shared/ui/ItemNames";
import { ItemIcon } from "../../shared/ui/ItemIcon";
import { useItemName } from "../../shared/hooks/useItemName";
import { useSlowWait } from "../../shared/hooks/useSlowWait";
import { SkeletonList } from "../../shared/ui/Skeleton";
import { GameIcon, type GameIconName } from "../../shared/ui/GameIcon";
import { count } from "../../shared/text/count";
import { championName, championSplashUrl } from "../matches/format";
import "./champions.css";

type Build = NonNullable<ChampionBuilds["build"]>;
type Step = Build["steps"][number];

const ROLES: ReadonlyArray<{ role: BuildRole; label: string; icon: GameIconName }> = [
  { role: "TOP", label: "Topo", icon: "lane-top" },
  { role: "JUNGLE", label: "Selva", icon: "lane-jungle" },
  { role: "MIDDLE", label: "Meio", icon: "lane-mid" },
  { role: "BOTTOM", label: "Atirador", icon: "lane-bot" },
  { role: "UTILITY", label: "Suporte", icon: "lane-support" },
];
const ROLE_INFO = new Map(ROLES.map((entry) => [entry.role, entry]));
const VERSION_PATTERN = /^\d{1,3}\.\d{1,3}\.\d{1,3}$/;

function parseRole(value: string | null): BuildRole | undefined {
  return ROLES.find((entry) => entry.role === value)?.role;
}

/** "no topo", "na selva", "no meio", "no atirador", "no suporte". */
function inRole(role: BuildRole): string {
  return `${role === "JUNGLE" ? "na" : "no"} ${ROLE_INFO.get(role)?.label.toLowerCase()}`;
}

/** Busca sem acento, pontuação nem caixa: "kaisa" acha Kai'Sa e "nunu", Nunu e Willump. */
function normalize(text: string): string {
  return text.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]/gi, "").toLowerCase();
}

function percent(part: number, whole: number): string {
  return `${Math.round((100 * part) / Math.max(whole, 1))}%`;
}

// `id` único por camada: voltar a um campeão cria outra imagem, que dispara onLoad e entra em fade
// (reaproveitar a antiga a deixaria presa em "loading", invisível sob a arte do outro campeão).
type SplashLayer = { id: number; src: string; state: "loading" | "ready" | "failed" };

/** Começa a baixar a arte no clique, antes de a resposta da API trocar o cabeçalho. */
function preloadSplash(src: string | null) {
  if (src) new Image().src = src;
}

/** Arte decorativa atrás do cabeçalho. Na troca de campeão, a anterior fica até a nova carregar e
 * a nova entra por cima, em fade (no máximo duas camadas). Se a nova falhar, fica o fundo neutro,
 * nunca a arte de outro campeão. */
function ChampionSplash({ src }: { src: string | null }) {
  const [layers, setLayers] = useState<SplashLayer[]>(() => (src ? [{ id: 1, src, state: "loading" }] : []));
  if ((layers.at(-1)?.src ?? null) !== src) {
    const shown = layers.filter((layer) => layer.state === "ready").at(-1);
    const id = Math.max(0, ...layers.map((layer) => layer.id)) + 1;
    // Voltar ao campeão cuja arte ainda está visível só descarta a que estava carregando.
    setLayers(!src ? [] : shown?.src === src ? [shown] : [...(shown ? [shown] : []), { id, src, state: "loading" }]);
  }
  const settle = (id: number, state: SplashLayer["state"]) => setLayers((current) => {
    const layer = current.find((candidate) => candidate.id === id);
    if (!layer) return current;
    return state === "failed" ? [{ ...layer, state }] : current.map((candidate) => (candidate.id === id ? { ...layer, state } : candidate));
  });
  return <>{layers.map((layer) => layer.state === "failed" ? null :
    <img key={layer.id} className="champion-overview__art" data-state={layer.state} src={layer.src} alt="" decoding="async"
      referrerPolicy="no-referrer" onLoad={() => settle(layer.id, "ready")} onError={() => settle(layer.id, "failed")} />)}</>;
}

/** Retrato do item na moldura dourada de slot da loja; sem imagem, a moldura fica vazia. */
function ItemSlot({ itemId, version }: { itemId: number; version: string | null | undefined }) {
  const url = version && VERSION_PATTERN.test(version) && Number.isSafeInteger(itemId) && itemId > 0
    ? `https://ddragon.leagueoflegends.com/cdn/${version}/img/item/${itemId}.png` : null;
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  return <span className="item-slot" aria-hidden="true">{url && failedUrl !== url ? <img src={url} alt="" width={52} height={52}
    loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setFailedUrl(url)} /> : null}</span>;
}

function BuildStep({ step, version }: { step: Step; version: string | null | undefined }) {
  const name = useItemName();
  return <li className={step.ordinal === 1 ? "build-step build-step--first" : "build-step"}>
    <span className="build-step__order">{step.ordinal}º item</span>
    <ItemSlot itemId={step.itemId} version={version} />
    <strong className="build-step__name">{name(step)}</strong>
    <span className="build-step__share">
      <b>{percent(step.count, step.n)}</b>
      <small>{step.count.toLocaleString("pt-BR")} de {step.n.toLocaleString("pt-BR")}</small>
    </span>
    {step.alternatives.length ? <div className="build-step__alternatives">
      <span>Também comum</span>
      <ul aria-label={`Outras compras comuns no ${step.ordinal}º item`}>
        {step.alternatives.map((alternative) => <li key={alternative.itemId}>
          <ItemIcon itemId={alternative.itemId} />
          <span>{name(alternative)}</span>
          <small>{percent(alternative.count, step.n)}</small>
        </li>)}
      </ul>
    </div> : null}
  </li>;
}

/** Ordem de evolução das habilidades como teclas (Q, W, E), legível como texto pelo leitor. */
function SkillOrder({ order }: { order: string }) {
  const keys = order.split(">");
  return <span className="skill-keys" role="img" aria-label={keys.join(", depois ")}>
    {keys.map((key, index) => <span key={key} aria-hidden="true">
      {index > 0 ? <GameIcon name="arrow" size={12} className="skill-keys__sep" /> : null}
      <kbd>{key}</kbd>
    </span>)}
  </span>;
}

export function ChampionsPage() {
  const { href, navigate } = useRouter();
  const search = new URLSearchParams(href.split("?")[1]);
  const rawChampion = search.get("champion");
  const championId = rawChampion && /^[1-9]\d*$/.test(rawChampion) ? Number(rawChampion) : undefined;
  const role = parseRole(search.get("role"));
  const queryKey = `${championId ?? ""}|${role ?? ""}`;
  const [result, setResult] = useState<{ key: string; data: ChampionBuilds } | null>(null);
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const [query, setQuery] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    api.getChampionBuilds({ championId, role }, controller.signal).then((data) => {
      if (!controller.signal.aborted) setResult({ key: queryKey, data });
    }).catch((error: unknown) => {
      if (!controller.signal.aborted && !isAbortError(error)) setErrorKey(queryKey);
    });
    return () => controller.abort();
  }, [championId, role, queryKey, retry]);
  // Enquanto a escolha nova carrega, a anterior continua na tela: troca direto se a resposta vier
  // logo; esmaece só se demorar.
  const data = result?.data ?? null;
  const loading = result?.key !== queryKey;
  const failed = loading && errorKey === queryKey;
  const slow = useSlowWait(loading, queryKey);
  function go(next: { role?: BuildRole; champion?: number }) {
    const params = new URLSearchParams();
    if (next.role) params.set("role", next.role);
    if (next.champion) params.set("champion", String(next.champion));
    const suffix = params.toString();
    navigate(suffix ? `/campeoes?${suffix}` : "/campeoes");
  }
  const selected = championId ?? data?.championId ?? undefined;
  const chosen = data?.champions.find((champion) => champion.championId === data.championId);
  const needle = normalize(query);
  const visible = (data?.champions ?? []).filter((champion) =>
    (!role || champion.roles.some((play) => play.role === role)) && (!needle || normalize(championName(champion)).includes(needle)));
  const splash = championSplashUrl(chosen?.champion?.imageFile);
  const build = data?.build ?? null;
  const roleInfo = data?.role ? ROLE_INFO.get(data.role) : undefined;
  const otherRole = chosen?.roles.find((play) => play.role !== data?.role);
  const name = chosen ? championName(chosen) : "";
  const sample = data?.patch ? `Solo/Duo do Diamante ao Desafiante, patch ${data.patch}` : "Solo/Duo";
  return <div className="area-page champions-page">
    <header className="page-head champions-head">
      <p className="page-head__context">Campeões · builds do elo alto</p>
      <h2>Build mais comum por campeão</h2>
      {data?.matches ? <p>{count(data.matches, "partida", "partidas")} de {sample}, coletadas pelo RiftLab no servidor BR.</p> : null}
    </header>
    {failed ? <section className="surface surface--pad" role="alert">
      <h3>Não foi possível carregar os campeões</h3>
      <p>Confira a conexão com o servidor e tente novamente.</p>
      <button type="button" onClick={() => { setErrorKey(null); setRetry(retry + 1); }}>Tentar novamente</button>
    </section> : !data ? <SkeletonList label="Carregando campeões…" rows={3} variant="panel" /> : <div className="champions-layout">
      {/* Escolha como no op.gg: rota, busca e a grade de retratos em ordem alfabética. */}
      <nav className="surface champions-picker" aria-labelledby="champions-picker-heading">
        <h3 id="champions-picker-heading" className="sr-only">Escolha o campeão</h3>
        <div className="champions-roles" role="group" aria-label="Rota">
          <button type="button" aria-pressed={!role} onClick={() => go({})}>
            <GameIcon name="users" size={20} /><span>Todas</span>
          </button>
          {ROLES.map((entry) => <button key={entry.role} type="button" aria-pressed={role === entry.role} onClick={() => go({ role: entry.role })}>
            <GameIcon name={entry.icon} size={20} /><span>{entry.label}</span>
          </button>)}
        </div>
        <label className="champions-search">
          <GameIcon name="search" size={18} />
          <span className="sr-only">Buscar campeão</span>
          <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar campeão" autoComplete="off" />
        </label>
        <ul className="champions-grid" aria-label={role ? `Campeões jogados ${inRole(role)}` : "Todos os campeões"}>
          {visible.map((champion) => <li key={champion.championId}>
            <button type="button" className="champion-pick" aria-pressed={champion.championId === selected}
              data-rare={champion.matches === 0 ? "true" : undefined} onClick={() => {
                preloadSplash(championSplashUrl(champion.champion?.imageFile));
                go({ role, champion: champion.championId });
              }}>
              <ChampionAvatar participant={champion} size={48} />
              <span className="champion-pick__name">{championName(champion)}</span>
            </button>
          </li>)}
        </ul>
        {!data.champions.length ? <p className="champions-grid__empty" role="status">
          Os retratos aparecem quando o catálogo de campeões do patch for sincronizado.
        </p> : visible.length === 0 ? <p className="champions-grid__empty" role="status">
          {needle ? `Nenhum campeão com “${query.trim()}”${role ? ` ${inRole(role)}` : ""}.` : `Nenhum campeão ${role ? `${inRole(role)} ` : ""}na amostra.`}
        </p> : null}
      </nav>

      <div className="champions-detail" data-waiting={slow} aria-live="polite" aria-busy={loading}>
        <section className="champion-overview" data-art={splash ? "splash" : "none"} aria-labelledby="champion-overview-name">
          <ChampionSplash src={splash} />
          <div className="champion-overview__inner">
            <p className="champion-overview__meta">
              <GameIcon name={roleInfo?.icon ?? "map"} size={16} /> {roleInfo?.label ?? "Sem rota"} <span aria-hidden="true">·</span> Elo alto, patch {data.patch ?? "não informado"}
            </p>
            <h3 id="champion-overview-name">{chosen ? <ChampionBadge participant={chosen} size={72} /> : "Escolha um campeão"}</h3>
            {chosen && chosen.roles.length > 1 ? <div className="champion-overview__roles" role="group" aria-label={`Rotas de ${name}`}>
              {chosen.roles.map((play) => <button key={play.role} type="button" aria-pressed={play.role === data.role}
                onClick={() => go({ role: play.role, champion: chosen.championId })}>
                <GameIcon name={ROLE_INFO.get(play.role)?.icon ?? "map"} size={16} />
                {ROLE_INFO.get(play.role)?.label} <small>{percent(play.matches, chosen.matches)}</small>
              </button>)}
            </div> : null}
            <dl className="champion-stats">
              <div><dt className="metric__label"><GameIcon name="users" size={14} /> Partidas nesta rota</dt><dd>{(build?.matches ?? 0).toLocaleString("pt-BR")}</dd></div>
              {build?.skillOrders.length ? <div><dt className="metric__label"><GameIcon name="bolt" size={14} /> Habilidades: evoluir primeiro</dt>
                <dd><SkillOrder order={build.skillOrders[0].order} /></dd></div> : null}
            </dl>
          </div>
        </section>

        <section className="surface surface--pad champion-build" aria-labelledby="champion-build-heading">
          <div className="section-head">
            <h3 id="champion-build-heading"><GameIcon name="route" /> Build mais comum</h3>
            <details className="info-pop">
              <summary><GameIcon name="info" /> Como ler</summary>
              <div className="info-pop__body">
                <p>Contada em {count(data.matches, "partida", "partidas")} de {sample}, pelo mesmo caminho da revisão das suas partidas.</p>
                <p>Cada etapa mostra o item principal mais comprado naquela posição, sem repetir item. O percentual é sobre quem chegou à etapa, e a build para quando menos de {data.minSupport} jogadores chegam.</p>
                <p>É o que mais se comprou, não a build certa: composição, ouro e o andamento da partida mudam a melhor escolha.</p>
              </div>
            </details>
          </div>
          {data.status === "AVAILABLE" && build ? <ItemNames version={data.dataDragonVersion}>
            <ol className="build-steps" aria-label={`Build mais comum de ${name}`}>
              {build.steps.map((step) => <BuildStep key={step.ordinal} step={step} version={data.dataDragonVersion} />)}
            </ol>
          </ItemNames> : <div className="champion-empty" role="status">
            <span className="champion-empty__icon"><GameIcon name={data.status === "EMPTY" ? "alert" : "chart"} size={28} /></span>
            <div>
              {data.status === "EMPTY" ? <>
                <h4>Builds indisponíveis no momento</h4>
                <p>A amostra de partidas do elo alto não está instalada neste servidor.</p>
                <Link className="arrow-link" to="/historico">Revisar suas partidas no Histórico</Link>
              </> : !build?.matches ? <>
                <h4>{name || "Este campeão"} não aparece na amostra</h4>
                <p>Nenhuma partida entre as {data.matches.toLocaleString("pt-BR")} coletadas do patch {data.patch}.</p>
              </> : <>
                <h4>Poucas partidas de {name}{data.role ? ` ${inRole(data.role)}` : ""}</h4>
                <p>{count(build.matches, "partida", "partidas")} na amostra; a build aparece quando pelo menos {data.minSupport} jogadores chegam ao 1º item.</p>
              </>}
              {otherRole && chosen ? <button type="button" className="button" onClick={() => go({ role: otherRole.role, champion: chosen.championId })}>
                Ver build {inRole(otherRole.role)}
              </button> : null}
            </div>
          </div>}
          {build && build.skillOrders.length > 1 ? <p className="skill-alternative">
            <GameIcon name="bolt" size={14} />
            <span>Habilidades: {percent(build.skillOrders[0].count, build.skillsN)} evoluem <SkillOrder order={build.skillOrders[0].order} /> e {percent(build.skillOrders[1].count, build.skillsN)}, <SkillOrder order={build.skillOrders[1].order} />.</span>
          </p> : null}
        </section>
      </div>
    </div>}
  </div>;
}
