"use client"

import * as React from "react"
import { BellRing, ChevronLeft, ChevronRight, Plus, Sparkles } from "lucide-react"
import { toast } from "sonner"
import { useLife } from "../store"
import { AddButton, AreaBadge, Card, Empty, Field, PageHeader, ProgressBar, Segmented, Select, SectionTitle, Sheet, TextArea, TextInput, haptic } from "../ui"
import { RowActions, emptyToUndef, parseFloatSafe } from "./shared"
import { useUpdatePlan, YearBoard } from "./year-board"
import { HabitToggle } from "./year-shared"
import { GoalsView } from "./goals"
import { goalProgress, habitsOf, habitYear, paceText, progressText } from "@/lib/life/goals"
import { AREAS, AREA_IDS, MAX_FOCUS, type AreaId, type Goal, type GoalMeasure, type MonthReview } from "@/lib/life/types"
import { formatDayShort, formatMonthTitle, shiftMonth, todayISO } from "@/lib/life/dates"
import { daysUntilYear, goalsOfYear, pendingReview, planOf, planYear } from "@/lib/life/year"
import { reminderCalendar } from "@/lib/life/ics"

type Tab = "metas" | "mural" | "ano"

const MEASURES: { value: GoalMeasure; label: string }[] = [
  { value: "habito", label: "Por um hábito" },
  { value: "livros", label: "Livros lidos" },
  { value: "numero", label: "Eu informo" },
]

/** Vezes por semana que dão conta do número no ano. */
const weeklyPace = (target: number) => Math.min(7, Math.max(1, Math.ceil(target / 52)))

function GoalSheet({ open, onOpenChange, goal, year, focusFull }: { open: boolean; onOpenChange: (o: boolean) => void; goal: Goal | null; year: number; focusFull: boolean }) {
  const { data, add, patch, update } = useLife()
  const [title, setTitle] = React.useState("")
  const [measure, setMeasure] = React.useState<GoalMeasure>("habito")
  const [target, setTarget] = React.useState("")
  const [unit, setUnit] = React.useState("")
  const [current, setCurrent] = React.useState("")
  const [habitName, setHabitName] = React.useState("")
  const [perWeek, setPerWeek] = React.useState<number | null>(null)
  const [why, setWhy] = React.useState("")
  const [area, setArea] = React.useState<AreaId>("pessoal")
  const linked = goal ? habitsOf(data, goal.id)[0] : undefined

  React.useEffect(() => {
    if (!open) return
    setTitle(goal?.title ?? "")
    setMeasure(goal?.measure ?? "habito")
    setTarget(goal?.target ? String(goal.target) : "")
    setUnit(goal?.unit ?? "")
    setCurrent(goal?.current ? String(goal.current) : "")
    setHabitName(linked?.name ?? "")
    setPerWeek(linked?.perWeek ?? null)
    setWhy(goal?.why ?? "")
    setArea(goal?.area ?? "pessoal")
    // `linked` muda a cada marcação; o formulário só reinicia ao abrir.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, goal])

  const targetNum = Math.max(0, parseFloatSafe(target, 0))
  const times = perWeek ?? (measure === "livros" || !targetNum ? 7 : weeklyPace(targetNum))
  const valid = title.trim().length > 0

  const save = (e?: React.FormEvent) => {
    e?.preventDefault()
    if (!valid) return
    const payload = {
      title: title.trim(),
      measure,
      why: emptyToUndef(why),
      area,
      target: targetNum,
      unit: unit.trim(),
      current: Math.max(0, parseFloatSafe(current, 0)),
    }
    let goalId = goal?.id
    if (goal) patch("goals", goal.id, payload)
    else {
      goalId = crypto.randomUUID()
      const created: Goal = { ...payload, id: goalId, year, focus: !focusFull, createdAt: new Date().toISOString() }
      update((prev) => ({ ...prev, goals: [created, ...prev.goals] }))
    }
    const name = habitName.trim()
    if (name && measure !== "numero") {
      if (linked) patch("habits", linked.id, { name, perWeek: times })
      else add("habits", { name, perWeek: times, goalId, area, doneDates: [] })
    }
    haptic(8)
    onOpenChange(false)
  }

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={goal ? "Editar meta" : `Meta de ${year}`}
      description={!goal && focusFull ? `Você já tem ${MAX_FOCUS} em foco, então esta entra na fila.` : "Meta é onde você quer chegar. Hábito é o que você faz."}
      footer={
        <>
          <button type="button" className="l-btn l-btn-ghost l-focus" onClick={() => onOpenChange(false)}>Cancelar</button>
          <button type="button" className="l-btn l-btn-plum l-focus" disabled={!valid} onClick={() => save()}>Salvar</button>
        </>
      }
    >
      <form onSubmit={save} className="space-y-5 pb-4">
        <Field label="Qual é a meta?">
          <TextInput autoFocus value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} placeholder="Ex.: 250 treinos no ano" />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Quanto no ano?">
            <TextInput inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value)} placeholder="250" />
          </Field>
          <Field label="De quê?">
            <TextInput value={unit} maxLength={20} onChange={(e) => setUnit(e.target.value)} placeholder="treinos" />
          </Field>
        </div>
        <div>
          <p className="l-label">Como o número anda?</p>
          <Segmented<GoalMeasure> label="Como medir" value={measure} onChange={setMeasure} options={MEASURES} />
        </div>
        {measure !== "numero" && (
          <>
            <Field label="Qual hábito leva até lá?" hint="É o que você vai marcar no dia.">
              <TextInput value={habitName} maxLength={80} onChange={(e) => setHabitName(e.target.value)} placeholder={measure === "livros" ? "Ex.: ler 30 páginas" : "Ex.: treinar"} />
            </Field>
            <div>
              <p className="l-label">Quantas vezes por semana?</p>
              <Segmented<number> label="Vezes por semana" value={times} onChange={setPerWeek} options={[1, 2, 3, 4, 5, 6, 7].map((n) => ({ value: n, label: `${n}x` }))} />
            </div>
          </>
        )}
        <Field label="Já fez antes de começar a marcar?" hint="Opcional. Soma no total.">
          <TextInput inputMode="decimal" value={current} onChange={(e) => setCurrent(e.target.value)} placeholder="0" />
        </Field>
        <Field label="Por que isso importa?" hint="Opcional. Ajuda nos dias sem vontade.">
          <TextInput value={why} maxLength={160} onChange={(e) => setWhy(e.target.value)} />
        </Field>
        <Field label="Área">
          <Select value={area} onChange={(e) => setArea(e.target.value as AreaId)}>
            {AREA_IDS.map((a) => <option key={a} value={a}>{AREAS[a].label}</option>)}
          </Select>
        </Field>
      </form>
    </Sheet>
  )
}

function FocusCard({ goal, onEdit }: { goal: Goal; onEdit: () => void }) {
  const { data, patch, remove } = useLife()
  const today = todayISO()
  const p = goalProgress(data, goal, today)
  const habits = habitsOf(data, goal.id)
  const step = (delta: number) => {
    haptic(delta > 0 ? 8 : 4)
    patch("goals", goal.id, { current: Math.max(0, goal.current + delta) })
  }
  return (
    <Card className="flex flex-col gap-4 !p-4 md:!p-5">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <AreaBadge area={goal.area} />
          <h3 className="l-display mt-3 text-[20px] leading-snug">{goal.title}</h3>
          {goal.why && <p className="l-muted mt-1 text-sm italic">{goal.why}</p>}
        </div>
        <RowActions label={goal.title} onEdit={onEdit} onDelete={() => remove("goals", goal.id)} />
      </div>

      <div>
        <div className="mb-2 flex items-baseline justify-between gap-3">
          <p className="l-display text-[22px] leading-none">{progressText(p)}</p>
          <p className="l-muted text-right text-xs font-semibold">{paceText(p)}</p>
        </div>
        {p.target > 0 && <ProgressBar value={Math.min(100, (p.done / p.target) * 100)} color={AREAS[goal.area].color as "teal"} label={`${goal.title}: ${progressText(p)}`} />}
      </div>

      <div className="mt-auto space-y-2">
        {goal.measure === "numero" ? (
          <div className="flex items-center gap-2">
            <button type="button" className="l-btn l-btn-ghost l-focus h-11 px-4" aria-label={`Somar 1 em ${goal.title}`} onClick={() => step(1)}>
              <Plus className="h-4 w-4" aria-hidden /> 1
            </button>
            {goal.current > 0 && (
              <button type="button" className="l-btn-icon l-focus" aria-label={`Desfazer 1 em ${goal.title}`} onClick={() => step(-1)}>−1</button>
            )}
          </div>
        ) : habits.length ? (
          habits.map((h) => <HabitToggle key={h.id} habit={h} today={today} />)
        ) : (
          <button type="button" className="l-btn l-btn-ghost l-focus h-11 w-full" onClick={onEdit}>Escolher o hábito</button>
        )}
        {goal.measure === "livros" && (
          <a href="#leitura" className="l-focus l-muted inline-flex min-h-[44px] items-center text-xs font-semibold">O número vem dos livros lidos em Leitura</a>
        )}
      </div>

      <button type="button" className="l-focus l-muted min-h-[44px] self-start text-xs font-semibold" onClick={() => patch("goals", goal.id, { focus: false })}>
        Pausar e mandar para a fila
      </button>
    </Card>
  )
}

function GoalsTab({ year, onAdd, onEdit }: { year: number; onAdd: () => void; onEdit: (g: Goal) => void }) {
  const { data, patch, remove } = useLife()
  const { focus, queue } = goalsOfYear(data.goals, year)
  const wait = daysUntilYear(year, todayISO())

  if (!focus.length && !queue.length) {
    return (
      <Card>
        <Empty
          icon={Sparkles}
          title={`Comece ${year} leve`}
          text={`Anote tudo o que você sonha. Depois só ${MAX_FOCUS} ficam em foco: o resto espera na fila, sem culpa.`}
          action={<AddButton label="Primeira meta" onClick={onAdd} />}
        />
      </Card>
    )
  }

  return (
    <div className="space-y-6">
      <section>
        <SectionTitle>Em foco</SectionTitle>
        {wait > 0 && <p className="l-muted mb-3 text-sm">O placar começa em 01/01/{year}. Por enquanto, é só planejar.</p>}
        {focus.length === 0 ? (
          <Card><Empty title="Nada em foco" text="Escolha uma meta da fila abaixo." /></Card>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {focus.map((g) => <FocusCard key={g.id} goal={g} onEdit={() => onEdit(g)} />)}
          </div>
        )}
      </section>

      <section>
        <SectionTitle>Sonhos na fila</SectionTitle>
        {queue.length === 0 ? (
          <p className="l-muted text-sm">Fila vazia. Sonhos novos podem esperar aqui.</p>
        ) : (
          <Card className="!py-2">
            <ul>
              {queue.map((g) => (
                <li key={g.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b py-3 last:border-0" style={{ borderColor: "var(--l-border)" }}>
                  <div className="min-w-0 flex-1 basis-40">
                    <p className="text-[15px] font-semibold">{g.title}</p>
                    <p className="l-muted text-xs">{AREAS[g.area].label}</p>
                  </div>
                  <button type="button" className="l-btn l-btn-ghost l-focus" disabled={focus.length >= MAX_FOCUS} onClick={() => { haptic(8); patch("goals", g.id, { focus: true }) }}>
                    Colocar em foco
                  </button>
                  <RowActions label={g.title} onEdit={() => onEdit(g)} onDelete={() => remove("goals", g.id)} />
                </li>
              ))}
            </ul>
          </Card>
        )}
        {focus.length >= MAX_FOCUS && queue.length > 0 && (
          <p className="l-muted mt-2 text-xs">Máximo de {MAX_FOCUS} em foco, de propósito. Pause uma para trocar.</p>
        )}
      </section>
    </div>
  )
}

const REVIEW_FIELDS = [
  ["worked", "O que funcionou?"],
  ["stuck", "O que travou?"],
  ["adjust", "O que vou ajustar (deixar menor, trocar, pausar)?"],
] as const

function Reviews({ year }: { year: number }) {
  const { data } = useLife()
  const updatePlan = useUpdatePlan(year)
  const today = todayISO()
  const reviews = planOf(data, year).reviews
  const [editing, setEditing] = React.useState<MonthReview | null>(null)
  // No começo do mês revisa o anterior; depois, o atual.
  const current = Number(today.slice(8, 10)) <= 7 ? shiftMonth(today.slice(0, 7), -1) : today.slice(0, 7)
  const months = Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, "0")}`)

  return (
    <Card>
      <SectionTitle>Revisão do mês</SectionTitle>
      <p className="l-muted mb-4 text-sm">Três perguntas. Ajustar a meta também conta como continuar.</p>
      <div className="grid grid-cols-4 gap-2 md:grid-cols-6 xl:grid-cols-12">
        {months.map((m) => {
          const review = reviews.find((r) => r.month === m)
          return (
            <button
              key={m}
              type="button"
              disabled={m > current}
              onClick={() => setEditing(review ?? { month: m })}
              aria-label={`${formatMonthTitle(m)}: ${review ? "revisado" : "sem revisão"}`}
              className="l-focus min-h-[44px] rounded-xl text-[13px] font-semibold capitalize disabled:opacity-40"
              style={{ background: review ? "var(--l-teal-soft)" : "var(--l-bg-2)", color: review ? "var(--l-teal)" : "var(--l-ink-2)" }}
            >
              {formatMonthTitle(m).slice(0, 3)}{review ? " ✓" : ""}
            </button>
          )
        })}
      </div>

      <Sheet
        open={!!editing}
        onOpenChange={(o) => !o && setEditing(null)}
        title={editing ? formatMonthTitle(editing.month) : ""}
        footer={
          <button
            type="button"
            className="l-btn l-btn-plum l-focus"
            onClick={() => {
              if (!editing) return
              updatePlan((p) => ({ ...p, reviews: [...p.reviews.filter((r) => r.month !== editing.month), editing] }))
              haptic([10, 30, 10])
              setEditing(null)
            }}
          >
            Salvar revisão
          </button>
        }
      >
        <div className="space-y-4 pb-4">
          {REVIEW_FIELDS.map(([key, label]) => (
            <Field key={key} label={label}>
              <TextArea value={editing?.[key] ?? ""} maxLength={600} onChange={(e) => setEditing((r) => (r ? { ...r, [key]: e.target.value } : r))} />
            </Field>
          ))}
        </div>
      </Sheet>
    </Card>
  )
}

function Routine() {
  const { data, update } = useLife()
  const [text, setText] = React.useState("")
  const save = (e: React.FormEvent) => {
    e.preventDefault()
    const value = text.trim()
    if (!value) return
    update((prev) => ({ ...prev, routine: [...prev.routine, { id: crypto.randomUUID(), text: value }] }))
    setText("")
    haptic(8)
  }
  return (
    <Card>
      <SectionTitle>Sua rotina</SectionTitle>
      <p className="l-muted mb-3 text-sm">O assistente do Telegram usa isto para propor horários.</p>
      {data.routine.length > 0 && (
        <ul className="mb-3">
          {data.routine.map((r) => (
            <li key={r.id} className="flex items-center justify-between gap-3 border-b py-1" style={{ borderColor: "var(--l-border)" }}>
              <span className="min-w-0 text-[15px]">{r.text}</span>
              <RowActions label={r.text} onDelete={() => update((prev) => ({ ...prev, routine: prev.routine.filter((x) => x.id !== r.id) }))} />
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={save} className="flex gap-2">
        <TextInput aria-label="Algo sobre sua rotina" value={text} maxLength={200} onChange={(e) => setText(e.target.value)} placeholder="Ex.: terças eu chego tarde" />
        <button type="submit" className="l-btn l-btn-plum l-focus shrink-0" aria-label="Guardar">
          <Plus className="h-4 w-4" aria-hidden />
        </button>
      </form>
    </Card>
  )
}

function Reminders({ year }: { year: number }) {
  const [weekday, setWeekday] = React.useState("0")
  const [time, setTime] = React.useState("19:00")

  const download = () => {
    const ics = reminderCalendar(year, Number(weekday), time || "19:00", `${window.location.origin}/life#ano`)
    const url = URL.createObjectURL(new Blob([ics], { type: "text/calendar;charset=utf-8" }))
    const link = document.createElement("a")
    link.href = url
    link.download = `lembretes-${year}.ics`
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    haptic(8)
    toast.success("Abra o arquivo baixado para adicionar à sua agenda.")
  }

  return (
    <Card tint>
      <SectionTitle>Para não esquecer</SectionTitle>
      <p className="l-muted mb-4 text-sm">Um lembrete semanal e um mensal na agenda do celular. Configure uma vez.</p>
      <div className="grid grid-cols-2 gap-3 sm:flex sm:items-end">
        <Field label="Dia">
          <Select value={weekday} onChange={(e) => setWeekday(e.target.value)}>
            {["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"].map((d, i) => <option key={d} value={i}>{d}</option>)}
          </Select>
        </Field>
        <Field label="Hora">
          <TextInput type="time" value={time} onChange={(e) => setTime(e.target.value)} />
        </Field>
        <button type="button" className="l-btn l-btn-plum l-focus col-span-2" onClick={download}>
          <BellRing className="h-4 w-4" aria-hidden /> Adicionar à agenda
        </button>
      </div>
    </Card>
  )
}

function YearTab({ year }: { year: number }) {
  const { data } = useLife()
  const today = todayISO()

  return (
    <div className="space-y-4">
      <Card>
        <SectionTitle>Semanas do ano</SectionTitle>
        <p className="l-muted mb-4 text-sm">Cada quadrado é uma semana: claro se teve um passo, cheio se bateu o combinado.</p>
        {data.habits.length === 0 ? (
          <Empty title="Ainda sem hábitos" text="Eles aparecem aqui assim que você criar." />
        ) : (
          <ul className="space-y-5">
            {data.habits.map((g) => {
              const s = habitYear(g, year, today)
              return (
                <li key={g.id}>
                  <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3">
                    <p className="text-sm font-semibold">{g.name}</p>
                    <p className="l-muted text-xs">
                      {s.elapsed ? `presente em ${s.present} de ${s.elapsed} ${s.elapsed === 1 ? "semana" : "semanas"} · ${s.complete} ${s.complete === 1 ? "completa" : "completas"} · ${s.total} ${s.total === 1 ? "passo" : "passos"}` : "começa em janeiro"}
                    </p>
                  </div>
                  <div role="img" aria-label={`${g.name}: ${s.present} semanas com pelo menos um passo`} className="grid grid-cols-[repeat(18,minmax(0,1fr))] gap-1 md:grid-cols-[repeat(27,minmax(0,1fr))] xl:grid-cols-[repeat(53,minmax(0,1fr))]">
                    {s.weeks.map((w) => (
                      <span
                        key={w.start}
                        title={`${formatDayShort(w.start)}: ${w.done}/${w.target}`}
                        className="aspect-square rounded-[4px]"
                        style={{
                          background: w.done >= w.target ? "var(--l-teal)" : w.done ? "color-mix(in srgb, var(--l-teal) 40%, var(--l-bg-2))" : "var(--l-bg-2)",
                          boxShadow: "inset 0 0 0 1px var(--l-border-strong)",
                        }}
                      />
                    ))}
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </Card>
      <Reviews year={year} />
    </div>
  )
}

export function YearView() {
  const { data } = useLife()
  const today = todayISO()
  const [year, setYear] = React.useState(() => planYear(today, data.goals))
  const [tab, setTab] = React.useState<Tab>("metas")
  const [sheet, setSheet] = React.useState<{ open: boolean; goal: Goal | null }>({ open: false, goal: null })
  const word = planOf(data, year).word
  const { focus } = goalsOfYear(data.goals, year)
  const newGoal = () => setSheet({ open: true, goal: null })
  // Na virada, a revisão de dezembro pertence ao ano que passou.
  const review = pendingReview(data, today)
  const reviewYear = review ? Number(review.slice(0, 4)) : year

  return (
    <div>
      <PageHeader
        eyebrow={word ? `Sua palavra: ${word}` : "Metas, planos e sonhos"}
        title={`Meu ${year}`}
        description="Pouca coisa em foco. Você marca o hábito, a meta anda sozinha."
        action={<AddButton label="Nova meta" onClick={newGoal} />}
      />

      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <Segmented<Tab>
          label="Seção"
          value={tab}
          onChange={setTab}
          options={[
            { value: "metas", label: "Metas" },
            { value: "mural", label: "Mural" },
            { value: "ano", label: "Ano" },
          ]}
        />
        <div className="flex items-center">
          <button type="button" className="l-btn-icon l-focus" aria-label="Ano anterior" onClick={() => setYear((y) => y - 1)}>
            <ChevronLeft className="h-5 w-5" aria-hidden />
          </button>
          <span className="l-display min-w-[56px] text-center text-[18px]">{year}</span>
          <button type="button" className="l-btn-icon l-focus" aria-label="Próximo ano" disabled={year > Number(today.slice(0, 4))} onClick={() => setYear((y) => y + 1)}>
            <ChevronRight className="h-5 w-5" aria-hidden />
          </button>
        </div>
      </div>

      {reviewYear < year && (
        <button
          type="button"
          className="l-focus area-mustard mb-4 flex min-h-[44px] w-full items-center justify-between gap-3 rounded-2xl px-4 text-left text-sm font-semibold"
          onClick={() => {
            haptic(6)
            setYear(reviewYear)
            setTab("ano")
          }}
        >
          Antes de seguir: fechar dezembro de {reviewYear}
          <ChevronRight className="h-4 w-4 shrink-0" aria-hidden />
        </button>
      )}

      {tab === "metas" && (
        <div className="space-y-6">
          <GoalsTab year={year} onAdd={newGoal} onEdit={(goal) => setSheet({ open: true, goal })} />
          <section>
            <GoalsView />
          </section>
          <Routine />
          <Reminders year={year} />
        </div>
      )}
      {tab === "mural" && <YearBoard year={year} />}
      {tab === "ano" && <YearTab year={year} />}

      <GoalSheet open={sheet.open} onOpenChange={(open) => setSheet((s) => ({ ...s, open }))} goal={sheet.goal} year={year} focusFull={focus.length >= MAX_FOCUS} />
    </div>
  )
}
