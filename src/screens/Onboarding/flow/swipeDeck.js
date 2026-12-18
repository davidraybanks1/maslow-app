// The onboarding picture deck: one entry per picture, in the order they are
// dealt. Edit the deck here, nowhere else.
//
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
// The pictures are free Unsplash photos (Unsplash licence), cropped 4:5 at
// 1200x1500, in public/onboarding/{id}.jpg.
//
// No picture is a test of anything: the deck is a place to start, and every
// pick can be moved afterwards.

export const DECK_VERSION = 'unsplash-1'

export const SWIPE_DECK = [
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

// Entries still drawn as placeholders. Must be empty in a release.
export function deckPlaceholders(deck = SWIPE_DECK) {
  return deck.filter(c => c.placeholder || !c.file).map(c => c.id)
}
