import { useEffect, useState } from 'react'
import OverBody from '../../components/OverBody'
import { ADD_TYPES, addPreset } from '../../lib/todayBloom'
import { useSheet } from './useSheet'
import styles from './AddSheet.module.css'

/* "add to your scroll" (bloom, from the add chooser): four big tiles (image,
   words, link, sound), and one tap goes straight into that capture. Nothing
   is tagged or saved here: the tags (on today, a need, your tag) come after,
   on the capture itself.
   Image asks one thing first, in a small second sheet: take a photo, or
   choose one from the photos (where screenshots are too).

   A bottom sheet over a dim on a phone (closes by "close", the dim, a swipe
   down or Escape); a centred panel on a desktop.
     onAdd  ({ kind, onToday, needId, source? }) => void */
// the image tile's glyph: a frame, a hill, a sun
function ImageGlyph() {
  return (
    <svg className={styles.glyphSvg} width="30" height="30" viewBox="0 0 30 30" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" focusable="false">
      <rect x="3" y="3" width="24" height="24" />
      <path d="M3 22l8-8 6 6 4-4 6 6" />
      <circle cx="20.5" cy="9.5" r="2" fill="currentColor" stroke="none" />
    </svg>
  )
}

export default function AddSheet({ onClose, onAdd, desk = false }) {
  const [step, setStep] = useState(null) // the second sheet: 'image' (camera or photos) | 'sound' (record or a file)
  const image = step != null
  // focus in on open, back to what opened it on close; Escape steps back
  // from the second sheet, then closes; a swipe down on the top closes it
  const { headRef, drag, pull } = useSheet({ onClose, onEscape: () => (image ? setStep(null) : onClose()), desk })

  useEffect(() => { headRef.current?.focus({ preventScroll: true }) }, [step, headRef])
  // recording needs a microphone the browser will hand over
  const canRecord = typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia
  const go = (type, source) => { const p = addPreset({ type, source }); if (p) onAdd(p) }

  return (
    <OverBody>
    <div className={`${styles.layer} ${desk ? styles.layerDesk : ''}`}>
      <div className={styles.dim} onClick={onClose} aria-hidden="true" />
      <div
        className={`${styles.sheet} ${desk ? styles.sheetDesk : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-sheet-title"
        style={drag ? { transform: `translateY(${drag}px)`, transition: 'none' } : undefined}
      >
        <div className={styles.pull} {...pull}>
          {!desk && <span className={styles.grab} aria-hidden="true" />}
          <div className={styles.head}>
            <h2 id="add-sheet-title" ref={headRef} tabIndex={-1} className={styles.title}>{step || 'add to your scroll'}</h2>
            {image
              ? <button type="button" className={styles.close} onClick={() => setStep(null)}>← back</button>
              : <button type="button" className={styles.close} onClick={onClose}>close</button>}
          </div>
        </div>

        {step === 'sound' ? (
          <div className={styles.sources} role="group" aria-label="where the sound comes from">
            {canRecord && (
              <button type="button" className={styles.source} onClick={() => go('sound', 'record')}>
                <span className={styles.sourceName}>record</span>
                <span className={styles.typeLine}>up to 30 seconds</span>
              </button>
            )}
            <button type="button" className={styles.source} onClick={() => go('sound', 'file')}>
              <span className={styles.sourceName}>choose a file</span>
              <span className={styles.typeLine}>mp3 · m4a · wav</span>
            </button>
          </div>
        ) : image ? (
          <div className={styles.sources} role="group" aria-label="where the image comes from">
            <button type="button" className={styles.source} onClick={() => go('image', 'camera')}>
              <span className={styles.sourceName}>take a photo</span>
              <span className={styles.typeLine}>the camera</span>
            </button>
            <button type="button" className={styles.source} onClick={() => go('image', 'library')}>
              <span className={styles.sourceName}>choose from photos</span>
              <span className={styles.typeLine}>photos and screenshots</span>
            </button>
          </div>
        ) : (
          <div className={styles.types} role="group" aria-label="what to add">
            {ADD_TYPES.map(t => (
              <button
                key={t.type}
                type="button"
                className={styles.type}
                aria-haspopup={t.type === 'image' || t.type === 'sound' ? 'true' : undefined}
                onClick={() => (t.type === 'image' || t.type === 'sound' ? setStep(t.type) : go(t.type))}
              >
                <span className={`${styles.glyph} ${t.type === 'words' ? styles.glyphWords : ''}`} aria-hidden="true">{t.glyph === 'svg:image' ? <ImageGlyph /> : t.glyph}</span>
                <span className={styles.typeText}>
                  <span className={styles.typeName}>{t.label}</span>
                  <span className={styles.typeLine}>{t.line}</span>
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
    </OverBody>
  )
}
