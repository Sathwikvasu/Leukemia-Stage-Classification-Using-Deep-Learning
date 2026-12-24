export const getApi = () => (window as unknown as { API_URL?: string }).API_URL ?? 'http://127.0.0.1:8000'
export const getToken = () => localStorage.getItem('la_token') ?? ''
export const getName = () => localStorage.getItem('la_name') ?? 'User'
export const setName = (n: string) => localStorage.setItem('la_name', n)
export const setToken = (t: string) => {
  if (t) localStorage.setItem('la_token', t)
  else { localStorage.removeItem('la_token'); localStorage.removeItem('la_name') }
}

export async function api<T>(path: string, opts: RequestInit = {}): Promise<T> {
  const headers = new Headers(opts.headers)
  const t = getToken()
  if (t) headers.set('Authorization', `Bearer ${t}`)
  const r = await fetch(`${getApi()}${path}`, { ...opts, headers })
  if (!r.ok) {
    let d = `Server returned status ${r.status}.`
    try { const j = await r.json(); if (j.detail) d = typeof j.detail === 'string' ? j.detail : JSON.stringify(j.detail) } catch { /* ignore */ }
    if (r.status === 401 && t) { setToken(''); location.reload() }
    throw new Error(d)
  }
  return r.json()
}