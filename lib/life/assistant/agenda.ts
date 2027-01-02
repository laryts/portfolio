// Agenda (app + Google, só leitura) e horários livres, calculados em código e não pela IA.
import { addDays, diffDays } from "../dates"
import { isConnected, isGoogleConfigured, listEvents } from "../server/google"
import type { LifeData } from "../types"
import { localParts } from "./time"

export interface Busy {
  date: string
  title: string
  start?: number // minutos desde 00:00; sem hora = dia inteiro
  end?: number
}

export type GoogleState = "ok" | "nao_conectado" | "indisponivel"

const DAY_START = 7 * 60
const DAY_END = 22 * 60

export const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`
export const toMinutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5))

export async function agenda(data: LifeData, from: string, days: number): Promise<{ items: Busy[]; google: GoogleState }> {
  const last = addDays(from, days - 1)
  const inRange = (d: string) => d >= from && d <= last
  const items: Busy[] = data.events
    .filter((e) => inRange(e.date))
    // Compromissos do app não têm duração: contam como 1 hora.
    .map((e) => ({ date: e.date, title: e.title, ...(e.time ? { start: toMinutes(e.time), end: toMinutes(e.time) + 60 } : {}) }))

  let google: GoogleState = "nao_conectado"
  try {
    if (isGoogleConfigured() && (await isConnected())) {
      // Um dia de folga de cada lado, porque a busca do Google é em UTC.
      for (const e of await listEvents(addDays(from, -1), addDays(last, 2))) {
        if (!e.startAt) {
          // Evento de vários dias (viagem, por exemplo) aparece em cada um deles.
          const end = e.endDate && e.endDate > e.date ? e.endDate : addDays(e.date, 1)
          for (let d = e.date > from ? e.date : from; d < end && d <= last; d = addDays(d, 1)) items.push({ date: d, title: e.title })
          continue
        }
        const start = localParts(new Date(e.startAt))
        if (!inRange(start.date)) continue
        const end = e.endAt ? localParts(new Date(e.endAt)) : undefined
        const endMinutes = !end ? start.minutes + 60 : end.date > start.date ? 24 * 60 : end.minutes
        items.push({ date: start.date, title: e.title, start: start.minutes, end: endMinutes })
      }
      google = "ok"
    }
  } catch (error) {
    console.error("[life] agenda", error instanceof Error ? error.message : error)
    google = "indisponivel"
  }
  items.sort((a, b) => (a.date === b.date ? (a.start ?? -1) - (b.start ?? -1) : a.date < b.date ? -1 : 1))
  return { items, google }
}

/** Intervalos livres de pelo menos `min` minutos entre 07:00 e 22:00. */
export function freeSlots(items: Busy[], date: string, min = 30): [number, number][] {
  const busy = items.filter((i) => i.date === date && i.start !== undefined).sort((a, b) => a.start! - b.start!)
  const out: [number, number][] = []
  let cursor = DAY_START
  for (const b of busy) {
    const gapEnd = Math.min(b.start!, DAY_END)
    if (gapEnd - cursor >= min) out.push([cursor, gapEnd])
    cursor = Math.max(cursor, b.end!)
  }
  if (DAY_END - cursor >= min) out.push([cursor, DAY_END])
  return out
}

export const AGENDA_TOOL = {
  name: "ver_agenda",
  description: "Compromissos e horários livres (07:00 a 22:00) a partir de uma data. Use para qualquer pergunta sobre agenda ou tempo livre.",
  schema: {
    type: "object",
    properties: { de: { type: "string", description: "AAAA-MM-DD" }, dias: { type: "integer", minimum: 1, maximum: 14 } },
    required: ["de"],
    additionalProperties: false,
  },
}

export async function agendaForAi(data: LifeData, input: Record<string, unknown>, now: string) {
  const asked = typeof input.de === "string" && /^\d{4}-\d{2}-\d{2}$/.test(input.de) ? input.de : now
  const from = Math.abs(diffDays(now, asked)) > 400 ? now : asked
  const days = Math.min(14, Math.max(1, Math.round(Number(input.dias)) || 1))
  const { items, google } = await agenda(data, from, days)
  return {
    google_calendar: google,
    aviso: google === "ok" ? undefined : "Só estou vendo o calendário do app; diga isso ao responder.",
    dias: Array.from({ length: days }, (_, i) => {
      const date = addDays(from, i)
      return {
        data: date,
        compromissos: items.filter((e) => e.date === date).map((e) => ({ titulo: e.title, das: e.start === undefined ? "dia todo" : hhmm(e.start), ate: e.end === undefined ? undefined : hhmm(e.end) })),
        livre: freeSlots(items, date).map(([a, b]) => `${hhmm(a)}-${hhmm(b)}`),
      }
    }),
  }
}
