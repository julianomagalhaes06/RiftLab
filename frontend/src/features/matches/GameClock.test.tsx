import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GAME_CLOCK_MS, GameClock } from "./GameClock";

function motion(allowed: boolean) {
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: allowed && query.includes("no-preference"), media: query }));
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("relógio do momento", () => {
  it("mostra o horário já na primeira pintura", () => {
    motion(true);
    render(<GameClock ms={872_000} />);
    expect(screen.getByText("14:32")).toBeInTheDocument();
  });

  it("conta subindo até o horário do momento seguinte e para nele", () => {
    motion(true);
    vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance"] });
    const { container, rerender } = render(<GameClock ms={872_000} />);
    rerender(<GameClock ms={1_554_000} />);
    act(() => vi.advanceTimersByTime(GAME_CLOCK_MS / 3));
    const [m, s] = (container.textContent ?? "").split(":").map(Number);
    const midway = m * 60 + s;
    expect(midway).toBeGreaterThan(872);
    expect(midway).toBeLessThan(1554);
    act(() => vi.advanceTimersByTime(GAME_CLOCK_MS));
    expect(container).toHaveTextContent("25:54");
  });

  it("o primeiro quadro não recua, mesmo com o carimbo do quadro antes do início", () => {
    motion(true);
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => frames.push(cb));
    vi.stubGlobal("cancelAnimationFrame", () => undefined);
    const { container, rerender } = render(<GameClock ms={872_000} />);
    const before = performance.now();
    rerender(<GameClock ms={1_554_000} />);
    // Quadro com carimbo de 50 ms antes do efeito, como o navegador às vezes entrega.
    act(() => frames.shift()?.(before - 50));
    expect(container).toHaveTextContent("14:32");
    act(() => frames.shift()?.(before - 50 + GAME_CLOCK_MS));
    expect(container).toHaveTextContent("25:54");
  });

  it("conta descendo ao voltar para um momento anterior", () => {
    motion(true);
    vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance"] });
    const { container, rerender } = render(<GameClock ms={1_554_000} />);
    rerender(<GameClock ms={872_000} />);
    act(() => vi.advanceTimersByTime(GAME_CLOCK_MS / 3));
    const [m] = (container.textContent ?? "").split(":").map(Number);
    expect(m).toBeLessThan(25);
    expect(m).toBeGreaterThan(14);
    act(() => vi.advanceTimersByTime(GAME_CLOCK_MS));
    expect(container).toHaveTextContent("14:32");
  });

  it("com movimento reduzido troca direto, sem valores intermediários", () => {
    motion(false);
    vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance"] });
    const { container, rerender } = render(<GameClock ms={872_000} />);
    rerender(<GameClock ms={1_554_000} />);
    act(() => vi.advanceTimersByTime(20));
    expect(container).toHaveTextContent("25:54");
  });
});
