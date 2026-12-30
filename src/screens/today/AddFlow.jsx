import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { readLineDraft } from '../../lib/dayLines'
import AddChooser from './AddChooser'
import AddSheet from './AddSheet'

// Where "write" goes: on a phone the write screen (/line); on a desktop the
// page at the right, which is always there (it hears `maslow:focus-page`).
export const LINE_PATH = '/line'
function goWrite(navigate, page) {
  // (after the chooser has closed and handed the cursor back to what opened
  // it: the page takes it last)
  if (page) setTimeout(() => window.dispatchEvent(new CustomEvent('maslow:focus-page')), 0)
  else navigate(LINE_PATH)
}

/* "add", app-wide (App renders it once, outside the routes). The bottom
   bar's plus and the side panel's "+ add" dispatch `maslow:open-add`.
   It asks first (AddChooser): write goes to the journal (goWrite); bloom
   opens "add to your scroll" (AddSheet), whose tiles open the capture
   (`maslow:open-capture`, which App listens for).
   Neither opens while the person is typing.
     page    a desktop: "write" is the page at the right, and its draft is
             there to see, so the chooser does not mention one
     typing  a text field has focus
     userId  whose line draft to mention ("a draft … is waiting in write") */
export default function AddFlow({ page = false, typing = false, userId = null }) {
  const navigate = useNavigate()
  const [chooserOpen, setChooserOpen] = useState(false)
  const [addSheetOpen, setAddSheetOpen] = useState(false)
  const [need, setNeed] = useState(null) // the need a bloom added now starts with, if it was asked for
  const typingRef = useRef(typing)
  typingRef.current = typing
  useEffect(() => {
    // { detail: { needId } } (all blooms, a need with no bloom yet): straight
    // to the kinds of bloom, and what is added carries that need
    const onOpen = e => {
      if (typingRef.current) return
      const needId = e?.detail?.needId || null
      setNeed(needId)
      setAddSheetOpen(!!needId)
      setChooserOpen(!needId)
    }
    window.addEventListener('maslow:open-add', onOpen)
    return () => window.removeEventListener('maslow:open-add', onOpen)
  }, [])
  return (
    <>
      {chooserOpen && (
        <AddChooser
          draft={page ? null : readLineDraft(userId)}
          onClose={() => setChooserOpen(false)}
          onWrite={() => { setChooserOpen(false); goWrite(navigate, page) }}
          onBloom={() => { setChooserOpen(false); setAddSheetOpen(true) }}
        />
      )}
      {addSheetOpen && (
        <AddSheet
          onClose={() => setAddSheetOpen(false)}
          onAdd={chosen => {
            const preset = need ? { ...chosen, needId: need } : chosen
            setAddSheetOpen(false)
            window.dispatchEvent(new CustomEvent('maslow:open-capture', { detail: preset }))
          }}
        />
      )}
    </>
  )
}
