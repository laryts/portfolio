"use client"

// Mural: vision board (o que quero) e mood board (como quero me sentir), mais a palavra do ano e a carta.
import * as React from "react"
import { ImagePlus, Loader2, Quote, Trash2 } from "lucide-react"
import { toast } from "sonner"
import { useLife } from "../store"
import { Card, Empty, Field, Segmented, Sheet, TextArea, TextInput, haptic } from "../ui"
import { uid } from "@/lib/life/format"
import { planOf } from "@/lib/life/year"
import type { BoardItem, BoardKind, YearPlan } from "@/lib/life/types"

const NOTE_COLORS = ["plum", "coral", "mustard", "teal", "sky", "pink"]
const MAX_UPLOAD_CHARS = 680_000

export function useUpdatePlan(year: number) {
  const { update } = useLife()
  return React.useCallback(
    (fn: (plan: YearPlan) => YearPlan) =>
      update((prev) => ({ ...prev, years: { ...prev.years, [year]: fn(planOf(prev, year)) } })),
    [update, year]
  )
}

/** Reduz a foto no próprio aparelho: fica leve para o banco e para abrir no celular. */
async function compress(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file)
  for (const [size, quality] of [[1200, 0.82], [1000, 0.72], [800, 0.64]]) {
    const scale = Math.min(1, size / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement("canvas")
    canvas.width = Math.round(bitmap.width * scale)
    canvas.height = Math.round(bitmap.height * scale)
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    let out = canvas.toDataURL("image/webp", quality)
    // Safari antigo não gera WebP e devolve PNG.
    if (!out.startsWith("data:image/webp")) out = canvas.toDataURL("image/jpeg", quality)
    if (out.length <= MAX_UPLOAD_CHARS) return out
  }
  throw new Error("Imagem grande demais")
}

export function YearBoard({ year }: { year: number }) {
  const { data } = useLife()
  const updatePlan = useUpdatePlan(year)
  const plan = planOf(data, year)
  const [board, setBoard] = React.useState<BoardKind>("visao")
  const [uploading, setUploading] = React.useState(0)
  const [editing, setEditing] = React.useState<BoardItem | null>(null)
  const [text, setText] = React.useState("")
  const fileRef = React.useRef<HTMLInputElement>(null)
  const items = plan.board.filter((i) => i.board === board)

  const addItem = (item: Omit<BoardItem, "id" | "board">) =>
    updatePlan((p) => ({ ...p, board: [{ ...item, id: uid(), board }, ...p.board] }))

  const upload = async (files: FileList | null) => {
    const list = Array.from(files ?? [])
    if (!list.length) return
    setUploading(list.length)
    for (const file of list) {
      try {
        const res = await fetch("/api/life/images", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ dataUrl: await compress(file) }),
        })
        if (!res.ok) throw new Error()
        const { id } = (await res.json()) as { id: string }
        addItem({ imageId: id })
        haptic(8)
      } catch {
        haptic([20, 40, 20])
        toast.error(`Não consegui enviar ${file.name}. Confira a conexão e tente outra vez.`)
      }
      setUploading((n) => n - 1)
    }
  }

  const open = (item: BoardItem) => {
    setEditing(item)
    setText(item.text ?? "")
  }

  const saveEditing = () => {
    if (!editing) return
    const value = text.trim() || undefined
    if (editing.id) updatePlan((p) => ({ ...p, board: p.board.map((i) => (i.id === editing.id ? { ...i, text: value } : i)) }))
    else if (value) addItem({ text: value, color: NOTE_COLORS[plan.board.length % NOTE_COLORS.length] })
    haptic(8)
    setEditing(null)
  }

  const removeEditing = () => {
    if (!editing) return
    updatePlan((p) => ({ ...p, board: p.board.filter((i) => i.id !== editing.id) }))
    if (editing.imageId) void fetch(`/api/life/images/${editing.imageId}`, { method: "DELETE" }).catch(() => {})
    haptic([12, 40, 12])
    setEditing(null)
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-4 md:grid-cols-2">
        <Card tint>
          <Field label={`Palavra de ${year}`} hint="Uma só. Ela aparece no topo da tela Hoje.">
            <TextInput
              value={plan.word ?? ""}
              maxLength={24}
              placeholder="Ex.: presença"
              onChange={(e) => updatePlan((p) => ({ ...p, word: e.target.value }))}
              className="l-display !text-[28px]"
            />
          </Field>
        </Card>
        <Letter year={year} value={plan.letter ?? ""} onSave={(letter) => updatePlan((p) => ({ ...p, letter }))} />
      </div>

      <Card>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <Segmented<BoardKind>
            label="Tipo de mural"
            value={board}
            onChange={setBoard}
            options={[
              { value: "visao", label: "Vision board" },
              { value: "mood", label: "Mood board" },
            ]}
          />
          <div className="flex gap-2">
            <button type="button" className="l-btn l-btn-ghost l-focus" onClick={() => open({ id: "", board })}>
              <Quote className="h-4 w-4" aria-hidden /> Frase
            </button>
            <button type="button" className="l-btn l-btn-plum l-focus" disabled={uploading > 0} onClick={() => fileRef.current?.click()}>
              <ImagePlus className="h-4 w-4" aria-hidden /> Fotos
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              multiple
              hidden
              onChange={(e) => {
                void upload(e.target.files).then(() => {
                  e.target.value = ""
                })
              }}
            />
          </div>
        </div>
        <p className="l-muted mb-4 text-sm">
          {board === "visao" ? "O que você quer viver e conquistar." : "Como você quer que o ano pareça: cores, lugares, sensações."}
        </p>

        {items.length === 0 && uploading === 0 ? (
          <Empty icon={ImagePlus} title="Mural em branco" text="Suba fotos do seu rolo ou prints, ou escreva uma frase." />
        ) : (
          <div className="columns-2 gap-3 md:columns-3 xl:columns-4">
            {Array.from({ length: uploading }, (_, i) => (
              <div key={i} className="l-skeleton mb-3 flex h-40 break-inside-avoid items-center justify-center" role="status" aria-label="Enviando foto">
                <Loader2 className="h-5 w-5 animate-spin l-muted" aria-hidden />
              </div>
            ))}
            {items.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => open(item)}
                className="l-focus mb-3 block w-full break-inside-avoid overflow-hidden rounded-2xl text-left transition-transform active:scale-[0.98]"
              >
                {item.imageId ? <BoardPhoto item={item} /> : (
                  <span className={`area-${item.color ?? "plum"} l-display flex min-h-[120px] items-center justify-center p-5 text-center text-[20px] leading-snug`}>
                    {item.text}
                  </span>
                )}
              </button>
            ))}
          </div>
        )}
      </Card>

      <Sheet
        open={!!editing}
        onOpenChange={(o) => !o && setEditing(null)}
        title={editing?.imageId ? "Foto" : editing?.id ? "Editar frase" : "Nova frase"}
        footer={
          <>
            {editing?.id && (
              <button type="button" className="l-btn l-btn-danger l-focus mr-auto" onClick={removeEditing}>
                <Trash2 className="h-4 w-4" aria-hidden /> Remover
              </button>
            )}
            <button type="button" className="l-btn l-btn-plum l-focus" onClick={saveEditing}>Salvar</button>
          </>
        }
      >
        <div className="space-y-4 pb-4">
          {editing?.imageId && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={`/api/life/images/${editing.imageId}`} alt={editing.text ?? "Foto do mural"} className="max-h-[40dvh] w-full rounded-2xl object-contain" />
          )}
          <Field label={editing?.imageId ? "Legenda (opcional)" : "Frase"}>
            <TextArea value={text} maxLength={160} onChange={(e) => setText(e.target.value)} />
          </Field>
        </div>
      </Sheet>
    </div>
  )
}

function BoardPhoto({ item }: { item: BoardItem }) {
  const [state, setState] = React.useState<"loading" | "ok" | "error">("loading")
  const ref = React.useRef<HTMLImageElement>(null)
  // A foto pode já ter carregado do cache antes do React ligar o onLoad.
  React.useEffect(() => {
    if (ref.current?.complete && ref.current.naturalWidth > 0) setState("ok")
  }, [])

  return (
    <span className="relative block">
      {state === "loading" && <span className="l-skeleton block h-40" />}
      {state === "error" && <span className="area-ink flex h-32 items-center justify-center p-4 text-center text-xs">Foto indisponível agora</span>}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        ref={ref}
        src={`/api/life/images/${item.imageId}`}
        alt={item.text ?? "Foto do mural"}
        onLoad={() => setState("ok")}
        onError={() => setState("error")}
        className={state === "ok" ? "block w-full" : "absolute h-px w-px opacity-0"}
      />
      {item.text && <span className="block bg-[var(--l-surface-2)] px-3 py-2 text-xs font-semibold">{item.text}</span>}
    </span>
  )
}

function Letter({ year, value, onSave }: { year: number; value: string; onSave: (v: string) => void }) {
  const [open, setOpen] = React.useState(false)
  const [draft, setDraft] = React.useState("")
  return (
    <Card tint className="flex flex-col justify-between gap-4">
      <div>
        <p className="l-label">Carta para você em 31/12/{year}</p>
        <p className="l-muted text-sm">
          {value ? "Guardada. Melhor reler só no fim do ano." : "Como você quer se sentir quando o ano acabar?"}
        </p>
      </div>
      <button
        type="button"
        className="l-btn l-btn-ghost l-focus self-start"
        onClick={() => {
          setDraft(value)
          setOpen(true)
        }}
      >
        {value ? "Abrir carta" : "Escrever carta"}
      </button>
      <Sheet
        open={open}
        onOpenChange={setOpen}
        title={`Querida Lari de dezembro de ${year}`}
        footer={
          <button
            type="button"
            className="l-btn l-btn-plum l-focus"
            onClick={() => {
              onSave(draft.trim())
              haptic(8)
              setOpen(false)
            }}
          >
            Guardar carta
          </button>
        }
      >
        <div className="pb-4">
          <TextArea aria-label="Carta" rows={10} maxLength={4000} value={draft} onChange={(e) => setDraft(e.target.value)} />
        </div>
      </Sheet>
    </Card>
  )
}
