/**
 * JSON fetching with retries: two tries by default, short backoff between them.
 * A failed file never throws — it comes back as null and the caller carries on
 * without it (with a small note where the UI can show one).
 */
export async function fetchJson<T>(url: string, attempts = 2): Promise<T | null> {
  for (let attempt = 0; attempt < attempts; attempt++) {
    try {
      const response = await fetch(url)
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      return (await response.json()) as T
    } catch {
      if (attempt + 1 < attempts) await new Promise((res) => setTimeout(res, 150 * (attempt + 1)))
    }
  }
  return null
}