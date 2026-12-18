// The onboarding picture deck: one entry per picture, in the order they are
// dealt. Edit the deck here, nowhere else.
//
//   id           stable id; it is what users.onboarding_picks records, so never
//                reuse one for a different picture
//   file         the picture, under public/ (e.g. '/onboarding/walk.jpg'), or
//                null while it is still a placeholder
//   need         the need the picture points to (an id from FLOW_NEEDS)
//   caption      one line, shown under the picture
//   placeholder  a CSS gradient drawn in place of the picture, labelled
//                "placeholder" on screen. PLACEHOLDER: remove it (and set
//                `file`) once David supplies a licensed picture. A release
//                build fails while any entry still has one:
//                RELEASE=1 npm run build (scripts/check-swipe-deck.mjs).
//
// No picture is a test of anything: the deck is a place to start, and every
// pick can be moved afterwards.

export const DECK_VERSION = 'placeholder-1'

const G = {
  meadow: 'linear-gradient(180deg, #b1cdd8 0%, #dce6c6 45%, #7ba463 46%, #47703f 100%)',
  wheat:  'linear-gradient(112deg, #f6e2b0 0 30%, #eccf8c 30% 46%, #f3dca0 46% 62%, #dcb86c 62%)',
  clay:   'linear-gradient(180deg, #f0dcbd 0%, #dec197 55%, #d3623a 56%, #a04a2c 100%)',
  dusk:   'linear-gradient(180deg, #34428c 0%, #b25a8a 48%, #fb9f66 80%, #fbdc92 100%)',
  slate:  'linear-gradient(160deg, #cfd4d8 0%, #9aa5ad 50%, #5d6a73 100%)',
  rose:   'linear-gradient(200deg, #f4d6cf 0%, #e7a99b 55%, #b9675a 100%)',
}

export const SWIPE_DECK = [
  { id: 'walk',        file: null, need: 'movement',   caption: 'a long walk with no destination',            placeholder: G.meadow },
  { id: 'dinner',      file: null, need: 'nutrition',  caption: 'cooking a real dinner from scratch',          placeholder: G.clay },
  { id: 'table',       file: null, need: 'community',  caption: 'a table full of friends',                     placeholder: G.wheat },
  { id: 'notebook',    file: null, need: 'reflection', caption: 'a notebook and a quiet hour',                 placeholder: G.slate },
  { id: 'nap',         file: null, need: 'rest',       caption: 'a nap on a slow afternoon',                   placeholder: G.dusk },
  { id: 'museum',      file: null, need: 'beauty',     caption: 'a gallery on a quiet morning',                placeholder: G.rose },
  { id: 'boardgame',   file: null, need: 'play',       caption: 'a board game that runs late',                 placeholder: G.wheat },
  { id: 'summit',      file: null, need: 'thrill',     caption: 'the top of a hard climb',                     placeholder: G.meadow },
  { id: 'made-bed',    file: null, need: 'dwelling',   caption: 'a freshly made bed',                          placeholder: G.slate },
  { id: 'long-talk',   file: null, need: 'intimacy',   caption: 'a long talk with someone who knows you',      placeholder: G.dusk },
  { id: 'savings',     file: null, need: 'money',      caption: 'watching your savings grow',                  placeholder: G.clay },
  { id: 'sweat',       file: null, need: 'movement',   caption: 'sweating through something hard',             placeholder: G.rose },
  { id: 'water',       file: null, need: 'nutrition',  caption: 'a full glass of water first thing',           placeholder: G.slate },
  { id: 'neighbour',   file: null, need: 'community',  caption: 'a neighbour who knows your name',             placeholder: G.meadow },
  { id: 'lights-out',  file: null, need: 'rest',       caption: 'lights out early, phone in another room',     placeholder: G.dusk },
  { id: 'evening',     file: null, need: 'beauty',     caption: 'the light at the end of the day',             placeholder: G.wheat },
  { id: 'drive-home',  file: null, need: 'reflection', caption: 'thinking it over on the drive home',          placeholder: G.clay },
  { id: 'just-for-fun',file: null, need: 'play',       caption: 'making something just for fun',               placeholder: G.rose },
  { id: 'new-thing',   file: null, need: 'thrill',     caption: 'saying yes to something new',                 placeholder: G.slate },
  { id: 'held',        file: null, need: 'intimacy',   caption: 'being held',                                  placeholder: G.wheat },
  { id: 'proud-work',  file: null, need: 'money',      caption: 'work you are proud of',                       placeholder: G.meadow },
  { id: 'own-room',    file: null, need: 'dwelling',   caption: 'a room arranged just the way you like it',    placeholder: G.rose },
  { id: 'team',        file: null, need: 'community',  caption: 'a team that counts on you',                   placeholder: G.dusk },
  { id: 'ticket',      file: null, need: 'thrill',     caption: 'a ticket somewhere you have never been',      placeholder: G.clay },
]

// Entries still drawn as placeholders. Must be empty in a release.
export function deckPlaceholders(deck = SWIPE_DECK) {
  return deck.filter(c => c.placeholder || !c.file).map(c => c.id)
}
