// Mensagens que não gastam IA: o resumo do dia e os botões de um toque.
import { formatDateLong, parseISO } from "../dates"
import { habitDone, sortTasks } from "../selectors"
import { goalsOfYear, pendingReview, planOf, planYear, weekProgress } from "../year"
import type { LifeData } from "../types"

export interface Button {
  text: string
  callback_data: string
}

export function buttonsFor(data: LifeData, today: string): Button[][] {
  const { focus } = goalsOfYear(data.goals, planYear(today, data.goals))
  const goals = focus
    .filter((g) => today.startsWith(`${g.year}-`))
    .map((g) => [{ text: `${g.checks?.includes(today) ? "✅" : "⬜"} ${g.step || g.title}`, callback_data: `s:${g.id}:${today}` }])
  const habits = data.habits.map((h) => [
    { text: `${habitDone(h, today) ? "✅" : "⬜"} ${h.name}`, callback_data: `h:${h.id}:${today}` },
  ])
  return [...goals, ...habits]
}

export function briefing(data: LifeData, today: string, extraEvents: { title: string; time?: string }[] = []): string {
  const year = planYear(today, data.goals)
  const { focus } = goalsOfYear(data.goals, year)
  const word = planOf(data, year).word
  const lines = [`Bom dia! ${formatDateLong(today)}`]
  if (word && today.startsWith(`${year}-`)) lines.push(`Sua palavra: ${word}`)

  const tasks = sortTasks(data.tasks.filter((t) => !t.done && t.due && t.due <= today)).slice(0, 7)
  if (tasks.length) lines.push("", "Para hoje:", ...tasks.map((t) => `• ${t.title}${t.due! < today ? " (atrasada)" : ""}`))

  const events = [...data.events.filter((e) => e.date === today), ...extraEvents]
  if (events.length) lines.push("", "Agenda:", ...events.map((e) => `• ${e.time ? `${e.time} ` : ""}${e.title}`))

  if (parseISO(today).getDay() === 0 && focus.length) {
    lines.push("", "Sua semana:")
    for (const g of focus.filter((g) => today.startsWith(`${g.year}-`))) {
      const w = weekProgress(g, today)
      lines.push(`• ${g.title}: ${w.done}/${w.target}${w.done === 0 ? " (um passo hoje já salva)" : ""}`)
    }
  }
  if (pendingReview(data, today)) lines.push("", "Começo de mês: 2 minutos de revisão em Meu ano.")
  if (!focus.length) lines.push("", `Ainda sem metas em foco para ${year}. Que tal escolher em Meu ano?`)
  else if (buttonsFor(data, today).length) lines.push("", "Toque no que fizer:")
  return lines.join("\n")
}
