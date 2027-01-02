// Mensagens que não gastam IA. De manhã olha para a frente (o dia; no domingo, a semana);
// à noite olha para trás (o check do dia; no domingo, a revisão da semana).
import { addDays, formatDateLong, parseISO, startOfWeek } from "../dates"
import { goalProgress, habitWeek, paceText, progressText } from "../goals"
import { habitDone, sortTasks } from "../selectors"
import { goalsOfYear, pendingReview, planOf, planYear } from "../year"
import type { Goal, Habit, LifeData } from "../types"
import type { GoogleState } from "./agenda"

export interface Button {
  text: string
  callback_data: string
}

/** Botões do dia: só hábitos. */
export function buttonsFor(data: LifeData, today: string, include: (habit: Habit) => boolean = () => true): Button[][] {
  return data.habits
    .filter(include)
    .map((h) => [{ text: `${habitDone(h, today) ? "✅" : "⬜"} ${h.name}`, callback_data: `h:${h.id}:${today}` }])
}

/** Antes de dormir: o que ainda não bateu o combinado da semana (ou foi feito hoje). */
export function nightButtons(data: LifeData, today: string): Button[][] {
  return buttonsFor(data, today, (h) => {
    const week = habitWeek(h, today)
    return habitDone(h, today) || week.done < week.target
  })
}

const focusGoals = (data: LifeData, today: string) =>
  goalsOfYear(data.goals, planYear(today, data.goals)).focus.filter((g) => today.startsWith(`${g.year}-`))

export function scoreboard(data: LifeData, today: string): string[] {
  return focusGoals(data, today).map((g) => {
    const p = goalProgress(data, g, today)
    return `• ${g.title}: ${progressText(p)} (${paceText(p)})`
  })
}

export function weeklyKeyboard(goal: Goal, day: string): Button[][] {
  const answer = goal.weekly?.[startOfWeek(day)]
  return [[0, 1, 2, 3, 4, 5].map((n) => ({ text: `${answer === n ? "✅" : ""}${n}`, callback_data: `n:${goal.id}:${day}:${n}` }))]
}

/** Domingo: metas sem hábito (vendas, dinheiro) pedem o número da semana. */
export function weeklyQuestions(data: LifeData, today: string): { text: string; keyboard: Button[][] }[] {
  if (parseISO(today).getDay() !== 0) return []
  return focusGoals(data, today)
    .filter((g) => g.measure === "numero")
    .map((g) => ({
      text: `${g.title}\nQuanto entrou nesta semana${g.unit ? ` (${g.unit})` : ""}? Se passou de 5, me escreva o número.`,
      keyboard: weeklyKeyboard(g, today),
    }))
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

  if (pendingReview(data, today)) lines.push("", "Começo de mês: 2 minutos de revisão em Meu ano.")
  if (!focus.length) lines.push("", `Ainda sem metas em foco para ${year}. Que tal escolher em Meu ano?`)
  return lines.join("\n")
}

const shortDay = (date: string) => `${parseISO(date).toLocaleDateString("pt-BR", { weekday: "short" }).replace(".", "")} ${Number(date.slice(8))}`

/** O que já está marcado de `from` até o domingo daquela semana. */
export function weekAhead(data: LifeData, from: string, items: { date: string; title: string; time?: string }[], state: GoogleState): string {
  const end = addDays(startOfWeek(from), 6)
  const lines = [`Sua semana, ${shortDay(from)} a ${shortDay(end)}:`]
  for (let day = from; day <= end; day = addDays(day, 1)) {
    const events = items.filter((i) => i.date === day).map((i) => (i.time ? `${i.time} ${i.title}` : i.title))
    const tasks = data.tasks.filter((t) => !t.done && t.due === day).map((t) => `✏️ ${t.title}`)
    if (events.length || tasks.length) lines.push("", `${shortDay(day)}:`, ...[...events, ...tasks].map((x) => `• ${x}`))
  }
  if (lines.length === 1) lines.push("", "Nada marcado ainda. Semana com espaço.")
  const late = data.tasks.filter((t) => !t.done && t.due && t.due < from).length
  if (late) lines.push("", `Ficaram para trás: ${late} ${late === 1 ? "tarefa" : "tarefas"}. Dá para remarcar sem culpa.`)
  if (state === "nao_conectado") lines.push("", "Seu Google Calendar não está conectado. Conecte em /life → Calendário.")
  if (state === "indisponivel") lines.push("", "Não consegui ler seu Google Calendar agora.")
  return lines.join("\n")
}

/** A semana que está terminando: celebra o que aconteceu, não cobra o resto. */
export function weekReview(data: LifeData, today: string): string {
  const start = startOfWeek(today)
  const inWeek = (d: string | undefined) => !!d && d >= start && d <= today
  const lines = ["Sua semana que passou:"]
  const habits = data.habits.map((h) => ({ h, w: habitWeek(h, today) }))
  if (habits.length) lines.push("", ...habits.map(({ h, w }) => `${w.done >= w.target ? "✅" : w.done ? "🟡" : "⚪"} ${h.name}: ${w.done} de ${w.target}`))
  const tasks = data.tasks.filter((t) => t.done && inWeek(t.doneAt?.slice(0, 10))).length
  const books = data.books.filter((b) => b.status === "lido" && inWeek(b.finishedAt))
  const extra = [
    ...(tasks ? [`${tasks} ${tasks === 1 ? "tarefa concluída" : "tarefas concluídas"}`] : []),
    ...books.map((b) => `livro terminado: ${b.title}`),
  ]
  if (extra.length) lines.push("", ...extra.map((x) => `• ${x}`))
  const some = habits.some(({ w }) => w.done) || extra.length
  lines.push("", some ? "O que você fez conta. O que funcionou? Se quiser, me conte e eu guardo." : "Semana quieta acontece. Segunda começa do zero, sem dívida.")
  return lines.join("\n")
}

const monthName = (date: string) => parseISO(date).toLocaleDateString("pt-BR", { month: "long" })

/** Dia 1º: o que já está marcado no mês e o que cada meta pede para seguir no ritmo. */
export function monthAhead(data: LifeData, from: string, items: { date: string; title: string; time?: string }[], state: GoogleState): string {
  const month = from.slice(0, 7)
  const monthsLeft = 13 - Number(from.slice(5, 7))
  const lines = [`Seu ${monthName(from)}:`]

  const dated = [
    ...items.map((i) => ({ date: i.date, text: i.time ? `${i.time} ${i.title}` : i.title })),
    ...data.tasks.filter((t) => !t.done && t.due?.startsWith(month) && t.due >= from).map((t) => ({ date: t.due!, text: `✏️ ${t.title}` })),
  ].sort((a, b) => a.date.localeCompare(b.date))
  // Um evento de vários dias aparece uma vez só.
  const seen = new Set<string>()
  const unique = dated.filter((d) => !seen.has(d.text) && !!seen.add(d.text))
  if (unique.length) lines.push("", ...unique.slice(0, 20).map((d) => `• ${shortDay(d.date)}: ${d.text}`))
  if (unique.length > 20) lines.push(`…e mais ${unique.length - 20} no calendário.`)
  if (!unique.length) lines.push("", "Nada marcado ainda.")

  const goals = focusGoals(data, from).flatMap((g) => {
    const p = goalProgress(data, g, from)
    if (!p.target || p.done >= p.target) return []
    return [`• ${g.title}: ${Math.ceil((p.target - p.done) / monthsLeft)} ${p.unit} neste mês`]
  })
  if (goals.length) lines.push("", "Para seguir no ritmo:", ...goals)
  if (state === "nao_conectado") lines.push("", "Seu Google Calendar não está conectado. Conecte em /life → Calendário.")
  if (state === "indisponivel") lines.push("", "Não consegui ler seu Google Calendar agora.")
  return lines.join("\n")
}

/** Último dia do mês: o que aconteceu, sem cobrança. */
export function monthReview(data: LifeData, today: string): string {
  const month = today.slice(0, 7)
  const inMonth = (d: string | undefined) => !!d && d.startsWith(month) && d <= today
  const lines = [`Fechando ${monthName(today)}:`]
  if (data.habits.length) {
    lines.push("", ...data.habits.map((h) => {
      const n = h.doneDates.filter(inMonth).length
      return `• ${h.name}: ${n} ${n === 1 ? "dia" : "dias"}`
    }))
  }
  const tasks = data.tasks.filter((t) => t.done && inMonth(t.doneAt?.slice(0, 10))).length
  const books = data.books.filter((b) => b.status === "lido" && inMonth(b.finishedAt))
  if (tasks) lines.push(`• ${tasks} ${tasks === 1 ? "tarefa concluída" : "tarefas concluídas"}`)
  if (books.length) lines.push(`• Livros: ${books.map((b) => b.title).join(", ")}`)
  const board = scoreboard(data, today)
  if (board.length) lines.push("", "Seu ano até aqui:", ...board)
  lines.push("", "2 minutos em Meu ano → Ano: o que funcionou, o que travou, o que ajustar.")
  return lines.join("\n")
}
