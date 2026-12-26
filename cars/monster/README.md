# RM Monster Supercar

This OpenBeam adaptation uses the [Monster Supercar BeamNG.drive mod by Régis Meyssonnier](https://github.com/regismeyssonnier/Monster-Supercar-BeamNG/tree/148cc0931b50bf12c91d48f8b1311aae01b4ac23) at commit `148cc0931b50bf12c91d48f8b1311aae01b4ac23`. The vehicle and conversion scripts are distributed under the [GNU GPL version 3](COPYING), without warranty. See the [modification notice](NOTICE.txt).

[Source ZIP](source.zip) contains the original inputs used here, including the JBeam definitions, configuration, metadata, licence and the compressed COLLADA model in supercar.7z. The build uses its own paint, glass, lights and wheels. It needs no assets from a BeamNG.drive installation.

On 26 December 2026 OpenBeam added paired steering actuators, glass contact nodes, driver seating and component bindings to this adaptation.

## Rebuild the car

Run these commands in the repository root with Node.js 22+ and Python 3. Use a virtual environment for the Python packages.

```sh
npm ci
python -m pip install py7zr numpy lxml
node cars/monster/compile.js
python cars/monster/mesh.py
npm run build
node tests/fleet.js cars/monster/RM-Monster.zip
```

[compile.js](compile.js) uses the [vehicle importer](../../import.js) to read the original mod, convert the coordinates and rebuild the steering, suspension, hinged panels, tyres and powertrain for the standalone solver. It emits [RM-Monster.zip](RM-Monster.zip), an OpenBeam import example, and the compiled presets in setups.deflate. The five configurations are OpenBeam tunings. For the original in-game mod, use the upstream project.

[mesh.py](mesh.py) converts the geometry to shape.bin. The [renderer](../../motor.js) applies material assignments and deformation. [preview.js](preview.js) and [landscape.js](landscape.js) stage the menu and garage images in the game renderer. To regenerate them with Chromium and then embed them, run the following commands from the repository root.

```sh
python -m pip install playwright
python -m playwright install chromium
python cars/monster/render.py
npm run build
```
