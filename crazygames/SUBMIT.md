# Jet Fang on CrazyGames

Page to submit: https://developer.crazygames.com/

## Files

| What the form asks for | File |
| --- | --- |
| Game files | everything inside `dist-crazygames/` (make it with `npm run build:crazy`) |
| Cover, wide 1920 x 1080 | `crazygames/media/cover-1920x1080.png` |
| Cover, tall 800 x 1200 | `crazygames/media/cover-800x1200.png` |
| Cover, square 800 x 800 | `crazygames/media/cover-800x800.png` |
| Preview video, wide | `crazygames/media/preview-1920x1080.mp4` |
| Preview video, tall | `crazygames/media/preview-1080x1620.mp4` |

`cover.webp` and `cover-tall.webp` in the game folder are the loading picture. They must be uploaded together with `index.html`.

## Form answers

- **Name:** Jet Fang
- **Engine:** HTML5 (the game uses Three.js)
- **SDK:** yes, HTML5 SDK v3
- **Progress Save:** tick it. The game saves upgrades, best score and the chosen jet with the SDK. Without the tick, progress only stays in the player's browser.
- **Multiplayer:** no
- **Devices:** desktop and mobile, landscape and portrait
- **Category:** action, shooting, flying

**Description**

> Fly a night-patrol jet over a stormy sea of islands. Dogfight enemy jets, pick from five missiles and ride along with the missile camera to the hit. Or take one of four armed speedboats and three jet skis: they leap off the waves and hunt sea monsters at sunset. Or ride one of six motorbikes, from superbike to dirt bike, through city traffic in the rain and up into the mountains. Every sector ends with a giant monster: it may rise from the sea, hunt in the clouds or leap between mountains. Choose from eight jets, buy upgrades, call in support drones, and fly from outside or from a working cockpit.

**Controls**

> Mouse: fly and aim. Left button or Space: hold to fire, release a full ring for a power missile. Right button: lock a target. Wheel, Shift and X: speed. WASD or arrow keys also fly the jet. On a speedboat or jet ski, A and D steer, W is full throttle, S slows down and the turret aims with the mouse. On a motorbike, A and D lean, W is throttle, S brakes. Z: jump with a boat, a jet ski or a motorbike. 1 to 5: choose a missile, F: fire it. M, N, B, V: special weapons. C: cockpit. J: weather. P: pause. Touch: left thumb steers, hold Fire and let go when it is full, tap Missile, Nitro and the special weapons.

## How this edition differs from Swat Jats

- Its own name, first jet name and paint
- The CrazyGames SDK: loading and gameplay events, mute, saved progress, and a possible ad after a lost flight (never before 90 seconds of flying)
- No fullscreen button, because CrazyGames has its own
- The start screen opens by itself, so one click starts the flight
- No text under 11 pixels

The switch is `src/game/edition.ts`, the SDK code is `src/game/portal.ts`, and the page changes are in `vite.config.ts`. `npm run build` still makes Swat Jats in `dist/`.
