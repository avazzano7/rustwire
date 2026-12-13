# Rustwire

A cyberpunk/steampunk 3D action roguelite that runs in the browser. Built with Three.js and Vite.

Fight through a rain-soaked brass-and-neon city, collect parts, build your gear, and reach the failing Core at the top.

## Run locally

```
npm install
npm run dev
```

Then open the address Vite prints (usually http://localhost:5173).

## Controls

- WASD / Arrow keys: move
- Left click or J/K: steam-punch (click aims at the cursor; the 3rd hit in a chain is a heavier finisher)
- F: toggle FPS / render-resolution readout
- Space / Shift / Right click: dash (brief invulnerability, can cancel into a punch)

## Deploy

Import the repo in Vercel. The defaults work: build command `npm run build`, output directory `dist`.

## Status

Prototype. Done so far: lit street scene, bloom, rain, steam, neon signs, moving gears, dash, steam-punch combo with hit-stop and screen shake, Cinderling enemy (chase, telegraph, lunge), respawning waves.
Next: real run flow (death/restart), more enemy types, loot and parts.
