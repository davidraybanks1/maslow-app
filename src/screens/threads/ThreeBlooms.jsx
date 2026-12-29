import { useState } from 'react'
import { Link } from 'react-router-dom'
import { shortDate } from '../../lib/bloom'
import { tileKind, tileText, tileMarks, linkFace } from '../../lib/todayBloom'
import { TYPE } from '../../lib/scrollWall'
import { overlayText } from '../../lib/overlay'
import { Tile, openAdd } from '../../components/bloom/index.jsx'
import SectionHead from '../today/SectionHead'
import s from './LookBack.module.css'

// what a screen reader hears for a tile with nothing but a picture or a sound
// on its face (the wall's own wording)
function faceLabel(row) {
  const kind = tileKind(row)
  if (kind === 'photo') return [overlayText(row.overlay) || 'photo', shortDate(row.date_key || row.created_at)].filter(Boolean).join(', ')
  if (kind === 'sound') return ['sound', `${Math.round((row.audio_ms || 0) / 1000)} seconds`, (row.entry || '').trim()].filter(Boolean).join(', ')
  return undefined
}

/* One bloom in a box of a set size, drawn as the wall draws it (Tile, bare:
   nothing on its face but its content, words at the largest type that fits,
   fading if they do not all fit). A tap opens it (onOpen); without onOpen
   it is only the picture, for something else to be the control.
     shape   the wall shape whose type sizes its words take ('T': one column,
             two rows, the nearest to a tall narrow tile) */
//   fitted  false: the words keep the type the caller's own styles give them
//           (a need's tile on all blooms, where they end above its label)
export function BloomTile({ row, onOpen, shape = 'T', className = '', style, fitted = true }) {
  const [cut, setCut] = useState(false)
  const kind = tileKind(row)
  const fitType = fitted ? (TYPE[kind]?.[shape] || (kind === 'quote' ? TYPE.entry[shape] : undefined)) : undefined
  return (
    <Tile
      kind={kind}
      bg={row.tile_bg || undefined}
      marks={tileMarks(row)}
      text={tileText(row)}
      link={kind === 'link' ? linkFace(row) : undefined}
      imageUrl={row.image_url || undefined}
      overlay={row.overlay || undefined}
      peaks={row.audio_peaks || undefined}
      ms={row.audio_ms || undefined}
      bare
      dark
      narrow
      fit="small"
      fitType={fitType}
      cut={!!fitType && cut}
      onCut={fitType ? setCut : undefined}
      label={faceLabel(row)}
      onOpen={onOpen ? () => onOpen(row) : undefined}
      className={className}
      style={style}
    />
  )
}

/* Blooms on Threads (phase 43b): the section's header with "all blooms →" at
   its right, then three of the person's blooms in one row, 168px tall. Which
   three is the page's to decide (they change on each visit). Fewer than
   three: what there is. None: one dashed "+ add a bloom" in their place. */
export default function ThreeBlooms({ blooms = [], loaded, onOpen, desk = false }) {
  return (
    <section aria-labelledby="threads-blooms" data-three-blooms="">
      <SectionHead id="threads-blooms" desk={desk} action={<Link to="/threads/blooms" state={{ from: 'threads' }} className={s.all}>all blooms →</Link>}>blooms</SectionHead>
      <div className={s.three}>
        {blooms.map(row => (
          <div key={row.id} data-bloom-tile={row.id}>
            <BloomTile row={row} onOpen={onOpen} className={s.threeTile} />
          </div>
        ))}
        {loaded && blooms.length === 0 && (
          <button type="button" className={s.addBloom} onClick={() => openAdd()}>+ add a bloom</button>
        )}
      </div>
    </section>
  )
}
