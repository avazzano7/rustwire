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

- Click the game once to capture the mouse (Esc releases it)
- WASD / arrows: move (relative to the camera)
- Mouse (or Q/E): look around
- Left click or J/K: steam-punch (aim-assisted toward a nearby enemy; the 3rd hit in a chain is a heavier finisher)
- Space / Shift / Right click: dash (brief invulnerability, can cancel into a punch)
- F: toggle FPS / render-resolution readout

## Deploy

Import the repo in Vercel. The defaults work: build command `npm run build`, output directory `dist`.

## Status

Prototype. Art direction: dark, wet cyberpunk noir with an over-the-shoulder camera. Done so far: procedural PBR streets and facades, wet reflective asphalt, sodium street lamps with light shafts, film grade, articulated humanoid hero and Stoker enemies, dash, steam-punch combo with hit-stop and screen shake, respawning waves.
Next: real run flow (death/restart), more enemy types, loot and parts.
