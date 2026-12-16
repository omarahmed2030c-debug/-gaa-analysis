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
import { formatSuggestionTime, parseAISuggestions } from './lib/ai-suggestions'

type View = 'match' | 'review' | 'clips' | 'status'

const eventTypes: EventType[] = ['Kickout', 'Shot', 'Turnover', 'Free', 'Break']
const clipDurationSeconds = 45.8

function Icon({ name }: { name: 'mark' | 'grid' | 'check' | 'film' | 'download' | 'plus' | 'pin' | 'play' | 'close' | 'activity' | 'chart' }) {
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
  if (name === 'activity') return <svg {...common}><path d="M3 12h4l3-8 4 16 3-8h4" /></svg>
  if (name === 'chart') return <svg {...common}><path d="M4 19V5m0 14h16" /><path d="M8 15v-3m4 3V7m4 8v-6m4 6V4" /></svg>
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
  const [aiBusy, setAiBusy] = useState(false)
  const videoRef = useRef<HTMLVideoElement>(null)
  const uploadRef = useRef<HTMLInputElement>(null)
  const pendingEventRef = useRef<MatchEvent | null>(null)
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
  const breaks = events.filter((event) => event.type === 'Break').length
  const manualCount = events.filter((event) => event.source === 'manual').length
  const aiCount = events.filter((event) => event.source === 'ai_experimental').length
  const selectedEvent = events.find((event) => event.id === selectedId) ?? events[0]
  const visibleEvents = events.filter((event) => {
    if (filter !== 'all' && event.status !== filter) return false
    if (typeFilter && event.type !== typeFilter) return false
    return true
  })

  useEffect(() => {
    if (view !== 'clips' || !pendingEventRef.current) return
    const video = videoRef.current
    if (!video) return
    const seek = () => seekToEvent(video)
    if (video.readyState >= 1) seek()
    else {
      video.addEventListener('loadedmetadata', seek, { once: true })
      return () => video.removeEventListener('loadedmetadata', seek)
    }
  }, [view, selectedEvent, localVideo])

  function seekToEvent(video: HTMLVideoElement) {
    const event = pendingEventRef.current
    if (!event) return
    pendingEventRef.current = null
    if (!Number.isFinite(video.duration) || event.timeSeconds >= video.duration) {
      setNotice('That timestamp is outside the currently loaded video.')
      return
    }
    video.currentTime = event.timeSeconds
    void video.play().catch(() => {
      if (video.isConnected) setNotice('Playback was blocked. Press play on the video to continue.')
    })
  }

  function updateEvents(updater: (current: MatchEvent[]) => MatchEvent[]): boolean {
    const updated = updater(events)
    setEvents(updated)
    try {
      window.localStorage.setItem('gaa-demo-events-v2', JSON.stringify(updated))
      return true
    } catch {
      setNotice('Could not save changes in this browser. Export your data to keep it.')
      return false
    }
  }

  function chooseEvent(event: MatchEvent) {
    setSelectedId(event.id)
    if (event.source === 'sample') {
      setNotice('Sample timestamps are illustrative and are not linked to match footage.')
      return
    }
    const activeVideoName = localVideo?.name ?? 'gaelic-football-point.mp4'
    const eventVideoName = event.videoName ?? 'gaelic-football-point.mp4'
    if (eventVideoName !== activeVideoName) {
      setNotice(`Load "${eventVideoName}" to seek this event. Its video is not currently selected.`)
      return
    }
    const video = videoRef.current
    pendingEventRef.current = event
    if (!video) {
      setView('clips')
      return
    }
    if (video.readyState >= 1) seekToEvent(video)
    else video.addEventListener('loadedmetadata', () => seekToEvent(video), { once: true })
  }

  function saveEvent(event: MatchEvent) {
    const savedEvent = editing === 'new'
      ? { ...event, videoName: localVideo?.name ?? 'gaelic-football-point.mp4' }
      : event
    const saved = updateEvents((current) => editing === 'new'
      ? [savedEvent, ...current]
      : current.map((item) => item.id === savedEvent.id ? savedEvent : item))
    setSelectedId(savedEvent.id)
    setEditing(null)
    setNotice(saved
      ? (editing === 'new' ? 'Manual event added.' : 'Event updated.')
      : 'Event changed in memory, but could not be saved. Export your data to keep it.')
  }

  function confirmEvent(event: MatchEvent) {
    const saved = updateEvents((current) => current.map((item) => item.id === event.id ? { ...item, status: 'confirmed' } : item))
    setNotice(saved ? 'Event confirmed.' : 'Event confirmed in memory, but could not be saved. Export your data to keep it.')
  }

  function handleUpload(file?: File) {
    if (!file) return
    if (!file.type.startsWith('video/')) {
      setNotice('Choose a video file to preview.')
      return
    }
    setLocalVideo(file)
  }

  async function requestAiSuggestions() {
    if (aiBusy) return
    setAiBusy(true)
    try {
      let video = localVideo
      if (!video) {
        const response = await fetch('/media/gaelic-football-point.mp4')
        if (!response.ok) throw new Error('Could not load the demo video.')
        const blob = await response.blob()
        video = new File([blob], 'gaelic-football-point.mp4', { type: blob.type || 'video/mp4' })
      }

      if (!['video/mp4', 'video/webm'].includes(video.type)) {
        throw new Error('AI suggestions support MP4 and WebM files only.')
      }
      if (video.size > 2_900_000) {
        throw new Error('AI suggestions are limited to videos under 2.9 MB for this demo.')
      }

      const durationSeconds = await getVideoDuration(videoRef.current, !localVideo)
      if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) throw new Error('The selected video duration could not be verified.')
      if (durationSeconds > 60) throw new Error('AI suggestions are limited to videos of 60 seconds or less.')

      const response = await fetch('/api/ai-suggest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          videoBase64: await arrayBufferToBase64(await video.arrayBuffer()),
          mimeType: video.type,
          durationSeconds,
        }),
      })
      let payload: unknown
      try {
        payload = await response.json()
      } catch {
        throw new Error('The AI service returned an unreadable response.')
      }
      if (!response.ok) {
        const message = payload && typeof payload === 'object' && typeof (payload as Record<string, unknown>).error === 'string'
          ? (payload as { error: string }).error
          : `AI suggestions failed (HTTP ${response.status}).`
        throw new Error(message)
      }

      const result = payload as { events?: unknown; usage?: { inputTokens?: unknown; outputTokens?: unknown } }
      const suggestions = parseAISuggestions({ events: result.events }, durationSeconds)
      if (suggestions.length === 0) {
        setNotice('Gemini returned no visible event suggestions. No events were added.')
        return
      }

      const addedEvents: MatchEvent[] = suggestions.map((suggestion) => ({
        id: crypto.randomUUID(),
        type: suggestion.type,
        time: formatSuggestionTime(suggestion.timeSeconds),
        timeSeconds: suggestion.timeSeconds,
        player: 'Unidentified',
        team: 'Unknown',
        outcome: suggestion.outcome,
        status: 'needs_review',
        source: 'ai_experimental',
        confidence: suggestion.confidence,
        x: null,
        y: null,
        videoName: video.name,
      }))
      const saved = updateEvents((current) => [...addedEvents, ...current])
      setSelectedId(addedEvents[0].id)
      setFilter('needs_review')
      setTypeFilter('')
      setView('review')

      const inputTokens = result.usage?.inputTokens
      const outputTokens = result.usage?.outputTokens
      const estimate = typeof inputTokens === 'number' && typeof outputTokens === 'number'
        ? ` Approx. paid-tier model cost: $${((inputTokens * 0.3 + outputTokens * 2.5) / 1_000_000).toFixed(4)}.`
        : ''
      setNotice(saved
        ? `Added ${addedEvents.length} AI experimental suggestion${addedEvents.length === 1 ? '' : 's'} to the review queue. Confidence is uncalibrated.${estimate}`
        : 'AI suggestions are in this browser session but could not be saved. Export your data to keep them.')
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'AI suggestions failed unexpectedly.')
    } finally {
      setAiBusy(false)
    }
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
          <button className={`nav-item ${view === 'status' ? 'active' : ''}`} onClick={() => setView('status')}>
            <Icon name="activity" /><span>Feature status</span>
          </button>
        </nav>

        <div className="sidebar-spacer" />
        <section className="experiment-card">
          <div className="experiment-top"><span className="status-dot" /> EXPERIMENT</div>
          <h3>AI event suggestions</h3>
          <p>Optional short-clip suggestions go to the analyst review queue.</p>
          <span className="experiment-state">Experimental · uncalibrated</span>
        </section>
        <div className="sidebar-foot">
          <span className="avatar">JD</span>
          <div><strong>Demo analyst</strong><small>Local workspace</small></div>
          <span className="more-dots">···</span>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="breadcrumbs"><span>Media library</span><b>/</b><strong>Detroit v Cleveland</strong></div>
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
              <h1>{view === 'review' ? 'Review queue' : view === 'clips' ? 'Clips & events' : view === 'status' ? 'Feature status' : 'Match analysis'}</h1>
              <p className="match-subtitle">Detroit Wolfetones (white) v Cleveland St. Jarlath’s (yellow) <span>·</span> 10 Jul 2009 <span>·</span> 46-second clip</p>
            </div>
            {view !== 'status' && <button className="button button-primary" onClick={() => setEditing('new')}><Icon name="plus" /> Add event</button>}
          </div>

          <div className="data-notice">
            <span className="notice-icon">i</span>
            <p><strong>{aiCount ? `${aiCount} AI experimental result${aiCount === 1 ? '' : 's'} in this browser.` : 'Manually tagged clip.'}</strong> AI confidence is uncalibrated; review every suggestion before use.</p>
            <span className="notice-legend"><i className="legend-manual" /> Manual <i className="legend-ai" /> AI experimental</span>
          </div>

          {view === 'match' && (
            <section className="metrics-grid" aria-label="Clip metrics">
              <Metric label="Manual tags" value={String(manualCount).padStart(2, '0')} detail="In this 46-second clip" accent="mint" />
              <Metric label="Shots" value={String(shots).padStart(2, '0')} detail="Point shown in source clip" accent="blue" />
              <Metric label="Breaks" value={String(breaks).padStart(2, '0')} detail="Player/outcome unassigned" accent="amber" />
              <Metric label="Clip length" value="00:46" detail="Wikimedia Commons video" accent="purple" />
            </section>
          )}

          {view === 'clips' ? (
            <section className="clip-library-layout">
              <div className="panel clip-library-panel">
                <PanelHeading title="Clip events" subtitle={`${events.length} timestamped moments · this clip only`} />
                <div className="clip-list">
                  {events.map((event) => (
                    <button className={`clip-row ${selectedId === event.id ? 'selected' : ''}`} key={event.id} onClick={() => chooseEvent(event)}>
                      <span className={`clip-type-dot type-${event.type.toLowerCase()}`} />
                      <span className="clip-row-main"><strong>{event.type}</strong><small>{teamLabel(event.team)} · {event.player}</small></span>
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
                onAiSuggest={requestAiSuggestions}
                aiBusy={aiBusy}
              />
            </section>
          ) : view === 'match' ? (
            <>
              <section className="analysis-grid">
                <div className="panel pitch-panel">
                  <PanelHeading title="Event map" subtitle="Approximate positions for the tagged moments" action={<span className="coordinate-note"><Icon name="pin" /> Clip-level only</span>} />
                  <PitchMap events={events} selectedId={selectedEvent?.id ?? ''} onSelect={chooseEvent} />
                  <div className="map-footer">
                    <div className="map-legend">
                      {eventTypes.map((type) => <span key={type}><i className={`legend-point point-${type.toLowerCase()}`} />{type}</span>)}
                    </div>
                    <span className="attack-direction">ATTACK <b>→</b></span>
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
                  onAiSuggest={requestAiSuggestions}
                  aiBusy={aiBusy}
                />
              </section>

              <section className="insights-grid">
                <EventBreakdown events={events} />
                <section className="panel queue-panel">
                  <PanelHeading
                    title="Review queue"
                    subtitle={`${reviewCount} event${reviewCount === 1 ? '' : 's'} awaiting analyst review`}
                    action={<button className="text-action" onClick={() => setView('review')}>Open queue <span>→</span></button>}
                  />
                  <div className="queue-list">
                    {events.filter((event) => event.status === 'needs_review').slice(0, 4).map((event) => (
                      <QueueRow key={event.id} event={event} selected={selectedEvent?.id === event.id} onSelect={() => chooseEvent(event)} onEdit={() => setEditing(event)} />
                    ))}
                    {reviewCount === 0 && <div className="empty-state">{aiCount ? 'No events are waiting for review.' : 'No events need review; no AI suggestions have been added.'}</div>}
                  </div>
                </section>
              </section>

              <TimelinePanel events={events} selectedId={selectedEvent?.id ?? ''} onSelect={chooseEvent} />

            </>
          ) : view === 'review' ? (
            <section className="panel full-event-panel">
              <div className="table-heading">
                <PanelHeading title="Events to review" subtitle={`${reviewCount} events awaiting analyst review`} />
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
          ) : (
            <FeatureStatus />
          )}

          {view === 'match' && <section className="panel event-table-panel">
            <div className="table-heading">
              <PanelHeading title="Tagged moments" subtitle={`${visibleEvents.length} entries · manual clip annotations`} />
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

      <nav className="mobile-nav" aria-label="Primary navigation">
        <MobileNavItem active={view === 'match'} icon="grid" label="Match" onClick={() => setView('match')} />
        <MobileNavItem active={view === 'review'} icon="check" label="Review" badge={reviewCount} onClick={() => setView('review')} />
        <MobileNavItem active={view === 'clips'} icon="film" label="Clips" onClick={() => setView('clips')} />
        <MobileNavItem active={view === 'status'} icon="activity" label="Status" onClick={() => setView('status')} />
      </nav>

      {editing && <EventEditor event={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSave={saveEvent} />}
      {notice && <div className="toast" role="status">{notice}</div>}
    </div>
  )
}

function Metric({ label, value, detail, accent }: { label: string; value: string; detail: string; accent: string }) {
  return <article className={`metric-card metric-${accent}`}><div className="metric-label">{label}<span className="metric-dot" /></div><strong>{value}</strong><small>{detail}</small></article>
}

async function getVideoDuration(video: HTMLVideoElement | null, isBundledVideo: boolean): Promise<number> {
  if (!video) {
    if (isBundledVideo) return clipDurationSeconds
    throw new Error('Wait for the selected video to load before requesting AI suggestions.')
  }
  if (Number.isFinite(video.duration)) return video.duration

  return new Promise((resolve, reject) => {
    const cleanup = () => {
      video.removeEventListener('loadedmetadata', onLoaded)
      video.removeEventListener('error', onError)
      window.clearTimeout(timeout)
    }
    const onLoaded = () => {
      cleanup()
      resolve(video.duration)
    }
    const onError = () => {
      cleanup()
      reject(new Error('The selected video metadata could not be loaded.'))
    }
    const timeout = window.setTimeout(() => {
      cleanup()
      reject(new Error('Timed out while reading the video duration.'))
    }, 10_000)
    video.addEventListener('loadedmetadata', onLoaded, { once: true })
    video.addEventListener('error', onError, { once: true })
  })
}

async function arrayBufferToBase64(buffer: ArrayBuffer): Promise<string> {
  const bytes = new Uint8Array(buffer)
  const chunkSize = 0x6000
  const chunks: string[] = []
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    chunks.push(btoa(String.fromCharCode(...bytes.subarray(offset, offset + chunkSize))))
  }
  return chunks.join('')
}

function teamLabel(team: MatchEvent['team']) {
  if (team === 'Home') return 'Detroit'
  if (team === 'Away') return 'Cleveland'
  return 'Unassigned'
}

function MobileNavItem({ active, icon, label, badge, onClick }: { active: boolean; icon: 'grid' | 'check' | 'film' | 'activity'; label: string; badge?: number; onClick: () => void }) {
  return (
    <button className={`mobile-nav-item ${active ? 'active' : ''}`} onClick={onClick} aria-current={active ? 'page' : undefined}>
      <span className="mobile-nav-icon"><Icon name={icon} />{badge ? <i>{badge}</i> : null}</span>
      <span>{label}</span>
    </button>
  )
}

function PanelHeading({ title, subtitle, action }: { title: string; subtitle: string; action?: ReactNode }) {
  return <div className="panel-heading"><div><h2>{title}</h2><p>{subtitle}</p></div>{action}</div>
}

function EventBreakdown({ events }: { events: MatchEvent[] }) {
  const counts = eventTypes.map((type) => ({ type, count: events.filter((event) => event.type === type).length }))
  const peak = Math.max(1, ...counts.map(({ count }) => count))

  return (
    <section className="panel breakdown-panel">
      <PanelHeading title="Event mix" subtitle="Visible events in this clip" action={<span className="chart-total">{events.length} tags</span>} />
      <div className="bar-chart">
        {counts.map(({ type, count }) => (
          <div className="bar-row" key={type}>
            <span className="bar-label">{type}</span>
            <span className="bar-track"><i className={`bar-fill fill-${type.toLowerCase()}`} style={{ width: `${count === 0 ? 0 : Math.max(10, (count / peak) * 100)}%` }} /></span>
            <strong>{count}</strong>
          </div>
        ))}
      </div>
      <p className="chart-footnote">These counts describe the selected 46-second highlight, not a full match.</p>
    </section>
  )
}

function TimelinePanel({ events, selectedId, onSelect }: { events: MatchEvent[]; selectedId: string; onSelect: (event: MatchEvent) => void }) {
  return (
    <section className="panel timeline-panel">
      <PanelHeading title="Clip timeline" subtitle="Select an event marker to jump to that moment" action={<span className="clip-length">00:46</span>} />
      <div className="timeline-track" role="group" aria-label="Clip event timeline">
        <div className="timeline-rail" />
        {events.map((event) => (
          <button
            className={`timeline-marker type-${event.type.toLowerCase()} ${selectedId === event.id ? 'selected' : ''}`}
            key={event.id}
            style={{ left: `${Math.min(98, (event.timeSeconds / clipDurationSeconds) * 100)}%` }}
            onClick={() => onSelect(event)}
            aria-label={`Play ${event.type} at ${event.time}`}
            title={`${event.type} · ${event.time}`}
          />
        ))}
      </div>
      <div className="timeline-scale"><span>00:00</span><span>00:15</span><span>00:30</span><span>00:46</span></div>
      <div className="timeline-events">
        {events.map((event) => (
          <button className={`timeline-event ${selectedId === event.id ? 'selected' : ''}`} key={event.id} onClick={() => onSelect(event)}>
            <i className={`type-${event.type.toLowerCase()}`} /><span>{event.type}</span><strong>{event.time}</strong>
          </button>
        ))}
      </div>
    </section>
  )
}

function FeatureStatus() {
  const groups = [
    {
      status: 'Working',
      description: 'Available in this demo now',
      items: [
        ['Video playback', 'A Commons-licensed clip loads by default; local preview is also available.'],
        ['Manual event review', 'Edit and confirm timestamps, type, team, outcome, and approximate location.'],
        ['Jump-to-event', 'Selecting a tag seeks and plays the matching clip timestamp.'],
        ['Exports', 'Download the current event list as CSV or JSON.'],
      ],
    },
    {
      status: 'Experimental',
      description: 'Useful for demonstration, not calibrated for analysis',
      items: [
        ['AI Suggest', 'Run a short MP4/WebM through Gemini and place returned candidates in the review queue. Rate-limit and API key setup required.'],
        ['AI confidence', 'Model-reported scores are not calibrated accuracy probabilities; every result needs analyst review.'],
        ['Pitch map positions', 'Hand-entered approximate coordinates; no camera calibration or tracking.'],
        ['Short-clip summaries', 'Counts describe this highlight only and should not be read as match statistics.'],
      ],
    },
    {
      status: 'Planned',
      description: 'Not implemented or tested against match footage',
      items: [
        ['Reliable event detection', 'This experimental model call is not a validated detector; no accuracy claim has been tested.'],
        ['Player identification', 'No automatic player tracking or jersey recognition is active.'],
        ['Pitch coordinates, clips, and seasons', 'No camera calibration, automated clip extraction, or multi-match analytics is active.'],
      ],
    },
  ]

  return (
    <section className="status-page">
      <div className="status-intro">
        <span className="status-intro-mark"><Icon name="activity" /></span>
        <div><h2>Honest status, no hidden automation</h2><p>AI suggestions are opt-in and remain unverified until an analyst reviews them.</p></div>
      </div>
      <div className="status-grid">
        {groups.map((group) => (
          <article className={`panel status-card status-card-${group.status.toLowerCase()}`} key={group.status}>
            <div className="status-card-heading"><span className="status-pip" /><div><h3>{group.status}</h3><p>{group.description}</p></div></div>
            <div className="status-items">
              {group.items.map(([title, detail]) => <div className="status-item" key={title}><strong>{title}</strong><p>{detail}</p></div>)}
            </div>
          </article>
        ))}
      </div>
      <p className="status-footnote">Automation will be promoted from Planned only after testing on representative, permission-cleared footage.</p>
    </section>
  )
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
          if (event.x === null || event.y === null) return null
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
              <td><span className={`team-pill team-${event.team.toLowerCase()}`}>{teamLabel(event.team)}</span></td>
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

function VideoPanel({ event, objectUrl, localVideo, videoRef, uploadRef, onUpload, onClear, onAiSuggest, aiBusy }: {
  event?: MatchEvent
  objectUrl: string
  localVideo: File | null
  videoRef: RefObject<HTMLVideoElement | null>
  uploadRef: RefObject<HTMLInputElement | null>
  onUpload: (file?: File) => void
  onClear: () => void
  onAiSuggest: () => void
  aiBusy: boolean
}) {
  return (
    <div className="panel video-panel">
      <PanelHeading title="Match footage" subtitle={event ? `${event.type} · ${event.time}` : 'Detroit v Cleveland · 10 Jul 2009'} action={localVideo ? <button className="text-action" onClick={onClear}>Use demo clip</button> : undefined} />
      <video ref={videoRef} className="video-player" src={objectUrl || '/media/gaelic-football-point.mp4'} controls playsInline preload="metadata" poster="/media/gaelic-football-point-poster.jpg" />
      {!localVideo && <div className="video-credit">
        <span className="save-dot" />
        <span>Video: Michael Barera · <a href="https://commons.wikimedia.org/wiki/File:Detroit_Wolfetones_v._Cleveland_St._Jarlath%27s_video.ogv" target="_blank" rel="noreferrer">Wikimedia Commons</a> · <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noreferrer">CC BY-SA 4.0</a></span>
      </div>}
      {localVideo
        ? <div className="local-video-note">{localVideo.name} · preview stays in this browser; AI Suggest sends it to Google Gemini</div>
        : <div className="video-actions"><button className="text-action" onClick={() => uploadRef.current?.click()}>Preview another local video</button><input ref={uploadRef} className="visually-hidden" type="file" accept="video/*" onChange={(change) => onUpload(change.target.files?.[0])} /></div>}
      <div className="ai-suggest-row">
        <button className="button button-secondary" onClick={onAiSuggest} disabled={aiBusy} aria-busy={aiBusy}>
          <Icon name="activity" />{aiBusy ? 'Analyzing…' : 'AI Suggest'} <span className="ai-label">Experimental</span>
        </button>
        <p>Opt-in upload to Google Gemini · only send permitted footage; free-tier data may improve Google products · 60 sec / 2.9 MB max</p>
      </div>
      {event && <div className="selected-event-detail"><span className={`clip-type-dot type-${event.type.toLowerCase()}`} /><div><strong>{event.type}</strong><small>{event.outcome} · {event.player}</small></div><SourceBadge source={event.source} /></div>}
    </div>
  )
}

function EventEditor({ event, onClose, onSave }: { event: MatchEvent | null; onClose: () => void; onSave: (event: MatchEvent) => void }) {
  const [type, setType] = useState<EventType>(event?.type ?? 'Kickout')
  const [time, setTime] = useState(event?.time ?? '00:00')
  const [player, setPlayer] = useState(event?.player ?? '')
  const [team, setTeam] = useState<'Home' | 'Away' | 'Unknown'>(event?.team ?? 'Home')
  const [outcome, setOutcome] = useState(event?.outcome ?? '')
  const [status, setStatus] = useState<EventStatus>(event?.status ?? 'needs_review')
  const [x, setX] = useState(event ? (event.x === null ? '' : String(event.x)) : '50')
  const [y, setY] = useState(event ? (event.y === null ? '' : String(event.y)) : '50')
  const [error, setError] = useState('')

  function submit(formEvent: FormEvent<HTMLFormElement>) {
    formEvent.preventDefault()
    const seconds = formatEventTime(time)
    const numericX = x.trim() ? Number(x) : null
    const numericY = y.trim() ? Number(y) : null
    if (seconds === null || !player.trim() || !outcome.trim()
      || (numericX !== null && (!Number.isFinite(numericX) || numericX < 0 || numericX > 100))
      || (numericY !== null && (!Number.isFinite(numericY) || numericY < 0 || numericY > 100))) {
      setError('Enter a valid mm:ss time, player, outcome, and optional pitch coordinates between 0 and 100.')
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
      videoName: event?.videoName,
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
            <label>Team<select value={team} onChange={(change) => setTeam(change.target.value as 'Home' | 'Away' | 'Unknown')}><option value="Home">Detroit (white)</option><option value="Away">Cleveland (yellow)</option><option value="Unknown">Unassigned</option></select></label>
            <label className="wide-field">Outcome <input value={outcome} onChange={(change) => setOutcome(change.target.value)} placeholder="e.g. Won possession, Score, Wide" /></label>
            <label>Status<select value={status} onChange={(change) => setStatus(change.target.value as EventStatus)}><option value="needs_review">Needs review</option><option value="confirmed">Confirmed</option></select></label>
            <label>Source <input value={event?.source ?? 'manual'} readOnly /></label>
            <label>Pitch X (0–100, optional) <input type="number" min="0" max="100" value={x} onChange={(change) => setX(change.target.value)} /></label>
            <label>Pitch Y (0–100, optional) <input type="number" min="0" max="100" value={y} onChange={(change) => setY(change.target.value)} /></label>
          </div>
          {error && <p className="form-error" role="alert">{error}</p>}
          <div className="modal-footer"><span><SourceBadge source={event?.source ?? 'manual'} /></span><div><button type="button" className="button button-quiet" onClick={onClose}>Cancel</button><button type="submit" className="button button-primary">Save event</button></div></div>
        </form>
      </section>
    </div>
  )
}

export default App
