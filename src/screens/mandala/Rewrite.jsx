import { cloneElement, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { needName } from '../../lib/constants'
import { loadScroll, loadMandala, saveMandala, saveRewrite } from '../../lib/store'
import { needsWithPractices, tileKind, tileText } from '../../lib/todayBloom'
import { readMandala, ringAndBench, togglePin, rewritePayload, withNewMiddle, MAX_PINS } from '../../lib/mandala'
import { lensGlyph, shortDate } from '../../lib/bloom'
import { useIsDesktop } from '../../lib/useIsDesktop'
import SignedImg from '../../components/SignedImg'
import { fitHeadline } from './MandalaFocus'
import { BloomDesk, BloomMark, Headline, Label } from '../../components/bloom/index.jsx'
import styles from './Rewrite.module.css'

const DRAFT_KEY = 'bloom_rewrite_draft'
const readDraft = () => {
  try { const d = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null'); if (d && typeof d === 'object') return d } catch { /* none */ }
  return null
}

// The sentences the person wrote, to start the one line from (their words only).
function sentencesOf(text) {
  return String(text || '').split(/(?<=[.!?])\s+|\n+/).map(s => s.trim()).filter(s => s.length > 3).slice(0, 8)
}

/* Rewrite (Bloom Scroll, phase 4): pick what to rewrite (a need, or my
   middle), pin up to five things captured about it, write what they are
   telling you, then say it in one line. Saves a rewrites row; for the middle
   it also becomes users.mandala.middle and the old one goes onto the history.
   Nothing is suggested or generated: the only words offered back are the
   person's own sentences. The draft is kept on the device. */
export default function Rewrite({ state, profileMenu, profileMenuRef }) {
  const navigate = useNavigate()
  const isDesktop = useIsDesktop()
  const [params] = useSearchParams()
  const saved = readDraft()
  const fromLink = params.get('topic')
  const fresh = fromLink && saved?.topic !== fromLink
  const [topic, setTopic] = useState(fresh ? fromLink : saved?.topic || fromLink || null)
  const [pins, setPins] = useState(fresh ? [] : saved?.pins || [])
  const [body, setBody] = useState(fresh ? '' : saved?.body || '')
  const [oneLine, setOneLine] = useState(fresh ? '' : saved?.oneLine || '')
  const [step, setStep] = useState(fresh ? 1 : saved?.step || 1)
  const [rows, setRows] = useState([])
  const [mandala, setMandala] = useState(() => readMandala(null))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [full, setFull] = useState(false)
  const [done, setDone] = useState(null) // the saved line
  const [savedRewrite, setSavedRewrite] = useState(false) // a retry only redoes the middle

  useEffect(() => {
    if (!state.userId) return
    let live = true
    loadScroll(state.userId).then(r => { if (live) setRows(r.rows) })
    loadMandala(state.userId).then(r => { if (live) setMandala(readMandala(r.mandala)) })
    return () => { live = false }
  }, [state.userId])

  useEffect(() => {
    try {
      if (done) localStorage.removeItem(DRAFT_KEY)
      else localStorage.setItem(DRAFT_KEY, JSON.stringify({ topic, pins, body, oneLine, step }))
    } catch { /* storage unavailable */ }
  }, [topic, pins, body, oneLine, step, done])

  const groups = needsWithPractices(state)
  const { ring, bench } = ringAndBench(groups, mandala.bench)
  const topicName = topic === 'middle' ? 'my middle' : topic ? needName(topic) : ''
  const items = useMemo(() => (topic === 'middle' ? rows : rows.filter(r => r.need_id === topic)), [rows, topic])
  const pinned = pins.map(id => rows.find(r => r.id === id)).filter(Boolean)

  function pick(t) {
    if (t === topic) return
    setTopic(t); setPins([]); setFull(false); setError(null)
  }
  function pin(id) {
    const r = togglePin(pins, id)
    setPins(r.pins); setFull(r.full)
  }

  async function save() {
    const p = rewritePayload({ topic, pins, body, oneLine })
    if (p.error) { setError(p.error); return }
    setBusy(true); setError(null)
    if (!savedRewrite) {
      const { error: e } = await saveRewrite(state.userId, p.row)
      if (e) { setBusy(false); setError('couldn’t save that. try again.'); return }
      setSavedRewrite(true)
    }
    if (topic === 'middle') {
      const fresh = await loadMandala(state.userId)
      const next = withNewMiddle(fresh.mandala, p.row.one_line, new Date().toISOString())
      const { error: e } = await saveMandala(state.userId, next)
      if (e) { setBusy(false); setError('your words are saved, but the middle didn’t change. try again.'); return }
      setMandala(readMandala(next))
      window.dispatchEvent(new CustomEvent('maslow:mandala-changed', { detail: { mandala: next } }))
    }
    setBusy(false)
    setDone(p.row.one_line)
  }

  function startOver() {
    setPins([]); setBody(''); setOneLine(''); setStep(1); setDone(null); setSavedRewrite(false)
  }

  const profileInitial = ((state.profile?.name || state.email || '?').trim()[0] || '?').toUpperCase()
  const account = <button type="button" className={styles.account} onClick={() => profileMenuRef?.current?.open()} aria-label="your account and settings">{profileInitial}</button>

  // ── the steps ──
  const topics = (
    <section className={styles.block} aria-labelledby="rw-what">
      <Label faint as="h2" id="rw-what" className={styles.blockHead}>1 · what to rewrite</Label>
      <div className={styles.topics} role="group" aria-labelledby="rw-what">
        <button type="button" className={`${styles.topic} ${styles.topicMiddle} ${topic === 'middle' ? styles.topicOn : ''}`} aria-pressed={topic === 'middle'} onClick={() => pick('middle')}>my middle</button>
        {[...ring, ...bench].map(g => (
          <button key={g.need.id} type="button" className={`${styles.topic} ${topic === g.need.id ? styles.topicOn : ''}`} aria-pressed={topic === g.need.id} onClick={() => pick(g.need.id)}>{g.need.name}</button>
        ))}
      </div>
    </section>
  )

  const itemsList = topic && (
    <section className={styles.block} aria-labelledby="rw-items">
      <div className={styles.blockHeadRow}>
        <Label faint as="h2" id="rw-items" className={styles.blockHead}>
          2 · {topic === 'middle' ? 'everything you’ve gathered' : `everything under ${topicName}`} · {items.length}
        </Label>
        <Label faint>{pins.length} of {MAX_PINS} pinned</Label>
      </div>
      {full && <p className={styles.note} role="status">that’s five. unpin one to pin another.</p>}
      {items.length === 0 ? (
        <p className={styles.quiet}>{topic === 'middle' ? 'nothing captured yet.' : `nothing tagged ${topicName} yet.`} you can still write without pinning anything.</p>
      ) : (
        <div className={styles.grid}>
          {items.map(r => {
            const n = pins.indexOf(r.id) + 1
            const kind = tileKind(r)
            return (
              <button key={r.id} type="button" className={`${styles.item} ${n ? styles.itemOn : ''}`} aria-pressed={!!n} onClick={() => pin(r.id)}
                aria-label={`${n ? `pinned ${n}: ` : ''}${tileText(r) || kind}, ${shortDate(r.date_key || r.created_at)}`}>
                {r.image_url && kind === 'photo' && <SignedImg src={r.image_url} alt="" className={styles.itemImg} />}
                <span className={styles.itemTop}>
                  <Label>{kind === 'entry' ? 'journal' : kind} · {shortDate(r.date_key || r.created_at)}</Label>
                  <Label>{n ? `${n} · pinned` : '+ pin'}</Label>
                </span>
                {kind !== 'photo' && <span className={styles.itemText}>{tileText(r)}</span>}
                {r.lens && <Label className={styles.itemFoot}>{lensGlyph(r.lens)} {r.lens}</Label>}
              </button>
            )
          })}
        </div>
      )}
    </section>
  )

  const pinnedStrip = pinned.length > 0 && (
    <ol className={styles.pinned} aria-label="what you pinned">
      {pinned.map((r, i) => (
        <li key={r.id}><Label>{i + 1}</Label><span>{tileText(r) || tileKind(r)}</span></li>
      ))}
    </ol>
  )

  const writeStep = (
    <section className={styles.block}>
      <Label faint as="div" className={styles.blockHead}>{topicName} · {pinned.length} pinned · only you can see this</Label>
      {pinnedStrip}
      <label className={styles.field}>
        <Label faint as="span">your words</Label>
        <textarea className={styles.text} rows={9} value={body} maxLength={20000} onChange={e => setBody(e.target.value)} placeholder="what are these telling you?" />
      </label>
    </section>
  )

  const lines = sentencesOf(body)
  const lineStep = (
    <section className={styles.block}>
      {lines.length > 0 && (
        <>
          <Label faint as="div" className={styles.blockHead}>start from a line you wrote, or write a new one</Label>
          <div className={styles.lines}>
            {lines.map((l, i) => <button key={i} type="button" className={styles.lineBtn} onClick={() => setOneLine(l.replace(/[.!?]+$/, ''))}>{l}</button>)}
          </div>
        </>
      )}
      <label className={styles.field}>
        <Label faint as="span">{topic === 'middle' ? 'my middle, in one line' : `${topicName}, in one line`}</Label>
        <input className={styles.oneLine} value={oneLine} maxLength={300} onChange={e => setOneLine(e.target.value)} />
      </label>
      <Label faint as="p" className={styles.note}>the words are yours. you can change {topic === 'middle' ? 'your middle' : 'it'} whenever you want. it isn’t a goal or a promise.</Label>
    </section>
  )

  const doneView = done && (
    <section className={styles.block} role="status">
      <Label faint as="div" className={styles.blockHead}>{topic === 'middle' ? 'your middle' : `${topicName}, in one line`}</Label>
      <p className={topic === 'middle' ? styles.doneMiddle : styles.doneLine}>{done}</p>
      <div className={styles.doneActions}>
        <Link to="/mandala" className={styles.primary}>see my mandala →</Link>
        {topic !== 'middle' && <Link to={`/mandala/${topic}`} className={styles.secondary}>back to {topicName}</Link>}
        <button type="button" className={styles.secondary} onClick={startOver}>rewrite something else</button>
      </div>
    </section>
  )

  const content = done ? doneView : step === 1 ? <>{topics}{itemsList}</> : step === 2 ? writeStep : lineStep
  const nextLabel = step === 1 ? (pins.length ? `write about these ${pins.length} →` : 'write →') : step === 2 ? 'say it in one line →' : (topic === 'middle' ? 'put it in my middle →' : 'save →')
  const canNext = step === 1 ? !!topic : step === 2 ? true : !!oneLine.trim()
  const controls = !done && (
    <div className={styles.controls}>
      {error && <p className={styles.error} role="alert">{error}</p>}
      <button type="button" className={styles.red} disabled={!canNext || busy} onClick={() => (step < 3 ? setStep(step + 1) : save())}>{busy ? 'saving…' : nextLabel}</button>
      {step > 1
        ? <button type="button" className={styles.backBtn} onClick={() => setStep(step - 1)}>← back</button>
        : <button type="button" className={styles.backBtn} onClick={() => navigate(-1)}>← back</button>}
    </div>
  )
  const headWord = step === 3 && !done ? 'say it in one line' : topic ? `rewrite ${topicName}` : 'rewrite'
  const longest = headWord.split(' ').reduce((a, w) => (w.length > a.length ? w : a), '')

  return (
    <div className={styles.root}>
      {cloneElement(profileMenu, { hideTrigger: true })}
      {isDesktop ? (
        <BloomDesk
          current="mandala"
          account={account}
          head={<Headline size={fitHeadline(longest, 428, 104)} className={styles.deskHeadline}>{headWord}</Headline>}
          foot={(
            <>
              {step > 1 && !done && pinnedStrip}
              {controls}
            </>
          )}
        >
          <div className={styles.main}>{content}</div>
        </BloomDesk>
      ) : (
        <div className={styles.phone}>
          <div className={styles.phoneTop}><BloomMark /><span className={styles.phoneTopRight}><Label faint>rewrite</Label>{account}</span></div>
          <Headline size={fitHeadline(longest, 346, 56)} className={styles.phoneHeadline}>{headWord}</Headline>
          {content}
          {controls}
        </div>
      )}
    </div>
  )
}
