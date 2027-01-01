import { afterEach, describe, expect, test, vi } from 'vitest'
import { fetchJson } from './net'

/** Stands in for global fetch; each entry is what that call returns or throws. */
function stubFetch(results: (number | 'throw')[]): { calls: string[]; restore: () => void } {
  const calls: string[] = []
  let i = 0
  const fn = vi.fn((url: string): Promise<Response> => {
    calls.push(url)
    const r = results[Math.min(i++, results.length - 1)]
    if (r === 'throw') return Promise.reject(new Error('network down'))
    return Promise.resolve({ ok: r >= 200 && r < 300, status: r, json: () => Promise.resolve({ ok: true }) } as Response)
  })
  vi.stubGlobal('fetch', fn)
  return { calls, restore: () => { vi.unstubAllGlobals(); fn.mockRestore() } }
}

describe('fetchJson retries', () => {
  afterEach(() => { vi.unstubAllGlobals() })

  test('returns data on the first try without retrying', async () => {
    const s = stubFetch([200])
    const data = await fetchJson<{ ok: boolean }>('data.json')
    expect(data).toEqual({ ok: true })
    expect(s.calls).toHaveLength(1)
    s.restore()
  })

  test('retries once after a failed attempt and returns the data', async () => {
    const s = stubFetch(['throw', 200])
    const data = await fetchJson<{ ok: boolean }>('data.json')
    expect(data).toEqual({ ok: true })
    expect(s.calls).toHaveLength(2)
    s.restore()
  })

  test('gives up after two attempts and returns null instead of throwing', async () => {
    const s = stubFetch(['throw', 'throw'])
    const data = await fetchJson('data.json')
    expect(data).toBeNull()
    expect(s.calls).toHaveLength(2)
    s.restore()
  })

  test('an HTTP error status is retried like a network failure', async () => {
    const s = stubFetch([404, 200])
    const data = await fetchJson<{ ok: boolean }>('data.json')
    expect(data).toEqual({ ok: true })
    expect(s.calls).toHaveLength(2)
    s.restore()
  })

  test('a missing file never takes the page down: null, not a rejection', async () => {
    // Every call fails, in every possible way — the result must still be null.
    const s = stubFetch(['throw', 'throw'])
    let threw = false
    let data: unknown = 'unset'
    try { data = await fetchJson('missing.json') } catch { threw = true }
    expect(threw).toBe(false)
    expect(data).toBeNull()
    s.restore()
  })
})