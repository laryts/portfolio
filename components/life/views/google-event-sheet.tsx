"use client"

// Criar, editar e excluir eventos direto no Google Calendar.
import * as React from "react"
import { Field, Segmented, Sheet, TextInput, haptic } from "../ui"
import { googleLocalDate, googleLocalTime, writeGoogleEvent, type CalendarEvent } from "../google-calendar"

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** null = criar um evento novo. */
  event: CalendarEvent | null
  defaultDate: string
  onSaved: () => void
}

const pad = (n: number) => String(n).padStart(2, "0")
const shiftDay = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)
const plusMinutes = (time: string, n: number) => {
  const [h, m] = time.split(":").map(Number)
  const total = Math.min(23 * 60 + 59, h * 60 + m + n)
  return `${pad(Math.floor(total / 60))}:${pad(total % 60)}`
}
const clock = (iso: string) => {
  const d = new Date(iso)
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export function GoogleEventSheet({ open, onOpenChange, event, defaultDate, onSaved }: Props) {
  const [title, setTitle] = React.useState("")
  const [kind, setKind] = React.useState<"hora" | "dia">("hora")
  const [date, setDate] = React.useState(defaultDate)
  const [endDate, setEndDate] = React.useState(defaultDate)
  const [time, setTime] = React.useState("09:00")
  const [endTime, setEndTime] = React.useState("10:00")
  const [busy, setBusy] = React.useState(false)
  const [confirming, setConfirming] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)

  React.useEffect(() => {
    if (!open) return
    setConfirming(false)
    setError(null)
    setBusy(false)
    if (event) {
      const start = googleLocalDate(event)
      const startTime = googleLocalTime(event) ?? "09:00"
      setTitle(event.title)
      setKind(event.allDay ? "dia" : "hora")
      setDate(start)
      // O Google guarda o fim de dia inteiro como o dia seguinte; a tela mostra o último dia.
      setEndDate(event.allDay && event.endDate ? shiftDay(event.endDate, -1) : start)
      setTime(startTime)
      setEndTime(event.endAt ? clock(event.endAt) : plusMinutes(startTime, 60))
    } else {
      setTitle("")
      setKind("hora")
      setDate(defaultDate)
      setEndDate(defaultDate)
      setTime("09:00")
      setEndTime("10:00")
    }
  }, [open, event, defaultDate])

  const allDay = kind === "dia"
  const valid = title.trim().length > 0 && !!date && (allDay ? !!endDate && endDate >= date : !!time && endTime > time)

  const run = async (method: "POST" | "PATCH" | "DELETE", body: Record<string, unknown>) => {
    setBusy(true)
    setError(null)
    const result = await writeGoogleEvent(method, body)
    setBusy(false)
    if (!result.ok) return setError(result.error)
    haptic(8)
    onSaved()
    onOpenChange(false)
  }

  const save = (e?: React.FormEvent) => {
    e?.preventDefault()
    if (!valid || busy) return
    const body = allDay
      ? { title: title.trim(), allDay: true, date, endDate }
      : { title: title.trim(), allDay: false, date, time, endTime }
    if (event) void run("PATCH", { ...body, calendarId: event.calendarId, id: event.id })
    else void run("POST", body)
  }

  const remove = () => {
    if (!event || busy) return
    if (!confirming) return setConfirming(true)
    void run("DELETE", { calendarId: event.calendarId, id: event.id })
  }

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={event ? "Editar no Google" : "Novo evento no Google"}
      description="Vai direto para o seu Google Calendar."
      footer={
        <>
          {event ? (
            <button type="button" className="l-btn l-btn-ghost l-focus mr-auto" style={{ color: "var(--l-danger)" }} disabled={busy} onClick={remove}>
              {confirming ? "Toque de novo para excluir" : "Excluir"}
            </button>
          ) : null}
          <button type="button" className="l-btn l-btn-ghost l-focus" onClick={() => onOpenChange(false)}>Cancelar</button>
          <button type="button" className="l-btn l-btn-plum l-focus" disabled={!valid || busy} onClick={() => save()}>
            {busy ? "Salvando…" : "Salvar"}
          </button>
        </>
      }
    >
      <form onSubmit={save} className="space-y-5 pb-4">
        <Field label="Título">
          <TextInput autoFocus value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} placeholder="Ex.: dentista" />
        </Field>
        <div>
          <p className="l-label">Quando</p>
          <Segmented<"hora" | "dia"> label="Com horário ou dia inteiro" value={kind} onChange={setKind} options={[{ value: "hora", label: "Com horário" }, { value: "dia", label: "Dia inteiro" }]} />
        </div>
        {allDay ? (
          <div className="grid grid-cols-2 gap-3">
            <Field label="Primeiro dia"><TextInput type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
            <Field label="Último dia"><TextInput type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} /></Field>
          </div>
        ) : (
          <>
            <Field label="Dia"><TextInput type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Começa"><TextInput type="time" value={time} onChange={(e) => setTime(e.target.value)} /></Field>
              <Field label="Termina"><TextInput type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} /></Field>
            </div>
            {!!time && !!endTime && endTime <= time && (
              <p className="text-xs" style={{ color: "var(--l-danger)" }}>O fim precisa ser depois do começo.</p>
            )}
          </>
        )}
        {error === "NEEDS_WRITE" ? (
          <p role="alert" className="text-sm" style={{ color: "var(--l-danger)" }}>
            Para criar e editar, o app precisa de permissão de escrita no Google.{" "}
            <a href="/api/life/google/connect" className="font-semibold underline">Reconectar o Google Calendar</a>
          </p>
        ) : error === "NOT_CONNECTED" ? (
          <p role="alert" className="text-sm" style={{ color: "var(--l-danger)" }}>
            O Google Calendar não está conectado. <a href="/api/life/google/connect" className="font-semibold underline">Conectar</a>
          </p>
        ) : error ? (
          <p role="alert" className="text-sm" style={{ color: "var(--l-danger)" }}>{error === "FAILED" ? "Não consegui salvar no Google agora. Tente de novo." : error}</p>
        ) : null}
      </form>
    </Sheet>
  )
}
