import { NextResponse, type NextRequest } from "next/server"
import { parseISO } from "@/lib/life/dates"
import { today } from "@/lib/life/assistant/time"
import { sendBriefing, sendMonth, sendWeek } from "@/lib/life/assistant/telegram"
import { env } from "@/lib/life/server/env"

export const dynamic = "force-dynamic"
export const maxDuration = 60

/** Manhã: chamado pelo cron da Vercel (vercel.json) com o CRON_SECRET. */
export async function GET(request: NextRequest) {
  const secret = env("CRON_SECRET")
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Não autorizado" }, { status: 401 })
  }
  const chatId = env("TELEGRAM_CHAT_ID")
  if (!chatId) return NextResponse.json({ skipped: "TELEGRAM_CHAT_ID não configurado" })
  await sendBriefing(chatId, { buttons: false })
  if (today().endsWith("-01")) await sendMonth(chatId)
  if (parseISO(today()).getDay() === 0) await sendWeek(chatId)
  return NextResponse.json({ ok: true })
}
