# ⚡ Zombie Dayjur v1.8.2.C — Godot 4 + Jolt Physics Edition

Native 3D Android build of **Zombie Dayjur** powered by **Godot 4.4** and **built-in Jolt Physics** (`physics/3d/physics_engine="Jolt Physics"`), migrating the complete `v1.8.1` survival game into native Godot across Milestones A → E.

## World Rebuild (`v1.8.2.C`)
A full, from-scratch port of everything **inside** the survival world, hand-transcribed from the live web edition (`js/terrain.js`, `js/props.js`, `js/structures.js`, `js/worldEvents.js`) so the Godot world matches the web world's seeds, layouts and numbers:
- `scripts/world/world_noise.gd` (`WorldNoise`) — seeded `mulberry32`-equivalent PRNG + simplex/fbm noise, bit-for-bit matched against the live JS terrain generator.
- `scripts/world/world_terrain.gd` (`WorldTerrain`) — the real 1000×1000m seeded terrain: road curves, biomes, site placement (mega-towers, camps, stations, warehouses, houses, ruins, trader) and heightmap, verified sample-for-sample against `js/terrain.js` for the same seed.
- `scripts/world/world_geo.gd` (`WorldGeo`) — a GDScript box/prism/cylinder/sphere mesh builder mirroring the JS geometry helpers, used to hand-build every structure with the JS source's exact dimensions.
- `scripts/world/building_layouts_a.gd` / `building_layouts_b.gd` — house, gas station, camp, ruin, warehouse and the 2-story mega-tower (with switchback stairs + ramp colliders), transcribed piece-for-piece from the JS layout functions.
- `scripts/world/world_props.gd` (`WorldProps`) — streamed trees/rocks/bushes/ore with MultiMesh rendering, chop/mine harvesting tied to the player's inventory, and save/load of depleted props.
- `scripts/world/world_door.gd` (`WorldDoor`) — hinged wood/iron doors (destructible wood, indestructible iron) shared by buildings and the free-build system.
- `scripts/world/world_buildings.gd` (`WorldBuildings`) — places every building site, doors, windows, loot crates (with timed respawn) and roadside wrecks, with save/load of door and crate state.
- `scripts/world/item_data.gd` (`ItemData`) — items, build pieces/materials, recipes, loot tables and the 24 trader deals, extracted directly from the live JS data tables for numeric fidelity.
- `scripts/world/structures.gd` (`Structures`) — the full free-build/crafting system: 8 piece types × 3 materials, grid/free placement, 8 placeables (workbench, campfire, wall, spikes, torch post, auto-turret, landmine, bed), resource costs, dismantle-with-refund, and save/load.
- `scripts/world/world_trader.gd` (`WorldTrader`) — the trader camp + civilian NPC, day-seeded stock/discount, buy/sell, a day/night shutter and safe-zone zombie repulsion.
- 5 fixed cave-mouth sites (`WorldTerrain._pick_caves`, built by `WorldBuildings._build_caves`) with a simple rock-arch entrance, dark interior and a loot crate each.
- `scripts/world_builder.gd` (`WorldBuilder`) now generates this whole world per saved-world seed (`generate_world`) instead of the old placeholder arena, while keeping its explosion/tracer/impact-burst/barrel API for `player.gd`/`zombie.gd`/`vehicle.gd`, plus a `sites`/`cave_sites`/`get_world_map_texture()` compatibility surface for `world_map.gd`.
- `scripts/player.gd` / `scripts/hud.gd` / `scripts/main.gd` — rewired build mode (piece/material cycling, rotate, free-move, dismantle), prop harvesting & door interaction on hit, a trader shop panel, and world-save persistence for inventory, props, structures and buildings.

## Stage A Modules (`v1.8.2`)
- `project.godot` & `export_presets.cfg` — Godot 4.4 (`1.8.2`, `versionCode=54`) with Jolt Physics, continuous CD, mobile GLES3, and dynamic 3D resolution scaling (`480p`–`4K` / Ultra-Smooth 60 FPS).
- `scripts/icon_gen.gd` (`IconGen`) — Procedural 64×64 crisp RGBA vector-raster icon cache replacing broken Android color emojis across all HUD, Lobby, Vault, Worlds, and Settings controls.
- `scripts/game_data.gd` (`GameData`) — 6 tactical outfits, 14 weapons with combat stats, 8 dances/emotes, and avatars.
- `scripts/settings_data.gd` (`GameSettings`) — Persistent settings (`user://settings.cfg`) for Graphics (`480p–4K`, Ultra-Smooth/Low/Med/High/Ultra, Shadows, HDR), Audio sliders, Sensitivity/FOV, 8 languages, and customizable HUD button positions/scales (including Mic, Speaker & Chat).
- `scripts/profile.gd` (`PlayerProfile`) — Persistent player profile (`user://profile.cfg`) with IconGen avatar emblems, Level/XP progression curve, career stats, achievements, and cloud account linking.
- `scripts/world_save.gd` (`WorldSaveManager`) — Saved Worlds index (`user://worlds_index.json`) & per-world auto-save (`user://worlds/<id>.json`) storing world name, seed, keep-inventory mode, day, kills, player position, and built structures.
- `scripts/cloud_services.gd` (`CloudServices`) — Live `HTTPRequest` integration with real global rankings (`leaderboard.json`), Cloudflare Workers Cloud Account Vault (`/vault/`), and 6-player squad room code generator.
- `scripts/sfx_gen.gd` (`SfxGen`) — Hybrid real-audio + procedural 16-bit PCM sound engine loading CI-converted `.ogg` zombie voices & gore recordings (`assets/sfx/*.m4a` → `.ogg`), surface footsteps, dynamic V8 vehicle engine audio, and real-time Settings volume sliders.
- `scripts/weapon_factory.gd` (`WeaponFactory`) — Exact alignment for all 7 `.glb` weapons (including bind-pose extraction for skinned M4A1/AKM), procedural weapons, and 2-bone IK sockets.
- `scripts/character_rig.gd` (`CharacterRig`) — Unified Spec-Ops operator rig for Lobby Hero, 3P body, and outfit-matched 1P sleeves/hands with analytical 2-bone IK, accurate holds, 360° landing roll, 10s idle inspect, and 8 dances.
- `scripts/lobby.gd` (`LobbyManager`) — 1:1 3D Lobby stage (2027 countdown billboard, 3D Christmas tree with 42 twinkling bulbs/gifts/star/snow, open moonlit barred zombie window, left wall weapon rack, 6-player squad platform, campfire + embers, lobby music, 360° drag-rotate) + full-height right-side Vault.
- `scripts/lobby_modals.gd` (`LobbyModals`) — Native full-screen screens for Saved Worlds, Create New World, 5-Tab Settings, Interactive Drag-and-Drop Control Layout Customizer, Profile + Cloud Restore, Live Rankings, Achievements, Online Squad, and Update Info.
- `scripts/player.gd`, `scripts/world_builder.gd`, `scripts/zombie.gd`, `scripts/ragdoll.gd`, `scripts/vehicle.gd`, `scripts/hud.gd`, `scripts/main.gd` — Complete Jolt gameplay loop, crisp icon HUD, customizable layout, world persistence, and automated headless Stage A self-test (`-- --selftest`).

## Additional Modules (merged from `v1.8.2.B`/Stage B & `v1.8.2.C`/Stage C)
These were built independently against the old placeholder world and merged on top of the rebuild above; they talk to the new modular world through the `sites`/`cave_sites`/`get_world_map_texture()`/`get_biome_at()` compatibility surface on `WorldBuilder`.
- `scripts/world_animals.gd` (`WildAnimal`) — Roaming open-world wildlife (Deer, Sheep, Rabbit, hostile Wolf) with hunting & raw meat/wool/leather drops.
- `scripts/world_map.gd` (`WorldMapUI`) — Circular top-right HUD Minimap/Radar (rotating North `N`, landmarks, zombies & route) + Full Interactive World Map (pan/zoom, tap-to-route, custom Saved Places).
- `scripts/world_events.gd` — Blood moon nights, supply drops and weather events.
- `scripts/survival_data.gd` & `scripts/crafting_ui.gd` (`SurvivalInventory`, `CraftingUI`) — A second, parallel survival inventory/crafting/trading panel (melee durability, 25+ recipes, consumables) alongside the build system's own `Inventory`/`Structures`/`WorldTrader`; saved under a separate `inventory` key so it doesn't collide with the build system's `build_inv`.
- `scripts/settings_data.gd` (`GameSettings`) — Full 6-tab settings incl. remappable Keyboard/Gamepad bindings (`game.settings.keybinds`), consumed by `hud.gd`'s desktop input handling.
- `scripts/profile.gd` & `scripts/cloud_services.gd` (`PlayerProfile`, `CloudServices`) — Achievement unlock banners, Global Rankings, Cloud Vault restore, and squad/online sync.

## Automated Android APK Build & Self-Test
Built, audio-converted (`ffmpeg`), statically checked across all 22 scripts, headless self-tested (including Jolt `HeightMapShape3D` terrain raycasts, all 3 biomes, World Map, Crafting & all 11 modals), and signed automatically via [`.github/workflows/build-godot-apk.yml`](../.github/workflows/build-godot-apk.yml) on `v1.8.2*` tags.
