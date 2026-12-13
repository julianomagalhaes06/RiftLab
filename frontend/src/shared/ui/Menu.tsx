import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { GameIcon, type GameIconName } from "./GameIcon";
import "./menu.css";

export type MenuItem = {
  label: string;
  icon?: GameIconName;
  /** Ação de botão; com `href`, o item é um link (ex.: baixar um arquivo). */
  onSelect?: () => void;
  href?: string;
  download?: string;
  danger?: boolean;
};

/** Menu de ações (13/12/2026): botão com `aria-haspopup="menu"` e lista de `menuitem`.
 * Abre com o foco no primeiro item; setas, Home e End andam; Esc e Tab fecham (Esc devolve o foco
 * ao botão); clicar fora fecha. Usado no Diário para "Exportar" e para o "⋯" de cada entrada. */
export function Menu({
  label,
  icon,
  iconOnly = false,
  items,
  className,
  align = "end",
  placement = "down",
}: {
  label: string;
  icon?: GameIconName;
  /** Só o ícone no botão; o rótulo vira o nome acessível. */
  iconOnly?: boolean;
  items: MenuItem[];
  className?: string;
  align?: "start" | "end";
  /** "up" dentro de superfícies chanfradas (clip-path recorta o que passa da borda de baixo). */
  placement?: "down" | "up";
}): ReactNode {
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const itemRefs = useRef<Array<HTMLElement | null>>([]);

  useEffect(() => {
    if (!open) return;
    itemRefs.current[0]?.focus();
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);

  const close = (refocus: boolean) => {
    setOpen(false);
    if (refocus) trigger.current?.focus();
  };

  const onMenuKey = (event: KeyboardEvent<HTMLUListElement>) => {
    const nodes = itemRefs.current.filter((node): node is HTMLElement => node !== null);
    const index = nodes.indexOf(document.activeElement as HTMLElement);
    const last = nodes.length - 1;
    const next =
      event.key === "ArrowDown" ? (index >= last ? 0 : index + 1)
      : event.key === "ArrowUp" ? (index <= 0 ? last : index - 1)
      : event.key === "Home" ? 0
      : event.key === "End" ? last
      : null;
    if (next !== null) {
      event.preventDefault();
      nodes[next]?.focus();
    } else if (event.key === "Escape") {
      event.preventDefault();
      close(true);
    } else if (event.key === "Tab") {
      setOpen(false);
    }
  };

  return (
    <div ref={root} className={`menu menu--${align} menu--${placement}${className ? ` ${className}` : ""}`}>
      <button
        ref={trigger}
        type="button"
        className={iconOnly ? "button button--secondary menu__trigger menu__trigger--icon" : "button button--secondary menu__trigger"}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={iconOnly ? label : undefined}
        title={iconOnly ? label : undefined}
        onClick={() => setOpen((value) => !value)}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" && !open) {
            event.preventDefault();
            setOpen(true);
          }
        }}
      >
        {icon ? <GameIcon name={icon} size={16} /> : null}
        {iconOnly ? null : <span>{label}</span>}
        {iconOnly ? null : <GameIcon name="chevron" size={14} className="menu__chevron" />}
      </button>
      {open ? (
        <ul id={menuId} role="menu" aria-label={label} className="menu__list" onKeyDown={onMenuKey}>
          {items.map((item, index) => {
            const content = (
              <>
                {item.icon ? <GameIcon name={item.icon} size={16} /> : null}
                <span>{item.label}</span>
              </>
            );
            const itemClass = item.danger ? "menu__item menu__item--danger" : "menu__item";
            return (
              <li key={item.label} role="none">
                {item.href ? (
                  <a
                    ref={(node) => { itemRefs.current[index] = node; }}
                    role="menuitem"
                    tabIndex={-1}
                    className={itemClass}
                    href={item.href}
                    download={item.download}
                    onClick={() => close(false)}
                  >
                    {content}
                  </a>
                ) : (
                  <button
                    ref={(node) => { itemRefs.current[index] = node; }}
                    type="button"
                    role="menuitem"
                    tabIndex={-1}
                    className={itemClass}
                    onClick={() => {
                      close(false);
                      item.onSelect?.();
                    }}
                  >
                    {content}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
