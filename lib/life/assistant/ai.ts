// Conversa com o modelo escolhido, executando as ferramentas até sair uma resposta.
import Anthropic from "@anthropic-ai/sdk"
import { readRaw, writeRaw } from "../server/store"
import { TOOLS } from "./tools"

export const PROVIDERS = {
  anthropic: { key: "ANTHROPIC_API_KEY", url: "" },
  openrouter: { key: "OPENROUTER_API_KEY", url: "https://openrouter.ai/api/v1" },
  nvidia: { key: "NVIDIA_API_KEY", url: "https://integrate.api.nvidia.com/v1" },
} as const
export type ProviderId = keyof typeof PROVIDERS

export interface ModelChoice {
  provider: ProviderId
  model: string
}

export interface Turn {
  role: "user" | "assistant"
  text: string
}

/** Executa uma ferramenta pelo nome e devolve o resultado em texto. */
export type Execute = (name: string, input: Record<string, unknown>) => Promise<{ content: string; isError: boolean }>

const DEFAULT: ModelChoice = { provider: "anthropic", model: "claude-haiku-5-5" }
const MODEL_KEY = "ai:model"
const MAX_STEPS = 6

/** "provedor:modelo" (o modelo pode ter ":" ou "/", como em "openrouter:meta/x:free"). */
export function parseModel(value: string | null | undefined): ModelChoice | null {
  const [provider, ...rest] = (value ?? "").trim().split(":")
  const model = rest.join(":")
  return provider in PROVIDERS && /^[\w./:-]{2,100}$/.test(model) ? { provider: provider as ProviderId, model } : null
}

export async function currentModel(): Promise<ModelChoice> {
  return parseModel(await readRaw(MODEL_KEY)) ?? parseModel(process.env.AI_MODEL) ?? DEFAULT
}

export async function setModel(choice: ModelChoice | null): Promise<void> {
  await writeRaw(MODEL_KEY, choice ? `${choice.provider}:${choice.model}` : null)
}

export function hasKey(provider: ProviderId): boolean {
  return !!process.env[PROVIDERS[provider].key]
}

export class AiError extends Error {}

type Spec = { name: string; description: string; schema: Record<string, unknown> }

export async function chat(choice: ModelChoice, system: string, history: Turn[], execute: Execute, specs: Spec[] = TOOLS): Promise<string> {
  if (!hasKey(choice.provider)) throw new AiError(`Falta a variável ${PROVIDERS[choice.provider].key} na Vercel.`)
  try {
    return choice.provider === "anthropic"
      ? await chatAnthropic(choice.model, system, history, execute, specs)
      : await chatOpenAI(choice, system, history, execute, specs)
  } catch (error) {
    if (error instanceof AiError) throw error
    // Erros de conexão ou da API viram uma mensagem que diz o que aconteceu, em vez de um aviso genérico.
    console.error("[life] ai", choice.provider, error instanceof Error ? error.message : error)
    if (error instanceof Anthropic.APIError) {
      // A mensagem da própria API diz o motivo (ex.: parâmetro recusado). Mostrar ajuda a corrigir.
      const detail = (error.message || "").replace(/\s*\(request_id:[^)]*\)/, "").slice(0, 200)
      throw new AiError(`A Anthropic respondeu ${error.status ?? "com erro"}: ${detail}`)
    }
    throw new AiError(`Não consegui conectar com ${choice.provider} agora. Tente de novo.`)
  }
}

async function chatAnthropic(model: string, system: string, history: Turn[], execute: Execute, specs: Spec[]): Promise<string> {
  const client = new Anthropic({ timeout: 25_000, maxRetries: 1 })
  const messages: Anthropic.MessageParam[] = history.map((t) => ({ role: t.role, content: t.text }))
  const tools = specs.map((t) => ({ name: t.name, description: t.description, input_schema: t.schema as Anthropic.Tool.InputSchema }))

  for (let step = 0; step < MAX_STEPS; step++) {
    const response = await client.messages.create({
      model,
      max_tokens: 8000,
      system,
      tools,
      messages,
      // Haiku 5.5 aceita `effort`; alguns modelos (como o Haiku 4.5) recusam o parâmetro.
      ...(model === DEFAULT.model ? { output_config: { effort: "low" as const } } : {}),
    })
    if (response.stop_reason === "refusal") return "Não consegui responder a isso. Pode dizer de outro jeito?"
    const calls = response.content.filter((b): b is Anthropic.ToolUseBlock => b.type === "tool_use")
    if (response.stop_reason !== "tool_use" || calls.length === 0) {
      return response.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("\n").trim()
    }
    messages.push({ role: "assistant", content: response.content })
    const results: Anthropic.ToolResultBlockParam[] = []
    for (const call of calls) {
      const out = await execute(call.name, call.input as Record<string, unknown>)
      results.push({ type: "tool_result", tool_use_id: call.id, content: out.content, is_error: out.isError })
    }
    messages.push({ role: "user", content: results })
  }
  return "Fiz o que deu, mas o pedido ficou longo. Confira no app."
}

interface OpenAIMessage {
  role: string
  content: string | null
  tool_calls?: { id: string; type: "function"; function: { name: string; arguments: string } }[]
  tool_call_id?: string
}

// OpenRouter e NVIDIA falam o formato da OpenAI.
async function chatOpenAI(choice: ModelChoice, system: string, history: Turn[], execute: Execute, specs: Spec[]): Promise<string> {
  const provider = PROVIDERS[choice.provider]
  const base = process.env[`${choice.provider.toUpperCase()}_BASE_URL`] || provider.url
  const messages: OpenAIMessage[] = [{ role: "system", content: system }, ...history.map((t) => ({ role: t.role, content: t.text }))]
  const tools = specs.map((t) => ({ type: "function", function: { name: t.name, description: t.description, parameters: t.schema } }))

  for (let step = 0; step < MAX_STEPS; step++) {
    const res = await fetch(`${base}/chat/completions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env[provider.key]}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: choice.model, messages, tools, max_tokens: 4000 }),
      signal: AbortSignal.timeout(25_000),
    })
    if (!res.ok) throw new AiError(`${choice.provider} respondeu ${res.status}. Esse modelo aceita ferramentas? Veja /modelo.`)
    const body = (await res.json()) as { choices?: { message: OpenAIMessage }[] }
    const message = body.choices?.[0]?.message
    if (!message) throw new AiError("O modelo não devolveu resposta.")
    if (!message.tool_calls?.length) return (message.content ?? "").trim()
    messages.push(message)
    for (const call of message.tool_calls) {
      let input: Record<string, unknown> | null = null
      try {
        input = JSON.parse(call.function.arguments || "{}")
      } catch {
        // argumentos quebrados: o modelo é avisado abaixo
      }
      const out = input ? await execute(call.function.name, input) : { content: "Argumentos inválidos (JSON)", isError: true }
      messages.push({ role: "tool", tool_call_id: call.id, content: out.content })
    }
  }
  return "Fiz o que deu, mas o pedido ficou longo. Confira no app."
}
