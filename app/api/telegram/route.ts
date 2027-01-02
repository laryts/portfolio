import { timingSafeEqual } from "crypto"
import { after, NextResponse, type NextRequest } from "next/server"
import { readRaw, writeRaw } from "@/lib/life/server/store"
import { env } from "@/lib/life/server/env"
import type { Button } from "@/lib/life/assistant/briefing"
import { handleButton, handleMessage, send } from "@/lib/life/assistant/telegram"

export const dynamic = "force-dynamic"
export const maxDuration = 60

interface Update {
  update_id: number
  message?: { text?: string; chat: { id: number; type: string } }
  callback_query?: { id: string; data?: string; message?: { message_id: number; chat: { id: number; type: string }; reply_markup?: { inline_keyboard: Button[][] } } }
}

function validSecret(received: string | null): boolean {
  const expected = env("TELEGRAM_WEBHOOK_SECRET")
  if (!expected || !received) return false
  const a = Buffer.from(received)
  const b = Buffer.from(expected)
  return a.length === b.length && timingSafeEqual(a, b)
}

export async function POST(request: NextRequest) {
  if (!validSecret(request.headers.get("x-telegram-bot-api-secret-token"))) {
    console.warn("[life] telegram: secret não confere (401)")
    return NextResponse.json({ error: "Não autorizado" }, { status: 401 })
  }
  const update = (await request.json().catch(() => null)) as Update | null
  const chat = update?.message?.chat ?? update?.callback_query?.message?.chat
  if (!update || !chat || chat.type !== "private") {
    console.log("[life] telegram: ignorado (sem chat privado)", { hasUpdate: !!update, type: chat?.type })
    return NextResponse.json({ ok: true })
  }

  const owner = env("TELEGRAM_CHAT_ID")
  console.log("[life] telegram: recebido", { kind: update.callback_query ? "botao" : "mensagem", ownerSet: !!owner })
  if (String(chat.id) !== owner) {
    console.log("[life] telegram: chat ignorado (dono não configurado ou diferente)", { ownerSet: !!owner, ownerLength: owner?.length ?? 0 })
    // Antes de configurar o dono, só informa o próprio id de quem escreveu.
    if (!owner && update.message) after(() => send(chat.id, `Seu chat id é ${chat.id}. Coloque em TELEGRAM_CHAT_ID na Vercel.`))
    return NextResponse.json({ ok: true })
  }

  // O Telegram reenvia quando demora: cada atualização é tratada uma vez.
  const last = Number((await readRaw("tg:last_update")) ?? 0)
  if (update.update_id <= last) {
    console.log("[life] telegram: atualização repetida, ignorada", { id: update.update_id })
    return NextResponse.json({ ok: true })
  }
  await writeRaw("tg:last_update", String(update.update_id))

  // Responde já e trabalha depois.
  after(async () => {
    try {
      const button = update.callback_query
      if (button?.data && button.message) {
        await handleButton({ id: button.id, data: button.data, chatId: chat.id, messageId: button.message.message_id, keyboard: button.message.reply_markup?.inline_keyboard })
      } else if (update.message?.text) {
        await handleMessage(chat.id, update.message.text)
      } else if (update.message) {
        await send(chat.id, "Por enquanto só entendo texto.")
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      console.error("[life] telegram: falhou ao responder", message, error instanceof Error ? error.stack : "")
      // Sem isso a pessoa fica olhando para uma mensagem sem resposta.
      await send(chat.id, `Não consegui responder agora (${message.slice(0, 200)}). Tente de novo em instantes.`).catch(() => {})
    }
  })
  return NextResponse.json({ ok: true })
}
