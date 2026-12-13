import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMockApi, json, type MockApi } from "../../test/mockApi";
import { AssistantDock } from "./AssistantDock";
import { looksLikeQuestion } from "./assistantText";

const ANALYSIS = "33333333-3333-4333-8333-333333333333";
const FACT = { id: "trigger:3033:m", kind: "TRIGGER", title: "Gatilho de Lembrete Mortal", text: "O time inimigo tem 3 campeões com cura no kit." };

let mock: MockApi;
beforeEach(() => {
  mock = createMockApi();
  vi.stubGlobal("fetch", mock.fetch);
});
afterEach(() => vi.unstubAllGlobals());

function openWith(text: string) {
  fireEvent.click(screen.getByRole("button", { name: "Abrir assistente" }));
  fireEvent.change(screen.getByLabelText("Mensagem para o assistente"), { target: { value: text } });
  fireEvent.click(screen.getByRole("button", { name: "Enviar" }));
}

describe("Assistente da decisão", () => {
  // 13/12/2026: o gesto da roda não fica preso à página ao entrar no painel (nem à conversa ao sair).
  describe("rolagem segue o ponteiro", () => {
    function openPanel() {
      render(<AssistantDock questionAnalysisId={ANALYSIS} onObjective={async () => "ok"} />);
      fireEvent.click(screen.getByRole("button", { name: "Abrir assistente" }));
      const panel = screen.getByRole("dialog", { name: "Assistente" });
      const log = screen.getByRole("list", { name: "Conversa com o assistente" });
      Object.defineProperty(log, "scrollHeight", { configurable: true, value: 1000 });
      Object.defineProperty(log, "clientHeight", { configurable: true, value: 200 });
      log.scrollTo = ((options: ScrollToOptions) => { log.scrollTop = options.top ?? 0; }) as typeof log.scrollTo;
      log.scrollTop = 0;
      return { panel, log };
    }

    afterEach(() => document.documentElement.classList.remove("scroll-held"));

    it("a roda sobre o painel rola a conversa, nunca a página, e para no fim", () => {
      const { panel, log } = openPanel();
      const wheel = (deltaY: number) => {
        const event = new WheelEvent("wheel", { deltaY, bubbles: true, cancelable: true });
        panel.dispatchEvent(event);
        return event;
      };
      expect(wheel(30).defaultPrevented).toBe(true);
      expect(log.scrollTop).toBe(30);
      for (let i = 0; i < 40; i++) wheel(30);
      expect(log.scrollTop).toBe(800);
      wheel(-25);
      expect(log.scrollTop).toBe(775);
      // Ctrl+roda é zoom do navegador: não é interceptado.
      const zoom = new WheelEvent("wheel", { deltaY: 30, ctrlKey: true, bubbles: true, cancelable: true });
      panel.dispatchEvent(zoom);
      expect(zoom.defaultPrevented).toBe(false);
      expect(log.scrollTop).toBe(775);
    });

    it("com o mouse em cima do painel a página fica parada; ao sair ou fechar, volta a rolar", () => {
      const { panel } = openPanel();
      const root = document.documentElement;
      fireEvent.pointerEnter(panel, { pointerType: "touch" });
      expect(root).not.toHaveClass("scroll-held");
      fireEvent.pointerEnter(panel, { pointerType: "mouse" });
      expect(root).toHaveClass("scroll-held");
      fireEvent.pointerLeave(panel, { pointerType: "mouse" });
      expect(root).not.toHaveClass("scroll-held");
      fireEvent.pointerEnter(panel, { pointerType: "mouse" });
      fireEvent.click(within(panel).getByRole("button", { name: "Fechar assistente" }));
      expect(root).not.toHaveClass("scroll-held");
    });
  });

  it("separa pergunta de objetivo pelo jeito da frase", () => {
    expect(looksLikeQuestion("Por que não armadura?")).toBe(true);
    expect(looksLikeQuestion("vale fazer Zhonya aqui")).toBe(true);
    expect(looksLikeQuestion("quero sobreviver mais")).toBe(false);
  });

  it("sem pergunta nem objetivo disponíveis, não aparece", () => {
    const { container } = render(<AssistantDock questionAnalysisId={null} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("pergunta vai para os fatos da decisão e mostra de onde veio a resposta", async () => {
    mock.on("POST", /\/explanation$/, () => json(200, {
      analysisId: ANALYSIS,
      version: "explanation_v3",
      provider: "LOCAL_MODEL",
      status: "SELECTED",
      sentences: [{ text: FACT.text, sources: [FACT.id] }],
      facts: [FACT],
      reasonCodes: [],
    }));
    render(<AssistantDock questionAnalysisId={ANALYSIS} onObjective={async () => "ok"} />);
    openWith("Por que não armadura?");
    expect(await screen.findByText(FACT.text)).toBeInTheDocument();
    expect(screen.getByText("Fatos desta decisão escolhidos pelo modelo para a sua pergunta.")).toBeInTheDocument();
    expect(mock.callsTo("POST", /\/explanation$/)[0].body).toEqual({ question: "Por que não armadura?" });
    expect(mock.callsTo("POST", /objectives\/interpret/)).toHaveLength(0);
  });

  it("texto que não vira objetivo explica o motivo e oferece responder como pergunta", async () => {
    mock.on("POST", /objectives\/interpret/, () =>
      json(200, { status: "NEEDS_INPUT", objective: null, parserVersion: "rules_v1", provider: "RULES", reasonCodes: ["AMBIGUOUS_OR_OUT_OF_SCOPE"] }),
    );
    mock.on("POST", /\/explanation$/, () => json(200, {
      analysisId: ANALYSIS,
      version: "explanation_v3",
      provider: "RULES",
      status: "DETERMINISTIC",
      sentences: [{ text: FACT.text, sources: [FACT.id] }],
      facts: [FACT],
      reasonCodes: ["QUESTION_NOT_COVERED"],
    }));
    const onObjective = vi.fn(async () => "ok");
    render(<AssistantDock questionAnalysisId={ANALYSIS} onObjective={onObjective} />);
    openWith("dano e vida ao mesmo tempo");
    expect(await screen.findByText(/não fala da compra\. O objetivo não mudou\./)).toBeInTheDocument();
    // As prioridades passam da saudação para o "não entendi": um grupo só na conversa.
    expect(screen.getAllByRole("button", { name: "Dano" })).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Responder como pergunta" }));
    expect(await screen.findByText("Nenhum fato desta decisão responde diretamente. Este é o resumo.")).toBeInTheDocument();
    expect(onObjective).not.toHaveBeenCalled();
  });

  it("as opções diretas aplicam o objetivo sem passar pelo interpretador", async () => {
    const onObjective = vi.fn(async () => "Pronto: a comparação agora usa o objetivo Sobrevivência.");
    render(<AssistantDock questionAnalysisId={null} objective={{ priority: "BALANCED" }} onObjective={onObjective} />);
    fireEvent.click(screen.getByRole("button", { name: "Abrir assistente" }));
    expect(screen.getByRole("button", { name: "Equilibrado" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "Sobrevivência" }));
    expect(await screen.findByText("Pronto: a comparação agora usa o objetivo Sobrevivência.")).toBeInTheDocument();
    expect(onObjective).toHaveBeenCalledWith({ priority: "SURVIVAL" });
    // O botão clicado ficou desativado durante a espera: o foco volta à caixa de texto e o Esc,
    // de qualquer lugar, fecha o chat e devolve o foco à bolinha.
    expect(screen.getByLabelText("Mensagem para o assistente")).toHaveFocus();
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Assistente" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Abrir assistente" })).toHaveFocus();
    expect(mock.callsTo("POST", /objectives\/interpret/)).toHaveLength(0);
  });
});
