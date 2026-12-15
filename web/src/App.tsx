import { useEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent, ReactNode, RefObject } from 'react'
import './App.css'
import {
  downloadCsv,
  downloadJson,
  formatEventTime,
  getStoredEvents,
  type EventSource,
  type EventStatus,
  type EventType,
  type MatchEvent,
} from './lib/events'

type View = 'match' | 'review' | 'clips'

const eventTypes: EventType[] = ['Kickout', 'Shot', 'Turnover', 'Free', 'Break']

function Icon({ name }: { name: 'mark' | 'grid' | 'check' | 'film' | 'download' | 'plus' | 'pin' | 'play' | 'close' }) {
  const common = {
    width: 18,
    height: 18,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.8,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true as const,
  }

  if (name === 'mark') return <svg {...common}><path d="M4 19 12 4l8 15M7 14h10" /><circle cx="12" cy="14" r="2" /></svg>
  if (name === 'grid') return <svg {...common}><rect x="3.5" y="3.5" width="7" height="7" rx="1.5" /><rect x="13.5" y="3.5" width="7" height="7" rx="1.5" /><rect x="3.5" y="13.5" width="7" height="7" rx="1.5" /><rect x="13.5" y="13.5" width="7" height="7" rx="1.5" /></svg>
  if (name === 'check') return <svg {...common}><path d="m5 12 4 4L19 6" /><circle cx="12" cy="12" r="9" /></svg>
  if (name === 'film') return <svg {...common}><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M7 4v16M17 4v16M3 9h4m-4 6h4m10-6h4m-4 6h4" /></svg>
  if (name === 'download') return <svg {...common}><path d="M12 3v12m-5-5 5 5 5-5M4 20h16" /></svg>
  if (name === 'plus') return <svg {...common}><path d="M12 5v14M5 12h14" /></svg>
  if (name === 'pin') return <svg {...common}><path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z" /><circle cx="12" cy="10" r="2.5" /></svg>
  if (name === 'play') return <svg {...common}><path d="m9 6 10 6-10 6z" /></svg>
  return <svg {...common}><path d="m6 6 12 12M18 6 6 18" /></svg>
}

function SourceBadge({ source }: { source: EventSource }) {
  const label = source === 'ai_experimental' ? 'AI experimental' : source
  return <span className={`source-badge source-${source}`}>{label}</span>
}

function StatusBadge({ status }: { status: EventStatus }) {
  return <span className={`status-badge status-${status}`}>{status === 'needs_review' ? 'Needs review' : 'Confirmed'}</span>
}

function App() {
  const [events, setEvents] = useState<MatchEvent[]>(getStoredEvents)
  const [view, setView] = useState<View>('match')
  const [filter, setFilter] = useState<'all' | 'needs_review' | 'confirmed'>('all')
  const [typeFilter, setTypeFilter] = useState<EventType | ''>('')
  const [selectedId, setSelectedId] = useState(events[0]?.id ?? '')
  const [editing, setEditing] = useState<MatchEvent | null | 'new'>(null)
  const [localVideo, setLocalVideo] = useState<File | null>(null)
  const [notice, setNotice] = useState('')
  const videoRef = useRef<HTMLVideoElement>(null)
  const uploadRef = useRef<HTMLInputElement>(null)
  const objectUrl = useMemo(() => localVideo ? URL.createObjectURL(localVideo) : '', [localVideo])

  useEffect(() => {
    return () => {
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [objectUrl])

  useEffect(() => {
    if (notice) {
      const timeout = window.setTimeout(() => setNotice(''), 3600)
      return () => window.clearTimeout(timeout)
    }
  }, [notice])

  const reviewCount = events.filter((event) => event.status === 'needs_review').length
  const shots = events.filter((event) => event.type === 'Shot').length
  const kickouts = events.filter((event) => event.type === 'Kickout')
  const kickoutWins = kickouts.filter((event) => event.outcome.toLowerCase().includes('won')).length
  const selectedEvent = events.find((event) => event.id === selectedId) ?? events[0]
  const visibleEvents = events.filter((event) => {
    if (filter !== 'all' && event.status !== filter) return false
    if (typeFilter && event.type !== typeFilter) return false
    return true
  })

  useEffect(() => {
    if (view !== 'clips' || !localVideo || !selectedEvent || selectedEvent.source === 'sample') return
    const video = videoRef.current
    if (!video || !Number.isFinite(video.duration) || selectedEvent.timeSeconds >= video.duration) return
    video.currentTime = selectedEvent.timeSeconds
    void video.play().catch(() => undefined)
  }, [view, selectedEvent, localVideo])

  function updateEvents(updater: (current: MatchEvent[]) => MatchEvent[]) {
    const updated = updater(events)
    setEvents(updated)
    try {
      window.localStorage.setItem('gaa-demo-events', JSON.stringify(updated))
    } catch {
      setNotice('Could not save changes in this browser. Export your data to keep it.')
    }
  }

  function chooseEvent(event: MatchEvent) {
    setSelectedId(event.id)
    if (event.source === 'sample') {
      setNotice('Sample timestamps are illustrative and are not linked to match footage.')
      return
    }
    const video = videoRef.current
    const seconds = event.timeSeconds
    if (video && Number.isFinite(seconds) && seconds < video.duration) {
      video.currentTime = seconds
      void video.play().catch(() => undefined)
    }
  }

  function saveEvent(event: MatchEvent) {
    updateEvents((current) => editing === 'new'
      ? [event, ...current]
      : current.map((item) => item.id === event.id ? event : item))
    setSelectedId(event.id)
    setEditing(null)
    setNotice(editing === 'new' ? 'Manual event added.' : 'Event updated.')
  }

  function confirmEvent(event: MatchEvent) {
    updateEvents((current) => current.map((item) => item.id === event.id ? { ...item, status: 'confirmed' } : item))
    setNotice('Event confirmed.')
  }

  function handleUpload(file?: File) {
    if (!file) return
    if (!file.type.startsWith('video/')) {
      setNotice('Choose a video file to preview.')
      return
    }
    setLocalVideo(file)
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-mark"><Icon name="mark" /></span>
          <span className="brand-name">sideline<span>.</span></span>
        </div>
        <div className="workspace-label">WORKSPACE</div>
        <nav className="nav-list" aria-label="Main navigation">
          <button className={`nav-item ${view === 'match' ? 'active' : ''}`} onClick={() => setView('match')}>
            <Icon name="grid" /><span>Match analysis</span>
          </button>
          <button className={`nav-item ${view === 'review' ? 'active' : ''}`} onClick={() => setView('review')}>
            <Icon name="check" /><span>Review queue</span><span className="nav-count">{reviewCount}</span>
          </button>
          <button className={`nav-item ${view === 'clips' ? 'active' : ''}`} onClick={() => setView('clips')}>
            <Icon name="film" /><span>Clips & events</span>
          </button>
        </nav>

        <div className="sidebar-spacer" />
        <section className="experiment-card">
          <div className="experiment-top"><span className="status-dot" /> EXPERIMENT</div>
          <h3>Kickout detection</h3>
          <p>No video found in <code>/samples</code>. No detector has run.</p>
          <span className="experiment-state">Waiting for footage</span>
        </section>
        <div className="sidebar-foot">
          <span className="avatar">JD</span>
          <div><strong>Demo analyst</strong><small>Local workspace</small></div>
          <span className="more-dots">···</span>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="breadcrumbs"><span>Matches</span><b>/</b><strong>Sample match</strong></div>
          <div className="topbar-actions">
            <span className="save-state"><span className="save-dot" /> Saved locally</span>
            <button className="button button-quiet" onClick={() => downloadCsv(events)}><Icon name="download" /> CSV</button>
            <button className="button button-quiet" onClick={() => downloadJson(events)}><Icon name="download" /> JSON</button>
          </div>
        </header>

        <div className="content">
          <div className="match-heading">
            <div>
              <div className="eyebrow">GAELIC FOOTBALL <span className="eyebrow-divider">/</span> DEMO DATASET</div>
              <h1>{view === 'review' ? 'Review queue' : view === 'clips' ? 'Clips & events' : 'Match analysis'}</h1>
              <p className="match-subtitle">Sample Match <span>·</span> 14 Jun 2025 <span>·</span> Senior Championship</p>
            </div>
            <button className="button button-primary" onClick={() => setEditing('new')}><Icon name="plus" /> Add event</button>
          </div>

          <div className="data-notice">
            <span className="notice-icon">i</span>
            <p><strong>Illustrative sample data.</strong> Events and figures below are examples only—not results from footage or an AI model.</p>
            <span className="notice-legend"><i className="legend-sample" /> Sample <i className="legend-manual" /> Manual <i className="legend-ai" /> AI experimental</span>
          </div>

          {view !== 'clips' && (
            <section className="metrics-grid" aria-label="Sample match metrics">
              <Metric label="Events logged" value={String(events.length).padStart(2, '0')} detail="Across 5 event types" accent="mint" />
              <Metric label="Needs review" value={String(reviewCount).padStart(2, '0')} detail="Sample review items" accent="amber" />
              <Metric label="Shots" value={String(shots).padStart(2, '0')} detail="Illustrative sample" accent="blue" />
              <Metric label="Kickout wins" value={kickouts.length ? `${Math.round((kickoutWins / kickouts.length) * 100)}%` : '—'} detail={`${kickoutWins} of ${kickouts.length} sample kickouts`} accent="purple" />
            </section>
          )}

          {view === 'clips' ? (
            <section className="clip-library-layout">
              <div className="panel clip-library-panel">
                <PanelHeading title="Event clips" subtitle={`${events.length} illustrative entries`} />
                <div className="clip-list">
                  {events.map((event) => (
                    <button className={`clip-row ${selectedId === event.id ? 'selected' : ''}`} key={event.id} onClick={() => chooseEvent(event)}>
                      <span className={`clip-type-dot type-${event.type.toLowerCase()}`} />
                      <span className="clip-row-main"><strong>{event.type}</strong><small>{event.team} · {event.player}</small></span>
                      <span className="clip-time">{event.time}</span>
                      <SourceBadge source={event.source} />
                    </button>
                  ))}
                </div>
              </div>
              <VideoPanel
                event={selectedEvent}
                objectUrl={objectUrl}
                localVideo={localVideo}
                videoRef={videoRef}
                uploadRef={uploadRef}
                onUpload={handleUpload}
                onClear={() => setLocalVideo(null)}
              />
            </section>
          ) : view === 'match' ? (
            <>
              <section className="analysis-grid">
                <div className="panel pitch-panel">
                  <PanelHeading title="Event map" subtitle="Select a marker to inspect an event" action={<span className="coordinate-note"><Icon name="pin" /> Pitch coordinates illustrative</span>} />
                  <PitchMap events={events} selectedId={selectedEvent?.id ?? ''} onSelect={(event) => { chooseEvent(event); setView('clips') }} />
                  <div className="map-footer">
                    <div className="map-legend">
                      {eventTypes.map((type) => <span key={type}><i className={`legend-point point-${type.toLowerCase()}`} />{type}</span>)}
                    </div>
                    <span className="attack-direction">ATTACK <b>→</b></span>
                  </div>
                </div>
                <div className="panel queue-panel">
                  <PanelHeading
                    title="Review queue"
                    subtitle="Confirm or edit sample events"
                    action={<button className="text-action" onClick={() => setView('review')}>View all <span>→</span></button>}
                  />
                  <div className="queue-list">
                    {events.filter((event) => event.status === 'needs_review').slice(0, 4).map((event) => (
                      <QueueRow key={event.id} event={event} selected={selectedEvent?.id === event.id} onSelect={() => chooseEvent(event)} onEdit={() => setEditing(event)} />
                    ))}
                    {reviewCount === 0 && <div className="empty-state">No events need review.</div>}
                  </div>
                  <button className="queue-footer" onClick={() => setView('review')}>Open review queue <span>→</span></button>
                </div>
              </section>

            </>
          ) : (
            <section className="panel full-event-panel">
              <div className="table-heading">
                <PanelHeading title="Events to review" subtitle={`${reviewCount} sample items`} />
                <div className="filter-control" role="group" aria-label="Filter by status">
                  {(['all', 'needs_review', 'confirmed'] as const).map((value) => (
                    <button className={filter === value ? 'chosen' : ''} key={value} onClick={() => setFilter(value)}>
                      {value === 'all' ? 'All' : value === 'needs_review' ? 'Needs review' : 'Confirmed'}
                    </button>
                  ))}
                </div>
              </div>
              <EventTable events={visibleEvents} selectedId={selectedEvent?.id ?? ''} onSelect={chooseEvent} onEdit={setEditing} onConfirm={confirmEvent} />
            </section>
          )}

          {view === 'match' && <section className="panel event-table-panel">
            <div className="table-heading">
              <PanelHeading title="Recent events" subtitle={`${visibleEvents.length} entries · sample dataset`} />
              <div className="table-actions">
                <select aria-label="Filter by event type" onChange={(event) => {
                  const type = event.target.value
                  setTypeFilter(type as EventType | '')
                  const filtered = events.filter((item) => !type || item.type === type)
                  setSelectedId(filtered[0]?.id ?? '')
                }}>
                  <option value="">All event types</option>
                  {eventTypes.map((type) => <option key={type}>{type}</option>)}
                </select>
                <button className="button button-small" onClick={() => downloadCsv(visibleEvents)}><Icon name="download" /> Export view</button>
              </div>
            </div>
            <EventTable events={visibleEvents} selectedId={selectedEvent?.id ?? ''} onSelect={chooseEvent} onEdit={setEditing} onConfirm={confirmEvent} />
          </section>}

          <div className="bottom-note"><span className="note-line" />Local demo · edits stay in this browser <span className="note-line" /></div>
        </div>
      </main>

      {editing && <EventEditor event={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSave={saveEvent} />}
      {notice && <div className="toast" role="status">{notice}</div>}
    </div>
  )
}

function Metric({ label, value, detail, accent }: { label: string; value: string; detail: string; accent: string }) {
  return <article className={`metric-card metric-${accent}`}><div className="metric-label">{label}<span className="metric-dot" /></div><strong>{value}</strong><small>{detail}</small></article>
}

function PanelHeading({ title, subtitle, action }: { title: string; subtitle: string; action?: ReactNode }) {
  return <div className="panel-heading"><div><h2>{title}</h2><p>{subtitle}</p></div>{action}</div>
}

function PitchMap({ events, selectedId, onSelect }: { events: MatchEvent[]; selectedId: string; onSelect: (event: MatchEvent) => void }) {
  return (
    <div className="pitch-wrap">
      <svg className="pitch-svg" viewBox="0 0 800 440" role="img" aria-label="Illustrative Gaelic football pitch map">
        <defs><pattern id="pitch-stripe" width="160" height="440" patternUnits="userSpaceOnUse"><rect width="80" height="440" fill="rgba(255,255,255,.025)" /></pattern></defs>
        <rect x="1" y="1" width="798" height="438" rx="15" className="pitch-grass" />
        <rect x="1" y="1" width="798" height="438" rx="15" fill="url(#pitch-stripe)" />
        <rect x="28" y="28" width="744" height="384" rx="8" className="pitch-line" />
        <line x1="400" y1="28" x2="400" y2="412" className="pitch-line" />
        <circle cx="400" cy="220" r="61" className="pitch-line" />
        <circle cx="400" cy="220" r="3" className="pitch-fill" />
        <rect x="28" y="132" width="88" height="176" className="pitch-line" />
        <rect x="28" y="163" width="43" height="114" className="pitch-line" />
        <rect x="684" y="132" width="88" height="176" className="pitch-line" />
        <rect x="729" y="163" width="43" height="114" className="pitch-line" />
        <path d="M143 28a190 190 0 0 0 0 384M657 28a190 190 0 0 1 0 384" className="pitch-line" />
        <path d="M28 202h-12v36h12M772 202h12v36h-12" className="pitch-line pitch-goal" />
        {events.map((event) => {
          const x = 28 + (event.x / 100) * 744
          const y = 28 + (event.y / 100) * 384
          return (
            <g key={event.id} className={`map-marker marker-${event.type.toLowerCase()} ${selectedId === event.id ? 'marker-selected' : ''}`} onClick={() => onSelect(event)} role="button" tabIndex={0} aria-label={`${event.type}, ${event.time}, ${event.source}`}>
              <circle cx={x} cy={y} r={selectedId === event.id ? 13 : 10} />
              <circle cx={x} cy={y} r="3" className="marker-core" />
              <title>{event.type} · {event.player} · {event.outcome} · {event.source}</title>
            </g>
          )
        })}
      </svg>
    </div>
  )
}

function QueueRow({ event, selected, onSelect, onEdit }: { event: MatchEvent; selected: boolean; onSelect: () => void; onEdit: () => void }) {
  return (
    <div className={`queue-row ${selected ? 'selected' : ''}`}>
      <button className="queue-row-main" onClick={onSelect}>
        <span className={`event-icon event-${event.type.toLowerCase()}`}><Icon name={event.type === 'Kickout' ? 'play' : event.type === 'Shot' ? 'pin' : 'mark'} /></span>
        <span className="queue-copy"><strong>{event.type}</strong><small>{event.time} <span>·</span> {event.player}</small></span>
      </button>
      <div className="queue-row-actions"><SourceBadge source={event.source} /><button className="icon-button" aria-label={`Edit ${event.type}`} onClick={onEdit}>···</button></div>
    </div>
  )
}

function EventTable({ events, selectedId, onSelect, onEdit, onConfirm }: {
  events: MatchEvent[]
  selectedId: string
  onSelect: (event: MatchEvent) => void
  onEdit: (event: MatchEvent) => void
  onConfirm: (event: MatchEvent) => void
}) {
  return (
    <div className="table-scroll">
      <table>
        <thead><tr><th>TIME</th><th>EVENT</th><th>PLAYER</th><th>TEAM</th><th>OUTCOME</th><th>CONFIDENCE</th><th>SOURCE</th><th>STATUS</th><th /></tr></thead>
        <tbody>
          {events.map((event) => (
            <tr className={selectedId === event.id ? 'row-selected' : ''} key={event.id} onClick={() => onSelect(event)}>
              <td className="time-cell">{event.time}</td>
              <td><span className={`table-event-dot type-${event.type.toLowerCase()}`} />{event.type}</td>
              <td>{event.player}</td>
              <td><span className={`team-pill team-${event.team.toLowerCase()}`}>{event.team}</span></td>
              <td>{event.outcome}</td>
              <td className="confidence-cell">{event.confidence === null ? '—' : `${Math.round(event.confidence * 100)}%`}</td>
              <td><SourceBadge source={event.source} /></td>
              <td><StatusBadge status={event.status} /></td>
              <td className="table-actions-cell">
                {event.status === 'needs_review' && <button className="confirm-button" onClick={(click) => { click.stopPropagation(); onConfirm(event) }}>Confirm</button>}
                <button className="edit-button" aria-label={`Edit event at ${event.time}`} onClick={(click) => { click.stopPropagation(); onEdit(event) }}>Edit</button>
              </td>
            </tr>
          ))}
          {events.length === 0 && <tr><td className="empty-table" colSpan={9}>No events match this view.</td></tr>}
        </tbody>
      </table>
    </div>
  )
}

function VideoPanel({ event, objectUrl, localVideo, videoRef, uploadRef, onUpload, onClear }: {
  event?: MatchEvent
  objectUrl: string
  localVideo: File | null
  videoRef: RefObject<HTMLVideoElement | null>
  uploadRef: RefObject<HTMLInputElement | null>
  onUpload: (file?: File) => void
  onClear: () => void
}) {
  return (
    <div className="panel video-panel">
      <PanelHeading title="Video preview" subtitle={event ? `${event.type} · ${event.time}` : 'Select an event'} action={localVideo ? <button className="text-action" onClick={onClear}>Remove video</button> : undefined} />
      {objectUrl ? (
        <video ref={videoRef} className="video-player" src={objectUrl} controls playsInline />
      ) : (
        <div className="video-empty">
          <div className="video-empty-icon"><Icon name="film" /></div>
          <strong>No match footage loaded</strong>
          <p>Upload a local video to preview it. Sample event times are placeholders and will not seek the video.</p>
          <button className="button button-secondary" onClick={() => uploadRef.current?.click()}><Icon name="plus" /> Choose video</button>
          <input ref={uploadRef} className="visually-hidden" type="file" accept="video/*" onChange={(change) => onUpload(change.target.files?.[0])} />
        </div>
      )}
      {localVideo && <div className="local-video-note"><span className="save-dot" />{localVideo.name} · previewed in this browser only</div>}
      {event && <div className="selected-event-detail"><span className={`clip-type-dot type-${event.type.toLowerCase()}`} /><div><strong>{event.type}</strong><small>{event.outcome} · {event.player}</small></div><SourceBadge source={event.source} /></div>}
    </div>
  )
}

function EventEditor({ event, onClose, onSave }: { event: MatchEvent | null; onClose: () => void; onSave: (event: MatchEvent) => void }) {
  const [type, setType] = useState<EventType>(event?.type ?? 'Kickout')
  const [time, setTime] = useState(event?.time ?? '00:00')
  const [player, setPlayer] = useState(event?.player ?? '')
  const [team, setTeam] = useState<'Home' | 'Away'>(event?.team ?? 'Home')
  const [outcome, setOutcome] = useState(event?.outcome ?? '')
  const [status, setStatus] = useState<EventStatus>(event?.status ?? 'needs_review')
  const [x, setX] = useState(String(event?.x ?? 50))
  const [y, setY] = useState(String(event?.y ?? 50))
  const [error, setError] = useState('')

  function submit(formEvent: FormEvent<HTMLFormElement>) {
    formEvent.preventDefault()
    const seconds = formatEventTime(time)
    const numericX = Number(x)
    const numericY = Number(y)
    if (seconds === null || !player.trim() || !outcome.trim() || !Number.isFinite(numericX) || !Number.isFinite(numericY) || numericX < 0 || numericX > 100 || numericY < 0 || numericY > 100) {
      setError('Enter a valid mm:ss time, player, outcome, and pitch coordinates between 0 and 100.')
      return
    }
    onSave({
      id: event?.id ?? crypto.randomUUID(),
      type,
      time: time.trim(),
      timeSeconds: seconds,
      player: player.trim(),
      team,
      outcome: outcome.trim(),
      status,
      source: event?.source ?? 'manual',
      confidence: event?.confidence ?? null,
      x: numericX,
      y: numericY,
    })
  }

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(click) => { if (click.target === click.currentTarget) onClose() }}>
      <section className="event-modal" role="dialog" aria-modal="true" aria-labelledby="editor-title">
        <div className="modal-heading"><div><span className="eyebrow">EVENT ANNOTATION</span><h2 id="editor-title">{event ? 'Edit event' : 'Add manual event'}</h2></div><button className="icon-button close-button" aria-label="Close dialog" onClick={onClose}><Icon name="close" /></button></div>
        <p className="modal-subtitle">Record what an analyst can verify. Source labels are preserved for provenance.</p>
        <form onSubmit={submit}>
          <div className="form-grid">
            <label>Event type<select value={type} onChange={(change) => setType(change.target.value as EventType)}>{eventTypes.map((item) => <option key={item}>{item}</option>)}</select></label>
            <label>Video time <input value={time} onChange={(change) => setTime(change.target.value)} placeholder="mm:ss" /></label>
            <label>Player <input value={player} onChange={(change) => setPlayer(change.target.value)} placeholder="Player number or name" /></label>
            <label>Team<select value={team} onChange={(change) => setTeam(change.target.value as 'Home' | 'Away')}><option>Home</option><option>Away</option></select></label>
            <label className="wide-field">Outcome <input value={outcome} onChange={(change) => setOutcome(change.target.value)} placeholder="e.g. Won possession, Score, Wide" /></label>
            <label>Status<select value={status} onChange={(change) => setStatus(change.target.value as EventStatus)}><option value="needs_review">Needs review</option><option value="confirmed">Confirmed</option></select></label>
            <label>Source <input value={event?.source ?? 'manual'} readOnly /></label>
            <label>Pitch X (0–100) <input type="number" min="0" max="100" value={x} onChange={(change) => setX(change.target.value)} /></label>
            <label>Pitch Y (0–100) <input type="number" min="0" max="100" value={y} onChange={(change) => setY(change.target.value)} /></label>
          </div>
          {error && <p className="form-error" role="alert">{error}</p>}
          <div className="modal-footer"><span><SourceBadge source={event?.source ?? 'manual'} /></span><div><button type="button" className="button button-quiet" onClick={onClose}>Cancel</button><button type="submit" className="button button-primary">Save event</button></div></div>
        </form>
      </section>
    </div>
  )
}

export default App
