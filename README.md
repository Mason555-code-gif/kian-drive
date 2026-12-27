# Kian Drive

A 3D open-world driving simulator that runs in the browser. There is nothing to install or build.

## Play

Host this folder on any static web server and open `index.html`. ES modules do not load from `file://`, so double-clicking the file will not work.

```
cd racing-sim
python3 -m http.server 8000     # then open http://localhost:8000
```

To put it online with GitHub Pages: repository **Settings > Pages > Deploy from a branch**, choose the branch that holds this folder and `/ (root)`. The game is then at `https://<user>.github.io/<repo>/racing-sim/`.

## What is in it

- **The city of Kian**, in the centre of a map 10.24 km on each side. You start downtown. Fifteen districts surround it, including Old Town, Arts Quarter, Eastport Docks and Marina Beach, then a smaller ring of countryside with four towns, a mountain pass, a race circuit and an airfield. Working traffic lights, traffic, parked cars and pedestrians.
- **Places to go inside**: 20 brand dealerships, convenience stores, cafes, fuel station shops and three mod garages. Buying a car at its own dealership costs 8% less than in the Cars window, and the car is handed over outside.
- **Satellite map**: a minimap that opens into a full map you can zoom, pan and place waypoints on, with a route along the roads.
- **27 real cars**, modelled in code from published dimensions, each with its own power, weight, gearing and grip.
- **Cars window** (`G`): Shop, Modify (paint, wheels, body, parts, tuning) and Garage.
- **$RS**: earned for distance, drifts, near misses, air time and discovering areas. Every player currently has unlimited money. Set `INFINITE_MONEY = false` in `src/game/profile.js` to turn that off.
- Synthesised engine sound for each engine layout, and an electric drive sound for EVs.
- Day and night, four kinds of weather, four cameras, manual or automatic gearbox, gamepad support.

## Controls

| Key | Action |
| --- | --- |
| W A S D or arrows | Drive or walk |
| Space | Handbrake, jump on foot |
| F | Get in or out |
| E | Use a counter, buy a display car, modify in a mod garage |
| G / M / Esc | Cars / map / settings |
| C, B | Camera, look back |
| R | Put the car back on the road |
| H, L | Horn, headlights |
| Z X V | Left, right, hazard lights |
| Q E | Shift down, up (manual) |
| Shift | Nitrous in the car (fit it under Cars, Modify, Parts), run on foot |
| N, P | Skip an hour, frame rate readout |

### Drifting

Hold the handbrake and steer: the steering sets how far the tail comes out. Let go of the handbrake and keep steering with the gas on to carry the slide, then straighten the steering to finish. With Driving help set to Off the handbrake is unassisted and will spin the car.

### On a phone

On foot, the left thumb is a joystick (push it to the edge to run), dragging anywhere else looks around, and buttons appear for getting in, buying and jumping. In a car, the joystick is replaced by a left/right steering pad (further from the middle steers harder), Brake, Gas and Handbrake (plus Nitro once fitted: hold it, or slide up from Gas), with Get out, camera, reset and horn above. Tap the radar for the full map.

The picture is drawn to a pixel budget for each quality level and then upscaled to the screen. Auto lowers the resolution only when that makes the game faster, and raises it again when it can. Settings shows the size being drawn and the frame rate. `?touch` in the address forces the phone layout on a computer.

## Graphics

WebGL 2 through three.js, with physically based materials, a scattering atmosphere, cascaded shadows, ambient occlusion, screen-space ray-marched reflections, temporal anti-aliasing and bloom. This is not hardware ray tracing, which browsers do not offer. The Auto setting chooses a preset for the graphics chip and then adjusts resolution to hold the frame rate.

## Layout

| Path | Contents |
| --- | --- |
| `src/world` | City and island generator, roads, buildings, shops, satellite map, vegetation |
| `src/cars` | Car modeller, specifications, performance data |
| `src/gfx` | Renderer, sky, effects, showroom |
| `src/game` | Physics, traffic, people, sound, saved progress |
| `src/ui` | HUD, map, Cars window, settings |
| `tools` | Checks and picture generation, not needed to play |

`node tools/physcheck.mjs` compares each car with its published 0 to 100 km/h time and top speed. `node tools/trafficcheck.mjs` simulates traffic and reports stuck cars and overlaps.

Car names belong to their makers and are used only to identify the vehicles. This project is not affiliated with or endorsed by any manufacturer. three.js is used under the MIT licence.
