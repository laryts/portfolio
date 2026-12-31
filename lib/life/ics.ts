// Gera um .ics com lembretes recorrentes (Google Agenda, Apple Calendar, Outlook).
import { addDays, parseISO, todayISO } from "./dates"

const stamp = (iso: string, time: string) => `${iso.replace(/-/g, "")}T${time.replace(":", "")}00`

/** `weekday`: 0 = domingo ... 6 = sábado. Horários "flutuantes": valem no fuso do aparelho. */
export function reminderCalendar(year: number, weekday: number, time: string, url: string): string {
  const jan1 = `${year}-01-01`
  const today = todayISO()
  let first = today > jan1 ? today : jan1
  while (parseISO(first).getDay() !== weekday) first = addDays(first, 1)

  const event = (uid: string, start: string, rule: string, title: string, description: string) => [
    "BEGIN:VEVENT",
    `UID:${uid}-${year}@lari-life`,
    `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, "").slice(0, 15)}Z`,
    `DTSTART:${stamp(start, time)}`,
    "DURATION:PT10M",
    `RRULE:${rule};UNTIL=${year}1231T235959`,
    `SUMMARY:${title}`,
    `DESCRIPTION:${description} ${url}`,
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    `DESCRIPTION:${title}`,
    "TRIGGER:PT0M",
    "END:VALARM",
    "END:VEVENT",
  ]

  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//lari-life//PT",
    ...event("semana", first, "FREQ=WEEKLY", `${year}: 2 minutos com as suas metas`, "Marque o que fez e escolha o próximo passo."),
    ...event("mes", today > jan1 ? today.slice(0, 8) + "01" : jan1, "FREQ=MONTHLY;BYMONTHDAY=1", `${year}: revisão do mês`, "O que funcionou, o que travou, o que ajustar."),
    "END:VCALENDAR",
    "",
  ].join("\r\n")
}
