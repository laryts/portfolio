// Cálculos de "Meu ano". O progresso das metas fica em goals.ts.
import { addDays, diffDays } from "./dates"
import type { Goal, LifeData, YearPlan } from "./types"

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

export function inYear(date: string, year: number): boolean {
  return date.startsWith(`${year}-`)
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
