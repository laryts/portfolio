// Mescla de três vias: junta o que mudou neste aparelho com o que mudou no servidor
// (outro aparelho ou o bot), a partir da última versão sincronizada (`base`).

type Obj = Record<string, unknown>

const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v)

/** Igualdade estrutural que ignora a ordem das chaves (o jsonb do Postgres reordena). */
export function isEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((v, i) => isEqual(v, b[i]))
  if (isObj(a) && isObj(b)) return [...new Set([...Object.keys(a), ...Object.keys(b)])].every((k) => isEqual(a[k], b[k]))
  return false
}

const keyOf = (item: unknown): unknown => (isObj(item) ? (item.id ?? item.date ?? item.month) : item)

function mergeValue(base: unknown, local: unknown, remote: unknown): unknown {
  if (isEqual(local, remote)) return local
  if (base === undefined) {
    if (local === undefined) return remote
    if (remote === undefined) return local
  } else {
    if (isEqual(local, base)) return remote
    if (isEqual(remote, base)) return local
  }
  if (Array.isArray(local) && Array.isArray(remote)) {
    const index = (list: unknown[]) => new Map(list.map((i) => [keyOf(i), i]))
    const b = index(Array.isArray(base) ? base : [])
    const l = index(local)
    const r = index(remote)
    // Novidades do servidor entram no começo; itens apagados aqui só voltam se mudaram lá.
    const added = [...r].filter(([k, v]) => !l.has(k) && !(b.has(k) && isEqual(v, b.get(k)))).map(([, v]) => v)
    const kept = [...l]
      .filter(([k, v]) => r.has(k) || !(b.has(k) && isEqual(v, b.get(k))))
      .map(([k, v]) => (r.has(k) ? mergeValue(b.get(k), v, r.get(k)) : v))
    return [...added, ...kept]
  }
  if (isObj(local) && isObj(remote)) {
    const b = isObj(base) ? base : {}
    const out: Obj = {}
    for (const k of new Set([...Object.keys(local), ...Object.keys(remote)])) {
      const value = mergeValue(b[k], local[k], remote[k])
      if (value !== undefined) out[k] = value
    }
    return out
  }
  return local // conflito no mesmo campo: vale o deste aparelho
}

export function mergeLifeData<T>(base: T | undefined, local: T, remote: T): T {
  return mergeValue(base, local, remote) as T
}
