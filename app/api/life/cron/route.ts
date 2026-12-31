import { NextResponse, type NextRequest } from "next/server"
import { sendBriefing } from "@/lib/life/assistant/telegram"

export const dynamic = "force-dynamic"

/** Chamado pelo cron da Vercel (vercel.json) com o CRON_SECRET. */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Não autorizado" }, { status: 401 })
  }
  const chatId = process.env.TELEGRAM_CHAT_ID
  if (!chatId) return NextResponse.json({ skipped: "TELEGRAM_CHAT_ID não configurado" })
  await sendBriefing(chatId)
  return NextResponse.json({ ok: true })
}
