import { randomUUID } from "crypto"
import { NextResponse, type NextRequest } from "next/server"
import { isAuthenticated } from "@/lib/life/server/auth"
import { writeRaw } from "@/lib/life/server/store"

export const dynamic = "force-dynamic"

// O navegador já reduz a foto antes de enviar; este é o teto.
const MAX_CHARS = 700_000
const DATA_URL = /^data:image\/(jpeg|webp|png);base64,[A-Za-z0-9+/]+={0,2}$/

export async function POST(request: NextRequest) {
  try {
    if (!(await isAuthenticated())) return NextResponse.json({ error: "Não autorizado" }, { status: 401 })
    const body = (await request.json().catch(() => null)) as { dataUrl?: unknown } | null
    const dataUrl = body?.dataUrl
    if (typeof dataUrl !== "string" || dataUrl.length > MAX_CHARS || !DATA_URL.test(dataUrl)) {
      return NextResponse.json({ error: "Imagem inválida ou grande demais" }, { status: 400 })
    }
    const id = randomUUID()
    await writeRaw(`img:${id}`, dataUrl)
    return NextResponse.json({ id })
  } catch (error) {
    console.error("[life] image upload error", error)
    return NextResponse.json({ error: "Falha ao salvar a imagem" }, { status: 500 })
  }
}
