"use client"

// Peças usadas tanto em "Meu ano" quanto no card da tela Hoje.
import * as React from "react"
import { Check as CheckIcon } from "lucide-react"
import { useLife } from "../store"
import { haptic } from "../ui"
import { inYear, weekProgress } from "@/lib/life/year"
import { parseISO, todayISO } from "@/lib/life/dates"
import type { Goal } from "@/lib/life/types"
import { cn } from "@/lib/utils"

export function useToggleCheck() {
  const { patch } = useLife()
  return React.useCallback(
    (goal: Goal, date: string) => {
      const checks = goal.checks ?? []
      const done = checks.includes(date)
      patch("goals", goal.id, { checks: done ? checks.filter((d) => d !== date) : [...checks, date] })
      haptic(done ? 4 : [10, 30, 10])
    },
    [patch]
  )
}

/** Nunca fala em falha: um passo já salva a semana. */
export function weekMessage(done: number, target: number): string {
  if (done >= target) return `Semana completa · ${done} de ${target}`
  if (done > 0) return `Semana salva · ${done} de ${target}`
  return `0 de ${target} · um passo já salva a semana`
}

export function WeekDots({ goal, week }: { goal: Goal; week: string }) {
  const toggle = useToggleCheck()
  const today = todayISO()
  const { days } = weekProgress(goal, week)
  return (
    <div className="grid grid-cols-7 gap-1" role="group" aria-label={`Semana de ${goal.title}`}>
      {days.map((d) => {
        const done = goal.checks?.includes(d) ?? false
        const date = parseISO(d)
        const disabled = d > today || !inYear(d, goal.year!)
        return (
          <button
            key={d}
            type="button"
            disabled={disabled}
            onClick={() => toggle(goal, d)}
            aria-pressed={done}
            aria-label={`${date.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" })}: ${done ? "feito" : "não feito"}`}
            className={cn(
              "l-focus flex min-h-[52px] flex-col items-center justify-center rounded-xl text-[11px] font-semibold uppercase transition-transform active:scale-90 disabled:opacity-40",
              d === today && "outline outline-2 outline-offset-1 outline-[var(--l-plum)]"
            )}
            style={{ background: done ? "var(--l-teal)" : "var(--l-bg-2)", color: done ? "var(--l-surface)" : "var(--l-ink-2)" }}
          >
            <span aria-hidden>{date.toLocaleDateString("pt-BR", { weekday: "narrow" })}</span>
            {done ? <CheckIcon className="h-4 w-4" aria-hidden /> : <span className="text-[13px]">{date.getDate()}</span>}
          </button>
        )
      })}
    </div>
  )
}
