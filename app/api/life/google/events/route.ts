import { NextResponse, type NextRequest } from "next/server"
import { isAuthenticated } from "@/lib/life/server/auth"
import { createGoogleEvent, deleteGoogleEvent, listEvents, parseEventInput, updateGoogleEvent } from "@/lib/life/server/google"

export const dynamic = "force-dynamic"
const noStore = { "Cache-Control": "no-store" }
const DATE = /^\d{4}-\d{2}-\d{2}$/
const MAX_DAYS = 62

export async function GET(request: NextRequest) {
  if (!(await isAuthenticated())) return NextResponse.json({ error: "Não autorizado" }, { status: 401, headers: noStore })
  const from = request.nextUrl.searchParams.get("from") ?? ""
  const to = request.nextUrl.searchParams.get("to") ?? ""
  if (!DATE.test(from) || !DATE.test(to) || to <= from) {
    return NextResponse.json({ error: "Período inválido" }, { status: 400, headers: noStore })
  }
  const days = (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000
  if (days > MAX_DAYS) return NextResponse.json({ error: "Período longo demais" }, { status: 400, headers: noStore })

  try {
    const events = await listEvents(from, to)
    return NextResponse.json({ events }, { headers: noStore })
  } catch (error) {
    return failure(error, "google events")
  }
}

/** Criar evento no Google. */
export async function POST(request: NextRequest) {
  if (!(await isAuthenticated())) return NextResponse.json({ error: "Não autorizado" }, { status: 401, headers: noStore })
  const input = parseEventInput(await request.json().catch(() => null))
  if (typeof input === "string") return NextResponse.json({ error: input }, { status: 400, headers: noStore })
  try {
    return NextResponse.json({ event: await createGoogleEvent(input) }, { headers: noStore })
  } catch (error) {
    return failure(error, "google create")
  }
}

/** Editar um evento existente (calendarId e id vêm da listagem). */
export async function PATCH(request: NextRequest) {
  if (!(await isAuthenticated())) return NextResponse.json({ error: "Não autorizado" }, { status: 401, headers: noStore })
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
  const ref = eventRef(body)
  if (!ref) return NextResponse.json({ error: "Evento não identificado" }, { status: 400, headers: noStore })
  const input = parseEventInput(body)
  if (typeof input === "string") return NextResponse.json({ error: input }, { status: 400, headers: noStore })
  try {
    await updateGoogleEvent(ref.calendarId, ref.id, input)
    return NextResponse.json({ ok: true }, { headers: noStore })
  } catch (error) {
    return failure(error, "google update")
  }
}

/** Excluir um evento. */
export async function DELETE(request: NextRequest) {
  if (!(await isAuthenticated())) return NextResponse.json({ error: "Não autorizado" }, { status: 401, headers: noStore })
  const ref = eventRef((await request.json().catch(() => null)) as Record<string, unknown> | null)
  if (!ref) return NextResponse.json({ error: "Evento não identificado" }, { status: 400, headers: noStore })
  try {
    await deleteGoogleEvent(ref.calendarId, ref.id)
    return NextResponse.json({ ok: true }, { headers: noStore })
  } catch (error) {
    return failure(error, "google delete")
  }
}

function eventRef(body: Record<string, unknown> | null): { calendarId: string; id: string } | null {
  const calendarId = typeof body?.calendarId === "string" ? body.calendarId : ""
  const id = typeof body?.id === "string" ? body.id : ""
  return calendarId && id ? { calendarId, id } : null
}

function failure(error: unknown, where: string) {
  const message = error instanceof Error ? error.message : "Erro"
  // Códigos que a tela trata de forma própria (reconectar, conectar).
  if (message === "NOT_CONNECTED" || message === "NEEDS_WRITE") {
    return NextResponse.json({ error: message }, { status: 409, headers: noStore })
  }
  console.error(`[life] ${where}`, message)
  return NextResponse.json({ error: "Não consegui falar com o Google Calendar agora." }, { status: 502, headers: noStore })
}
