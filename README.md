# OpenBeam

[Play OpenBeam](https://exocore-kernel.github.io/OpenBeam-/) · [Driving and import guide](docs/Guide.md) · [Vehicle source and licence](cars/monster/)

Drive the RM Monster Supercar on a practice track. Try a 75 km/h wall impact, release a bonnet latch or compare all-wheel drive with rear-wheel drive. OpenBeam runs in a browser on desktop, phone and tablet.

![OpenBeam menu showing Freeroam, Garage, Maps, Crash test, Import, Workshop and Skid demo](docs/menu.jpg)

## Start driving

Select **Freeroam** for the Road AWD setup. **Garage** offers five configurations and four paints. **Maps** lets you choose the practice track, flat ground or an imported level. Try **Import → Map** with [Slate Pass](example/Slate_Pass.zip), leaving the ZIP intact.

For offline play, download and extract the repository ZIP, then open **OpenBeam.html** in a browser with WebGL 2. That file contains the game, car, graphics, sound and notices.

| Keyboard or mouse | Action |
| --- | --- |
| W / S | Accelerate / brake |
| A / D | Steer left / right |
| Space | Handbrake |
| 1 / 2 / 3 / 4 | Bonnet / left door / right door / boot |
| H / Shift + 1–4 | Toggle all panels / unlatch one |
| Hold right mouse and drag / scroll | Orbit or look around / zoom outside |
| C / V | Cycle cameras / toggle driver view |
| L / Y / M | Headlights / time of day / sound |
| T / P / R | Quarter speed / pause / repair and reset |
| Esc | Return to menu or resume |

On touchscreens, slide the left steering pad while holding **Gas** or **Brake**. Hold **P** for the handbrake. Tap **D** or **R** near a stop to change direction. **Panels** opens the latch controls and crash test. Tap **Chase**, then **Driver** to sit behind the wheel. Drag the scene to look around or pinch to zoom outside. **Options** controls touch input and rendering resolution.

## Vehicle and map support

The included car adapts Régis Meyssonnier’s [Monster Supercar](https://github.com/regismeyssonnier/Monster-Supercar-BeamNG/tree/148cc0931b50bf12c91d48f8b1311aae01b4ac23) for OpenBeam under [GNU GPL version 3](cars/monster/COPYING). The [vehicle directory](cars/monster/) includes source files, conversion tools, modification notes and build instructions. See [notices](NOTICE.txt) for third-party licences.

OpenBeam is independent of BeamNG. The standalone C and WebAssembly solver approximates vehicle behaviour. Other imported cars generally use a structural view. You can load local JBeam, configuration and terrain files you have permission to use. Imports stay on your device. See the [guide](docs/Guide.md) for compatibility and the optional Lua bridge.

## Build and test

Use Node.js 22 or later. The WebAssembly module and processed car are included.

```sh
npm ci
npm run build
node tests/touch.js
npm run test:physics
node tests/fleet.js cars/monster/RM-Monster.zip
node tests/terrain.js example/Slate_Pass.zip
```

Run `bash build.sh` with Clang and wasm-ld to rebuild WebAssembly. Add `--windows` with lld-link for the Windows library. The DriveLab filenames preserve compatibility with earlier builds. The Pages branch serves the standalone file as `index.html`.
