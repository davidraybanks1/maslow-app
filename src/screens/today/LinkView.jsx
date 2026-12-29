import { useEffect, useRef, useState } from 'react'
import { linkFace } from '../../lib/todayBloom'
import { scrollChanges, applyChanges } from '../../lib/scroll'
import { updateScrollItem } from '../../lib/store'
import { failedWords } from '../../lib/sync'
import { QUOTED_MAX, normalizeUrl } from '../../lib/capture'
import { openPage, COULD_NOT_OPEN } from '../../lib/native'
import styles from './LinkView.module.css'

export const ADD_WORDS = '+ words from it'
export const ADD_WORDS_HINT = 'paste a line or two you want to keep.'
const COULD_NOT_KEEP = 'couldn’t keep that. try again.'

// the leading words' size by how many there are (as the opened card's own)
function step(text) {
  const n = String(text || '').trim().length
  if (n <= 60) return 'xl'
  if (n <= 130) return 'l'
  if (n <= 240) return 'm'
  if (n <= 480) return 's'
  return 'xs'
}

/* A link, opened (phase 47): the one view wherever a link opens (the
   full-screen card, a card opened in place on a desktop wall, the older
   sheet). With words kept from the page: the words large in quote marks, a
   rule, its title, its site. With none: the title large (the site, when
   there is no title either), the site, and, where the card can be changed
   now (canAdd), a quiet box "+ words from it" that opens a field in place
   with "keep" and "cancel". Then the person's own words. The whole address
   is not shown here: it is in "edit". Nothing is put in the field for the
   person, and what they type stays until they keep or cancel it.
     row        the link's row
     canAdd     the box is offered
     onAdding   (bool) => void: the field is open (the card then ignores a
                stray tap, so nothing typed is lost)
     small      set a size down (in place, and in the sheet) */
export default function LinkView({ row, canAdd = false, onAdding, small = false }) {
  const face = linkFace(row)
  const [adding, setAdding] = useState(false)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const area = useRef(null)
  const told = useRef(onAdding)
  told.current = onAdding
  useEffect(() => { told.current?.(adding); if (adding) area.current?.focus({ preventScroll: true }) }, [adding])
  // words arrived (kept here, or in "edit"): the field has nothing left to do
  useEffect(() => { if (face.words) setAdding(false) }, [face.words])

  const cancel = () => { setAdding(false); setText(''); setError(null) }
  async function keep() {
    if (busy) return
    const changes = scrollChanges(row, { quotedText: text })
    if (!Object.keys(changes).length) { cancel(); return }
    setBusy(true); setError(null)
    const { error: e } = await updateScrollItem(row.id, changes)
    setBusy(false)
    // (what was typed stays in the field)
    if (e) { setError(failedWords(e, COULD_NOT_KEEP)); return }
    window.dispatchEvent(new CustomEvent('maslow:entry-updated', { detail: { entry: applyChanges(row, changes) } }))
    cancel()
  }
  const lead = face.words || face.title || face.site
  const size = styles[`type_${step(lead)}`]
  return (
    <div className={`${styles.view} ${small ? styles.small : ''}`} data-link-open={face.words ? 'words' : 'no-words'}>
      {face.words ? (
        <>
          <p className={`${styles.words} ${size}`} data-link-open-words="">“{face.words}”</p>
          <hr className={styles.rule} />
          {face.title && <p className={styles.title} data-link-open-title="">{face.title}</p>}
          {face.site && <p className={styles.site} data-link-open-site="">{face.site}</p>}
        </>
      ) : (
        <>
          {lead && <p className={`${styles.words} ${size}`} data-link-open-title="">{lead}</p>}
          {face.title && face.site && <p className={styles.site} data-link-open-site="">{face.site}</p>}
          {canAdd && !adding && (
            <button type="button" className={styles.box} onClick={() => setAdding(true)} data-add-words="">
              <span className={styles.boxHead}>{ADD_WORDS}</span>
              <span className={styles.boxHint}>{ADD_WORDS_HINT}</span>
            </button>
          )}
          {canAdd && adding && (
            <div className={styles.add} onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); cancel() } }}>
              <label className={styles.addLabel} htmlFor={`link-add-${row.id}`}>words from it</label>
              <textarea
                ref={area}
                id={`link-add-${row.id}`}
                className={styles.area}
                value={text}
                maxLength={QUOTED_MAX}
                rows={4}
                onChange={e => setText(e.target.value)}
              />
              {error && <p className={styles.said} role="alert">{error}</p>}
              <div className={styles.addRow}>
                <button type="button" className={styles.keep} onClick={keep} disabled={busy || !text.trim()}>keep</button>
                <button type="button" className={styles.cancel} onClick={cancel}>cancel</button>
              </div>
            </div>
          )}
        </>
      )}
      {face.own && <p className={styles.own} data-link-open-own="">{face.own}</p>}
    </div>
  )
}

/* "read it": the one clear button on an opened link. It opens the page to
   read (native.js openPage: Apple's reader over the app on an iPhone, a new
   tab on the web) and leaves everything here as it is. A screen reader
   hears "read it" and the site.
     className  the caller's own placement */
export function ReadIt({ row, className = '' }) {
  const [said, setSaid] = useState(null)
  if (!row?.link_url) return null
  const site = linkFace(row).site
  const open = async () => {
    setSaid(null)
    if (!(await openPage(normalizeUrl(row.link_url) || row.link_url))) setSaid(COULD_NOT_OPEN)
  }
  return (
    <div className={`${styles.readWrap} ${className}`}>
      {said && <p className={styles.said} role="alert">{said}</p>}
      <button type="button" className={styles.read} onClick={open} aria-label={`read it, ${site || 'the page'}`} data-read-it="">
        <span>read it</span><span className={styles.readArrow} aria-hidden="true">↗</span>
      </button>
    </div>
  )
}
