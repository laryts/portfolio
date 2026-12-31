"use client"

// Primeiro card da tela Hoje: as metas do ano aparecem sozinhas, sem precisar lembrar.
import * as React from "react"
import { ArrowRight, Check as CheckIcon, Sparkles } from "lucide-react"
import { useLife } from "../store"
import { Card } from "../ui"
import { useToggleCheck, weekMessage } from "./year-shared"
import { daysUntilYear, goalsOfYear, pendingReview, planOf, planYear, weekProgress } from "@/lib/life/year"
import { todayISO } from "@/lib/life/dates"

export function FocusToday() {
  const { data } = useLife()
  const toggle = useToggleCheck()
  const today = todayISO()
  const year = planYear(today, data.goals)
  const { focus } = goalsOfYear(data.goals, year)
  const word = planOf(data, year).word
  const wait = daysUntilYear(year, today)
  const review = pendingReview(data, today)

  return (
    <Card tint>
      <div className="mb-4 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="l-eyebrow">{word ? `${year} · ${word}` : year}</p>
          <h2 className="l-display mt-1 text-[22px] leading-tight">
            {wait ? (wait === 1 ? `${year} começa amanhã` : `${year} começa em ${wait} dias`) : "Seu passo de hoje"}
          </h2>
        </div>
        <a href="#ano" className="l-focus l-muted inline-flex min-h-[44px] items-center gap-1 rounded-full px-2 text-[12.5px] font-semibold">
          Meu ano <ArrowRight className="h-3.5 w-3.5" aria-hidden />
        </a>
      </div>

      {focus.length === 0 ? (
        <a href="#ano" className="l-btn l-btn-plum l-focus w-full">
          <Sparkles className="h-4 w-4" aria-hidden /> Escolher minhas metas de {year}
        </a>
      ) : (
        <ul className="grid gap-2 lg:grid-cols-3">
          {focus.map((g) => {
            const { done, target } = weekProgress(g, today)
            const doneToday = g.checks?.includes(today) ?? false
            return (
              <li key={g.id}>
                <button
                  type="button"
                  disabled={wait > 0}
                  aria-pressed={doneToday}
                  onClick={() => toggle(g, today)}
                  className="l-focus flex h-full min-h-[72px] w-full items-center gap-3 rounded-2xl border p-3 text-left transition-transform active:scale-[0.98]"
                  style={{ borderColor: doneToday ? "var(--l-teal)" : "var(--l-border)", background: doneToday ? "var(--l-teal-soft)" : "var(--l-surface)" }}
                >
                  <span
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2"
                    style={{ borderColor: doneToday ? "var(--l-teal)" : "var(--l-border-strong)", background: doneToday ? "var(--l-teal)" : "transparent", color: "var(--l-surface)" }}
                  >
                    {doneToday && <CheckIcon className="h-4 w-4" aria-hidden />}
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[15px] font-semibold leading-snug">{g.step || g.title}</span>
                    <span className="l-muted mt-0.5 block text-xs">{wait ? g.title : weekMessage(done, target)}</span>
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}

      {review && (
        <a href="#ano" className="l-focus area-mustard mt-3 flex min-h-[44px] items-center justify-between gap-3 rounded-2xl px-4 text-sm font-semibold">
          Revisão do mês passado: 2 minutos <ArrowRight className="h-4 w-4" aria-hidden />
        </a>
      )}
    </Card>
  )
}
