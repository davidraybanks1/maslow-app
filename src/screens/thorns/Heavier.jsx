import { useEffect, useRef } from 'react'
import s from './Thorns.module.css'

export const CHAT_988 = 'https://chat.988lifeline.org/'

/* "this might need a person, not a page" (phase 52b, phone 10): the way out
   that is on every step. Three ways to reach a person, and a note for
   anyone outside the US. Everything here is on the device: it works with no
   signal, and nothing about it being opened is stored, counted or sent.
     desk      a desktop: the numbers are written out and can be copied, and
               there is a link to the lifeline's chat
     onBack    "back to my page": to the step it came from
     ask       shown before anything else because of the thought (lib/
               heavier): "keep it and stop" first, "keep going" second. It
               never says why it is shown.
     onStop, onGoOn  what those two do */
export default function Heavier({ desk = false, onBack, ask = false, onStop, onGoOn }) {
  const head = useRef(null)
  useEffect(() => { head.current?.focus({ preventScroll: true }) }, [])
  const row = (href, name, line, number) => (
    <li>
      <a className={s.wayRow} href={href} data-heavier-way={name}>
        <span className={s.wayWords}>
          <span className={s.wayName}>{name}</span>
          <span className={s.wayLine}>{line}</span>
        </span>
        {desk && number ? <span className={s.wayNumber}>{number}</span> : <span aria-hidden="true">→</span>}
      </a>
    </li>
  )
  return (
    <>
      <div className={s.scroll} data-heavier="">
        <h1 className={s.heavyHead} tabIndex={-1} ref={head}>this might need a person, not a page.</h1>
        <p className={s.heavyText}>some thoughts are too heavy to pick apart alone. you can stop here. what you wrote is kept.</p>
        <ul className={s.ways}>
          {row('tel:988', 'call 988', 'suicide and crisis lifeline, us. any hour.', '988')}
          {row('sms:988', 'text 988', 'if you’d rather not talk.', '988')}
          {row('sms:', 'someone you know', 'start a message to them')}
          {desk && (
            <li>
              <a className={s.wayRow} href={CHAT_988} target="_blank" rel="noopener noreferrer" data-heavier-way="chat">
                <span className={s.wayWords}>
                  <span className={s.wayName}>chat with 988</span>
                  <span className={s.wayLine}>chat.988lifeline.org, in a new tab</span>
                </span>
                <span aria-hidden="true">→</span>
              </a>
            </li>
          )}
        </ul>
        <p className={s.heavyNote}>outside the us, look up a crisis line where you are. if you’re in danger right now, call your local emergency number.</p>
      </div>
      <div className={s.foot}>
        {ask ? (
          <div className={s.heavyButtons}>
            <button type="button" className={s.big} onClick={onStop} data-heavier-stop="">keep it and stop</button>
            <button type="button" className={s.second} onClick={onGoOn} data-heavier-on="">keep going</button>
          </div>
        ) : (
          <button type="button" className={s.big} onClick={onBack} data-heavier-back="">back to my page</button>
        )}
      </div>
    </>
  )
}
