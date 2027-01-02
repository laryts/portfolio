// Meta é onde ela quer chegar; hábito é o que ela faz. Só o hábito é marcado.
import { addDays, diffDays, startOfWeek, weekDays } from "./dates"
import type { Goal, GoalMeasure, Habit, LifeData } from "./types"

export const perWeekOf = (habit: Pick<Habit, "perWeek">) => Math.min(7, Math.max(1, habit.perWeek ?? 7))

export const habitsOf = (data: Pick<LifeData, "habits">, goalId: string) => data.habits.filter((h) => h.goalId === goalId)

export function habitWeek(habit: Habit, anyDay: string) {
  const days = weekDays(anyDay)
  const done = days.filter((d) => habit.doneDates.includes(d)).length
  return { days, done, target: perWeekOf(habit) }
}

export interface GoalProgress {
  done: number
  target: number // 0 = ainda sem número
  unit: string
  /** Quanto falta para acompanhar o ano; 0 = no ritmo. */
  behind: number
}

export function goalProgress(data: LifeData, goal: Goal, today: string): GoalProgress {
  const year = goal.year ?? Number(today.slice(0, 4))
  const inYear = (d: string | undefined) => !!d && d.startsWith(`${year}-`) && d <= today
  let done = goal.current
  let target = goal.target
  let unit = goal.unit
  if (goal.measure === "habito") {
    for (const h of habitsOf(data, goal.id)) done += h.doneDates.filter(inYear).length
    unit ||= "vezes"
  } else if (goal.measure === "livros") {
    done += data.books.filter((b) => b.status === "lido" && inYear(b.finishedAt)).length
    target ||= data.readingGoal ?? 0
    unit ||= "livros"
  } else {
    const first = startOfWeek(`${year}-01-01`)
    for (const [week, n] of Object.entries(goal.weekly ?? {})) if (week >= first && week <= today) done += n
  }
  const start = `${year}-01-01`
  const length = diffDays(start, `${year}-12-31`) + 1
  const elapsed = Math.min(length, Math.max(0, diffDays(start, today) + 1))
  const behind = goal.year && target > 0 ? Math.max(0, Math.floor((target * elapsed) / length - done)) : 0
  return { done, target, unit, behind }
}

export function progressText(p: GoalProgress): string {
  const count = p.target > 0 ? `${p.done}/${p.target}` : String(p.done)
  const unit = p.done === 1 && !p.target ? p.unit.replace(/^vezes$/, "vez").replace(/^(livro|treino|caixa)s$/, "$1") : p.unit
  return unit ? `${count} ${unit}` : count
}

export function paceText(p: GoalProgress): string {
  if (!p.target) return "sem número ainda"
  if (p.done >= p.target) return "meta batida"
  return p.behind ? `${p.behind} atrás do ritmo` : "no ritmo"
}

/** Semanas do ano de um hábito, para o mapa de presença. */
export function habitYear(habit: Habit, year: number, today: string) {
  const done = new Set(habit.doneDates.filter((d) => d.startsWith(`${year}-`)))
  const weeks: { start: string; done: number; target: number; started: boolean }[] = []
  for (let w = startOfWeek(`${year}-01-01`); w <= `${year}-12-31`; w = addDays(w, 7)) {
    const days = weekDays(w).filter((d) => d.startsWith(`${year}-`))
    weeks.push({
      start: w,
      done: days.filter((d) => done.has(d)).length,
      target: Math.max(1, Math.min(perWeekOf(habit), days.length)),
      started: w <= today && today >= `${year}-01-01`,
    })
  }
  const started = weeks.filter((w) => w.started)
  return {
    weeks,
    elapsed: started.length,
    present: started.filter((w) => w.done > 0).length,
    complete: started.filter((w) => w.done >= w.target).length,
    total: done.size,
  }
}

const READING = /(?<!\p{L})(ler|leitura|livros?|p[aá]ginas?)(?!\p{L})/iu

export function inferMeasure(goal: Pick<Goal, "title" | "unit" | "step" | "ask">): GoalMeasure {
  const text = `${goal.title} ${goal.step ?? ""} ${goal.unit}`
  if (READING.test(text)) return "livros"
  if (goal.ask === "domingo" || /por semana|semanal/i.test(text)) return "numero"
  return "habito"
}

/**
 * Converte as metas do formato antigo (marcadas como se fossem hábitos) em meta + hábito.
 * Roda a cada carga: só toca em meta de ano sem `measure`, e os ids são fixos, então repetir não duplica.
 */
export function migrateGoals(data: LifeData): LifeData {
  for (const goal of data.goals) {
    if (!goal.year || goal.measure) continue
    goal.current ||= 0
    goal.target ||= 0
    goal.unit ||= ""
    const measure = inferMeasure(goal)
    const text = `${goal.title} ${goal.step ?? ""}`
    const checks = goal.checks ?? []

    const count = /(\d+)\s*(livros?|treinos?|caixas?|km|vezes)/i.exec(goal.title)
    if (!goal.target && count) {
      goal.target = Number(count[1]) * (/por semana|semanal/i.test(text) ? 52 : 1)
      const word = count[2].toLowerCase()
      goal.unit ||= word === "km" || word.endsWith("s") ? word : `${word}s`
    }

    if (measure === "numero") {
      goal.current += checks.length
    } else if ((goal.focus || checks.length) && !habitsOf(data, goal.id).length) {
      const name = goal.step || goal.title
      const perWeek = /por dia|todo dia|di[aá]ri/i.test(text) ? 7 : (goal.perWeek ?? 7)
      // "leitura 📚" e "ler 30 páginas" são a mesma coisa: aproveita o hábito que já existe.
      const same = measure === "livros" ? data.habits.filter((h) => !h.goalId && READING.test(h.name)) : []
      if (same.length === 1) {
        Object.assign(same[0], { name, perWeek, goalId: goal.id, doneDates: [...new Set([...same[0].doneDates, ...checks])].sort() })
      } else {
        data.habits.push({ id: `hm-${goal.id}`, name, area: goal.area, perWeek, goalId: goal.id, doneDates: [...checks], createdAt: goal.createdAt })
      }
    }

    goal.measure = measure
    delete goal.step
    delete goal.perWeek
    delete goal.checks
    delete goal.ask
  }
  return data
}
