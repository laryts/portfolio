import { NextResponse, type NextRequest } from "next/server"
import { isAuthenticated } from "@/lib/life/server/auth"
import { telegram } from "@/lib/life/assistant/telegram"
import { env } from "@/lib/life/server/env"

export const dynamic = "force-dynamic"

/** Abrir uma vez, já logada no /life: liga o bot a este site. */
export async function GET(request: NextRequest) {
  if (!(await isAuthenticated())) return NextResponse.json({ error: "Entre no /life primeiro" }, { status: 401 })
  const secret = env("TELEGRAM_WEBHOOK_SECRET")
  if (!secret || !env("TELEGRAM_BOT_TOKEN")) {
    return NextResponse.json({ error: "Configure TELEGRAM_BOT_TOKEN e TELEGRAM_WEBHOOK_SECRET" }, { status: 503 })
  }
  try {
    const url = `${request.nextUrl.origin}/api/telegram`
    await telegram("setWebhook", { url, secret_token: secret, allowed_updates: ["message", "callback_query"] })
    await telegram("setMyCommands", {
      commands: [
        { command: "hoje", description: "Resumo do dia" },
        { command: "noite", description: "Marcar o que fiz hoje" },
        { command: "semana", description: "Organizar a semana" },
        { command: "revisao", description: "Como foi a semana" },
        { command: "mes", description: "Organizar o mês" },
        { command: "habitos", description: "Ver e apagar hábitos" },
        { command: "rotina", description: "O que sei da sua rotina" },
        { command: "modelo", description: "Ver ou trocar a IA" },
        { command: "limpar", description: "Esquecer a conversa" },
        { command: "ajuda", description: "O que sei fazer" },
      ],
    })
    return NextResponse.json({ ok: true, webhook: url })
  } catch (error) {
    console.error("[life] telegram setup", error instanceof Error ? error.message : error)
    return NextResponse.json({ error: "O Telegram recusou. Confira o token." }, { status: 502 })
  }
}
