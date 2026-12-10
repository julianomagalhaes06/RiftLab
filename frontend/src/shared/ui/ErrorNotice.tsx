import { describeError, messageForCode } from "../api/messages";
import { isApiError } from "../api/errors";
import { GameIcon } from "./GameIcon";

interface ErrorNoticeProps {
  /** Erro lançado por uma chamada da API (vira texto pela tabela única). */
  error?: unknown;
  /** Ou um código de erro registrado (errorCode de job/preparação). */
  code?: string | null;
  title?: string;
  onRetry?: () => void;
  retryLabel?: string;
  /** Desativa a ação enquanto um pedido anterior ainda está em curso. */
  retryDisabled?: boolean;
}

/** Mensagem de erro acessível (role="alert"): texto da tabela única, nunca corpo remoto.
 * Padrão Arena (10/12/2026): cartão neutro com barra e ícone na cor do erro, título claro,
 * explicação em cinza e a ação de recuperação dentro do próprio cartão. */
export function ErrorNotice({ error, code, title, onRetry, retryLabel, retryDisabled }: ErrorNoticeProps) {
  const text = code !== undefined ? messageForCode(code) : describeError(error);
  const requestId = isApiError(error) ? error.requestId : null;
  return (
    <div className="notice notice--error" role="alert">
      <span className="notice__icon"><GameIcon name="alert" size={18} /></span>
      <div className="notice__body">
        {title ? <p className="notice__title">{title}</p> : null}
        <p className={title ? undefined : "notice__title"}>{text}</p>
        {requestId ? <p className="notice__meta">ID da requisição: {requestId}</p> : null}
        {onRetry ? (
          <button type="button" className="button button--secondary notice__action" onClick={onRetry} disabled={retryDisabled}>
            {retryLabel ?? "Tentar novamente"}
          </button>
        ) : null}
      </div>
    </div>
  );
}
