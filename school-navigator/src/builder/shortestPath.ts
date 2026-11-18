export function shortestPath(
  adjacency: ReadonlyMap<string, readonly { id: string; cost: number }[]>, start: string, end: string,
): { ids: string[]; distance: number } | null {
  const costs = new Map([[start, 0]])
  const previous = new Map<string, string>()
  const pending = new Set([start])
  while (pending.size) {
    let current = start
    let best = Infinity
    for (const id of pending) {
      const cost = costs.get(id)!
      if (cost < best) { best = cost; current = id }
    }
    pending.delete(current)
    if (current === end) {
      const ids = [end]
      while (ids[0] !== start) ids.unshift(previous.get(ids[0])!)
      return { ids, distance: best }
    }
    for (const { id, cost } of adjacency.get(current) ?? []) {
      if (best + cost >= (costs.get(id) ?? Infinity)) continue
      costs.set(id, best + cost)
      previous.set(id, current)
      pending.add(id)
    }
  }
  return null
}
