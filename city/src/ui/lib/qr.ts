/**
 * A deterministic QR-like matrix for the simulated ticket. Not a real QR code:
 * the ticket is play money kept in this browser, and the pattern is seeded
 * from the ticket code so every ticket draws its own stable square.
 */
export function qrMatrix(code: string, size = 25): boolean[][] {
  let seed = 2166136261
  for (let i = 0; i < code.length; i++) {
    seed ^= code.charCodeAt(i)
    seed = Math.imul(seed, 16777619) >>> 0
  }
  const rand = () => {
    seed ^= seed << 13; seed >>>= 0
    seed ^= seed >> 17
    seed ^= seed << 5; seed >>>= 0
    return seed / 4294967296
  }
  const m: boolean[][] = Array.from({ length: size }, () => Array<boolean>(size).fill(false))
  const finder = (r0: number, c0: number) => {
    for (let r = 0; r < 7; r++)
      for (let c = 0; c < 7; c++) {
        const edge = r === 0 || r === 6 || c === 0 || c === 6
        const core = r >= 2 && r <= 4 && c >= 2 && c <= 4
        m[r0 + r][c0 + c] = edge || core
      }
  }
  finder(0, 0)
  finder(0, size - 7)
  finder(size - 7, 0)
  for (let r = 0; r < size; r++)
    for (let c = 0; c < size; c++) {
      const inFinder =
        (r < 8 && c < 8) || (r < 8 && c >= size - 8) || (r >= size - 8 && c < 8)
      if (inFinder) continue
      m[r][c] = rand() < 0.46
    }
  return m
}

/** The ticket code: stable, readable, and unique per purchase. */
export function ticketCode(id: string, boughtAt: number): string {
  return `NGP-${id.slice(0, 6).toUpperCase()}-${String(Math.floor(boughtAt / 1000) % 100000).padStart(5, '0')}`
}