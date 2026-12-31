import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import Wordmark from '../components/Wordmark'
import PanelBack from '../components/PanelBack'
import styles from './SignIn.module.css'

// Set a new password: reached from the "forgot your password?" code flow and
// from the profile's account section. Shares the sign-in screen's look.
// `inPanel` is the desktop: the profile's "change password" opens in the side
// panel instead of taking the window, and hands back through onDone.
export default function UpdatePassword({ inPanel = false, onDone }) {
  const navigate = useNavigate()
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [showPw, setShowPw] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  async function handleSubmit(e) {
    e.preventDefault()
    if (password.length < 8) {
      setError('your password needs at least 8 characters.')
      return
    }
    if (password !== confirm) {
      setError('those passwords don’t match.')
      return
    }
    setLoading(true)
    setError('')
    const { error: err } = await supabase.auth.updateUser({ password })
    setLoading(false)
    if (err) {
      setError(err.message || 'something went wrong. try again.')
    } else {
      if (inPanel) onDone?.()
      else navigate('/today')
    }
  }

  return (
    <div className={`${styles.screen} ${inPanel ? styles.inPanel : ''}`} data-signin="">
      {inPanel
        ? <PanelBack label="profile" onClick={() => onDone?.()} />
        : <button type="button" className={styles.back} onClick={() => navigate(-1)} data-signin-back="">{'←'} back</button>}

      {!inPanel && <div className={styles.mark}><Wordmark /></div>}

      <h1 className={`${styles.title} ${styles.titleLong}`}>update your password</h1>

      <form className={styles.form} onSubmit={handleSubmit}>
        <div className={styles.pwWrap}>
          <input
            className={`${styles.input} ${styles.pwInput}`}
            type={showPw ? 'text' : 'password'}
            placeholder="new password"
            aria-label="new password"
            value={password}
            onChange={e => { setPassword(e.target.value); setError('') }}
            autoComplete="new-password"
            autoFocus
            required
          />
          <button type="button" className={styles.pwToggle} onClick={() => setShowPw(v => !v)} aria-pressed={showPw}>
            {showPw ? 'hide' : 'show'}
          </button>
        </div>
        <input
          className={styles.input}
          type={showPw ? 'text' : 'password'}
          placeholder="confirm new password"
          aria-label="confirm new password"
          value={confirm}
          onChange={e => { setConfirm(e.target.value); setError('') }}
          autoComplete="new-password"
          required
        />
        <div className={styles.hint}>at least 8 characters.</div>

        {error && <div className={styles.error} role="alert">{error}</div>}

        <button className={styles.cta} type="submit" disabled={loading || !password || !confirm} data-signin-cta="">
          <span>{loading ? 'updating…' : 'update password'}</span>
          <span aria-hidden="true">→</span>
        </button>
      </form>
    </div>
  )
}
