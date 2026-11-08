import { useState } from 'react'
import { useCloseOnBack } from '../hooks/useCloseOnBack'
import type { ModelStoreState } from '../hooks/useModelStore'
import type { CatalogModel } from '../lib/inference'

const GB = 1024 ** 3
const MB = 1024 ** 2

function size(bytes: number): string {
  return bytes >= GB ? `${(bytes / GB).toFixed(1)} GB` : `${Math.round(bytes / MB)} MB`
}

/**
 * The on-device model list: download, cancel, resume, use and delete.
 * State lives in useModelStore so downloads survive closing this panel.
 */
export function ModelManager({
  store,
  currentModel,
  onUse,
  onClose,
}: {
  store: ModelStoreState
  currentModel: string
  onUse: (id: string) => void
  onClose: () => void
}) {
  useCloseOnBack(onClose)
  const { catalog } = store
  const installed = catalog?.models.some((m) => m.state === 'downloaded') ?? false

  return (
    <>
      <div className="sheet-scrim" onClick={onClose} />
      <section className="sheet" role="dialog" aria-label="Models">
        <header className="sheet-head">
          <h2>Models</h2>
          <button className="btn ghost" onClick={onClose}>
            Done
          </button>
        </header>

        {!installed && (
          <p className="sheet-intro">
            Plumpen runs the AI on this device, so it needs a model downloaded
            first. This is a one-time download; after that it works offline.
          </p>
        )}

        {catalog && (
          <p className="device-line">
            {catalog.totalRamBytes !== null && <>This device: {size(catalog.totalRamBytes)} memory</>}
            {catalog.totalRamBytes !== null && catalog.freeDiskBytes !== null && ' · '}
            {catalog.freeDiskBytes !== null && <>{size(catalog.freeDiskBytes)} free</>}
          </p>
        )}

        {store.error && (
          <div className="error-box sheet-error" onClick={store.clearError}>
            {store.error}
          </div>
        )}

        <ul className="model-rows">
          {catalog?.models.map((m) => (
            <ModelRow
              key={m.id}
              model={m}
              live={store.progress[m.id]}
              inUse={m.id === currentModel}
              onDownload={() => store.download(m.id)}
              onCancel={() => store.cancel(m.id)}
              onDelete={() => store.remove(m.id)}
              onUse={() => onUse(m.id)}
            />
          ))}
          {!catalog && <li className="model-row dim">Loading…</li>}
        </ul>
      </section>
    </>
  )
}

function ModelRow({
  model: m,
  live,
  inUse,
  onDownload,
  onCancel,
  onDelete,
  onUse,
}: {
  model: CatalogModel
  /** Live byte count while this app is driving the download. */
  live: number | undefined
  inUse: boolean
  onDownload: () => void
  onCancel: () => void
  onDelete: () => void
  onUse: () => void
}) {
  // Delete is two taps; a native confirm() isn't reliable in Android WebViews.
  const [confirming, setConfirming] = useState(false)
  const downloading = m.state === 'downloading' || live !== undefined
  const done = live ?? m.downloadedBytes
  const pct = Math.min(100, Math.floor((done / m.sizeBytes) * 100))

  return (
    <li className={`model-row ${inUse ? 'in-use' : ''}`}>
      <div className="model-info">
        <div className="model-name">
          {m.name} <span className="model-size">{size(m.sizeBytes)}</span>
          {inUse && <span className="model-tag">in use</span>}
        </div>
        <div className="model-note">{m.note}</div>
        {m.fitsMemory === false && m.state !== 'downloaded' && (
          <div className="model-warn">
            Needs about {m.minRamGb} GB of memory; it may not run on this device.
          </div>
        )}
        {downloading && (
          <div className="progress" aria-label={`${pct}% downloaded`}>
            <div className="progress-bar" style={{ width: `${pct}%` }} />
            <span className="progress-text">
              {size(done)} of {size(m.sizeBytes)} · {pct}%
            </span>
          </div>
        )}
      </div>

      <div className="model-actions">
        {downloading ? (
          <button className="btn ghost" onClick={onCancel}>
            Cancel
          </button>
        ) : m.state === 'downloaded' ? (
          <>
            {!inUse && (
              <button className="btn ghost" onClick={onUse}>
                Use
              </button>
            )}
            <DeleteButton confirming={confirming} setConfirming={setConfirming} onDelete={onDelete} />
          </>
        ) : m.state === 'partial' ? (
          <>
            <button className="btn" onClick={onDownload}>
              Resume ({Math.floor((m.downloadedBytes / m.sizeBytes) * 100)}%)
            </button>
            <DeleteButton confirming={confirming} setConfirming={setConfirming} onDelete={onDelete} />
          </>
        ) : (
          <button className="btn" onClick={onDownload}>
            Download
          </button>
        )}
      </div>
    </li>
  )
}

function DeleteButton({
  confirming,
  setConfirming,
  onDelete,
}: {
  confirming: boolean
  setConfirming: (v: boolean) => void
  onDelete: () => void
}) {
  return confirming ? (
    <button
      className="btn danger"
      onClick={() => {
        setConfirming(false)
        onDelete()
      }}
      onBlur={() => setConfirming(false)}
      autoFocus
    >
      Tap to confirm
    </button>
  ) : (
    <button className="btn ghost" onClick={() => setConfirming(true)}>
      Delete
    </button>
  )
}
