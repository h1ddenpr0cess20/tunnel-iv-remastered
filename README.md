# Neverending Tunnel IV: Remastered

Plow an endless highway through a whiteout, round the robots shovelling it and the cars stuck on it, towards the next exit.
The exit is always just up ahead. You never reach it.

This is [Neverending Tunnel IV](https://github.com/h1ddenpr0cess20/tunnel-iv) rebuilt on the
[Madness Engine](https://github.com/h1ddenpr0cess20/madness-engine), in colour. The game is the same game: the same road, the same
rules, the same song. What you look at is new.

![Title screen: the storm over the road, the aurora glowing through it](docs/screenshots/title.png)

| | |
|---|---|
| ![Robots shovelling the road ahead](docs/screenshots/robots.png) | ![Electric cars and a freighter crawling along, a buried car](docs/screenshots/cars.png) |
| Robots, bent over their shovels | Electric cars, a freighter, a car under a drift |
| ![A freighter jackknifed across the road](docs/screenshots/semi.png) | <img src="docs/screenshots/phone.png" alt="The view on a phone" width="220"> |
| A jackknifed freighter | On a phone |

## What changed

- **The aurora borealis** is where the black-and-white swirl was. The sky is a shader (`src/scene/shaders.js`, in GLSL and in WGSL):
  stars, and three curtains of vertical rays that fold, drift and brighten in waves, green low down and violet above, seen
  through the storm. Its light is what lights the snow.
- **Colour, and a real whiteout.** A thick haze lit from within by the aurora, the original's blizzard (a window of road ahead that scrolls towards you as you drive, the flakes following its bends, each streaked as the camera saw it a moment ago) and the plume thrown off your blade, headlights that cut a
  path down the road, tail lights and hazards glowing through it. Everything on the road fades into the storm with distance:
  the engine's new `Scene.fog` (`FogExp2`) does it for the models, the road's own shader for the road.
- **The engine's robots**, in traffic-cone orange with their own trim in white, each with the engine's new **metal snow shovel**
  (`madness-engine/props/snow-shovel`). They are held as a person holds a shovel: the shovel down the middle in front of them,
  the right hand on the D-handle by the hip, the left on the shaft, the scoop flat on the snow; then they straighten up, lift,
  swing round to throw, and bend to it again.
- **The engine's electric cars and freighters.** The cars crawling along with their hazards on are `createElectricCar`; some of the
  traffic is `createFreighter`; and the jackknifed semi is a freighter slewed right across the road.
- **Your plow**: a curved blade with a steel cutting edge and hazard stripes, push frame and rams, headlamps, marker rods, and an
  amber beacon pulsing over it all.
- **The cab**: the pillars and dash round the view, frost at the edges of the glass, snow that lands and clings, and two wipers
  that sweep it clean.

The sound is the original's, untouched: the band plays "Whiteout on the Highway", and the diesel, the blade and the wind are made
as it plays.

## Run

```sh
npm install
npm run dev      # http://localhost:5173
npm run build    # static build in dist/
npm test
```

The engine is a dependency straight from GitHub (`package.json`). To work on it alongside, link a checkout instead:

```sh
ln -sfn ../madness-engine node_modules/madness-engine
```

Needs WebGPU or WebGL 2 (any current browser). `?renderer=webgl` or `?renderer=webgpu` pins one, and `?particles=40000` sets how
much snow there is (it starts at 70,000, or 30,000 on phones, and thins itself out if frames run slow).

## Controls

- ← → / A D: steer across the road
- ↑ / W / Space: sound the horn
- Drag: steer, on a phone; tap or flick up: horn
- Space / tap: roll out, get back on the road
- P: pause, M: sound

## How it is made

The robots are skinned on the CPU, which is a few milliseconds a pose: far too much for a crew of a dozen, every frame. So each
movement is posed once at the start into a short flip-book (`src/scene/robots.js`): a digging stroke, a stride, a leap. Every
robot on the road shares the frames and is only a mesh pointed at one, a handful of shovel meshes riding its hand, and a colour.

## Layout

- `src/game.js`: driving, steering, the horn, the things on the road, plowing, collisions and near misses (the original's, with the
  things on the road now robots, cars and freighters)
- `src/scene/world.js`: the engine's stage, the camera from the game, the lights, the haze
- `src/scene/shaders.js`: the sky, the road and the blizzard, each in GLSL and WGSL
- `src/scene/sky.js`, `terrain.js`, `snow.js`: what drives them
- `src/scene/things.js`: everything on the road, from pools, put where the game says
- `src/scene/robots.js`: the robots and their shovels, baked into flip-books
- `src/scene/truck.js`: your blade, frame, bumper, rods and beacon
- `src/scene/windscreen.js`: the cab, the frost, the snow on the glass, the wipers
- `src/constants.js`, `src/math.js`, `src/input.js`, `src/hud.js`, `src/sound.js`: the original's
- `test/`: the game driven for minutes by its own planner, and the robots' flip-books
