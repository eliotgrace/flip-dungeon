# Flip Dungeon

Minesweeper meets a dungeon crawl. Flip tiles, read the danger numbers, grab loot and
go deeper. Built with Vite, TypeScript (strict), plain DOM and Vitest.

## Scripts

```bash
npm install
npm run dev      # local dev server
npm run test     # run the unit tests once
npm run sim      # balance simulator (1,000 seeded runs per bot per difficulty)
npm run build    # type-check and build to dist/
npm run preview  # serve the production build
npm run lint     # eslint
npm run format   # prettier
```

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

Game logic lives in `src/game/` and is pure (no DOM, no `Math.random`, no timers). The UI
in `src/ui/` renders state and turns pointer/touch/keyboard input into game actions.
