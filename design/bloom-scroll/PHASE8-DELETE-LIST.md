# Phase 8: delete list (report only)

This is a report. Nothing has been deleted, moved or committed in Phase 8a. It lists the files the Bloom Scroll UI has replaced, who still imports each one, how a person can still reach it, and a verdict:

- **SAFE TO DELETE**: no live importer, no route, link, button, menu item, notification or redirect reaches it. Some need one unused `import` line removed from another file first; that is noted.
- **STILL REACHABLE**: a person can get to it today. The exact way in and the bloom screen that should replace it are given.
- **NEEDS DECISION**: David has to choose something before it can go.

Line numbers are from the working tree on 2026-12-18. The rename (commit 3fe0e52: `src/lib/brand.js`, `Wordmark`, `ProfileMenu`, onboarding screens) was made while this audit ran. It moves no lines in `App.jsx` or `Today.jsx`; re-check line numbers in `ProfileMenu.jsx`, `DeskShell.jsx` and the onboarding screens before acting.

"Importer" means a static or dynamic `import` in `src/` or `tests/`. It was worked out with an import graph over every `.js/.jsx/.mjs` file, checked by grep. An import whose name is never used in the file is marked *(unused import)*. The build still fails if the imported file is deleted, so the import line has to go too.

---

## 1. How paths are routed now

**Bloom paths** (`src/lib/bloom.js:30-33`, `isBloomPath`): `/today`, `/scroll`, `/capture`, `/mandala` (and `/mandala/:needId`), `/rewrite`, `/data`. These draw their own frame (`BloomDesk` on desktop, `BloomTabBar` + "+ write" on phone).

**Every other path on desktop (>=900px, `useIsDesktop`)** also renders the old desk frame: `App.jsx:307` renders `<DeskShell>` when `state.onboarded && isDesktop && !isBloomPath(pathname)`. That gives the 72px strip (wordmark, write / today / data / drafts, profile) and its side panel.

| Path | Phone (<900px) | Desktop (>=900px) |
|---|---|---|
| `/` | redirect `/today` (`App.jsx:316`) | redirect **`/write`** (`App.jsx:316`): old Write page + DeskShell |
| after sign-in from `/`, `/signin`, `/onboarding` | `/today` (`App.jsx:133`) | **`/write`** (`App.jsx:133`) |
| `/write` | `Write.jsx:372` redirects to `/today` | old `Write.jsx` page + DeskShell strip |
| `/drafts` | redirect `/log` (`App.jsx:325`) | `DeskGo view="drafts"` → `/write` with the Log panel open |
| `/log` | old `Log.jsx` full page (`App.jsx:328`) | `DeskGo view="drafts"` → `/write` + Log panel |
| `/practices` | old `Practices.jsx` full page (`App.jsx:326`) | `DeskGo view="practices"` → `/write` + Practices panel |
| `/canvas` | `CanvasScreen.jsx` full page (`App.jsx:329`) | `DeskGo view="needs"` → `/write` + CanvasScreen panel |
| `/password` | `UpdatePassword` (`App.jsx:331`) | `UpdatePassword` + DeskShell strip |
| `/signin` | `SignIn` | `SignIn` (+ strip if `state.onboarded` is still true) |
| `/settings` | redirect `/today` (`App.jsx:334`) | same |
| any unknown path | no catch-all `*` route: empty content + tab bar | empty content + DeskShell strip |

**DeskGo** is defined at `App.jsx:74-79`: it sets the desk panel (`useDeskChrome().setPanel(view)`) and redirects to `/write`. It is used at `App.jsx:325, 326, 328, 329`.

**So the default desktop landing is still the old writing page inside DeskShell** (`/` and sign-in both go to `/write`). From there the strip's "data" and "drafts" buttons open the old `Data.jsx` and `Log.jsx` in the panel (`DeskShell.jsx:44-46, 449-450`).

### Other ways in that were checked

- **Local notifications**: one listener, `App.jsx:198-226`. Checklist-item reminders (ids 4001+) and mood reminders (ids 1001-1003) both `navigate('/today')` (`App.jsx:210, 217`). Practice nudges (2001-2010) and the timer alert are not handled, so a tap just opens the app where it was. No notification opens an old route. The mood tap scrolls to `[data-tour="mood"]`, which the bloom Today has (`src/screens/today/BloomMood.jsx:16`).
- **Deep links / URL schemes**: there is no `appUrlOpen` / `@capacitor/app` listener anywhere in `src/`. Not checked inside `ios/` (out of bounds for this audit).
- **Service worker**: `vite-plugin-pwa` with Workbox `generateSW` (`vite.config.js:3, 23`). It has no `notificationclick` handler. `public/manifest.json` `start_url` is `/`, so an installed desktop PWA opens on `/write` (see above).
- **Error boundary**: "go to today" goes to `/today` (`App.jsx:58`).
- **Custom events**: `maslow:open-shapes` on desktop navigates to `/write` (`App.jsx:155`). It is fired by `BloomWrite.jsx:344` (phone sheet, so the phone overlay handles it) and by `GlobalComposer.jsx:195` (dead file).

---

## 2. Candidates

### Screens

| File | Importers (src + tests) | Phone | Desktop | Verdict |
|---|---|---|---|---|
| `src/screens/DeskDrafts.jsx` | none | unreachable | unreachable (no route; `/drafts` uses `DeskGo`, not this) | **SAFE TO DELETE** (with `Debriefs`, `ComingSoon`). Its CSS, `DeskDrafts.module.css`, is **not** safe yet: `EarlierToday.jsx:12` imports it (see Write). |
| `src/screens/Debriefs.jsx` + `Debriefs.module.css` | none | unreachable | unreachable | **SAFE TO DELETE**. `Debriefs.jsx:266` links to `/data?tab=debriefs`, a tab that no longer exists. |
| `src/screens/ComingSoon.jsx` | none | unreachable | unreachable | **SAFE TO DELETE** |
| `src/screens/Data.jsx` + `Data.module.css` | `src/components/DeskShell.jsx:21` only | unreachable (`/data` renders `DataBloom`, `App.jsx:327`) | **reachable**: DeskShell strip button "data" (`DeskShell.jsx:45`, `pressNav` `:360-366`) opens the old Data in the panel (`:449`) | **STILL REACHABLE** (desktop, through DeskShell). Replacement: `/data` (`screens/data/DataBloom.jsx`). Goes when DeskShell goes. |
| `src/screens/Log.jsx` + `Log.module.css` | `App.jsx:20`, `DeskShell.jsx:22` | **reachable**: `/log` route (`App.jsx:328`); link "threads, calendar and revisit are still on the old drafts page →" on Scroll (`Scroll.jsx:158`); `/drafts` redirect (`App.jsx:325`) | **reachable**: `/log` and `/drafts` via DeskGo; DeskShell strip "drafts" (`DeskShell.jsx:46, 450`); "see drafts" on the old Write page (`Write.jsx:544`); "see drafts" in `EarlierToday.jsx:70` | **STILL REACHABLE** + **NEEDS DECISION**. Replacement: `/scroll`. But Scroll does not have Log's threads, calendar, revisit queue, tag/feeling filters or the debriefs shown per day. David must decide whether those go or get rebuilt. Then remove the `Scroll.jsx:158` link and the `/log` and `/drafts` routes. |
| `src/screens/Practices.jsx` + `Practices.module.css` | `App.jsx:17`, `DeskShell.jsx:23` | **reachable**: `/practices` route (`App.jsx:326`); Today "edit needs and practices" (`Today.jsx:1127`); mandala focus "edit" (`MandalaFocus.jsx:159`); profile tile "practices" (`ProfileMenu.jsx:279`); CanvasScreen "practices →" (`CanvasScreen.jsx:114`) | **reachable**: Today desk "edit" (`Today.jsx:1103`), the same links → DeskGo → Practices in the DeskShell panel (`DeskShell.jsx:451-467`) | **STILL REACHABLE**, **NEEDS DECISION**. There is no bloom screen for adding, renaming, archiving or setting reminders on practices across all needs. Bloom only has "+ an idea" for one need (`Today.jsx:1179-1188`, `PracticeSheet`) and per-practice edit (`PracticeLayer`). Keep it, or build a bloom practices screen, before deleting. On desktop it only renders inside DeskShell, so removing DeskShell needs `/practices` to render full-page on desktop first. |
| `src/screens/Write.jsx` + `Write.module.css` | `App.jsx:28` | unreachable in practice (`Write.jsx:372` redirects to `/today`) | **reachable, and the default landing**: `/` → `/write` (`App.jsx:316`); sign-in → `/write` (`App.jsx:133`); DeskGo targets `/write`; `maslow:open-shapes` → `/write` (`App.jsx:155`); bloom `/capture` page links "the writing rooms are on the old writing page →" (`BloomWrite.jsx:317`); DeskShell brand and "write" (`DeskShell.jsx:408, 362`) | **STILL REACHABLE**, **NEEDS DECISION**. Replacement: `/capture` (`BloomWrite variant="page"`) for writing, `/today` as the landing. The writing rooms (three truths, tension...) exist on desktop **only** here; on phone they open as the `ShapesFlow` overlay (`App.jsx:346`). Decide: give desktop the overlay (drop the desktop branch at `App.jsx:155`) or retire the rooms on desktop. Then change `App.jsx:133` and `:316` to `/today`. |

### CSS modules

All four live in `src/screens/`.

| File | Importers | Verdict |
|---|---|---|
| `src/screens/Drafts.module.css` | `src/screens/Log.jsx:13` (`import ui`) | Goes with `Log.jsx` (STILL REACHABLE now) |
| `src/screens/Gallery.module.css` | none (no `composes ... from` in any CSS either) | **SAFE TO DELETE** |
| `src/screens/Intentions.module.css` | none | **SAFE TO DELETE** |
| `src/screens/Summary.module.css` | none | **SAFE TO DELETE** |

### `src/components/DeskShell.jsx` (+ `DeskShell.module.css`)

- Importer: `App.jsx:26`, rendered at `App.jsx:307`.
- Reachable on desktop on every non-bloom path (table in section 1), including the default landing `/write`.
- **STILL REACHABLE**, **NEEDS DECISION**. Replacement: `BloomDesk` (`components/bloom/index.jsx:195`), which already frames every bloom screen. Before it can go, every desktop path it hosts needs a bloom or full-page home:
  - `/write` → `/today` as the landing, `/capture` for writing (see Write).
  - panel `data` → `/data`.
  - panel `drafts` → `/scroll` (or keep Log, see above).
  - panels `practices` / `needs` → render `Practices.jsx` / `CanvasScreen.jsx` full-page on desktop, as on phone (drop the `isDesktop ? <DeskGo…>` branches at `App.jsx:326, 329`).
  - panels `notes` / `tags` (`DeskShell.jsx:484-510`) → already covered on bloom screens: the profile tiles go to `/today` with `openDeck` / `openTags`, and Today opens `ManageDeck` / `ManageTags` (`Today.jsx:1133-1160`).
  - panel `password` → `/password` full page (already a route).
  - `DeskGo`, `DeskChromeProvider` and `lib/deskChrome.jsx` then go too (`App.jsx:27, 74-79, 370-372`).

### What DeskShell imports, one by one

| Component | Other importers | Live use outside old screens? | Verdict |
|---|---|---|---|
| `ManageDeck.jsx` | `Today.jsx:17` (used, `:1134`) | yes: Today, reached from profile "notes to self" and kept-for-today notes | **KEEP** |
| `ManageTags.jsx` | `Today.jsx:18` (used, `:1149`) | yes: Today, reached from profile "tags" | **KEEP** |
| `NeedsSection.jsx` (+css) | `Today.jsx:21` *(unused import)* | no | Goes with DeskShell. Remove the `Today.jsx:21` import. It also holds a dead link to `/practices` (`NeedsSection.jsx:202`). |
| `DaypartTabs.jsx` (+css) | `Today.jsx:26` and `:28` *(unused imports: `DayToggle`, `dpStyles`)* | no | Goes with DeskShell. Remove the `Today.jsx:26, 28` imports. |
| `StretchSheet.jsx` | `today/PracticeLayer.jsx:1` (used), `Today.jsx:23` *(unused)* | yes | **KEEP** |
| `TimerTakeover.jsx` | `today/PracticeLayer.jsx:2` (used), `Today.jsx:24` *(unused)* | yes | **KEEP** |
| `ProfileMenu.jsx` | `App.jsx:25` | yes | **KEEP** (its `desk` prop branch can be simplified once DeskShell goes) |
| `Wordmark.jsx` | `SignIn`, `UpdatePassword`, `LoadingScreen`, `AppHeader` | yes | **KEEP** |
| `SignedImg.jsx`, `loam/index.jsx` | many | see section 3 | `loam/index.jsx` becomes dev-only (`Primitives.jsx`) once DeskShell, Data and Log go |
| `CanvasScreen.jsx`, `UpdatePassword.jsx` | `App.jsx:19, 23` | yes | **KEEP** |
| `lib/dayProgress.js` | none other | no | Goes with DeskShell (`zonesFor`, `poolFor`) |

### Old composer pieces and other components named in the brief

| Component | Importers | Verdict |
|---|---|---|
| `EarlierToday.jsx` (+css) | `Write.jsx:9` only | Goes with `Write.jsx` |
| `GlobalComposer.jsx` (+css) | none | **SAFE TO DELETE** (already dead) |
| `EntryEditor.jsx` (+css) | `Log.jsx:21`, `EarlierToday.jsx:10`, `Today.jsx:13` *(unused)* | Goes with Log + Write. Remove the `Today.jsx:13` import. |
| `TagPicker.jsx` (+css) | `Log.jsx:22`, `EntryEditor.jsx:6` | Goes with Log + EntryEditor |
| `shapes/RevisitSheet.jsx` | `Log.jsx:18`, `DeskDrafts.jsx:11` | Goes with Log |
| `JournalPage.jsx` | `shapes/ShapesFlow.jsx:7` (live), `Write.jsx:8`, `Today.jsx:34` *(unused)* | **KEEP** (writing rooms) |
| `FrequencyCard.jsx` | `shapes/Rooms.jsx`, `JournalTags`, `JournalSpaces` (live via JournalPage) and others | **KEEP** |

### Old Today practice-list fallback

`Today.jsx:1045-1062`: `practiceArea` is the mandala (`TodayMandala`) when `hasMandala`. Otherwise it is the full practice list `needs` (`<BloomNeeds>`, built at `:998-1007`) plus "build your mandala →" (`:1059`, goes to `/canvas`). `hasMandala = mandalaReady && ring.length > 0` (`:1011`). `mandalaReady` is false whenever `loadMandala` gets an error (`src/lib/store.js:1159`): the `users.mandala` column is missing (migration B not applied), or the request fails, for example offline. The desktop column label also switches to "do · practices" (`Today.jsx:1102`). The `openNeedId` state (`:686`) exists only for this branch.

- `BloomNeeds.jsx` itself is **KEEP**: `TodayMandala.jsx:5` imports `PracticeList` from it.
- Verdict for the fallback branch: **NEEDS DECISION**. It is the only thing that shows today's practices if the mandala can't load. Remove only if David confirms migration B is applied in production **and** accepts that a failed load then shows no practice list, or change `loadMandala` to treat a network error as "ready, empty".

**Also in `Today.jsx`: legacy code that is no longer rendered.** This is not a file delete, but it belongs in Phase 8:
- Unused imports (only the import line uses the name): `Glyph` (:12), `EntryEditor` (:13), the whole `loam` import (:14), `NoteStack` (:15, only mentioned in comments), `JournalQuote` (:16), `NeedsPopup` (:19), `NeedPills` (:20), `NeedsSection` (:21), `StretchSheet` (:23), `TimerTakeover` (:24), `PracticeToast` (:25), `DayToggle` (:26), `RetroMoodEdit` (:27), `dpStyles` (:28), `ShapesPanel` (:33), `JournalPage` (:34), `shapeLabel` (:35), `EntryText` (:36), `shapeStyles` (:37).
- The old inline composer, `Today.jsx:396-684` (`draftText`... `draftQuotePickerOverlay`): built but never placed in the returned JSX.
- Other state and handlers that are never read (one occurrence each): `spaceLeft`, `dateLabel`, `journalEntryCount`, `canLookBack`, `handleDeckScroll`, `advanceDeckCard`, `handleNoteDismissed`, `plainDraft`, `shapesInit`, `docked`, `popupMode`, `demoRing`, `showFreqInfo`, `editingCurrent`, `retroEditing`, `dayOpen`, among others. Run `npm run lint` after trimming to confirm.

### Routes

| Route | Phone | Desktop | Verdict |
|---|---|---|---|
| `/log` (`App.jsx:328`) | Log page | DeskGo → Log panel | STILL REACHABLE (Scroll link `Scroll.jsx:158`). Goes with the Log decision. |
| `/drafts` (`App.jsx:325`) | → `/log` | DeskGo → Log panel | STILL REACHABLE (`Write.jsx:544`, `EarlierToday.jsx:70`). Goes with Log + Write. Keep a redirect to `/scroll` if old bookmarks matter. |
| `/practices` (`App.jsx:326`) | Practices page | DeskGo → Practices panel | STILL REACHABLE, **KEEP** the route; change desktop to full page when DeskShell goes |
| `/canvas` (`App.jsx:329`) | CanvasScreen page | DeskGo → needs panel | STILL REACHABLE: `Today.jsx:1059`, `MandalaHome.jsx:115`, `ProfileMenu.jsx:273`, `Practices.jsx:228`. **KEEP** the route (no bloom needs editor); change desktop to full page when DeskShell goes |
| `DeskGo` (`App.jsx:74-79`) | not used | used by the four routes above | Goes with DeskShell |

---

## 3. Other dead files found

None of these are reachable from `src/main.jsx` through an import that is actually used. No test imports them.

**SAFE TO DELETE now** (as long as the unused imports noted are removed in the same change):

- `src/components/BrandMark.jsx`
- `src/components/Canvas.module.css`
- `src/components/DebriefForm.jsx` + `.module.css`
- `src/components/DebriefStatsCards.jsx` + `.module.css`
- `src/components/DesktopModal.jsx` + `.module.css`
- `src/components/DesktopNav.jsx` + `.module.css` (links to `/log`; `aria-label="Loam"` at `:20`)
- `src/components/DonutChart.jsx`
- `src/components/GlobalComposer.jsx` + `.module.css`
- `src/components/LadderSection.jsx` + `.module.css`
- `src/components/LiveCanvasCard.jsx` + `.module.css`
- `src/components/LoamMark.jsx`, `src/components/loamMarkGeometry.js`
- `src/components/LoamSplash.jsx` + `.module.css` (the old "Loam" splash, `:60`)
- `src/components/ModeShapesRow.jsx` + `.module.css`
- `src/components/NeedPills.jsx` + `.module.css`: remove `Today.jsx:20`
- `src/components/NeedsPopup.jsx` + `.module.css`: remove `Today.jsx:19`
- `src/components/NoteStack.jsx` + `.module.css`: remove `Today.jsx:15`
- `src/components/RetroMoodEdit.jsx` + `.module.css`: remove `Today.jsx:27`
- `src/components/PeakDebriefForm.jsx`
- `src/screens/Onboarding.module.css`
- `src/components/AppHeader.jsx` + `.module.css` and `src/lib/headerSlot.js`: dead at runtime. `AppHeader` only renders when `headerSlot` is set (`App.jsx:309`), and nothing reads `HeaderSlotContext` to set it (only `App.jsx:3, 305` and `headerSlot.js:6`). Needs the `App.jsx` lines removed.

**Batch 2: goes once DeskShell, Data, Log and Write are removed.** Found by removing those four from the graph and listing what loses its last live importer:

- `DeskShell.module.css`, `Data.module.css`, `Log.module.css`, `Write.module.css`, `Drafts.module.css`, `DeskDrafts.module.css`
- `DaypartTabs.jsx`, `EarlierToday.jsx`, `EntryEditor.jsx`, `NeedsSection.jsx`, `TagPicker.jsx`, `shapes/RevisitSheet.jsx` (+ their CSS)
- Old Data parts: `FinePrint.jsx`, `FirstWeekCard.jsx`, `GhostPreview.jsx`, `RootsSection.jsx`, `StrataRibbon.jsx`, `StreaksRail.jsx`, `ThreadTiles.jsx`, `ThreadsSection.jsx` (+ their CSS)
- `src/lib/chartRegistry.js`, `dayProgress.js`, `glyphs.jsx`, `isoWeek.js` (+ `tests/unit/iso-week.test.js`), `previewSamples.js`, `useChartCapture.js`, `useDockLine.js`, `deskChrome.jsx`
- If the dev-only `/primitives` route (`App.jsx:35, 332`, `screens/Primitives.jsx`) is also dropped: `components/loam/index.jsx` + css, `EntryText.jsx` + css, `JournalQuote.jsx`, `Primitives.module.css`, `src/lib/dayNumber.js` (+ `tests/unit/day-number.test.js`).

---

## 4. Onboarding screens

The live flow is the `switch (step)` in `src/screens/Onboarding/OnboardingFlow.jsx:151-240`, mounted at `/onboarding` (`App.jsx:317`). Phase 7 (commit `02d1c2f`) put the picture deck **after** `how`. It did not replace the opening screens. Sequence:

`welcome` (:152) → `intro` (:155) → `hypotheses` (:158) → `how` (:161) → `swipeStart` (:164) → `swipe` (:167) → `swipeResult` (:170) → [`sort` (:189) if "change something" or "pick from a list"] → `rank` (:192, only when a zone is over) → `recap` (:206) → `practice` (:209) → `almanac` (`GlimpseScreen`, :212) → `notes` (:235) → `account` (:222).

| Screen | Status | Evidence |
|---|---|---|
| `flow/screens/WelcomeScreen.jsx` (the welcome splash) | **LIVE**, the first screen | initial state `useState('welcome')` `:43`; rendered `:152-153` |
| `flow/screens/IntroScreen.jsx` | LIVE | `:155-156` |
| `flow/screens/HypothesesScreen.jsx` | **LIVE** | `:158-159`, reached from Intro's `onNext` `:156` |
| `flow/screens/HowScreen.jsx` | **LIVE** | `:161-162`; its `onNext` starts the deck (`go('swipeStart')`) |
| `flow/screens/SwipeScreens.jsx` | LIVE | `:164-187` |
| `flow/screens/SortScreen.jsx`, `RankScreen.jsx`, `RecapScreen.jsx`, `PracticeScreen.jsx`, `GlimpseScreen.jsx`, `NotesScreen.jsx` | LIVE | `:189-236` |
| `OnboardingAccount.jsx` (+css) | **LIVE**, the last step, saves everything | `:222-233`, reached from `finishNotes` `go('account')` `:126` |
| `flow/TextCard.jsx` | LIVE (deck text cards) | `SwipeScreens.jsx:8`; also `DeckPreview.jsx:2`, `tests/unit/swipe-picks.test.js:8` |
| `src/components/LoamSplash.jsx` (the old splash) | **DEAD** | no importer |
| `src/screens/Onboarding.module.css` | **DEAD** | no importer |

**No screen under `src/screens/Onboarding/` is dead.** The only dead onboarding-related files are `LoamSplash.jsx` and `src/screens/Onboarding.module.css` (both in section 3).

**NEEDS DECISION (content, not deletion):** the `almanac` step (`GlimpseScreen`) still shows `preview-almanac-1..8.png` (`flow/previews.js:5-12`), pictures of the **old** Data screen. Its alt text reads "streaks, daily rhythm, moods, roots, feelings and strata" (`OnboardingFlow.jsx:216`). Phase 6 dropped streaks, roots, threads and strata. The pictures need replacing with the bloom Data screen, or the step needs removing.

---

## 5. Unused `src/lib` exports

Matched by whole word over `src/`, `tests/` and `scripts/`, ignoring import lines and comment lines. "self" means the name is also used inside its own file: keep the code and drop only the `export`.

### Used only by SAFE TO DELETE files (section 2 and section 3 "now")

| File | Export | Only users |
|---|---|---|
| `lib/debriefTypes.js` | `BUILTIN_ENVIRONMENT_TYPES` | DebriefForm, PeakDebriefForm, Debriefs |
| `lib/debriefTypes.js` | `BUILTIN_NATURE_TYPES` (self) | DebriefForm, Debriefs |
| `lib/debriefTypes.js` | `BUILTIN_PEAK_TYPES` | PeakDebriefForm, Debriefs |
| `lib/debriefTypes.js` | `CUSTOM_TYPE_SWATCHES` | Debriefs |
| `lib/debriefTypes.js` | `DEBRIEF_TIMER_SECONDS`, `formatTimer` | DebriefForm, PeakDebriefForm |
| `lib/store.js` | `saveDebrief` (self) | DebriefForm, PeakDebriefForm |
| `lib/store.js` | `saveDebriefType` (self), `deleteDebriefType` (self) | Debriefs |
| `lib/constants.js` | `MODE_DESCS` | LadderSection |
| `lib/ladder.js` | `TIER_COPY`, `tierCounts` | LadderSection |
| `lib/chartRegistry.js` | `getSeenCharts` | GlobalComposer |

### Used only once Batch 2 (DeskShell, Data, Log, Write and their parts) is deleted

| File | Export | Only users |
|---|---|---|
| `lib/store.js` | `loadAllJournalMeta` | ThreadsSection, Log |
| `lib/store.js` | `loadDayCheckins`, `loadJournalEntry`, `updateJournalEntryTags` (self) | Log |
| `lib/store.js` | `loadDebriefs`, `loadDebriefTypes` | Debriefs, Log |
| `lib/store.js` | `loadJournalArchive`, `toggleJournalFavorite` (self) | DeskDrafts, Log |
| `lib/store.js` | `toggleJournalRevisit` (self) | DeskDrafts, Log, Write |
| `lib/store.js` | `updateJournalEntry` (self) | EntryEditor |
| `lib/debriefTypes.js` | `ENVIRONMENT_TAG_STYLE`, `natureTagStyle`, `peakTagStyle` | debrief forms, Debriefs, Log |
| `lib/frequency.js` | `THREADS` (self), `THREAD_COPY`, `splitFrequencyWords`, `threadOf` | ThreadsSection (+ Log) |
| `lib/shapeFacts.js` | `shapeLabel` (self) | EarlierToday, DeskDrafts, Log (+ unused import in Today) |
| `lib/slots.js` | `SLOT_GREETING` | DeskShell, loam/index (+ unused import in Today) |
| `lib/constants.js` | `JOURNAL_TRUNCATE` | loam/index |
| `lib/dataBloom.js` | `canvasNeeds` (self), `dkOf` (self) | only same-named locals in Log/Data; the export itself has no importer |
| `lib/ladder.js` | `openSecondDoor` | RootsSection |
| `lib/streaks.js` | `STREAK_KINDS` | StreaksRail |
| `lib/glyphs.jsx` | `GLYPH_BOX` (self), `GLYPH_RADIAL`, `GlyphShape` (self) | StreaksRail |
| `lib/previewSamples.js` | `SAMPLE_THREADS`, `sampleAlmanacData` | Log, Data (whole file goes) |
| `lib/isoWeek.js` | `isoWeek` | Data, `tests/unit/iso-week.test.js` (whole file + test go) |
| `lib/dayProgress.js` | `zonesFor`, `poolFor` (self) | DeskShell, NeedsSection (whole file goes) |
| `lib/chartRegistry.js` | `registerChart`, `unregisterChart`, `setChartInView` | useChartCapture (whole file goes) |
| `lib/useChartCapture.js` | `useChartCapture` | RootsSection, StrataRibbon, ThreadsSection, Data (whole file goes) |
| `lib/useDockLine.js` | `useDockLine` | Data, Log (whole file goes) |

### Already unused (no user outside their own file), not tied to Phase 8

For reference only; these can be trimmed any time. `(self)` = still used internally.
`bloom.js` `LENS_GLYPH` (self) · `capture.js` `CAPTURE_KINDS` (self) · `chartRegistry.js` `getInViewCharts` · `constants.js` `CLAY`, `ON_CLAY`, `MODE_WEIGHTS` · `dataStats.js` `DEBRIEF_ENVIRONMENT_COLORS`, `DEBRIEF_NATURE_COLORS`, `DEBRIEF_PEAK_COLORS`, `GOING_WELL_MIN` (all self), `getCanvasGuidance` · `frequency.js` `FREQUENCY_INTRO` · `imageResize.js` `JPEG_QUALITY` (self) · `insights.js` `INSIGHT_KIND` · `keyboard.js` `revealAboveKeyboard` (self), `revealWhenSettled` · `ladder.js` `TIERS`, `fisherExact`, `mhOddsRatio` (self) · `notifCopy.js` `DEFAULT_NOTIF_TYPES` (self) · `overlay.js` `MARK_COLORS`, `cleanText` (self) · `practiceTypes.js` `KINDS`, `checklistItems`, `usesCounts`, `MAX_STEPS`, `MAX_TALLY`, `crossesMidnight`, `defaultValue` (last four self) · `scroll.js` `monthOf` (self) · `shapeFacts.js` `SHAPES` (self), `daysAgoLabel`, `suggestShape` · `slots.js` `SLOT_NOUN`, `SLOT_PAST_NOUN` · `store.js` `addNoteDeckCard`, `cancelAllNotifications`, `clearLocalSession`, `initialState`, `loadRewrites`, `updateJournalEntryText` (self), `loadNoteHistory`, `loadPracticeCompletionStats`, `loadUserCreatedAt`, `saveJournalEntry`, `signUpWithPassword`, `weekKey`.

---

## 6. NEEDS DECISION summary

1. **Desktop landing and DeskShell.** `/` and sign-in send desktop users to the old `/write` page inside DeskShell (`App.jsx:133, 316`). Should desktop land on `/today`, and should DeskShell (plus `Data.jsx`, `DeskGo`, `deskChrome`) be removed? Replacement: `BloomDesk` screens.
2. **Writing rooms on desktop.** They live only in `Write.jsx` on desktop (`App.jsx:155`, link `BloomWrite.jsx:317`). Use the phone's `ShapesFlow` overlay on desktop too, or retire rooms on desktop? Decides whether `Write.jsx`, `EarlierToday.jsx` and `DeskDrafts.module.css` can go.
3. **Old drafts log (`Log.jsx`).** Still linked from Scroll (`Scroll.jsx:158`). Drop threads, calendar, revisit queue, filters and per-day debriefs, or rebuild any of them in Scroll? Decides `Log.jsx`, `Drafts.module.css`, `/log`, `/drafts` and the Batch 2 parts.
4. **Practices editor.** No bloom replacement. Keep `Practices.jsx` (restyle later) or build one? Either way, `/practices` and `/canvas` must render full-page on desktop before DeskShell goes (`App.jsx:326, 329`).
5. **Today fallback list** (`Today.jsx:1055-1062`). Keep as the safety net when `loadMandala` fails, or remove it (only safe once migration B is confirmed in production and network errors are handled)?
6. **Onboarding "almanac" glimpse.** It shows pictures of the old Data screen (`flow/previews.js`, alt text `OnboardingFlow.jsx:216`). Replace the pictures, or drop the step?
7. **Dev-only `/primitives` route.** Drop it? It is the last thing keeping `components/loam/index.jsx`, `EntryText`, `JournalQuote` and `dayNumber.js` alive after Batch 2.
8. **Old bookmarks.** Keep `/log` and `/drafts` as redirects to `/scroll` after deletion, or let them fall through? There is no catch-all route today, so an unknown path shows an empty page.

---

## Copy

Audit of every user-facing string in `src/lib/shapeFacts.js` and `src/components/ProfileMenu.jsx` (Phase 8a, item 4). The rule: a line may describe a pattern; it may not state a cause, give advice, diagnose, or imply the app treats anxiety. Also checked against the other product rules (no streak language, no "you missed", no push nudges).

**Where these strings show.** shapeFacts' facts appear in the writing rooms ("three truths" and "tension"). They are opened from the Bloom write sheet's "the writing rooms →" (`src/screens/write/BloomWrite.jsx:344`) via `maslow:open-shapes` → `ShapesFlow` → `Rooms.jsx` (`truthPool`, `tensionPair`). They are live on phone and desktop. ProfileMenu is live on every Bloom screen.

### Applied (wording only, no change of meaning)

| File | Change |
|---|---|
| `src/lib/shapeFacts.js` (header comment, line 5) | "Nothing is sent anywhere, and nothing here ever reads what they wrote in a draft. See the privacy policy." → "None of it is sent anywhere, and nothing here reads what they wrote in an entry." (There are no drafts any more; the comment also says where the rooms open from.) |
| `src/lib/shapeFacts.js` (truths comment) | "the same numbers the Data screen shows (observations, streaks, …)": the Bloom Data screen dropped streaks, so it now says these are the old Data screen's numbers. |
| `src/components/ProfileMenu.jsx` | "loam is for self-reflection…" → "the bloom scroll is for self-reflection, not medical care. if you're in crisis, call or text 988 (US)." (the rename) |

No user-facing string in shapeFacts.js was a plain wording fix. Every line flagged below changes meaning if reworded, so they are left for you.

### For David to decide (not applied)

| # | Where | Now | Problem | Proposed |
|---|---|---|---|---|
| C1 | shapeFacts `streakFacts`, label `STREAK` | `"walk" is on a 6-day run, your longest yet` | streak language ("run", "longest yet") | drop `streakFacts` from `truthPool`, or: `you did "walk" on each of the last 6 days` (still counts consecutive days; dropping it is cleaner) |
| C2 | shapeFacts `streakFacts`, `STREAK` | `rest has been fully met 5 days running` / `every function need met, 5 days running` | streak language | drop, or `rest was fully met on each of the last 5 days` |
| C3 | shapeFacts `streakFacts`, `STREAK` (frequency) | `4 days running that were mostly calm` | streak language, and awkward | drop, or `the last 4 days were mostly calm` |
| C4 | shapeFacts `streakFacts`, `QUIET LATELY` | `"walk" has been quiet for 9 days` | close to "you missed" | `last "walk" check-in: 9 days ago` (a date, no judgement), or drop |
| C5 | shapeFacts `truthPool`, `QUIET LATELY` | `rest has not had a check-in in 7 days` / `…not had a check-in yet` | close to "you missed"; it is also the tension room's "taking energy" side, which frames the need as a deficit | keep as a plain fact but move it out of `kind: 'down'`, or `last rest check-in: 7 days ago` |
| C6 | shapeFacts `insightFacts`, label `FINDING` | caption `FINDING` above an insight | "finding" reads as a proven conclusion. The insight texts themselves are pattern lines ("on days you walked, 80% of your check-ins were good. on days you didn't, 40%."), which is fine | caption `PATTERN` (also update `GROUP_ORDER`, which keys on the label) |
| C7 | shapeFacts `rhythmFacts`, `YOUR RHYTHM` | `Mondays are your strongest day, 70% good check-ins` | "strongest" is a judgement of the person | `Mondays have your most good check-ins, 70%` |
| C8 | shapeFacts `suggestShape` | `you checked in as overwhelmed. timer room might fit.` | advice keyed to a feeling. Not currently called by any screen (grep: only defined in `src/lib/shapeFacts.js`) | delete `suggestShape` and `BY_FEELING` with the Phase 8 cleanup |
| C9 | ProfileMenu `TONES`, line 22 | reminder type `streaks · a cheer when one keeps going` | streak language, and a push nudge | remove the type, or rename `runs` / `when a practice keeps going` (needs a decision on whether these notifications stay at all) |
| C10 | ProfileMenu `TONES`, line 23 | reminder type `skips · a nudge when one goes quiet` | a "you missed" notification and a push nudge, against brief §2 | remove the type (the notification code that sends it would go with it) |
| C11 | ProfileMenu `TONES` heading | `practice nudges` | "nudge" | `practice reminders` |
| C12 | ProfileMenu delete dialog | `this permanently deletes your practices, check-ins, moods, journal, and notes to self.` | incomplete: deletion also removes photos and screenshots, links, quotes, rewrites, the mandala and your middle (see PRIVACY-UPDATE.md §6) | `this permanently deletes everything you have kept here: entries, photos, links and quotes, practices, check-ins, moods, your mandala and rewrites, and notes to self. it cannot be undone.` |

Not flagged (checked, fine): the room blurbs, the `ANGLES` questions (they are prompts, not advice), the week-change lines ("rest is up 20 points on the week before"), the feelings line, the `TRUE TODAY` lines, the tension fallbacks, the profile menu's other labels and dialogs.

### Also noticed in onboarding (live, not in scope for this phase)

`HypothesesScreen.jsx`: "Anxiety fills the space we give it. And we can give it less." It doesn't say the app reduces anxiety, but read next to "The Bloom Scroll is built on two hypotheses:" it comes close. Worth a look against the rule.
