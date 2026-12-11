import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { RegionPicker } from "./RegionPicker";
import { DEFAULT_REGION, REGIONS } from "./regions";

describe("seletor de servidor da busca", () => {
  it("abre pelo teclado, mostra o escolhido e os que ainda não funcionam, e devolve o foco ao fechar", () => {
    const onChange = vi.fn();
    render(<RegionPicker region={DEFAULT_REGION} onChange={onChange} />);
    const button = screen.getByRole("button", { name: "Servidor: BR (Brasil)" });
    expect(button).toHaveAttribute("aria-expanded", "false");

    fireEvent.keyDown(button, { key: "ArrowDown" });
    const list = screen.getByRole("listbox", { name: "Servidor" });
    expect(list).toHaveFocus();
    expect(button).toHaveAttribute("aria-expanded", "true");
    const options = within(list).getAllByRole("option");
    expect(options).toHaveLength(REGIONS.length);
    expect(options[0]).toHaveAttribute("aria-selected", "true");
    expect(options[0]).toHaveTextContent("BRBrasil");
    expect(options[3]).toHaveAttribute("aria-disabled", "true");
    expect(options[3]).toHaveTextContent("NAAmérica do NorteEm breve");

    // Andar e escolher um que ainda não funciona não muda nada; a letra pula para a sigla.
    fireEvent.keyDown(list, { key: "End" });
    expect(list).toHaveAttribute("aria-activedescendant", options.at(-1)?.id);
    fireEvent.keyDown(list, { key: "k" });
    expect(list).toHaveAttribute("aria-activedescendant", options.find((o) => o.textContent?.startsWith("KR"))?.id);
    fireEvent.keyDown(list, { key: "Enter" });
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole("listbox")).toBeInTheDocument();

    fireEvent.keyDown(list, { key: "Home" });
    fireEvent.keyDown(list, { key: "Enter" });
    expect(onChange).toHaveBeenCalledWith(DEFAULT_REGION);
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(button).toHaveFocus();

    fireEvent.click(button);
    fireEvent.keyDown(screen.getByRole("listbox"), { key: "Escape" });
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(button).toHaveFocus();
  });
});
