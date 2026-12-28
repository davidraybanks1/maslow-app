import { cloneElement } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useIsDesktop } from '../../lib/useIsDesktop'
import { BloomDesk, BloomMark, Label } from '../../components/bloom/index.jsx'
import s from './LookBack.module.css'
import SignalBar from '../../components/bloom/SignalBar'

/* The frame the pages under Threads share (a tag's page, all blooms): on a
   phone the pinned top bar with today's date and the account square, then
   the page; on a desktop the side panel with `side` in it and the page in
   the main column. The bottom bar is the app's.
     side   what the desktop's side panel says (the page's name) */
export default function ThreadsFrame({ state, profileMenu, profileMenuRef, side = null, children }) {
  const isDesktop = useIsDesktop()
  const profileInitial = ((state.profile?.name || state.email || '?').trim()[0] || '?').toUpperCase()
  const account = (
    <button type="button" className={s.account} onClick={() => profileMenuRef?.current?.open()} aria-label="your account and settings">
      {profileInitial}
    </button>
  )
  const nowLabel = new Date().toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }).toLowerCase().replace(/,/g, ' ·')
  return (
    <div className={s.root}>
      {profileMenu && cloneElement(profileMenu, { hideTrigger: true })}
      {isDesktop ? (
        <BloomDesk current="threads" account={account} head={side}>
          <div className={s.main}>
            <Label faint as="p" className={s.deskDate}>{nowLabel}</Label>
            {children}
          </div>
        </BloomDesk>
      ) : (
        <div className={s.phone}>
          <div className={s.phoneTop} data-top-bar="">
            <BloomMark />
            <span className={s.phoneTopRight}><Label faint>{nowLabel}</Label>{account}</span>
          </div>
          <SignalBar />
          {children}
        </div>
      )}
    </div>
  )
}

/* "← threads": a step back when the page was come to from Threads (so
   Threads is as it was left: the same row open, the same place); otherwise
   to Threads afresh. */
export function BackToThreads() {
  const location = useLocation()
  const navigate = useNavigate()
  const from = location.state?.from
  // (a need's page come to from all blooms steps back there, and says so)
  const blooms = from === 'blooms'
  return <Link to={blooms ? '/threads/blooms' : '/threads'} className={s.backLink} onClick={e => { if (from) { e.preventDefault(); navigate(-1) } }}>{blooms ? '← blooms' : '← threads'}</Link>
}
