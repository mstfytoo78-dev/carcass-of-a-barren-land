# 🧟 Zombie Dayjur — 3D Survival (v1.8.1)

A 3D open-world zombie survival game built for **Android (APK)**, **iPhone / iPad (iOS Safari)**, and **PC / Mac** with Three.js. Play solo, team up with friends online over the internet, or connect over local Wi-Fi / phone hotspot with zero internet required.

- **🌐 Play Directly on iPhone, iPad & PC:** [`https://mstfytoo78-dev.github.io/carcass-of-a-barren-land/`](https://mstfytoo78-dev.github.io/carcass-of-a-barren-land/)
- **📦 Android APK Releases:** [`mstfytoo78-dev/carcass-of-a-barren-land/releases`](https://github.com/mstfytoo78-dev/carcass-of-a-barren-land/releases)

Created and maintained by **Mustafa** ([`mstfytoo78-dev/carcass-of-a-barren-land`](https://github.com/mstfytoo78-dev/carcass-of-a-barren-land)).

---

<p align="center">
  <img src="assets/zombie-banner.gif" alt="Zombie Dayjur — 3D Zombie" width="320" />
</p>

## 🔥 What's New in v1.8.1
- **🏗️ Full Multi-Story, Roof & Build-On-Any-Building Fix (`js/structures.js`):**
  - Added exact multi-surface elevation resolver `_getSupportSurfaceAt` checking caves, terrain, **all world building floors/upper floors/roofs**, and player foundations/roofs.
  - Fixed 2nd/3rd+ floor snapping so standing on a roof or upper floor strictly snaps new walls, doors, windows, corners, stairs, foundations, and upper roofs UPWARD on the current floor (1st-floor foundations 3m below can never steal snap again!).
  - Smart multi-mode Roof solver supports capping walls on any floor (1st, 2nd, 3rd+ or on top of any world building) AND finishing/extending the roof deck you are standing on.
  - Placeable structures (`turret`, `workbench`, `bed`, `campfire`, `wall`, `spikes`, `landmine`, `torch_post`) now snap & save/sync cleanly ON TOP of upper floors and ANY world building roof with proper `minY` multi-story clearance.
- **🤖 Wall-Tight 3D Smart Defenses (`js/utils.js`, `js/worldEvents.js`, `js/zombies.js`):**
  - Added exact 3D slab + terrain ridge Line-of-Sight helper `hasClearSight3D` blocking through solid walls, building walls, roofs, ceilings, floors, closed doors, player freebuild walls, rocks, caves, wrecks, vehicles, and hills — while cleanly firing through open windows & open doorways.
  - Auto-Turrets now verify strict 3D clear sight before targeting any zombie or cave dweller (skipping occluded zombies to shoot visible ones) and render live muzzle tracers + 3D positional audio; Landmines & Spikes also enforce same-floor vertical & LOS checks.
- **🧱 Fixed Dead / Downed / Zombie-Finisher Elevation on Any Building (`js/multiplayer.js`, `js/zombies.js`, `js/player.js`, `js/particles.js`):**
  - Fixed remote dead/finisher teammate pose (`bodyY = 0.18, bodyZ = -0.86` instead of `-0.70`) and added building-floor clamping so dying/finished friends stay visibly ON TOP of any building floor/roof instead of sinking underneath into lower floors.
  - Fixed `_stepFinisherZombie` (which previously snapped finisher zombies to `terrain.getHeight`) and tightened `_assignFinisherRoles` vertical band (`<= 1.85m`) so finisher zombies stay up on the exact same floor/roof with the victim.
  - Added swept thin-slab `_floorHeight` & edge clamping during local `_updateDeathScene` plus building-floor support for blood pools and severed limbs in `js/particles.js`.
- **✨ Zero Web Marks (`css/style.css`, `index.html`, `js/pwa.js`, `js/ui.js`):**
  - Removed all blue tap/focus highlights, text selection highlights, browser-blue accent controls, browser hover `title` tooltips, web/browser loader strings, and web-only lobby install button — while keeping the iPhone & PC link (`sw.js` + `version.json` auto-update) and Android APK working seamlessly.
- **🌍 Full 8-Language Translation Parity (`js/i18n.js`):** Updated v1.8.1 release notes across `ar, en, tr, fr, es, de, ru, fa`.

## 🔥 Previous Update — v1.8.0.1
- **🔫 Complete Weapon Holds & White-Thumbnail Fix (`js/ui.js`, `js/lobby.js`, `js/player.js`, `js/multiplayer.js`):**
  - Fixed pure-white 3D thumbnails on vertex-colored procedural weapons (`shotgun`, `bow`, `bat`, `spear`, `hammer`, `flare_gun`) in the Vault & Trader Shop by skipping white base emissive when `m.vertexColors` is enabled.
  - Eliminated Sniper barrel/helmet clipping (`0.00mm` head & chest intersection) in Lobby & 3P while resting cleanly across the right shoulder pointing left.
  - Switched Lobby two-handed rifles (`m4`, `rifle`/AKM, `m60`/PKM, `shotgun`) to Quadrant III (`rotY ≈ -1.94`) with forward-left muzzles and right-shoulder stocks, and realigned Bow riser & draw-string sockets cleanly clear of torso/shoulders.
- **✨ Zero Web Blue Tap-Highlight Flash (`css/style.css`):**
  - Applied `-webkit-tap-highlight-color: transparent !important` and focus-outline cleanup across all menus, buttons, and overlays on Chrome Android, iOS Safari, and Desktop browsers.
- **🤝 Bulletproof Co-Op Joining & Auto-Enter Host World (`js/multiplayer.js`, `js/main.js`, `js/ui.js`):**
  - Friends in a Host's squad automatically enter the Host's world as soon as Host loads/starts a world (early `_boot` broadcast, `onEnterWorld`, 2.5s retry for Lobby teammates, `lobby_ping` & `world_req` replies, and fail-safe Host `state` auto-join) with Guest Play-button protection.
- **🎤 Independently Customizable Mic, Chat & Speaker HUD Controls (`index.html`, `css/style.css`, `js/ui.js`):**
  - Registered Chat (`#btn-chat-toggle`), Mic (`#btn-mic-toggle`), and Speaker (`#btn-spk-toggle`) individually inside `DEFAULT_FOOT` so players can freely reposition, resize, and fade each button in the Controls Layout Editor (even while solo) while keeping clean Lobby dock alignment.
- **➕ Co-Op Downed State, Slow Crawling, Continuous Bleed-Out & Medicine-Powered Revive (`js/player.js`, `js/multiplayer.js`, `js/weapons.js`, `js/ui.js`, `index.html`, `css/style.css`):**
  - Knocked-out Co-Op teammates enter **Downed** mode instead of instant death, able to crawl slowly (`1.25 m/s`) while `downHp` bleeds out continuously both while moving and stationary (paused only while being treated).
  - Displays a prominent floating 3D **`➕` Medical Cross & bleed-out gauge** above downed teammates; healthy friends channel a synced 2.5s medical treatment that consumes a **`bandage`** (`45% HP`) or **`medkit`** (`75% HP`) from their inventory (with live progress bars on both screens and a clear warning if out of medicine).
  - Upgraded prone & belly-crawl animations in both local 3P and remote Co-Op rigs (`pelY = 0.24`, zero ground clipping, smooth alternating elbow-and-knee crawl).
- **🌍 Full 8-Language Translation Parity (`js/i18n.js`):** Added all 14 new UI/toast strings and updated release notes across `ar, en, tr, fr, es, de, ru, fa`.

## 🔥 Previous Update — v1.8.0
- **🧰 Redesigned Full-Height Right-Side Vault & Full-Body Hero Camera (`index.html`, `css/style.css`, `js/ui.js`, `js/lobby.js`):**
  - Replaced the floating Vault box with a full-height edge-to-edge **Right-Side Armory/Vault** featuring a far-right vertical category rail (**Outfits / Weapons / Emotes**) and a front-right scrollable items list with zero tab overlap (`.wardrobe-grid` hidden specificity fixed) and Lobby HUD cleanly tucked away while inside the Vault.
  - Recalibrated Vault camera framing (`setCameraMode('vault')`) dynamically across mobile and desktop aspect ratios so the entire 3D Hero stands unobstructed head-to-toe in the open left half of the screen.
- **🔫 Signature Weapon Holds & Strictly Forward Melee Blades (`js/lobby.js`, `js/player.js`, `js/multiplayer.js`):**
  - **Pistol / Flare Gun:** One-handed raised tactical hold at chest/head-line level with relaxed balanced left arm.
  - **Sniper Rifle:** Signature one-handed carry resting across the **right shoulder** with the barrel/muzzle pointing cleanly **left** (automatically drops into 2-handed aim when scoping/firing/reloading in gameplay).
  - **Axe & Machete:** Fixed Lobby & In-Game blade alignment so sharp cutting edges strictly face **forward away from the player** in 1P, 3P, and Lobby.
- **🚗 Vehicle Attack Mode Full Perspectives (`FP / TP / Front`) + Smart Door Windows (`js/vehicles.js`, `js/player.js`, `js/weapons.js`, `js/multiplayer.js`):**
  - Enabled full camera switching (**1st-Person**, **3rd-Person**, and **Front**) during Passenger Window Attack Mode, rendering your full character perched on the open car door sill holding and aiming your real equipped weapon.
  - Added per-door glass tracking (`sideWindows`: `fl, fr, rl, rr`) so ONLY the active passenger's door window rolls down completely during Attack Mode and returns automatically when Attack Mode turns off or when switching seats/exiting (synced in Co-Op).
- **🤸 Real Takeoff-Drop Jump & Roll Physics (`js/player.js`):**
  - Fall distance during jumps now measures real vertical drop below takeoff ground (`_airStartY - floor`) instead of jump apex height — guaranteeing **0% fall damage and no unwanted rolling** on normal jumps across flat or mildly sloped terrain (damage strictly starts at real `>= 2m` drops).
- **🧤 Outfit-Matched 1st-Person Hands & Co-Op Synced 10-Second Weapon Inspections (`js/weapons.js`, `js/player.js`, `js/main.js`, `js/multiplayer.js`):**
  - 1st-person sleeves, cuffs, tactical gloves, and skin colors automatically match your equipped outfit (`Weapons.applyOutfit()`).
  - 10-second idle weapon inspection animations work across Lobby, 1P, and 3P and broadcast live to Co-Op teammates (`it`, `is`).
- **🌍 Full 8-Language Translation Parity (`js/i18n.js`):** Updated all new UI/toast strings and release notes across `ar, en, tr, fr, es, de, ru, fa`.

## 🔥 Previous Update — v1.7.9.9
- **🧰 3D Lobby Vault (`خزنة`), Expanded 6-Player Stage, Wall Weapon Rack & Back Window Zombies (`js/lobby.js`, `js/coop.js`, `js/ui.js`):**
  - Renamed Outfits to **Vault (`🧰 خزنة`)** with smooth camera zoom onto the Hero to switch **Outfits**, **real 3D/GLB Lobby Weapons** (`profile.lobbyWeapon`), and an **Emotes (Coming Soon)** tab.
  - Widened the 3D Lobby platform & 6-player formation (`SQUAD_SLOTS_6`), mounted a lit **Tactical 3D Wall Weapon Rack**, built a **center rear Lookout Window with repeating animated running & waving 3D zombies**, upgraded the 5-tier frosted Christmas Tree, and translated the 2027 countdown billboard across all 8 languages.
- **🗺️ Interactive Full-Screen World Map + Live Route & Custom Saved Places (`index.html`, `js/ui.js`, `js/main.js`):**
  - Tap the HUD minimap (or press `M`) to open the full-screen terrain map, tap anywhere to drop a waypoint with a **live dashed route line & distance in meters** on both the full map and HUD minimap, and save custom named places (e.g., `🏠 بيت`) persisted in World Saves & Cloud Vault.
- **🚙 Armored Humvee 250-Round Roof Turret (M4 Ammo) + Customizable Multi-Seat Switcher (`js/vehicles.js`, `js/player.js`, `js/multiplayer.js`, `js/ui.js`):**
  - Fixed and wired the Armored Humvee 360° roof machine gun with a realistic **250-round belt** reloading from real **`ammo_rifle`** (M4 ammo), `G.audio.shot('m60')`, tracer rounds, recoil, and muzzle flash.
  - Added per-vehicle seat layouts (**Pickup: 2**, **Sedan: 4**, **Jeep: 6**, **Armored Humvee: 5 incl. Roof Turret**) and a compact bottom-right square seat switcher (`#veh-seats-panel`) fully customizable in the Driving HUD Layout Editor with Co-Op seat occupancy sync.
- **🐄 Realistic Sculpted 3D Cows & Sheep + Chickens & Animated Flying Sky Birds (`js/animals.js`):**
  - Rebuilt Cows and Sheep with multi-part anatomical bodies, grazing head animation, hooves, curved horns, udders, layered fluffy fleece, and swishing tails; added huntable **Chicken** flocks and **Flying Sky Bird** flocks.
- **🖥️ Graphics Image Resolution Selector (`480p / 720p / 1080p / 1440p / 4K`) (`index.html`, `js/main.js`, `js/engine.js`):**
  - Crisp GPU-safe supersampled DPR scaling + anisotropic texture filtering with zero pixelation across Lobby and In-Game.
- **🔧 Core Fixes & Complete 8-Language Translation Parity (`js/glb.js`, `js/structures.js`, `js/player.js`, `js/caves.js`, `js/terrain.js`, `js/i18n.js`):**
  - Flipped Machete/Cleaver (`cleaver.glb`) cutting edge strictly forward (`-Z`).
  - Enforced Roof structural support (ghost turns red & blocks floating roofs unless supported by a wall, corner, stairs, or adjacent roof).
  - Fixed Hill Rolling to tumble **forward** downhill from `>= 1.0m` drops with **0 damage below `2m`** and rare blood.
  - Fixed Cave Entrance flat threshold slab sinking and smoothed/grounded left & right corner rocks cleanly.
  - Synced full translations across all **8 supported languages** (`ar, en, tr, fr, es, de, ru, fa`) as a permanent release standard.

---

## 🔥 What's New in v1.7.9.8
- **🌐 Dedicated iPhone (iOS Safari) & PC Web App Link + PWA Add-to-Home-Screen + Automatic In-Browser Updates (`manifest.webmanifest`, `sw.js`, `version.json`, `js/pwa.js`):**
  - Open [`https://mstfytoo78-dev.github.io/carcass-of-a-barren-land/`](https://mstfytoo78-dev.github.io/carcass-of-a-barren-land/) directly on iPhone Safari or any PC browser and tap **Add to Home Screen** (`إضافة للشاشة الرئيسية`) / **Install** (`تثبيت اللعبة`) for full-screen native-app feel with custom PNG icons (`180×180`, `192×192`, `512×512`).
  - Every new release updates automatically inside the browser simply by refreshing or reopening the Home Screen icon, showing a crisp `0%–100%` in-browser update/loading bar while preserving all saved worlds & accounts (and cleanly skipping inside the native Android APK WebView).
- **☁️ Permanent Full-Account & All-Worlds Cloud Vault (`server-cf/src/index.js`, `js/account.js` Schema v3):**
  - Added permanent chunked SQLite Durable Object Cloud Vault storage (`GET/PUT /vault/:key`) to the Cloudflare Worker alongside the live WebSocket relay.
  - Signing in with **Google, Discord, or GitHub** automatically backs up and restores **everything**: Profile, Outfit, permanent `JQ-xxxxxx` ID, Level/XP, 1,000 Achievements, Rankings, Friends, Settings, AND **all Worlds (`zs_worlds_v2`) + full `zs_world_<id>` world saves** seamlessly across iPhone, PC, and Android!
- **🪨 Complete Solid-Rock Burial of Cave Entrance Rear & Sides (`js/terrain.js`, `js/caves.js`):**
  - Sculpted a tall natural mountain ridge right behind each cave portal and buried the entire rear & flanking tunnel roof under dense, interlocking **real solid 3D rock boulders & cliff buttresses** with 1:1 solid colliders (never blocking players walking inside the tunnel) and widened the front threshold stone floor to seal doorway corner seams.
  - Hardened `floorInfoAt` so walking behind or beside a cave entrance can **never** enter from behind or drop underground/under the ramp, while the wide front archway (`7.2m × 5.15m`) stays unobstructed.
- **🏔️ Tiered Fall Damage + Continuous Downhill Rolling + Tree/Rock Impact Damage (+ Co-Op Sync) (`js/player.js`, `js/multiplayer.js`):**
  - Exact fall damage curve starting at `~2m`: `~2m` -> **`5%`**, high drop (`~9.5m`) -> **`70%`**, very high drop (`>=13.5m`) -> **`100%`** fatal.
  - Landing from a drop onto a hill triggers **continuous physical downhill rolling** until reaching flat ground (`~1%` damage per meter/step rolled), plus **`20%` impact damage** whenever colliding with a tree, cactus, or rock while tumbling (with bounce, 3D bone crunch, arterial spray, and full Co-Op sync `p_roll` / `p_roll_hit`).
- **🧟 Longer, Natural ~1s-Gap, Non-Repeating Zombie Voices Across All Types (`js/audio.js`, `js/zombies.js`):**
  - Lengthened real `zombie_voice.m4a` vocal slices (`~1.7–3.6s`), added a ~1-second natural pause after each cry before speaking again, introduced a 6-clip anti-repeat ring buffer so consecutive voices always differ, and gave each zombie type (`walker`, `runner`, `brute`, `spitter`, `screamer`) distinct 3D acoustic EQ/pitch character.
- **🩸 Physical Slope-Conforming Ground Blood Pools (+ Co-Op Sync) (`js/particles.js`, `js/multiplayer.js`):**
  - Replaced flat horizontal disks with subdivided 3D terrain-conforming radial blood puddles that sample exact `terrain.getHeight(wx, wz)` per vertex, stretch gently downhill on slopes, dispose GPU geometry cleanly, and sync across Co-Op teammates (`blood_pool`).

---

## 🔥 What's New in v1.7.9.7
- **🔊 Real Zombie Vocal & Bone/Flesh/Blood Audio Pack (`assets/sfx/*.m4a`):**
  - Replaced zombie vocals (`idle`, `aggro`, `attack`, `hurt`, `death`, `scream`) with real `.m4a` recordings using smart non-silent active-burst waveform slicing.
  - Wired real bone-crunch (`flesh_bone_tear.m4a`), flesh-rip (`flesh_tear.m4a`), and wet flesh/blood devouring (`flesh_blood.m4a`) audio into dismemberment, death finishers, vehicle impacts, and corpse shots.
- **🎧 True 3D Surround Audio (`HRTF` Binaural + Physical Distance Rolloff):**
  - Synced Web Audio `AudioListener` 3D position, yaw, and pitch every frame with binaural `HRTF` `PannerNode` (plus `StereoPanner` fallback), physical inverse-distance loudness attenuation (loud when close `0–8m`, moderate at `8–22m`, soft & air-damped at `22–48m`, silent past `48m`), and rear-head shadowing when enemies are behind you.
  - Applied across zombies, cave dwellers, finisher gore cues, doors, animal impacts, and Co-Op gunfire/melee.
- **🩸 More Physical, Audio-Synchronized Multi-Zombie Death Finisher:**
  - Added physical corpse tugging & ground dragging (`applyFinisherTug` with blood drag trails when `#2` pulls legs), sudden recoil impulses, camera shake, flying limb/flesh debris chunks (`spawnLimb`), and millisecond-accurate 3D bone/flesh/blood/brawl audio cues for every role (`#1` arm ripper, `#2` leg taker, `#3` head blood drinker, `#4/#5` brawlers).
- **🪨 Rebuilt Solid-Rock Cave Entrance Facade (Zero Fake Rocks, Zero Invisible Walls):**
  - Removed walk-through phantom entrance boxes and eliminated all invisible doorway/hillside barriers by marking overhead cave/arch ceilings `ceilingOnly: true` (skipped by horizontal `resolveCollisions`, preserved for jump ceiling caps & walking over the ridge above).
  - Rebuilt every cave entrance with layered natural solid rock piers, flanking cliff wings, scree boulders, and a vaulted rocky brow matching exact 1:1 colliders with a wide unobstructed `7.2m × 5.15m` doorway.

---

## 🔥 What's New in v1.7.9.6
- **🧟 Zombie-Only Multi-Zombie Choreographed Death Finisher (Full Co-Op Sync):**
  - Triggers **strictly when zombies kill the player** (never on fall, cliff, drowning, hunger, thirst, or bleed deaths).
  - When multiple zombies swarm a fallen player, they split into distinct choreographed roles around the corpse:
    1. **Zombie #1 (`arm_ripper`):** Cuts off the right arm, reveals the shoulder stump with arterial spray, and shakes/gnaws the severed 3D arm prop.
    2. **Zombie #2 (`leg_taker`):** Tears off the player's lower legs/feet and drags away the severed 3D leg & boot prop.
    3. **Zombie #3 (`head_drinker`):** Decapitates the player's head (triggering an upward neck blood fountain), raises the severed 3D Spec-Ops head overhead with both hands, tilts its head back, and **drinks the dripping blood** pouring down onto its mouth.
    4. **Zombies #4 & #5 (`brawler_a` & `brawler_b`):** Face each other straddling the torso, **brawl and shove each other** over the body, then both drop down together to tear and devour the torso.
  - Fully synced with Co-Op friends (`p_finisher`, `zf`/`ff` state fields, remote neck/leg/arm stumps) and cleanly restores all body parts & drops zombie finisher props upon respawn.
- **🏪 Trader Bug Fixes & Full-Screen 25%-Transparent 3D Trader Shop:**
  - Fixed Trader front-porch interaction range/angle/LOS wall clipping, added a complete purchasable **Weapons** catalog (`Pistol`, `Shotgun`, `AKM`, `M4`, `PKM`, `Sniper`, `Flare Gun`, `Machete`, `Bow`), synced purchased items to the hotbar immediately, blocked movement/look/touch bleed-through while shopping, and closed the shop cleanly at nightfall.
  - Redesigned the Trader Shop into an **edge-to-edge full-screen 25%-transparent UI** showcasing crisp **real 3D product models** rendered directly from the exact same player-held 3D/GLB weapon meshes (`buildWeaponMesh`) & 3D loot models (`buildLootModel`), with clear confirmed Arabic names, stock bars, discounts, and touch drag-scroll.

---

## 🔥 What's New in v1.7.9.5
- **🏔️ Realistic Fall & Slope Death Physics (Player, Zombies & Co-Op Sync):**
  - Dying from heights or steep mountain cliffs now preserves fall momentum with gravity, bounce, downhill slope sliding, and **exact terrain surface-normal alignment** so fallen players and zombies never clip sideways inside mountains or float above cliffs.
  - Zombie limb-tearing during the player death scene now occurs **strictly when actual alive zombies are beside the body feeding**, eliminating phantom dismemberment on solo fall deaths.
  - Live zombies stepping or launched off cliffs/rooftops now experience real gravity, fall damage, and slope-aligned ragdoll tumbles synced across Co-Op friends.
- **🚪 Overlapping Door Fix:** Blocked placing duplicate wooden/iron doors inside the same doorway (both world building doors and player-built doors) or stacking identical pieces onto the exact same spot, while allowing clean placement into empty or shattered doorways.
- **🧭 Free-Move Building Placement (`تحريك حر`) + Toggleable Snap Mode:** Replaced forced 3m grid jumps with smooth continuous Free-Move placement directly following player movement and aim (with centered in-place rotation), plus a one-tap toggle between **Free-Move (`🧭 حر`)** and **Grid-Snap (`🧲 شبكي`)**.
- **🧱 10%-Transparent Full-Screen 3D Building Model Picker:** Replaced the cluttered bottom text hammer bar with a sleek compact Hammer HUD button that opens an edge-to-edge **10% transparent overlay** displaying all 8 building pieces as crisp, real Three.js **3D rendered models** (Wood / Stone / Iron) without text clutter.
- **✋ Move & 🗑️ Remove Built Structures with Full Resource Refund + Co-Op Sync:** Aiming the Building Hammer at any player-built structure/door highlights it and reveals contextual **Move (`✋ تحريك`)** (relocate with live ghost + colliders + Co-Op `struct_mv` sync) and **Remove (`🗑️ إزالة`)** (demolish + **100% resource refund** + Co-Op `struct_rm` sync) buttons.

---

## 🔥 What's New in v1.7.9.4
- **💥 Realistic Zombie & Player Physics, Gore & Full Co-Op Sync:**
  - **Car-vs-Zombie 3D Ragdoll Launch:** Ramming zombies launches them tumbling through the air with arterial blood sprays, ground bounces, and expanding crimson blood pools.
  - **Hit-Zone Ballistics, Crawlers & Shootable Corpses:** Shooting a zombie's legs cripples it so it falls and **crawls on its hands** to grab and attack your legs; heavy arm shots sever limbs; shooting dead corpses twitches them physically and drenches them in blood.
  - **Player Fall Damage, Stumble & Death-Only Cinematic:** Falling from height deals realistic fall damage and triggers a physical stumble/trip recovery; upon death ONLY, a 3.6s dramatic death scene plays where nearby zombies swarm the fallen player and tear limbs with orbiting death camera — all fully synced with Co-Op friends.
- **🐄 Cow & Sheep Vehicle Collision Fix + Ragdoll & Blood:** Fixed "ghost cows" so driving into cows or sheep physically impacts them with 3D ragdoll launch, blood sprays, blood stains, ground blood pools, cow impact audio, and Co-Op sync.
- **⚡ Standard Graphics & Ultra-Smooth Engine Boost:** Upgraded `Standard` (`قياسي`) visual sharpness & frame stability (`1536` shadow map, `1.15` DPR, gentle adaptive FPS guard) and supercharged `Ultra-Smooth` (`فائق السلاسة`) with 3rd-frame shadow pacing, rapid 60 FPS DRS, and alternate-frame secondary throttling.
- **💧 Slower Thirst Drain (`-10%`):** Reduced thirst drain rate by an additional `10%` so players don't become thirsty too quickly.

---

## 🔥 What's New in v1.7.9.3
- **🎥 Stair Camera Anti-Clip Fix:** Eliminated camera dropping beneath and clipping through staircases in 3rd-person and front views by introducing stair-aware ceiling clearance, floor-clamped camera pivots, and real walkable stair surface floors under the camera.
- **🚪 Destructible Wood & Indestructible Iron Doors (World + Building Hammer):** Buildings across the map now spawn with a realistic mix of intact wooden doors (showing HP `%` and shattering at `0%`), indestructible iron doors (no HP `%`, tracking and displaying zombie knocks with metallic knock audio & sparks), and broken/shattered doorways. Players can also craft and snap wood or iron doors directly into doorway frames using the Building Hammer.
- **⛽ Gas Station Signs & Interactive Fuel Hose Refueling:** Marked gas stations with tall 3D signs and golden `F` minimap icons, added interactive fuel pumps with a live 3D curved rubber hose & nozzle, and added dedicated visible fuel filler caps on all vehicles to plug in the hose and refuel smoothly to `100%`.
- **🍖💧 Survival Vitals & Health Regen Rebalance:** Increased food & drink restoration by `+20%`, reduced hunger & thirst drain by `5%`, boosted health regeneration from food by `+70%`, and added `+10%` health regeneration speed from hydration.
- **🏃 Smart Auto-Off Sprint (30% Unlock):** Sprinting automatically turns OFF when stamina hits `0%` and locks visually until stamina recovers to `30%`, then unlocks cleanly for toggling ON/OFF.

---

## 🔥 What's New in v1.7.9.2
- **🏷️ Official Rebrand to `Zombie Dayjur`:** Updated the game name across the Android launcher, menus, notifications, localization (all 8 languages), invites, and in-game updater while keeping the Cloudflare online relay server and existing player saves intact.
- **🏠 Real Solid House & Building Roofs:** Upgraded house roofs with layered shingled courses, eaves/fascia trim, interior ceiling joists, ridge beam, and brick chimney backed by stepped solid walkable pitched roof colliders — and made ALL building, trader, and player-built roofs real solid 3D barriers (`solid: true`) against movement, camera, and 3D gunfire.
- **🧱 100% Solid Colliders Across Structures & Buildings:** Carved a real breakable front display window in the gas station, added solid watchtower railings/deck/roof & stepped tent colliders in the military camp, added missing corner pillar colliders in ruins & warehouses, added doorway lintels & solid foundations/roofs in free-build, and upgraded bullets (`raycastSolid3D`) & vehicles/animals to true 3D height-aware collision.
- **🕳️ Deep Cave Overhaul & Real Solid Cave Corners:** Replaced the flat tunnel wall colliders (which created phantom walls on the hillside) with 12 stepped slope tunnel wall & ceiling colliders, sealed entrance mouth terrain corners with layered rocky cliff wings & boulders, built sculpted floor-to-ceiling solid rock buttresses in all 4 underground cavern corners + tunnel-to-hall portal piers, added solid stalagmites/crystals/wall ribs, and fixed cave entrance arch roof snapping.

---

## 🛠️ What's New in v1.7.9.1
- **⚡ Startup Loading Freeze Fix:** Fixed the duplicate `win` identifier in `js/props.js` that caused v1.7.9 to stay stuck on the loading screen (`جاري تحميل العالم...`).
- **🧟 New Zombie App Icon & Loading Logo:** Replaced the launcher icon and loading-screen emblem with the new 3D zombie artwork.
- **📦 Includes all v1.7.9 updates:** Carved window/wall colliders, real windows on all buildings, 3D Cleaver model, Cave Dweller exit/search fixes, Blood Moon surge, dressed bed model, graphics tuning, and active Cloudflare online relay server.

---

## 📰 What's New in v1.7.8

### ✨ New Features
- **📡 Offline LAN Co-Op (Same Wi-Fi / Hotspot):** Play directly with friends on the same Wi-Fi network or mobile hotspot with zero internet required.
- **🐄🐑 Animals & Hunting (Cows & Sheep):** Roaming herds of cows and sheep that sleep at night, with hunting, shearing, meat, leather, and wool fully synced in co-op.
- **🛏️ Bed & Night-Skip Sleep:** Craftable bed structure with new wool, leather, and meat recipes; sleeping skips the night (blocked during Blood Moon or when enemies are nearby) with co-op sleep sync.
- **🏪 Dedicated Flat Trader Plot & Redesigned Shop Menu:** Relocated the Trader to a dedicated flat plot near the spawn road with a redesigned shop interface.

### 🛠️ Bug Fixes & Improvements
- **🪟 Bullet Window Breaking Fix:** Bullets now reliably break glass windows embedded inside wall thickness.
- **👹 Smarter Cave Dwellers:** Cave Dwellers now react to gunfire and noise and automatically respawn when the player is far away.
- **🔧 Combat & Gameplay Fixes:** Fixed the Turret, Landmine, Trader safe zone, Flare Gun ammo model, and camera view-mode toggle.

---

## 🔥 What's New in v1.6.4

- **Full Native Multiplayer & Voice Sync for GitHub Actions APKs:** Synced `LanVoiceEngine.java`, `MainActivity.java`, and `UpdateFileProvider.java` into the main Gradle `android/` project so every official release APK built by GitHub Actions ships with offline LAN UDP discovery (`45911`/`45912`), bidirectional voice chat with AGC and Dead-Mic Watchdog, native invite sharing/copying, and the fast multi-path GitHub API asset updater.
- **Ghost Teammate Cleanup:** Automatically removes disconnected teammates who drop out without leaving cleanly, preventing frozen avatars and keeping solo/co-op pause behavior accurate.
- **Instant Reconnect on App Resume:** Reconnects real-time SSE inbox and room streams the moment you switch back into the game (for example after copying a friend's ID or join link from WhatsApp/Telegram).
- **Friendlier Friend IDs & Rate-Limit Protection:** Accepts bare numeric player IDs (like `123456` → `JQ-123456`) when adding friends, opens the room stream immediately on invite accept, and adds `fetch()` fallback + HTTP `429` backoff to live rankings.

### Recently in v1.6.3
- **Instant Online Invites (SSE + Hybrid Delivery):** Replaced aggressive HTTP polling on `ntfy.sh` with real-time `EventSource` SSE streaming, hybrid LAN + Online invite delivery with automatic retries, sender delivery receipts (`invite_ack`), inbox polling regardless of account-link state, and top-layer (`z-index: 9999`) invite banners plus an in-modal invite card.
- **Fixed Automated APK Builds:** Fixed the `secrets` expression inside `.github/workflows/build-apk.yml` so tagged releases automatically compile, sign, and publish APK updates for the in-game auto-updater.

---

## 🎮 Core Features

### 🌐 Online Co-Op, Offline LAN & Voice Chat
- **Online Multiplayer (up to 6 players):** Low-latency WebRTC P2P DataChannels backed by real-time SSE/HTTPS signaling, unique username enforcement, a full Friends Hub (add by ID, username, or deep link `jeefatalqahl://join`), live world invites, text chat with quick tactical callouts, and bidirectional voice chat.
- **Zero-Internet Local Co-Op (Wi-Fi / Hotspot):** Automatic LAN discovery (`UDP 45911`) and direct gameplay/voice packets (`UDP 45912`) at 2–15ms ping—works for both linked accounts and guests even with no internet connection.
- **Shared World Sync:** Synchronized zombies (`zsync`/`zhit`/`zdead`), shared structures on join and in real time, 3D weapon holds with 2-Bone Arm IK (`solveArmIK`), 3D distance-attenuated gunshots (`Audio.shot3D`), muzzle flashes, live outfit changes, and non-freezing co-op pause menus with auto-save.
- **Bidirectional Microphone Engine (`LanVoiceEngine.java`):** Hardware echo cancellation, Automatic Gain Control, Dead-Mic Watchdog fallback across Android audio sources, and a non-blocking playback queue (`LinkedBlockingQueue`) for zero WebView stutter.

### 🔫 3D Weapons, Vehicles & Combat
- **Real 3D GLB Weapons:** Custom-aligned glTF 2.0 models (`camping-hatchet.glb`, `colt-handgun.glb`, `m4a1.glb`, `akm.glb`, `sniper.glb`, `pkm.glb`) rendered in first-person, third-person, and the 3D lobby, complete with Warzone-style idle weapon inspections, weapon overheating (except sniper), and tool durability.
- **Shared Vehicles & Window Lean-Out Combat:** Hollow, detailed vehicles with moving steering wheels and hands, 90 km/h smooth acceleration, stable first-person cabin camera, 3D OBB collisions, and a passenger seat where teammates can lean out the window (`Q` or `#btn-veh-lean`) for 360° aiming, firing, reloading, and scoping while on the move.
- **First-Person & Third-Person Views:** Seamless switching between 1st and 3rd person, crouch/prone stances with real ceiling/stair clearance, smart 3rd-person camera zoom under roofs, and a chest-mounted tactical flashlight.

### 🌍 Open World, Caves, Underwater & Building
- **1000×1000m Multi-Biome Map:** Forest, snow biome with falling snow, desert with destructible cacti, asphalt roads, 3-story solid buildings with climbable stairs, and rare red loot chests.
- **Deep Underground Caves (-12m):** 5 excavated mountain caves with massive underground caverns, solid stone pillars, skeletons, and torch-wielding Cave Dwellers with their own eerie vocalizations.
- **Swimming, Diving & Fishing:** Automatic swimming in deep water, diving to mine underwater coal, iron, and gold veins, animated fish schools, a craftable fishing rod (`fishing_rod`) with 3D bobber physics, and zombies that either swim after you or sink and drown.
- **Crafting Bench & Free-Form Building:** Hand-craft the axe, building hammer, and crafting bench; use the bench for firearms, ammo, medical gear, and tools; build bases freely with 7 architectural pieces (floors, walls, doors, windows, corners, roofs, stairs) across wood, stone, and metal.

### ⚡ Graphics Engine, Progression & Controls
- **Zero-Freeze Graphics Architecture:** Pooled lighting (`LightPool`), shader pre-compilation, optional Ultra-Smooth (BETA) renderer with Adaptive DRS, RAM saver with native `trimMemory()`, HDR mode, sun/moon lens flare & eye adaptation, 5-level `PCFSoftShadowMap` shadows, and animated water reflections.
- **1,000 Achievements & Account Sync:** Level/XP progression across 10 achievement categories, one-tap sign-in via Google Picker, Discord, or GitHub, and cross-reinstall cloud/native save recovery.
- **Live Real-Players Rankings:** Tracks daily playtime, total zombie kills, and total connected time for real players only (zero bots), archived automatically every 4 hours to the `rankings-data` branch.
- **8 Languages & Full Input Support:** Arabic, English, Turkish, French, Spanish, German, Russian, and Persian with automatic RTL/LTR layout, customizable touch HUD editor, keyboard/mouse, and Xbox/PlayStation gamepad support.
- **In-Game Auto-Updater (`js/updater.js`):** Checks GitHub Releases automatically, shows update notifications, and downloads/installs new APKs directly inside the app.

---

## 📜 Release History

| Version | Highlights |
| :--- | :--- |
| **v1.7.8** | Same-Wi-Fi/Hotspot LAN co-op (zero internet), cows & sheep herds (hunting/shearing/meat/leather), bed & night-skip sleep with co-op sync, flat trader plot & redesigned menu, bullets breaking embedded glass windows, cave dwellers hearing gunfire & respawning, turret/landmine/safe-zone/flare-ammo/view-toggle fixes. |
| **v1.7.6 – v1.7.7** | Fixed Front Camera hands & flashlight direction, watertight cave roof overhaul (zero phantom blocks), smarter Zombie doorway/staircase AI & Cave Dweller pack AI, Cloudflare online relay support. |
| **v1.7.0 – v1.7.5** | Trader house with wall-mounted 3D weapons & day/night shop hours, physical glass shattering, Flare Gun airdrop plane, Front Camera view, proximity black-screen & fullscreen nav-bar fixes. |
| **v1.6.4** | Synced `LanVoiceEngine.java` & `MainActivity.java` to Gradle/CI, ghost teammate pruning, SSE auto-reconnect on resume, bare numeric friend IDs, rankings 429 backoff, English README. |
| **v1.6.3** | Real-time SSE inbox/room streaming, hybrid LAN+Online invites with `invite_ack`, HTTP 429 protection, fixed `build-apk.yml` CI workflow. |
| **v1.6.0 – v1.6.2** | Online WebRTC P2P + offline LAN multiplayer, bidirectional voice chat, full world/zombie/structure/vehicle co-op sync, passenger window lean-out combat, co-op pause menu & auto-save. |
| **v1.5.6 – v1.5.8** | Full 3D GLB weapon lineup (Hatchet, Colt, M4A1, AKM, Sniper, PKM), swimming/diving/fishing, underwater ores, real-players live rankings server, soft shadows & solar occlusion. |
| **v1.5.4 – v1.5.5** | 1,000 achievements + XP/levels, Google/Discord/GitHub account sync & restore, HDR, lens flare, 5 shadow levels, fullscreen world creator. |
| **v1.5.0 – v1.5.3** | 3D PUBG/COD-style 6-player lobby with music, Spec-Ops rig & 2-Bone Arm IK, deep caves & Cave Dwellers, free-form building, Zero-Freeze engine, chest flashlight, Xbox/PS gamepad support. |
| **v1.0.0 – v1.4.0** | Initial Android & Web 3D release, vehicles & OBB physics, snow/desert biomes, 3-story buildings, 1st/3rd person, crouch/prone, and GitHub Releases in-app auto-updater. |

---

## 🛠️ Building & Running Locally

### Build Android APK
- **Automatic (GitHub Actions):** Push to `main` or push a version tag (`v*`) to trigger [`.github/workflows/build-apk.yml`](.github/workflows/build-apk.yml).
- **Directly on an Android device:** Run [`scripts/build_apk_on_device.sh`](scripts/build_apk_on_device.sh).

### Run in a Desktop Browser
```bash
python -m http.server 8000
```
Then open `http://127.0.0.1:8000` in your browser.
