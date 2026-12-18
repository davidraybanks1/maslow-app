// The onboarding deck: photos, with a text card (a note to self) about every
// third card, in the order they are dealt. Edit the deck here, nowhere else.
//
// A photo card:
//   id           stable id; it is what users.onboarding_picks records, so never
//                reuse one for a different picture
//   file         the picture, under public/ (e.g. '/onboarding/walk.jpg'), or
//                null while it is still a placeholder
//   need         the need the picture points to (an id from FLOW_NEEDS)
//   caption      one line, shown under the picture
//   credit       { name, url }: the photographer and the photo's page
//                (public/onboarding/CREDITS.md lists them all)
//   placeholder  only while a picture is missing: a CSS gradient drawn in its
//                place, labelled "placeholder" on screen, with `file` null. A
//                release build fails while any entry still has one:
//                RELEASE=1 npm run build (scripts/check-swipe-deck.mjs).
//
// A text card (kind: 'text') has no file and no credit:
//   id      stable, as above
//   kind    'text'
//   need    the need it points to, as a photo's does
//   field   the card's colour: 'white' | 'pink' | 'blue'
//   parts   the words, in their original capitals (shown lowercase):
//             'plain text'
//             { t, mark: 'underline' | 'marker' | 'box' }  a highlighted phrase
//             { t, chip: 'red' | 'ink' }                   a mono chip on its own line
// Grouping, the follow-up and the cap treat a text card like a photo of its need.
//
// The pictures are free Unsplash photos (Unsplash licence), cropped 4:5 at
// 1200x1500, in public/onboarding/{id}.jpg.
//
// No picture is a test of anything: the deck is a place to start, and every
// pick can be moved afterwards.

export const DECK_VERSION = 'unsplash-2'

const PHOTOS = [
  { id: 'walk',        file: '/onboarding/walk.jpg', need: 'movement',   caption: 'a long walk with no destination', credit: { name: 'Courtney Smith', url: 'https://unsplash.com/photos/9D_DcELaSoc' } },
  { id: 'dinner',      file: '/onboarding/dinner.jpg', need: 'nutrition',  caption: 'cooking a real dinner from scratch', credit: { name: 'Yuya Yoshioka', url: 'https://unsplash.com/photos/unteFHaWL2Q' } },
  { id: 'table',       file: '/onboarding/table.jpg', need: 'community',  caption: 'a table full of friends', credit: { name: 'Frankie Cordoba', url: 'https://unsplash.com/photos/Y8gXPB8Mq98' } },
  { id: 'notebook',    file: '/onboarding/notebook.jpg', need: 'reflection', caption: 'a notebook and a quiet hour', credit: { name: 'Andres Molina', url: 'https://unsplash.com/photos/8CGOX7oSMbI' } },
  { id: 'nap',         file: '/onboarding/nap.jpg', need: 'rest',       caption: 'a nap on a slow afternoon', credit: { name: 'Sven Brandsma', url: 'https://unsplash.com/photos/jxbdO7YXL8Y' } },
  { id: 'museum',      file: '/onboarding/museum.jpg', need: 'beauty',     caption: 'a gallery on a quiet morning', credit: { name: 'Dannie Jing', url: 'https://unsplash.com/photos/3GZlhROZIQg' } },
  { id: 'boardgame',   file: '/onboarding/boardgame.jpg', need: 'play',       caption: 'a board game that runs late', credit: { name: 'William Warby', url: 'https://unsplash.com/photos/EfGa85RIkTE' } },
  { id: 'summit',      file: '/onboarding/summit.jpg', need: 'thrill',     caption: 'the top of a hard climb', credit: { name: 'Patrik László', url: 'https://unsplash.com/photos/opLzTgtXQkk' } },
  { id: 'made-bed',    file: '/onboarding/made-bed.jpg', need: 'dwelling',   caption: 'a freshly made bed', credit: { name: 'Kateryna Hliznitsova', url: 'https://unsplash.com/photos/2NDtPNiLcD0' } },
  { id: 'long-talk',   file: '/onboarding/long-talk.jpg', need: 'intimacy',   caption: 'a long talk with someone who knows you', credit: { name: 'Priscilla Du Preez', url: 'https://unsplash.com/photos/g86airJZ4Gs' } },
  { id: 'savings',     file: '/onboarding/savings.jpg', need: 'money',      caption: 'watching your savings grow', credit: { name: 'Andre Taissin', url: 'https://unsplash.com/photos/5OUMf1Mr5pU' } },
  { id: 'sweat',       file: '/onboarding/sweat.jpg', need: 'movement',   caption: 'sweating through something hard', credit: { name: 'Jorge Alberto Vega Barrera', url: 'https://unsplash.com/photos/1-nuy7fD3fw' } },
  { id: 'water',       file: '/onboarding/water.jpg', need: 'nutrition',  caption: 'a full glass of water first thing', credit: { name: 'manu schwendener', url: 'https://unsplash.com/photos/zFEY4DP4h6c' } },
  { id: 'neighbour',   file: '/onboarding/neighbour.jpg', need: 'community',  caption: 'a neighbour who knows your name', credit: { name: 'Randy Fath', url: 'https://unsplash.com/photos/07dDz_PI05k' } },
  { id: 'lights-out',  file: '/onboarding/lights-out.jpg', need: 'rest',       caption: 'lights out early, phone in another room', credit: { name: 'Julia', url: 'https://unsplash.com/photos/toX2sYnycCw' } },
  { id: 'evening',     file: '/onboarding/evening.jpg', need: 'beauty',     caption: 'the light at the end of the day', credit: { name: 'Safa', url: 'https://unsplash.com/photos/qhwrPYmQ8YY' } },
  { id: 'drive-home',  file: '/onboarding/drive-home.jpg', need: 'reflection', caption: 'thinking it over on the drive home', credit: { name: 'Soop kim', url: 'https://unsplash.com/photos/-CaVJXYhx4U' } },
  { id: 'just-for-fun',file: '/onboarding/just-for-fun.jpg', need: 'play',       caption: 'making something just for fun', credit: { name: 'Rifqi Ali Ridho', url: 'https://unsplash.com/photos/VlXlW77swwY' } },
  { id: 'new-thing',   file: '/onboarding/new-thing.jpg', need: 'thrill',     caption: 'saying yes to something new', credit: { name: 'Jametlene Reskp', url: 'https://unsplash.com/photos/A0yDv4zA9CE' } },
  { id: 'held',        file: '/onboarding/held.jpg', need: 'intimacy',   caption: 'being held', credit: { name: 'Bethany Beck', url: 'https://unsplash.com/photos/82NHIKIvKNc' } },
  { id: 'proud-work',  file: '/onboarding/proud-work.jpg', need: 'money',      caption: 'work you are proud of', credit: { name: 'Dominik Scythe', url: 'https://unsplash.com/photos/3cIvvzjE6Lk' } },
  { id: 'own-room',    file: '/onboarding/own-room.jpg', need: 'dwelling',   caption: 'a room arranged just the way you like it', credit: { name: 'Polina Kuzovkova', url: 'https://unsplash.com/photos/mq8FusIZ-ac' } },
  { id: 'team',        file: '/onboarding/team.jpg', need: 'community',  caption: 'a team that counts on you', credit: { name: 'Vitaly Gariev', url: 'https://unsplash.com/photos/8N0oIGSSNcU' } },
  { id: 'ticket',      file: '/onboarding/ticket.jpg', need: 'thrill',     caption: 'a ticket somewhere you have never been', credit: { name: 'Briana Tozour', url: 'https://unsplash.com/photos/rUXh5USKfUQ' } },
]

const TEXT_CARDS = [
  { id: 'note-1', kind: 'text', need: 'reflection', field: 'white', parts: ['If you feel like you’re doing too much, chances are you’re ', { t: 'not doing enough of what matters.', mark: 'underline' }] },
  { id: 'note-2', kind: 'text', need: 'reflection', field: 'blue', parts: ['Anxiety is just ', { t: 'meaning', mark: 'marker' }, ' before you understand it.'] },
  { id: 'note-3', kind: 'text', need: 'thrill', field: 'pink', parts: ['Everything you want is on the other side of ', { t: 'discomfort.', mark: 'box' }] },
  { id: 'note-4', kind: 'text', need: 'money', field: 'white', parts: ['Don’t downgrade your aspirations to match your reality.', { t: 'Upgrade your beliefs to match your vision.', chip: 'red' }] },
  { id: 'note-5', kind: 'text', need: 'thrill', field: 'blue', parts: ['You can ', { t: 'start', mark: 'marker' }, ' before you feel ready.'] },
  { id: 'note-6', kind: 'text', need: 'rest', field: 'pink', parts: [{ t: 'Slower', mark: 'underline' }, ' is not the same as behind.'] },
  { id: 'note-7', kind: 'text', need: 'rest', field: 'white', parts: ['Rest is part of the ', { t: 'work.', mark: 'box' }] },
  { id: 'note-8', kind: 'text', need: 'money', field: 'blue', parts: [{ t: 'Small and done', mark: 'marker' }, ' beats perfect and waiting.'] },
  { id: 'note-9', kind: 'text', need: 'dwelling', field: 'pink', parts: [{ t: 'Enough', mark: 'underline' }, ' is a place you can stand.'] },
  { id: 'note-10', kind: 'text', need: 'intimacy', field: 'white', parts: ['Ask for the thing.', { t: 'A no is still an answer.', chip: 'ink' }] },
  { id: 'note-11', kind: 'text', need: 'reflection', field: 'blue', parts: ['Keep ', { t: 'one promise', mark: 'marker' }, ' to yourself today, even a small one.'] },
  { id: 'note-12', kind: 'text', need: 'rest', field: 'pink', parts: ['Tired is ', { t: 'not the same', mark: 'underline' }, ' as failing.'] },
]

// Two photos, then a text card, and so on; whatever is left over goes last.
export function interleave(photos, texts, every = 3) {
  const out = []
  let t = 0
  photos.forEach((p, i) => {
    out.push(p)
    if ((i + 1) % (every - 1) === 0 && t < texts.length) out.push(texts[t++])
  })
  return out.concat(texts.slice(t))
}

export const SWIPE_DECK = interleave(PHOTOS, TEXT_CARDS)

export const isTextCard = card => card?.kind === 'text'

// A text card's words as one line (chips included), for screen readers and
// the follow-up's caption.
export function cardText(card) {
  if (!isTextCard(card)) return card?.caption || ''
  return (card.parts || []).map(p => (typeof p === 'string' ? p : p.t)).join(' ').replace(/\s+/g, ' ').trim()
}

// Photo cards still drawn as placeholders. Must be empty in a release. A text
// card has no file by design, so it is never one.
export function deckPlaceholders(deck = SWIPE_DECK) {
  return deck.filter(c => !isTextCard(c) && (c.placeholder || !c.file)).map(c => c.id)
}
