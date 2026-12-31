# Spencer Townley Portfolio, Build Brief

Site: spencertownley.com (domain already purchased through Cloudflare)
Deploy target: Railway, from the start. No other platform involved.

This file consolidates the product spec, design direction, and content plan into one brief. Everything referenced in `assets/` was generated already and is ready to use.

## What this site is

A personal portfolio that proves Spencer's product, AI, and process-improvement experience to recruiters, while also showcasing his photography, videography, YouTube presence, music, trip-planning craft, and social links. Two toggleable experiences: an illustrated "Room" and a sci-fi "Brain."

## Audiences, in priority order
1. Recruiters and hiring managers evaluating him for product management, strategy, AI, or process-improvement roles. This is the primary audience the build should optimize for.
2. Photography and videography prospects and referrals.
3. General personal network, creative collaborators, YouTube-adjacent contacts.

Not prioritized: podcast listeners (no featured section for the podcast), trip-planning leads (personality first, lead generation is a side effect, not the goal).

## Suggested stack
Nothing about this project needs a 3D engine or a database. It's a 2D illustrated scene with layered, individually interactive objects, so:
- React with Vite and TypeScript.
- Framer Motion (or a comparably lightweight animation library) for hover states, idle ambient motion, and the Room-to-Brain transition.
- A small canvas layer specifically for the Brain mode's pixel-dissolve hover effect and the cursor's light trail. This is the one place actual canvas work is worth it; everything else is DOM and SVG.
- Howler.js or plain HTML5 audio for the ambient sound bed and the mute control.
- No backend, no database, no user accounts. All content is static.
- Deploy on Railway. This is not a constraint imposed by any platform, it's just the right amount of infrastructure for what this is.

## Landing behavior
- The visitor lands directly inside the Room. No slow establishing shot or intro animation.
- A visible "skip to resume and case studies" link is always present and always works, independent of whether anyone interacts with the Room at all.
- A toggle sits top-center and switches the whole experience between Room and Brain modes.
- Sound plays by default in both modes, with an obvious, always-reachable mute control.

## Room mode: objects, assets, and destinations

All object art is in `assets/`, as SVG, transparent background, ready to place and style individually. Each one needs its own hover state (a slight lift and/or wiggle) and click target.

| Object | Asset file | Opens |
|---|---|---|
| TV | `assets/tv.svg` | Videography |
| Camera | `assets/camera.svg` | Photography (portraits, landscapes, wildlife) |
| Open laptop | `assets/laptop.svg` | AI and product side-projects |
| Silver play-button plaque | `assets/play-button-plaque.svg` | YouTube channel |
| Backpack | `assets/backpack.svg` | Corporate career story and resume |
| Travel poster | `assets/travel-poster.svg` | Countries-visited map |
| Passport and journal | `assets/passport-journal.svg` | Trip-planning example itinerary |
| Guitar | `assets/guitar.svg` | Music (Spotted Zebra Music) |
| Small Bluetooth speaker | `assets/bt-speaker.svg` | Links directly to Spotted Zebra Music's Instagram and YouTube |

A small persistent icon tray (not a Room object) holds: travel Instagram, photography Instagram, and GitHub.

Idle state: small ambient loops (a subtle sway, a blink, slow parallax), just enough that it doesn't read as a static image.

## Brain mode

Asset: `assets/brain.svg`, a digital wireframe brain rendered as glowing line drawings, generated directly on its final near-black background (`#05070A`), so it should be placed as-is rather than re-colored or re-backgrounded.

Behavior: the same underlying sections as the Room, reframed as a "how I think" experience, plus a small number of brain-only nodes (see Content below). Labels for each node branch off the brain in a technical/monospace typeface. Hovering a node dissolves its label and connecting line into pixels via the canvas layer, then it reassembles on hover-out. The cursor trails a soft light as it moves, most visible here. The toggle returns to Room at any time, with a short transition rather than a hard cut.

## Design spec

**Room palette**: warm cream background (`#F4EFE4`), accent colors already baked into the object art (terracotta red `#D6543F`, forest green `#3F7D4E`, mustard `#D9A441`, sky blue `#5FB4D9`, warm brown `#8B5E3C`). Keep any new UI chrome (buttons, panels) inside this same family.

**Brain palette**: near-black (`#05070A`), two glow colors only, electric blue (`#3DDCFF`) and mint green (`#3DFFB0`). Restraint to two colors is what reads as premium here, don't add a third.

**Typography**: a rounded, friendly sans for the Room (Poppins, Quicksand, or Nunito), a technical monospace or geometric sans for Brain labels (Space Mono, JetBrains Mono, or Orbitron for headers).

**Responsive behavior**: full free-roam scene on desktop and tablet. On mobile, the same objects as a simple scrollable grid, not the loose-scatter layout, which doesn't work on touch and small viewports. Brain mode becomes a stacked list of labeled nodes on mobile, keeping the hover-dissolve effect on tap.

**House style rule, apply everywhere including all site copy**: no em dashes, anywhere.

## Content, section by section

**AI and career**
- Personal projects, confirmed and live:
  - Seahawks Points Pool, points-pool-production.up.railway.app
  - Make That, makethat.wtf
  - Shortlist, shortlist.spencertownley.workers.dev
  - Downbeat, trydownbeat.app
- One-line descriptions, drafted and pending Spencer's confirmation or edit (use as-is if nothing else is provided):
  - Seahawks Points Pool: "A tablet kiosk app built for my team's monthly Seahawks score-picking contest, twelve of us competing all season, done up in 8-bit style."
  - Make That: "A site that helps answer the question everyone building with AI eventually asks: what should I actually make?"
  - Shortlist: "A simple tool for narrowing down photos as a group: upload a batch, share one link, and head-to-head matchups surface everyone's favorites."
  - Downbeat: "A scheduling app for bands, built to solve the actual headache of coordinating rehearsals and building a setlist everyone can vote on, or veto."
- GitHub: github.com/spencertownley-sys, linked in this panel near the project cards.
- Resume: not yet provided. Use a clearly marked placeholder card until Spencer supplies the actual PDF.
- A placeholder card noting more (Princess-based) case studies are coming.
- AI is a proof point running through the work shown, not the dominant visual theme of the site.

**Photography**
- Select portraits (already sourced from the live site, use directly): a first-birthday cake smash session, a family-with-baby session, a studio session, plus the flagship portrait tile, all at townleyphotography.com/images/gallery-portrait-1.jpg, gallery-portrait-2.jpg, gallery-portrait-3.jpg, and tile-portrait.jpg.
- Landscape and wildlife selects: not yet provided, use placeholders.
- Link out to townleyphotography.com for the full portfolio.
- Photography Instagram: instagram.com/townley_photography.
- Photography blog: townleyphotography.com/journal/.

**Videography**
Its own section, separate from photography. Selects or a reel not yet provided, use a placeholder. Link out to townleyphotography.com/video/.

**YouTube**
Channel link: youtube.com/@spencertownley.

**Music**
Spotted Zebra Music, one of Spencer's major hobbies. Instagram: instagram.com/spottedzebramusic. YouTube: youtube.com/@SpottedZebraMusic. Spencer plays bass. Keep Downbeat out of this panel and out of any copy that ties it to the band: Spencer does not want Downbeat associated with Spotted Zebra. Downbeat lives on the laptop with the other projects.

**Trip planning**
One complete example itinerary, not yet provided, use a placeholder. Travel Instagram: instagram.com/spencertownley.

**Countries-visited map**
47 countries: USA, Canada, Mexico, Dominican Republic, The Bahamas, Jamaica, St. Vincent, Italy, Vatican City, Croatia, Greece, Turkey, Spain, Germany, Ireland, Bosnia & Herzegovina, Switzerland, Denmark, Norway, Sweden, The Netherlands, Austria, Hungary, France, Monaco, Egypt, Morocco, Japan, Iceland, Thailand, Cambodia, Vietnam, Panama, Costa Rica, Aruba, Colombia, Singapore, Laos, Philippines, S Korea, S Africa, Namibia, Botswana, Zimbabwe, Hong Kong, Curacao, Malaysia.

**Social (icon tray)**
Travel Instagram, photography Instagram, GitHub. YouTube stays as its own Room object rather than duplicating in the tray. The band's links live behind the guitar and speaker, not here either.

**Contact**
hello@spencertownley.com. Cloudflare Email Routing still needs to be set up on Spencer's end so it actually forwards somewhere, the address itself is fine to put on the site regardless.

**Headshot / hero photo**
A self-portrait in a vehicle side mirror on safari, holding a camera lens. Not included in this asset package as a file, ask Spencer for it directly if the build needs it placed somewhere.

**Brain-only nodes**
Still placeholders, concept not locked by Spencer yet. Use two to four of these as a starting point, expect them to be replaced:
- "How I build": the pattern across the side-projects, an idea becomes a real working thing in days, not a slide deck.
- "A framework I keep coming back to": empty slot, needs Spencer's real content.
- "Currently obsessed with": whatever's pulling focus right now, meant to be easy to update later.
- "Why travel changes how I plan": the bridge between the itinerary-building hobby and the same instinct showing up in process-improvement work.

## Explicitly out of scope
- No login, accounts, or dynamic backend data.
- No AI generation running inside the site itself.
- No Silver and Sable branding or palette, that project is inactive and unrelated.
- Princess-specific case studies are a placeholder only.
- The podcast is not a featured section.

## Success criteria
- A recruiter using the skip link reaches the resume and case-study proof points in one click, no exploration required.
- Every Room object and its Brain-mode counterpart open the same underlying content.
- The mode toggle and mute control are always visible and respond instantly.
- The site is fully usable on desktop and degrades gracefully, not brokenly, on mobile.

## Asset manifest
```
assets/tv.svg                  transparent, Videography
assets/camera.svg              transparent, Photography
assets/laptop.svg              transparent, AI and career
assets/play-button-plaque.svg  transparent, YouTube
assets/backpack.svg            transparent, Corporate career / resume
assets/travel-poster.svg       transparent, Countries-visited map
assets/passport-journal.svg    transparent, Trip planning
assets/guitar.svg              transparent, Music
assets/bt-speaker.svg          transparent, Music (social links out)
assets/brain.svg               opaque near-black background baked in, Brain mode hero graphic
assets/preview/contact-sheet-transparent-check.png   quick visual reference of all 10 assets together
```

## Known open items
- Resume PDF.
- Confirmation or edits on the four project one-liners and their status (built and live, actively used, etc.).
- Landscape and wildlife photography selects.
- Videography reel.
- The trip itinerary example and video Spencer said were coming later.
- A decision on the brain-only nodes.
- Any reaction to the proposed palette, once it's actually visible on screen.

None of these block starting the build. Use placeholders and keep going.

## Note on the abandoned Higgsfield scaffold
An earlier pass started this build on Higgsfield, at the subdomain `spencertownley`. That path is no longer being used, this brief supersedes it. The Higgsfield site still exists and is harmless to leave alone; there is no delete step required as part of this handoff.

## Implementation notes

Built from this brief as a React + Vite + TypeScript app. See `README.md` for commands and deploy steps.

Where the brief above and these notes disagree, these notes win: they record Spencer's later decisions. Among them: the Room is a photo, not the illustrated SVGs; violet replaced mint in the Brain; there is no cursor trail; Brain labels pulse and come back rather than staying dissolved; phones get the live room (the grid is a List view); the guitar and books have no buttons and the speaker opens the band panel; the case studies and the "open to roles" line are gone, so the skip link reads "Skip to career and resume".

- `src/content/site.ts`: every section, all copy and links, Brain node labels. Edit copy here, not in components. `src/content/countries.ts`: the 47 countries.
- `src/room/`: Room mode, now photoreal (Spencer asked to replace the cartoon room). `roomView.ts` renders one wide photo plus a depth map with a WebGL shader: it opens on the whole room for a couple of seconds (so visitors see everything is clickable), eases in, then drifts slowly; drag / scroll / arrow keys move it and the mouse steers gently. No dust or grain overlays (Spencer asked for them gone). The chair is a separate cut-out layer (`src/assets/room/chair.webp`) drawn at one depth over a chairless plate, because depth parallax smeared it. Hotspots and the window hover zone (a note about Washington, `washington` in site.ts) are projected with the same math. Phones and tablets get the same live room (`touch` in `RoomScene`): labels always show, a swipe pans, a tap opens, and a hint explains it on arrival. `RoomGrid.tsx` is now the optional "List view" on phones (live room hero, photo tiles, the Washington note, a Back to the room button). The original illustrated SVGs in `assets/` are no longer used by the Room. Room and desktop images live in `src/assets/` and are imported, so they get content-hashed names (Spencer once saw a stale cached photo when they lived in `public/` under fixed names).
- Life outside the window (`src/room/windowLife.ts`, drawn by the room shader in photo space so it moves with the camera and stays behind the frame):
  - the trees sway a pixel or two in slow gusts;
  - three faint cloud wisps drift across the upper panes;
  - one to three birds cross every 22 to 48 seconds;
  - a sasquatch walks along the ridge of the hill in the lower left pane, 30 seconds after the room opens and every 90 seconds after that, alternating direction. Spencer moved him there from the lower right pane.

  He is hidden by anything leafy and only shows through the glass. Spencer wanted everything except the sasquatch almost unnoticeable. The mask (`src/assets/room/window-mask.webp`: sky, foliage, glass) and the walk-cycle atlas (`src/assets/room/sasquatch.webp`) come from the scripts in `assets/room/window-life/`. Regenerate the mask if the room photo changes. All of it is off under reduced motion, and it holds still while the camera is zoomed all the way in.
- `src/laptop/`: in Room mode `/projects` does not open a panel. The camera flies into the laptop screen and `LaptopDesktop.tsx` takes over: a desktop with a folder per project (README with the `why` line, tags, and a sandboxed live preview iframe), plus How I build.txt, Resume.pdf, GitHub, and Say hello. Esc closes a window, then steps back into the room; so does clicking the room around the laptop. The camera stops with the bezel and some of the room still in view, and the desktop is laid exactly over the screen (`src/room/zoom.ts` is shared by the camera and the overlay, and also places the game console). Inside it the pointer is a Mac-style arrow (`src/assets/cursor/`), with the system hand on links. The iframe origins are allowed by `frame-src` in `server.mjs`; add new project hosts there. Brain mode still uses the projects panel.
- `src/brain/`: Brain mode, now a procedural 3D brain in three.js (`brainGL.ts`, lazy loaded) styled after Spencer's reference: glowing sulci from a warped noise field, circuit traces, particles, HUD rings, light streaks, bloom. Rotates at 2 rpm (Spencer found 6, then 2.5, too fast); hovering a node stops the spin so it can be clicked. `nodes.ts` pins each node to a 3D direction on the brain, loosely matched to the region it is named after. Blue nodes also exist in the Room; violet nodes are Brain-only. Spencer's reference replaced mint with violet as the second glow color (still two colors only). Brain panels use a light blue card with dark text for legibility.
- `src/fx/fx.ts`: the one canvas layer, disabled under `prefers-reduced-motion`. It runs a pixel pulse: a Brain label scatters into pixels and flies straight back (on hover in the 3D Brain, on tap in the stacked list), so the label is readable again by the time anyone clicks. Spencer found labels that stayed dissolved confusing. Closing a panel hands focus back to the label that opened it; `BrainStage` ignores that focus, so the label does not pulse again and the spin resumes. The cursor has no trail: Spencer found the trail styles tacky, so `src/fx/CursorGlow.tsx` draws one very soft glow right under the mouse (warm in the Room, blue in the Brain; colors in `base.css`).
- `src/lib/audio.ts`: generated ambient beds and UI sounds. Sound is on by default and starts on the first click, tap, or key press (browsers block audio before that). Mute persists in `localStorage`.
- `src/panels/`: the content panels, one component per section, reskinned per mode by CSS (`src/styles/panels.css`).
- Routes are real paths (`/work`, `/projects`, `/thinking/how-i-build`, ...) and `?mode=brain` selects Brain mode, so any panel in either mode can be linked directly. The skip link goes to `/work`.
- Layout switches to the compact phone layout / stacked Brain list below 640px wide or 480px tall. Phones still land in the real room, with a List view button for the plain grid. Portrait tablets get a dedicated portrait Room layout and the stacked Brain list.
- Round 6 additions: LinkedIn (`links.linkedin`) in the icon tray, career panel, and the laptop's dock. Round 6 also added an "open to roles" line under the name and in the career panel; Spencer had it removed everywhere in round 10 (header, career panel, the phone list views, and the no-JavaScript fallback in `index.html`). Round 10 also removed the case studies entirely (panel section and laptop folder), so the skip link now reads "Skip to career and resume".
- Game console (`console` object, `/games`): in the Room the camera flies toward the TV cabinet (`src/room/zoom.ts`, target `console`), and a head-on close-up photo of the TV and cabinet (`src/assets/tv/`, a wide version and a tall one for portrait screens) merges in during the flight. The close-up rides on the room's TV (the Room publishes its live position in `zoomTrack`, `src/room/zoom.ts`), fades in with feathered edges, and settles into the centered, straight-on view as the camera lands, so it reads as one zoom with no stop in the middle (Spencer asked for smoother, not slower). `src/games/GameConsole.tsx` draws a CRT menu on that TV's glass (pixel font, arrow keys or taps, 8-bit sounds) and plays the same merge in reverse on the way out. Camera flights (laptop and console) use one easing, `flyEase` in `roomView.ts`. The close-up screen boxes are measured in full-size image pixels in `CLOSEUPS`; re-measure them if the close-up photos change. Games are slots in `games.items` (site.ts); give one a `title` and `url` and it plays inside the TV (allow its origin in `frame-src` in `server.mjs`). `minViewport` (and `touchMinViewport` for touch screens, where a game may add its own controller) is the smallest size a game lays out well at; on a smaller glass the console runs it at that size and scales it down. Slot 1 is Jimothy, a Phaser platformer that lives in the CruiseNewsYouCanUse repo (`jimothy/` on branch `claude/wizardly-shannon-utlz76`). It had no deployment of its own, so Spencer chose to host it here: its static build (from commit `8f00d52`) is copied into `public/play/jimothy/` and plays from `/play/jimothy/`. To update it, run `npm ci && npm run build` in that `jimothy/` folder and replace `public/play/jimothy/` with its `dist/` (it builds with relative paths, so any folder works). `server.mjs` serves each `/play/<game>/` folder's own `index.html` and lets the site frame those pages (`GAME_SECURITY`); everything else still refuses to be framed. Lint skips `public/play`. Jimothy adds a wooden controller on touch screens, so it sets `touchMinViewport` to a landscape phone. Slot 2 is More. (`https://makemorepaperclips.com/play.html`), slot 3 is Smoosh. Slot 4 is Smoosh's Daily Glow (Smoosh's `?play=daily`, the same run for everyone each day); it has a `share` entry, so while it plays the TV's bar shows a Share button (the system share sheet, or the clipboard where there is none) that sends `/games?play=daily-glow`. Any `/games?play=<game id>` opens the console with that game already playing, and Menu or leaving drops the parameter. A game that needs more room than the TV glass (Smoosh, a portrait phone game) sets `minViewport`; the console then runs it at a larger size of the glass's shape and scales it down to fit, and Full screen gives it room to run at full size (the button only shows where the browser supports it, so not on iPhone). Phones get the same close-up and menu, but the TV glass is too small to play on there, so on `compact` screens a game grows out of the TV and fills the screen, rendered through a portal above the bars; Menu puts it back on the TV. Brain mode gets a panel (Cerebellum node).
- The console and books were added to the photo by compositing only those regions from an edit, so nothing else moved. In round 10 Spencer removed the buttons on the books (the Writing section is gone; it is in git history) and on the guitar. The band panel moved to the speaker (`music`, "Now playing: Spotted Zebra"); the old speaker-only `listen` panel is gone. Spencer plays bass, and he does not want Downbeat tied to the band: the band panel has no Downbeat note, and Downbeat's own copy (laptop README, How I build) talks about bands in general, never his. Hotspot labels and panel headers show only the section name: Spencer asked to drop the object names (walnut console TV and the like). `name` in `objects.ts` is now only a note on what each object is.
- All my links (`plant` object on the pothos, `/links`, Brain node "All links" on the dendrites): in the Room the camera flies to the plant (`zoom.ts`, target `plant`) and a wall of vines fades in as it lands (`src/links/LinkGarden.tsx`); in the Brain and the list view it simply fades in. Every leaf is one link (`linkGarden.leaves` in site.ts, 17 of them). The two pictures are Higgsfield images (`src/assets/links/`, a wide one and a tall one for portrait screens); leaf centers are measured in `src/links/leaves.ts`, so re-measure if a picture changes. Hovering a leaf lifts a copy of it off the wall, cut out with a leaf mask (`garden-*-mask.webp`, made by `assets/links/leaf-mask.mjs`). Tags are placed around their leaves at runtime so nothing overlaps at any size; on the tall picture the left vine's tags go left. The picture is sized so every leaf and the title card clear the top and bottom bars; on a very short screen (a phone on its side) the leaves keep a tappable size and the wall scrolls instead.
- Round 11 (site review fixes, 2026-12-30): Room hotspots stay in the tab order when they drift off screen (only clicks are blocked), and keyboard focus pans the camera to them (`RoomView.reveal`). The camera also pans up and down where the photo is taller than the view (phones on their side), and dots under a phone's solid top and bottom bars count as off screen. A swipe that starts on a dot or the window pans the room (touch-action none, `beginDrag` from the buttons) and does not open it (`dragMoved`). In the Brain, keyboard focus on a node on the far side turns the brain to face it (`turnTo`). Games get keyboard focus as they start; inside a game the game keeps its keys, Esc included, so the Esc hint hides while playing. A root `ErrorBoundary` plus `src/lib/reload.ts` reload a tab once when a chunk went missing after a deploy. The terracotta used for text and white-on-red buttons is `--red-ink` (#b4412d, 4.5:1 on cream); `--red` stays for decoration. Room photos decode off the main thread (`img.decode()`); the 3840 photo is only fetched for the laptop (`focus({ sharp })`), not behind the TV close-up or the links wall; the window-life images load 4 s in; the Room's clock stops while a panel covers it (`setCovered`); Nunito is preloaded (vite.config.ts); the map's loading placeholder holds the map's size. The map works by tap on touch screens. Touch screens get touch wording (`TOUCH_QUERY`) and no Esc hints. The server redirects /index.html to /, sends www to `ORIGIN`, marks the placeholder pages (`sitemap: false` in routes.mjs) noindex, and no longer sends the retired `interest-cohort` (or `browsing-topics`, which Chromium warns about too).
- Round 12 (more review fixes): the Room recovers when the GPU drops its WebGL context (iPhones do in background tabs): the loss is cancelled so the context can come back, and on `webglcontextrestored` RoomView starts the renderer over on the same canvas (`restore()`; in the worker, `restored` tells the page). three.js restores the Brain by itself. Phone bars grow by the notch and home-indicator insets (`--bar-h` and `--foot-h` use calc() with env()), so JS measures them with `cssLength` instead of reading the property's text; landscape phones get slimmer bars and a panel head without the photo and subtitle; while a panel is open on a phone the bottom bar steps aside (`.sheet-open`). Touch targets are at least 44 px on coarse pointers. The desktop Brain has a node index on the right (`.brain-index`): every node, whichever side it is on; pointing at one turns the brain to it. The 3D tags are mouse targets only (the index is the keyboard and screen-reader way in). Tests: `tests/content.test.mjs` (objects, nodes, leaves, frame-src and copy agree; runs without a build) and `tests/server.test.mjs` (redirects, 404s, noindex, caching, framing, path safety); `.github/workflows/ci.yml` runs lint, build and tests on every push.
- Round 13 (refactor): what the overlays share lives in `src/lib/overlay.ts`: `trapTab` (Tab wraps inside an overlay), `useTakeFocus` (focus moves in on open and back to the opener on close; PanelHost keeps its own, since it stays mounted between panels), `useViewport` and `smooth`. The zoom targets' margins and the TV close-up's are measured from the bars (`barHeights` in `src/lib/cssLength.ts`, re-measured on resize), so a taller phone bar (notch) moves them too. App picks the zoom target from `ZOOM_TARGETS`.
- Favicon: the ST monogram (`public/favicon.svg`); Spencer was shown the options in `assets/favicon-options/`.
- Placeholders are marked in the UI with a dashed "Coming soon" badge. Copy that was drafted rather than supplied: the site intro line, the career panel lead, section leads, the trip-planning skeleton, and the brain-only node text.
- Rendering off the main thread (round 2 audit, 2026-12-05): the Room shader (`src/room/roomGL.ts`) and the three.js Brain (`src/brain/brainGL.ts`) draw in workers on an OffscreenCanvas (`roomWorker.ts`, `brainWorker.ts`; `src/lib/offscreen.ts` hands the canvas over once and keeps its worker across React remounts). The page side (`roomView.ts`, `brainHost.ts`) keeps the camera, input, clock and DOM labels and sends each frame's state. Browsers without OffscreenCanvas WebGL draw on the page as before (same renderer code). A new worker is asked first whether it can draw (`probeWorker`; some WebKit builds have OffscreenCanvas WebGL on the page but not in workers) and the canvas is only handed over after a yes. Firefox draws the Brain on the page (its worker frames did not show on the full-size canvas in testing); its Room still uses the worker. Lighthouse found the old main-thread drawing kept the page busy forever on software WebGL (TBT about 20 s). The Room redraws identical frames (a still camera) only every 250 ms in the worker (WebKit can drop a frame drawn while the canvas was hidden, so never redrawing left it black) and the phone list's hero pauses when scrolled out of view. Keep renderer code free of DOM access.
- Prerendered text (round 2 audit, 2026-12-04): every route's HTML carries its content inside `#root` (hidden until React replaces it; shown by a `<noscript>` style without JS) and per-route JSON-LD. Built by `scripts/prerender.mjs` from `src/prerender/` into `prerender/pages.json`; injected by `server.mjs`. See README "Prerendered page text". `npm test` checks it after a build.
