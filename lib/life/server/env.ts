/** Variável de ambiente sem espaços ou quebras de linha colados por engano na Vercel. */
export function env(name: string): string | undefined {
  return process.env[name]?.trim() || undefined
}
