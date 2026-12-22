import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import AddChooser from './AddChooser'
import AddSheet from './AddSheet'

// Where "write" goes: the journal screen. (The old Write screen is desktop
// only: on a phone /write goes back to Today, so there "write" opens the
// words capture, as the floating "+ write" did. Phase 25's write screen
// takes both.)
export const WRITE_PATH = '/write'
const WRITE_ON_PHONE = { kind: 'words', onToday: false, needId: null }
function goWrite(navigate, desk) {
  if (desk) navigate(WRITE_PATH)
  else window.dispatchEvent(new CustomEvent('maslow:open-capture', { detail: WRITE_ON_PHONE }))
}

/* "add", app-wide (App renders it once, outside the routes). The bottom
   bar's add cell and the side panel's "+ add" dispatch `maslow:open-add`.
   It asks first (AddChooser): write goes to the journal (goWrite); bloom opens "add to
   your scroll" (AddSheet), whose tiles open the capture: on a desktop a
   photo or a link goes to the /capture page, anything else (and everything
   on a phone) to `maslow:open-capture`, which App listens for. Neither opens
   while the person is typing.
     desk    a desktop: centred panels
     typing  a text field has focus */
export default function AddFlow({ desk = false, typing = false }) {
  const navigate = useNavigate()
  const [chooserOpen, setChooserOpen] = useState(false)
  const [addSheetOpen, setAddSheetOpen] = useState(false)
  const typingRef = useRef(typing)
  typingRef.current = typing
  useEffect(() => {
    const onOpen = () => {
      if (typingRef.current) return
      setAddSheetOpen(false)
      setChooserOpen(true)
    }
    window.addEventListener('maslow:open-add', onOpen)
    return () => window.removeEventListener('maslow:open-add', onOpen)
  }, [])
  return (
    <>
      {chooserOpen && (
        <AddChooser
          desk={desk}
          onClose={() => setChooserOpen(false)}
          onWrite={() => { setChooserOpen(false); goWrite(navigate, desk) }}
          onBloom={() => { setChooserOpen(false); setAddSheetOpen(true) }}
        />
      )}
      {addSheetOpen && (
        <AddSheet
          desk={desk}
          onClose={() => setAddSheetOpen(false)}
          onAdd={preset => {
            setAddSheetOpen(false)
            if (desk && (preset.kind === 'photo' || preset.kind === 'link')) navigate('/capture', { state: { preset } })
            else window.dispatchEvent(new CustomEvent('maslow:open-capture', { detail: preset }))
          }}
        />
      )}
    </>
  )
}
