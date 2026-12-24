import { useRef, useState } from 'react'
import Landing from './Landing'
import Auth from './Auth'
import History from './History'
import { api, getApi, getName, getToken, setToken } from './api'
import type { ClassName, PredictResponse } from './types'



const MAX_BYTES = 10 * 1024 * 1024
const CLASSES: ClassName[] = ['Benign', 'Early', 'Pre', 'Pro']
const STAGE_NAME: Record<ClassName, string> = { Benign: 'Benign', Early: 'Early Pre-B ALL', Pre: 'Pre-B ALL', Pro: 'Pro-B ALL' }
const MODELS = ['EfficientNetB3', 'MobileNetV3Large', 'Xception_BiGRU'] as const
const MODEL_LABEL = { EfficientNetB3: 'EfficientNetB3', MobileNetV3Large: 'MobileNetV3', Xception_BiGRU: 'Xception+BiGRU' }
const STAGES = ['Preparing sample image…', 'Preprocessing sample…', 'Analyzing cellular features…', 'Estimating prediction uncertainty…', 'Checking model agreement…', 'Preparing report…']
const SIGMA_LIMIT = 0.10

interface Item { file: File; url: string; data?: PredictResponse; error?: string }
const pct = (v: number, d = 1) => (v * 100).toFixed(d) + '%'
const col = (c: ClassName) => `var(--${c})`

function predict(file: File, pid: string, date: string): Promise<PredictResponse> {
  const fd = new FormData()
  fd.append('file', file)
  fd.append('patient_id', pid)
  fd.append('sample_date', date)
  return api<PredictResponse>('/predict', { method: 'POST', body: fd })
}


export default function App() {
  const [signedIn, setSignedIn] = useState(!!getToken())
  const [view, setView] = useState<'new' | 'patients'>('new')
  const [userName, setUserName] = useState(getName())
  const [showLogin, setShowLogin] = useState(false)
  const [page, setPage] = useState<'case' | 'analyzing' | 'results'>('case')
  const [pid, setPid] = useState('')
  const [date, setDate] = useState(new Date().toISOString().split('T')[0])
  const [items, setItems] = useState<Item[]>([])
  const [active, setActive] = useState(0)
  const [cur, setCur] = useState(0)
  const [stage, setStage] = useState(0)
  const [drag, setDrag] = useState(false)
  const [pidErr, setPidErr] = useState(false)
  const [fileErr, setFileErr] = useState('')
  const [shake, setShake] = useState(false)
  const [stamp, setStamp] = useState('')
  const input = useRef<HTMLInputElement>(null)

  const addFiles = (list: FileList | null) => {
    if (!list) return
    const add: Item[] = []
    let err = ''
    Array.from(list).forEach(f => {
      if (!['image/jpeg', 'image/png'].includes(f.type)) err = 'Only JPG or PNG images are supported.'
      else if (f.size > MAX_BYTES) err = 'Each image must be 10 MB or smaller.'
      else add.push({ file: f, url: URL.createObjectURL(f) })
    })
    setFileErr(err)
    if (add.length) setItems(p => [...p, ...add])
    if (input.current) input.current.value = ''
  }

  const reset = () => {
    items.forEach(i => URL.revokeObjectURL(i.url))
    setItems([]); setPid(''); setFileErr(''); setPidErr(false); setActive(0); setPage('case')
  }

  const run = async (idxs: number[]) => {
    setPage('analyzing'); setStage(0)
    const tick = setInterval(() => setStage(s => Math.min(s + 1, STAGES.length - 1)), 3500)
    for (const i of idxs) {
      setCur(i)
      try {
        const data = await predict(items[i].file, pid.trim(), date)
        setItems(p => p.map((it, k) => (k === i ? { ...it, data, error: undefined } : it)))
      } catch (e) {
        const msg = e instanceof TypeError ? `Could not reach the API at ${getApi()}. Is uvicorn running?` : (e as Error).message
        setItems(p => p.map((it, k) => (k === i ? { ...it, error: msg, data: undefined } : it)))
      }
    }
    clearInterval(tick)
    setActive(idxs[0]); setStamp(new Date().toLocaleString()); setPage('results')
  }

  const analyze = () => {
    const noPid = !pid.trim()
    const noFile = items.length === 0
    setPidErr(noPid)
    if (noFile) setFileErr('Attach at least one smear image before analyzing.')
    if (noPid || noFile) { setShake(true); setTimeout(() => setShake(false), 400); return }
    run(items.map((_, i) => i))
  }

  if (!signedIn && !showLogin) return <Landing onStart={() => setShowLogin(true)} />

  if (!signedIn) return <Auth onDone={n => { setUserName(n); setSignedIn(true) }} onBack={() => setShowLogin(false)} />

  const it = items[active]
  return (
    <>
      <div className="topbar">
        <div className="l"><div className="logo-mark" /><span style={{ fontWeight: 600, fontSize: 14.5 }}>Leukemia Assist</span></div>

        <div className="r">
  <button className={`navbtn ${view === 'new' ? 'on' : ''}`} onClick={() => setView('new')}>New case</button>
  <button className={`navbtn ${view === 'patients' ? 'on' : ''}`} onClick={() => setView('patients')}>Patients</button>
  <div className="avatar">{userName.slice(0, 2).toUpperCase()}</div>
  <div style={{ fontSize: 13 }}>{userName}</div>
  <button className="signout" onClick={() => { reset(); setToken(''); setSignedIn(false); setShowLogin(false) }}>Sign out</button>
        </div>
 </div>

      {view === 'patients' ? <History Result={Result} /> : (<>
      {page === 'case' && (
        <div className="wrap">
          <div className="step">New case · Step 1 of 3</div>
          <h1 className="title">Submit blood smears for classification</h1>
          <p className="sub">Enter the patient identifier and upload one or more peripheral blood smear (PBS) images. Three trained models classify each image, with Grad-CAM evidence and Monte Carlo uncertainty reported alongside.</p>
          <div className="card">
            <div className="grid2">
              <div className="field">
                <label>Patient ID</label>
                <input className={pidErr ? `err ${shake ? 'shake' : ''}` : ''} value={pid} placeholder="e.g. PT-20487"
                  onChange={e => { setPid(e.target.value); if (e.target.value.trim()) setPidErr(false) }} />
                {pidErr && <div className="err-msg">Enter a patient ID before analyzing.</div>}
              </div>
              <div className="field"><label>Sample collected</label><input type="date" value={date} onChange={e => setDate(e.target.value)} /></div>
            </div>
            <div className={`upload ${drag ? 'drag' : ''} ${fileErr ? 'err' : ''} ${fileErr && shake ? 'shake' : ''}`}
              onClick={() => input.current?.click()}
              onDragOver={e => { e.preventDefault(); setDrag(true) }}
              onDragLeave={() => setDrag(false)}
              onDrop={e => { e.preventDefault(); setDrag(false); addFiles(e.dataTransfer.files) }}>
              <div className="icon">🩸</div>
              <h3>Click or drop smear images here</h3>
              <p>JPG or PNG · up to 10 MB each · multiple allowed</p>
            </div>
            <input ref={input} type="file" accept="image/jpeg,image/png" multiple hidden onChange={e => addFiles(e.target.files)} />
            {fileErr && <div className="err-msg">{fileErr}</div>}
            {items.length > 0 && (
              <div className="files">
                {items.map((f, i) => (
                  <div className="chip" key={f.url}>
                    <img src={f.url} alt="" />
                    <span className="fname">{f.file.name}</span>
                    <span className="fsize">{(f.file.size / 1048576).toFixed(2)} MB</span>
                    <button title="Remove" onClick={() => { URL.revokeObjectURL(f.url); setItems(p => p.filter((_, k) => k !== i)) }}>×</button>
                  </div>
                ))}
              </div>
            )}
            <div className="actions">
              <button className="btn btn-ghost btn-wide" onClick={reset}>Clear</button>
              <button className="btn btn-primary btn-wide" onClick={analyze}>Analyze {items.length > 1 ? `${items.length} samples` : 'sample'}</button>
            </div>
          </div>
        </div>
      )}

      {page === 'analyzing' && (
        <div className="wrap an-wrap">
          <div className="an-frame">
            <div className="slide"><div className="gridov" /><div className="cell"><div className="nucleus" /></div><div className="scan" /></div>
            <div className="an-title">Running inference{items.length > 1 ? ` · image ${cur + 1} of ${items.length}` : ''}</div>
            <div className="an-status">{STAGES[stage]}</div>
            <div className="track"><div className="fill" /></div>
            <div className="an-note">Analysis runs on the server. On a CPU this can take 20–60 seconds per image.</div>
          </div>
        </div>
      )}

      {page === 'results' && it && (
        <div className="wrap">
          <div className="step">New case · Step 3 of 3</div>
          {items.length > 1 && (
            <div className="tabs">
              {items.map((f, i) => (
                <button key={f.url} className={`tab ${i === active ? 'on' : ''}`} onClick={() => setActive(i)}>
                  <img src={f.url} alt="" />{f.file.name}{f.error ? ' ⚠' : ''}
                </button>
              ))}
            </div>
          )}
          <div className="id-row">
            <div><div className="lbl">Patient ID</div><div className="pid">{pid}</div></div>
            <div className="ts">{stamp}</div>
          </div>
          {it.error && (
            <div className="api-error">
              <b>Analysis failed for {it.file.name}.</b>
              <div className="mono" style={{ marginTop: 6, fontSize: 12 }}>{it.error}</div>
              <button className="btn btn-primary btn-wide" style={{ marginTop: 12 }} onClick={() => run([active])}>Retry this image</button>
            </div>
          )}
          {it.data && <Result d={it.data} url={it.url} pid={pid} date={date} />}
          <div className="bottom">
            <button className="btn btn-ghost btn-wide" onClick={reset}>Start new case</button>
          </div>
        </div>
      )}
      </>)}
    </>
  )
}

function Result({ d, url, pid, date }: { d: PredictResponse; url: string; pid: string; date: string }) {
  const mr = d.model_results
  const mc = d.mc_dropout
  const primary = mr.MobileNetV3Large
  const stage = d.consensus_stage
  const pIdx = CLASSES.indexOf(primary.predicted_class)
  const predSigma = mc.per_class_uncertainty[primary.predicted_class]
  const sigmaHigh = predSigma >= SIGMA_LIMIT
  const review = d.flag === 'NEEDS_SPECIALIST_REVIEW'
  const warn = review || sigmaHigh
  const checks: [boolean, string, string][] = [
    [d.agreement.all_agree, 'Models agree', d.agreement.all_agree ? 'All three models predict the same category.' : 'The three models predict different categories.'],
    [d.agreement.all_confident, 'Confidence ≥ 85%', d.agreement.all_confident ? 'Every model meets the confidence threshold.' : 'At least one model is below the threshold.'],
    [d.agreement.low_uncertainty, 'Mean MC spread < 0.10', d.agreement.low_uncertainty ? 'Spread averaged over classes is under the threshold.' : 'Spread averaged over classes is above the threshold.'],
    [!sigmaHigh, 'Predicted-class spread < 0.10', `σ for ${primary.predicted_class} across ${mc.n_passes} passes is ${predSigma.toFixed(4)}.`],
  ]

  return (
    <>
      <div className="row2">
        <div className="card">
          <h3 className="ct">Submitted smear</h3>
          <img className="vimg" src={url} alt="Submitted smear" />
          <div className="verdict">
            <div className="lbl">Primary model prediction (MobileNetV3Large)</div>
            <div className="vval">{STAGE_NAME[stage]}</div>
            <div className="vconf">{pct(primary.confidence)} model confidence</div>
          </div>
        </div>
        <div className="card">
          <h3 className="ct">Class probabilities by model</h3>
          <table className="m">
            <thead><tr><th /> {MODELS.map(m => <th key={m}>{MODEL_LABEL[m]}</th>)}</tr></thead>
            <tbody>
              {CLASSES.map(c => (
                <tr key={c}>
                  <td className="c">{c}</td>
                  {MODELS.map(m => {
                    const p = mr[m].all_probabilities[c] || 0
                    return (
                      <td key={m} className={mr[m].predicted_class === c ? 'top' : ''}>
                        <div className="bar"><div className="bt"><div className="bf" style={{ width: `${p * 100}%`, background: col(c) }} /></div><span className="bv">{pct(p)}</span></div>
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card">
        <h3 className="ct">Grad-CAM evidence</h3>
        <div className="gc">
          <div className="gt"><img src={url} alt="Original" /><div className="gn">Original smear</div><div className="gp">input image</div></div>
          {MODELS.map(m => (
            <div className="gt" key={m}>
              {d.gradcam_images?.[m] && <img src={`data:image/png;base64,${d.gradcam_images[m]}`} alt={`${MODEL_LABEL[m]} Grad-CAM`} />}
              <div className="gn">{MODEL_LABEL[m]}</div>
              <div className="gp">{mr[m].predicted_class} · {pct(mr[m].confidence)}</div>
            </div>
          ))}
        </div>
        <div className="legend"><span>Low influence</span><span className="ramp" /><span>High influence</span></div>
      </div>

      <div className="row2 gap" style={{ gridTemplateColumns: '1.1fr 1fr' }}>
        <div className="card">
          <h3 className="ct">Monte Carlo uncertainty</h3>
          <p className="mcsub">{mc.n_passes} stochastic forward passes through MobileNetV3Large with dropout active. Line = mean probability, band = ±1 σ, dots = individual passes.</p>
          {CLASSES.map((c, ci) => {
            const m = mc.mean_probabilities[c] * 100
            const sd = mc.per_class_uncertainty[c] * 100
            const lo = Math.max(0, m - sd), hi = Math.min(100, m + sd)
            return (
              <div className="mcd" key={c}>
                <div className="mch"><span className="cn">{c}{ci === pIdx ? ' (predicted)' : ''}</span><span className="cs">μ={m.toFixed(1)}% σ={sd.toFixed(1)}%</span></div>
                <div className="strip">
                  <div className="band" style={{ left: `${lo}%`, width: `${hi - lo}%`, background: col(c) }} />
                  <div className="mean" style={{ left: `${m}%`, background: col(c) }} />
                  {mc.samples.map((s, k) => <span className="dot" key={k} style={{ left: `${s[ci] * 100}%`, background: col(c) }} />)}
                </div>
              </div>
            )
          })}
          <div className="ent">
            <span style={{ fontSize: 12, color: 'var(--muted)' }}>Predictive entropy (max 2 bits)</span>
            <span className="v">{mc.entropy_bits.toFixed(3)} bits</span>
          </div>
        </div>
        <div className="card">
          <h3 className="ct">Review checks</h3>
          {checks.map(([ok, t, desc]) => (
            <div className={`check ${ok ? 'pass' : 'fail'}`} key={t}>
              <div className="ck">{ok ? '✓' : '!'}</div>
              <div><div className="t">{t}</div><div className="d">{desc}</div></div>
            </div>
          ))}
        </div>
      </div>

      <div className={`banner ${warn ? 'warn' : 'ok'}`}>
        <div className="bi">{warn ? '!' : '✓'}</div>
        <div>
          <div className="bt1">{review ? 'Flagged for specialist review' : sigmaHigh ? 'Models agree, but uncertainty is high' : 'Models agree and meet thresholds'}</div>
          <div className="bd">
            {review ? `Reason: ${d.reason ?? 'review criteria not met'}. ` : ''}
            {sigmaHigh ? `MC spread for the predicted class (σ=${predSigma.toFixed(3)}) is high, so treat this prediction with caution. ` : ''}
            {!warn ? 'This still requires interpretation by a qualified specialist.' : 'A specialist should review this smear before the result is used.'}
          </div>
        </div>
      </div>

      <div className="card gap">
        <h3 className="ct">Case report</h3>
        <div className="rg">
          <div><div className="lbl">Patient ID</div><div className="rv">{pid}</div></div>
          <div><div className="lbl">Sample date</div><div className="rv">{date || '—'}</div></div>
          <div><div className="lbl">Predicted category</div><div className="rv">{STAGE_NAME[stage]}</div></div>
          <div><div className="lbl">Model agreement</div><div className="rv">{d.agreement.all_agree ? '3 of 3 models agree' : 'Models disagree'}</div></div>
          <div><div className="lbl">MC mean ± σ (predicted class)</div><div className="rv">{pct(mc.mean_probabilities[primary.predicted_class])} ± {pct(predSigma)}</div></div>
          <div><div className="lbl">Predictive entropy</div><div className="rv">{mc.entropy_bits.toFixed(3)} bits</div></div>
        </div>
        <hr className="d" />
        <div className="rt">
          Sample {pid} (collected {date || 'date not given'}) was classified by three independently trained models.
          MobileNetV3Large predicts {STAGE_NAME[stage]} with {pct(primary.confidence)} confidence; EfficientNetB3 predicts {mr.EfficientNetB3.predicted_class} ({pct(mr.EfficientNetB3.confidence)})
          and Xception+BiGRU predicts {mr.Xception_BiGRU.predicted_class} ({pct(mr.Xception_BiGRU.confidence)}).
          Across {mc.n_passes} Monte Carlo dropout passes the predicted class has mean probability {pct(mc.mean_probabilities[primary.predicted_class])} with σ {predSigma.toFixed(4)}.
        </div>
      </div>
      <div className="disc">
        {d.message ?? 'Experimental model output.'} The four categories are cell-type classes from a public research dataset, not clinically validated disease stages. High accuracy on that dataset does not establish real-world reliability.
      </div>
    </>
  )
}