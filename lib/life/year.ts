// Cálculos das metas de ano. A unidade é a semana: perder um dia não zera nada.
import { addDays, diffDays, startOfWeek, weekDays } from "./dates"
import type { Goal, GoalAsk, LifeData, YearPlan } from "./types"

/** Ano mostrado por padrão: em dezembro sem metas no ano atual, já abre o próximo. */
export function planYear(today: string, goals: Goal[]): number {
  const year = Number(today.slice(0, 4))
  const december = today.slice(5, 7) === "12"
  return december && !goals.some((g) => g.year === year) ? year + 1 : year
}

export function planOf(data: LifeData, year: number): YearPlan {
  return data.years[String(year)] ?? { board: [], reviews: [] }
}

export function goalsOfYear(goals: Goal[], year: number) {
  const list = goals.filter((g) => g.year === year)
  return { focus: list.filter((g) => g.focus), queue: list.filter((g) => !g.focus) }
}

/** Sem escolha dela, uma meta "por semana" só é perguntada no domingo. */
export function askOf(goal: Pick<Goal, "ask" | "title" | "step">): GoalAsk {
  return goal.ask ?? (/por semana|semanal/i.test(`${goal.title} ${goal.step ?? ""}`) ? "domingo" : "noite")
}

export function inYear(date: string, year: number): boolean {
  return date.startsWith(`${year}-`)
}

export interface WeekProgress {
  days: string[]
  done: number
  target: number
}

export function weekProgress(goal: Goal, anyDay: string): WeekProgress {
  const days = weekDays(anyDay)
  const year = goal.year ?? Number(anyDay.slice(0, 4))
  const valid = days.filter((d) => inYear(d, year))
  const checks = new Set(goal.checks ?? [])
  return {
    days,
    done: valid.filter((d) => checks.has(d)).length,
    // Semanas cortadas pela virada do ano pedem proporcionalmente menos.
    target: Math.max(1, Math.min(goal.perWeek ?? 1, valid.length)),
  }
}

/** Segundas-feiras de todas as semanas que tocam o ano. */
export function weeksOfYear(year: number): string[] {
  const out: string[] = []
  for (let w = startOfWeek(`${year}-01-01`); w <= `${year}-12-31`; w = addDays(w, 7)) out.push(w)
  return out
}

export function yearSummary(goal: Goal, year: number, today: string) {
  const weeks = weeksOfYear(year).map((start) => {
    const { done, target } = weekProgress(goal, start)
    return { start, done, target, started: start <= today && today >= `${year}-01-01` }
  })
  const started = weeks.filter((w) => w.started)
  return {
    weeks,
    elapsed: started.length,
    present: started.filter((w) => w.done > 0).length,
    complete: started.filter((w) => w.done >= w.target).length,
    total: (goal.checks ?? []).filter((d) => inYear(d, year)).length,
  }
}

/** Mês anterior ainda sem revisão: aparece nos primeiros 7 dias do mês. */
export function pendingReview(data: LifeData, today: string): string | null {
  if (Number(today.slice(8, 10)) > 7) return null
  const month = addDays(`${today.slice(0, 7)}-01`, -1).slice(0, 7)
  const year = Number(month.slice(0, 4))
  if (!data.goals.some((g) => g.year === year)) return null
  return planOf(data, year).reviews.some((r) => r.month === month) ? null : month
}

export function daysUntilYear(year: number, today: string): number {
  return Math.max(0, diffDays(today, `${year}-01-01`))
}
