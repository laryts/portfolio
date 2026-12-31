import { toISO } from "../dates"

export const timeZone = () => process.env.LIFE_TIMEZONE || "America/Sao_Paulo"

/** O servidor roda em UTC; aqui "hoje" e as horas são as do fuso da dona do painel. */
export function localParts(instant: Date): { date: string; minutes: number } {
  const local = new Date(instant.toLocaleString("en-US", { timeZone: timeZone() }))
  return { date: toISO(local), minutes: local.getHours() * 60 + local.getMinutes() }
}

export const today = (now = new Date()) => localParts(now).date
