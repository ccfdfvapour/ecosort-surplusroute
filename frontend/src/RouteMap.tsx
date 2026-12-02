import { useMemo, useState } from 'react'
import { Minus, Plus, LocateFixed, Sprout, Move, Clock3, Package, Utensils, X, ArrowUpRight, ArrowDownLeft } from 'lucide-react'
import type { Post, Route } from './types'
import { HOUR, number, timeLeft } from './ui'

type Pt = { x: number; y: number }

/** Smooth arc through ordered points: each leg bows slightly so overlapping legs stay legible. */
function arcPath(pts: Pt[]) {
  if (!pts.length) return ''
  let d = `M${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2
    const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1, bow = Math.min(38, len * 0.16)
    d += ` Q${(mx - dy / len * bow).toFixed(1)} ${(my + dx / len * bow).toFixed(1)} ${b.x.toFixed(1)} ${b.y.toFixed(1)}`
  }
  return d
}

export default function RouteMap({ posts, route, selected, onSelect }: { posts: Post[]; route: Route | null; selected: number | null; onSelect: (id: number) => void }) {
  const [zoom, setZoom] = useState(1)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const [drag, setDrag] = useState<{ x: number; y: number } | null>(null)
  const [hover, setHover] = useState<number | null>(null)
  const now = Date.now()
  const bounds = useMemo(() => {
    const all = [...posts, ...(route ? [route.start] : [])]
    const lat = all.map(p => p.lat), lng = all.map(p => p.lng)
    return { minLat: Math.min(37.756, ...lat) - .005, maxLat: Math.max(37.791, ...lat) + .005, minLng: Math.min(-122.44, ...lng) - .005, maxLng: Math.max(-122.405, ...lng) + .005 }
  }, [posts, route])
  const point = (p: { lat: number; lng: number }) => ({ x: 70 + (p.lng - bounds.minLng) / (bounds.maxLng - bounds.minLng) * 670, y: 440 - (p.lat - bounds.minLat) / (bounds.maxLat - bounds.minLat) * 370 })
  const selectedPost = posts.find(p => p.id === selected)
  const activeRoute = route && route.stops.length > 0 ? route : null
  const routePts = activeRoute ? [activeRoute.start, ...activeRoute.stops].map(point) : []
  const d = arcPath(routePts)
  const markerScale = 1 / Math.sqrt(zoom)
  const selectedStops = selectedPost && activeRoute ? activeRoute.stops.map((s, idx) => s.post_id === selectedPost.id ? idx + 1 : -1).filter(n => n > 0) : []
  const donors = posts.filter(p => p.kind === 'donor').length, recipients = posts.length - donors

  return <div className="map-shell">
    <div className="map-top">
      <span className="map-chip"><span className="live-dot" /> SAN FRANCISCO · DEMO NETWORK</span>
      <span className="map-chip ghost">{activeRoute ? `${activeRoute.stops.length} stops · ${activeRoute.estimated_km} km` : 'Offline route canvas'}</span>
    </div>
    <svg className={`route-map ${drag ? 'dragging' : ''}`} viewBox="0 0 820 510" role="img" aria-label="Interactive schematic map of surplus donors, recipients, and optimized pickup and delivery route"
      onPointerDown={e => { if ((e.target as Element).closest('[data-marker]')) return; e.currentTarget.setPointerCapture(e.pointerId); setDrag({ x: e.clientX, y: e.clientY }) }}
      onPointerMove={e => { if (drag) { setPan(p => ({ x: p.x + e.clientX - drag.x, y: p.y + e.clientY - drag.y })); setDrag({ x: e.clientX, y: e.clientY }) } }}
      onPointerUp={() => setDrag(null)} onPointerCancel={() => setDrag(null)}
      onDoubleClick={e => { if (!(e.target as Element).closest('[data-marker]')) setZoom(z => Math.min(2.8, z + .5)) }}>
      <defs>
        <pattern id="blocks" width="64" height="44" patternUnits="userSpaceOnUse" patternTransform="rotate(-13)">
          <rect width="64" height="44" fill="#eceee4" />
          <rect x="4" y="4" width="25" height="15" rx="2.5" fill="#e3e6d9" />
          <rect x="33" y="4" width="27" height="15" rx="2.5" fill="#e5e8dc" />
          <rect x="4" y="23" width="56" height="17" rx="2.5" fill="#e2e5d7" />
          <path d="M0 0H64V44" fill="none" stroke="#f8f8f1" strokeWidth="4" />
        </pattern>
        <linearGradient id="water" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stopColor="#d3e5e4" /><stop offset="1" stopColor="#b9d4d6" /></linearGradient>
        <linearGradient id="routeGrad" x1="0" x2="1"><stop offset="0" stopColor="#1f4a35" /><stop offset=".55" stopColor="#3f7a4d" /><stop offset="1" stopColor="#d9774b" /></linearGradient>
        <radialGradient id="vignette" cx=".5" cy=".45" r=".75"><stop offset=".6" stopColor="#000" stopOpacity="0" /><stop offset="1" stopColor="#1d3a2a" stopOpacity=".09" /></radialGradient>
        <filter id="shadow" x="-50%" y="-50%" width="200%" height="200%"><feDropShadow dx="0" dy="4" stdDeviation="4" floodColor="#1b3326" floodOpacity=".22" /></filter>
        <filter id="glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="4" /></filter>
      </defs>
      <rect width="820" height="510" fill="#eceee4" />
      <g transform={`translate(${410 + pan.x} ${255 + pan.y}) scale(${zoom}) translate(-410 -255)`}>
        <rect x="-500" y="-500" width="1820" height="1510" fill="url(#blocks)" />
        <path d="M640 -50Q720 85 688 185T790 380L950 590V-50Z" fill="url(#water)" />
        <path d="M652 -50Q730 85 698 185T800 380" fill="none" stroke="#a9c8ca" strokeWidth="1.5" strokeDasharray="2 5" />
        <path d="M37 40L158 14 197 116 76 148Z M91 328L206 301 239 419 124 445Z M431 59L489 46 507 109 449 125Z M463 365L536 347 556 417 480 434Z" fill="#cddcbf" stroke="#bccfab" />
        <g fill="#b7cca2" opacity=".75">{[[80, 60], [120, 90], [160, 50], [140, 360], [190, 400], [470, 80], [500, 390]].map(([x, y]) => <circle key={x + '-' + y} cx={x} cy={y} r="6" />)}</g>
        <path d="M-30 387L710 208M205 -50L377 560M-20 167L740 436" fill="none" stroke="#d9d8ca" strokeWidth="15" strokeLinecap="round" />
        <path d="M-30 387L710 208M205 -50L377 560M-20 167L740 436" fill="none" stroke="#fffdf6" strokeWidth="10" strokeLinecap="round" />
        <g className="map-labels"><text x="90" y="107">LAFAYETTE PARK</text><text x="420" y="164">NOB HILL</text><text x="220" y="252">WESTERN ADDITION</text><text x="425" y="289" transform="rotate(20 425 289)">MARKET STREET</text><text x="342" y="446">MISSION DISTRICT</text><text x="715" y="144" transform="rotate(62 715 144)" fill="#6f9496">SAN FRANCISCO BAY</text></g>
        {activeRoute && <>
          <path d={d} fill="none" stroke="#2f6b45" strokeOpacity=".22" strokeWidth="14" strokeLinejoin="round" strokeLinecap="round" filter="url(#glow)" />
          <path d={d} fill="none" stroke="#fffef8" strokeWidth="9" strokeLinejoin="round" strokeLinecap="round" />
          <path className="route-line" d={d} fill="none" stroke="url(#routeGrad)" strokeWidth="4" strokeLinejoin="round" strokeLinecap="round" strokeDasharray="9 7" />
          {activeRoute.status !== 'completed' && <g className="route-vehicle"><circle r="7" fill="#c6e66b" stroke="#1f4a35" strokeWidth="2.5" /><animateMotion dur={`${Math.max(7, activeRoute.stops.length * 2.4)}s`} repeatCount="indefinite" path={d} rotate="auto" /></g>}
          {(() => { const q = routePts[0]; return <g transform={`translate(${q.x} ${q.y}) scale(${markerScale})`}><circle r="15" fill="#1f4a35" fillOpacity=".14" /><circle r="8" fill="#12291f" stroke="#fff" strokeWidth="3" /><g transform="translate(0 -24)"><rect x="-23" y="-10" width="46" height="18" rx="9" fill="#12291f" /><text y="3" textAnchor="middle" fontSize="9" fill="#e7f5c4" fontWeight="700" letterSpacing="1.2">START</text></g></g> })()}
        </>}
        {posts.map(p => {
          const { x, y } = point(p)
          const stopNums = activeRoute ? activeRoute.stops.map((s, idx) => s.post_id === p.id ? idx + 1 : -1).filter(n => n > 0) : []
          const urgent = p.kind === 'donor' && new Date(p.expires_at).getTime() - now < 2 * HOUR
          const active = selected === p.id, hovered = hover === p.id
          const labelW = Math.min(184, p.name.length * 6.3 + 28)
          const flipBelow = y < 90
          return <g key={p.id} data-marker="true" transform={`translate(${x} ${y}) scale(${markerScale})`} onClick={() => onSelect(p.id)} onPointerEnter={() => setHover(p.id)} onPointerLeave={() => setHover(h => h === p.id ? null : h)} onFocus={() => setHover(p.id)} onBlur={() => setHover(null)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(p.id) } }} tabIndex={0} role="button" aria-label={`${p.kind}: ${p.name}, ${p.remaining_kg} kilograms`} className={`map-marker ${p.kind} ${active ? 'active' : ''}`} style={{ outline: 'none' }}>
            {urgent && <circle className="urgent-pulse" r="20" fill="none" stroke="#e0a03a" strokeWidth="3" />}
            {active && <circle r="31" fill={p.kind === 'donor' ? '#d9774b' : '#2f6b45'} fillOpacity=".14" stroke={p.kind === 'donor' ? '#d9774b' : '#2f6b45'} strokeOpacity=".45" strokeWidth="1.5" />}
            <g className="marker-body">
              {p.kind === 'donor' ? <rect x="-17" y="-17" width="34" height="34" rx="11" fill="#d9774b" stroke="#fff" strokeWidth="3" filter="url(#shadow)" /> : <circle r="18" fill="#2a5a3f" stroke="#fff" strokeWidth="3" filter="url(#shadow)" />}
              {stopNums.length > 0 ? <text textAnchor="middle" dy={stopNums.length > 1 ? '4' : '5'} fill="white" fontSize={stopNums.length > 1 ? '11' : '14'} fontWeight="800">{stopNums.length > 1 ? `${stopNums[0]}·${stopNums[stopNums.length - 1]}` : stopNums[0]}</text> : p.kind === 'donor' ? <path d="M-6 -3H6V7H-6ZM-8 -6H8" stroke="white" fill="none" strokeWidth="1.8" strokeLinejoin="round" /> : <path d="M-6 2L0 -5 6 2V8H-6Z" stroke="white" fill="none" strokeWidth="1.8" strokeLinejoin="round" />}
            </g>
            {(active || hovered) && <g className="marker-label" transform={flipBelow ? 'translate(0 38)' : 'translate(0 -36)'} pointerEvents="none"><rect x={-labelW / 2} y="-13" width={labelW} height="24" rx="12" fill="#12291f" /><text y="3.5" textAnchor="middle" fontSize="10.5" fill="#f4f7ea" fontWeight="600">{p.name.length > 26 ? p.name.slice(0, 25) + '…' : p.name}</text><path d={flipBelow ? 'M-5 -13L0 -18 5 -13Z' : 'M-5 11L0 16 5 11Z'} fill="#12291f" /></g>}
          </g>
        })}
      </g>
      <rect width="820" height="510" fill="url(#vignette)" pointerEvents="none" />
      <g transform="translate(784 84)" pointerEvents="none" className="compass"><circle r="17" fill="#fffef8" fillOpacity=".92" stroke="#d6dccb" /><path d="M0 -11L4 0H-4Z" fill="#d9774b" /><path d="M0 11L4 0H-4Z" fill="#9aa88d" /><text y="-20" textAnchor="middle" fontSize="8" fontWeight="700" fill="#4d6650">N</text></g>
      <g transform="translate(24 470)" pointerEvents="none"><rect width="64" height="5" rx="2.5" fill="#fffef8" stroke="#bfc8b2" /><rect width="32" height="5" rx="2.5" fill="#4d6650" /><text x="72" y="6" fontSize="9" fill="#5f6f60" fontWeight="600">≈ 1 km · schematic</text></g>
      <text x="24" y="494" fill="#6b786b" fontSize="9.5" letterSpacing=".8">SCHEMATIC · LINES ARE NOT STREET DIRECTIONS</text>
    </svg>
    <div className="map-controls" role="group" aria-label="Map view controls">
      <button aria-label="Zoom in" onClick={() => setZoom(z => Math.min(2.8, z + .25))}><Plus size={16} /></button>
      <button aria-label="Zoom out" onClick={() => setZoom(z => Math.max(.6, z - .25))}><Minus size={16} /></button>
      <button aria-label="Reset map view" onClick={() => { setZoom(1); setPan({ x: 0, y: 0 }) }}><LocateFixed size={16} /></button>
      <span className="zoom-readout">{Math.round(zoom * 100)}%</span>
    </div>
    {selectedPost && <div className={`map-popup ${selectedPost.kind}`} key={selectedPost.id}>
      <div className="popup-icon">{selectedPost.category === 'food' ? <Utensils size={17} /> : <Package size={17} />}</div>
      <div className="popup-body">
        <span className="popup-kind">{selectedPost.kind === 'donor' ? <><ArrowUpRight size={11} /> SURPLUS DONOR</> : <><ArrowDownLeft size={11} /> COMMUNITY PARTNER</>}{selectedStops.length > 0 && <b>STOP {selectedStops.join(', ')}</b>}</span>
        <strong>{selectedPost.name}</strong>
        <p>{selectedPost.item}</p>
        <div className="popup-meta"><span><b>{number(selectedPost.remaining_kg)}</b> kg {selectedPost.kind === 'donor' ? 'available' : 'capacity'}</span><span><Clock3 size={12} />{timeLeft(selectedPost.expires_at, now)}</span></div>
      </div>
      <button className="icon-button" aria-label="Close map detail" onClick={() => onSelect(-1)}><X size={15} /></button>
    </div>}
    {!posts.length && <div className="map-empty"><span><Sprout size={24} /></span><strong>Your next rescue starts here.</strong><p>Post surplus or a recipient to grow the network.</p></div>}
    <div className="map-legend">
      <span><i className="donor-dot" />Surplus donor <b>{donors}</b></span>
      <span><i className="recipient-dot" />Recipient <b>{recipients}</b></span>
      <span><i className="urgent-dot" />Expires &lt; 2 h</span>
      <span><i className="line-dot" />Planned route</span>
      <span className="drag-hint"><Move size={12} /> Drag · double-click to zoom</span>
    </div>
  </div>
}
