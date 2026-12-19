# ⚡ Zombie Dayjur v1.8.2 — Godot 4 + Jolt Physics Edition

Native 3D Android build of **Zombie Dayjur** powered by **Godot 4.4** and **built-in Jolt Physics** (`physics/3d/physics_engine="Jolt Physics"`), migrating the complete `v1.8.1` game into native Godot across Milestones A → E.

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

## Automated Android APK Build & Self-Test
Built, audio-converted (`ffmpeg`), statically checked across all 18 scripts, headless self-tested, and signed automatically via [`.github/workflows/build-godot-apk.yml`](../.github/workflows/build-godot-apk.yml) on `v1.8.2*` tags.
