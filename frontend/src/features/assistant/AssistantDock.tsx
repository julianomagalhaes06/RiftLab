import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import {
  api,
  type ExplanationResult,
  type ObjectiveForm,
  type ObjectiveInterpretation,
} from "../../shared/api/client";
import { GameIcon } from "../../shared/ui/GameIcon";
import { NEEDS_INPUT_TEXT, OBJECTIVES, TEXT_LIMIT, objectiveLabel } from "../objectives/objectiveText";
import "../objectives/objective-chat.css";
import { looksLikeQuestion } from "./assistantText";
import "./assistant.css";

/**
 * Assistente flutuante da decisão (05/12/2026): uma bolinha fixa que acompanha a rolagem abre um
 * chat com o modelo local. Ele faz duas coisas, sempre com o que a análise já tem:
 * - troca o objetivo (o interpretador propõe UMA das quatro prioridades e a pessoa confirma);
 * - responde perguntas sobre a decisão de late game (o modelo escolhe os fatos que respondem).
 * Nada aqui escolhe item: o objetivo só reordena candidatos legais e a resposta é feita de fatos.
 */

const INTERPRET_TIMEOUT_MS = 16000;
const ANSWER_TIMEOUT_MS = 75000;
const OBJECTIVE_SUGGESTIONS = ["Quero sobreviver mais", "Preciso de mais dano", "Quero usar mais habilidades"] as const;
const QUESTION_SUGGESTIONS = ["Por que não um item de Resistência Mágica?", "O que pesou nesta escolha?"] as const;


function answerNote(result: ExplanationResult): string {
  const codes = result.reasonCodes ?? [];
  if (result.status === "SELECTED") return "Fatos desta decisão escolhidos pelo modelo para a sua pergunta.";
  if (codes.includes("QUESTION_NOT_COVERED")) return "Nenhum fato desta decisão responde diretamente. Este é o resumo.";
  if (codes.includes("TIMEOUT")) return "O modelo não respondeu a tempo. Este é o resumo dos fatos.";
  if (codes.includes("MODEL_DISABLED")) return "O modelo está desligado. Este é o resumo dos fatos.";
  return "O modelo não conseguiu escolher os fatos. Este é o resumo.";
}

type Message =
  | { id: number; role: "user"; text: string }
  | { id: number; role: "assistant"; kind: "text"; text: string }
  | { id: number; role: "assistant"; kind: "proposal"; result: ObjectiveInterpretation }
  | { id: number; role: "assistant"; kind: "answer"; result: ExplanationResult }
  | { id: number; role: "assistant"; kind: "fallback"; text: string; phrase: string };

type NewMessage = Message extends infer M ? (M extends Message ? Omit<M, "id"> : never) : never;

export interface AssistantProps {
  /** Análise de late game sobre a qual responder perguntas; null quando não há perguntas. */
  questionAnalysisId: string | null;
  /** Objetivo atual (marcado nas opções diretas). */
  objective?: ObjectiveForm;
  /** Aplica um objetivo e devolve a frase de resposta; ausente quando não há troca de objetivo. */
  onObjective?: (objective: ObjectiveForm) => Promise<string>;
}

export function AssistantDock({ questionAnalysisId, objective, onObjective }: AssistantProps) {
  const canAsk = questionAnalysisId != null;
  const canObjective = onObjective != null;
  const panelId = useId();
  const titleId = useId();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState<null | "interpreting" | "answering" | "applying">(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [activeProposal, setActiveProposal] = useState<number | null>(null);
  const nextId = useRef(1);
  const controller = useRef<AbortController | null>(null);
  const fab = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const log = useRef<HTMLOListElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const returnFocus = useRef(false);

  useEffect(() => () => controller.current?.abort(), []);
  useEffect(() => {
    if (open) input.current?.focus();
  }, [open]);
  // Esc fecha de qualquer lugar: um botão clicado fica desativado enquanto aplica e o foco
  // escapa para a página, então o atalho não pode depender de o foco estar no painel.
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Escape") return;
      returnFocus.current = true;
      setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);
  // Fechado o painel, o foco volta à bolinha depois que ele sai da tela (não durante o fechamento:
  // em máquina lenta, o foco podia ser mexido entre um passo e outro).
  useEffect(() => {
    if (!open && returnFocus.current) {
      returnFocus.current = false;
      fab.current?.focus();
    }
  }, [open]);
  // Terminada a espera, se o foco saiu do painel (botão desativado), ele volta para a caixa de texto.
  useEffect(() => {
    if (open && busy === null && panel.current && !panel.current.contains(document.activeElement)) input.current?.focus();
  }, [open, busy]);
  useEffect(() => {
    const element = log.current;
    if (element) element.scrollTop = element.scrollHeight;
  }, [messages, busy]);
  // Rolagem segue o ponteiro (13/12/2026). O navegador prende o gesto da roda (sobretudo o do
  // touchpad, com inércia) ao primeiro elemento que rolou: começar na página e entrar no painel
  // seguia rolando a página, e o inverso também. Aqui, a roda sobre o painel sempre rola a conversa
  // por este código (o navegador nunca começa a rolá-la, então não prende o gesto nela) e a página
  // fica parada enquanto o mouse estiver em cima; fora do painel, a página rola normalmente.
  useEffect(() => {
    const box = panel.current;
    const list = log.current;
    if (!open || !box || !list) return undefined;
    const root = document.documentElement;
    let target = list.scrollTop;
    let frame = 0;
    const glide = () => {
      const left = target - list.scrollTop;
      if (Math.abs(left) < 1) {
        list.scrollTo({ top: target, behavior: "instant" });
        frame = 0;
        return;
      }
      list.scrollTo({ top: list.scrollTop + left * 0.35, behavior: "instant" });
      frame = requestAnimationFrame(glide);
    };
    const onWheel = (event: WheelEvent) => {
      if (event.ctrlKey) return; // zoom da página
      // Caixa de texto com rolagem própria (mensagem longa): rola ela, como de costume.
      const area = event.target instanceof Element ? event.target.closest("textarea") : null;
      if (area && area.scrollHeight > area.clientHeight) return;
      if (event.cancelable) event.preventDefault();
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? list.clientHeight : 1;
      const dy = event.deltaY * unit;
      if (!frame) target = list.scrollTop;
      target = Math.max(0, Math.min(list.scrollHeight - list.clientHeight, target + dy));
      // Touchpad (passos pequenos) e movimento reduzido: direto. Roda do mouse: desliza até o alvo.
      const glides = Math.abs(dy) >= 40 && window.matchMedia?.("(prefers-reduced-motion: no-preference)").matches;
      if (!glides) {
        cancelAnimationFrame(frame);
        frame = 0;
        list.scrollTo({ top: target, behavior: "instant" });
      } else if (!frame) {
        frame = requestAnimationFrame(glide);
      }
    };
    const hold = (event: PointerEvent) => {
      if (event.pointerType === "mouse") root.classList.add("scroll-held");
    };
    const release = () => root.classList.remove("scroll-held");
    box.addEventListener("wheel", onWheel, { passive: false });
    box.addEventListener("pointerenter", hold);
    box.addEventListener("pointerleave", release);
    return () => {
      box.removeEventListener("wheel", onWheel);
      box.removeEventListener("pointerenter", hold);
      box.removeEventListener("pointerleave", release);
      cancelAnimationFrame(frame);
      release();
    };
  }, [open]);

  if (!canAsk && !canObjective) return null;

  const greeting = canAsk && canObjective
    ? "Posso mudar o objetivo desta análise ou responder perguntas sobre esta compra, sempre com os fatos da partida."
    : canAsk
      ? "Pergunte sobre esta decisão. Eu respondo com os fatos da partida."
      : "Qual é o seu objetivo nesta compra? Escreva com suas palavras ou escolha uma opção.";

  function push(message: NewMessage): number {
    const id = nextId.current++;
    setMessages((current) => [...current, { ...message, id } as Message]);
    return id;
  }

  function close() {
    returnFocus.current = true;
    setOpen(false);
  }

  async function run<T>(kind: "interpreting" | "answering", timeoutMs: number, call: (signal: AbortSignal) => Promise<T>): Promise<{ value?: T; timedOut: boolean }> {
    controller.current?.abort();
    const own = new AbortController();
    controller.current = own;
    const timer = window.setTimeout(() => own.abort(), timeoutMs);
    setBusy(kind);
    try {
      return { value: await call(own.signal), timedOut: false };
    } catch {
      return { timedOut: own.signal.aborted };
    } finally {
      window.clearTimeout(timer);
      if (controller.current === own) setBusy(null);
    }
  }

  async function ask(phrase: string) {
    if (!questionAnalysisId) return;
    const { value, timedOut } = await run("answering", ANSWER_TIMEOUT_MS, (signal) =>
      api.explainAnalysis(questionAnalysisId, phrase, signal),
    );
    if (value) push({ role: "assistant", kind: "answer", result: value });
    else push({ role: "assistant", kind: "text", text: timedOut ? "O modelo demorou demais para responder. Tente de novo em instantes." : "O modelo não respondeu agora. Tente de novo em instantes." });
  }

  async function interpret(phrase: string) {
    const { value, timedOut } = await run("interpreting", INTERPRET_TIMEOUT_MS, (signal) =>
      api.interpretObjective(phrase, signal),
    );
    if (value?.status === "INTERPRETED" && value.objective) {
      setActiveProposal(push({ role: "assistant", kind: "proposal", result: value }));
      return;
    }
    const reason = value
      ? (value.reasonCodes ?? []).map((code) => NEEDS_INPUT_TEXT[code]).find(Boolean) ?? NEEDS_INPUT_TEXT.AMBIGUOUS_OR_OUT_OF_SCOPE
      : timedOut ? NEEDS_INPUT_TEXT.TIMEOUT : NEEDS_INPUT_TEXT.PROVIDER_ERROR;
    push({ role: "assistant", kind: "fallback", text: reason, phrase });
  }

  async function apply(next: ObjectiveForm) {
    if (!onObjective) return;
    setActiveProposal(null);
    setBusy("applying");
    try {
      push({ role: "assistant", kind: "text", text: await onObjective(next) });
    } catch {
      push({ role: "assistant", kind: "text", text: "Não consegui aplicar o objetivo agora. Tente de novo." });
    } finally {
      setBusy(null);
    }
  }

  function send(raw: string) {
    const phrase = raw.trim();
    if (!phrase || busy) return;
    push({ role: "user", text: phrase });
    setText("");
    setActiveProposal(null);
    if (canAsk && (!canObjective || looksLikeQuestion(phrase))) void ask(phrase);
    else void interpret(phrase);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    send(text);
  }

  const started = messages.some((message) => message.role === "user");
  // As quatro prioridades aparecem numa mensagem só: a última que as oferece (o "não entendi"
  // mais recente ou, sem ele, a saudação), para não repetir grupos iguais na conversa.
  const lastFallback = messages.reduce<number | null>((last, message) => (message.role === "assistant" && message.kind === "fallback" ? message.id : last), null);
  const directOptions = canObjective ? (
    <div className="assistant-panel__direct" role="group" aria-label="Escolher o objetivo direto">
      {OBJECTIVES.map((option) => (
        <button
          key={option.value}
          type="button"
          className="assistant-panel__option"
          aria-pressed={objective?.priority === option.value}
          title={option.hint}
          disabled={busy !== null}
          onClick={() => { push({ role: "user", text: option.label }); void apply({ priority: option.value }); }}
        >
          {option.label}
        </button>
      ))}
    </div>
  ) : null;

  const busyText = busy === "answering"
    ? "Escolhendo os fatos que respondem…"
    : busy === "applying" ? "Aplicando o objetivo…" : "Pensando…";

  // Portal no body: fora das camadas da página (painéis e rodapé), a bolinha fica sempre por cima.
  return createPortal(
    <>
      {open ? (
        <div id={panelId} className="assistant-panel" role="dialog" aria-modal="false" aria-labelledby={titleId} ref={panel}>
          <div className="assistant-panel__head">
            <span className="assistant-panel__avatar" aria-hidden="true"><GameIcon name="chat" size={18} /></span>
            <div>
              <p id={titleId} className="assistant-panel__title">Assistente</p>
              <p className="assistant-panel__sub">Responde com os fatos desta decisão; não escolhe item por você.</p>
            </div>
            <button type="button" className="assistant-panel__close" aria-label="Fechar assistente" onClick={close}>
              <GameIcon name="close" size={18} />
            </button>
          </div>

          <ol ref={log} className="objective-chat__log assistant-panel__log" aria-live="polite" aria-label="Conversa com o assistente">
            <li className="objective-chat__msg objective-chat__msg--assistant">
              <p>{greeting}</p>
              {lastFallback === null ? directOptions : null}
            </li>
            {messages.map((message) => (
              <li key={message.id} className={`objective-chat__msg objective-chat__msg--${message.role}`}>
                {message.role === "user" ? <p>{message.text}</p> : message.kind === "proposal" && message.result.objective ? (
                  <>
                    <p>
                      Entendi: <strong>{objectiveLabel(message.result.objective.priority)}</strong>{" "}
                      ({OBJECTIVES.find((o) => o.value === message.result.objective?.priority)?.hint}).
                    </p>
                    {message.id === activeProposal ? (
                      <div className="objective-chat__actions">
                        <button type="button" className="button" disabled={busy !== null} onClick={() => { if (message.result.objective) void apply(message.result.objective); }}>
                          Usar este objetivo
                        </button>
                        <button type="button" className="button button--secondary" onClick={() => { setActiveProposal(null); push({ role: "assistant", kind: "text", text: "Tudo bem, o objetivo não mudou." }); }}>
                          Agora não
                        </button>
                      </div>
                    ) : null}
                  </>
                ) : message.kind === "answer" ? (
                  <>
                    <ul className="assistant-panel__answer">
                      {(message.result.sentences ?? []).map((sentence) => <li key={sentence.text}>{sentence.text}</li>)}
                    </ul>
                    <p className="objective-chat__meta">{answerNote(message.result)}</p>
                  </>
                ) : message.kind === "fallback" ? (
                  <>
                    <p>{message.text} O objetivo não mudou. Escolha uma opção ou escreva de outro jeito.</p>
                    {message.id === lastFallback ? directOptions : null}
                    {canAsk ? (
                      <div className="objective-chat__actions">
                        <button type="button" className="button button--secondary" disabled={busy !== null} onClick={() => void ask(message.phrase)}>
                          Responder como pergunta
                        </button>
                      </div>
                    ) : null}
                  </>
                ) : <p>{"text" in message ? message.text : null}</p>}
              </li>
            ))}
            {busy ? (
              <li className="objective-chat__msg objective-chat__msg--assistant objective-chat__typing">
                <span className="sr-only">{busyText}</span>
                <span aria-hidden="true" /><span aria-hidden="true" /><span aria-hidden="true" />
              </li>
            ) : null}
          </ol>
          {busy === "answering" ? <p className="assistant-panel__wait" aria-hidden="true">{busyText}</p> : null}

          {!started ? (
            <div className="objective-chat__suggestions" role="group" aria-label="Sugestões">
              {canObjective ? OBJECTIVE_SUGGESTIONS.map((suggestion) => (
                <button key={suggestion} type="button" className="objective-chat__suggestion" disabled={busy !== null} onClick={() => send(suggestion)}>
                  {suggestion}
                </button>
              )) : null}
              {canAsk ? QUESTION_SUGGESTIONS.map((suggestion) => (
                <button key={suggestion} type="button" className="objective-chat__suggestion" disabled={busy !== null} onClick={() => send(suggestion)}>
                  {suggestion}
                </button>
              )) : null}
            </div>
          ) : null}

          <form className="objective-chat__composer" onSubmit={submit}>
            <label htmlFor={`${panelId}-text`} className="sr-only">Mensagem para o assistente</label>
            <textarea
              id={`${panelId}-text`}
              ref={input}
              rows={1}
              maxLength={TEXT_LIMIT}
              value={text}
              placeholder={canObjective && canAsk ? "Ex.: quero aguentar mais o burst do Zed" : canAsk ? "Ex.: por que não armadura?" : "Ex.: quero mais dano"}
              onChange={(event) => setText(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  send(text);
                }
              }}
            />
            <button type="submit" className="objective-chat__send" aria-label="Enviar" disabled={busy !== null || text.trim().length === 0}>
              <GameIcon name="arrow" size={16} />
            </button>
          </form>
        </div>
      ) : null}
      <button
        ref={fab}
        type="button"
        className={open ? "assistant-fab is-open" : "assistant-fab"}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-label={open ? "Fechar assistente" : "Abrir assistente"}
        onClick={() => (open ? close() : setOpen(true))}
      >
        <GameIcon name={open ? "close" : "chat"} size={22} />
        <span className="assistant-fab__label" aria-hidden="true">Assistente</span>
      </button>
    </>,
    document.body,
  );
}
