import type { JournalEntry, JournalGrade } from "../../shared/api/client";

/** Rótulos e datas do diário (06/12/2026), em um lugar só para a tela e os testes. */

export const GRADE_LABELS: Record<JournalGrade, string> = {
  BEST: "Melhor",
  GOOD: "Boa",
  WEAK: "Serve menos aqui",
  SKIPPED: "Não sei",
};

export const PERIODS: ReadonlyArray<{ value: number; label: string }> = [
  { value: 7, label: "Últimos 7 dias" },
  { value: 30, label: "Últimos 30 dias" },
  { value: 90, label: "Últimos 3 meses" },
];

const DAY = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "America/Sao_Paulo" });

export function formatDay(iso: string | null | undefined): string {
  return iso ? DAY.format(new Date(iso)) : "—";
}

/** "hoje", "há 1 dia", "há 12 dias" (dias de calendário, arredondados para baixo). */
export function daysAgo(iso: string, now: Date = new Date()): string {
  const days = Math.max(0, Math.floor((now.getTime() - new Date(iso).getTime()) / 86_400_000));
  if (days === 0) return "hoje";
  return days === 1 ? "há 1 dia" : `há ${days} dias`;
}

export function championTitle(entry: JournalEntry): string {
  return entry.champion?.name ?? "Campeão";
}
