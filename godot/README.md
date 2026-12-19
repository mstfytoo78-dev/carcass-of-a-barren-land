# ⚡ Zombie Dayjur 2.1 — Godot 4 + Jolt Physics Edition

Native 3D Android build of **Zombie Dayjur** powered by **Godot 4.4** and **built-in Jolt Physics** (`physics/3d/physics_engine="Jolt Physics"`), packaged under `com.zombiesurvival.godot` so players can install and test it side-by-side with `v1.8.1`.

## Core Modules
- `project.godot` — Godot 4.4 config (`2.1.0-jolt`) with native **Jolt Physics** + mobile OpenGL ES 3.0 (`gl_compatibility`) + continuous collision detection.
- `scripts/game_data.gd` (`GameData`) — Central catalog for 6 tactical outfits, 14 weapons with combat stats, 8 dances/emotes, and profile avatars.
- `scripts/profile.gd` (`PlayerProfile`) — Persistent `ConfigFile` (`user://profile.cfg`) saving player name, avatar, ID, outfit, lobby weapon, and quick emote.
- `scripts/weapon_factory.gd` (`WeaponFactory`) — Exact alignment for all 7 real `.glb` weapon models (`m4a1`, `akm`, `sniper`, `pkm`, `colt-handgun`, `camping-hatchet`, `cleaver`) including bind-pose raw mesh extraction for skinned GLBs, plus procedural 3D models (`shotgun`, `flare_gun`, `bat`, `hammer`, `spear`, `bow`) and 2-bone IK grip/muzzle sockets.
- `scripts/character_rig.gd` (`CharacterRig`) — Unified Spec-Ops operator rig powering the **Lobby Hero**, **In-Game 3rd-Person body**, and **Outfit-Matched 1st-Person arms** (sleeves + fingerless tactical gloves), with analytical 2-bone arm IK, weapon-accurate poses (1-hand extended forward pistol, 1-hand right-shoulder sniper carry ↔ 2-hand aim, forward-edge melee + chop swing, 2-hand rifles), walk knee-bend, crouch, 360° forward landing roll, 10s idle weapon inspection, and 8 full-body dances.
- `scripts/lobby.gd` (`LobbyManager`) — Isolated 3D PUBG-style Lobby stage (glowing pedestal, campfire + embers, real GLB wall weapon rack, moonlit barred window with animated passing/waving zombies, lobby MP3 music, 360° drag-to-rotate hero) + full-height right-side Vault menu (right-edge Clothes/Weapons/Dances tabs + touch drag-scroll item list, zero focus marks).
- `scripts/player.gd` (`PlayerController`) — Jolt `CharacterBody3D` Spec-Ops controller with 1P/3P `CharacterRig` sync, data-driven 8+ weapon loadout, multi-pellet shotgun, sniper carry/aim transition, melee swings, fixed fall-damage & landing roll rules (`<2m` none, `2–3.5m` roll/0 dmg, `>3.5m` roll + scaled dmg), 10s idle inspect, emotes, bouncing Jolt `RigidBody3D` grenades, and quick-building.
- `scripts/world_builder.gd` (`WorldBuilder`) — Procedural rolling terrain trimesh, walkable 2-story concrete compound with stairs & roof, watchtower, stunt ramp, stackable `RigidBody3D` crates, and chain-detonating explosive fuel barrels.
- `scripts/zombie.gd` & `scripts/ragdoll.gd` — Smart Jolt zombies (Walker, Runner, Brute) with 2.5x headshots and full **6-limb articulated Jolt Ragdolls** (`RigidBody3D` + `ConeTwistJoint3D`).
- `scripts/vehicle.gd` (`TacticalVehicle`) — True 4-wheel `VehicleBody3D` + `VehicleWheel3D` AWD Tactical SUV with real spring suspension, chase camera, and zombie roadkill physics.
- `scripts/hud.gd` (`GameHUD`) — True per-finger multi-touch Arabic HUD (zero blue focus marks), dynamic N-weapon hotbar, 8-dance quick emote bar, native Pause → Lobby menu, driving pads, and desktop keyboard/mouse support.
- `scripts/sfx_gen.gd` (`SfxGen`) — Built-in 16-bit PCM WAV procedural sound effects engine (gunshots, shotgun blast, explosions, swings, landing roll, reload, hits, UI clicks).
- `scripts/main.gd` (`ZombieGame`) — Coordinates Lobby ↔ Match lifecycle, dynamic lighting, wave spawner, explosion propagation, and automated headless Phase 1 self-test (`-- --selftest`).

## Automated Android APK Build & Self-Test
Built, statically verified, headless self-tested, and signed automatically via [`.github/workflows/build-godot-apk.yml`](../.github/workflows/build-godot-apk.yml) on tags matching `godot-v*` (or `workflow_dispatch`).
