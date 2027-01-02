import { NextResponse, type NextRequest } from "next/server"
import { sendNightCheck } from "@/lib/life/assistant/telegram"
import { env } from "@/lib/life/server/env"

export const dynamic = "force-dynamic"
export const maxDuration = 60

/** Noite: chamado pelo cron da Vercel (vercel.json) com o CRON_SECRET. */
export async function GET(request: NextRequest) {
  const secret = env("CRON_SECRET")
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Não autorizado" }, { status: 401 })
  }
  const chatId = env("TELEGRAM_CHAT_ID")
  if (!chatId) return NextResponse.json({ skipped: "TELEGRAM_CHAT_ID não configurado" })
  return NextResponse.json({ ok: true, sent: await sendNightCheck(chatId) })
}
