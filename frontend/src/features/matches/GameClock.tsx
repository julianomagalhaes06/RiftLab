import { useEffect, useRef, useState } from "react";
import { formatGameTime } from "./format";

/** Duração da contagem entre dois momentos da partida (troca de compra na faixa). */
export const GAME_CLOCK_MS = 600;

/** Desacelera no fim, como cubic-bezier(0.2, 0, 0, 1): o número corre e assenta no horário novo. */
function easeOut(p: number): number {
  return 1 - (1 - p) ** 4;
}

/** Horário de jogo que, ao mudar, conta do valor mostrado até o novo: sobe ao avançar na partida e
 * desce ao voltar. Na primeira pintura já mostra o valor; com movimento reduzido, troca direto.
 * Só o texto visível anima: quem precisa do nome acessível usa o horário final (aria-label). */
export function GameClock({ ms }: { ms: number }) {
  const [value, setValue] = useState(ms);
  const shown = useRef(ms);

  useEffect(() => {
    const start = shown.current;
    if (start === ms) return undefined;
    const animate = typeof window.matchMedia === "function"
      && window.matchMedia("(prefers-reduced-motion: no-preference)").matches;
    let frame = 0;
    // O relógio começa no primeiro quadro: o carimbo do quadro pode ser anterior a este efeito, e
    // contar dele faria o número recuar antes de subir.
    let t0: number | null = null;
    const step = (now: number) => {
      t0 ??= now;
      const p = animate ? Math.min(1, Math.max(0, (now - t0) / GAME_CLOCK_MS)) : 1;
      const next = p >= 1 ? ms : start + (ms - start) * easeOut(p);
      shown.current = next;
      setValue(next);
      if (p < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [ms]);

  return <span className="game-clock">{formatGameTime(value)}</span>;
}
