import { useState } from 'react'
import {
  TYPES, typeOf, defaultConfig, sanitizeConfig, isConfigComplete, MAX_MINUTES, MAX_ITEM_REMINDERS, fmtTime,
} from '../lib/practiceTypes'
import { TIME_RE } from '../lib/constants'
import { isNative, checkNotifPermission, requestNotifPermission } from '../lib/native'
import PracticeIcon from './PracticeIcon'
import Sheet from './Sheet'
import sp from './Sheet.module.css'
import styles from './PracticeSheet.module.css'

const optList = f => f.opts.map(o => (typeof o === 'object' ? o : { v: o, t: `${o}${f.unit || ''}` }))

function ChipRow({ items, onPick, prefix = '+ ' }) {
  return (
    <div className={styles.chips}>
      {items.map(s => (
        <button type="button" key={s} className={styles.chip} onClick={() => onPick(s)}>{prefix}{s}</button>
      ))}
    </div>
  )
}

// One checklist item's reminder, at the end of its row: "remind" opens the
// phone's own time picker; once set it reads as the time (muted), and tapping
// the time clears it.
function RemindControl({ index, time, picking, onPick, onSet, onClear }) {
  if (time) {
    return (
      <button type="button" className={styles.remindSet} aria-label={`clear the ${fmtTime(time)} reminder for item ${index + 1}`} onClick={onClear}>
        {fmtTime(time)}
      </button>
    )
  }
  if (picking) {
    return (
      <input
        type="time"
        className={styles.remindInput}
        aria-label={`reminder time for item ${index + 1}`}
        autoFocus
        onChange={e => { if (TIME_RE.test(e.target.value)) onSet(e.target.value) }}
        onBlur={() => onPick(null)}
      />
    )
  }
  return (
    <button type="button" className={styles.remind} aria-label={`remind me about item ${index + 1}`} onClick={() => onPick(index)}>remind</button>
  )
}

function Field({ field, value, onChange, times, onTimes, onWantRemind }) {
  const f = field
  const [picking, setPicking] = useState(null)
  if (f.kind === 'text') {
    return (
      <div className={styles.field}>
        <div className={styles.eyebrow}>{f.label}</div>
        <input
          className={styles.input}
          value={value}
          onChange={e => onChange(e.target.value)}
          maxLength={80}
          placeholder={f.ph || ''}
          autoComplete="off"
          aria-label={f.label}
        />
        <div className={styles.hint}>{f.hint}</div>
        {f.sugg && <ChipRow items={f.sugg} onPick={onChange} />}
      </div>
    )
  }
  if (f.kind === 'steps') {
    const list = value
    // checklist items carry a parallel list of reminder times: every add,
    // remove and move below changes both together, so they stay aligned
    const withTimes = Array.isArray(times)
    const tl = withTimes ? list.map((_, i) => times[i] ?? null) : null
    const set = (next, nextTimes) => {
      onChange(next)
      if (withTimes) onTimes(nextTimes ?? next.map((_, i) => tl[i] ?? null))
    }
    const addIdea = s => {
      const i = list.findIndex(x => !x.trim())
      if (i === -1) { if (list.length < f.max) set([...list, s], withTimes ? [...tl, null] : undefined) }
      else set(list.map((x, j) => (j === i ? s : x)))
    }
    const setTime = (i, t) => onTimes(tl.map((x, j) => (j === i ? t : x)))
    const wantRemind = async i => { if (await onWantRemind()) setPicking(i) }
    return (
      <div className={styles.field}>
        <div className={styles.eyebrow}>{f.label} <i>{list.length}/{f.max}</i></div>
        {list.map((s, i) => (
          <div key={i} className={`${styles.stepRow} ${f.ordered ? '' : styles.stepRowFlat}${withTimes ? ` ${styles.stepRowRemind}` : ''}`}>
            <span className={styles.stepN}>{f.ordered ? i + 1 : '·'}</span>
            <input
              className={styles.input}
              value={s}
              maxLength={60}
              placeholder={i === 0 ? f.ph : (f.ordered ? 'then…' : f.ph)}
              autoComplete="off"
              aria-label={`${f.ordered ? 'step' : 'item'} ${i + 1}`}
              onChange={e => set(list.map((x, j) => (j === i ? e.target.value : x)))}
            />
            {withTimes && (
              <RemindControl
                index={i}
                time={tl[i]}
                picking={picking === i}
                onPick={j => (j === null ? setPicking(null) : wantRemind(j))}
                onSet={t => { setTime(i, t); setPicking(null) }}
                onClear={() => setTime(i, null)}
              />
            )}
            {f.ordered && (
              <button type="button" className={styles.mini} aria-label="move step up" disabled={i === 0}
                onClick={() => {
                  const a = [...list]; [a[i - 1], a[i]] = [a[i], a[i - 1]]
                  const t = withTimes ? [...tl] : undefined
                  if (t) [t[i - 1], t[i]] = [t[i], t[i - 1]]
                  set(a, t)
                }}>↑</button>
            )}
            <button type="button" className={styles.mini} aria-label="remove" disabled={list.length === 1}
              onClick={() => {
                const a = list.filter((_, j) => j !== i)
                const t = withTimes ? tl.filter((_, j) => j !== i) : undefined
                set(a.length ? a : [''], a.length ? t : (withTimes ? [null] : undefined))
              }}>×</button>
          </div>
        ))}
        {list.length < f.max && (
          <>
            <button type="button" className={styles.link} onClick={() => set([...list, ''], withTimes ? [...tl, null] : undefined)}>
              + add {f.ordered ? 'a step' : 'an item'}
            </button>
            <div className={styles.hint} style={{ marginTop: 6 }}>ideas</div>
            <ChipRow items={f.sugg} onPick={addIdea} />
          </>
        )}
      </div>
    )
  }
  if (f.kind === 'choice') {
    const list = optList(f)
    const isCustom = f.custom && !list.some(o => String(o.v) === String(value))
    return (
      <div className={styles.field}>
        <div className={styles.eyebrow}>{f.label}</div>
        <div className={styles.row}>
          {list.map(o => (
            <button type="button" key={String(o.v)} className={styles.chip}
              aria-pressed={String(o.v) === String(value)} onClick={() => onChange(o.v)}>{o.t}</button>
          ))}
          {f.custom && (
            <>
              <input
                className={`${styles.input} ${styles.num}`}
                inputMode="numeric"
                placeholder="other"
                aria-label={`${f.label}, other`}
                value={isCustom ? value : ''}
                onChange={e => {
                  const n = parseInt(e.target.value, 10)
                  if (n > 0) onChange(Math.min(n, MAX_MINUTES))
                }}
              />
              <span className={styles.hint} style={{ margin: 0 }}>min</span>
            </>
          )}
        </div>
        {f.hint && <div className={styles.hint}>{f.hint}</div>}
      </div>
    )
  }
  if (f.kind === 'stepper') {
    return (
      <div className={styles.field}>
        <div className={styles.eyebrow}>{f.label}</div>
        <div className={styles.stepper}>
          <button type="button" className={styles.mini} aria-label="fewer" onClick={() => onChange(Math.max(f.min, value - 1))}>−</button>
          <b>{value}</b>
          <button type="button" className={styles.mini} aria-label="more" onClick={() => onChange(Math.min(f.max, value + 1))}>+</button>
        </div>
        {f.hint && <div className={styles.hint}>{f.hint}</div>}
      </div>
    )
  }
  // window
  return (
    <div className={styles.field}>
      <div className={styles.eyebrow}>{f.label}</div>
      <div className={styles.timeRow}>
        from
        <input className={styles.input} type="time" value={value.from} aria-label="from"
          onChange={e => onChange({ ...value, from: e.target.value })} />
        until
        <input className={styles.input} type="time" value={value.until} aria-label="until"
          onChange={e => onChange({ ...value, until: e.target.value })} />
      </div>
      {f.hint && <div className={styles.hint}>{f.hint}</div>}
    </div>
  )
}

// needs: [{ id, name }] the person can file this under; fullNeeds: ids at the cap.
// initial: { kind?, needId?, name?, config?, editing? }
// onArchive: when given (and editing), the sheet also offers "archive", the one stop for everything.
// itemRemindersElsewhere: item reminders already set on the person's other
// checklists, so this one stops at MAX_ITEM_REMINDERS across them all.
// remindersEnabled / onRemindersOn: the app's own reminders switch (Settings).
// Item reminders only ring while it is on, so a checklist with a time (or a
// "remind" just tapped) says so while it is off, and offers to turn it on.
export default function PracticeSheet({ needs, fullNeeds = [], initial = {}, onSave, onArchive, onClose, itemRemindersElsewhere = 0, remindersEnabled = null, onRemindersOn }) {
  const [remindNote, setRemindNote] = useState(null) // 'cap' | 'denied' | null
  const [remindTouched, setRemindTouched] = useState(false)
  const editing = !!initial.editing
  const [kind, setKind] = useState(initial.kind || null)
  const [needId, setNeedId] = useState(initial.needId || null)
  const [name, setName] = useState(initial.name || '')
  const [confirmArchive, setConfirmArchive] = useState(false)
  const [vals, setVals] = useState(() => (initial.kind
    ? { ...defaultConfig(initial.kind), ...(initial.config || {}) }
    : {}))

  function pickKind(id) {
    setKind(id)
    setVals(defaultConfig(id))
  }

  const t = kind ? typeOf(kind) : null
  const needFull = !editing && needId && fullNeeds.includes(needId)
  const canSave = !!kind && !!needId && !needFull && name.trim().length > 0 && isConfigComplete(kind, vals)

  // Before a "remind" opens its picker: is there room under the cap, and may
  // the phone show notifications? Asked the way practice reminders ask; when
  // it's a no, the time is still kept and the line says where to turn it on.
  async function wantRemind() {
    setRemindTouched(true)
    const here = (vals.times || []).filter(Boolean).length
    if (itemRemindersElsewhere + here >= MAX_ITEM_REMINDERS) { setRemindNote('cap'); return false }
    setRemindNote(null)
    if (isNative()) {
      let perm = await checkNotifPermission()
      if (perm === 'prompt') perm = await requestNotifPermission()
      if (perm === 'denied') setRemindNote('denied')
    }
    return true
  }

  // "turn on": the same as the switch in Settings. On the phone it asks for
  // permission first if it hasn't been asked, and only turns on if allowed.
  async function turnRemindersOn() {
    if (!onRemindersOn) return
    if (!isNative()) { onRemindersOn(true); return }
    let perm = await checkNotifPermission()
    if (perm === 'prompt') perm = await requestNotifPermission()
    if (perm === 'granted') onRemindersOn(true)
    else if (perm === 'denied') setRemindNote('denied')
  }

  function save() {
    if (!canSave) return
    onSave({ needId, label: name.trim(), kind, config: sanitizeConfig(kind, vals) })
  }

  // the label row: "new practice", and the need once there is one
  const needLabel = needs.find(n => n.id === needId)?.name
  const kicker = `${editing ? 'edit' : 'new practice'}${needLabel ? ` · ${needLabel}` : ''}`

  if (!t) {
    return (
      <Sheet variant="flush" kicker={kicker} label="New practice" onClose={onClose}>
        <h2 className={sp.head}>what type of practice is it?</h2>
        <p className={sp.sub}>pick the one that fits. you can change it.</p>
        <div className={sp.choices}>
          {TYPES.map(ty => (
            <button type="button" key={ty.id} className={`${sp.choice} ${styles.typeRow}`} onClick={() => pickKind(ty.id)}>
              <span className={styles.glyph}><PracticeIcon kind={ty.id} size={18} flat color="var(--bloom-ink)" /></span>
              <span className={styles.typeText}>
                <span className={styles.typeName}>{ty.label}</span>
                <span className={styles.typeBlurb}>{ty.blurb}</span>
              </span>
            </button>
          ))}
        </div>
        <button type="button" className={sp.plain} onClick={onClose}>not now</button>
      </Sheet>
    )
  }

  return (
    <Sheet variant="flush" kicker={kicker} label={editing ? `Edit ${t.noun}` : `New ${t.noun}`} onClose={onClose}>
      <div className={styles.top}>
        <span className={`${styles.glyph} ${styles.glyphBig}`}><PracticeIcon kind={t.id} size={24} flat color="var(--bloom-ink)" /></span>
        <h2 className={`${sp.head} ${styles.head}`}>{editing ? `edit ${t.noun}.` : `a new ${t.noun}.`}</h2>
      </div>
      <p className={styles.sub}>
        {t.blurb}
        {' '}<button type="button" className={styles.link} onClick={() => setKind(null)}>change type</button>
      </p>
      {!editing && (
        <div className={styles.field}>
          <div className={styles.eyebrow}>under which need?</div>
          <div className={styles.row}>
            {needs.map(n => (
              <button type="button" key={n.id} className={styles.chip} aria-pressed={needId === n.id}
                onClick={() => setNeedId(n.id)}>{n.name}</button>
            ))}
          </div>
          {needFull && <div className={styles.note}>that need already has 10 practices.</div>}
        </div>
      )}
      <div className={styles.field}>
        <div className={styles.eyebrow}>name</div>
        <input
          className={`${sp.field} ${styles.nameInput}`}
          value={name}
          onChange={e => setName(e.target.value)}
          maxLength={80}
          autoComplete="off"
          placeholder="what do you call it?"
          aria-label="name"
        />
      </div>
      {t.fields.map(f => {
        const remindable = kind === 'checklist' && f.k === 'items' && vals.reset !== 'daily'
        return (
          <div key={f.k}>
            <Field
              field={f}
              value={vals[f.k]}
              onChange={v => setVals(prev => ({ ...prev, [f.k]: v }))}
              times={remindable ? (vals.times || []) : undefined}
              onTimes={ts => { setVals(prev => ({ ...prev, times: ts })); if (remindNote === 'cap') setRemindNote(null) }}
              onWantRemind={wantRemind}
            />
            {remindable && remindNote === 'cap' && <div className={styles.note} role="status">that’s the most reminders for now.</div>}
            {remindable && remindNote === 'denied' && <div className={styles.note} role="status">enable in ios settings</div>}
            {remindable && remindersEnabled !== true && (remindTouched || (vals.times || []).some(Boolean)) && (
              <div className={styles.note} role="status">
                reminders are off in the bloom scroll, so this won’t ring yet.{' '}
                {onRemindersOn && <button type="button" className={styles.noteBtn} onClick={turnRemindersOn}>turn on</button>}
                <br />it also brings back your daily mood prompts.
              </div>
            )}
          </div>
        )
      })}
      <button type="button" className={`${sp.solid} ${styles.save}`} disabled={!canSave} onClick={save}>
        {editing ? 'save changes' : 'save'}
      </button>
      <button type="button" className={sp.plain} onClick={onClose}>not now</button>
      {editing && onArchive && (
        <div className={styles.archive}>
          <button
            type="button"
            className={sp.underline}
            data-armed={confirmArchive || undefined}
            onClick={() => { if (confirmArchive) onArchive(); else setConfirmArchive(true) }}
          >
            {confirmArchive ? 'tap again to archive' : 'archive this practice'}
          </button>
          <div className={sp.note}>it stops appearing on Today. its history is kept.</div>
        </div>
      )}
    </Sheet>
  )
}
