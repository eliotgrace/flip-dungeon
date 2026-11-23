# Flip Dungeon

Minesweeper meets a dungeon crawl. Flip tiles, read the danger numbers, grab loot and go
deeper. Built with Vite, TypeScript, plain DOM and Vitest.

**The game lives in [`flip-dungeon/`](flip-dungeon/).** Full local-run, simulator, PWA,
deployment and Cloudflare Access instructions are in
[`flip-dungeon/README.md`](flip-dungeon/README.md).

Quick start:

```bash
cd flip-dungeon
npm install
npm run dev
```

The production build is deployed through Cloudflare Pages and protected by Cloudflare
Access (one-time PIN login for approved email addresses). See the app README for the
click-by-click setup, including how to add or remove allowed players.

Design notes and balance history: [`flip-dungeon-plan.md`](flip-dungeon-plan.md).
Other game ideas: [`game-ideas.md`](game-ideas.md).
