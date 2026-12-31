import { NextResponse, type NextRequest } from "next/server"
import { isAuthenticated } from "@/lib/life/server/auth"
import { readRaw, writeRaw } from "@/lib/life/server/store"

export const dynamic = "force-dynamic"

const ID = /^[0-9a-f-]{36}$/
type Context = { params: Promise<{ id: string }> }

async function authorizedId(context: Context): Promise<string | NextResponse> {
  if (!(await isAuthenticated())) return NextResponse.json({ error: "Não autorizado" }, { status: 401 })
  const { id } = await context.params
  return ID.test(id) ? id : NextResponse.json({ error: "Não encontrado" }, { status: 404 })
}

export async function GET(_request: NextRequest, context: Context) {
  const id = await authorizedId(context)
  if (typeof id !== "string") return id
  const dataUrl = await readRaw(`img:${id}`)
  if (!dataUrl) return NextResponse.json({ error: "Não encontrado" }, { status: 404 })
  const [header, base64] = dataUrl.split(",")
  return new NextResponse(Buffer.from(base64, "base64"), {
    headers: {
      "Content-Type": header.slice(5, header.indexOf(";")),
      "Cache-Control": "private, max-age=86400",
      "X-Content-Type-Options": "nosniff",
    },
  })
}

export async function DELETE(_request: NextRequest, context: Context) {
  const id = await authorizedId(context)
  if (typeof id !== "string") return id
  await writeRaw(`img:${id}`, null)
  return NextResponse.json({ ok: true })
}
