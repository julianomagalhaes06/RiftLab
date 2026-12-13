import type { LearningAttemptSummary } from "../../shared/api/client";

/** Dia no calendário local (AAAA-MM-DD), sem passar por UTC: um estudo às 23h de domingo em
 * Brasília conta no domingo, não na segunda. */
export function localDayKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** Segunda-feira (00:00 local) da semana de `date`. */
export function mondayOf(date: Date): Date {
  const monday = new Date(date);
  monday.setHours(0, 0, 0, 0);
  const day = monday.getDay(); // 0=domingo..6=sábado
  monday.setDate(monday.getDate() + (day === 0 ? -6 : 1 - day));
  return monday;
}

export interface CalendarDay {
  key: string;
  date: Date;
  attempts: number;
  reflections: number;
  /** Dia depois de hoje, na semana atual: aparece vazio e não conta. */
  future: boolean;
  today: boolean;
}

export interface CalendarWeek {
  /** Segunda-feira da semana, AAAA-MM-DD. */
  weekStart: string;
  days: CalendarDay[];
  attempts: number;
  reflections: number;
}

export interface ActivityCalendar {
  weeks: CalendarWeek[];
  attempts: number;
  reflections: number;
  activeDays: number;
}

/** Calendário de atividade (13/12/2026): as `weeks` semanas até a atual, de segunda a domingo,
 * da mais antiga para a mais nova. Toda semana aparece, com ou sem estudo: um buraco no estudo é
 * informação, e esconder a semana vazia fazia duas semanas distantes parecerem seguidas. */
export function activityCalendar(
  attempts: readonly LearningAttemptSummary[],
  weeks: number,
  now: Date = new Date(),
): ActivityCalendar {
  const byDay = new Map<string, { attempts: number; reflections: number }>();
  for (const attempt of attempts) {
    const key = localDayKey(new Date(attempt.createdAt));
    const day = byDay.get(key) ?? { attempts: 0, reflections: 0 };
    day.attempts += 1;
    if (attempt.hasReflection) day.reflections += 1;
    byDay.set(key, day);
  }
  const todayKey = localDayKey(now);
  const first = mondayOf(now);
  first.setDate(first.getDate() - 7 * (weeks - 1));
  const result: ActivityCalendar = { weeks: [], attempts: 0, reflections: 0, activeDays: 0 };
  for (let w = 0; w < weeks; w += 1) {
    const monday = new Date(first);
    monday.setDate(first.getDate() + 7 * w);
    const week: CalendarWeek = { weekStart: localDayKey(monday), days: [], attempts: 0, reflections: 0 };
    for (let d = 0; d < 7; d += 1) {
      const date = new Date(monday);
      date.setDate(monday.getDate() + d);
      const key = localDayKey(date);
      const future = key > todayKey;
      const counts = future ? undefined : byDay.get(key);
      const day: CalendarDay = {
        key,
        date,
        attempts: counts?.attempts ?? 0,
        reflections: counts?.reflections ?? 0,
        future,
        today: key === todayKey,
      };
      week.days.push(day);
      week.attempts += day.attempts;
      week.reflections += day.reflections;
      if (day.attempts > 0) result.activeDays += 1;
    }
    result.attempts += week.attempts;
    result.reflections += week.reflections;
    result.weeks.push(week);
  }
  return result;
}

/** Nível de cor do dia (0 a 4): 0, 1, 2–3, 4–6 e 7 ou mais tentativas. Faixas fixas, para o
 * mesmo dia ter a mesma cor em qualquer mês. */
export function intensity(attempts: number): 0 | 1 | 2 | 3 | 4 {
  if (attempts <= 0) return 0;
  if (attempts === 1) return 1;
  if (attempts <= 3) return 2;
  if (attempts <= 6) return 3;
  return 4;
}

const MONTHS = [
  "jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez",
] as const;

export function monthShort(date: Date): string {
  return MONTHS[date.getMonth()];
}

/** "02–08 nov" (mês uma vez só) ou "30 out–05 nov" quando a semana cruza o mês. */
export function weekLabel(weekStart: string): string {
  const monday = new Date(`${weekStart}T00:00:00`);
  const sunday = new Date(monday);
  sunday.setDate(sunday.getDate() + 6);
  const day = (d: Date) => String(d.getDate()).padStart(2, "0");
  const month = (d: Date) => MONTHS[d.getMonth()];
  if (monday.getMonth() === sunday.getMonth()) {
    return `${day(monday)}–${day(sunday)} ${month(sunday)}`;
  }
  return `${day(monday)} ${month(monday)}–${day(sunday)} ${month(sunday)}`;
}

/** Rótulo de uma semana em relação a hoje: "Esta semana", "Semana passada" ou "02–08 nov". */
export function relativeWeekLabel(weekStart: string, now: Date = new Date()): string {
  const current = localDayKey(mondayOf(now));
  const last = mondayOf(now);
  last.setDate(last.getDate() - 7);
  if (weekStart === current) return "Esta semana";
  if (weekStart === localDayKey(last)) return "Semana passada";
  return weekLabel(weekStart);
}
