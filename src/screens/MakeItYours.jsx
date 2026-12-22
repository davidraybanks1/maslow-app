import { cloneElement } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { needsWithPractices, needTarget } from '../lib/todayBloom'
import { placeNeeds, gridCells, GRID_SIZE } from '../lib/mandala'
import { MODE_ORDER } from '../lib/constants'
import { ZONE_SHORT } from './Onboarding/flow/data'
import { useIsDesktop } from '../lib/useIsDesktop'
import { BloomDesk, BloomMark, Headline, Label } from '../components/bloom/index.jsx'
import styles from './MakeItYours.module.css'

const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve']
const inWords = n => WORDS[n] || String(n)

// "nine needs: 1 passion, 2 joy, 3 function, 3 survive." from the needs
// placed on the mandala, by mode (passion, joy, function, survive); a mode
// with none is left out
export function mandalaLine(ring = []) {
  const parts = MODE_ORDER
    .map(mode => [ring.filter(g => g.mode === mode).length, ZONE_SHORT[mode] || mode])
    .filter(([n]) => n > 0)
    .map(([n, word]) => `${n} ${word}`)
  const head = `${inWords(ring.length)} need${ring.length === 1 ? '' : 's'}`
  return parts.length ? `${head}: ${parts.join(', ')}.` : `${head}.`
}

/* "make it yours" (/you; design boards 48-49), behind the profile button: the
   person's mandala (the nine places by mode, each need's name, mode and its
   number a day; a need opens its focus screen) and the rows that set things
   up: their needs, their practices, a rewrite, reminders and the account. The
   screens these open come back here. */
export default function MakeItYours({ state, profileMenu, profileMenuRef }) {
  const navigate = useNavigate()
  const isDesktop = useIsDesktop()

  const ring = placeNeeds(needsWithPractices(state))
  const cells = gridCells(ring)
  const practiceCount = Array.isArray(state.practicesDB) && state.practicesDB.length > 0
    ? state.practicesDB.filter(p => !p.archived_at).length
    : Object.values(state.practices || {}).flat().length

  const profileInitial = ((state.profile?.name || state.email || '?').trim()[0] || '?').toUpperCase()
  const openProfile = page => profileMenuRef?.current?.open(page)
  const account = (
    <button type="button" className={styles.account} onClick={() => openProfile()} aria-label="your account and settings">{profileInitial}</button>
  )
  const back = { state: { returnTo: '/you' } }

  const grid = (
    <div className={styles.grid} role="list" aria-label="my mandala">
      {cells.map((c, i) => {
        if (c.kind === 'empty') return <div key={i} className={`${styles.cell} ${styles.empty}`} aria-hidden="true" />
        const g = c.group
        const word = ZONE_SHORT[g.mode] || g.mode
        const perDay = `${needTarget(g)} a day`
        return (
          <button
            key={i}
            type="button"
            role="listitem"
            className={`${styles.cell} ${styles.needCell}`}
            onClick={() => navigate(`/mandala/${g.need.id}`)}
            aria-label={`${g.need.name}, ${word}, ${perDay}`}
          >
            <span className={styles.needName}>{g.need.name}</span>
            <span className={styles.cellFoot}><Label faint>{word}</Label><Label>{perDay}</Label></span>
          </button>
        )
      })}
    </div>
  )

  const mandala = (
    <section className={styles.mandala} aria-labelledby="you-mandala">
      <Label faint as="h2" id="you-mandala" className={styles.sectionHead}>my mandala</Label>
      {grid}
      <p className={styles.line}>{mandalaLine(ring)}</p>
    </section>
  )

  const rows = (
    <nav className={styles.rows} aria-label="make it yours">
      <button type="button" className={styles.row} onClick={() => navigate('/canvas', back)}>
        <span className={styles.rowName}>my nine needs</span>
        <Label faint>{ring.length} of {GRID_SIZE}</Label>
      </button>
      <button type="button" className={styles.row} onClick={() => navigate('/practices', back)}>
        <span className={styles.rowName}>my practices</span>
        <Label faint>{practiceCount}</Label>
      </button>
      <button type="button" className={styles.row} onClick={() => navigate('/rewrite', back)}>
        <span className={styles.rowName}>rewrite a need</span>
        <span className={styles.arrow} aria-hidden="true">→</span>
      </button>
      <button type="button" className={styles.row} aria-haspopup="dialog" onClick={() => openProfile('reminders')}>
        <span className={styles.rowName}>reminders</span>
        <span className={styles.arrow} aria-hidden="true">→</span>
      </button>
      <button type="button" className={styles.row} aria-haspopup="dialog" onClick={() => openProfile()}>
        <span className={styles.rowName}>account</span>
        <span className={styles.arrow} aria-hidden="true">→</span>
      </button>
    </nav>
  )

  const backLink = <Link to="/today" className={styles.back}>← today</Link>

  return (
    <div className={styles.root}>
      {cloneElement(profileMenu, { hideTrigger: true })}
      {isDesktop ? (
        <BloomDesk
          current={null}
          account={account}
          head={(
            <>
              <div className={styles.deskBack}>{backLink}</div>
              <Headline size={118} className={styles.deskHeadline}>make it yours</Headline>
            </>
          )}
          foot={rows}
        >
          <div className={styles.deskMain}>{mandala}</div>
        </BloomDesk>
      ) : (
        <div className={styles.phone}>
          <div className={styles.phoneTop}>
            <BloomMark />
            {account}
          </div>
          <div className={styles.phoneBack}>{backLink}</div>
          <Headline size={64} className={styles.phoneHeadline}>make it yours</Headline>
          {mandala}
          {rows}
        </div>
      )}
    </div>
  )
}
