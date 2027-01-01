# Real 3D car models

`assets/cars/<id>.bin` holds the bodywork and wheels of a real 3D model, packed small (200 to 530 KB each). The game adds its own paint, lamps, brakes, tyres, cabin and number plate. Cars without a file are modelled in code (`src/cars/body.js`), and a car whose file cannot be loaded falls back to that too.

One recipe per car (`p1.mjs`, `r34.mjs`, ...) says which piece of the original model is paint, glass, lamp and so on. To build one again:

```
cd tools/cars
npm install --no-save meshoptimizer
mkdir -p glb        # put the original there as the first six letters of its Sketchfab id, e.g. glb/f3c3e3.glb
node p1.mjs         # writes assets/cars/p1.bin
cd ../.. && node tools/models.mjs && node tools/stamp.mjs
```

`node comp.mjs <id> 60` lists the pieces of a model with their material, size and place.

Only models whose maker says they built them, published under a licence that allows this use, belong here. Makers and links are in `src/cars/models.js`, which also fills the Credits page in the game's settings.
