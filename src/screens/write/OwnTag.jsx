import { useEffect, useState } from 'react'
import { loadCustomTags, addOwnTag } from '../../lib/store'
import { failedWords } from '../../lib/sync'
import { OWN_TAG_MAX } from '../../lib/threads'
import { Chip, Label } from '../../components/bloom/index.jsx'
import styles from './OwnTag.module.css'

/* Your own tag (phase 23): one label from the person's own tags (custom_tags,
   the same list the old Write screen and the tag manager use), kept as its
   text in journal.custom. Nothing is suggested: only their tags, and what
   they type.

   useOwnTags(userId) -> { tags, add }: their tags, loaded once (loadCustomTags,
   as Write.jsx loads them), and add(typed) -> { tag, error } (addOwnTag: a
   label they already have is that one, never a second). */
export function useOwnTags(userId) {
  const [tags, setTags] = useState([])
  useEffect(() => {
    if (!userId) return
    let live = true
    loadCustomTags(userId).then(list => { if (live) setTags(list || []) })
    return () => { live = false }
  }, [userId])
  async function add(typed) {
    const r = await addOwnTag(userId, typed, tags)
    if (r.tag) setTags(prev => (prev.some(t => t.label === r.tag.label) ? prev : [...prev, r.tag]))
    return r
  }
  return { tags, add }
}

/* Their tags as chips, the chosen one on (tap it again to clear it), and a
   "+ new tag" field (lowercase, OWN_TAG_MAX at most). none: a "no tag" chip
   first (the editor). onPick(label | null). */
export function OwnTagPicker({ tags, add, value, onPick, none = false, label = 'your tags' }) {
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  async function keep() {
    if (busy || !typed.trim()) return
    setBusy(true); setError(null)
    const { tag, error: e } = await add(typed)
    setBusy(false)
    if (e || !tag) { setError(failedWords(e, 'couldn’t keep that tag. try again.')); return }
    setTyped('')
    onPick(tag.label)
  }
  // the chosen label stays a chip even when it has left their list
  const shown = value && !tags.some(t => t.label === value) ? [{ label: value }, ...tags] : tags
  return (
    <div className={styles.picker}>
      <div className={styles.chips} role="group" aria-label={label}>
        {none && <Chip small on={!value} onClick={() => onPick(null)}>no tag</Chip>}
        {shown.map(t => (
          <Chip key={t.id || t.label} small on={value === t.label} onClick={() => onPick(value === t.label && !none ? null : t.label)}>{t.label}</Chip>
        ))}
      </div>
      <div className={styles.newRow}>
        <input
          className={styles.input}
          aria-label="new tag"
          placeholder="+ new tag"
          maxLength={OWN_TAG_MAX}
          autoCapitalize="none"
          value={typed}
          onChange={e => setTyped(e.target.value.toLowerCase())}
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); keep() } }}
        />
        <button type="button" className={styles.add} onClick={keep} disabled={busy || !typed.trim()}>add</button>
      </div>
      {error && <Label as="p" role="alert" className={styles.error}>{error}</Label>}
    </div>
  )
}
