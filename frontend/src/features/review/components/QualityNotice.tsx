import { GameIcon } from "../../../shared/ui/GameIcon";

interface QualityNoticeProps {
  tone: "info" | "warning" | "unavailable";
  label: string;
  children: React.ReactNode;
}

const TONE_PREFIX: Record<QualityNoticeProps["tone"], string> = {
  info: "Informação:",
  warning: "Atenção:",
  unavailable: "Indisponível:",
};

const TONE_CLASS: Record<QualityNoticeProps["tone"], string> = {
  info: "notice--info",
  warning: "notice--warning",
  unavailable: "notice--error",
};

/**
 * Estado nunca depende só de cor: cada aviso carrega um prefixo textual fixo
 * além da classe de estilo. Mesmo cartão dos avisos do sistema (`.notice`, padrão Arena).
 */
export function QualityNotice({ tone, label, children }: QualityNoticeProps) {
  return (
    <div className={`notice quality-notice ${TONE_CLASS[tone]}`} role="status">
      <span className="notice__icon"><GameIcon name={tone === "info" ? "info" : "alert"} size={18} /></span>
      <div className="notice__body">
        <p className="notice__title">
          {TONE_PREFIX[tone]} {label}
        </p>
        <p>{children}</p>
      </div>
    </div>
  );
}
