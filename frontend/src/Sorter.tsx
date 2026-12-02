import { useEffect, useRef, useState } from 'react'
import { ArrowRight, Camera, Check, ChevronDown, CircleAlert, FlaskConical, Leaf, Recycle, ScanLine, ShieldCheck, Sprout, Trash2, TriangleAlert, UploadCloud, X, Zap, type LucideIcon } from 'lucide-react'
import { api, ApiError } from './api'
import { browserClassify } from './fallback'
import { profiles, samples, type Classification, type Profile } from './types'

const STREAMS: Record<string, { label: string; icon: LucideIcon }> = {
  recycling: { label: 'Recycling', icon: Recycle },
  organics: { label: 'Organics', icon: Sprout },
  special: { label: 'Special collection', icon: TriangleAlert },
  residual: { label: 'Residual', icon: Trash2 },
}
const streamOf = (s: string) => STREAMS[s] || { label: s, icon: Leaf }

function ConfidenceRing({ value }: { value: number }) {
  const r = 26, c = 2 * Math.PI * r, pct = Math.max(0, Math.min(1, value))
  return <div className="confidence-ring" aria-label={`${Math.round(pct * 100)} percent confidence`}>
    <svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r={r} fill="none" stroke="currentColor" strokeOpacity=".14" strokeWidth="6" /><circle className="ring-value" cx="32" cy="32" r={r} fill="none" stroke="currentColor" strokeWidth="6" strokeLinecap="round" strokeDasharray={`${c * pct} ${c}`} transform="rotate(-90 32 32)" /></svg>
    <span>{Math.round(pct * 100)}<small>%</small></span>
  </div>
}

export default function Sorter({ onImpact }: { onImpact: () => void }) {
  const [file, setFile] = useState<File | null>(null), [preview, setPreview] = useState(''), [hint, setHint] = useState(''), [profile, setProfile] = useState<Profile>('us_epa')
  const [provider, setProvider] = useState('local'), [key, setKey] = useState(''), [model, setModel] = useState('gpt-4o-mini'), [endpoint, setEndpoint] = useState('https://api.openai.com/v1')
  const [result, setResult] = useState<Classification | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState(''), [sampleId, setSampleId] = useState('')
  const [participant, setParticipant] = useState(''), [stream, setStream] = useState('recycling'), [quiz, setQuiz] = useState(''), [dragging, setDragging] = useState(false)
  const [done, setDone] = useState<number[]>([])
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => { if (!file) { setPreview(''); return } const url = URL.createObjectURL(file); setPreview(url); return () => URL.revokeObjectURL(url) }, [file])
  useEffect(() => { setDone([]) }, [result])
  function choose(f: File) { setError(''); if (!['image/jpeg', 'image/png', 'image/webp'].includes(f.type) || f.size > 8 * 1024 * 1024) { setError('Choose a JPEG, PNG or WebP image under 8 MB.'); return } setFile(f); setResult(null); setQuiz(''); setSampleId('') }
  async function sample(id: string) { setError(''); try { const s = samples.find(x => x.id === id)!; const r = await fetch('/samples/' + id + '.jpg'); if (!r.ok) throw Error(); choose(new File([await r.blob()], id + '.jpg', { type: 'image/jpeg' })); setHint(s.hint); setSampleId(id) } catch { setError('The bundled sample could not be loaded. Try a photo upload.') } }
  async function analyze() {
    if (!file) return; setBusy(true); setError(''); setResult(null)
    try {
      const data = new FormData(); data.set('image', file); data.set('hint', hint); data.set('profile', profile); data.set('provider', provider); data.set('api_key', key); data.set('endpoint', endpoint); data.set('model', model)
      try { setResult(await api<Classification>('/classify', { method: 'POST', body: data })) } catch (err) { if (err instanceof ApiError && err.status === 0) setResult(await browserClassify(file, hint, profile)); else throw err }
    } catch (err) { setError(err instanceof Error ? err.message : 'Unable to analyze image.') } finally { setBusy(false) }
  }
  async function check() { try { const res = await api<{ correct: boolean; recorded: boolean; expected_stream: string }>('/sort-checks', { method: 'POST', body: JSON.stringify({ participant, sample_id: sampleId, profile, chosen_stream: stream }) }); setQuiz(`${res.correct ? 'Correct!' : 'Keep practicing.'} Expected stream: ${res.expected_stream}. ${res.recorded ? 'Your first attempt was recorded.' : 'This sample/profile was already recorded for this name.'}`); onImpact() } catch (err) { setQuiz(err instanceof Error ? err.message : 'Could not record challenge.') } }
  const meta = result ? streamOf(result.stream) : null
  const quizGood = quiz.startsWith('Correct')

  return <>
    <div className="section-heading">
      <div><span className="eyebrow"><ScanLine size={14} /> ECOSORT · CONTAMINATION GUARD</span><h1>A little clarity.<br /><em>A cleaner stream.</em></h1><p>One photo. The right destination. Less wish-cycling.</p></div>
      <div className="hero-seal"><span className="seal-icon"><ShieldCheck size={22} /></span><span>LOCAL FIRST<strong>No key needed</strong><small>Runs offline in your browser if the API is away</small></span></div>
    </div>
    <div className="sort-grid">
      <section className="panel sort-input">
        <div className="panel-title"><h2><span className="step-dot">1</span>What are we sorting?</h2><span className="step-label">01 / IDENTIFY</span></div>
        <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" aria-label="Upload waste photo" onChange={e => { if (e.target.files?.[0]) choose(e.target.files[0]) }} />
        <div className={`upload-zone ${dragging ? 'dragging' : ''} ${preview ? 'has-image' : ''} ${busy ? 'scanning' : ''}`} onDragOver={e => { e.preventDefault(); setDragging(true) }} onDragLeave={() => setDragging(false)} onDrop={e => { e.preventDefault(); setDragging(false); if (e.dataTransfer.files[0]) choose(e.dataTransfer.files[0]) }}>
          {preview ? <>
            <div className="image-backdrop" style={{ backgroundImage: `url(${preview})` }} />
            <img src={preview} alt="Waste item selected for analysis" />
            {busy && <div className="scan-overlay" aria-hidden="true"><span className="scan-line" /><i className="c tl" /><i className="c tr" /><i className="c bl" /><i className="c br" /><b>Reading color · texture · label</b></div>}
            <button className="image-clear" aria-label="Remove selected photo" disabled={busy} onClick={() => { setFile(null); setResult(null); setSampleId(''); setHint('') }}><X size={15} /></button>
            <button className="image-change" disabled={busy} onClick={() => input.current?.click()}><Camera size={14} /> Change photo</button>
          </> : <button className="upload-trigger" onClick={() => input.current?.click()}><div className="upload-icon"><UploadCloud size={28} /></div><strong>Give your waste a second look.</strong><span>Drop a photo here or <u>browse files</u></span><small>JPG · PNG · WEBP — up to 8 MB · 20 MP</small></button>}
        </div>
        <div className="sample-heading"><span>OR TRY A REAL SAMPLE</span><span>Bundled &amp; offline-ready</span></div>
        <div className="sample-grid">{samples.map(s => <button key={s.id} disabled={busy} className={sampleId === s.id ? 'active' : ''} onClick={() => sample(s.id)}><span className="sample-img"><img src={'/samples/' + s.id + '.jpg'} alt={s.name} />{sampleId === s.id && <i><Check size={11} /></i>}</span><span>{s.name}</span></button>)}</div>
        <label className="field-label" htmlFor="item-hint">What does the label say? <span>Optional, improves the estimate</span></label>
        <input id="item-hint" value={hint} maxLength={500} disabled={busy} onChange={e => { setHint(e.target.value); setResult(null) }} placeholder="e.g. #2 HDPE milk jug, empty and rinsed" />
        <span className="field-label" id="profile-label">Your collection profile <span>Rules change by municipality</span></span>
        <div className="profile-seg" role="radiogroup" aria-labelledby="profile-label">{(Object.entries(profiles) as [Profile, string][]).map(([id, name]) => <button key={id} type="button" role="radio" aria-checked={profile === id} disabled={busy} className={profile === id ? 'active' : ''} onClick={() => { setProfile(id); setResult(null); setQuiz('') }}>{name}</button>)}</div>
        <details className="vision-settings"><summary><Zap size={14} /> Vision AI settings <span>{provider === 'local' ? 'Optional BYOK' : provider === 'gemini' ? 'Gemini · session key' : 'OpenAI-compatible · session key'}</span><ChevronDown size={14} className="chev" /></summary><div className="settings-content"><label>Provider<select value={provider} onChange={e => { setProvider(e.target.value); setModel(e.target.value === 'gemini' ? 'gemini-2.5-flash' : 'gpt-4o-mini') }}><option value="local">Local multimodal · no key</option><option value="openai">OpenAI-compatible vision</option><option value="gemini">Google Gemini</option></select></label>{provider !== 'local' && <><label>API key<input type="password" autoComplete="off" value={key} onChange={e => setKey(e.target.value)} placeholder="Kept in memory for this session" /></label><label>Model<input value={model} onChange={e => setModel(e.target.value)} /></label>{provider === 'openai' && <label>Public HTTPS base URL<input value={endpoint} onChange={e => setEndpoint(e.target.value)} /></label>}<p>Your image and description are sent to your provider when you analyze. Keys are never saved. Provider failures use local analysis.</p></>}</div></details>
        {error && <div className="error" role="alert"><CircleAlert size={17} />{error}</div>}
        <button className={`button primary full analyze ${busy ? 'is-busy' : ''}`} disabled={!file || busy} onClick={analyze}><ScanLine size={17} />{busy ? 'Analyzing your item…' : 'Find the right stream'}<ArrowRight size={17} /></button>
      </section>
      <section className="panel sort-result" aria-live="polite">
        <div className="panel-title"><h2><span className="step-dot">2</span>Your sorting guide</h2><span className="step-label">02 / TAKE ACTION</span></div>
        {busy && !result ? <div className="result-skeleton" aria-hidden="true"><i className="sk sk-a" /><i className="sk sk-b" /><i className="sk sk-c" /><i className="sk sk-d" /><i className="sk sk-d short" /></div>
          : result && meta ? <div className="result-body">
            <div className={`stream-card ${result.stream}`}>
              <div className="stream-icon"><meta.icon size={28} /></div>
              <div className="stream-copy"><span className="eyebrow">{result.source.replaceAll('-', ' ')} · {meta.label.toUpperCase()}</span><h2>{result.label}</h2><span className="confidence">heuristic / model confidence</span></div>
              <ConfidenceRing value={result.confidence} />
            </div>
            <div className={`destination ${result.stream}`}><span>YOUR NEXT STOP</span><h3>{result.bin}</h3><p>{result.profile_note}</p></div>
            {result.review_required && <div className="notice"><CircleAlert size={17} /><span>Image-only guess: please add a label description and verify the material before sorting.</span></div>}
            <h3 className="subheading">A small prep. A big difference. <span>{done.length}/{result.preparation.length} done</span></h3>
            <ol className="prep-list">{result.preparation.map((p, i) => <li key={p}><button type="button" aria-pressed={done.includes(i)} className={done.includes(i) ? 'done' : ''} onClick={() => setDone(d => d.includes(i) ? d.filter(x => x !== i) : [...d, i])}><span>{done.includes(i) ? <Check size={12} /> : i + 1}</span>{p}</button></li>)}</ol>
            <div className="contamination"><ShieldCheck size={20} /><div><strong>Protect the whole batch</strong><p>{result.contamination}</p></div></div>
            <details className="evidence-details"><summary>See confidence &amp; analysis evidence <ChevronDown size={14} /></summary><div>{[...result.breakdown].sort((a, b) => b.confidence - a.confidence).slice(0, 5).map(c => <div className="confidence-row" key={c.category}><span>{c.label}</span><span className="bar"><i style={{ width: `${Math.max(2, c.confidence * 100)}%` }} /></span><strong>{(c.confidence * 100).toFixed(1)}%</strong></div>)}<p>Mean RGB: {result.evidence.mean_rgb.map(v => v.toFixed(2)).join(', ')} · texture: {result.evidence.texture.toFixed(3)}<br />Keywords: {result.evidence.keywords.join(', ') || 'none'}</p><p>{result.note}</p>{result.fallback_reason && <p className="fallback-note">{result.fallback_reason}</p>}</div></details>
          </div>
            : <div className="sort-empty"><div className="orbit"><ScanLine size={46} /><span className="orbit-leaf"><Leaf size={20} /></span><span className="orbit-check"><Check size={17} /></span><span className="orbit-recycle"><Recycle size={17} /></span></div><h3>Better sorting starts<br />with a closer look.</h3><p>Upload an item to get material estimates,<br />preparation steps, and a local sorting guide.</p><div className="empty-features"><span><Camera size={15} /> Real image analysis</span><span><FlaskConical size={15} /> 4 rule profiles</span><span><ShieldCheck size={15} /> Contamination guard</span></div></div>}
        <div className="quiz">
          <span className="eyebrow">TEST YOUR SORTING INSTINCT</span><h3>Know which stream it belongs in?</h3><p>Choose a bundled sample and log your first guess. The leaderboard checks against the sample reference, never the classifier’s guess.</p>
          <div className="stream-choices" role="radiogroup" aria-label="Your sorting guess">{Object.entries(STREAMS).map(([id, s]) => <button key={id} type="button" role="radio" aria-checked={stream === id} className={`${id} ${stream === id ? 'active' : ''}`} onClick={() => setStream(id)}><s.icon size={15} />{s.label}</button>)}</div>
          <div className="quiz-fields"><input aria-label="Challenge participant name" placeholder="Your name" value={participant} maxLength={50} onChange={e => setParticipant(e.target.value)} /><button className="button secondary" disabled={!sampleId || participant.trim().length < 2} onClick={check}>Check my guess <ArrowRight size={15} /></button></div>
          {!sampleId && <small className="quiz-hint">Pick a bundled sample above to unlock the challenge.</small>}
          {quiz && <p className={`quiz-feedback ${quizGood ? 'good' : ''}`} role="status">{quizGood ? <Check size={14} /> : <CircleAlert size={14} />}{quiz}</p>}
        </div>
      </section>
    </div>
    <p className="page-footnote">Guidance, not a material certification. Color and texture cannot prove polymer chemistry, contamination, or food safety. Always verify collection acceptance.</p>
  </>
}
