import { migrateGoals } from "./goals"
import type { LifeData, YearPlan } from "./types"

export function emptyLifeData(): LifeData {
  return {
    version: 1,
    updatedAt: new Date(0).toISOString(),
    tasks: [],
    goals: [],
    habits: [],
    transactions: [],
    budgets: {},
    investments: [],
    wishlist: [],
    projects: [],
    events: [],
    moments: [],
    checkins: [],
    cats: [],
    reminders: [],
    groceries: [],
    trips: [],
    friends: [],
    books: [],
    years: {},
    routine: [],
  }
}

const LIST_KEYS = [
  "tasks",
  "goals",
  "habits",
  "transactions",
  "investments",
  "wishlist",
  "projects",
  "events",
  "moments",
  "checkins",
  "cats",
  "reminders",
  "groceries",
  "trips",
  "friends",
  "books",
] as const

/**
 * Garante a forma do documento vindo do cliente/armazenamento.
 * Campos desconhecidos são descartados; listas ausentes viram [].
 */
export function normalizeLifeData(input: unknown): LifeData | null {
  if (!input || typeof input !== "object") return null
  const src = input as Record<string, unknown>
  const base = emptyLifeData()
  for (const key of LIST_KEYS) {
    const value = src[key]
    if (value === undefined) continue
    if (!Array.isArray(value)) return null
    // Check-ins são indexados pela data; as demais listas, pelo id.
    const keyField = key === "checkins" ? "date" : "id"
    ;(base as unknown as Record<string, unknown>)[key] = value.filter(
      (item) =>
        item !== null &&
        typeof item === "object" &&
        typeof (item as Record<string, unknown>)[keyField] === "string"
    )
  }
  if (src.budgets && typeof src.budgets === "object") {
    const budgets: Record<string, number> = {}
    for (const [k, v] of Object.entries(src.budgets as Record<string, unknown>)) {
      if (typeof v === "number" && Number.isFinite(v) && v >= 0) budgets[k] = v
    }
    base.budgets = budgets
  }
  if (typeof src.readingGoal === "number" && src.readingGoal > 0 && src.readingGoal <= 1000) {
    base.readingGoal = Math.round(src.readingGoal)
  }
  if (src.years && typeof src.years === "object" && !Array.isArray(src.years)) {
    for (const [year, value] of Object.entries(src.years as Record<string, unknown>)) {
      if (!/^\d{4}$/.test(year) || !value || typeof value !== "object") continue
      const plan = value as Partial<YearPlan>
      base.years[year] = {
        word: typeof plan.word === "string" ? plan.word : undefined,
        letter: typeof plan.letter === "string" ? plan.letter : undefined,
        board: Array.isArray(plan.board) ? plan.board.filter((i) => i && typeof i.id === "string") : [],
        reviews: Array.isArray(plan.reviews) ? plan.reviews.filter((r) => r && typeof r.month === "string") : [],
      }
    }
  }
  if (Array.isArray(src.routine)) {
    base.routine = src.routine.filter((r) => r && typeof r.id === "string" && typeof r.text === "string")
  }
  base.updatedAt = typeof src.updatedAt === "string" ? src.updatedAt : base.updatedAt
  return migrateGoals(base)
}
