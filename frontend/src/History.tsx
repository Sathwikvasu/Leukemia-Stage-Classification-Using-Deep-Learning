import { useEffect, useState } from 'react'
import type { ComponentType } from 'react'
import { api } from './api'
import type { ClassName, PredictResponse } from './types'

interface Pt { patient_id: string; visits: number; last_at: number }
interface Visit { case_id: number; sample_date: string; filename: string; created_at: number; predicted_class: ClassName; confidence: number; sigma: number; flag: string }
interface Detail { case_id: number; patient_id: string; sample_date: string; image_type: string; image_b64: string; result: PredictResponse }
type ResultView = ComponentType<{ d: PredictResponse; url: string; pid: string; date: string }>

const NAME: Record<ClassName, string> = { Benign: 'Benign', Early: 'Early Pre-B ALL', Pre: 'Pre-B ALL', Pro: 'Pro-B ALL' }
const when = (t: number) => new Date(t * 1000).toLocaleString()

export default function History({ Result }: { Result: ResultView }) {
  const [patients, setPatients] = useState<Pt[]>([])
  const [q, setQ] = useState('')
  const [sel, setSel] = useState('')
  const [visits, setVisits] = useState<Visit[]>([])
  const [detail, setDetail] = useState<Detail | null>(null)
  const [err, setErr] = useState('')

  const fail = (e: unknown) => setErr((e as Error).message)
  const loadPatients = () => api<Pt[]>('/patients').then(setPatients).catch(fail)
  useEffect(() => { loadPatients() }, [])

  const openPatient = (id: string) => {
    setSel(id); setDetail(null); setErr('')
    api<Visit[]>(`/patients/${encodeURIComponent(id)}/cases`).then(setVisits).catch(fail)
  }
  const openVisit = (id: number) => { setErr(''); api<Detail>(`/cases/${id}`).then(setDetail).catch(fail) }
  const remove = (id: number) => {
    if (!window.confirm('Delete this case permanently?')) return
    api(`/cases/${id}`, { method: 'DELETE' })
      .then(() => { setDetail(null); openPatient(sel); loadPatients() })
      .catch(fail)
  }

  if (detail) {
    return (
      <div className="wrap">
        <div className="noprint" style={{ display: 'flex', justifyContent: 'space-between', gap: 10, marginBottom: 20, flexWrap: 'wrap' }}>
          <button className="btn btn-ghost btn-wide" onClick={() => setDetail(null)}>← Back to visits</button>
          <div style={{ display: 'flex', gap: 10 }}>
            <button className="btn btn-ghost btn-wide" onClick={() => window.print()}>Print report</button>
            <button className="btn btn-ghost btn-wide" onClick={() => remove(detail.case_id)}>Delete</button>
          </div>
        </div>
        <div className="step">Saved case · {detail.patient_id}</div>
        <Result d={detail.result} url={`data:${detail.image_type};base64,${detail.image_b64}`} pid={detail.patient_id} date={detail.sample_date} />
      </div>
    )
  }

  if (sel) {
    return (
      <div className="wrap">
        <button className="btn btn-ghost btn-wide noprint" onClick={() => { setSel(''); loadPatients() }}>← All patients</button>
        <div className="step" style={{ marginTop: 24 }}>Patient history</div>
        <h1 className="title">{sel}</h1>
        <p className="sub">{visits.length} saved visit{visits.length === 1 ? '' : 's'}, newest first. A change in predicted class between visits is not evidence that the disease progressed or regressed, because these are cell-type classes and not disease stages.</p>
        {err && <div className="api-error">{err}</div>}
        {visits.map(v => {
          const warn = v.flag === 'NEEDS_SPECIALIST_REVIEW' || v.sigma >= 0.1
          return (
            <div className="hist-row" key={v.case_id} onClick={() => openVisit(v.case_id)}>
              <div>
                <div style={{ fontSize: 13.5, fontWeight: 600 }}>{v.sample_date || 'No date'} · {v.filename}</div>
                <div className="mono" style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 4 }}>Saved {when(v.created_at)}</div>
              </div>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                <span className="pill">{NAME[v.predicted_class]} · {(v.confidence * 100).toFixed(1)}%</span>
                <span className={`pill ${warn ? 'warn' : 'ok'}`}>{warn ? 'Review advised' : 'Models agree'}</span>
              </div>
            </div>
          )
        })}
      </div>
    )
  }

  const shown = patients.filter(p => p.patient_id.toLowerCase().includes(q.trim().toLowerCase()))
  return (
    <div className="wrap">
      <div className="step">Records</div>
      <h1 className="title">Patients</h1>
      <p className="sub">Search by patient ID to open saved visits. Cases are saved automatically when you analyze a smear while signed in.</p>
      {err && <div className="api-error">{err}</div>}
      <div className="field"><input value={q} onChange={e => setQ(e.target.value)} placeholder="Search patient ID…" /></div>
      {shown.length === 0 && (
        <div className="card"><p style={{ margin: 0, color: 'var(--muted)', fontSize: 13 }}>{patients.length === 0 ? 'No saved cases yet. Run an analysis under New case.' : 'No patient matches that ID.'}</p></div>
      )}
      {shown.map(p => (
        <div className="hist-row" key={p.patient_id} onClick={() => openPatient(p.patient_id)}>
          <div className="mono" style={{ fontSize: 15, fontWeight: 600 }}>{p.patient_id}</div>
          <div style={{ fontSize: 12, color: 'var(--muted)' }}>{p.visits} visit{p.visits === 1 ? '' : 's'} · last {when(p.last_at)}</div>
        </div>
      ))}
    </div>
  )
}