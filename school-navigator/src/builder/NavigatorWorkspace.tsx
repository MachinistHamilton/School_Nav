import { lazy, Suspense, useEffect, useState } from 'react'
import { MapLibraryDialog } from '../components/MapLibraryDialog'
import { useSchoolLibrary } from '../state/useSchoolLibrary'
import type { School } from '../types/school'
import { AdminBuilder } from './AdminBuilder'
import { builderProblem, createBlankMap } from './manualMap'
import { MapCanvas } from './MapCanvas'
import { RoutePanel } from './RoutePanel'
import { findRoute } from './routing'
import '../App.css'
import './NavigatorWorkspace.css'

const LegacyApp = lazy(() => import('../App'))

export default function NavigatorWorkspace() {
  const library = useSchoolLibrary()
  const [mode, setMode] = useState<'navigate' | 'admin' | 'legacy'>('navigate')
  const [draft, setDraft] = useState<School | null>(null)
  const [savedKey, setSavedKey] = useState('')
  const [editSession, setEditSession] = useState(0)
  const [mapsOpen, setMapsOpen] = useState(false)
  const [notice, setNotice] = useState('')
  const dirty = draft !== null && JSON.stringify(draft) !== savedKey

  useEffect(() => {
    if (!dirty) return
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = '' }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  function beginEdit(school: School, saved: boolean) {
    if (dirty && !window.confirm('Discard unsaved map edits?')) return
    setDraft(structuredClone(school))
    setSavedKey(saved ? JSON.stringify(school) : '')
    setEditSession((value) => value + 1)
    setMode('admin')
    setNotice('')
  }

  async function save(navigate: boolean) {
    if (!draft) return
    const overwrite = library.maps.some((map) => map.id === draft.id)
    if (overwrite && dirty && !window.confirm('Replace this saved map? User mode will use the new version.')) return
    if (await library.saveSchool(draft, overwrite)) {
      setSavedKey(JSON.stringify(draft))
      setNotice('Map saved in this browser. Export a JSON backup from Saved maps to keep a separate copy.')
      if (navigate) setMode('navigate')
    }
  }

  if (mode === 'legacy') return (
    <>
      <div className="legacy-return"><button type="button" onClick={() => { library.retry(); setMode('navigate') }}>Back to navigation and builder</button>
        <span>Legacy 3D viewer and upload experiments</span></div>
      <Suspense fallback={<p role="status">Loading legacy tools...</p>}><LegacyApp /></Suspense>
    </>
  )

  return (
    <div className="navigator-workspace">
      <header className="navigator-header">
        <div className="navigator-brand"><span className="navigator-logo" aria-hidden="true">N</span>
          <div><h1>School Navigator</h1><p>{mode === 'admin' ? 'Build a map people can use' : 'Find your way, one step at a time'}</p></div>
        </div>
        <nav aria-label="Workspace mode">
          <button type="button" aria-pressed={mode === 'navigate'} disabled={library.busy} onClick={() => setMode('navigate')}>User navigation</button>
          <button type="button" aria-pressed={mode === 'admin'} disabled={library.busy} onClick={() => setMode('admin')}>Admin builder</button>
        </nav>
      </header>
      {library.storageMessage && <p role="alert" className="workspace-message builder-error">{library.storageMessage}
        <button type="button" disabled={library.busy} onClick={library.retry}>Retry storage</button></p>}
      {notice && <p role="status" className="workspace-message builder-success">{notice}</p>}
      {mode === 'admin' ? <>
        <div className="admin-library-bar">
          <div className="builder-actions">
            <button type="button" className="primary" disabled={library.busy || library.status === 'loading'}
              onClick={() => beginEdit(createBlankMap(), false)}>New blank map</button>
            <button type="button" disabled={library.busy} onClick={() => setMapsOpen(true)}>Saved maps</button>
            <button type="button" disabled={!library.school || library.busy || Boolean(library.school && builderProblem(library.school))}
              onClick={() => { if (library.school) beginEdit(library.school, true) }}>Edit saved map</button>
          </div>
          <button type="button" disabled={library.busy} onClick={() => {
            if (dirty && !window.confirm('Discard unsaved map edits and open the legacy experiments?')) return
            setDraft(null)
            setSavedKey('')
            setMode('legacy')
          }}>Legacy tools</button>
        </div>
        <p className="admin-scope">Local proof of concept: one building, one floor. Admin mode is a workspace, not an authenticated account.
          {library.school && <> Selected saved map: <strong>{library.school.name}</strong>.</>}</p>
        {draft ? <AdminBuilder key={editSession} school={draft} onChange={(next) => { if (!library.busy) { setDraft(next); setNotice('') } }}
          onSave={(navigate) => void save(navigate)} dirty={dirty} busy={library.busy} /> :
          <section className="builder-welcome">
            <p className="eyebrow">No upload required</p>
            <h2>Start with a simple floor.</h2>
            <p>Draw a corridor and a few rooms. Add doors, connect the route points, then test a journey before saving.</p>
            {library.school && builderProblem(library.school) && <p className="builder-note">{builderProblem(library.school)}</p>}
            <button type="button" className="primary" disabled={library.status === 'loading'}
              onClick={() => beginEdit(createBlankMap(), false)}>Create your first map</button>
          </section>}
      </> : <>
        <div className="user-map-bar">
          <label>School map<select aria-label="School map" value={library.school?.id ?? ''} disabled={library.busy || !library.maps.length}
            onChange={(event) => { setNotice(''); void library.openMap(event.target.value) }}>
            {!library.maps.length && <option value="">{library.status === 'loading' ? 'Loading maps...' : 'No saved maps'}</option>}
            {library.maps.map((map) => <option key={map.id} value={map.id}>{map.name}</option>)}
          </select></label>
          <span>Using the saved version{dirty ? ' - admin edits are not saved yet' : ''}</span>
        </div>
        {library.status === 'loading' ? <p role="status" className="builder-welcome">Loading saved maps...</p> :
          library.school && !builderProblem(library.school) ?
            <StudentNavigator key={`${library.school.id}-${library.activeUpdatedAt}`} school={library.school} /> :
            <section className="builder-welcome"><h2>No single-floor navigation map selected</h2>
              <p>{library.school ? builderProblem(library.school) : 'Create and save a map in Admin builder to start navigating.'}</p>
              <button type="button" className="primary" onClick={() => setMode('admin')}>Open admin builder</button>
            </section>}
      </>}
      {mapsOpen && <MapLibraryDialog library={library} onClose={() => setMapsOpen(false)} />}
    </div>
  )
}

function StudentNavigator({ school }: { school: School }) {
  const [start, setStart] = useState('')
  const [destination, setDestination] = useState('')
  const route = findRoute(school, start, destination)
  const selected = school.navigation.nodes.find((node) => node.id === destination)
  return <div className="builder-layout student-layout">
    <aside className="builder-side"><RoutePanel school={school} start={start} destination={destination} onStart={setStart} onDestination={setDestination} /></aside>
    <main className="builder-map-panel">
      <div className="builder-map-heading"><strong>{school.name}</strong><span>{school.buildings[0].floors[0].name}</span></div>
      <MapCanvas school={school} route={route.status === 'found' ? route.nodes : undefined} destinationId={selected?.refId}
        onFeature={(feature) => {
          const node = school.navigation.nodes.find((item) => item.refId === feature.id && (item.kind === 'room' || item.kind === 'entrance'))
          if (node) setDestination(node.id)
        }} />
      <div className="builder-map-footer"><span>Tap a room or choose a destination from the list.</span><span>Green marker: route start. Blue line: route.</span></div>
    </main>
  </div>
}
