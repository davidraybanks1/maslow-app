# Bloom Scroll: design reference

These are the approved mock-ups for the rebrand of Loam into **The Bloom Scroll**. Each file in `screens/` is a
standalone HTML page (open it in a browser; fonts load from Google Fonts). They are mock-ups: placeholder
photos are CSS gradients, all words and numbers are sample content. Read the CSS in them for exact sizes,
spacing and colours. Do not copy the markup wholesale: rebuild each screen as React components that use the
app's real data.

## Which file is which

| Screen | Desktop | Phone |
|---|---|---|
| Today (practices %, mood check, "kept for today") | `desktop-today.html` | `phone-today-and-mandala-focus.html` frames 1-2 |
| Scroll (everything, filterable) | `desktop-scroll.html` | `phone-scroll-mandala-write-rewrite.html` frame 1 |
| Mandala home (3x3, the middle) | `desktop-mandala-home.html`, `desktop-mandala-sheet.html` (9x9 view) | `phone-scroll-mandala-write-rewrite.html` frame 2 |
| Mandala focus (a need = Today, narrowed) | `desktop-mandala-focus.html` | `phone-today-and-mandala-focus.html` frames 3-4 |
| Free write | `desktop-write-free.html` | `phone-scroll-mandala-write-rewrite.html` frame 3 |
| Rewrite (pick, write, one line) | `desktop-write-choose.html`, `desktop-rewrite-pick.html`, `desktop-rewrite-write.html`, `desktop-rewrite-oneline.html` | `phone-scroll-mandala-write-rewrite.html` frame 4 |
| Text on photos and screenshots | n/a | `phone-text-on-images.html` |
| Highlight marks on screenshots | n/a | `phone-highlight.html` |
| Data ("what's doing") | `desktop-data.html` | `phone-data.html` |
| Onboarding: swipe pictures to find first needs | n/a | `phone-onboarding-swipe.html` |

`desktop-mandala-zoom-OLDER.html` is an earlier version of the need zoom. `desktop-mandala-focus.html` replaces it.

## Look (tokens)

- Ground `#F6F5F0`, ink `#0C0C10`, signal `#FF3B14` (white text on it). Hairlines `rgba(12,12,16,.25-.35)`, top rule of a section 1.5px ink.
- **Red means only what the person chose**: a pinned or "today"-tagged item, the rewrite button, marks they draw. Red also marks a good mood on the Data screen and on Threads, because a mood is something the person chose: a good check-in on Data, an entry written in a good mood on Threads. Both draw the same marks from one component (`src/components/bloom/MoodMark.jsx`): red for good, grey for fine, hollow for bad, a small faint dot when no mood was given. Threads uses red for nothing else. Never decoration, never status, never a warning. A rose is also something the person chose (a line or a bloom they asked to read again each day), so a rose is red too: on Today's wall the 30px foot under its card is solid red while it waits and empties to a red outline once read, and the "make it a rose" row is red while its switch is on. Words on that red are ink, never white (small white words on it are too faint); only the drawn rose itself is white on red. An opened rose has no red: its foot is the card's own colour with no line above it, and the drawn rose sits at its right, 28px, as a line in the colour of the card's words, filled with the card's colour.
- Fonts: Schibsted Grotesk (headlines 800 weight, letter-spacing about -.055em, lowercase; body 400/500/600) and DM Mono (12px uppercase labels). DM Mono is already self-hosted; Schibsted Grotesk must be self-hosted too (the CSP has font-src 'self').
- Every headline ends in the fading ellipsis: three dots at opacity 1, .55, .22, in ink. The end of a finite list says "that's all of october." with a plain period.
- Lens glyphs: ○ calm, △ confident, □ curious. No cards, no shadows, no rounded corners beyond 2px (phone frames and bottom sheets excepted). Tags are mono text. Buttons: ink-filled primary, outlined secondary.
- Progress = a big percent plus a segmented bar (one segment per practice). Per-need progress = small tick bars.
- Desktop: a 520px left side panel (wordmark, nav, giant headline, actions at the bottom) and a ruled main area. Phone: 4-tab bar (today, scroll, mandala, data) and a floating "+ write" button.
