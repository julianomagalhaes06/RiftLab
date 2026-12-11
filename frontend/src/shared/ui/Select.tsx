import type { SelectHTMLAttributes } from "react";
import { GameIcon, type GameIconName } from "./GameIcon";
import "./select.css";

interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  /** Ícone à esquerda do valor (ex.: fila, patch, período). */
  icon?: GameIconName;
  /** Filtro aplicado (valor diferente de "todos"): o campo fica em roxo para ser visto de relance. */
  active?: boolean;
  /** Classe da caixa externa, para largura e posição no layout de cada tela. */
  wrapperClassName?: string;
}

/**
 * Select do site (10/12/2026): continua sendo o `<select>` nativo (teclado, leitor de tela e o
 * seletor do celular de graça), com a seta e o ícone do Arena por cima. Onde o navegador permite
 * (`appearance: base-select`), a lista aberta também ganha a cara do site; nos outros, ela fica
 * nativa e o campo fechado mantém o visual.
 */
export function Select({ icon, active = false, wrapperClassName, className, children, ...props }: SelectProps) {
  const box = ["select", icon ? "select--icon" : null, active ? "is-active" : null, props.disabled ? "is-disabled" : null, wrapperClassName]
    .filter(Boolean)
    .join(" ");
  return (
    <span className={box}>
      {icon ? <span className="select__icon"><GameIcon name={icon} size={16} /></span> : null}
      <select className={["select__control", className].filter(Boolean).join(" ")} {...props}>
        {children}
      </select>
      <span className="select__chevron"><GameIcon name="chevron" size={16} /></span>
    </span>
  );
}
