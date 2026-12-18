/* The onboarding picture deck must not ship placeholders. With RELEASE set
   (RELEASE=1 npm run build, or RELEASE=1 npm run ios:sync) this fails while
   any entry in src/screens/Onboarding/flow/swipeDeck.js is still a
   placeholder; without it, it only says how many are left. Runs before every
   build (prebuild). */
import { SWIPE_DECK, deckPlaceholders, isTextCard } from '../src/screens/Onboarding/flow/swipeDeck.js'

const left = deckPlaceholders(SWIPE_DECK)
// text cards (notes to self) have no picture by design and are never counted
const photos = SWIPE_DECK.filter(c => !isTextCard(c)).length
const release = !!process.env.RELEASE && process.env.RELEASE !== '0'

if (left.length && release) {
  console.error(`check-swipe-deck: ${left.length} of ${photos} onboarding pictures are still placeholders; a release can't ship them:\n  ` + left.join('\n  '))
  process.exit(1)
}
console.log(left.length
  ? `check-swipe-deck: ${left.length} of ${photos} pictures are placeholders (fine for now; RELEASE=1 fails on this)`
  : `check-swipe-deck: all ${photos} pictures are real (plus ${SWIPE_DECK.length - photos} text cards)`)
