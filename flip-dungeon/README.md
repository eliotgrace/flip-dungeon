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
- Because the site is behind Cloudflare Access, the manifest link is emitted with
  `crossorigin="use-credentials"` (`useCredentials: true`) so the browser sends the Access
  session cookie when fetching the manifest and its icons. The service worker and icons are
  same-origin and use the same signed-in cookie. `npm run verify:prod` asserts the attribute
  and that the PWA files are present.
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

## Boss fights

- **Easy:** the Dragon is a one-hit fight.
- **Normal/Hard:** the Dragon has boss HP (20 / 25) and fights over several exchanges. Each tap deals your level in damage, then the Dragon hits back with its power (shield first). Damage stays on the Dragon if you leave to collect items. The counterattack still happens on the killing blow.
- **Hard:** once the Dragon is revealed, every other tile reveal costs 1 HP (shield first) until it dies. The boss panel shows **“The Dragon is awake 🔥”**.
- **Hell:** the Hydra has a body (boss HP 14, power 2) and four heads. Heads are hidden monsters, appear in the legend and count toward the static numbers. The body is protected until all heads die; each head slain gives the remaining heads +1 power. Then the body fights over several turns and leaves the chest.
- The Max HP shop offer costs 4 more each time you buy it in a run.

## Meta progression (Phase 1)

- **Gems 💎** are earned at the end of every run, win or lose: completed floors, fully cleared floors and the final boss, scaled by difficulty (Easy ×0.5, Normal ×1, Hard ×1.5, Hell ×2). Cursed Idol doubles the run's gems.
- **Camp ⛺** (from the title) shows the gem balance and tabs for **Relics**, **Classes** and **Achievements**. Unlocks cost gems and ask for confirmation.
- **Relics** are offered as 1 of 3 after floors 3 and 6 (or Skip). They last for the run and use the requested effects with no hidden boss-HP trade-offs. Current highlights: Lucky Coin +2 gold/pile, Glass Sword +2 boss damage / −8 max HP, Berserker +1 per 8 missing HP, Miser’s Pouch gold ÷ 10. Owned relics appear as small HUD icons with tap/hover details.
- **Classes** are chosen on the title screen: Adventurer, Knight, Rogue and Cleric. The first is free; the others unlock with gems. Knight starts with 3 shield, cap +3, +1 shield each floor and pays +2 for shop potions; Rogue starts with +2 scrolls, +50% gold and −3 max HP; Cleric heals +50% from potions (rounded up) and earns −25% XP.
- **Achievements** are one-time gem rewards with a locked/earned list in Camp. Existing best results retroactively award the achievements they prove; best results and difficulty unlocks are preserved.
- **Saves:** meta lives separately in versioned `flipdungeon.meta`; the run save is now version 6 and migrates v5 runs. Dev-only `?gems=500` adds test gems.
- **Sim reporting:** the baseline difficulty targets pass (Easy 99.7%, Normal 99.3%, Hard 61.1%, Hell 33.8%) and the full unlock is about 29 typical Normal runs. Class/relic win-rate guardrails were removed because Hard sits on a boss threshold; the sim now reports win rate plus average and median **boss margin** change (HP + shield after the boss dies, as % max HP; losses count as 0) per difficulty.

## Deploy to Cloudflare Pages (private repo + Access)

These are the dashboard steps used for this project. The repository is private and the app
lives in the `flip-dungeon/` folder.

### 1. Import the private repo into Cloudflare Pages

1. Sign in to the [Cloudflare dashboard](https://dash.cloudflare.com/).
2. Open **Workers & Pages**.
3. Click **Create application** → **Pages** tab → **Import an existing Git repository**.
4. Authorise GitHub if asked and choose **eliotgrace/flip-dungeon** (private).
5. Set **Project name** to `flip-dungeon` and **Production branch** to `main`.
6. Set the build options:
   - **Framework preset:** **None**
   - **Build command:** `npm run build`
   - **Build output directory:** `dist`
   - Open **Root directory (advanced)** and set `flip-dungeon`
   - Add the environment variable **`NODE_VERSION`** = **`22`**
7. Click **Save and Deploy**.
8. Wait for the first deployment. The production URL is
   `https://flip-dungeon.pages.dev`.

Every later push to `main` deploys automatically. The project uses `npm run build`;
`npm run verify:prod` is the local check that also fails if dev-only strings or the PWA
credential settings are missing.

### 2. Enable Zero Trust (free plan)

1. In the Cloudflare dashboard, open **Zero Trust**.
2. Choose the **Free** plan (up to 50 users).
3. Set the team name; this creates `<team>.cloudflareaccess.com`.
4. In **Zero Trust → Settings → Authentication**, enable **One-time PIN**.

### 3. Protect production and previews

1. Open the Pages project → **Settings → Preview access → Restrict previews**. This
   protects preview deployments with Access.
2. Open **Zero Trust → Access controls → Applications**.
3. Click **Edit** on the Flip Dungeon application (or add it if it does not exist).
4. Add the public hostname:
   - **Subdomain:** leave empty.
   - **Domain:** `flip-dungeon.pages.dev`.
   - **Path:** empty.
5. Add the wildcard hostname `*.flip-dungeon.pages.dev` in the same application so preview
   deployments are covered.
6. Save the application.
7. Add an **Allow** policy:
   - **Name:** Approved players.
   - **Include:** **Emails**.
   - Add each approved email address.
8. Save the policy.

### 4. Add or remove allowed players

1. Open **Zero Trust → Access controls → Applications**.
2. Click **Edit** on the Flip Dungeon application.
3. Open the **Approved players** policy.
4. Under **Include → Emails**, add or remove addresses. This is how you add friends.
5. Save. New sign-ins use the updated list. Existing sessions can remain valid until the
   session duration expires; shorten it if you need faster revocation.

For several apps, create **Zero Trust → Access controls → Groups**, put the email list in a
group, and reuse that group in each application policy.

### 5. Test the gate

1. Open `https://flip-dungeon.pages.dev` in a private/incognito window.
2. Enter an approved email address and submit.
3. Cloudflare emails a one-time PIN. Enter it.
4. The game should load, the manifest should load without an Access error, and the browser
   should offer installation.
5. Try an unapproved email; Access should deny it.
6. Open a preview URL to confirm previews are also gated.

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
- **A preview URL is unprotected:** open the Pages project → **Settings → Preview access →
  Restrict previews**, and make sure `*.flip-dungeon.pages.dev` is in the Access application.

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
- **Boss fights:** done. Multi-turn Normal/Hard Dragon with boss HP and Hard awake pressure,
  the Hell Hydra body and enraging heads, boss HP bar, boss-aware oracle sim and the rising
  Max HP shop price.
- **Milestone 5 — Juice & polish:** done. Staggered flips, damage/heal/level-up feedback,
  floating text, Dragon/chest moments, generated Web Audio blips, How to Play, reduced-motion
  support and tall-phone layout.
- **Milestone 6 — PWA & deployment:** done. Manifest, icons, offline app shell, update
  prompt, production-build verification, private repo deployment and Cloudflare Access.
- **Meta progression - Phase 1:** done. Persistent gems, Camp, the 12 spec relics and four
  spec classes, ten achievements with retroactive awards, separate versioned meta save,
  v5 run migration and two-sided class/relic/gem sim reporting.

Game logic lives in `src/game/` and is pure (no DOM, no `Math.random`, no timers). The UI
in `src/ui/` renders state and turns pointer/touch/keyboard input into game actions.
