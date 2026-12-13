import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Menu } from "./Menu";

describe("Menu", () => {
  it("abre com o foco no primeiro item, navega por setas, escolhe e devolve o foco", () => {
    const first = vi.fn();
    const second = vi.fn();
    render(<Menu label="Mais ações" icon="more" iconOnly items={[{ label: "Ver", onSelect: first }, { label: "Apagar", danger: true, onSelect: second }]} />);
    const trigger = screen.getByRole("button", { name: "Mais ações" });
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    const items = screen.getAllByRole("menuitem");
    expect(items[0]).toHaveFocus();
    fireEvent.keyDown(items[0], { key: "ArrowDown" });
    expect(items[1]).toHaveFocus();
    fireEvent.keyDown(items[1], { key: "ArrowDown" });
    expect(items[0]).toHaveFocus();
    fireEvent.keyDown(items[0], { key: "End" });
    expect(items[1]).toHaveFocus();
    fireEvent.click(items[1]);
    expect(second).toHaveBeenCalledOnce();
    expect(first).not.toHaveBeenCalled();
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("fecha com um toque fora", () => {
    render(<><Menu label="Exportar" items={[{ label: "Baixar" }]} /><p>fora</p></>);
    fireEvent.click(screen.getByRole("button", { name: "Exportar" }));
    expect(screen.getByRole("menu", { name: "Exportar" })).toBeInTheDocument();
    fireEvent.pointerDown(screen.getByText("fora"));
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });
});
