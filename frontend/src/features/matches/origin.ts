import { createContext } from "react";
import { entryOrigin } from "../../shared/router/intent";
import { routeToPath } from "../../shared/router/routes";

/** De onde se chegou à partida (13/12/2026): a área que o link disse ("historico", "painel",
 * "campeoes") ou, na partida aberta pelo Histórico, o próprio Histórico. Vai junto nos links para a
 * compra e volta com ela, para o "Voltar" da partida não virar "Voltar ao início" no caminho. */
export function matchOrigin(fromHistory = false): string | undefined {
  return entryOrigin() ?? (fromHistory ? "historico" : undefined);
}

/** Origem da partida para os links dentro dela (decisões no trajeto e na revisão). */
export const MatchOriginContext = createContext<string | undefined>(undefined);

/** Endereço de uma aba da partida na versão certa: com origem, a do Histórico (cujo Voltar leva de
 * volta a ela); sem origem, a avulsa, cujo Voltar é o início. */
export function matchTabPath(matchId: string, participantId: number, tab: "compras" | "revisao", origin: string | undefined): string {
  return `${routeToPath({ name: origin ? "historyMatch" : "match", matchId, participantId })}&aba=${tab}`;
}
