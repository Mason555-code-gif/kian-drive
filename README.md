# Kian Drive

A 3D open-world driving simulator that runs in the browser. There is nothing to install or build.

## Play

Host this repository on any static web server and open `index.html`. ES modules do not load from `file://`, so double-clicking the file will not work.

```
python3 -m http.server 8000     # then open http://localhost:8000
```

To put it online with GitHub Pages: repository **Settings > Pages > Deploy from a branch**, choose `main` and `/ (root)`. The game is then at `https://<user>.github.io/kian-drive/`.

## What is in it

- **Loading screen**: pictures taken in the game, the menu song from your first tap or key press (browsers keep a page silent until then), and a full-width visualiser that is also the progress bar.
- **Main menu**: Freeroam, Racing, Garage, Settings and your account, with menu music and a visualiser that follows it. The Main menu button brings you back from anywhere in the game.
- **Racing**: time trials on four maps with three tracks each: Tokyo at night, Shanghai at night, San Francisco in the morning and the Swiss Alps in the afternoon. You race your own best time, shown as a ghost car. Use a car from your garage or a loan car. The pause menu can swap the car or modify it, which restarts the race. Online racing is shown but locked, for a later version.
- **Accounts**: register and log in with a username and password to keep your cars, their mods, money and race times. See [docs/ACCOUNTS.md](docs/ACCOUNTS.md) to turn on online accounts; until then each account lives on the device it was made on.
- **Four picture modes**: Low (for phones), Medium, High and Premium. The game asks once on each device and you can change it later in Settings.
- **The city of Kian**, on a map 10.24 km on each side: curving streets with room between the buildings, a downtown skyline, a grand Arc District, a small Old Town, leafy suburbs, a harbour, a river with a long park on both banks, wide boulevards and two elevated highways with slip ramps down to the streets. One of each monument. Around it lie countryside, four towns, a mountain pass, a race circuit and an airfield. Working traffic lights, traffic, parked cars and pedestrians.
- **Longreach Bridge and Velocity Island**: a 3.6 km sea crossing, about half a minute at 200 km/h on the speedometer, to an island ringed by a wide 11.9 km banked speed loop with no traffic. Stop in one of the painted boxes behind the start line to be asked whether to start a time trial of one lap.
- **Places to go inside**: 21 brand dealerships, convenience stores, cafes, fuel station shops and three mod garages. Buying a car at its own dealership costs 8% less than in the Cars window, and the car is handed over outside.
- **Satellite map**: a minimap that opens into a full map you can zoom, pan and place waypoints on, with a route along the roads.
- **28 real cars**, each with its own power, weight, gearing and grip. Five of them (McLaren P1, Nissan Skyline GT-R R34, Mazda RX-7, Subaru Impreza WRX STI and Dodge Challenger Hellcat) use real 3D models, the others are modelled in code from published dimensions. The fastest is the Yangwang U9 Xtreme and the quickest off the line is the Tesla Roadster; the 0 to 100 bars are worked out from every car's own numbers against those two.
- **Cars window** (`G`): Shop (sort by top speed, acceleration, lowest or highest price), Modify (paint, wheels, body, parts with brakes and nitrous, tuning) and Garage. In Modify everything can be tried on first: it goes into a cart with a live total, items can be taken out again, and one check-out pays for the lot. Part prices grow with the price of the car. Every part says in green what it would improve. In the stats white is the car as it is now and green what the cart would add; at check-out the green flows into the white. 60–TS is the time from 60 km/h to top speed. Nitrous is not counted. In the game it has its own music player with a visualiser, pause and volume, which are remembered.
- **$RS**: earned for distance, drifts, near misses, air time and discovering areas. Every player currently has unlimited money. Set `INFINITE_MONEY = false` in `src/game/profile.js` to turn that off.
- **Car radio** (`T`): play, pause, skip, volume knob and a live visualiser.
- Synthesised engine sound for each engine layout, and an electric drive sound for EVs.
- Day and night, four kinds of weather, four cameras, manual or automatic gearbox, gamepad support.

## Controls

| Key | Action |
| --- | --- |
| W A S D or arrows | Drive or walk |
| Space | Handbrake, jump on foot |
| F | Get in or out |
| E | Use a counter, buy a display car, modify in a mod garage |
| G / M / Esc | Cars / map / settings (Esc pauses a race) |
| T | Radio on or off |
| C, B | Camera, look back |
| R | Put the car back on the road |
| H, L | Horn, headlights |
| V | Turn a tipped car back onto its wheels, or free one that is stuck in something |
| Z X J | Left, right, hazard lights |
| Q E | Shift down, up (manual) |
| Shift | Nitrous in the car, called Boost in an electric one (fit it under Cars, Modify, Parts), run on foot |
| Enter | Start a time trial, when asked at the start line of the island loop |
| Shift twice | Ultraboost (SuperBoost in an electric car): with a full bar, twice the push and it empties three times as fast |
| Q | Launch Control, at a standstill, in cars that reach 60 km/h in under 2 seconds |
| E, Q | Fly up, down (Tesla Roadster only, not in races) |
| N, P | Skip an hour, frame rate readout |

### Speed

Everything the player reads, speeds and road distances alike, is half the simulation's own number, because that is how fast the driving feels. `src/game/units.js` holds the scale. Lengths in this file and speeds in `tools` are the simulation's own.

The top speeds of all cars are halved with it, for balance. Acceleration from 0 to 60 km/h is not: up to 60 on the speedometer every car is as quick as the real one is to 60 km/h (`T60` in `src/cars/data.js`), and first gear lasts exactly that long. Above 60 the simulation is on its own again.

### Drifting

Hold the handbrake and steer: the steering sets how far the tail comes out, and it comes out further the faster the car is going. Let go of the handbrake and the tyres grip again within about half a second. With Driving help set to Off the handbrake is unassisted and will spin the car.

### Flying

Cars with a 0–60 km/h under 2 seconds have Launch Control, and upgrades can bring a car under that line. Stop (or roll below 5 km/h), press Q or the switch beside the speedometer, and the next launch is as quick as the car's stats say. It switches itself off after that launch. Without it no car gets to 60 km/h in less than 1.5 seconds. With a manual gearbox Q arms it when standing in first gear; pressing Q again goes on to reverse.

Electric cars show their boost as a straight bar of lightning under the speedometer, purple during a SuperBoost. Nothing comes out of the back of them.

The Tesla Roadster has cold-gas thrusters for flying: compressed nitrogen blown through nozzles underneath and on its flanks. On the road, Shift boosts like in any electric car. E lifts off and climbs, Q comes down, and letting go of both hovers. W, S, A and D fly it. It can land on flat ground and on roofs. The tanks last about a minute in the air and refill on the ground. On an empty tank E and Q still work, but there is no boost.

The Yangwang U9 Xtreme can be fitted with jump suspension, as on the real U9. E (or the Jump button on a phone) makes it squat and spring up to 1.7 m off the road. Boost works in the air. It is off in races.

### On a phone

On foot, the left thumb is a joystick (push it to the edge to run), dragging anywhere else looks around, and buttons appear for getting in, buying and jumping. In a car, the joystick is replaced by a left/right steering pad (further from the middle steers harder), Brake, Gas and Handbrake (plus Nitrous or Boost once fitted: hold it, slide up from Gas, or tap it twice on a full tank for the ultraboost), with Get out, radio, camera, reset, horn and turn-over above. The Roadster adds Up and Down. Tap the radar for the full map.

`?touch` in the address forces the phone layout on a computer.

## Graphics

WebGL 2 through three.js, with procedural noise and relief on every surface, roughness that varies with wear (repairs, sealed cracks, oil, rain streaks), a scattering atmosphere with two layers of cloud that also lights the scene, cascaded shadows that soften with distance, ambient occlusion tinted by nearby colours, planar reflections in still water and on wet streets, screen-space reflections, sunlight passing through leaves and snow, volumetric light around the sun and lamps, tyre smoke, pollen, falling leaves and snow powder, motion blur that grows with speed, temporal anti-aliasing, bloom and a colour grade for each map. Settings has a switch for each optional effect. This is not hardware ray tracing, which browsers do not offer. Each picture mode sets the resolution, shadow detail, view distance and which of these effects run. Settings shows the size being drawn and the frame rate.

## Layout

| Path | Contents |
| --- | --- |
| `src/race` | Race maps, tracks and time trials |
| `src/world` | City and island generator, roads, buildings, shops, satellite map, vegetation |
| `src/cars` | Car modeller, specifications, performance data |
| `src/gfx` | Renderer, sky, effects, showroom |
| `src/game` | Physics, traffic, people, sound, music, accounts, saved progress |
| `src/ui` | Main menu, HUD, map, Cars window, radio, settings |
| `firestore.rules` | Who may read and write what, for online accounts |
| `assets/cars` | Real 3D car models, see [tools/cars](tools/cars/README.md) |
| `tools` | Checks, picture generation and the car model converter, not needed to play |

Run `node tools/stamp.mjs` before publishing a change, and `node tools/models.mjs` before that if a car model changed. It writes a version and the list of game files into `index.html`, which uses them at start-up to make sure a browser never mixes old and new files.

`node tools/physcheck.mjs` compares each car with its published 0 to 100 km/h time and top speed, and its launch to 60 on the speedometer with the real car's 0 to 60 km/h. `node tools/trafficcheck.mjs` simulates traffic and reports stuck cars and overlaps.

The three songs in `assets/music` belong to their artists and record companies and are not covered by any licence in this repository.

The 3D models in `assets/cars` are used under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), simplified and refitted for the game:

| Car | Model by |
| --- | --- |
| [McLaren P1](https://sketchfab.com/3d-models/f3c3e3298033428892ee5c761c7e2ca5) | subholax |
| [Nissan Skyline GT-R R34](https://sketchfab.com/3d-models/ff8fb2251dfa4bb9979e7022c5a6666c) | Lexyc16 |
| [Mazda RX-7 FD](https://sketchfab.com/3d-models/d35ff630df614771b82e7b2f59035b1e) | Lexyc16 |
| [Subaru Impreza WRX STI](https://sketchfab.com/3d-models/d2a7a11fec074476a797fec81ac4b0e8) | iammoney45 |
| [Dodge Challenger SRT](https://sketchfab.com/3d-models/38a1fd572beb433fa2d26d8c1070c8fa) | Lambo_SC04 |

Car names belong to their makers and are used only to identify the vehicles. This project is not affiliated with or endorsed by any manufacturer. three.js is used under the MIT licence.
