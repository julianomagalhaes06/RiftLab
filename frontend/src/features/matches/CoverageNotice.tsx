import { useId } from "react";
import type { DecisionState, DecisionSummary, MatchParticipant } from "../../shared/api/client";
import { Link } from "../../shared/router/Link";
import { GameIcon, type GameIconName } from "../../shared/ui/GameIcon";
import { ChampionAvatar } from "../history/ChampionAvatar";
import { EARLY_ITEM_ONLY, FIRST_ANALYZED, earlyItemOnly, shownReasons, type Reason } from "./coverage";
import { championName, decisionTimeMs, formatGameTime, reasonText, subReasonText } from "./format";
import { matchTabPath } from "./origin";
import { entryOrigin } from "../../shared/router/intent";

/** Uma linha curta por motivo; o recorte vira a regra em linguagem simples, sem códigos. */
function reasonLine(reason: Reason, patch: string | null): string {
  if (reason.code !== "OUT_OF_SCOPE") return reasonText(reason.code);
  const subs = new Set(reason.subReasons ?? []);
  if (subs.has("PATCH_OUT_OF_SCOPE")) {
    return `Hoje o modelo analisa só os dois patches mais recentes${patch ? `; esta partida é do ${patch}` : ""}.`;
  }
  if (subs.has("QUEUE_OUT_OF_SCOPE") || subs.has("MAP_OUT_OF_SCOPE")) {
    return "Hoje o modelo analisa só partidas ranqueadas no Summoner's Rift.";
  }
  if ([...subs].some((s) => EARLY_ITEM_ONLY.has(s))) return "Hoje o modelo analisa a partir do 3º item.";
  return "Esta compra está fora do que o modelo cobre hoje.";
}

const SLOTS = 6;

const ICON: Readonly<Record<string, GameIconName>> = {
  OUT_OF_SCOPE: "lock",
  TARGET_NOT_ELIGIBLE: "info",
};

/**
 * Por que a compra não tem análise (11/12/2026), no lugar do quadro de texto. O caso comum, o 1º
 * ou o 2º item fora dos atiradores cobertos, vira uma trilha de seis casas: onde está esta compra
 * e, acesas, as casas que o modelo analisa (do 3º item em diante). Embaixo, o próximo passo.
 * Os demais motivos (patch, inventário incerto, catálogo, regras) são uma linha com ícone.
 */
export function CoverageNotice({
  decision,
  decisions,
  participant,
  patch,
  own,
}: {
  decision: DecisionState;
  /** Decisões do mesmo participante na partida (null enquanto carrega). */
  decisions: DecisionSummary[] | null;
  participant: MatchParticipant | null;
  patch: string | null;
  own: boolean;
}) {
  const titleId = useId();
  const reasons = shownReasons(decision);
  if (!reasons.length) return null;

  if (!earlyItemOnly(decision)) {
    const lines = [...new Set(reasons.map((r) => reasonLine(r, patch)))];
    // Sub-motivos só onde ajudam (inventário, catálogo): no recorte a linha já diz a regra.
    const details = reasons
      .filter((r) => r.code !== "OUT_OF_SCOPE")
      .flatMap((r) => r.subReasons ?? [])
      .map(subReasonText);
    return (
      <div className="surface coverage coverage--simple" role="note" aria-labelledby={titleId}>
        <div className="coverage__head">
          <GameIcon name={ICON[reasons[0].code] ?? "alert"} size={18} />
          <h3 id={titleId}>{lines[0]}</h3>
        </div>
        {lines.slice(1).map((line) => <p key={line} className="coverage__line">{line}</p>)}
        {details.length ? <p className="coverage__detail">Detalhe: {details.join("; ")}.</p> : null}
      </div>
    );
  }

  const ordinal = decision.mainItemOrdinal as number;
  const sorted = [...(decisions ?? [])].sort((a, b) => decisionTimeMs(a) - decisionTimeMs(b));
  const next = sorted.find((d) => d.eligible && d.decisionId !== decision.decisionId) ?? null;
  const reachedLate = sorted.some((d) => (d.mainItemOrdinal ?? 0) >= FIRST_ANALYZED);
  const who = own ? "você" : participant ? championName(participant) : "este jogador";
  const origin = entryOrigin() ?? undefined;

  return (
    <div className="surface coverage" role="note" aria-labelledby={titleId}>
      <div className="coverage__head">
        <GameIcon name="lock" size={18} />
        <h3 id={titleId}>Hoje o modelo analisa a partir do 3º item</h3>
      </div>
      <ol className="coverage__track" aria-label="Itens principais que o modelo analisa">
        {Array.from({ length: SLOTS }, (_, i) => i + 1).map((n) => {
          const analyzed = n >= FIRST_ANALYZED;
          const here = n === ordinal;
          return (
            <li key={n} className={`coverage__slot${analyzed ? " coverage__slot--on" : ""}${here ? " coverage__slot--here" : ""}`}>
              {here ? <span className="coverage__tag" aria-hidden="true">esta compra</span> : null}
              <span className="coverage__tile" aria-hidden="true">
                {here && participant ? <ChampionAvatar participant={participant} size={76} /> : null}
                {analyzed ? <GameIcon name="check" size={14} className="coverage__check" /> : null}
                <span className="coverage__n">{n}º</span>
              </span>
              <span className="sr-only">
                {n}º item: {analyzed ? "analisado" : "ainda não analisado"}{here ? " (esta compra)" : ""}
              </span>
            </li>
          );
        })}
      </ol>
      <div className="coverage__groups" aria-hidden="true">
        <span>ainda não</span>
        <span className="coverage__groups-on">analisados</span>
      </div>
      {decisions ? (
        <div className="coverage__foot">
          {next ? (
            <Link to={{ name: "decision", decisionId: next.decisionId }} from={origin} className="button coverage__next">
              {typeof next.mainItemOrdinal === "number" ? `Analisar o ${next.mainItemOrdinal}º item` : "Ir para a compra analisável"}
              {" "}({formatGameTime(decisionTimeMs(next))})
              <GameIcon name="arrow" size={16} />
            </Link>
          ) : (
            <>
              <p>
                {reachedLate
                  ? "Nesta partida, nenhuma compra a partir do 3º item pôde ser analisada."
                  : `Nesta partida, ${who} não chegou ao 3º item.`}
              </p>
              <Link
                to={matchTabPath(decision.matchId, decision.participantId, "compras", origin)}
                from={origin}
                className="button button--secondary coverage__next"
              >
                Ver o trajeto de compras <GameIcon name="arrow" size={16} />
              </Link>
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}
