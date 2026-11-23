# Flip Dungeon

Minesweeper meets a dungeon crawl. Flip tiles, read the danger numbers, grab loot and
go deeper. Built with Vite, TypeScript (strict), plain DOM and Vitest.

## Requirements

- Node.js 20 or newer (Node 26 is used locally).
- npm.
- For deployment: a GitHub account and a Cloudflare account.

## Run locally

```bash
cd flip-dungeon
npm install
npm run dev
```

Open the URL Vite prints (usually `http://localhost:5173/`). `server.host: true` is set in
`vite.config.ts`, so Vite also prints a LAN address for testing on a phone. Local dev is
not protected by Cloudflare Access; only use it on a trusted network.

## Scripts

```bash
npm run dev          # local dev server
npm run test         # unit tests once
npm run sim          # balance simulator (1,000 seeded runs per bot per difficulty)
npm run build        # type-check and build to dist/
npm run verify:prod  # build, then fail if dev-only strings are in dist/
npm run preview      # serve the production build
npm run lint         # eslint
npm run format       # prettier
```

## PWA and offline play

The production build includes a web app manifest and a Workbox service worker. The PWA is
not registered by `npm run dev`; use the production build to test it:

```bash
npm run build
npm run preview
```

- The manifest name is **Flip Dungeon**, display is `standalone`, orientation is
  `portrait`, and the theme/background colour is `#10131c`.
- Icons are in `public/icons/`: 192×192, 512×512 and a 512×512 maskable icon.
- The app shell is precached. After one online load, the game opens offline.
- When a new deployment is available, the app shows **“Update available — tap to reload”**.
  It never swaps the app silently mid-run. The run is auto-saved, so reloading resumes it.

### Service worker and Cloudflare Access

Cloudflare Access protects the deployed site. The service worker only caches the
same-origin app shell and explicitly skips `/cdn-cgi/*` Access endpoints. Access login
redirects go to Cloudflare's identity page and are never cached. If an Access session
expires while the app is open offline, the cached game still opens; going online again
requires signing in through Access before new network requests succeed. The game is a
static app and has no API or server-side data.

## Deploy to Cloudflare Pages (private repo + Access)

These are the browser steps. The repository is private and already contains the app in the
`flip-dungeon/` folder.

### 1. Connect the private GitHub repo to Cloudflare Pages

1. Sign in to the [Cloudflare dashboard](https://dash.cloudflare.com/).
2. Open **Workers & Pages** → **Create** → **Pages** → **Connect to Git**.
3. Authorise GitHub if Cloudflare asks. Choose the private Flip Dungeon repository.
4. Set **Production branch** to `main`.
5. Set the build options:
   - **Framework preset:** Vite (or “None”).
   - **Root directory:** `flip-dungeon`.
   - **Build command:** `npm run verify:prod`.
   - **Build output directory:** `dist`.
   - **Environment variable:** `NODE_VERSION = 22` (optional but recommended).
6. Select **Save and Deploy**. Every push to `main` now deploys automatically. Pushes to
   other branches create preview deployments. If the build uses an older Node, set
   `NODE_VERSION=22` in the Pages environment variables.

### 2. Enable Cloudflare Zero Trust (free plan)

1. In the Cloudflare dashboard, open **Zero Trust**.
2. Choose the **Free** plan (up to 50 users).
3. Pick a team name. This creates `<your-team>.cloudflareaccess.com`.

### 3. Create the Access application and policy

1. In **Zero Trust**, open **Access** → **Applications** → **Add an application**.
2. Choose **Self-hosted**.
3. Name it **Flip Dungeon**.
4. Set **Session duration** to a value you are comfortable with (for example 24 hours or
   1 week).
5. Add the production hostname. For a Pages project that is
   `<project>.pages.dev`; for a custom domain, use that domain. Leave the path empty.
6. Add a policy:
   - **Action:** Allow.
   - **Name:** Approved players.
   - **Include:** Emails. Add each approved email address.
7. Save the application.
8. In **Zero Trust** → **Settings** → **Authentication**, make sure **One-time PIN** is
   enabled. That is the login method players will use.

### 4. Protect preview deployments too

Preview deployments use a different hostname. Add a second Access application for the
preview pattern shown by Pages (for example `*.<project>.pages.dev`), or add each preview
hostname you intend to share. Reuse the same “Approved players” policy or create a group
for it.

### 5. Test the gate

1. Open the production URL in a private/incognito window.
2. Enter an approved email address. Cloudflare emails a one-time PIN.
3. Enter the PIN. The game should load.
4. Try an unapproved email. Access should deny it.

## Add or remove allowed players

1. In **Zero Trust**, open **Access** → **Applications** → **Flip Dungeon** → **Policies**.
2. Edit the **Approved players** policy.
3. Add or remove addresses under **Include** → **Emails**.
4. Save. New sign-ins use the updated list. Existing sessions may remain valid until their
   session duration expires; shorten the session duration if you need faster revocation.

For several apps, create **Access** → **Groups** → **Flip Dungeon players**, put the email
list in the group, and use that group in each application policy.

## Security notes

- Never commit secrets or tokens. The repository has no Cloudflare API token and needs
  none for Pages + Access.
- `.env`, `.env.*`, `.dev.vars`, `.wrangler/` and local files are ignored. Keep it that way.
- The GitHub CLI stores its login token in the OS credential store, not in the repository.
- Keep the GitHub repository private. Access is the gate for the deployed site.
- `public/robots.txt` disallows crawling and `public/_headers` adds `X-Robots-Tag: noindex`
  plus basic security headers. These are belt-and-braces; Access is still the real gate.
- If you add a custom domain, add it to the Access application as well.
- `npm run dev` is not protected. Do not expose it publicly.

## Troubleshooting

- **The app still shows an old build:** close all tabs and reopen the site. The update
  prompt appears when a new service worker is waiting. If it still does not update, clear
  site data for the site and reload.
- **Access login loops:** allow cookies for the site and for `*.cloudflareaccess.com`, and
  check that the application hostname matches the URL exactly. Disable content blockers
  for the login page.
- **Offline does not work:** load the production build once while online and signed in.
  The first load must go through Access so the service worker can cache the app shell.
- **A preview URL is unprotected:** add that preview hostname or its pattern to a second
  Access application.

## Status

- **Milestone 0 — Project setup:** done.
- **Milestone 1 — The board:** done. Seeded floor generation, adjacency numbers, reveal,
  cascade and monster-value marks.
- **Milestone 2 — Combat & progression:** done. Player HUD (HP, shield, level/XP, gold),
  combat and defeated tiles, item collection, scroll targeting, XP/levelling, stairs with
  descend confirmation, clear bonus, floors 1–10 and the Game Over screen.
- **Milestone 3 — Shop & screens:** done. Between-floor shop, title screen, floor summary,
  Dragon + chest victory, Victory screen, run stats and the ⚙️ settings menu.
- **Milestone 4 — Persistence:** done. Versioned auto-save with Continue (board, marks,
  shop state and finished runs), persisted best results and settings, with graceful fallback
  for corrupt or old-version saves.
- **Difficulty modes:** done. Easy/Normal/Hard/Hell presets on top of the base floor table,
  title-screen picker with unlock chain and per-mode bests, shop scheduling, scroll caps and
  a difficulty balance sim.
- **Milestone 5 — Juice & polish:** done. Staggered flips, damage/heal/level-up feedback,
  floating text, Dragon/chest moments, generated Web Audio blips, How to Play, reduced-motion
  support and tall-phone layout.
- **Milestone 6 — PWA & deployment:** done. Manifest, icons, offline app shell, update
  prompt, production-build verification, private repo deployment and Cloudflare Access.

Game logic lives in `src/game/` and is pure (no DOM, no `Math.random`, no timers). The UI
in `src/ui/` renders state and turns pointer/touch/keyboard input into game actions.
