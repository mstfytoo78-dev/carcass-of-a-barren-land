# ⚡ Zombie Dayjur 2.0 — Godot 4 + Jolt Physics Edition

Native 3D Android build of **Zombie Dayjur** powered by **Godot 4.4** and **built-in Jolt Physics** (`physics/3d/physics_engine="Jolt Physics"`), packaged under `com.zombiesurvival.godot` so players can install and test it side-by-side with `v1.8.1`.

## Core Modules
- `project.godot` — Godot 4.4 config with native **Jolt Physics** + mobile OpenGL ES 3.0 (`gl_compatibility`) + continuous collision detection.
- `scripts/main.gd` — Dynamic sky/sun shadows, wave spawner, explosion propagation, and showcase lobby camera.
- `scripts/world_builder.gd` — Procedural rolling terrain trimesh, walkable 2-story concrete compound with stairs & roof, watchtower, stunt ramp, stackable `RigidBody3D` crates, and chain-detonating explosive fuel barrels.
- `scripts/player.gd` — Jolt `CharacterBody3D` Spec-Ops controller with 1st/3rd-person (`SpringArm3D`), sniper scope, 5 real `.glb` weapons (synced from `../assets/` during CI), bouncing Jolt `RigidBody3D` grenades, and 3D raycast quick-building (floors/walls/ramps).
- `scripts/zombie.gd` & `scripts/ragdoll.gd` — Smart Jolt zombies (Walker, Runner, Brute) with 2.5x headshots and full **6-limb articulated Jolt Ragdolls** (`RigidBody3D` + `ConeTwistJoint3D`) reacting to bullets, explosions, and car impacts.
- `scripts/vehicle.gd` — True 4-wheel `VehicleBody3D` + `VehicleWheel3D` AWD Tactical SUV with real spring suspension, chase camera, and zombie roadkill physics.
- `scripts/hud.gd` — True per-finger multi-touch Arabic HUD (`SystemFont` with HarfBuzz Arabic shaping), virtual joystick, driving pads, and desktop keyboard/mouse support.
- `scripts/sfx_gen.gd` — Built-in 16-bit PCM WAV procedural sound effects engine.

## Automated Android APK Build
Built automatically via [`.github/workflows/build-godot-apk.yml`](../.github/workflows/build-godot-apk.yml) on tags matching `godot-v*` (or `workflow_dispatch`).
