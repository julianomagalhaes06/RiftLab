import { createContext } from "react";
import { entryOrigin } from "../../shared/router/intent";
import { parseRoute, routeToPath } from "../../shared/router/routes";

/** De onde se chegou à partida (13/12/2026): a área que o link disse ("historico", "painel",
 * "campeoes") ou, na partida aberta pelo Histórico, o próprio Histórico. Vai junto nos links para a
 * compra e volta com ela, para o "Voltar" da partida não virar "Voltar ao início" no caminho. */
export function matchOrigin(fromHistory = false): string | undefined {
  return entryOrigin() ?? (fromHistory ? "historico" : undefined);
}

const BACK_TO: Readonly<Record<string, { to: string; label: string }>> = {
  historico: { to: "/historico", label: "Voltar ao Histórico" },
  painel: { to: "/painel", label: "Voltar ao Painel" },
  campeoes: { to: "/campeoes", label: "Voltar a Campeões" },
  diario: { to: "/diario", label: "Voltar ao Diário" },
};

/** Origem de quem abriu a partida pelo perfil de um jogador: o endereço do perfil. */
export function playerOrigin(gameName: string, tagLine: string): string {
  return routeToPath({ name: "player", gameName, tagLine });
}

/** Perfil de onde se veio, quando a origem é um perfil de jogador; senão null. */
function originPlayer(origin: string | null): { gameName: string; tagLine: string } | null {
  if (!origin?.startsWith("/jogador/")) return null;
  const route = parseRoute(origin);
  return route.name === "player" ? { gameName: route.gameName, tagLine: route.tagLine } : null;
}

/** A partida veio do perfil de outro jogador (não do Histórico da conta). */
export function cameFromPlayer(origin: string | null): boolean {
  return originPlayer(origin) !== null;
}

/** Para onde o Voltar da partida leva (13/12/2026): Painel, Campeões, o perfil do jogador de onde
 * se abriu a partida (de outra pessoa, sem login) ou, por padrão, o Histórico da conta. O perfil é
 * remontado pela rota, então o Voltar nunca leva a um endereço que não seja um perfil. */
export function backTarget(origin: string | null): { to: string; label: string } {
  const player = originPlayer(origin);
  if (player) return { to: playerOrigin(player.gameName, player.tagLine), label: `Voltar ao perfil de ${player.gameName}` };
  return BACK_TO[origin ?? "historico"] ?? BACK_TO.historico;
}

/** Origem da partida para os links dentro dela (decisões no trajeto e na revisão). */
export const MatchOriginContext = createContext<string | undefined>(undefined);

/** Endereço de uma aba da partida na versão certa: com origem, a do Histórico (cujo Voltar leva de
 * volta a ela); sem origem, a avulsa, cujo Voltar é o início. */
export function matchTabPath(matchId: string, participantId: number, tab: "compras" | "revisao", origin: string | undefined): string {
  return `${routeToPath({ name: origin ? "historyMatch" : "match", matchId, participantId })}&aba=${tab}`;
}
