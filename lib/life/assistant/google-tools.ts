// Ferramentas do bot para o Google Calendar. Excluir nunca acontece na conversa: pede um toque de confirmação.
import { addDays } from "../dates"
import { uid } from "../format"
import { readRaw, writeRaw } from "../server/store"
import { createGoogleEvent, deleteGoogleEvent, isConnected, isGoogleConfigured, listEvents, parseEventInput, updateGoogleEvent, type EventInput } from "../server/google"
import type { Button } from "./briefing"

const HOUR = { type: "string", description: "HH:mm" }
const DAY = { type: "string", description: "AAAA-MM-DD" }
const EVENT_FIELDS = {
  titulo: { type: "string" },
  data: DAY,
  hora: HOUR,
  hora_fim: HOUR,
  dia_inteiro: { type: "boolean" },
  data_fim: { type: "string", description: "Dia inteiro que vai até outro dia: último dia, AAAA-MM-DD" },
}

export const GOOGLE_TOOLS = [
  {
    name: "ver_eventos_google",
    description: "Lista eventos do Google Calendar de um período (padrão: 7 dias a partir de hoje), com calendario_id e id. Chame antes de editar ou excluir.",
    schema: {
      type: "object",
      properties: { de: DAY, dias: { type: "integer", minimum: 1, maximum: 31 } },
      additionalProperties: false,
    },
  },
  {
    name: "criar_evento_google",
    description: "Cria um evento no Google Calendar. Com hora: use hora (HH:mm). Dia inteiro: dia_inteiro true.",
    schema: { type: "object", properties: EVENT_FIELDS, required: ["titulo", "data"], additionalProperties: false },
  },
  {
    name: "editar_evento_google",
    description: "Altera um evento do Google. Pegue calendario_id e id com ver_eventos_google. Envie todos os campos do evento, não só o que mudou.",
    schema: {
      type: "object",
      properties: { calendario_id: { type: "string" }, id: { type: "string" }, ...EVENT_FIELDS },
      required: ["calendario_id", "id", "titulo", "data"],
      additionalProperties: false,
    },
  },
  {
    name: "excluir_evento_google",
    description: "Pede confirmação para excluir um evento do Google. Não exclui na hora: ela confirma num botão.",
    schema: {
      type: "object",
      properties: { calendario_id: { type: "string" }, id: { type: "string" }, titulo: { type: "string" } },
      required: ["calendario_id", "id"],
      additionalProperties: false,
    },
  },
]

export const GOOGLE_TOOL_NAMES = GOOGLE_TOOLS.map((t) => t.name)

type Result = { content: string; isError: boolean }

const str = (v: unknown, max = 200) => (typeof v === "string" ? v.trim().slice(0, max) : "")

/** Monta o evento a partir do que a IA mandou, com a mesma validação do site. */
function eventFrom(input: Record<string, unknown>): EventInput | string {
  return parseEventInput({
    title: str(input.titulo),
    allDay: input.dia_inteiro === true,
    date: str(input.data, 10),
    time: str(input.hora, 5),
    endTime: str(input.hora_fim, 5) || undefined,
    endDate: str(input.data_fim, 10) || undefined,
  })
}

export async function runGoogleTool(
  name: string,
  input: Record<string, unknown>,
  ctx: { day: string; send: (text: string, keyboard?: Button[][]) => Promise<void> }
): Promise<Result> {
  if (!(isGoogleConfigured() && (await isConnected()))) {
    return { content: "O Google Calendar não está conectado. Diga para conectar em /life → Calendário.", isError: true }
  }
  try {
    if (name === "ver_eventos_google") {
      const from = /^\d{4}-\d{2}-\d{2}$/.test(str(input.de, 10)) ? str(input.de, 10) : ctx.day
      const days = Math.min(31, Math.max(1, Math.round(Number(input.dias)) || 7))
      const events = await listEvents(from, addDays(from, days))
      return {
        content: JSON.stringify(
          events.map((e) => ({
            calendario_id: e.calendarId,
            id: e.id,
            titulo: e.title,
            data: e.date,
            hora: e.allDay ? undefined : e.startAt?.slice(11, 16),
            dia_inteiro: e.allDay,
          }))
        ),
        isError: false,
      }
    }

    if (name === "criar_evento_google") {
      const parsed = eventFrom(input)
      if (typeof parsed === "string") return { content: parsed, isError: true }
      const event = await createGoogleEvent(parsed)
      return { content: JSON.stringify({ criado: event.title, data: event.date, hora: event.startAt?.slice(11, 16) }), isError: false }
    }

    if (name === "editar_evento_google") {
      const calendarId = str(input.calendario_id, 200)
      const id = str(input.id, 200)
      if (!calendarId || !id) return { content: "Falta o calendario_id ou o id. Use ver_eventos_google.", isError: true }
      const parsed = eventFrom(input)
      if (typeof parsed === "string") return { content: parsed, isError: true }
      await updateGoogleEvent(calendarId, id, parsed)
      return { content: JSON.stringify({ editado: parsed.title, data: parsed.date }), isError: false }
    }

    if (name === "excluir_evento_google") {
      const calendarId = str(input.calendario_id, 200)
      const id = str(input.id, 200)
      if (!calendarId || !id) return { content: "Falta o calendario_id ou o id. Use ver_eventos_google.", isError: true }
      const title = str(input.titulo) || "este evento"
      const key = uid().slice(0, 8)
      await writeRaw(`gdel:${key}`, JSON.stringify({ calendarId, id, title }))
      await ctx.send(`Excluir "${title}" do Google Calendar? Não dá para desfazer.`, [
        [{ text: "Sim, excluir", callback_data: `gx:${key}` }],
        [{ text: "Cancelar", callback_data: "gx:no" }],
      ])
      return { content: "Pedi a confirmação na conversa. Ainda não excluí: só diga isso.", isError: false }
    }

    return { content: `Ferramenta desconhecida: ${name}`, isError: true }
  } catch (error) {
    const message = error instanceof Error ? error.message : ""
    if (message === "NEEDS_WRITE") return { content: "Falta a permissão de escrita no Google. Diga para reconectar em /life → Calendário.", isError: true }
    console.error("[life] google tool", name, message)
    return { content: "Não consegui falar com o Google agora. Tente de novo daqui a pouco.", isError: true }
  }
}

/** Toque em "Sim, excluir". */
export async function confirmGoogleDelete(key: string): Promise<{ ok: boolean; title?: string; error?: string }> {
  const raw = await readRaw(`gdel:${key}`)
  if (!raw) return { ok: false, error: "Essa confirmação já não vale." }
  await writeRaw(`gdel:${key}`, null)
  const { calendarId, id, title } = JSON.parse(raw) as { calendarId: string; id: string; title: string }
  try {
    await deleteGoogleEvent(calendarId, id)
    return { ok: true, title }
  } catch {
    return { ok: false, error: "Não consegui excluir agora. Tente de novo." }
  }
}
