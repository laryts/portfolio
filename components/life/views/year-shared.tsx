"use client"

// Peças usadas em "Meu ano", em "Hábitos" e na tela Hoje.
import * as React from "react"
import { Check as CheckIcon } from "lucide-react"
import { useLife } from "../store"
import { haptic } from "../ui"
import { habitWeek } from "@/lib/life/goals"
import { habitDone } from "@/lib/life/selectors"
import type { Habit } from "@/lib/life/types"

export function useToggleHabit() {
  const { patch } = useLife()
  return React.useCallback(
    (habit: Habit, date: string) => {
      const done = habitDone(habit, date)
      patch("habits", habit.id, { doneDates: done ? habit.doneDates.filter((d) => d !== date) : [...habit.doneDates, date] })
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

/** Um toque marca o hábito de hoje. */
export function HabitToggle({ habit, today }: { habit: Habit; today: string }) {
  const toggle = useToggleHabit()
  const done = habitDone(habit, today)
  const week = habitWeek(habit, today)
  return (
    <button
      type="button"
      aria-pressed={done}
      onClick={() => toggle(habit, today)}
      className="l-focus flex h-full min-h-[64px] w-full items-center gap-3 rounded-2xl border p-3 text-left transition-transform active:scale-[0.98]"
      style={{ borderColor: done ? "var(--l-teal)" : "var(--l-border)", background: done ? "var(--l-teal-soft)" : "var(--l-surface)" }}
    >
      <span
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2"
        style={{ borderColor: done ? "var(--l-teal)" : "var(--l-border-strong)", background: done ? "var(--l-teal)" : "transparent", color: "var(--l-surface)" }}
      >
        {done && <CheckIcon className="h-4 w-4" aria-hidden />}
      </span>
      <span className="min-w-0">
        <span className="block text-[15px] font-semibold leading-snug">{habit.name}</span>
        <span className="l-muted mt-0.5 block text-xs">{weekMessage(week.done, week.target)}</span>
      </span>
    </button>
  )
}
