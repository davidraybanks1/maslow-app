import { useState, useEffect, Fragment } from 'react'
import { loadCustomTags, createCustomTag, deleteCustomTag, loadCustomTagUsageCounts } from '../lib/store'
import { failedWords } from '../lib/sync'
import Sheet from './Sheet'
import OverBody from './OverBody'
import sp from './Sheet.module.css'
import PanelBack from './PanelBack'
import styles from './ManageTags.module.css'

// Tags. Same shape as Practices and Needs: type a word to add one, tap a tag to
// see what it's on and delete it.
export default function ManageTags({ inline = false, backTo, userId, onClose }) {
  const [tags, setTags] = useState([])
  const [usageCounts, setUsageCounts] = useState({})
  const [loaded, setLoaded] = useState(false)
  const [draft, setDraft] = useState('')
  const [error, setError] = useState('')
  const [open, setOpen] = useState(null)          // tag id
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [closing, setClosing] = useState(false)

  useEffect(() => {
    Promise.all([loadCustomTags(userId), loadCustomTagUsageCounts(userId)]).then(([t, counts]) => {
      setTags(t)
      setUsageCounts(counts)
      setLoaded(true)
    })
  }, [userId])

  function handleClose() {
    setClosing(true)
    setTimeout(() => onClose(tags), 200)
  }

  async function handleAdd(e) {
    e?.preventDefault()
    const normalized = draft.replace(/\s+/g, ' ').trim().toLowerCase()
    if (!normalized) return
    if (tags.some(t => t.label === normalized)) { setError('you already have that one.'); return }
    const { data, error: err } = await createCustomTag(userId, normalized)
    if (err) {
      setError(err.code === '23505' ? 'you already have that one.' : failedWords(err, "couldn't save. try again."))
      return
    }
    setTags(prev => [...prev, data])
    setDraft('')
    setError('')
  }

  const tag = open ? tags.find(t => t.id === open) : null
  const count = tag ? (usageCounts[tag.label] || 0) : 0

  function closeSheet() { setOpen(null); setConfirmDelete(false) }

  async function handleDelete() {
    if (!tag) return
    if (!confirmDelete) { setConfirmDelete(true); return }
    const previous = tags
    setTags(tags.filter(t => t.id !== tag.id))
    closeSheet()
    const { error: err } = await deleteCustomTag(tag.id)
    if (err) { setTags(previous); setError(failedWords(err, "couldn't delete. try again.")) }
  }

  // full screen (not the desktop's inline panel): drawn into <body>, so it
  // covers the bottom bar on an iPhone (see OverBody)
  const Wrap = inline ? Fragment : OverBody
  return (
    <Wrap>
    <div className={`${styles.overlay} ${inline ? styles.inline : ''} ${closing && !inline ? styles.overlayClosing : ''}`}>
      <div className={styles.inner}>
        <div className={styles.header}>
          <div className={styles.topRow}>
            {backTo ? <PanelBack label={backTo} onClick={handleClose} /> : <span />}
            {!backTo && <button type="button" className={styles.closeBtn} onClick={handleClose} aria-label="close tags">✕</button>}
          </div>
          <h1 className={styles.title}>tags</h1>
          <p className={styles.sub} data-tag-count>{loaded ? `${tags.length} of your own · on lines and blooms` : ''}</p>
        </div>

        <div className={styles.body}>
          <section className={styles.section} aria-labelledby="add-tag-head">
            <h2 id="add-tag-head" className={styles.sectionHead}>add a tag</h2>
            <form className={styles.addRow} onSubmit={handleAdd}>
              <label htmlFor="new-tag" className={styles.srOnly}>new tag</label>
              <input
                id="new-tag"
                className={`${sp.field} ${styles.input}`}
                aria-invalid={error ? true : undefined}
                type="text"
                placeholder="e.g. kids, work, travel"
                value={draft}
                onChange={e => { setDraft(e.target.value); setError('') }}
                maxLength={40}
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
              />
              <button type="submit" className={styles.addBtn} disabled={!draft.trim()}>add</button>
            </form>
            <p className={styles.error} role="alert">{error}</p>
          </section>

          <section className={styles.section} aria-labelledby="your-tags-head">
            <h2 id="your-tags-head" className={styles.sectionHead}>your tags</h2>
            {loaded && tags.length === 0
              ? <p className={styles.empty}>none yet.</p>
              : (
                <div className={styles.pills}>
                  {tags.map(t => (
                    <button
                      key={t.id}
                      type="button"
                      className={styles.pill}
                      aria-haspopup="dialog"
                      aria-label={`${t.label}, ${usageCounts[t.label] || 0} entries`}
                      onClick={() => { setOpen(t.id); setConfirmDelete(false) }}
                    >
                      {t.label}
                      <span className={styles.pillCount}>{usageCounts[t.label] || 0}</span>
                    </button>
                  ))}
                </div>
              )}
          </section>
        </div>
      </div>

      {tag && (
        <Sheet variant="flush" kicker="tag" label={`tag ${tag.label}`} onClose={closeSheet}>
          <h2 className={sp.head}>{tag.label}</h2>
          <p className={sp.sub} data-tag-uses>on {count} {count === 1 ? 'entry' : 'entries'}</p>
          <button
            type="button"
            className={sp.solid}
            data-armed={confirmDelete || undefined}
            onClick={handleDelete}
          >{confirmDelete ? 'tap again to delete' : 'delete'}</button>
          {confirmDelete && <p className={sp.note}>entries keep it. it just won't be offered again.</p>}
          <button type="button" className={sp.plain} onClick={closeSheet}>not now</button>
        </Sheet>
      )}
    </div>
    </Wrap>
  )
}
