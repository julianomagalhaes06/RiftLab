import { describe, expect, it } from "vitest";
import type { LearningAttemptSummary } from "../../shared/api/client";
import { activityCalendar, intensity, relativeWeekLabel, weekLabel } from "./evolution";

function attempt(createdAt: string, hasReflection = false): LearningAttemptSummary {
  return {
    attemptId: `attempt-${createdAt}-${Math.random()}`,
    decisionId: "decision-1",
    matchId: "DEMO-0008",
    participantId: 1,
    status: "REVEALED",
    mode: "STUDY",
    skipped: false,
    hasReflection,
    analysisId: null,
    createdAt,
    revealedAt: null,
  };
}

describe("activityCalendar", () => {
  // Sábado, 12/12/2026, 15h local: a semana atual vai de 07 a 13/12 e o domingo ainda é futuro.
  const now = new Date(2026, 11, 12, 15, 0, 0);

  it("toda semana aparece, com ou sem estudo, da mais antiga para a atual", () => {
    const calendar = activityCalendar([attempt(new Date(2026, 10, 18, 10).toISOString(), true), attempt(new Date(2026, 11, 2, 20).toISOString())], 4, now);
    expect(calendar.weeks.map((w) => w.weekStart)).toEqual(["2026-11-16", "2026-11-23", "2026-11-30", "2026-12-07"]);
    // A semana de 23 a 29/11, sem estudo, continua no calendário (antes ela sumia).
    expect(calendar.weeks[1].attempts).toBe(0);
    expect(calendar.weeks[0].reflections).toBe(1);
    expect(calendar).toMatchObject({ attempts: 2, reflections: 1, activeDays: 2 });
  });

  it("conta por dia local, marca hoje e deixa o resto da semana atual como futuro", () => {
    const late = new Date(2026, 11, 6, 23, 30); // domingo à noite: conta no domingo
    const calendar = activityCalendar([attempt(late.toISOString()), attempt(late.toISOString()), attempt(new Date(2026, 11, 12, 9).toISOString())], 2, now);
    const [previous, current] = calendar.weeks;
    expect(previous.days[6]).toMatchObject({ key: "2026-12-06", attempts: 2 });
    expect(current.days[5]).toMatchObject({ key: "2026-12-12", today: true, attempts: 1 });
    expect(current.days[6]).toMatchObject({ key: "2026-12-13", future: true });
    expect(calendar.activeDays).toBe(2);
  });

  it("estudo fora da janela não entra", () => {
    expect(activityCalendar([attempt(new Date(2026, 5, 1).toISOString())], 12, now).attempts).toBe(0);
  });
});

describe("intensity e relativeWeekLabel", () => {
  it("faixas fixas de tentativas por dia", () => {
    expect([0, 1, 2, 3, 4, 6, 7, 20].map(intensity)).toEqual([0, 1, 2, 2, 3, 3, 4, 4]);
  });

  it("esta semana, semana passada e, antes disso, o intervalo", () => {
    const now = new Date(2026, 11, 12, 15);
    expect(relativeWeekLabel("2026-12-07", now)).toBe("Esta semana");
    expect(relativeWeekLabel("2026-11-30", now)).toBe("Semana passada");
    expect(relativeWeekLabel("2026-11-16", now)).toBe("16–22 nov");
  });
});

describe("weekLabel", () => {
  it("mostra o intervalo segunda–domingo dentro do mesmo mês", () => {
    expect(weekLabel("2026-11-02")).toBe("02–08 nov");
  });

  it("mostra os dois meses quando a semana cruza a virada", () => {
    expect(weekLabel("2026-10-30")).toBe("30 out–05 nov");
  });
});
