import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { DecisionState, DecisionSummary, MatchParticipant } from "../../shared/api/client";
import { RouterProvider } from "../../shared/router/RouterProvider";
import { decisionState, decisionSummary } from "../../test/mockApi";
import { coverageChip, earlyItemOnly } from "./coverage";
import { CoverageNotice } from "./CoverageNotice";

const KAYLE = {
  participantId: 1, championId: 10, team: 100, role: "TOP",
  champion: { name: "Kayle", dataDragonVersion: "16.23.1", imageFile: "Kayle.png" },
} as unknown as MatchParticipant;

const early = (overrides: Record<string, unknown> = {}) => decisionState({
  decisionId: "d2", eligible: false, mainItemOrdinal: 2, timestampMs: 1_183_000,
  reasons: [{ code: "OUT_OF_SCOPE", subReasons: ["ROLE_OUT_OF_SCOPE", "CHAMPION_OUT_OF_SCOPE"] }],
  ...overrides,
}) as unknown as DecisionState;

const summary = (overrides: Record<string, unknown>) => decisionSummary(overrides) as unknown as DecisionSummary;

function show(decision: DecisionState, decisions: DecisionSummary[] | null, own = true) {
  return render(
    <RouterProvider>
      <CoverageNotice decision={decision} decisions={decisions} participant={KAYLE} patch="16.23" own={own} />
    </RouterProvider>,
  );
}

describe("cartão da cobertura de uma compra sem análise", () => {
  it("1º ou 2º item fora dos atiradores: trilha de seis casas, esta compra e as analisadas", () => {
    show(early(), [summary({ decisionId: "d1", eligible: false, mainItemOrdinal: 1, timestampMs: 1_048_000 }), summary({ decisionId: "d2", eligible: false, mainItemOrdinal: 2, timestampMs: 1_183_000 })]);
    const card = screen.getByRole("note", { name: "Hoje o modelo analisa a partir do 3º item" });
    const slots = within(card).getAllByRole("listitem");
    expect(slots.map((s) => s.textContent)).toEqual([
      "1º1º item: ainda não analisado",
      "esta compra2º2º item: ainda não analisado (esta compra)",
      "3º3º item: analisado",
      "4º4º item: analisado",
      "5º5º item: analisado",
      "6º6º item: analisado",
    ]);
    expect(within(slots[1]).getByTestId("champion-portrait")).toBeInTheDocument();
    // Sem compra analisável e sem 3º item: diz isso e leva ao trajeto de compras.
    expect(card).toHaveTextContent("Nesta partida, você não chegou ao 3º item.");
    expect(within(card).getByRole("link", { name: /Ver o trajeto de compras/ })).toHaveAttribute("href", "/matches/DEMO-0008?participant=1&aba=compras");
    // Nada dos códigos técnicos de antes.
    expect(card).not.toHaveTextContent(/recorte|OUT_OF_SCOPE/);
  });

  it("com uma compra analisável na partida, o próximo passo leva direto a ela", () => {
    show(early(), [
      summary({ decisionId: "d2", eligible: false, mainItemOrdinal: 2, timestampMs: 1_183_000 }),
      summary({ decisionId: "d3", eligible: true, mainItemOrdinal: 3, timestampMs: 1_630_000 }),
    ]);
    expect(screen.getByRole("link", { name: /Analisar o 3º item \(27:10\)/ })).toHaveAttribute("href", "/decisions/d3");
    expect(screen.queryByText(/não chegou ao 3º item/)).not.toBeInTheDocument();
  });

  it("de outro jogador, fala do campeão; enquanto a partida carrega, não arrisca o próximo passo", () => {
    const { unmount } = show(early(), [], false);
    expect(screen.getByText("Nesta partida, Kayle não chegou ao 3º item.")).toBeInTheDocument();
    unmount();
    show(early(), null);
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("patch antigo, inventário incerto ou motivo neutro: uma linha com ícone, sem trilha", () => {
    const patch = early({ reasons: [{ code: "OUT_OF_SCOPE", subReasons: ["PATCH_OUT_OF_SCOPE", "ROLE_OUT_OF_SCOPE"] }] });
    expect(earlyItemOnly(patch)).toBe(false);
    const { unmount } = show(patch, []);
    expect(screen.getByRole("note", { name: "Hoje o modelo analisa só os dois patches mais recentes; esta partida é do 16.23." })).toBeInTheDocument();
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
    unmount();

    const uncertain = early({ reasons: [{ code: "INVENTORY_UNCERTAIN", subReasons: ["ITEM_UNKNOWN"] }] });
    expect(coverageChip(uncertain)).toBe("Sem análise");
    expect(coverageChip(early())).toBe("Fora da cobertura");
    show(uncertain, []);
    const note = screen.getByRole("note", { name: /Não deu para reconstruir com segurança/ });
    expect(note).toHaveTextContent("Detalhe: item desconhecido no catálogo.");
  });

  it("1º item fora da cobertura e com inventário incerto: a mesma trilha do 2º item", () => {
    // Gragas, 1º item às 8:02: cobertura e o desfazer do amuleto. Antes caía na linha simples.
    const first = early({
      decisionId: "d1",
      mainItemOrdinal: 1,
      reasons: [
        { code: "OUT_OF_SCOPE", subReasons: ["ROLE_OUT_OF_SCOPE", "CHAMPION_OUT_OF_SCOPE"] },
        { code: "INVENTORY_UNCERTAIN", subReasons: ["UNDO_UNCORRELATED"] },
      ],
    });
    expect(earlyItemOnly(first)).toBe(true);
    expect(coverageChip(first)).toBe("Fora da cobertura");
    show(first, [summary({ decisionId: "d3", eligible: true, mainItemOrdinal: 3, timestampMs: 1_241_000 })]);
    const card = screen.getByRole("note", { name: "Hoje o modelo analisa a partir do 3º item" });
    expect(within(card).getAllByRole("listitem")[0]).toHaveTextContent("1º item: ainda não analisado (esta compra)");
    expect(card).not.toHaveTextContent(/reconstruir|desfazer/);
    expect(within(card).getByRole("link", { name: /Analisar o 3º item \(20:41\)/ })).toHaveAttribute("href", "/decisions/d3");
  });

  it("do 3º item em diante, inventário incerto não vira culpa da cobertura", () => {
    // Extração antiga do Gragas: 4º item com inventário incerto ainda listava campeão e rota.
    const late = early({
      mainItemOrdinal: 4,
      reasons: [
        { code: "INVENTORY_UNCERTAIN", subReasons: ["UNDO_UNCORRELATED"] },
        { code: "OUT_OF_SCOPE", subReasons: ["ROLE_OUT_OF_SCOPE", "CHAMPION_OUT_OF_SCOPE"] },
      ],
    });
    expect(coverageChip(late)).toBe("Sem análise");
    show(late, []);
    const note = screen.getByRole("note", { name: /Não deu para reconstruir com segurança/ });
    expect(note).not.toHaveTextContent(/a partir do 3º item/);
    // Patch fora da janela continua valendo no 3º item em diante.
    const old = early({ mainItemOrdinal: 4, reasons: [{ code: "OUT_OF_SCOPE", subReasons: ["PATCH_OUT_OF_SCOPE", "ROLE_OUT_OF_SCOPE"] }] });
    expect(coverageChip(old)).toBe("Fora da cobertura");
  });
});
