# Driving OpenBeam

[Play online](https://exocore-kernel.github.io/OpenBeam-/) or open the standalone OpenBeam.html file locally. On a phone or tablet, use landscape orientation for a wider view. Choose **Options → Rendering → Performance** if the game is slow.

## First drive

1. Choose **Garage** and a paint. Start with **Road AWD**. **Track AWD** has seven forward gears. **Sprint AWD** has the strongest engine tune. **Club RWD** and **Sport RWD** drive only the rear wheels. Choose **Use vehicle**.
2. Open **Maps**. Choose the practice track or flat ground. For a valley drive, use **Import map** with [Slate_Pass.zip](../example/Slate_Pass.zip). Leave the inner ZIP intact. Pick a start point and choose **Use map**.
3. Select **Freeroam**. Hold **W** or **Gas**. Steer with A and D or slide the touch pad. Brake with S or **Brake**. Hold Space or the touch **P** button to apply the handbrake. To reverse on a phone, stop and tap **D**.
4. Press **C** to cycle between orbit, chase and driver views. **V** toggles the driver seat directly. Hold the right mouse button and drag to look around. On touchscreens, tap **Chase** then **Driver**, and swipe to look around. Pinch or scroll to zoom outside. Press **Esc** or **Menu** to pause and return to the menu. **Resume** keeps the current damage and panel positions. **Restart** starts fresh.

The dashboard reads speed, gear, RPM and coolant temperature from the simulation. **Y** cycles through dawn, day, sunset and night. Headlights switch on at dawn and night. Use **L** to toggle them. Each damaged headlamp loses its own beam.

## Latches, tyres and damage

On the Monster, keys 1–4 operate the bonnet, left door, right door and boot. H opens or closes all four. Hold Shift with a number to release an individual latch. Use **Panels** on touch devices. The angle indicators come from the simulated joints. A broken latch stays broken until reset. A broken latch allows a panel to swing. A severe impact can tear the panel off its hinges. The panel then shows **Detached** until you reset.

Choose **Crash test** for a fresh 75 km/h approach to a wall. Press T or use the time control for quarter speed. **Skid demo** starts a scripted drive. Press a driving key to take over. To crash with a panel open, open it during Freeroam and drive into a barrier. R or **Reset** repairs the vehicle.

**Workshop** has manual failure tests, individual tyre punctures, gear selection, differential ratio and cold tyre pressure. A failed engine stops producing torque. A damaged radiator can leak coolant and cause overheating. Loaded tyres generate smoke and marks when sliding. Damage, glass effects, temperature, steering, contact forces and sound are approximations.

Keep self-collision enabled for wheel and chassis contact. The visual mesh also moves away from the tyre envelope. The [clearance tests](../tests/clearance-results.txt) check selected nodes at intervals. Severe deformation and nonstandard wheels can still produce clipping. The [practice wall tests](../tests/wall-results.txt) include a full-throttle run from the Freeroam start. After a crash, the camera and speedometer follow the largest connected part of the vehicle. Each damaged assembly settles separately once supported and nearly stationary. Impacts and driving or panel controls wake it again. See the [control test](../tests/wake.js). The [stability tests](../tests/stability.js) cover steering under power, 10 km/h pole impacts and independent pane damage. See the [hinge](../tests/hinge-results.txt), [damage](../tests/damage-results.txt) and [five-configuration](../tests/vehicle-results.txt) test runs.

## Import vehicles

Use **Import → Vehicle** to select a vehicle ZIP, or select JBeam files with a matching .pc configuration. Include the matching common.zip when the car references shared engines, transmissions, wheels, tyres or brakes. If the selected engine is missing and a differential is connected, preview mode can use an estimated engine and gearbox. The garage labels this estimate. Use **Import → Add shared parts** to add the matching archive. These files are usually under BeamNG.drive/content/vehicles in a local installation. A .pc file alone has no chassis. The [RM Monster example](../cars/monster/RM-Monster.zip) can be imported without shared parts.

Check **Workshop → Import report** for missing parts, skipped rows and estimates. The detailed painted shell is specific to the bundled Monster. Other cars use their nodes, beams and triangles in the 3D view. The importer reads reference nodes and component groups when available. Driver position and lamp locations can be estimates. For explicit seat, glass, damage and hinge bindings, see the optional openBeam section in [the example builder](../cars/monster/compile.js). The importer does not implement arbitrary vehicle meshes, all JBeam modifiers, proprietary controllers or every powertrain layout. Configuration changes restore the selected vehicle settings.

## Import maps

Use **Import → Map** with a local level ZIP or .ter terrain. Look under BeamNG.drive/content/levels for installed levels. A complete archive provides placement information, textures and scenery that a bare heightfield lacks.

The reader handles one v7–9 TerrainBlock, surface heights, holes, spacing and supported spawns. GridMap supports static COLLADA obstacles placed by level JSON or legacy .mis files, selected DDS textures and road markings. Check the shape count in **Maps**. If it says **Terrain only**, select the complete level ZIP containing scene files and .dae shapes. Choose **GridMap · Jump lane** when available to start facing the ramps. Map versions vary. Mesh-only levels, traffic, scripts and full scene reproduction are unsupported. Terrain grip is uniform and ocean water is visual. Reset if you drive beyond the imported area. [Slate Pass](../tests/slate-results.txt) provides a small terrain test.

## Lua and installed-game bridge

In Workshop, **Load Lua** accepts a trusted text script implementing `update(dt, car, input)` or returning a function. See [driver.lua](../example/driver.lua) and [controller.js](../controller.js). The standalone VM has an instruction limit and a restricted interface. It does not run Lua scripts found in imported archives.

**BeamNG mode** exports a launcher containing the two Lua extensions and a vehicle selection. Install the original vehicle and required parts separately in BeamNG.drive. The Monster launcher selects the upstream mod’s supercar/config.pc. The five OpenBeam tunings stay in OpenBeam.

1. Enable the exported launcher ZIP in the game user folder’s mods directory. Use one launcher at a time. Start Freeroam in the installed game.
2. Run these lines separately in the GE Lua console.

```lua
extensions.load("driveLab")
extensions.driveLab.spawn()
```

3. To record the current car, run `extensions.driveLab.record(5, 15)`. After recording, load the resulting driveLab-*.json in Workshop with **Import car**. The result is sampled playback. Use `extensions.driveLab.stop()` to end a recording early.

The bridge was checked with a simulated Lua host. Its behaviour in a particular BeamNG.drive installation is unverified. OpenBeam’s standalone solver is independent. The included DriveLab.dll exposes a separate C interface. Keep the installed game’s original DLL in place.
