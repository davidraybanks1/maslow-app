import { useEffect, useState } from 'react'
import Toast from './Toast'
import { NEEDS_SIGNAL } from '../../lib/sync'

/* The app's short notices about saving (phase 45b), one at a time, at the
   foot of the screen and read out politely:
     - something the server would never take was taken out of the outbox
       (maslow:not-saved): what it was, and where the words went
     - the phone would not keep one more thing (maslow:outbox-full)
     - a save that cannot wait had no connection (maslow:needs-signal)
   Nothing here says what was written. */
export function notSavedWords({ kind, words } = {}) {
  if (kind === 'journal.add') {
    if (words === 'draft') return 'a line was not saved. it is back as your draft.'
    if (words === 'aside') return 'something you wrote was not saved. it is kept on this phone.'
    return 'something you wrote was not saved.'
  }
  if (kind === 'mood.set' || kind === 'mood.clear') return 'how you felt was not saved.'
  return 'a check was not saved.'
}

export default function SignalNotices() {
  const [message, setMessage] = useState('')
  useEffect(() => {
    const notSaved = e => setMessage(notSavedWords(e.detail))
    const full = () => setMessage('this phone is full, so that was not kept.')
    const needs = () => setMessage(NEEDS_SIGNAL)
    window.addEventListener('maslow:not-saved', notSaved)
    window.addEventListener('maslow:outbox-full', full)
    window.addEventListener('maslow:needs-signal', needs)
    return () => {
      window.removeEventListener('maslow:not-saved', notSaved)
      window.removeEventListener('maslow:outbox-full', full)
      window.removeEventListener('maslow:needs-signal', needs)
    }
  }, [])
  return <Toast message={message} ms={5000} onDone={() => setMessage('')} />
}
