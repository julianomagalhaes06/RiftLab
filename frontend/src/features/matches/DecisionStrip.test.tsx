import { render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { DecisionSummary } from "../../shared/api/client";
import { RouterProvider } from "../../shared/router/RouterProvider";
import { decisionSummary } from "../../test/mockApi";
import { DecisionStrip } from "./DecisionStrip";

const d = (overrides: Record<string, unknown>) => decisionSummary(overrides) as unknown as DecisionSummary;
const DECISIONS = [
  d({ decisionId: "d3", mainItemOrdinal: 3, eligible: true, timestampMs: 1_630_000 }),
  d({ decisionId: "d1", mainItemOrdinal: 1, eligible: false, timestampMs: 730_000 }),
  d({ decisionId: "d2", mainItemOrdinal: 2, eligible: false, timestampMs: 1_183_000, anchorTimestampMs: 1_150_000 }),
];

afterEach(() => window.history.replaceState(null, "", "/"));

function show(currentId: string, decisions = DECISIONS) {
  return render(<RouterProvider><DecisionStrip currentId={currentId} decisions={decisions} /></RouterProvider>);
}

describe("faixa de compras da decisão", () => {
  it("passos iguais em ordem de tempo: casa do item, horário e se tem análise", () => {
    show("d2");
    const nav = screen.getByRole("navigation", { name: "Outras compras deste participante" });
    const steps = within(within(nav).getByRole("list")).getAllByRole("link");
    expect(steps.map((s) => s.getAttribute("aria-label"))).toEqual([
      "1º item em 12:10, sem análise",
      "2º item em 19:10, sem análise (atual)", // âncora de compromisso, não o fim da compra
      "3º item em 27:10, analisável",
    ]);
    expect(steps[1]).toHaveAttribute("aria-current", "true");
    expect(steps[2]).toHaveClass("decision-strip__item--on");
    expect(steps[0]).not.toHaveClass("decision-strip__item--on");
    expect(steps.map((s) => s.textContent)).toEqual(["1º12:10sem análise", "2º19:10sem análise", "3º27:10analisável"]);
    // O realce único fica no passo atual (índice 1).
    expect(nav.querySelector<HTMLElement>(".decision-strip__marker")?.style.getPropertyValue("--at")).toBe("1");
    expect(screen.getByRole("link", { name: "Compra anterior (12:10)" })).toHaveAttribute("href", "/decisions/d1");
    expect(screen.getByRole("link", { name: "Próxima compra (27:10)" })).toHaveAttribute("href", "/decisions/d3");
  });

  it("nas pontas, a seta sem destino não é link; no modo análise os links continuam nele", () => {
    window.history.replaceState(null, "", "/decisions/d3?mode=analysis");
    show("d3");
    expect(screen.queryByRole("link", { name: /Próxima compra/ })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Compra anterior (19:10)" })).toHaveAttribute("href", "/decisions/d2?mode=analysis");
  });

  it("com uma compra só, não há faixa", () => {
    show("d1", [DECISIONS[1]]);
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
  });
});
