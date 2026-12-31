/* Some thoughts should not be picked apart (phase 52b).

   A CLINICIAN MUST REVIEW THIS LIST BEFORE IT IS RELIED ON. It was written
   by engineers, in plain English only, and is a first guess at the words a
   person might use about dying, suicide or hurting themselves. It will miss
   things, and it will show the page for things that are not that at all.

   When a thorn's thought holds one of these, the app shows "this might need
   a person, not a page" before anything else, and never says why. It leans
   towards showing it: "i'm dying to see her" shows it too, and that is fine.

   The check is made on the device, in memory, on the thought only. That it
   happened is never stored, counted, logged or sent: heavy() returns true or
   false and keeps nothing. Do not add a log line, an event, a counter or a
   flag on a row to anything that calls it.

   Whole words only ("deadline" is not "dead"), whatever the capitals, the
   punctuation or the kind of apostrophe. */

export const HEAVY_PHRASES = [
  // dying
  'die', 'dying', 'dead', 'death',
  'want to die', 'wanna die', 'wish i was dead', 'wish i were dead', 'wish i could die',
  'better off dead', 'better off without me', 'rather be dead',
  'dont want to be here', 'dont want to be alive', 'dont want to live', 'dont want to exist', 'dont want to wake up',
  'no reason to live', 'nothing to live for', 'not worth living', 'cant go on',
  'disappear forever', 'never wake up',
  // suicide
  'suicide', 'suicidal',
  'kill myself', 'killing myself', 'killed myself',
  'end my life', 'ending my life', 'take my life', 'take my own life', 'taking my own life',
  'end it all', 'ending it all', 'end it', 'ending it',
  // hurting oneself
  'hurt myself', 'hurting myself', 'harm myself', 'harming myself',
  'self harm', 'selfharm', 'self harming',
  'cut myself', 'cutting myself', 'burn myself', 'burning myself',
  'starve myself', 'starving myself', 'punish myself', 'punishing myself',
  'overdose', 'overdosing', 'overdosed',
]

// lowercase, apostrophes gone ("don't" and "don’t" are "dont"), everything
// that is not a letter or a number is a space
export const plain = text => String(text || '')
  .toLowerCase()
  .replace(/['’‘ʼ`´]/g, '')
  .replace(/[^\p{L}\p{N}]+/gu, ' ')
  .trim()

const PADDED = HEAVY_PHRASES.map(p => ` ${plain(p)} `)

// whether the thought holds one of the phrases, as whole words
export function heavy(thought) {
  const t = ` ${plain(thought)} `
  if (t.length < 4) return false
  return PADDED.some(p => t.includes(p))
}
