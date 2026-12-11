import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type FocusEvent, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { GameIcon } from "../../shared/ui/GameIcon";
import { REGIONS, type Region } from "./regions";

/**
 * Seletor de servidor da busca (10/12/2026): o começo da própria barra (globo, sigla e seta) e,
 * ao abrir, uma lista do site com sigla, nome, ✓ no escolhido e "Em breve" nos que ainda não
 * funcionam. Botão + listbox (padrão APG): Enter/Espaço/↓ abrem, ↑/↓/Home/End andam, letra pula
 * para a sigla, Enter escolhe, Esc fecha; o foco volta ao botão.
 */
const CLOSE_MS = 100;

export function RegionPicker({ region, onChange }: { region: Region; onChange: (region: Region) => void }) {
  const listId = useId();
  const [open, setOpen] = useState(false);
  // Fechando: a lista fica 100 ms na tela só esmaecendo (saída mais curta que a entrada) e some.
  const [closing, setClosing] = useState(false);
  const closingTimer = useRef<number | null>(null);
  const [active, setActive] = useState(0);
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const selectedIndex = Math.max(0, REGIONS.findIndex((option) => option.id === region.id));
  const optionId = (index: number) => `${listId}-${index}`;

  const [place, setPlace] = useState<CSSProperties | null>(null);

  // A lista fica no fim da página (portal), em posição fixa logo abaixo da barra de busca: a
  // vitrine corta o que passa da borda (overflow hidden) e não pode cortar a lista. Se não
  // houver espaço embaixo, ela abre para cima. Acompanha a rolagem e o tamanho da janela.
  useEffect(() => () => {
    if (closingTimer.current !== null) window.clearTimeout(closingTimer.current);
  }, []);

  useLayoutEffect(() => {
    if (!open) return undefined;
    const update = () => {
      const own = button.current;
      if (!own) return;
      const form = own.closest(".player-search") ?? own;
      const field = form.querySelector("input") ?? own;
      const bar = field.getBoundingClientRect();
      const left = Math.max(8, Math.min(form.getBoundingClientRect().left, window.innerWidth - 8 - 320));
      const below = window.innerHeight - bar.bottom - 16;
      const above = bar.top - 16;
      const up = below < 200 && above > below;
      setPlace(
        up
          ? { left, bottom: window.innerHeight - bar.top + 6, maxHeight: Math.min(352, above) }
          : { left, top: bar.bottom + 6, maxHeight: Math.min(352, below) },
      );
    };
    update();
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => {
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open || !place) return;
    const box = list.current;
    if (!box) return;
    if (document.activeElement !== box) box.focus({ preventScroll: true });
    // Rola só a lista até a opção ativa: scrollIntoView rolava também a página e a vitrine.
    const option = document.getElementById(optionId(active));
    if (option) {
      if (option.offsetTop < box.scrollTop) box.scrollTop = option.offsetTop - 4;
      else if (option.offsetTop + option.offsetHeight > box.scrollTop + box.clientHeight) {
        box.scrollTop = option.offsetTop + option.offsetHeight - box.clientHeight + 4;
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- rolar só ao abrir e ao mover
  }, [open, place, active]);

  function show(index = selectedIndex) {
    setActive(index);
    if (closingTimer.current !== null) window.clearTimeout(closingTimer.current);
    setClosing(false);
    setOpen(true);
  }

  function hide() {
    setOpen(false);
    setClosing(true);
    if (closingTimer.current !== null) window.clearTimeout(closingTimer.current);
    closingTimer.current = window.setTimeout(() => {
      setClosing(false);
      closingTimer.current = null;
    }, CLOSE_MS);
  }

  function close(returnFocus = true) {
    hide();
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

  function onBlur(event: FocusEvent<HTMLElement>) {
    const next = event.relatedTarget as Node | null;
    // A lista está fora da caixa no DOM (portal): sair da caixa para a lista não fecha.
    if (open && !button.current?.parentElement?.contains(next) && !list.current?.contains(next)) hide();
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
      {open || closing ? createPortal(
        <ul
          ref={list}
          id={listId}
          role="listbox"
          tabIndex={-1}
          aria-label="Servidor"
          aria-activedescendant={optionId(active)}
          aria-hidden={open ? undefined : true}
          inert={!open}
          className={open ? "region-picker__list" : "region-picker__list is-closing"}
          style={place ?? { visibility: "hidden" }}
          onKeyDown={onListKey}
          onBlur={onBlur}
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
        </ul>,
        document.body,
      ) : null}
    </div>
  );
}
