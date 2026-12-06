import "@testing-library/jest-dom/vitest";
import { afterEach } from "vitest";

// Buscas recentes (CC-1208) ficam no localStorage: um teste não herda as do anterior.
afterEach(() => {
  window.localStorage.clear();
});

// jsdom não implementa scroll: troca de rota chama window.scrollTo, que sem isto logaria
// "Not implemented" no console a cada teste.
window.scrollTo = () => {};

// jsdom não implementa o modal nativo (<dialog>.showModal/close): o mínimo para os testes do
// "Continue aprendendo" (abrir, fechar e o evento close).
if (typeof HTMLDialogElement !== "undefined" && !HTMLDialogElement.prototype.showModal) {
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    this.open = false;
    this.dispatchEvent(new Event("close"));
  };
}
