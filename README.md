# SWAT JATS — launch

**Click `play.html` (or just open `index.html`) to start the game** (or double-click `index.html`). Both open the game immediately in your browser.

## Inside this folder

| File | What it is |
| --- | --- |
| `play.html` | **Click-to-play launcher** with the game icon; forwards straight to `index.html`. |
| `index.html` | The whole game — one self-contained file (scripts, styles and fonts are inlined). |
| `icon.ico`, `swat-jats.ico`, `icon-*.png` | The SWAT JATS game icon (used by the tab, the launcher and install prompts). |
| `manifest.webmanifest` | Lets you install the game like an app (Address bar → Install / Create shortcut). |
| `launch.sh` · `launch.cmd` | Optional scripts: start a tiny local server and open the game (best for bookmarks/share links). |

## Full-window playfield

The game fills your whole browser window in whatever shape it has, and the enemy waves, boss arenas and ship scale adapt to fit.
Press the **Fullscreen** button (top-right, next to the mission log) or F11 for distraction-free play.
The mission log (book icon) now holds the story, the field guide, the M/N/B specials and the full control list.

## Sound

Fully synthesized in your browser — no audio files. The menu plays "Night Claw", an original rock theme written for this game (`music.ts`). To hear your own song there, put a file named `menu-song.mp3` next to `index.html`. Real layered missile launches (lock-on tone, ignition pop and crackle, motor roar, Doppler whoosh), positional explosions, jet flybys, rolling thunder, monster roars, boss klaxons, a low-hull alarm and a quiet engine/wind hum that follows your speed. The speaker button (top right) mutes everything; your choice is remembered.

## How to play

- Fly with the **mouse**: the jet turns toward the cursor and the guns aim there. **Right-click** an enemy to lock it, use the **wheel** for speed
- Or fly with **WASD** / **arrow keys**. W climbs, S dives
- On a **phone**: see "On a phone" below
- **Don't touch the sea or the ground**: the jet explodes, whatever hull it has left. The auto pilot and the missile camera keep it out of trouble. Jets that are shot down burn, fall and explode below
- **Nitro**: hold **Shift**. Fire bursts from the engines for about 4.5 seconds, then the tank refills by itself in about 6. **X** brakes
- **Cockpit**: press **C** to sit in the pilot's seat, **C** again to go back outside. The dials and screens are live, and every button on the side panels works
  - **T** auto pilot (steer yourself at any time to take over) · **Y** auto shot · **H** night vision · round **Gun** button (hold) and red **Missile** button
- **Weather**: night storm, moonlight, thunder, golden evening, snowfall, blood sunset and clear sky take turns about once a minute. Press **J** or the cloud button for the next one
- **Missile menu** (bottom of the screen): press **1** to **5** or click to choose, then **F** or the **middle mouse button** to fire
  - **1 Hunter** fast, one target · **2 Swarm** eight small missiles · **3 Cluster** splits into many blasts · **4 Shock** lightning jumps to jets nearby · **5 Inferno** slow, with a huge fireball
  - Each missile has its own color: yellow, violet, green, blue, orange-red. The cards show the real 3D missiles, and the chosen one hangs under your wings
  - The camera follows the missile and shows the hit. Your jet flies itself and can't be hurt meanwhile. **F** or a click goes back to the jet, **G** turns this camera off or on
- Homing missiles: keep a target near the crosshair until LOCK, they launch by themselves
- Drone orders (formation, hunt, guard): **Q**
- Classic 2D version: add `?classic` to the address
- Fire: hold the **left mouse button** or **Space**. Keep holding until the ring is full, then release for a **power missile**: one hit destroys any jet, and bosses lose a big piece
- **M** scatter cannon · **N** nova pulse · **B** rocket barrage · **V** thunderstrike (orbital lightning) — or tap the weapon buttons on screen
- **Support drones**: every level-up launches one, up to three. They fly in formation, hunt ahead of you or shoot down incoming fire, whichever you order. From Sector 02 you always have at least one
- **P** / **Esc** pause · **Enter** start or retry · book icon opens the mission log

Each sector is a wave of hostile jets (Hornets, Lances, Widows, Splinters, Bastions, plus the Choir's own Wasp and Marauder jets) with bats and sea serpents among them, followed by a monster boss: Brinespine, Gloommaw and others rise from the sea, Nightfang hunts in the clouds, Grimhowl and Rotjaw leap from mountain to mountain, and the Horned Titan wades in from the deep. Cantor-01 waits in sector 10. Every boss you defeat ranks you up and drops salvage (PWR, MSL, LAS, FIX, SHD). Eight airframes are in the hangar — SJ-1 Night Claw, KF-3 Kestrel, F-22 Raptor, F-16 Viper, J-10 Dragon, NX-7 Batwing, Su-27 Flanker and Rafale — each with its own speed, laser style and strengths, plus six liveries (including Onyx).

### Speedboats and jet skis

The start screen has four shelves next to the hangar strip: **Jets**, **Speedboats**, **Jet skis** and **Motorbikes**.

| Craft | What it is |
| --- | --- |
| **SB-1 Riptide** | Mahogany speedboat, strong hull |
| **SB-2 Stiletto** | Long, narrow racer, the fastest boat |
| **SB-3 Manta** | Two hulls, stays flat in turns, strong power missile |
| **SB-4 Bulwark** | Patrol gunboat, the toughest hull, slow |
| **JS-1 Wasp** | Sport jet ski, sharp turns |
| **JS-2 Mako** | Long jet ski, the fastest craft on the water |
| **JS-3 Hopper** | Stand-up jet ski, leaps highest, hardest to hit |

- **A / D** steer, or the mouse: the craft turns toward the cursor. **W** is full throttle, **S** or **X** slows down, **Shift** is nitro.
- The gun turret follows the mouse. Without a mouse it finds its own target.
- **Z** jumps with a boat or a jet ski (**E** works too), on a phone the **Jump** button. The Hopper jumps highest. Off a wave or with nitro it goes higher, and gives points.
- They really leap off the waves. A leap of more than 6 meters gives points, on a jet ski 4.6 meters are enough.
- Boats and jet skis have 14 skins: the six paints of the jets and eight drawn ones (Inferno, Tiger, Koi, Tidal, Neon, Rally, Dazzle, Liquid Gold).
- **C** goes to the helm or the handlebar, with four working gauges.
- Out here you meet the **Razorfin**, a reef hunter that jumps over the boat, and most of the bosses are sea monsters.

### Motorbikes

| Bike | What it is |
| --- | --- |
| **MB-1 Rosso** | Track superbike |
| **MB-2 Dune** | Motocross dirt bike, made for the hills |
| **MB-3 Vipera** | Naked streetfighter |
| **MB-4 Nomad** | Mountain enduro |
| **MB-5 Baron** | V-twin cruiser |
| **MB-6 Volt** | Electric street bike |
| **MB-7 Cricket** | Two-stroke dirt bike |
| **MB-8 Mesa** | Desert rally bike |
| **MB-9 Imp** | Street dirt bike |
| **MB-10 Apex** | Race track prototype |
| **MB-11 Margrave** | Classic racing bike |
| **MB-12 Marlin** | Top-speed racing bike |

Motorbikes are for racing. Press **Race** on the start screen and choose a race. **Career** has 15 races in three groups; a race opens when the one before it is done. **Quick race** lets you choose the road, the kind of race, the number of riders and the police yourself.

| Race | How to win |
| --- | --- |
| **Sprint** | Finish in the first three |
| **Knockout** | The last one at each gate is out |
| **Time trial** | You against the clock |
| **Checkpoints** | Reach each checkpoint before time runs out |
| **Police run** | Reach the garage before they stop you |
| **Duel** | Beat one rider |

| Do this | Computer | Phone |
| --- | --- | --- |
| Steer | **A / D** | left thumb |
| Gas | **W** | always on |
| Brake | **S** or **X** | **Brake** |
| Nitro | **Shift** | **Nitro**, hold or tap |
| Slow motion for tight gaps | **Space** | **Focus** |
| Jump | **Z** | **Jump** |
| Back on the road | **R** | by itself |

- The road is wide, with three lanes each way, and bends through the city, over bridges and into the mountains. Let go of the bars and the bike keeps its lane.
- The race clock shows hundredths of a second. At every checkpoint you see how much faster (green, -) or slower (red, +) you are than your own best ride, the gold time or the nearest rider.
- Nitro fills when you ride close past cars, behind another rider, or jump off a ramp.
- **Police**: the stars by the map show how badly they want you. They ram, and from three stars on they block the road: look for the gap. If you stand still beside them, you are caught.
- **Easy**, **Normal** and **Hard** change how fast the others ride and how much the bike helps in bends.

### Team Battle

Two teams of jets fight, orange **Ember** and blue **Frost**. Whoever shoots down all enemy jets wins. You play against bots, or with friends in a room. Jets only, for now. All rules are in `docs/team-battle.md`.

Press **Team Battle** in the menu and choose:

- **Teams**: 1 v 1, 1 v 2, 1 v 3, 2 v 2, 2 v 3, 3 v 3 or 4 v 4. A smaller team gets armour that mends itself
- **Minutes**: 2, 5, 7 or 10. Longer matches have more jets for each team
- **Bots**: Easy, Normal or Hard

In the battle:

- Who is shot down gets the next jet after 5 seconds, as long as the team has one
- The sky is open: no zone, no wall. Only at the far edge your jet turns back by itself
- Fly through crates for missiles, armour, repairs, flares and a stronger gun
- A jet that touches the ground or the sea explodes

| Do this | Computer | Phone |
| --- | --- | --- |
| Flares, when a missile follows you | **E** | **Flares** |
| Player list | hold **Tab** | tap the score at the top |
| Watch the next teammate when you have no jet left | **F**, **Space** or click | **Next** |

Flying, shooting, missiles, nitro, the cockpit (**C**) and night vision (**H**) work as in the missions. Auto pilot, auto shot, drones and the **M N B V** weapons are off, so that it stays fair.

**With friends:** press **Team Battle**, **With friends**, **Create a room**, then **Send the link**. Friends open the link, or type the 5 letters. Whoever made the room starts the battle. Up to 8 people can play, on phones and computers together. Bots fill the empty places, and a friend who comes late gets the jet of a bot.

**The server** for friends runs in your own Cloudflare account, on the free plan. Put it online once, and again after every change of the rules, the bots or the land:

```
npm run server:login
npm run server:up
```

The first command opens the browser, where you allow it. The second one puts the server online and writes its address into `src/battle/address.ts`. Then commit and push. Until an address is there, the game shows only the matches against bots. If the game gets a new web address, add it to `SITES` in `server/wrangler.jsonc` and run `npm run server:up` again. To try everything on your own computer, run `npm run server:try` in one window and `npm run dev` in another: the game from `npm run dev` always uses the server on your own computer.

Where to find it: rules, bots and flying are in `src/battle/` and know nothing about the browser. `keeper.ts` is one room on the server, `line.ts` and `away.ts` are the player's side of it, `wire.ts` is the language between them. The server itself is `server/index.ts`. The 3D picture is `src/game3d/battle.ts`, with the crates in `arena.ts` and burning jets on their way down in `falls.ts`. The screens are `src/components/battle.tsx` and `friends.tsx` with `src/battle.css`. On the CrazyGames site and in the classic version the button is hidden.

### On a phone

The game is always shown sideways, however you hold the phone: there is no "turn your phone" screen. Held upright, the whole picture is simply turned by a quarter, touch included. The first tap asks the browser for the full screen. In an app that keeps its own bar on the screen, such as Messenger, the game is shown a little smaller, so nothing is cut off. (On the CrazyGames site, Jet Fang leaves turning and full screen to their page.)

- **Left thumb**: put it anywhere on the left side and move it to steer
- **Fire**: hold it, let go when the ring is full for a power missile
- **Missile** fires the chosen missile; tap a card at the bottom to choose another
- **Nitro**: hold it, or tap it to keep it on. **Brake**: hold it
- **Scatter**, **Nova**, **Barrage** and **Thunder** have their own buttons; the colored rim closes while they reload
- **Auto fly** and **Auto shot** take over steering or shooting

Phones draw the same world with lighter settings, and the picture gets a little softer or sharper by itself to stay smooth. The game remembers what suited your phone and starts there next time. A phone that can't hold 60 pictures a second gets an even 30 instead of a restless number in between. Computers are not affected.

Where to find it: the settings are in `src/game3d/detail.ts`, the sideways page is the small script at the end of `<head>` in `index.html` with `src/game/sideways.ts`, the cheap glow for phones is `src/game3d/glow.ts`, and `src/game3d/bundle.ts` draws land, roads and houses in a few big batches.

## If something does not load

Any modern browser can open `index.html` straight from disk. If your browser blocks local files, start a local server in this folder instead:

```
python3 -m http.server 4317      # then open http://127.0.0.1:4317/
npx serve .                      # or any static server
```

On desktop you can also install the game as an app: open it, then use the browser's **Install app / Create shortcut** option — it uses the SWAT JATS icon.

## Two editions, and putting them online

- `npm run build` makes this game, Swat Jats, in `dist/`. On Vercel: framework **Vite**, root directory `./`, build command `npm run build`, output directory `dist`.
- `npm run build:crazy` makes **Jet Fang**, the edition for CrazyGames, in `dist-crazygames/`. What to upload and what to write in their form is in `crazygames/SUBMIT.md`.

## How the 3D world is made

Everything is generated in code when the game starts; no image or model files are loaded.

- **Procedural instancing**: forests, boulders, houses, fuel tanks, guard rails, street lamps, bridge pillars and traffic are drawn as instances placed by the island's own noise (`world.ts`, `roads.ts`).
- **PBR surfaces**: rock, grass, sand, asphalt, brick and rusted steel each have color, normal, roughness and metalness maps (`surfaces.ts`). Jet skins have scratches, chipped paint and grime; Choir jets add rust (`textures.ts`).
- **Planar reflection**: the scene is drawn again from below the waterline and mirrored in the sea and on wet roads (`mirror.ts`).
- **Volumetric light**: lighthouse beams and sun shafts are marched through mist against the scene depth (`volumetric.ts`).
- **Loader on the cover**: a missile flies to its target while a number counts from 0 to 100 %. The number is real: download, painting the surfaces, building the world, shaders, hangar pictures. The cover and the loader are plain HTML at the top of `index.html` (`#load`, `#loader`), and `coverFirst` in `vite.config.ts` moves styles and code behind them, so they show before the game has arrived. `src/game/loading.ts` holds the share of each part, `src/game3d/ahead.ts` paints the surfaces one by one, and `open` in `engine.ts` lets the graphics driver build the shaders side by side.
- **Smooth on computers**: everything that is slow the first time happens behind the cover: each shader is drawn once into the picture, its shadow and the mirror (`rehearse` in `engine.ts`), and the flight's instruments are drawn once, too faint to see (`components/rehearsal.tsx`), on phones together with the touch buttons. Jumps to another place build their land in small portions while the picture is dark (`settle`). `pace.ts` times the graphics chip and gives the picture as many pixels as fit into a 60th of a second, remembered for each kind of craft. `src/game/album.ts` keeps the hangar pictures for the next visit. Phones have their own way (`tunePhone`).
- **Menu, cover and icon**: the start screen is a flight through the game's own world, with another weather each time round, and with its fractal mountains, trees, sea, volumetric clouds, god rays, smoke particles and wingtip vortices. `poster.ts` places the title, the five missiles and two drones around the chosen jet and takes a picture of the same world as wallpaper for the other menus. The lettering is drawn from code (`logo.ts`). `tools/cover-art.ts` photographs `cover.webp` and `cover-tall.webp` in the game itself, and `tools/cover.ts` draws the icon.
- **Terrain**: ridged fractal mountains, worn by a simulated erosion pass, with bare rock on the cliffs (`terrain.ts`).
- **Speedboats and jet skis**: a stack of boxes rounded by Catmull-Clark subdivision (`subdivide.ts`; the start screen shows it happen). Every pixel of the varnish sends out a ray that finds sky, clouds, sun, coast, waves or the craft itself (`varnish.ts`). `shipyard.ts` holds the tools, `riptide.ts`, `speedboats.ts` and `jetskis.ts` the shapes, `fittings.ts` the small parts, `rider.ts` the people on board, `skins.ts` the eight drawn skins, `boat.ts` the paint, and `fleet.ts` the numbers for speed, floating, spray and cameras. A new craft needs a shape, a paint and a row of numbers.
- **Motorbikes**: panels cut, bent and given a rolled edge, held by real screws (`plate.ts`, `motorbikes.ts`, `dirtbikes.ts`, `racebikes.ts`, `cycle.ts`). The rider's arms and legs reach for bars and pegs by inverse kinematics (`rider.ts`). Two wheels with springs and grip follow the ground (`riding.ts`).
- **Town**: every building is worked out from a number, with rooms behind the windows (`town.ts`, `facade.ts`). Drivers with their own mind (`cars.ts`, `streets.ts`), lights that move and fall on everything (`lights.ts`), and wrecks cut into real pieces (`fracture.ts`). `tour.ts` joins it all and draws the HUD.
- **Races**: `src/race/career.ts` holds the riders, roads and races, `race.ts` how the others ride, the police and who wins, `clock.ts` the time in hundredths, and `course.ts` the arches and arrow boards. Only riders see the wide, winding road (`roads.ts`); for all other craft it stays as it was. The screens are in `components/race.tsx`, and the race song is made from notes in `music.ts`.
- **Fire, rain and speed**: burning wrecks are volumes with depth and heat (`volumetric.ts`), wet roads mirror the street (`mirror.ts`), and only the world is smeared by speed, not the rider (`engine.ts`).
- **Open sea**: Gerstner waves, and a map of foam and ridges that hulls and monsters leave behind (`world.ts`, `wake.ts`). Buoyancy pushes on many points of the hull, so it climbs, leaps and lands (`buoyancy.ts`). Spray is made of particles lit by the sunset (`surf.ts`, `effects.ts`).
- **Sea monsters** use the same things: ray traced wet skin, spray, foam, and they rock in the waves. `monsters.ts`, `razorfin.ts`
- **Sea, air and clouds**: a wave shader, light scattering with haze in the valleys (`atmosphere.ts`), and clouds you can fly through (`cloudscape.ts`).
- **Monsters and cockpit**: grown from code, with bones, jaws and wings (`monsters.ts`), and a cockpit with dials, live screens, a gunsight glass and rain or frost on the canopy (`cockpit.ts`, `components/cockpit.tsx`).
- **Weather**: seven skies with their own light, clouds, haze, waves and film grade. Snow covers mountains, trees and roads, and flakes, rain and lightning come and go with it (`world.ts`).
- **Particles**: wingtip vortices, wreckage and burning blasts (`flow.ts`, `effects.ts`).
- **Missiles and drones** (`rockets.ts`, `deck.ts`, `drones.ts`): one instanced model each for the missile, the cluster drone and the support drone, with shiny metal that mirrors the sky, a row of glowing beads in the missile flame and colored smoke. The missile menu, the start screen and the cover all use the same models.
- **Bloom and color grading**: lamps, windows, engines and missiles glow; shadows, midtones and highlights are graded separately for each weather (`engine.ts`).
