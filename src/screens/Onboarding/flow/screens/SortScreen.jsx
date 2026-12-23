import { useEffect, useRef, useState } from 'react'
import styles from '../Flow.module.css'
import ScreenLayout from '../ScreenLayout'
import {
  FLOW_NEEDS, ZONES, ZONE_SHORT, NEED_DESCS, SORT_COPY, emptyPlaced, isZoneDisabled, isZoneFull, zoneCountLabel,
} from '../data'
import { hapticTick } from '../../../../lib/native'

const reducedMotion = () =>
  typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches

function zoneOf(placed, id) {
  return ZONES.find(z => placed[z.key].includes(id))?.key || null
}

// Sorting: every need in one long list, each with its description. Tapping a
// need opens its five lines under it; picking one places it. A first placement
// opens the next unsorted need; changing one already sorted just closes it.
// Nothing moves on by itself at the end: continue hands the sort up.
// `initial` (optional) starts the sort already filled in: the picture deck's
// "change something" opens it with what the swipes placed.
export default function SortScreen({ onProgress, onDone, initial }) {
  const [placed, setPlaced] = useState(() => initial || emptyPlaced())
  const [open, setOpen] = useState(null)
  const headRef = useRef(null)
  const listRef = useRef(null)
  const rowRefs = useRef({})
  // where focus (and, for an opened row, the scroll) goes after the next render
  const pending = useRef(null)

  const sortedCount = Object.values(placed).reduce((n, list) => n + list.length, 0)
  const allSorted = sortedCount === FLOW_NEEDS.length
  useEffect(() => { onProgress(sortedCount) }, [sortedCount, onProgress])

  useEffect(() => {
    const p = pending.current
    if (!p) return
    pending.current = null
    const row = rowRefs.current[p.id]
    if (!row) return
    row.querySelector('button')?.focus({ preventScroll: true })
    if (p.reveal) reveal(row)
  }, [open, placed])

  // Bring an opened row, with its lines, fully into view below the pinned header.
  function reveal(row) {
    const body = listRef.current?.parentElement
    if (!body) return
    const headH = headRef.current ? headRef.current.offsetHeight : 0
    const top = row.getBoundingClientRect().top - body.getBoundingClientRect().top + body.scrollTop
    const bottom = top + row.offsetHeight
    const viewTop = body.scrollTop + headH
    const viewBottom = body.scrollTop + body.clientHeight
    let target = null
    if (top < viewTop) target = top - headH
    else if (bottom > viewBottom) target = Math.min(top - headH, bottom - body.clientHeight)
    if (target !== null) body.scrollTo({ top: Math.max(0, target), behavior: reducedMotion() ? 'auto' : 'smooth' })
  }

  function toggle(id) {
    if (open === id) {
      setOpen(null)
      return
    }
    setOpen(id)
    pending.current = { id, reveal: true }
  }

  function close(id) {
    setOpen(null)
    pending.current = { id, reveal: false }
  }

  function pick(need, zone) {
    const from = zoneOf(placed, need.id)
    if (from === zone.key) { close(need.id); return }
    const next = { ...placed }
    if (from) next[from] = placed[from].filter(x => x !== need.id)
    next[zone.key] = [...placed[zone.key], need.id]
    setPlaced(next)
    hapticTick()
    if (from) { close(need.id); return }
    // first time sorted: open the next unsorted need after it, wrapping round
    const i = FLOW_NEEDS.findIndex(n => n.id === need.id)
    const after = [...FLOW_NEEDS.slice(i + 1), ...FLOW_NEEDS.slice(0, i)]
    const nextNeed = after.find(n => !zoneOf(next, n.id))
    if (nextNeed) {
      setOpen(nextNeed.id)
      pending.current = { id: nextNeed.id, reveal: true }
    } else {
      close(need.id)
    }
  }

  function onRowKey(e, id) {
    if (e.key === 'Escape' && open === id) {
      e.preventDefault()
      close(id)
    }
  }

  // Up and down move between the lines of the open row.
  function onOptionsKey(e) {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    const opts = [...e.currentTarget.querySelectorAll('[role="radio"]')]
    const i = opts.indexOf(document.activeElement)
    if (i === -1) return
    e.preventDefault()
    opts[(i + (e.key === 'ArrowDown' ? 1 : opts.length - 1)) % opts.length].focus()
  }

  return (
    <ScreenLayout
      counter={`${sortedCount} / ${FLOW_NEEDS.length}`}
      cta={{ label: 'continue', disabled: !allSorted, onClick: () => onDone(placed) }}
    >
      <div className={styles.sortTop} ref={headRef}>
        <h1 className={styles.sortTitle}>{SORT_COPY.title}</h1>
        <p className={styles.sortHint} aria-live="polite">{allSorted ? SORT_COPY.hintDone : SORT_COPY.hint}</p>
      </div>

      <ul className={styles.sortList} ref={listRef}>
        {FLOW_NEEDS.map(need => {
          const at = zoneOf(placed, need.id)
          const isOpen = open === need.id
          const optsId = `sort-opts-${need.id}`
          return (
            <li
              key={need.id}
              ref={el => { rowRefs.current[need.id] = el }}
              className={`${styles.sortRow}${isOpen ? ` ${styles.sortRowOpen}` : ''}`}
              onKeyDown={e => onRowKey(e, need.id)}
            >
              <div className={styles.sortRowInner}>
                <button
                  type="button"
                  className={styles.sortNeed}
                  aria-expanded={isOpen}
                  aria-controls={isOpen ? optsId : undefined}
                  onClick={() => toggle(need.id)}
                >
                  <span className={styles.sortName}>{need.name}</span>
                  <span className={styles.sortStatus}>
                    {at ? (
                      <>
                        <span className={`${styles.sortDot} ${styles[`dot_${at}`]}`} aria-hidden="true" />
                        <span className={styles.sortTag}>{ZONE_SHORT[at]}</span>
                      </>
                    ) : (
                      <>
                        <span className={`${styles.sortDot} ${styles.dotTodo}`} aria-hidden="true" />
                        {!isOpen && <span className={`${styles.sortTag} ${styles.sortTagTodo}`}>sort</span>}
                        {isOpen && <span className={styles.srOnly}>not sorted</span>}
                      </>
                    )}
                  </span>
                  <span className={styles.sortDesc}>{NEED_DESCS[need.id]}</span>
                </button>

                {isOpen && (
                  <div
                    id={optsId}
                    role="radiogroup"
                    aria-label={`Where ${need.name} sits for you`}
                    className={styles.sortOpts}
                    onKeyDown={onOptionsKey}
                  >
                    {ZONES.map(zone => {
                      const current = at === zone.key
                      const notHere = isZoneDisabled(need, zone)
                      const full = !notHere && !current && isZoneFull(zone, placed)
                      const off = notHere || full
                      const capped = zone.cap !== Infinity
                      return (
                        <button
                          key={zone.key}
                          type="button"
                          role="radio"
                          aria-checked={current}
                          aria-disabled={off || undefined}
                          className={`${styles.sortOpt}${off ? ` ${styles.sortOptOff}` : ''}${current ? ` ${styles.sortOptOn}` : ''}`}
                          onClick={off ? undefined : () => pick(need, zone)}
                        >
                          <span className={`${styles.sortDot} ${styles[`dot_${zone.key}`]}`} aria-hidden="true" />
                          <span className={styles.sortOptText}>
                            <span className={styles.sortOptLabel}>{zone.label}</span>
                            {notHere && (
                              <span className={styles.sortOptWhy}>
                                {need.id === 'rest' && zone.key !== 'unassigned' ? `rest tops out at ${ZONE_SHORT.nourishment}` : 'not available for this need'}
                              </span>
                            )}
                          </span>
                          {capped && (
                            <span className={styles.sortOptCount}>
                              {zoneCountLabel(zone, placed)}
                            </span>
                          )}
                        </button>
                      )
                    })}
                  </div>
                )}
              </div>
            </li>
          )
        })}
      </ul>
    </ScreenLayout>
  )
}
