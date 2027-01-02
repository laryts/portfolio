// Integração com o Google Calendar (somente leitura).
// O refresh token fica cifrado (AES-256-GCM) no mesmo armazenamento do app.
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "crypto"
import { readRaw, writeRaw } from "./store"
import { timeZone as timeZoneName } from "../assistant/time"

const TOKEN_KEY = "lari-life:google:v1"
// Escrever eventos (criar, editar, excluir) e listar as agendas. Quem conectou antes só tinha leitura: precisa reconectar.
const SCOPE = "https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/calendar.calendarlist.readonly"

export class GoogleNotConfiguredError extends Error {}

export interface CalendarEvent {
  id: string
  calendarId: string // agenda a que pertence ("primary" ou o id da agenda compartilhada)
  title: string
  allDay: boolean
  date: string // YYYY-MM-DD (data de início, no fuso do Google)
  startAt?: string // ISO, para eventos com horário
  endAt?: string
  endDate?: string // só em eventos de dia inteiro; o Google manda o dia seguinte ao último
  link?: string
}

function config() {
  const clientId = process.env.GOOGLE_CLIENT_ID
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET
  if (!clientId || !clientSecret) throw new GoogleNotConfiguredError("GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET não configurados")
  // Aceita o domínio com ou sem https://: o Google recusa o redirect_uri sem o protocolo.
  const absolute = (value: string) => (/^https?:\/\//.test(value) ? value : `https://${value}`).replace(/\/$/, "")
  const site = absolute(process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000")
  return {
    clientId,
    clientSecret,
    redirectUri: process.env.GOOGLE_REDIRECT_URI ? absolute(process.env.GOOGLE_REDIRECT_URI) : `${site}/api/life/google/callback`,
    authUrl: process.env.GOOGLE_AUTH_URL || "https://accounts.google.com/o/oauth2/v2/auth",
    tokenUrl: process.env.GOOGLE_TOKEN_URL || "https://oauth2.googleapis.com/token",
    apiBase: process.env.GOOGLE_API_BASE || "https://www.googleapis.com",
  }
}

export function isGoogleConfigured(): boolean {
  return !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET)
}

export function newOAuthState(): string {
  return randomBytes(24).toString("hex")
}

export function buildAuthUrl(state: string): string {
  const c = config()
  const params = new URLSearchParams({
    client_id: c.clientId,
    redirect_uri: c.redirectUri,
    response_type: "code",
    scope: SCOPE,
    access_type: "offline",
    prompt: "consent",
    state,
  })
  return `${c.authUrl}?${params.toString()}`
}

function encryptionKey(): Buffer {
  const secret = process.env.LIFE_SESSION_SECRET || process.env.LIFE_PASSCODE || ""
  return createHash("sha256").update(`${secret}:google-refresh-token`).digest()
}

function encrypt(plain: string): string {
  const iv = randomBytes(12)
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv)
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()])
  return JSON.stringify({ iv: iv.toString("base64"), tag: cipher.getAuthTag().toString("base64"), data: data.toString("base64") })
}

function decrypt(payload: string): string | null {
  try {
    const { iv, tag, data } = JSON.parse(payload) as { iv: string; tag: string; data: string }
    const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), Buffer.from(iv, "base64"))
    decipher.setAuthTag(Buffer.from(tag, "base64"))
    return Buffer.concat([decipher.update(Buffer.from(data, "base64")), decipher.final()]).toString("utf8")
  } catch {
    return null
  }
}

export async function isConnected(): Promise<boolean> {
  return (await readRaw(TOKEN_KEY)) !== null
}

export async function disconnect(): Promise<void> {
  await writeRaw(TOKEN_KEY, null)
}

/** Troca o código do callback por tokens e guarda o refresh token cifrado. */
export async function completeAuthorization(code: string): Promise<void> {
  const c = config()
  const res = await fetch(c.tokenUrl, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: c.clientId,
      client_secret: c.clientSecret,
      redirect_uri: c.redirectUri,
      grant_type: "authorization_code",
    }),
    cache: "no-store",
  })
  const body = (await res.json().catch(() => ({}))) as { refresh_token?: string; error?: string }
  if (!res.ok || !body.refresh_token) {
    throw new Error(`Google não devolveu um refresh token (${body.error ?? res.status})`)
  }
  await writeRaw(TOKEN_KEY, encrypt(body.refresh_token))
}

async function accessToken(): Promise<string> {
  const stored = await readRaw(TOKEN_KEY)
  const refresh = stored ? decrypt(stored) : null
  if (!refresh) throw new Error("NOT_CONNECTED")
  const c = config()
  const res = await fetch(c.tokenUrl, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      refresh_token: refresh,
      client_id: c.clientId,
      client_secret: c.clientSecret,
      grant_type: "refresh_token",
    }),
    cache: "no-store",
  })
  const body = (await res.json().catch(() => ({}))) as { access_token?: string; error?: string }
  if (!res.ok || !body.access_token) {
    // Token revogado ou expirado: desconecta para o usuário reconectar.
    if (body.error === "invalid_grant") await disconnect()
    throw new Error(body.error === "invalid_grant" ? "NOT_CONNECTED" : `Falha ao renovar o acesso (${body.error ?? res.status})`)
  }
  return body.access_token
}

interface GoogleItem {
  id: string
  iCalUID?: string
  status?: string
  summary?: string
  htmlLink?: string
  start?: { date?: string; dateTime?: string }
  end?: { date?: string; dateTime?: string }
}

/** As agendas que ela deixa marcadas no Google (a principal, compartilhadas, aniversários...). */
async function calendarIds(apiBase: string, headers: HeadersInit): Promise<string[]> {
  const res = await fetch(`${apiBase}/calendar/v3/users/me/calendarList?maxResults=100`, { headers, cache: "no-store" })
  if (!res.ok) return ["primary"]
  const body = (await res.json()) as { items?: Array<{ id: string; selected?: boolean; primary?: boolean }> }
  const ids = (body.items ?? []).filter((c) => c.selected || c.primary).map((c) => (c.primary ? "primary" : c.id))
  return ids.length ? ids.slice(0, 15) : ["primary"]
}

function toCalendarEvent(item: GoogleItem, calendarId: string): CalendarEvent | null {
  if (item.status === "cancelled") return null
  const allDay = !!item.start?.date && !item.start?.dateTime
  const startAt = item.start?.dateTime
  const date = allDay ? item.start?.date : startAt?.slice(0, 10)
  if (!date) return null
  return {
    id: item.id,
    calendarId,
    title: item.summary || "(sem título)",
    allDay,
    date,
    startAt: allDay ? undefined : startAt,
    endAt: allDay ? undefined : item.end?.dateTime,
    endDate: allDay ? item.end?.date : undefined, // o Google manda o dia seguinte ao último
    link: item.htmlLink,
  }
}

/** Eventos entre duas datas (YYYY-MM-DD, fim exclusivo), já normalizados. */
export async function listEvents(fromIso: string, toIso: string): Promise<CalendarEvent[]> {
  const c = config()
  const headers = { Authorization: `Bearer ${await accessToken()}` }
  const params = new URLSearchParams({
    timeMin: `${fromIso}T00:00:00Z`,
    timeMax: `${toIso}T00:00:00Z`,
    singleEvents: "true",
    orderBy: "startTime",
    maxResults: "250",
  })
  const lists = await Promise.all(
    (await calendarIds(c.apiBase, headers)).map(async (id) => {
      const res = await fetch(`${c.apiBase}/calendar/v3/calendars/${encodeURIComponent(id)}/events?${params.toString()}`, {
        headers,
        cache: "no-store",
      })
      // Uma agenda secundária com problema não derruba as outras.
      if (!res.ok) {
        if (id === "primary") throw new Error(`Google Calendar respondeu ${res.status}`)
        return []
      }
      const items = ((await res.json()) as { items?: GoogleItem[] }).items ?? []
      return items.map((item) => ({ item, calendarId: id }))
    })
  )

  const events: CalendarEvent[] = []
  const seen = new Set<string>() // o mesmo convite pode estar em duas agendas
  for (const { item, calendarId } of lists.flat()) {
    const event = toCalendarEvent(item, calendarId)
    if (!event) continue
    const key = `${item.iCalUID ?? item.id}:${item.start?.dateTime ?? item.start?.date}`
    if (seen.has(key)) continue
    seen.add(key)
    events.push(event)
  }
  return events.sort((a, b) => (a.startAt ?? a.date).localeCompare(b.startAt ?? b.date))
}

// ---------- escrita ----------

export interface EventInput {
  title: string
  allDay: boolean
  date: string // AAAA-MM-DD (início)
  time?: string // HH:mm, só com hora
  endTime?: string // HH:mm; sem ele, 1 hora
  endDate?: string // dia inteiro: último dia, inclusive
}

const DATE = /^\d{4}-\d{2}-\d{2}$/
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/

/** Valida o que veio do site ou do bot. Devolve a mensagem de erro ou o evento pronto. */
export function parseEventInput(raw: unknown): EventInput | string {
  const r = (raw ?? {}) as Record<string, unknown>
  const title = typeof r.title === "string" ? r.title.trim().slice(0, 200) : ""
  if (!title) return "Falta o título"
  const date = typeof r.date === "string" && DATE.test(r.date) ? r.date : ""
  if (!date) return "Data inválida"
  if (r.allDay) {
    const endDate = typeof r.endDate === "string" && DATE.test(r.endDate) ? r.endDate : date
    if (endDate < date) return "O último dia vem antes do primeiro"
    return { title, allDay: true, date, endDate }
  }
  const time = typeof r.time === "string" && TIME.test(r.time) ? r.time : ""
  if (!time) return "Horário inválido"
  const endTime = typeof r.endTime === "string" && TIME.test(r.endTime) && r.endTime > time ? r.endTime : undefined
  return { title, allDay: false, date, time, endTime }
}

/** Soma minutos a um horário "HH:mm", sem passar de 23:59. */
export function addMinutes(time: string, minutes: number): string {
  const [h, m] = time.split(":").map(Number)
  const total = Math.min(23 * 60 + 59, h * 60 + m + minutes)
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`
}

const nextDay = (iso: string) => new Date(Date.parse(`${iso}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10)

const REMINDERS = { useDefault: false, overrides: [{ method: "popup", minutes: 0 }] }

function toGoogleBody(input: EventInput) {
  if (input.allDay) {
    // No Google, o fim de um evento de dia inteiro é exclusivo: um dia depois do último.
    return { summary: input.title, start: { date: input.date }, end: { date: nextDay(input.endDate ?? input.date) } }
  }
  const time = input.time!
  const end = input.endTime ?? addMinutes(time, 60)
  const timeZone = timeZoneName()
  return {
    summary: input.title,
    start: { dateTime: `${input.date}T${time}:00`, timeZone },
    end: { dateTime: `${input.date}T${end}:00`, timeZone },
    // Aviso no horário exato, sem depender do padrão da agenda.
    reminders: REMINDERS,
  }
}

async function calendarFetch(path: string, method: string, body?: unknown): Promise<Response> {
  const token = await accessToken()
  const res = await fetch(`${config().apiBase}/calendar/v3${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
  })
  // Conectada antes da permissão de escrita: o Google recusa com "insufficient authentication scopes".
  if (res.status === 403 && (await res.clone().text()).includes("insufficient")) throw new Error("NEEDS_WRITE")
  return res
}

export async function createGoogleEvent(input: EventInput): Promise<CalendarEvent> {
  const res = await calendarFetch("/calendars/primary/events", "POST", toGoogleBody(input))
  if (!res.ok) throw new Error(`Google Calendar respondeu ${res.status}`)
  const event = toCalendarEvent((await res.json()) as GoogleItem, "primary")
  if (!event) throw new Error("Google devolveu um evento sem data")
  return event
}

export async function updateGoogleEvent(calendarId: string, eventId: string, input: EventInput): Promise<void> {
  const res = await calendarFetch(`/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`, "PATCH", toGoogleBody(input))
  if (!res.ok) throw new Error(`Google Calendar respondeu ${res.status}`)
}

export async function deleteGoogleEvent(calendarId: string, eventId: string): Promise<void> {
  const res = await calendarFetch(`/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`, "DELETE")
  // 410: já tinha sido apagado em outro lugar.
  if (!res.ok && res.status !== 410) throw new Error(`Google Calendar respondeu ${res.status}`)
}
