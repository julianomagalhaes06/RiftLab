import { useEffect, useId, useRef, useState, type FocusEvent, type KeyboardEvent } from "react";
import { GameIcon } from "../../shared/ui/GameIcon";
import { REGIONS, type Region } from "./regions";

/**
 * Seletor de servidor da busca (10/12/2026): o começo da própria barra (globo, sigla e seta) e,
 * ao abrir, uma lista do site com sigla, nome, ✓ no escolhido e "Em breve" nos que ainda não
 * funcionam. Botão + listbox (padrão APG): Enter/Espaço/↓ abrem, ↑/↓/Home/End andam, letra pula
 * para a sigla, Enter escolhe, Esc fecha; o foco volta ao botão.
 */
export function RegionPicker({ region, onChange }: { region: Region; onChange: (region: Region) => void }) {
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const selectedIndex = Math.max(0, REGIONS.findIndex((option) => option.id === region.id));
  const optionId = (index: number) => `${listId}-${index}`;

  useEffect(() => {
    if (!open) return;
    list.current?.focus();
    document.getElementById(optionId(active))?.scrollIntoView?.({ block: "nearest" });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- rolar só ao abrir e ao mover
  }, [open, active]);

  function show(index = selectedIndex) {
    setActive(index);
    setOpen(true);
  }

  function close(returnFocus = true) {
    setOpen(false);
    if (returnFocus) button.current?.focus();
  }

  function choose(index: number) {
    const option = REGIONS[index];
    if (!option.enabled) return;
    onChange(option);
    close();
  }

  function onButtonKey(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      show();
    }
  }

  function onListKey(event: KeyboardEvent<HTMLUListElement>) {
    const last = REGIONS.length - 1;
    const moves: Record<string, number> = {
      ArrowDown: Math.min(last, active + 1),
      ArrowUp: Math.max(0, active - 1),
      Home: 0,
      End: last,
    };
    if (event.key in moves) {
      event.preventDefault();
      setActive(moves[event.key]);
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      choose(active);
    } else if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      close();
    } else if (event.key === "Tab") {
      close(false);
    } else if (/^[a-z]$/i.test(event.key)) {
      const letter = event.key.toUpperCase();
      const order = [...REGIONS.keys()].map((step) => (active + 1 + step) % REGIONS.length);
      const next = order.find((index) => REGIONS[index].label.startsWith(letter));
      if (next !== undefined) setActive(next);
    }
  }

  function onBlur(event: FocusEvent<HTMLDivElement>) {
    if (open && !event.currentTarget.contains(event.relatedTarget as Node | null)) setOpen(false);
  }

  return (
    <div className={open ? "region-picker is-open" : "region-picker"} onBlur={onBlur}>
      <button
        ref={button}
        type="button"
        className="region-picker__button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-label={`Servidor: ${region.label} (${region.name})`}
        onClick={() => (open ? close() : show())}
        onKeyDown={onButtonKey}
      >
        <GameIcon name="globe" size={16} className="region-picker__globe" />
        <span className="region-picker__code">{region.label}</span>
        <GameIcon name="chevron" size={14} className="region-picker__chevron" />
      </button>
      {open ? (
        <ul
          ref={list}
          id={listId}
          role="listbox"
          tabIndex={-1}
          aria-label="Servidor"
          aria-activedescendant={optionId(active)}
          className="region-picker__list"
          onKeyDown={onListKey}
        >
          {REGIONS.map((option, index) => {
            const selected = option.id === region.id;
            return (
              <li
                key={option.id}
                id={optionId(index)}
                role="option"
                aria-selected={selected}
                aria-disabled={option.enabled ? undefined : true}
                className={[
                  "region-picker__option",
                  index === active ? "is-active" : null,
                  selected ? "is-selected" : null,
                  option.enabled ? null : "is-disabled",
                ].filter(Boolean).join(" ")}
                onMouseDown={(event) => event.preventDefault()}
                onMouseEnter={() => setActive(index)}
                onClick={() => choose(index)}
              >
                <span className="region-picker__option-code">{option.label}</span>
                <span className="region-picker__option-name">{option.name}</span>
                {option.enabled ? (
                  selected ? <GameIcon name="check" size={16} className="region-picker__check" /> : null
                ) : (
                  <span className="region-picker__soon">Em breve</span>
                )}
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
