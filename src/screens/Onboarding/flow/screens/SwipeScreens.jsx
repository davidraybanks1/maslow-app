import { useEffect, useRef, useState } from 'react'
import styles from '../Swipe.module.css'
import { BloomMark, Headline, Label } from '../../../../components/bloom/index.jsx'
import { ZONE_SHORT, NEED_BY_ID } from '../data'
import { gridCells } from '../../../../lib/mandala'
import { needsToAsk, answerForNeed, DEFAULT_MODE } from '../swipe'
import { hapticTick } from '../../../../lib/native'
import TextCard from '../TextCard'
import { isTextCard, cardText } from '../swipeDeck'

// The picture deck (design/bloom-scroll/screens/phone-onboarding-swipe.html):
// a start screen, the deck with its one quick follow-up, and the first
// mandala the picks make. It only feeds the need sorter: the result is the
// sorter's own `placed`, and "change something" opens the sorter with it.

const reducedMotion = () =>
  typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches

const FLY_MS = 200
const SWIPE_AT = 90 // px of drag that counts as a swipe

// The four follow-up answers, in the app's mode order, with the line under each.
const FEELS = [
  { key: 'exploration',  label: 'it’s my passion',      sub: 'i’d do it for its own sake' },
  { key: 'appreciation', label: 'it brings me joy',     sub: 'it makes my day better' },
  { key: 'nourishment',  label: 'i need it to function', sub: 'i feel off without it' },
  { key: 'survival',     label: 'i need it to survive',  sub: 'i can’t skip it' },
]

function listWords(words) {
  if (words.length < 2) return words.join('')
  return `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`
}

// A picture from the deck. Until David supplies the licensed pictures each is
// a gradient that says "placeholder" on it (a release build refuses to ship
// one: scripts/check-swipe-deck.mjs).
// A text card (a note to self) is drawn as text on its field, not a picture.
function Picture({ card, className = '', stamped = false }) {
  if (isTextCard(card)) {
    const thumb = className.includes(styles.thumb)
    return <div className={`${styles.picture} ${styles.textPicture} ${className}`}><TextCard card={card} thumb={thumb} quiet={stamped} /></div>
  }
  if (card.file && !card.placeholder) {
    return <img className={`${styles.picture} ${className}`} src={card.file} alt={card.caption} draggable={false} />
  }
  return (
    <div className={`${styles.picture} ${styles.placeholder} ${className}`} style={{ background: card.placeholder }} role="img" aria-label={`${card.caption} (placeholder picture)`}>
      <span className={styles.placeholderTag}>placeholder</span>
    </div>
  )
}

// ── 1. Start ──────────────────────────────────────────────────────────────
export function SwipeStart({ onStart, onList }) {
  return (
    <div className={styles.root}>
      <BloomMark size={20} />
      <Headline size={92} className={styles.startHead}>what<br />feels<br />like me</Headline>
      <p className={styles.lede}>
        a quick way to find a place to start. swipe right on pictures and notes that feel like something you need.
        swipe left if it’s not right now. there are no wrong answers, and you can stop whenever you like.
      </p>
      <div className={styles.meta}>
        <Label faint>about 2 minutes</Label><Label faint>·</Label><Label faint>nothing is saved until the end</Label>
      </div>
      <div className={styles.foot}>
        <button type="button" className={styles.primary} onClick={onStart}>start →</button>
        <button type="button" className={styles.quiet} onClick={onList}>skip and pick my needs from a list</button>
      </div>
    </div>
  )
}

// ── 2 + 3. The deck, and the follow-up after each yes ─────────────────────
//   deck    SWIPE_DECK
//   cards   the swipes so far ({ id, need, said, mode }), kept by the flow
//   onCards set them
//   onDone  the deck is finished (or stopped part way)
//   onSkip  "skip for now" before anything was swiped
export function SwipeDeck({ deck, cards, onCards, onDone, onSkip }) {
  // 'card': a picture to swipe. 'ask': how the yes just given feels.
  // 'again': the needs said yes to without a mode, asked once more at the end.
  const [phase, setPhase] = useState('card')
  const [again, setAgain] = useState([])
  const [dx, setDx] = useState(0)
  const [fly, setFly] = useState(null)
  const [dragging, setDragging] = useState(false)
  const drag = useRef(null)
  const flyTimer = useRef(null)
  const askRef = useRef(null)
  const cardRef = useRef(null)
  useEffect(() => () => clearTimeout(flyTimer.current), [])

  const total = deck.length
  const card = deck[cards.length] || null
  const last = cards[cards.length - 1] || null
  const againNeed = phase === 'again' ? again[0] : null
  const againCard = againNeed ? deck.find(c => c.id === cards.find(x => x.said === 'yes' && x.need === againNeed)?.id) : null

  // Where focus goes when the phase changes: the first answer, or the card.
  useEffect(() => {
    if (phase === 'card') cardRef.current?.focus({ preventScroll: true })
    else askRef.current?.querySelector('[role="radio"]')?.focus({ preventScroll: true })
  }, [phase, cards.length, againNeed])

  function finish(next) {
    const ask = needsToAsk(next)
    if (ask.length) {
      setAgain(ask)
      setPhase('again')
    } else {
      onDone(next)
    }
  }

  function decide(said) {
    if (!card || fly) return
    const next = [...cards, { id: card.id, need: card.need, said, mode: null }]
    const commit = () => {
      setFly(null)
      setDx(0)
      onCards(next)
      if (said === 'yes') setPhase('ask')
      else if (next.length >= total) finish(next)
    }
    hapticTick()
    if (reducedMotion()) { commit(); return }
    setFly(said)
    flyTimer.current = setTimeout(commit, FLY_MS)
  }

  function choose(mode) {
    if (phase === 'ask') onCards(cards.map((c, i) => (i === cards.length - 1 ? { ...c, mode: c.mode === mode ? null : mode } : c)))
    else if (phase === 'again') onCards(answerForNeed(cards, againNeed, mode))
  }

  function nextFromAsk() {
    if (phase === 'ask') {
      setPhase('card')
      if (cards.length >= total) finish(cards)
      return
    }
    const rest = again.slice(1)
    if (rest.length) setAgain(rest)
    else onDone(cards)
  }

  function undo() {
    if (fly || !cards.length) return
    onCards(cards.slice(0, -1))
    setPhase('card')
  }

  function skip() {
    if (!cards.length) onSkip()
    else onDone(cards)
  }

  // Arrow keys: left "not now", right "that's me" ("for me" on a text card); on a follow-up, right moves on.
  useEffect(() => {
    function onKey(e) {
      if (e.defaultPrevented || e.altKey || e.metaKey || e.ctrlKey) return
      if (phase === 'card') {
        if (e.key === 'ArrowRight') { e.preventDefault(); decide('yes') }
        else if (e.key === 'ArrowLeft') { e.preventDefault(); decide('no') }
      } else if (e.key === 'ArrowRight') {
        e.preventDefault(); nextFromAsk()
      } else if (/^[1-4]$/.test(e.key)) {
        e.preventDefault(); choose(FEELS[Number(e.key) - 1].key)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  function onDown(e) {
    if (fly || e.button > 0) return
    drag.current = { x: e.clientX, id: e.pointerId }
    setDragging(true)
    e.currentTarget.setPointerCapture?.(e.pointerId)
  }
  function onMove(e) {
    if (!drag.current || drag.current.id !== e.pointerId) return
    setDx(e.clientX - drag.current.x)
  }
  function onUp(e) {
    if (!drag.current || drag.current.id !== e.pointerId) return
    drag.current = null
    setDragging(false)
    if (dx > SWIPE_AT) decide('yes')
    else if (dx < -SWIPE_AT) decide('no')
    else setDx(0)
  }

  const shown = Math.min(cards.length + (phase === 'card' ? 1 : 0), total)
  const counter = phase === 'again' ? `asking again · ${listWords([againNeed])}` : `${Math.max(shown, 1)} of ${total}`

  const top = (
    <div className={styles.deckTop}>
      <Label>{counter}</Label>
      <button type="button" className={styles.skip} onClick={skip}>skip for now</button>
    </div>
  )
  const bar = (
    <div className={styles.bar} role="progressbar" aria-label="cards" aria-valuemin={0} aria-valuemax={total} aria-valuenow={cards.length} aria-valuetext={`${cards.length} of ${total} cards`}>
      <i style={{ width: `${(cards.length / total) * 100}%` }} />
    </div>
  )

  if (phase === 'ask' || phase === 'again') {
    const subject = phase === 'ask' ? deck.find(c => c.id === last?.id) : againCard
    const current = phase === 'ask' ? last?.mode : cards.find(c => c.said === 'yes' && c.need === againNeed)?.mode
    const lastOne = phase === 'ask' ? cards.length >= total : again.length === 1
    return (
      <div className={styles.root}>
        {top}
        {bar}
        {subject && (
          <div className={styles.askHead}>
            <Picture card={subject} className={styles.thumb} />
            <p className={styles.askCaption}>{cardText(subject)}</p>
          </div>
        )}
        <h2 className={styles.askTitle}>
          {phase === 'ask' ? <>how does<br />this one feel?</> : <>how does<br />{NEED_BY_ID[againNeed]?.name} feel?</>}
        </h2>
        <div ref={askRef} role="radiogroup" aria-label="how it feels" className={styles.feels}>
          {FEELS.map((f, i) => (
            <button
              key={f.key}
              type="button"
              role="radio"
              aria-checked={current === f.key}
              className={`${styles.feel}${current === f.key ? ` ${styles.feelOn}` : ''}`}
              onClick={() => choose(f.key)}
              onKeyDown={e => {
                if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
                e.preventDefault()
                const opts = [...askRef.current.querySelectorAll('[role="radio"]')]
                opts[(i + (e.key === 'ArrowDown' ? 1 : opts.length - 1)) % opts.length].focus()
              }}
            >
              <b>{f.label}</b>
              <span>{f.sub}</span>
            </button>
          ))}
        </div>
        <div className={styles.foot}>
          <button type="button" className={styles.primary} onClick={nextFromAsk}>
            {lastOne ? 'see my mandala →' : phase === 'ask' ? (isTextCard(deck[cards.length]) ? 'next card →' : 'next picture →') : 'next →'}
          </button>
          <div className={styles.footRow}>
            {phase === 'ask'
              ? <Label faint>not sure? tap next. we’ll ask again later.</Label>
              : <Label faint>not sure? tap next. it starts in “{ZONE_SHORT[DEFAULT_MODE]}”.</Label>}
          </div>
          {phase === 'ask' && (
            <div className={styles.footRow}>
              <button type="button" className={styles.small} onClick={undo}>undo</button>
            </div>
          )}
        </div>
      </div>
    )
  }

  if (!card) return null
  const text = isTextCard(card)
  const lean = fly === 'yes' ? 1 : fly === 'no' ? -1 : Math.max(-1, Math.min(1, dx / SWIPE_AT))
  const transform = fly
    ? `translateX(${fly === 'yes' ? 130 : -130}%) rotate(${fly === 'yes' ? 14 : -14}deg)`
    : `translateX(${dx}px) rotate(${dx / 22}deg)`

  return (
    <div className={styles.root}>
      {top}
      {bar}
      <div className={styles.stage}>
        <div className={styles.behind} aria-hidden="true" />
        <div
          ref={cardRef}
          tabIndex={-1}
          className={`${styles.card}${dragging ? ` ${styles.dragging}` : ''}${fly ? ` ${styles.flying}` : ''}${lean > 0.3 ? ` ${styles.cardYes}` : ''}`}
          style={{ transform }}
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
          aria-label={`${cards.length + 1} of ${total}: ${cardText(card)}`}
        >
          <Picture card={card} stamped={lean > 0.3} />
          {lean > 0.3 && <span className={`${styles.stamp} ${styles.stampYes}`} aria-hidden="true">{text ? 'for me' : 'that’s me'}</span>}
          {lean < -0.3 && <span className={`${styles.stamp} ${styles.stampNo}`} aria-hidden="true">not now</span>}
        </div>
        {text ? <p className={styles.srOnly} aria-live="polite">{cardText(card)}</p> : <p className={styles.caption} aria-live="polite">{card.caption}</p>}
      </div>
      <div className={styles.choices}>
        <button type="button" className={styles.notNow} onClick={() => decide('no')}>← not now</button>
        <button type="button" className={styles.thatsMe} onClick={() => decide('yes')}>{text ? 'for me →' : 'that’s me →'}</button>
      </div>
      <div className={styles.footRow}>
        {cards.length > 0
          ? <button type="button" className={styles.small} onClick={undo}>undo</button>
          : <span />}
        <Label faint>buttons and arrow keys work too</Label>
      </div>
    </div>
  )
}

// ── 4. Your first mandala ─────────────────────────────────────────────────
//   group  groupPicks(cards)
export function SwipeResult({ group, total, onLooksRight, onChange }) {
  // the nine places by mode, as the app draws them (passion in the centre)
  const cells = gridCells(group.ring).map(c => (c.kind === 'need' ? c.group : null))
  const unpicked = group.ring.filter(r => !group.picked.includes(r.id)).map(r => r.id)
  const from = group.seen < total ? `from ${group.seen} of ${total} cards` : `from ${total} cards`
  const said = group.yes
    ? `${from}, you said yes to ${group.yes}, across ${group.needs} ${group.needs === 1 ? 'need' : 'needs'}.`
    : `${from}, you didn’t say yes to any yet.`
  // where the always-kept needs nobody said yes to start: survive, until its
  // three places are full, then the nearest mode with room
  const unpickedModes = [...new Set(group.ring.filter(r => unpicked.includes(r.id)).map(r => r.mode))]
  const startsIn = mode => listWords(group.ring.filter(r => unpicked.includes(r.id) && r.mode === mode).map(r => r.id))
  const always = !unpicked.length ? ''
    : unpickedModes.length === 1
      ? ` ${listWords(unpicked)} ${unpicked.length === 1 ? 'is' : 'are'} always on the mandala, so ${unpicked.length === 1 ? 'it starts' : 'they start'} in “${ZONE_SHORT[unpickedModes[0]]}”.`
      : ` ${listWords(unpicked)} are always on the mandala: ${unpickedModes.map(m => `${startsIn(m)} in “${ZONE_SHORT[m]}”`).join('; ')}.`

  return (
    <div className={styles.root}>
      <BloomMark size={20} />
      <Headline size={60} as="h2" className={styles.resultHead}>your first<br />mandala</Headline>
      <div className={styles.grid} role="list" aria-label="your first mandala">
        {cells.map((c, i) => {
          if (!c) return <div key={i} className={`${styles.cell} ${styles.empty}`} aria-hidden="true" />
          return (
            <div key={i} role="listitem" className={styles.cell} aria-label={`${NEED_BY_ID[c.id].name}, ${ZONE_SHORT[c.mode]}`}>
              <Label faint>{ZONE_SHORT[c.mode]}</Label>
              <b className={styles.needName}>{NEED_BY_ID[c.id].name}</b>
            </div>
          )
        })}
      </div>
      <p className={styles.summary}>{said}{always} you can move anything, any time.</p>
      <div className={styles.benchRow}>
        <span className={styles.benchHead}>on the bench · not right now</span>
        <span className={styles.benchNames}>{group.bench.length ? group.bench.map(id => NEED_BY_ID[id].name).join(', ') : 'nothing'}</span>
      </div>
      <div className={styles.foot}>
        <button type="button" className={styles.primary} onClick={onLooksRight}>looks right →</button>
        <button type="button" className={styles.quiet} onClick={onChange}>change something</button>
      </div>
    </div>
  )
}
