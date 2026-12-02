import { useCallback, useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react'
import { AlarmClock, ArrowDownLeft, ArrowRight, ArrowUpRight, Bike, Check, CheckCircle2, ChevronRight, CircleAlert, Clock3, ExternalLink, Gauge, HeartHandshake, Leaf, MapPin, Package, Plus, Recycle, RefreshCw, Route as RouteIcon, ScanLine, ShieldCheck, Sparkles, Sprout, Trash2, TrendingUp, Truck, Users, Utensils, Weight, X } from 'lucide-react'
import { api } from './api'
import RouteMap from './RouteMap'
import Sorter from './Sorter'
import type { Impact, Post, Route, Tab } from './types'
import { Count, HOUR, number, timeLeft } from './ui'

const PLACES = [
  { name: 'Civic Center', lat: 37.7793, lng: -122.4193 }, { name: 'Mission', lat: 37.7599, lng: -122.4148 }, { name: 'SoMa', lat: 37.7785, lng: -122.4056 },
  { name: 'Tenderloin', lat: 37.7847, lng: -122.4141 }, { name: 'Western Addition', lat: 37.781, lng: -122.433 }, { name: 'Nob Hill', lat: 37.793, lng: -122.4161 },
]
const TAG_CHOICES = ['vegan', 'vegetarian', 'chilled', 'ambient', 'clean']
const VEHICLES = [{ kg: 40, label: 'Cargo bike', icon: Bike }, { kg: 150, label: 'Small van', icon: Truck }, { kg: 500, label: 'Large van', icon: Truck }]
const WINDOWS = [60, 120, 180]
const TABS: { id: Tab; label: string; icon: typeof RouteIcon }[] = [{ id: 'surplus', label: 'SurplusRoute', icon: RouteIcon }, { id: 'sort', label: 'EcoSort', icon: ScanLine }, { id: 'impact', label: 'Impact ledger', icon: TrendingUp }]

function PostDialog({ kind: initialKind, onClose, onSave }: { kind: 'donor' | 'recipient'; onClose: () => void; onSave: () => Promise<void> }) {
  const [kind, setKind] = useState(initialKind)
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [category, setCategory] = useState('food'), [perishability, setPerishability] = useState('0.8')
  const [hours, setHours] = useState(initialKind === 'donor' ? '3' : '12'), [tags, setTags] = useState(initialKind === 'donor' ? 'vegan, chilled' : 'chilled, ambient')
  const [lat, setLat] = useState('37.7749'), [lng, setLng] = useState('-122.4194')
  const dialogRef = useRef<HTMLDialogElement>(null)
  useEffect(() => { dialogRef.current?.showModal() }, [])
  const tagList = tags.split(',').map(t => t.trim()).filter(Boolean)
  const donor = kind === 'donor'
  function switchKind(k: 'donor' | 'recipient') { if (k === kind) return; setKind(k); setHours(k === 'donor' ? '3' : '12'); setTags(k === 'donor' ? 'vegan, chilled' : 'chilled, ambient') }
  function switchCategory(c: string) { setCategory(c); setPerishability(c === 'material' ? '0.1' : '0.8') }
  function toggleTag(t: string) { setTags((tagList.includes(t) ? tagList.filter(x => x !== t) : [...tagList, t]).join(', ')) }
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); const f = new FormData(e.currentTarget); setBusy(true); setError('')
    try { await api('/posts', { method: 'POST', body: JSON.stringify({ kind, name: f.get('name'), item: f.get('item'), category, quantity_kg: Number(f.get('quantity')), expires_at: new Date(Date.now() + Number(f.get('hours')) * 3600000).toISOString(), perishability: Number(perishability), lat: Number(f.get('lat')), lng: Number(f.get('lng')), tags: String(f.get('tags') || '').split(',').map(t => t.trim()).filter(Boolean), requirements: String(f.get('requirements') || '').split(',').map(t => t.trim()).filter(Boolean) }) }); await onSave(); onClose() } catch (err) { setError(err instanceof Error ? err.message : 'Unable to save post.') } finally { setBusy(false) }
  }
  const place = PLACES.find(p => Math.abs(p.lat - Number(lat)) < 1e-4 && Math.abs(p.lng - Number(lng)) < 1e-4)
  return <dialog ref={dialogRef} className={`post-dialog ${kind}`} onCancel={onClose} onClick={e => { if (e.target === e.currentTarget) onClose() }}>
    <form onSubmit={submit}>
      <div className="dialog-head">
        <div className="seg kind-seg" role="radiogroup" aria-label="Post type">
          <button type="button" role="radio" aria-checked={donor} className={donor ? 'active' : ''} onClick={() => switchKind('donor')}><ArrowUpRight size={14} /> I have surplus</button>
          <button type="button" role="radio" aria-checked={!donor} className={!donor ? 'active' : ''} onClick={() => switchKind('recipient')}><ArrowDownLeft size={14} /> I can receive</button>
        </div>
        <button type="button" className="icon-button" aria-label="Close posting dialog" onClick={onClose}><X size={19} /></button>
      </div>
      <div className="dialog-intro"><div className="mini-icon"><HeartHandshake size={22} /></div><div><span className="eyebrow">MAKE A LOCAL CONNECTION</span><h2>{donor ? 'Good food. New possibilities.' : 'Make room for a little good.'}</h2><p>{donor ? 'Share surplus before it becomes waste.' : 'Tell nearby donors what your community can receive.'}</p></div></div>
      <fieldset className="form-section"><legend><span>1</span>What</legend><div className="form-grid">
        <label>Organization name<input name="name" required minLength={2} maxLength={100} placeholder={donor ? 'e.g. Your neighborhood kitchen' : 'e.g. Community fridge'} /></label>
        <label>{donor ? 'Surplus item' : 'What do you need?'}<input name="item" required minLength={2} maxLength={160} placeholder="e.g. Fresh vegetarian lunches" /></label>
        <div className="label-like">Category<div className="seg" role="radiogroup" aria-label="Category">{[['food', 'Food', Utensils], ['material', 'Reusable materials', Package]].map(([v, l, I]) => { const Icon = I as typeof Package; return <button key={v as string} type="button" role="radio" aria-checked={category === v} className={category === v ? 'active' : ''} onClick={() => switchCategory(v as string)}><Icon size={14} />{l as string}</button> })}</div></div>
        <label>Perishability<select name="perishability" value={perishability} onChange={e => setPerishability(e.target.value)}><option value="1">Very high · prepared meals</option><option value="0.8">High · fresh produce</option><option value="0.4">Medium · baked goods</option><option value="0.1">Low · dry / reusable goods</option></select></label>
      </div></fieldset>
      <fieldset className="form-section"><legend><span>2</span>How much &amp; when</legend><div className="form-grid">
        <label>{donor ? 'Available mass' : 'Receiving capacity'} (kg)<input name="quantity" type="number" min="0.1" max="10000" step="0.1" defaultValue="20" required /></label>
        <label>{donor ? 'Expires in' : 'Receiving window'} (hours)<input name="hours" type="number" min="0.1" max="720" step="0.1" value={hours} onChange={e => setHours(e.target.value)} required /></label>
        <div className="chip-row span-2" aria-label="Quick time presets">{(donor ? ['1', '2', '3', '6', '12'] : ['6', '12', '24', '48']).map(h => <button type="button" key={h} className={hours === h ? 'chip active' : 'chip'} onClick={() => setHours(h)}><Clock3 size={12} />{h} h</button>)}</div>
      </div></fieldset>
      <fieldset className="form-section"><legend><span>3</span>Where</legend><div className="form-grid">
        <div className="chip-row span-2" aria-label="Neighborhood presets">{PLACES.map(p => <button type="button" key={p.name} className={place?.name === p.name ? 'chip active' : 'chip'} onClick={() => { setLat(String(p.lat)); setLng(String(p.lng)) }}><MapPin size={12} />{p.name}</button>)}</div>
        <label>Latitude<input name="lat" type="number" min="-90" max="90" step="any" value={lat} onChange={e => setLat(e.target.value)} required /></label>
        <label>Longitude<input name="lng" type="number" min="-180" max="180" step="any" value={lng} onChange={e => setLng(e.target.value)} required /></label>
      </div></fieldset>
      <fieldset className="form-section"><legend><span>4</span>Handling</legend><div className="form-grid">
        <label className="span-2">{donor ? 'Dietary & handling tags' : 'Handling you can support'}<input name="tags" value={tags} onChange={e => setTags(e.target.value)} maxLength={300} /><small>Comma-separated, or tap to toggle:</small></label>
        <div className="chip-row span-2 tight">{TAG_CHOICES.map(t => <button type="button" key={t} aria-pressed={tagList.includes(t)} className={tagList.includes(t) ? 'chip active' : 'chip'} onClick={() => toggleTag(t)}>{tagList.includes(t) && <Check size={12} />}{t}</button>)}</div>
        {!donor && <label className="span-2">Required donor tags<input name="requirements" placeholder="e.g. vegan (leave empty for any diet)" maxLength={300} /></label>}
      </div></fieldset>
      <div className="notice"><ShieldCheck size={17} /><span>Demo coordination only. Check allergens, safe handling and actual food condition with the recipient before delivery.</span></div>
      {error && <p className="error" role="alert">{error}</p>}
      <button type="submit" className="button primary full" disabled={busy}>{busy ? 'Posting…' : donor ? 'Post available surplus' : 'Add recipient'}<ArrowRight size={17} /></button>
    </form>
  </dialog>
}

function ImpactChart({ entries }: { entries: Impact['entries'] }) {
  const sorted = [...entries].sort((a, b) => +new Date(a.created_at) - +new Date(b.created_at))
  const cum = sorted.reduce<number[]>((acc, e) => [...acc, (acc[acc.length - 1] || 0) + e.diverted_kg], [0])
  const W = 560, H = 132, max = Math.max(1, ...cum)
  if (cum.length < 2) return <svg className="impact-chart empty" viewBox={`0 0 ${W} ${H}`} aria-hidden="true"><path d={`M0 ${H - 8} C ${W * .3} ${H - 14}, ${W * .55} ${H * .55}, ${W} ${H * .18}`} fill="none" stroke="currentColor" strokeWidth="2" strokeDasharray="5 7" /><text x={W / 2} y={H / 2 + 10} textAnchor="middle">Your cumulative curve begins with the first confirmed receipt</text></svg>
  const pts = cum.map((v, i) => [i / (cum.length - 1) * W, H - 10 - v / max * (H - 26)])
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ')
  return <svg className="impact-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Cumulative diverted kilograms by confirmed route">
    <defs><linearGradient id="impactFill" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#c6e66b" stopOpacity=".55" /><stop offset="1" stopColor="#c6e66b" stopOpacity="0" /></linearGradient></defs>
    <path d={`${line} L${W} ${H} L0 ${H}Z`} fill="url(#impactFill)" /><path className="chart-line" d={line} fill="none" stroke="#c6e66b" strokeWidth="2.5" strokeLinejoin="round" />
    {pts.slice(1).map((p, i) => <circle key={i} cx={p[0]} cy={p[1]} r="4" fill="#12291f" stroke="#c6e66b" strokeWidth="2" />)}
  </svg>
}

function ImpactView({ impact, onGo }: { impact: Impact | null; onGo: () => void }) {
  const [method, setMethod] = useState(false)
  const completedRoutes = impact?.completed_routes || 0
  const avgDiverted = completedRoutes > 0 ? (impact?.diverted_kg || 0) / completedRoutes : 0
  const metrics = [{ icon: Leaf, label: 'Estimated CO₂e avoided', value: impact?.co2e_kg || 0, unit: 'kg', note: 'WARM-based disposal scenario estimate' }, { icon: Utensils, label: 'Meal equivalents', value: impact?.meals || 0, unit: 'meals', note: 'Food only · 0.5 kg per meal equivalent' }]
  const top = Math.max(1, ...(impact?.leaderboard.map(p => p.accuracy) || [1]))
  return <>
    <div className="section-heading"><div><span className="eyebrow"><TrendingUp size={14} /> THE IMPACT LEDGER</span><h1>Small loops.<br /><em>Measurable change.</em></h1><p>Every recorded delivery has a trail. Every estimate has an explanation.</p></div><button className={`button secondary ${method ? 'pressed' : ''}`} aria-expanded={method} onClick={() => setMethod(!method)}><ShieldCheck size={17} /> Our methodology</button></div>
    <div className="impact-bento">
      <section className="impact-hero-card">
        <div className="ihc-top"><span className="metric-icon"><Weight size={20} /></span><span className="eyebrow">DIVERTED FROM LANDFILL</span><span className="ihc-badge">CONFIRMED ONLY</span></div>
        <div className="ihc-value"><strong><Count value={impact?.diverted_kg || 0} /></strong><span>kg</span></div>
        <small>Confirmed food + reusable materials across {impact?.entries.length || 0} delivery receipt{impact?.entries.length === 1 ? '' : 's'}</small>
        <ImpactChart entries={impact?.entries || []} />
      </section>
      {metrics.map((m, i) => <div className="panel impact-metric" key={m.label} style={{ '--d': `${i * 70}ms` } as CSSProperties}><div className="metric-icon"><m.icon size={19} /></div><span>{m.label}</span><div className="metric-value"><strong><Count value={m.value} /></strong> <span>{m.unit}</span></div><small>{m.note}</small></div>)}
      <div className="panel impact-metric wide" style={{ '--d': '140ms' } as CSSProperties}>
        <div className="wide-main">
          <div className="metric-icon"><RouteIcon size={19} /></div>
          <div><span>Completed routes</span><div className="metric-value"><strong><Count value={completedRoutes} whole /></strong> <span>routes</span></div><small>Confirmed by the demo operator · atomic receipts</small></div>
        </div>
        <div className="wide-aside">
          <div><small>AVG PER ROUTE</small><strong>{completedRoutes ? `${number(avgDiverted)} kg` : '—'}</strong></div>
          <div><small>FACTOR BASIS</small><strong>EPA WARM v16</strong></div>
        </div>
      </div>
    </div>
    <div className="verification-banner"><span className="vb-icon"><ShieldCheck size={21} /></span><div><strong>A transparent ledger, with honest boundaries.</strong><p>{impact?.verification || 'Delivery confirmations are user-attested demo events, not independently audited outcomes.'} Plans and photo classifications never count as completed diversion.</p></div></div>
    {method && <section className="panel methodology"><h2>The math behind the movement</h2><p>{impact?.methodology.version || 'EPA WARM v16 · December 2023 · Exhibit 1-10'}</p><code>{impact?.methodology.formula || 'kg / 907.18474 × (baseline − alternative) × 1000 = kg CO₂e'}</code><table><thead><tr><th>Scenario</th><th>Baseline</th><th>Alternative</th><th>Units</th></tr></thead><tbody><tr><td>Food donation proxy</td><td>0.50</td><td>0.00</td><td>MTCO₂e / short ton</td></tr><tr><td>Food compost reference*</td><td>0.50</td><td>−0.15</td><td>MTCO₂e / short ton</td></tr></tbody></table><p>{impact?.methodology.limitations || 'US national-average scenario modeling. No production credit. Route emissions excluded. Material recovery counts mass only, without unsupported carbon or meal credit.'}</p><small>*Composting is a documented calculator reference. The delivery ledger uses the donation disposal proxy only.</small><a className="text-link" href={impact?.methodology.source || 'https://www.epa.gov/system/files/documents/2023-12/warm_organic_materials_v16_dec.pdf'} target="_blank" rel="noreferrer">Read the EPA WARM source <ExternalLink size={14} /></a></section>}
    <div className="ledger-grid">
      <section className="panel"><div className="panel-title"><h2>Delivery receipts</h2><span className="soft-badge">{impact?.entries.length || 0} recorded</span></div>{impact?.entries.length ? <div className="ledger-scroll"><table className="ledger-table"><thead><tr><th>Route / confirmed</th><th>Diverted</th><th>CO₂e est.</th><th>Meals</th></tr></thead><tbody>{impact.entries.map(e => <tr key={e.id}><td><span className="receipt-mark"><Check size={12} /></span><div><strong>Route #{e.route_id}</strong><small>{new Date(e.created_at).toLocaleString()}</small></div></td><td>{number(e.diverted_kg)} kg</td><td>{number(e.co2e_kg)} kg</td><td>{number(e.meals)}</td></tr>)}</tbody></table></div> : <div className="ledger-empty"><div className="empty-circle"><Sprout size={30} /></div><h3>Your first rescue belongs here.</h3><p>Optimize a route and confirm delivery.<br />The ledger will record the mass and estimate its impact.</p><button className="button secondary" onClick={onGo}>Plan a rescue <ArrowRight size={15} /></button></div>}</section>
      <section className="panel leaderboard"><div className="panel-title"><h2>Sorting with purpose</h2><span className="soft-badge">Learning board</span></div><p>Reference-checked sample challenges. First attempt per person, sample and profile counts.</p>{impact?.leaderboard.length ? <ol>{impact.leaderboard.map((p, i) => <li key={p.participant} className={i < 3 ? `podium p${i + 1}` : ''}><span className="rank">{String(i + 1).padStart(2, '0')}</span><div><strong>{p.participant}</strong><small>{p.correct} / {p.attempts} reference answers</small><span className="acc-bar"><i style={{ width: `${p.accuracy / top * 100}%` }} /></span></div><b>{p.accuracy}%</b></li>)}</ol> : <div className="board-empty"><ScanLine size={28} /><h3>Be the first to set the standard.</h3><p>Try a sample challenge in EcoSort.</p></div>}<div className="board-note"><CircleAlert size={15} /><span>Challenge accuracy measures learning on these samples; it is not classifier validation accuracy.</span></div></section>
    </div>
  </>
}

export default function App() {
  const [tab, setTab] = useState<Tab>('surplus'), [posts, setPosts] = useState<Post[]>([]), [impact, setImpact] = useState<Impact | null>(null), [route, setRoute] = useState<Route | null>(null)
  const [error, setError] = useState(''), [online, setOnline] = useState(false), [loading, setLoading] = useState(true), [busy, setBusy] = useState(false), [notice, setNotice] = useState('')
  const [filter, setFilter] = useState<'all' | 'donor' | 'recipient'>('all'), [selected, setSelected] = useState<number | null>(null), [dialog, setDialog] = useState<'donor' | 'recipient' | null>(null), [now, setNow] = useState(Date.now())
  const [capacity, setCapacity] = useState(150), [minutes, setMinutes] = useState(180)
  const dispatchRef = useRef<HTMLElement>(null)
  const refresh = useCallback(async () => { try { const [p, i] = await Promise.all([api<Post[]>('/posts'), api<Impact>('/impact')]); setPosts(p); setImpact(i); setOnline(true); setError('') } catch (err) { setOnline(false); setError(err instanceof Error ? err.message : 'Could not connect.') } finally { setLoading(false) } }, [])
  useEffect(() => { void refresh(); const interval = setInterval(() => { setNow(Date.now()); void refresh() }, 30000); return () => clearInterval(interval) }, [refresh])
  useEffect(() => { document.title = ({ surplus: 'SurplusRoute', sort: 'EcoSort', impact: 'Impact Ledger' }[tab]) + ' — EcoSort & SurplusRoute'; window.scrollTo({ top: 0 }) }, [tab])
  async function optimize() { setBusy(true); setError(''); setNotice(''); try { const r = await api<Route>('/routes/optimize', { method: 'POST', body: JSON.stringify({ capacity_kg: capacity, max_minutes: minutes }) }); setRoute(r); if (!r.stops.length) setNotice('No feasible matches yet. Add compatible donors and recipients, or adjust the vehicle capacity and time window.') } catch (err) { setError(err instanceof Error ? err.message : 'Could not optimize.') } finally { setBusy(false) } }
  async function complete() { if (!route) return; setBusy(true); setError(''); try { await api(`/routes/${route.id}/complete`, { method: 'POST' }); setRoute({ ...route, status: 'completed' }); await refresh(); setNotice('Delivery confirmed. Your receipt is now in the impact ledger.') } catch (err) { setError(err instanceof Error ? err.message : 'Could not confirm.') } finally { setBusy(false) } }
  async function remove(id: number) { try { await api(`/posts/${id}`, { method: 'DELETE' }); setRoute(null); await refresh(); setNotice('Post removed from the network.') } catch (err) { setError(err instanceof Error ? err.message : 'Could not remove.') } }
  const active = posts.filter(p => p.remaining_kg > .001 && new Date(p.expires_at).getTime() > now)
  const donors = active.filter(p => p.kind === 'donor'), recipients = active.filter(p => p.kind === 'recipient')
  const mapPosts = posts.filter(p => active.some(a => a.id === p.id) || route?.stops.some(s => s.post_id === p.id))
  const visible = active.filter(p => filter === 'all' || p.kind === filter)
  const urgent = donors.filter(p => new Date(p.expires_at).getTime() - now < 2 * HOUR)
  const next = [...donors].sort((a, b) => +new Date(a.expires_at) - +new Date(b.expires_at))[0]
  const surplusKg = donors.reduce((s, p) => s + p.remaining_kg, 0), demandKg = recipients.reduce((s, p) => s + p.remaining_kg, 0)
  const tabIndex = TABS.findIndex(t => t.id === tab)
  const nextPct = next ? Math.max(0.03, Math.min(1, (new Date(next.expires_at).getTime() - now) / (6 * HOUR))) : 0
  const loadPct = route ? Math.min(1, route.peak_load_kg / capacity) : 0

  return <div className="app">
    <header className="site-header"><div className="header-inner">
      <a href="#" className="brand" onClick={e => { e.preventDefault(); setTab('surplus') }}><span className="brand-icon"><Leaf size={22} /></span><span>EcoSort<span className="brand-plus"> &amp; </span><strong>SurplusRoute</strong><small>A BETTER WAY AROUND.</small></span></a>
      <nav aria-label="Main navigation" style={{ '--i': tabIndex } as CSSProperties}><span className="nav-indicator" aria-hidden="true" />{TABS.map(t => <button key={t.id} className={tab === t.id ? 'active' : ''} aria-current={tab === t.id ? 'page' : undefined} onClick={() => setTab(t.id)}><t.icon size={16} /> {t.label}</button>)}</nav>
      <div className={`header-status ${online ? 'on' : 'off'}`}><span className={online ? 'live-dot' : 'offline-dot'} />{online ? 'Local network live' : 'Offline sorting ready'}</div>
    </div></header>
    <main key={tab} className="view">{error && <div className="global-error" role="alert"><CircleAlert size={18} /><span>{error}</span><button onClick={() => void refresh()} aria-label="Retry connection"><RefreshCw size={16} /></button></div>}{notice && <div className="success-notice" role="status"><CheckCircle2 size={18} />{notice}<button aria-label="Dismiss notification" onClick={() => setNotice('')}><X size={16} /></button></div>}
      {tab === 'surplus' ? <>
        <section className="hero">
          <div className="hero-copy"><span className="eyebrow"><span className="live-dot" /> LESS WASTE. MORE POSSIBILITY.</span><h1>Surplus is a resource.<br /><em>Let’s get it there.</em></h1><p>Connect good food and useful materials with the people who need them.<br className="desktop-break" /> Smarter matches. Timely pickups. A smaller footprint.</p>
            <div className="hero-actions"><button className="button primary lg" onClick={() => setDialog('donor')}><Plus size={18} /> Post surplus</button><button className="button ghost lg" onClick={() => setDialog('recipient')}><HeartHandshake size={17} /> I’m a shelter or recipient <ArrowUpRight size={15} /></button></div>
          </div>
          <aside className="priority-card" aria-label="Next rescue priority">
            <div className="pc-head"><span className="eyebrow"><AlarmClock size={13} /> RESCUE PRIORITY</span><span className="pc-live"><span className="live-dot" /> LIVE</span></div>
            {next ? <>
              <span className="pc-label">Next to expire</span>
              <strong className="pc-name">{next.name}</strong>
              <p className="pc-item">{next.item} · {number(next.remaining_kg)} kg</p>
              <div className="pc-timer"><Clock3 size={15} />{timeLeft(next.expires_at, now)}</div>
              <div className="pc-bar" style={{ '--p': nextPct } as CSSProperties}><i /></div>
              <div className="pc-foot"><span><b>{urgent.length}</b> donor{urgent.length === 1 ? '' : 's'} under 2 h</span><button className="text-link light" onClick={() => { setSelected(next.id); dispatchRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }) }}>Plan this rescue <ArrowRight size={14} /></button></div>
            </> : <div className="pc-empty"><Sprout size={22} /><strong>No surplus is waiting.</strong><span>New posts appear here, ranked by expiry.</span></div>}
          </aside>
        </section>
        <div className="kpi-strip">
          <div><span className="stat-icon peach"><Package size={18} /></span><div><strong><Count value={surplusKg} /><small> kg</small></strong><span>surplus ready to rescue</span></div></div>
          <div><span className="stat-icon mint"><Users size={18} /></span><div><strong><Count value={recipients.length} whole /><small> partners</small></strong><span>ready to receive · {number(demandKg)} kg capacity</span></div></div>
          <div><span className="stat-icon amber"><AlarmClock size={18} /></span><div><strong><Count value={urgent.length} whole /><small> urgent</small></strong><span>donor posts expiring within 2 h</span></div></div>
          <div><span className="stat-icon pale"><Leaf size={18} /></span><div><strong><Count value={impact?.diverted_kg || 0} /><small> kg diverted</small></strong><span>from confirmed deliveries</span></div><button className="stat-link" aria-label="View impact ledger" onClick={() => setTab('impact')}><ArrowUpRight size={18} /></button></div>
        </div>
        <div className="workspace-heading"><div><h2>The rescue network <span className="soft-badge">{active.length} active posts</span></h2><p>Good neighbors. Better connections. Click a marker or card to inspect it.</p></div><button className="text-link" onClick={() => void refresh()}><RefreshCw size={14} /> Refresh network</button></div>
        <div className="route-workspace">
          <section className="map-panel"><RouteMap posts={mapPosts} route={route} selected={selected} onSelect={setSelected} /><div className="map-bottom"><span><ShieldCheck size={15} /> Expiry-aware. Capacity-aware. Community-minded.</span><span>DEMO · SF</span></div></section>
          <aside ref={dispatchRef} className="panel dispatch-panel">
            <div className="panel-title"><h2><Sparkles size={17} /> A smarter rescue</h2><span className="soft-badge">DISPATCH</span></div>
            <p className="dispatch-intro">Prioritize what’s perishable. Make every stop count.</p>
            <div className="dispatch-config">
              <div className="config-group"><span className="config-label" id="cap-label"><Truck size={13} /> Vehicle capacity</span><div className="vehicle-grid" role="radiogroup" aria-labelledby="cap-label">{VEHICLES.map((v, i) => <button key={v.kg} type="button" role="radio" aria-checked={capacity === v.kg} disabled={busy} className={capacity === v.kg ? 'active' : ''} onClick={() => { setCapacity(v.kg); setRoute(null) }}><v.icon size={i === 2 ? 21 : 18} /><strong>{v.kg} kg</strong><small>{v.label}</small></button>)}</div></div>
              <div className="config-group"><span className="config-label" id="win-label"><Clock3 size={13} /> Route time window</span><div className="seg window-seg" role="radiogroup" aria-labelledby="win-label">{WINDOWS.map(m => <button key={m} type="button" role="radio" aria-checked={minutes === m} disabled={busy} className={minutes === m ? 'active' : ''} onClick={() => { setMinutes(m); setRoute(null) }}>{m} min</button>)}</div></div>
            </div>
            <button className={`button primary full optimize ${busy ? 'is-busy' : ''}`} disabled={busy || !online || !donors.length || !recipients.length} onClick={optimize}><RouteIcon size={17} />{busy ? 'Working on your route…' : 'Optimize rescue route'}<ArrowRight size={16} /></button>
            {route && route.stops.length > 0 ? <div className={`route-summary ${route.status === 'completed' ? 'completed' : ''}`}>
              <div className="route-summary-title"><span className="eyebrow">{route.status === 'completed' ? <><CheckCircle2 size={13} /> DELIVERY RECORDED</> : 'YOUR PLANNED LOOP'}</span><span className="route-number">ROUTE #{route.id}</span></div>
              <div className="route-numbers"><div><strong>{number(route.rescued_kg)}<small> kg</small></strong><span>potential diversion</span></div><div><strong>{number(route.estimated_minutes)}<small> min</small></strong><span>estimated</span></div><div><strong>{route.estimated_km}<small> km</small></strong><span>distance</span></div></div>
              <div className="load-gauge"><div><span><Gauge size={13} /> Peak load{route.estimated_meals > 0 ? ` · ≈ ${number(route.estimated_meals)} meals est.` : ''}</span><b>{number(route.peak_load_kg)} / {capacity} kg</b></div><span className="gauge-track"><i style={{ width: `${loadPct * 100}%` }} /></span></div>
              <ol className="stop-list">{route.stops.map((s, i) => <li key={i} className={`${s.type} ${selected === s.post_id ? 'selected' : ''}`} style={{ '--d': `${i * 45}ms` } as CSSProperties}><button onClick={() => setSelected(s.post_id)}><span className={'stop-number ' + s.type}>{i + 1}</span><span className="stop-copy"><strong>{s.name}</strong><small>{s.type === 'pickup' ? 'Pick up' : 'Deliver'} {number(s.kg)} kg · load {number(s.load_kg)} kg</small></span><span className="stop-eta">+{s.eta_minutes}<small>min</small></span><ChevronRight size={14} /></button></li>)}</ol>
              <button className="button confirm full" disabled={busy || route.status === 'completed'} onClick={complete}><Check size={17} />{route.status === 'completed' ? 'Confirmed in ledger' : 'Confirm all stops delivered'}</button>
              <p className="attestation">Demo attestation: use after completing every listed stop. Planned routes do not count as impact.</p>
              {route.unassigned.length > 0 && <details className="unassigned"><summary>{route.unassigned.length} donor(s) not assigned</summary>{route.unassigned.map(p => <p key={p.id}><strong>{p.name}</strong>: {p.reason}</p>)}</details>}
            </div> : busy ? <div className="route-skeleton" aria-hidden="true"><i /><i /><i /><i /></div> : <div className="dispatch-empty"><div className="loop-graphic"><span className="node a" /><span className="link" /><span className="node b"><RouteIcon size={22} /></span><span className="link" /><span className="node c" /></div><strong>One route. Many second chances.</strong><p>Match nearby surplus to recipient needs, with pickup and delivery before expiry.</p><div className="algorithm-tags"><span>Urgency weighted</span><span>Dietary compatible</span><span>Capacity checked</span></div></div>}
            <details className="algorithm-note"><summary>How the optimizer works <ArrowUpRight size={12} /></summary><p>{route?.method || 'Maximum-weight bipartite assignment scores urgency × compatible mass / distance, then inserts pickup and delivery stops under time, expiry and capacity constraints. Partial allocations supported; not globally optimal.'}</p><p>Travel uses straight-line distance × 1.25 at 24 km/h plus 4 min/stop. Starts in central SF. No live traffic or return leg.</p></details>
          </aside>
        </div>
        <section className="posts-section"><div className="posts-heading"><div className="tabs-small" role="group" aria-label="Filter network posts">{(['all', 'donor', 'recipient'] as const).map(f => <button key={f} className={filter === f ? 'active' : ''} aria-pressed={filter === f} onClick={() => setFilter(f)}>{f === 'all' ? 'All connections' : f === 'donor' ? 'Available surplus' : 'Recipients'} <span>{f === 'all' ? active.length : f === 'donor' ? donors.length : recipients.length}</span></button>)}</div><span className="subtle-note"><Clock3 size={13} /> Live availability · updates every 30s</span></div>
          {loading ? <div className="post-grid">{[0, 1, 2].map(i => <div className="post-card skeleton" key={i}><i /><i /><i /></div>)}</div> : visible.length ? <div className="post-grid">{visible.map((p, idx) => {
            const ms = new Date(p.expires_at).getTime() - now, isUrgent = ms < 7200000
            const pct = Math.max(0.03, Math.min(1, ms / ((p.kind === 'donor' ? 12 : 24) * HOUR)))
            return <article className={`post-card ${p.kind} ${selected === p.id ? 'selected' : ''} ${isUrgent && p.kind === 'donor' ? 'is-urgent' : ''}`} key={p.id} style={{ '--d': `${Math.min(idx, 9) * 35}ms` } as CSSProperties}>
              <div className="post-card-top"><span className={'post-type ' + p.kind}>{p.kind === 'donor' ? <ArrowUpRight size={12} /> : <ArrowDownLeft size={12} />} {p.kind === 'donor' ? 'SURPLUS DONOR' : 'COMMUNITY PARTNER'}</span><span className="cat-chip" title={p.category === 'food' ? 'Food' : 'Reusable materials'}>{p.category === 'food' ? <Utensils size={12} /> : <Recycle size={12} />}{p.category === 'food' ? 'Food' : 'Materials'}</span><button className="icon-button delete-post" aria-label={`Remove ${p.name}`} title="Remove this demo post" onClick={() => void remove(p.id)}><Trash2 size={14} /></button></div>
              <button className="post-info" onClick={() => setSelected(p.id)}><h3>{p.name}</h3><p>{p.item}</p></button>
              <div className="post-tags">{p.tags.map(t => <span key={t}>{t}</span>)}{p.requirements.map(t => <span key={'req' + t} className="req">requires {t}</span>)}</div>
              <div className="post-card-bottom"><span><strong>{number(p.remaining_kg)}</strong> kg {p.kind === 'donor' ? 'available' : 'capacity'}</span><span className={isUrgent ? 'urgent' : ''}><Clock3 size={12} />{timeLeft(p.expires_at, now)}</span></div>
              <span className="expiry-bar" aria-hidden="true"><i style={{ width: `${pct * 100}%` }} /></span>
            </article>
          })}</div> : <div className="panel list-empty"><Sprout size={22} /><strong>No active {filter === 'all' ? 'connections' : filter + ' posts'} yet.</strong><p>Add a post to start a new rescue.</p></div>}
        </section>
        <section className="sort-promo"><div className="promo-icon"><Recycle size={30} /></div><div><span className="eyebrow">BEFORE THE BIN, A BETTER DECISION.</span><h2>Not sure where it goes? Let’s sort it out.</h2><p>Photo-powered sorting guidance, with local rules and a contamination guard.</p></div><button className="button lime" onClick={() => setTab('sort')}>Try EcoSort <ArrowRight size={17} /></button></section>
      </> : tab === 'sort' ? <Sorter onImpact={() => void refresh()} /> : <ImpactView impact={impact} onGo={() => setTab('surplus')} />}
    </main>
    <footer><div><Leaf size={16} /><span>Good resources deserve another round.</span></div><span>Built for Arbiter Hacks V1 <i /> Rethinking Waste <span className="footer-demo">LOCAL DEMO</span></span></footer>
    {dialog && <PostDialog kind={dialog} onClose={() => setDialog(null)} onSave={async () => { setRoute(null); await refresh(); setNotice('Your post is live in the local network.') }} />}
  </div>
}
