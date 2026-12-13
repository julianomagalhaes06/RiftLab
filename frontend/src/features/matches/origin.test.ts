import { describe, expect, it } from "vitest";
import { backTarget, cameFromPlayer } from "./origin";

describe("Voltar da partida", () => {
  it("leva à área de onde a partida foi aberta", () => {
    expect(backTarget("diario")).toEqual({ to: "/diario", label: "Voltar ao Diário" });
    expect(backTarget("campeoes")).toEqual({ to: "/campeoes", label: "Voltar a Campeões" });
    expect(backTarget(null)).toEqual({ to: "/historico", label: "Voltar ao Histórico" });
    expect(backTarget("desconhecida")).toEqual({ to: "/historico", label: "Voltar ao Histórico" });
    expect(cameFromPlayer("diario")).toBe(false);
  });
});
