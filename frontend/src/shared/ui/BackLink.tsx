import type { ReactNode } from "react";
import { Link } from "../router/Link";
import type { Route } from "../router/routes";
import { GameIcon } from "./GameIcon";

/** Botão "Voltar" (13/12/2026): o mesmo em todas as telas, no lugar do link sublinhado com "←".
 * Botão secundário compacto com a seta à esquerda; o nome acessível é só o texto. */
export function BackLink({ to, from, children, className }: { to: Route | string; from?: string; children: ReactNode; className?: string }) {
  return (
    <Link to={to} from={from} className={`button button--secondary button--back${className ? ` ${className}` : ""}`}>
      <GameIcon name="arrow" size={16} />
      {children}
    </Link>
  );
}
