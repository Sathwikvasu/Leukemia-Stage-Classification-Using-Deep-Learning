const STEPS = [
  ['01', 'Upload a smear', 'Add one or more peripheral blood smear images (JPG or PNG) with a patient ID.'],
  ['02', 'Three models analyze it', 'EfficientNetB3, MobileNetV3Large and Xception+BiGRU each classify the cell image.'],
  ['03', 'See the evidence', 'Grad-CAM heatmaps show which regions influenced each model’s prediction.'],
  ['04', 'Check the uncertainty', '50 Monte Carlo dropout passes and a model-agreement check flag cases that need a specialist.'],
]
const FEATURES = [
  ['3 deep-learning models', 'Predictions from three architectures, compared side by side, with agreement shown.'],
  ['Grad-CAM explainability', 'Visual attention maps for every model, not just a label.'],
  ['Uncertainty estimates', 'Monte Carlo dropout spread and predictive entropy alongside each prediction.'],
  ['Four ALL categories', 'Benign, Early Pre-B, Pre-B and Pro-B cell classes.'],
]

export default function Landing({ onStart }: { onStart: () => void }) {
  return (
    <div className="lp">
      <header className="lp-nav">
        <div className="logo"><div className="logo-mark" /><span style={{ fontWeight: 600 }}>Leukemia Assist</span></div>
        <button className="btn btn-ghost btn-wide" onClick={onStart}>Sign in</button>
      </header>

      <section className="lp-hero">
        <div className="badge"><span className="dot" /> RESEARCH PROTOTYPE</div>
        <h1>AI-powered blood smear analysis for leukemia decision support</h1>
        <p>Upload a peripheral blood smear and get a multi-model classification, visual explanations and an uncertainty check, in one console.</p>
        <button className="btn btn-primary btn-wide" onClick={onStart}>Open the console</button>
      </section>

      <section className="lp-sec">
        <h2>How it works</h2>
        <div className="lp-grid">
          {STEPS.map(([n, t, d]) => (
            <div className="card" key={n}><div className="step">{n}</div><h3>{t}</h3><p>{d}</p></div>
          ))}
        </div>
      </section>

      <section className="lp-sec">
        <h2>What you get</h2>
        <div className="lp-grid">
          {FEATURES.map(([t, d]) => (
            <div className="card" key={t}><h3>{t}</h3><p>{d}</p></div>
          ))}
        </div>
      </section>

      <section className="lp-sec">
        <h2>Limits you should know</h2>
        <div className="card">
          <p>The four categories are cell-type classes from a public research dataset (about 3,000 images), not clinically validated disease stages. High accuracy on that dataset doesn’t establish real-world reliability. Outputs are decision support for a qualified specialist and are not a diagnosis.</p>
        </div>
      </section>

      <footer className="lp-foot">
        <span>Final-year B.Tech project · CSE (Data Science)</span>
        <button className="btn btn-primary btn-wide" onClick={onStart}>Open the console</button>
      </footer>
    </div>
  )
}