// Mensagens que não gastam IA: o resumo da manhã, o check da noite e os botões de um toque.
import { formatDateLong, parseISO } from "../dates"
import { habitDone, sortTasks } from "../selectors"
import { askOf, goalsOfYear, pendingReview, planOf, planYear, weekProgress } from "../year"
import type { Goal, LifeData } from "../types"
import type { GoogleState } from "./agenda"

export interface Button {
  text: string
  callback_data: string
}

export function buttonsFor(data: LifeData, today: string, include: (goal: Goal) => boolean = () => true): Button[][] {
  const { focus } = goalsOfYear(data.goals, planYear(today, data.goals))
  const goals = focus
    .filter((g) => today.startsWith(`${g.year}-`) && include(g))
    .map((g) => [{ text: `${g.checks?.includes(today) ? "✅" : "⬜"} ${g.step || g.title}`, callback_data: `s:${g.id}:${today}` }])
  const habits = data.habits.map((h) => [
    { text: `${habitDone(h, today) ? "✅" : "⬜"} ${h.name}`, callback_data: `h:${h.id}:${today}` },
  ])
  return [...goals, ...habits]
}

/** Antes de dormir: o que é de todo dia e, no domingo, as metas semanais que ainda faltam. */
export function nightButtons(data: LifeData, today: string): Button[][] {
  const sunday = parseISO(today).getDay() === 0
  return buttonsFor(data, today, (g) => {
    if (askOf(g) === "noite") return true
    const week = weekProgress(g, today)
    return sunday && (week.done < week.target || !!g.checks?.includes(today))
  })
}

export function briefing(data: LifeData, today: string, google: { title: string; time?: string }[] = [], state: GoogleState = "ok"): string {
  const year = planYear(today, data.goals)
  const { focus } = goalsOfYear(data.goals, year)
  const word = planOf(data, year).word
  const lines = [`Bom dia! ${formatDateLong(today)}`]
  if (word && today.startsWith(`${year}-`)) lines.push(`Sua palavra: ${word}`)

  // Dia inteiro primeiro, depois por horário, misturando app e Google.
  const events = [...data.events.filter((e) => e.date === today), ...google].sort((a, b) => (a.time ?? "").localeCompare(b.time ?? ""))
  if (events.length) lines.push("", "Sua agenda hoje:", ...events.map((e) => `• ${e.time ? `${e.time} ` : "dia todo: "}${e.title}`))

  const due = sortTasks(data.tasks.filter((t) => !t.done && t.due && t.due <= today))
  if (due.length) lines.push("", "Tarefas:", ...due.slice(0, 7).map((t) => `• ${t.title}${t.due! < today ? " (atrasada)" : ""}`))
  if (due.length > 7) lines.push(`…e mais ${due.length - 7} no app.`)

  if (!events.length && !due.length) lines.push("", state === "ok" ? "Dia livre: nada na agenda nem nas tarefas." : "Nada no /life para hoje.")
  if (state === "nao_conectado") lines.push("", "Seu Google Calendar não está conectado. Conecte em /life → Calendário.")
  if (state === "indisponivel") lines.push("", "Não consegui ler seu Google Calendar agora. Confira a agenda por lá.")

  if (parseISO(today).getDay() === 0 && focus.length) {
    lines.push("", "Sua semana:")
    for (const g of focus.filter((g) => today.startsWith(`${g.year}-`))) {
      const w = weekProgress(g, today)
      lines.push(`• ${g.title}: ${w.done}/${w.target}${w.done === 0 ? " (um passo hoje já salva)" : ""}`)
    }
  }
  if (pendingReview(data, today)) lines.push("", "Começo de mês: 2 minutos de revisão em Meu ano.")
  if (!focus.length) lines.push("", `Ainda sem metas em foco para ${year}. Que tal escolher em Meu ano?`)
  return lines.join("\n")
}
