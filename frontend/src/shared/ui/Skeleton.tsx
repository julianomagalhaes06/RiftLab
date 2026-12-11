import "./skeleton.css";

/**
 * Lugar reservado enquanto uma área carrega (11/12/2026): blocos no formato do conteúdo, com
 * pulso suave, no lugar da frase solta. A página não encolhe e o conteúdo entra no mesmo lugar.
 * O texto continua para leitor de tela (e para os testes que esperam ele sumir).
 */
export function SkeletonList({
  label,
  rows = 4,
  variant = "card",
}: {
  label: string;
  rows?: number;
  variant?: "card" | "panel";
}) {
  return (
    <div className={`skeleton-list skeleton-list--${variant}`} role="status" aria-busy="true">
      <span className="sr-only">{label}</span>
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="skeleton-row" aria-hidden="true">
          <span className="skeleton-block skeleton-block--media" />
          <span className="skeleton-row__lines">
            <span className="skeleton-block skeleton-block--title" />
            <span className="skeleton-block skeleton-block--line" />
          </span>
          <span className="skeleton-block skeleton-block--side" />
        </div>
      ))}
    </div>
  );
}
