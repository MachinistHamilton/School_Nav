import { useRef, useState, type ChangeEvent } from 'react'
import { downloadTextFile } from '../persistence/importExport'
import type { SchoolLibraryController } from '../state/useSchoolLibrary'

interface MapLibraryDialogProps {
  library: SchoolLibraryController
  onClose: () => void
}

export function MapLibraryDialog({ library, onClose }: MapLibraryDialogProps) {
  const fileInput = useRef<HTMLInputElement>(null)
  const [deleteId, setDeleteId] = useState<string | null>(null)

  async function onFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    await library.importJson(await file.text())
  }

  async function onExport(id: string) {
    const exported = await library.exportMap(id)
    if (exported) downloadTextFile(exported.filename, exported.contents)
  }

  return (
    <div className="map-dialog-backdrop" role="presentation" onClick={onClose}>
      <section
        className="map-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="map-library-title"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="map-dialog-header">
          <div>
            <p className="eyebrow">Local maps</p>
            <h2 id="map-library-title">Saved schools</h2>
          </div>
          <button type="button" onClick={onClose}>Close</button>
        </header>

        {library.storageMessage && <p className="map-dialog-error" role="alert">{library.storageMessage}</p>}
        {library.importIssues.length > 0 && (
          <ul className="map-dialog-issues">
            {library.importIssues.map((issue) => <li key={issue}>{issue}</li>)}
          </ul>
        )}

        {library.pendingOverwrite && (
          <div className="map-dialog-confirm" role="alert">
            <p>
              <strong>{library.pendingOverwrite.name}</strong> is already saved. Replace it with the imported file?
            </p>
            <div className="map-dialog-actions">
              <button type="button" onClick={() => void library.confirmOverwrite()} disabled={library.busy}>Replace saved map</button>
              <button type="button" onClick={library.cancelOverwrite} disabled={library.busy}>Keep existing</button>
            </div>
          </div>
        )}

        {library.maps.length === 0 ? (
          <p className="empty-copy">
            {library.usingSessionDemo
              ? 'Saved maps are unavailable, so the demo is open for this session only.'
              : 'No schools are saved in this browser yet.'}
          </p>
        ) : (
          <ul className="map-list">
            {library.maps.map((map) => (
              <li key={map.id} className={library.school?.id === map.id ? 'active' : undefined}>
                <button type="button" onClick={() => void library.openMap(map.id)} disabled={library.busy}>
                  <strong>{map.name}</strong>
                  <span>Updated {new Date(map.updatedAt).toLocaleString()}</span>
                </button>
                <div className="map-dialog-actions">
                  <button type="button" onClick={() => void onExport(map.id)} disabled={library.busy}>Export</button>
                  {deleteId === map.id ? (
                    <button type="button" className="danger" onClick={() => void library.deleteMap(map.id).then(() => setDeleteId(null))} disabled={library.busy}>
                      Confirm delete
                    </button>
                  ) : (
                    <button type="button" onClick={() => setDeleteId(map.id)} disabled={library.busy}>Delete</button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}

        <footer className="map-dialog-footer">
          <button type="button" onClick={() => fileInput.current?.click()} disabled={library.busy || library.usingSessionDemo}>
            Import JSON
          </button>
          {library.usingSessionDemo && library.school && (
            <button type="button" onClick={() => void onExport(library.school!.id)}>Export demo</button>
          )}
          <input ref={fileInput} type="file" accept="application/json,.json" hidden onChange={(event) => void onFile(event)} />
        </footer>
      </section>
    </div>
  )
}
