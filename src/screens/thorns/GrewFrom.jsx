import { createContext, useContext } from 'react'
import { Link } from 'react-router-dom'
import { shortDate } from '../../lib/bloom'
import { useThorns } from './useThorns'
import { thornPath } from './thornWords'

/* The signed-in person's state, for the one place outside thorns that knows
   of them: the foot of an opened rose. It is given (App) only for an
   account that has thorns switched on; for anyone else it is null, nothing
   is asked for and nothing is drawn. */
export const ThornsFor = createContext(null)

/* "grew from a thorn, dec 28" and "see it →", in the foot of an opened rose
   that a fairer thought was kept as (phase 52c). In the card's own colour:
   it wears the class it is given. Only in the card that is open, never the
   one beside it during a swipe (OpenCard draws it for that one alone).
   Nothing of the thorn is here but its day. */
export default function GrewFrom({ roseId, className = '' }) {
  const state = useContext(ThornsFor)
  const { on, thorns } = useThorns(state)
  if (!on || !roseId) return null
  const thorn = thorns.find(t => t.rose_id === roseId)
  if (!thorn) return null
  return (
    <span className={className} data-grew-from="">
      grew from a thorn, {shortDate(thorn.date_key || thorn.created_at)}
      {' · '}
      <Link to={thornPath(thorn.id)} style={{ color: 'inherit', textUnderlineOffset: 3, display: 'inline-block', padding: '8px 0', margin: '-8px 0' }} data-see-thorn="">see it →</Link>
    </span>
  )
}
