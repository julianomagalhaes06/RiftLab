import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { GlossaryDisclosure, GlossaryTerms } from "./GlossaryDisclosure";

describe("Glossário curto", () => {
  it("sem saber o momento mostra todos os termos, com uma definição curta cada", () => {
    const { container } = render(<GlossaryTerms />);
    expect(container.querySelectorAll("dt")).toHaveLength(6);
    for (const definition of container.querySelectorAll("dd")) {
      expect((definition.textContent ?? "").length).toBeLessThanOrEqual(130);
    }
  });

  it("os termos do late game só aparecem em análise de late game", () => {
    const { rerender } = render(<GlossaryTerms late={false} />);
    expect(screen.queryByText("Padrão do campeão")).not.toBeInTheDocument();
    expect(screen.getByText("Item principal")).toBeInTheDocument();
    rerender(<GlossaryTerms late />);
    expect(screen.getByText("Padrão do campeão")).toBeInTheDocument();
    expect(screen.getByText(/Não é chance de vitória/)).toBeInTheDocument();
  });

  it("começa fechado e abre pelo resumo nativo", () => {
    render(<GlossaryDisclosure />);
    expect(screen.getByText("Glossário").closest("details")).not.toHaveAttribute("open");
  });
});
