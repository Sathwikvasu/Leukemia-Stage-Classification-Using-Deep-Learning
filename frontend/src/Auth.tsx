import { useState } from 'react'
import { api, setName, setToken } from './api'

export default function Auth({ onDone, onBack }: { onDone: (name: string) => void; onBack: () => void }) {
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [name, setNameV] = useState('')
  const [email, setEmail] = useState('')
  const [pw, setPw] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async () => {
    setErr(''); setBusy(true)
    try {
      const body = mode === 'login' ? { email, password: pw } : { email, password: pw, name }
      const r = await api<{ token: string; name: string }>(`/auth/${mode}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      })
      setToken(r.token); setName(r.name); onDone(r.name)
    } catch (e) {
      setErr(e instanceof TypeError ? 'Could not reach the server. Is the backend running?' : (e as Error).message)
    } finally { setBusy(false) }
  }

  return (
    <div className="center">
      <div className="login-card">
        <div className="badge"><span className="dot" /> RESEARCH PROTOTYPE — NOT FOR DIAGNOSTIC USE</div>
        <div className="logo"><div className="logo-mark" /><span style={{ fontWeight: 600, fontSize: 16 }}>Leukemia Assist Console</span></div>
        <p className="login-sub">{mode === 'login' ? 'Sign in to review and save cases.' : 'Create an account to save cases and history.'}</p>
        {mode === 'register' && (
          <div className="field"><label>Name</label><input value={name} onChange={e => setNameV(e.target.value)} /></div>
        )}
        <div className="field"><label>Email</label><input value={email} onChange={e => setEmail(e.target.value)} /></div>
        <div className="field"><label>Password</label>
          <input type="password" value={pw} onChange={e => setPw(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') submit() }} />
        </div>
        {err && <div className="err-msg" style={{ marginBottom: 12 }}>{err}</div>}
        <button className="btn btn-primary" disabled={busy} onClick={submit}>{busy ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Create account'}</button>
        <div className="foot">
          <button className="signout" onClick={() => { setErr(''); setMode(mode === 'login' ? 'register' : 'login') }}>
            {mode === 'login' ? 'New here? Create an account' : 'Have an account? Sign in'}
          </button>
          {' · '}
          <button className="signout" onClick={onBack}>Back</button>
        </div>
        <div className="foot">Research prototype. Use demo data only; don’t enter real patient information.</div>
      </div>
    </div>
  )
}