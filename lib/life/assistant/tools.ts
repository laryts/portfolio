// O que a IA pode fazer. Só ler e acrescentar/marcar: não existe ferramenta que apague.
import { addDays } from "../dates"
import { uid } from "../format"
import { habitDone, monthTotals, sortTasks, expenseByCategory } from "../selectors"
import { goalsOfYear, planYear } from "../year"
import { goalProgress, habitWeek, inferMeasure, paceText, progressText } from "../goals"
import { AREA_IDS, EXPENSE_CATEGORIES, GROCERY_CATEGORIES, INCOME_CATEGORIES, type AreaId, type LifeData } from "../types"

export interface ToolDef {
  name: string
  description: string
  schema: Record<string, unknown>
  /** Pode alterar `data`; devolve o que a IA lê como resultado. */
  run: (data: LifeData, input: Record<string, unknown>, today: string) => unknown
}

const DATE = /^\d{4}-\d{2}-\d{2}$/
const str = (v: unknown, max = 200) => (typeof v === "string" ? v.trim().slice(0, max) : "")
const date = (v: unknown, fallback: string) => (typeof v === "string" && DATE.test(v) ? v : fallback)
const area = (v: unknown): AreaId => (AREA_IDS.includes(v as AreaId) ? (v as AreaId) : "pessoal")

function need(value: string, field: string): string {
  if (!value) throw new Error(`Faltou o campo ${field}`)
  return value
}

const object = (properties: Record<string, unknown>, required: string[] = []) => ({
  type: "object",
  properties,
  required,
  additionalProperties: false,
})
const S = { type: "string" }
const DAY = { type: "string", description: "AAAA-MM-DD" }
const AREA = { type: "string", enum: AREA_IDS }

export function overview(data: LifeData, today: string) {
  const year = planYear(today, data.goals)
  const { focus, queue } = goalsOfYear(data.goals, year)
  return {
    hoje: today,
    metas_em_foco: focus.map((g) => {
      const p = goalProgress(data, g, today)
      return { id: g.id, titulo: g.title, progresso: progressText(p), ritmo: paceText(p), medida: g.measure }
    }),
    sonhos_na_fila: queue.map((g) => ({ id: g.id, titulo: g.title })),
    tarefas_abertas: sortTasks(data.tasks.filter((t) => !t.done))
      .slice(0, 25)
      .map((t) => ({ id: t.id, titulo: t.title, prazo: t.due })),
    habitos: data.habits.map((h) => {
      const week = habitWeek(h, today)
      return { id: h.id, nome: h.name, feito_hoje: habitDone(h, today), semana: `${week.done}/${week.target}`, meta_id: h.goalId }
    }),
    compromissos_14_dias: data.events
      .filter((e) => e.date >= today && e.date <= addDays(today, 14))
      .map((e) => ({ titulo: e.title, data: e.date, hora: e.time })),
    mercado: data.groceries.filter((g) => !g.done).map((g) => g.name),
  }
}

export const TOOLS: ToolDef[] = [
  {
    name: "ver_resumo",
    description: "Metas do ano, tarefas abertas, hábitos, compromissos e mercado, com os ids. Chame antes de concluir ou marcar algo.",
    schema: object({}),
    run: (data, _input, today) => overview(data, today),
  },
  {
    name: "ver_financas",
    description: "Entradas, saídas e gastos por categoria de um mês.",
    schema: object({ mes: { type: "string", description: "AAAA-MM" } }),
    run: (data, input, today) => {
      const month = /^\d{4}-\d{2}$/.test(str(input.mes)) ? str(input.mes) : today.slice(0, 7)
      return { mes: month, centavos: monthTotals(data.transactions, month), por_categoria_centavos: expenseByCategory(data.transactions, month) }
    },
  },
  {
    name: "criar_tarefa",
    description: "Cria uma tarefa ou lembrete.",
    schema: object({ titulo: S, prazo: DAY, area: AREA, prioridade: { type: "integer", enum: [1, 2, 3] } }, ["titulo"]),
    run: (data, input) => {
      const task = {
        id: uid(),
        title: need(str(input.titulo), "titulo"),
        area: area(input.area),
        priority: ([1, 2, 3].includes(input.prioridade as number) ? input.prioridade : 2) as 1 | 2 | 3,
        due: typeof input.prazo === "string" && DATE.test(input.prazo) ? input.prazo : undefined,
        done: false,
        createdAt: new Date().toISOString(),
      }
      data.tasks.unshift(task)
      return { criado: task.title, prazo: task.due ?? "sem prazo" }
    },
  },
  {
    name: "concluir_tarefa",
    description: "Marca uma tarefa como feita.",
    schema: object({ id: S }, ["id"]),
    run: (data, input) => {
      const task = data.tasks.find((t) => t.id === input.id)
      if (!task) throw new Error("Tarefa não encontrada")
      task.done = true
      task.doneAt = new Date().toISOString()
      return { concluida: task.title }
    },
  },
  {
    name: "adicionar_ao_mercado",
    description: "Adiciona itens à lista de mercado.",
    schema: object(
      { itens: { type: "array", items: object({ nome: S, categoria: { type: "string", enum: GROCERY_CATEGORIES }, quantidade: S }, ["nome"]) } },
      ["itens"]
    ),
    run: (data, input) => {
      const items = Array.isArray(input.itens) ? (input.itens as Record<string, unknown>[]).slice(0, 30) : []
      const added = items.map((i) => str(i.nome, 80)).filter(Boolean)
      for (const i of items) {
        const name = str(i.nome, 80)
        if (!name) continue
        const category = GROCERY_CATEGORIES.find((c) => c === i.categoria) ?? "Outros"
        data.groceries.unshift({ id: uid(), name, qty: str(i.quantidade, 20) || undefined, category, done: false, createdAt: new Date().toISOString() })
      }
      return { adicionados: added }
    },
  },
  {
    name: "registrar_dinheiro",
    description: "Registra um gasto ou uma receita. Valor em reais.",
    schema: object(
      {
        tipo: { type: "string", enum: ["gasto", "receita"] },
        valor: { type: "number" },
        categoria: { type: "string", enum: [...EXPENSE_CATEGORIES, ...INCOME_CATEGORIES] },
        descricao: S,
        data: DAY,
      },
      ["tipo", "valor", "categoria", "descricao"]
    ),
    run: (data, input, today) => {
      const value = Number(input.valor)
      if (!Number.isFinite(value) || value <= 0 || value > 10_000_000) throw new Error("Valor inválido")
      const out = input.tipo !== "receita"
      const allowed: readonly string[] = out ? EXPENSE_CATEGORIES : INCOME_CATEGORIES
      const category = allowed.includes(str(input.categoria)) ? str(input.categoria) : out ? "Outros" : "Outras receitas"
      data.transactions.unshift({
        id: uid(),
        type: out ? "out" : "in",
        amountCents: Math.round(value * 100),
        category,
        description: str(input.descricao),
        date: date(input.data, today),
        createdAt: new Date().toISOString(),
      })
      return { registrado: { tipo: out ? "gasto" : "receita", valor: value, categoria: category, data: date(input.data, today) } }
    },
  },
  {
    name: "criar_compromisso",
    description: "Cria um compromisso no calendário do app.",
    schema: object({ titulo: S, data: DAY, hora: { type: "string", description: "HH:mm" } }, ["titulo", "data"]),
    run: (data, input, today) => {
      const time = /^([01]\d|2[0-3]):[0-5]\d$/.test(str(input.hora)) ? str(input.hora) : undefined
      const event = { id: uid(), title: need(str(input.titulo), "titulo"), date: date(input.data, today), time, area: "pessoal" as AreaId }
      data.events.unshift(event)
      return { criado: event }
    },
  },
  {
    name: "somar_na_meta",
    description: "Soma progresso em uma meta de medida 'numero' (ex.: vendeu 2 caixas). Metas de hábito ou de livros avançam sozinhas: não use nelas.",
    schema: object({ id: S, quantidade: { type: "number" } }, ["id", "quantidade"]),
    run: (data, input, today) => {
      const goal = data.goals.find((g) => g.id === input.id)
      if (!goal) throw new Error("Meta não encontrada")
      if (goal.year && goal.measure !== "numero") throw new Error("Essa meta avança pelo hábito ou pelos livros lidos")
      const amount = Number(input.quantidade)
      if (!Number.isFinite(amount) || amount <= 0 || amount > 10_000_000) throw new Error("Quantidade inválida")
      goal.current += amount
      return { meta: goal.title, progresso: progressText(goalProgress(data, goal, today)) }
    },
  },
  {
    name: "marcar_habito",
    description: "Marca um hábito como feito em um dia (padrão: hoje).",
    schema: object({ id: S, data: DAY }, ["id"]),
    run: (data, input, today) => {
      const habit = data.habits.find((h) => h.id === input.id)
      if (!habit) throw new Error("Hábito não encontrado")
      const day = date(input.data, today)
      if (day > today) throw new Error("Não dá para marcar um dia no futuro")
      if (!habit.doneDates.includes(day)) habit.doneDates.push(day)
      return { feito: habit.name, data: day }
    },
  },
  {
    name: "criar_habito",
    description: "Cria um hábito para marcar. Use meta_id se ele alimenta uma meta do ano. Para apagar, peça que ela use /habitos.",
    schema: object({ nome: S, vezes_por_semana: { type: "integer", minimum: 1, maximum: 7 }, meta_id: S }, ["nome"]),
    run: (data, input) => {
      const result = createHabit(data, str(input.nome, 80))
      const habit = data.habits.find((h) => h.name === (result.criado ?? result.ja_existia))!
      const times = Number(input.vezes_por_semana)
      if (Number.isInteger(times) && times >= 1 && times <= 7) habit.perWeek = times
      if (data.goals.some((g) => g.id === input.meta_id)) habit.goalId = String(input.meta_id)
      return result
    },
  },
  {
    name: "renomear_habito",
    description: "Troca o nome de um hábito, mantendo o histórico.",
    schema: object({ id: S, nome: S }, ["id", "nome"]),
    run: (data, input) => {
      const habit = data.habits.find((h) => h.id === input.id)
      if (!habit) throw new Error("Hábito não encontrado")
      const before = habit.name
      habit.name = need(str(input.nome, 80), "nome")
      return { de: before, para: habit.name }
    },
  },
  {
    name: "anotar_momento",
    description: "Guarda uma lembrança ou anotação do dia no diário.",
    schema: object({ titulo: S, texto: S }, ["titulo"]),
    run: (data, input, today) => {
      const title = need(str(input.titulo, 120), "titulo")
      data.moments.unshift({ id: uid(), date: today, title, text: str(input.texto, 2000), tags: [], createdAt: new Date().toISOString() })
      return { anotado: title }
    },
  },
  {
    name: "guardar_sobre_a_rotina",
    description: "Guarda algo duradouro sobre a rotina ou preferências dela (ex.: 'treino de manhã não funciona'). Não use para tarefas nem para fatos de um dia só.",
    schema: object({ texto: S }, ["texto"]),
    run: (data, input) => {
      const text = need(str(input.texto, 200), "texto")
      if (data.routine.length >= 40) throw new Error("A lista de rotina está cheia; ela pode apagar itens com /rotina")
      if (!data.routine.some((r) => r.text.toLowerCase() === text.toLowerCase())) data.routine.push({ id: uid(), text })
      return { guardado: text }
    },
  },
  {
    name: "guardar_sonho",
    description: "Guarda um sonho ou meta nova na fila do ano (não entra em foco).",
    schema: object({ titulo: S, numero: { type: "number" }, unidade: S }, ["titulo"]),
    run: (data, input, today) => {
      const title = need(str(input.titulo, 120), "titulo")
      const year = planYear(today, data.goals)
      data.goals.unshift({
        id: uid(), title, area: "pessoal", unit: str(input.unidade, 20), current: 0, target: Math.max(0, Number(input.numero) || 0),
        year, focus: false, measure: inferMeasure({ title, unit: str(input.unidade, 20) }), createdAt: new Date().toISOString(),
      })
      return { guardado: title, ano: year }
    },
  },
]

export function createHabit(data: LifeData, name: string) {
  need(name, "nome")
  const existing = data.habits.find((h) => h.name.toLowerCase() === name.toLowerCase())
  if (existing) return { ja_existia: existing.name }
  data.habits.push({ id: uid(), name, area: "pessoal", doneDates: [], createdAt: new Date().toISOString() })
  return { criado: name }
}
