"use client"

// Primeiro card da tela Hoje: os hábitos do dia, sem precisar lembrar.
import * as React from "react"
import { ArrowRight, Sparkles } from "lucide-react"
import { useLife } from "../store"
import { Card } from "../ui"
import { HabitToggle } from "./year-shared"
import { daysUntilYear, goalsOfYear, pendingReview, planOf, planYear } from "@/lib/life/year"
import { todayISO } from "@/lib/life/dates"

export function FocusToday() {
  const { data } = useLife()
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
            {wait ? (wait === 1 ? `${year} começa amanhã` : `${year} começa em ${wait} dias`) : "Seus hábitos de hoje"}
          </h2>
        </div>
        <a href="#ano" className="l-focus l-muted inline-flex min-h-[44px] items-center gap-1 rounded-full px-2 text-[12.5px] font-semibold">
          Meu ano <ArrowRight className="h-3.5 w-3.5" aria-hidden />
        </a>
      </div>

      {data.habits.length > 0 && (
        <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {data.habits.map((h) => (
            <li key={h.id}>
              <HabitToggle habit={h} today={today} />
            </li>
          ))}
        </ul>
      )}
      {focus.length === 0 ? (
        <a href="#ano" className="l-btn l-btn-plum l-focus mt-3 w-full">
          <Sparkles className="h-4 w-4" aria-hidden /> Escolher minhas metas de {year}
        </a>
      ) : (
        data.habits.length === 0 && (
          <a href="#habitos" className="l-btn l-btn-plum l-focus w-full">Criar um hábito para as metas</a>
        )
      )}

      {review && (
        <a href="#ano" className="l-focus area-mustard mt-3 flex min-h-[44px] items-center justify-between gap-3 rounded-2xl px-4 text-sm font-semibold">
          Revisão do mês passado: 2 minutos <ArrowRight className="h-4 w-4" aria-hidden />
        </a>
      )}
    </Card>
  )
}
