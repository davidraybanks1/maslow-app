import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { normalizeUrl, addressIn, shortAddress, QUOTED_MAX } from '../../lib/capture'
import { titleAsker, TITLE_MAX } from '../../lib/linkTitle'
import { isNative, canPaste, readClipboard, openPage, COULD_NOT_OPEN } from '../../lib/native'
import { Label } from '../../components/bloom/index.jsx'
import styles from './BloomWrite.module.css'

export const NOT_AN_ADDRESS = 'that isn’t a web address.'
export const NOTHING_COPIED = 'nothing is copied to paste.'
export const PASTE_REFUSED = 'couldn’t read what you copied.'
export const NO_TITLE = 'no title found. add your own.'
// what is kept, said under the address on the first step only
export const KEPT_NATIVE = 'your phone looks up the title. nothing else from the page is kept.'
export const KEPT_WEB = 'only what you add here is kept.'

// a field as tall as what is in it
function useGrow(ref, value) {
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    if (el.scrollHeight) el.style.height = `${el.scrollHeight}px`
  }, [ref, value])
}

/* A link, where it is added (phase 47; the design's phones one and two).
   First one field, "the address", with "paste" at its right, and nothing
   else. Once there is a web address it becomes one small line with "change",
   and the rest appears: "title", "words from it (optional)", "+ your own
   words" (opens a field) and "open the page".

   paste reads what was copied only when it is tapped. Text with an address
   in it gives that address.

   The title: in the iPhone app the phone asks the site for it, once, when an
   address is pasted or the field is left (lib/linkTitle.js). An answer for
   an address that has since changed is dropped, and a title the person has
   typed is never replaced. On the web nothing is asked.

   Everything typed is the draft's, so closing, or opening the page, loses
   nothing.
     draft, set   the capture draft and its (patch) => void
     native       is this the iPhone app
     ask          url => Promise<title | null> (a stand-in, for tests) */
export default function LinkFields({ draft, set, native = isNative(), ask = null }) {
  const [said, setSaid] = useState(null) // under the address: what paste or the field could not do
  const [look, setLook] = useState(null) // 'looking' | 'none' | null
  const [own, setOwn] = useState(() => !!String(draft.text || '').trim())
  const [openSaid, setOpenSaid] = useState(null)
  const asker = useRef(null)
  if (!asker.current) asker.current = ask || titleAsker()
  // the draft as it is this moment: an answer can come back before the
  // screen has drawn the change made just before it
  const latest = useRef(draft)
  latest.current = draft
  const put = patch => { latest.current = { ...latest.current, ...patch }; set(patch) }
  const live = useRef(true)
  useEffect(() => { live.current = true; return () => { live.current = false } }, [])
  const addressRef = useRef(null)
  const changeRef = useRef(null)
  const wordsRef = useRef(null)
  const ownRef = useRef(null)
  const changing = useRef(false)
  useGrow(wordsRef, draft.quotedText)
  useGrow(ownRef, own ? draft.text : '')

  const isSet = !!draft.linkSet && !!normalizeUrl(draft.linkUrl)

  async function findTitle(url) {
    if (!native) return
    const now = latest.current
    const typed = String(now.linkTitle || '').trim()
    // a title the person typed stays, and then nothing needs asking
    if (typed && typed !== now.linkTitleFound) return
    // (one found for the address before this one goes with it)
    if (typed) put({ linkTitle: '', linkTitleFound: '' })
    setLook('looking')
    const title = await asker.current(url)
    if (!live.current) return
    const then = latest.current
    // the address has changed since: this answer is for another page
    if (then.linkUrl !== url || !then.linkSet) return
    if (String(then.linkTitle || '').trim()) { setLook(null); return }
    if (title) { put({ linkTitle: title, linkTitleFound: title }); setLook(null) } else setLook('none')
  }

  // the address is there: one small line, and the rest of the form
  function settle(url) {
    setSaid(null)
    setOpenSaid(null)
    const moved = latest.current.linkUrl !== url || !latest.current.linkSet
    put({ linkUrl: url, linkSet: true })
    if (moved) findTitle(url)
    changing.current = true
  }
  // after "change", or once the address is set: focus follows
  useEffect(() => {
    if (!changing.current) return
    changing.current = false
    // (the field or "paste" has gone: focus is not left on nothing. Not the
    // title, which would bring the keyboard up over what was just found.)
    if (!isSet) addressRef.current?.focus({ preventScroll: true })
    else if (!document.activeElement || document.activeElement === document.body) changeRef.current?.focus({ preventScroll: true })
  }, [isSet])

  function leave() {
    const raw = String(draft.linkUrl || '').trim()
    if (!raw) return
    const url = normalizeUrl(raw)
    if (url) settle(url)
    else setSaid(NOT_AN_ADDRESS)
  }
  async function paste() {
    setSaid(null)
    const got = await readClipboard()
    if (!live.current) return
    if (got.error) { setSaid(got.error === 'empty' ? NOTHING_COPIED : PASTE_REFUSED); return }
    const url = addressIn(got.text)
    if (url) settle(url)
    else setSaid(NOT_AN_ADDRESS)
  }
  // pasted into the field itself: the address in what was pasted
  function onPaste(e) {
    const url = addressIn(e.clipboardData?.getData('text') || '')
    if (!url) return
    e.preventDefault()
    settle(url)
  }
  function change() {
    setLook(null)
    setOpenSaid(null)
    changing.current = true
    put({ linkSet: false })
  }
  async function open() {
    setOpenSaid(null)
    const ok = await openPage(draft.linkUrl)
    if (!ok && live.current) setOpenSaid(COULD_NOT_OPEN)
  }

  const kept = <Label faint as="p" className={styles.linkNote} data-link-kept="">{native ? KEPT_NATIVE : KEPT_WEB}</Label>

  if (!isSet) {
    return (
      <div className={styles.fields} data-link-fields="address">
        <div className={styles.field}>
          <Label faint as="label" htmlFor="link-address" className={styles.lower}>the address</Label>
          <div className={styles.addressRow}>
            <input
              id="link-address"
              ref={addressRef}
              className={`${styles.input} ${styles.addressInput}`}
              type="url"
              inputMode="url"
              enterKeyHint="done"
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              placeholder="paste or type it"
              value={draft.linkUrl}
              maxLength={2048}
              aria-describedby={said ? 'link-address-said' : undefined}
              onChange={e => { setSaid(null); put({ linkUrl: e.target.value }) }}
              onPaste={onPaste}
              onBlur={leave}
              onKeyDown={e => { if (e.key === 'Enter' && !e.metaKey && !e.ctrlKey) { e.preventDefault(); leave() } }}
            />
            {canPaste() && <button type="button" className={styles.paste} onMouseDown={e => e.preventDefault()} onClick={paste}>paste</button>}
          </div>
          {said && <p id="link-address-said" className={styles.fieldSaid} role="status">{said}</p>}
        </div>
        {kept}
      </div>
    )
  }

  return (
    <div className={styles.fields} data-link-fields="rest">
      <div className={styles.addressSet}>
        <span className={styles.addressLine} data-link-address="">{shortAddress(draft.linkUrl)}</span>
        <button type="button" ref={changeRef} className={styles.change} onClick={change} aria-label="change the address">change</button>
      </div>
      <div className={styles.field}>
        <Label faint as="label" htmlFor="link-title" className={styles.lower}>title</Label>
        <input
          id="link-title"
          className={styles.input}
          placeholder={look === 'looking' ? 'looking for the title…' : ''}
          aria-busy={look === 'looking' || undefined}
          aria-describedby={look === 'none' ? 'link-title-said' : undefined}
          value={draft.linkTitle}
          maxLength={TITLE_MAX}
          onChange={e => { if (look === 'none') setLook(null); put({ linkTitle: e.target.value }) }}
        />
        {look === 'looking' && <span className={styles.srOnly} role="status">looking for the title…</span>}
        {look === 'none' && !String(draft.linkTitle || '').trim() && <p id="link-title-said" className={styles.fieldSaid} role="status">{NO_TITLE}</p>}
      </div>
      <div className={styles.field}>
        <Label faint as="label" htmlFor="link-words" className={styles.lower}>words from it (optional)</Label>
        <textarea
          id="link-words"
          ref={wordsRef}
          className={`${styles.input} ${styles.area}`}
          rows={2}
          maxLength={QUOTED_MAX}
          value={draft.quotedText || ''}
          onChange={e => set({ quotedText: e.target.value })}
        />
      </div>
      {own && (
        <div className={styles.field}>
          <Label faint as="label" htmlFor="link-own" className={styles.lower}>your own words</Label>
          <textarea
            id="link-own"
            ref={ownRef}
            className={`${styles.input} ${styles.area}`}
            rows={2}
            maxLength={20000}
            autoFocus={!String(draft.text || '').trim()}
            value={draft.text || ''}
            onChange={e => set({ text: e.target.value })}
          />
        </div>
      )}
      <div className={styles.linkRow}>
        {own ? <span /> : <button type="button" className={styles.lineBtn} onClick={() => setOwn(true)}><span aria-hidden="true">+ </span>your own words</button>}
        <button type="button" className={styles.lineBtn} onClick={open}>open the page<span aria-hidden="true"> ↗</span></button>
      </div>
      {openSaid && <p className={styles.fieldSaid} role="status">{openSaid}</p>}
    </div>
  )
}
