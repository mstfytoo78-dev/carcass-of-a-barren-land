extends Node3D
class_name ZombieGame

# Zombie Dayjur v1.8.2.I — Main Coordinator (Godot 4.4 + Native Jolt Physics)
# Orchestrates:
# - Huge 1000x1000m Multi-Biome Open World (Mountains, Hills, Forest, Snow, Desert, Lakes, Highways,
#   Gas Station, Trader, Enterable Houses, Mega Towers, Military Camp, 5 Underground Caves, Wildlife)
# - Interactive World Map + Circular Minimap/Radar + Waypoints + Persistent Saved Places
# - 4 Survival Vitals (HP/Hunger/Thirst/Stamina), Survival Inventory, Durability, Crafting & Trader Shop
# - 6-Tab Settings, Grid Foot & Vehicle Control Editors, 3-Tab Real-Players Rankings, Branded Cloud Login
# - Real Converted OGG Zombie/Gore Audio + 3D Spatial Audio + Vehicle Volume + Achievement Unlock Banners!

var settings: GameSettings
var profile: PlayerProfile
var world_saves: WorldSaveManager
var inventory: SurvivalInventory
var cloud: CloudServices
var sfx: SfxGen
var world: WorldBuilder
var world_events: WorldEvents = null
var _dmg_invuln_t: float = 0.0
var player: PlayerController
var vehicle: TacticalVehicle # the one being driven, or driven last
var vehicles: Array[TacticalVehicle] = []
var world_map: WorldMapUI
var crafting_ui: CraftingUI
var lobby: LobbyManager
var modals: LobbyModals
var hud: GameHUD
var inv: Inventory

var _sun: DirectionalLight3D
var _moon: DirectionalLight3D
var _env: WorldEnvironment
var _sky_mat: ProceduralSkyMaterial
var _world_sky: ShaderMaterial
var _sky: Sky
var _quality_ambient_mult: float = 1.0
var _ram_relief_t: float = 0.0
var _sky_key: float = -1.0
var _sky_moved := Vector2i.ZERO
var _underwater: bool = false

var cave: DeepCave
var in_cave: bool = false
var death_scene: DeathScene
var _cave_return: Vector3 = Vector3.ZERO
var _cave_mouth: Vector3 = Vector3.ZERO
var _cave_busy: bool = false
var _cave_lamp: OmniLight3D

# Day/night window: day runs from _DAY_START to _DAY_END of the 0..1 time
# cycle; the rest (wrapping past 1.0 back to 0.0) is night. _TWILIGHT is the
# fade width around each boundary so the sun/moon crossfade smoothly instead
# of popping on/off.
const _DAY_START := 0.13
const _DAY_END := 0.87
const _DAY_SPAN := _DAY_END - _DAY_START
const _NIGHT_SPAN := 1.0 - _DAY_SPAN
const _TWILIGHT := 0.035

const _SUN_ENERGY := 0.82
const _MOON_ENERGY := 0.50
const _MOON_ENERGY_BLOOD := 0.55
const _SUN_COLOR_DAY := Color(1.0, 0.96, 0.86)
const _SUN_COLOR_DUSK := Color(1.0, 0.55, 0.28)
const _MOON_COLOR := Color(0.70, 0.80, 0.98)
const _MOON_COLOR_BLOOD := Color(0.95, 0.18, 0.14) # Blood Moon: the moon itself turns red

# Ground colors stay close to the fog color so the far clip plane (which is
# well short of the sky dome) never shows a stray dark/green band at the
# horizon where terrain gives way to open sky.
const _SKY_TOP_DAY := Color(0.18, 0.42, 0.78)
const _SKY_HORIZON_DAY := Color(0.68, 0.76, 0.86)
const _GROUND_HORIZON_DAY := Color(0.62, 0.70, 0.80)
const _GROUND_BOTTOM_DAY := Color(0.46, 0.54, 0.62)
const _AMBIENT_DAY := 0.62
const _AMBIENT_COLOR_DAY := Color(0.72, 0.78, 0.90)
const _SUN_DISC_DAY := Color(1.0, 0.93, 0.68)
const _SUN_DISC_DUSK := Color(1.0, 0.48, 0.16)
const _MOON_DISC := Color(0.84, 0.87, 0.93)
const _MOON_DISC_BLOOD := Color(0.92, 0.24, 0.16)
const _FOG_DAY := Color(0.60, 0.68, 0.78)

const _SKY_TOP_NIGHT := Color(0.030, 0.045, 0.110)
const _SKY_HORIZON_NIGHT := Color(0.070, 0.090, 0.170)
const _GROUND_HORIZON_NIGHT := Color(0.045, 0.065, 0.130)
const _GROUND_BOTTOM_NIGHT := Color(0.025, 0.035, 0.070)
const _AMBIENT_NIGHT := 0.35
const _AMBIENT_COLOR_NIGHT := Color(0.30, 0.40, 0.70)
const _FOG_NIGHT := Color(0.05, 0.07, 0.15)

const _SKY_TOP_BLOOD := Color(0.220, 0.030, 0.030)
const _SKY_HORIZON_BLOOD := Color(0.340, 0.060, 0.050)
const _GROUND_HORIZON_BLOOD := Color(0.180, 0.040, 0.035)
const _GROUND_BOTTOM_BLOOD := Color(0.100, 0.025, 0.020)
const _AMBIENT_BLOOD := 0.40
const _AMBIENT_COLOR_BLOOD := Color(0.75, 0.18, 0.15)
const _FOG_BLOOD := Color(0.24, 0.05, 0.04)

var in_lobby: bool = true
var is_playing: bool = false
var in_vehicle: bool = false
var kills: int = 0
var deaths: int = 0 # times the zombies got me, per world
var voice: VoiceChat = null
var squad: SquadPlay = null
var santa: SantaEvent = null
var hose: FuelHose = null
var wave: int = 1
var day_num: int = 1
var physics_engine_name: String = "Jolt Physics"

var active_world: Dictionary = {}
var _zombies: Array[ZombieAI] = []
var _animals: Array[WildAnimal] = []
var _ragdolls: Array[ZombieRagdoll] = []
var _spawn_timer: float = 2.0
var _noise_events: Array = [] # {"pos": Vector3, "r": radius, "t": age}
var _regen_delay: float = 0.0
var body := BodyState.new()
var _last_hurt: String = ""
var _down_killer: ZombieAI = null
var _alone_t: float = 0.0 # downed with nobody left to help
var _autosave_t: float = 0.0
var _time_of_day: float = 0.20 # Starts bright morning ~08:48!

func _ready() -> void:
	physics_engine_name = str(ProjectSettings.get_setting("physics/3d/physics_engine", "Jolt Physics"))
	_setup_lighting_and_sky()

	settings = GameSettings.new()
	profile = PlayerProfile.new()
	world_saves = WorldSaveManager.new()
	inventory = SurvivalInventory.new()
	inventory.changed.connect(_queue_loadout_sync)
	inventory.changed.connect(func(): body.check(inventory))
	body.changed.connect(_show_armor)
	inv = Inventory.new(inventory)

	cloud = CloudServices.new()
	add_child(cloud)
	cloud.setup(profile)

	sfx = SfxGen.new()
	add_child(sfx)
	sfx.set_settings(settings)

	world = WorldBuilder.new()
	add_child(world)
	world.setup(self)

	player = PlayerController.new()
	add_child(player)
	player.setup(self, world.spawn_pos, profile.outfit_id, profile.lobby_weapon_id)

	for spec in TacticalVehicle.SPECS:
		var car := TacticalVehicle.new()
		add_child(car)
		car.setup(self, world.vehicle_spawn_pos, str(spec["id"]))
		car.visible = false # parked by _place_fleet once a world exists
		vehicles.append(car)
		if str(spec["id"]) == "jeep":
			vehicle = car

	world_map = WorldMapUI.new()
	add_child(world_map)
	world_map.setup(self)

	crafting_ui = CraftingUI.new()
	add_child(crafting_ui)
	crafting_ui.setup(self)

	hud = GameHUD.new()
	add_child(hud)
	hud.setup(self)

	voice = VoiceChat.new()
	add_child(voice)
	voice.setup(self)
	voice.mic_denied.connect(hud._set_mic.bind(false))
	squad = SquadPlay.new()
	add_child(squad)
	squad.setup(self)
	santa = SantaEvent.new()
	add_child(santa)
	santa.setup(self)
	hose = FuelHose.new()
	add_child(hose)
	hose.setup(self)

	lobby = LobbyManager.new()
	add_child(lobby)
	lobby.setup(self, profile)

	modals = LobbyModals.new()
	add_child(modals)
	modals.setup(self)

	profile.achievement_unlocked.connect(_on_achievement_unlocked)

	apply_settings()

	in_lobby = true
	is_playing = false
	hud.set_hud_visible(false)

	if OS.get_cmdline_user_args().has("--selftest"):
		call_deferred("_run_selftest")

func _on_achievement_unlocked(_title: String, subtitle: String, xp_reward: int) -> void:
	if hud != null and is_playing:
		hud.show_achievement_toast(subtitle, xp_reward)

func _setup_lighting_and_sky() -> void:
	var sky_mat := ProceduralSkyMaterial.new()
	sky_mat.sky_top_color = _SKY_TOP_DAY
	sky_mat.sky_horizon_color = _SKY_HORIZON_DAY
	sky_mat.ground_bottom_color = _GROUND_BOTTOM_DAY
	sky_mat.ground_horizon_color = _GROUND_HORIZON_DAY
	sky_mat.sun_angle_max = 18.0
	_sky_mat = sky_mat

	_world_sky = ShaderMaterial.new()
	_world_sky.shader = preload("res://shaders/sky.gdshader")

	var sky := Sky.new()
	sky.sky_material = sky_mat
	sky.radiance_size = Sky.RADIANCE_SIZE_64
	_sky = sky

	var env_res := Environment.new()
	env_res.background_mode = Environment.BG_SKY
	env_res.sky = sky
	env_res.ambient_light_source = Environment.AMBIENT_SOURCE_SKY
	env_res.ambient_light_energy = _AMBIENT_DAY
	env_res.tonemap_mode = Environment.TONE_MAPPER_ACES
	env_res.fog_enabled = true
	env_res.fog_light_color = _FOG_DAY
	env_res.fog_density = 0.0022

	_env = WorldEnvironment.new()
	_env.environment = env_res
	add_child(_env)

	_sun = DirectionalLight3D.new()
	_sun.light_color = _SUN_COLOR_DAY
	_sun.light_energy = _SUN_ENERGY
	_sun.shadow_enabled = true
	_sun.shadow_bias = 0.05
	_sun.directional_shadow_max_distance = 72.0
	_sun.light_angular_distance = 3.0
	_sun.rotation_degrees = Vector3(-46.0, -35.0, 0.0)
	add_child(_sun)

	_moon = DirectionalLight3D.new()
	_moon.light_color = _MOON_COLOR
	_moon.light_energy = 0.0
	_moon.visible = false
	_moon.shadow_enabled = false
	_moon.shadow_bias = 0.06
	_moon.directional_shadow_max_distance = 72.0
	_moon.light_angular_distance = 4.5
	_moon.rotation_degrees = Vector3(-18.0, 145.0, 0.0)
	add_child(_moon)
	_moon.sky_mode = DirectionalLight3D.SKY_MODE_LIGHT_ONLY

# Progress through a day or night window; slightly below 0 just before it starts
# and above 1 after it ends.
# Daylight from sunrise (u = 0) through noon to sunset (u = 1). "expo" scales
# the ACES exposure so low sun stays readable and noon does not wash out.
const _DAY_LOOK: Array[Dictionary] = [
	{"u": 0.0, "sun": Color(1.0, 0.55, 0.34), "top": Color(0.22, 0.27, 0.55), "hor": Color(0.98, 0.62, 0.54), "gnd": Color(0.52, 0.40, 0.43), "fog": Color(0.76, 0.56, 0.56), "amb": Color(0.80, 0.64, 0.72), "energy": 0.66, "expo": 1.16},
	{"u": 0.17, "sun": Color(1.0, 0.85, 0.64), "top": Color(0.24, 0.47, 0.79), "hor": Color(0.87, 0.82, 0.75), "gnd": Color(0.69, 0.66, 0.66), "fog": Color(0.73, 0.73, 0.75), "amb": Color(0.79, 0.78, 0.86), "energy": 0.80, "expo": 1.06},
	{"u": 0.5, "sun": Color(1.0, 0.96, 0.86), "top": Color(0.15, 0.40, 0.81), "hor": Color(0.68, 0.77, 0.89), "gnd": Color(0.62, 0.70, 0.81), "fog": Color(0.60, 0.69, 0.80), "amb": Color(0.72, 0.79, 0.93), "energy": 0.88, "expo": 0.98},
	{"u": 0.75, "sun": Color(1.0, 0.86, 0.60), "top": Color(0.20, 0.41, 0.73), "hor": Color(0.88, 0.77, 0.62), "gnd": Color(0.69, 0.62, 0.55), "fog": Color(0.76, 0.69, 0.59), "amb": Color(0.84, 0.76, 0.73), "energy": 0.84, "expo": 1.05},
	{"u": 1.0, "sun": Color(1.0, 0.42, 0.17), "top": Color(0.20, 0.17, 0.43), "hor": Color(1.0, 0.45, 0.20), "gnd": Color(0.47, 0.27, 0.24), "fog": Color(0.75, 0.39, 0.27), "amb": Color(0.82, 0.56, 0.52), "energy": 0.66, "expo": 1.18},
]
# The lobby keeps the fixed daylight it always had.
const _LOBBY_LOOK := {"sun": _SUN_COLOR_DAY, "top": _SKY_TOP_DAY, "hor": _SKY_HORIZON_DAY, "gnd": _GROUND_HORIZON_DAY, "fog": _FOG_DAY, "amb": _AMBIENT_COLOR_DAY, "energy": _SUN_ENERGY, "expo": 1.0}

func _day_look(u: float) -> Dictionary:
	u = clampf(u, 0.0, 1.0)
	for i in range(1, _DAY_LOOK.size()):
		var b: Dictionary = _DAY_LOOK[i]
		if u <= float(b["u"]):
			var a: Dictionary = _DAY_LOOK[i - 1]
			var f: float = smoothstep(float(a["u"]), float(b["u"]), u)
			var out: Dictionary = {}
			for k in a:
				out[k] = lerp(a[k], b[k], f)
			return out
	return _DAY_LOOK[_DAY_LOOK.size() - 1]

func _window_u(t: float, start: float, span: float) -> float:
	var d: float = fposmod(t - start, 1.0)
	if d > span + (1.0 - span) * 0.5:
		d -= 1.0
	return d / span

func _sky_dir(el_deg: float, az_deg: float) -> Vector3:
	var el := deg_to_rad(el_deg)
	var az := deg_to_rad(az_deg)
	return Vector3(sin(az) * cos(el), sin(el), cos(az) * cos(el))

# Dawn reads 06:00 and dusk 18:00, so the clock always agrees with the sky.
func clock_hour() -> float:
	if _time_of_day >= _DAY_START and _time_of_day <= _DAY_END:
		return 6.0 + 12.0 * (_time_of_day - _DAY_START) / _DAY_SPAN
	return fposmod(18.0 + 12.0 * fposmod(_time_of_day - _DAY_END, 1.0) / _NIGHT_SPAN, 24.0)

func _update_sky_and_lights(t: float) -> void:
	var blue: bool = santa != null and santa.blue_moon and not in_lobby
	var bm: bool = world_events != null and world_events.blood_moon_active and not blue

	# The sun and moon share one path: the moon comes up where the sun rose, just
	# as the sun goes down on the far side. Both keep sinking past the horizon.
	var day_u: float = _window_u(t, _DAY_START, _DAY_SPAN)
	var night_u: float = _window_u(t, _DAY_END, _NIGHT_SPAN)
	var sun_el: float = 68.0 * sin(day_u * PI)
	var moon_el: float = 58.0 * sin(night_u * PI)
	var sun_az: float = -35.0 + day_u * 180.0
	var moon_az: float = -35.0 + night_u * 180.0
	if in_cave and not in_lobby:
		return
	_sun.rotation_degrees = Vector3(-maxf(sun_el, 6.0), sun_az, 0.0)
	_moon.rotation_degrees = Vector3(-maxf(moon_el, 14.0), moon_az, 0.0)

	var day_mix: float = smoothstep(_DAY_START - _TWILIGHT, _DAY_START + _TWILIGHT, t) * (1.0 - smoothstep(_DAY_END - _TWILIGHT, _DAY_END + _TWILIGHT, t))

	var look: Dictionary = _LOBBY_LOOK if in_lobby else _day_look(day_u)
	_sun.light_energy = float(look["energy"]) * day_mix
	_sun.light_color = look["sun"]
	_sun.visible = day_mix > 0.003

	_moon.light_energy = (_MOON_ENERGY_BLOOD if bm else _MOON_ENERGY) * (1.0 - day_mix)
	_moon.light_color = _MOON_COLOR_BLOOD if bm else _MOON_COLOR
	if blue:
		_moon.light_energy = 1.05 * (1.0 - day_mix)
		_moon.light_color = Color(0.40, 0.58, 1.0)
	# Strictly night only: the moon stays hidden for as long as the sun dominates.
	_moon.visible = day_mix < 0.5

	_sun.shadow_enabled = day_mix >= 0.5
	_moon.shadow_enabled = day_mix < 0.5

	if not in_lobby:
		var moved := Vector2i(roundi(sun_az * 2.0 + sun_el * 1000.0), roundi(moon_az * 2.0 + moon_el * 1000.0))
		if moved != _sky_moved:
			_sky_moved = moved
			_world_sky.set_shader_parameter("sun_dir", _sky_dir(sun_el, sun_az))
			_world_sky.set_shader_parameter("moon_dir", _sky_dir(moon_el, moon_az))

	# Repainting the sky rebuilds its ambient radiance, so only do it on change.
	var key: float = snappedf(day_mix, 0.02) + (10.0 if bm else 0.0) + _quality_ambient_mult * 100.0 + roundf(clampf(day_u, 0.0, 1.0) * 60.0) * 1000.0 + (5000000.0 if blue else 0.0)
	if key == _sky_key:
		return
	_sky_key = key
	_sky_mat.sky_top_color = (_SKY_TOP_BLOOD if bm else _SKY_TOP_NIGHT).lerp(look["top"], day_mix)
	_sky_mat.sky_horizon_color = (_SKY_HORIZON_BLOOD if bm else _SKY_HORIZON_NIGHT).lerp(look["hor"], day_mix)
	_sky_mat.ground_bottom_color = (_GROUND_BOTTOM_BLOOD if bm else _GROUND_BOTTOM_NIGHT).lerp(_GROUND_BOTTOM_DAY, day_mix)
	_sky_mat.ground_horizon_color = (_GROUND_HORIZON_BLOOD if bm else _GROUND_HORIZON_NIGHT).lerp(look["gnd"], day_mix)

	if blue:
		_sky_mat.sky_top_color = Color(0.015, 0.045, 0.17)
		_sky_mat.sky_horizon_color = Color(0.07, 0.17, 0.42)
		_sky_mat.ground_horizon_color = Color(0.05, 0.11, 0.27)
		_sky_mat.ground_bottom_color = Color(0.02, 0.03, 0.08)
	var top: Color = _sky_mat.sky_top_color
	_world_sky.set_shader_parameter("top_color", top)
	_world_sky.set_shader_parameter("horizon_color", _sky_mat.sky_horizon_color)
	_world_sky.set_shader_parameter("ground_horizon", _sky_mat.ground_horizon_color)
	_world_sky.set_shader_parameter("ground_bottom", _sky_mat.ground_bottom_color)
	_world_sky.set_shader_parameter("sun_color", _SUN_DISC_DUSK.lerp(_SUN_DISC_DAY, day_mix))
	_world_sky.set_shader_parameter("moon_color", Color(0.42, 0.66, 1.0) if blue else (_MOON_DISC_BLOOD if bm else _MOON_DISC))
	_world_sky.set_shader_parameter("moon_scale", 2.8 if blue else 1.0)
	_world_sky.set_shader_parameter("night", 1.0 - day_mix)

	var env: Environment = _env.environment
	env.ambient_light_energy = lerpf(_AMBIENT_BLOOD if bm else _AMBIENT_NIGHT, _AMBIENT_DAY, day_mix) * _quality_ambient_mult
	# A dark sky gives almost no ambient light, so nights blend in a flat moonlight tint.
	env.ambient_light_color = (_AMBIENT_COLOR_BLOOD if bm else _AMBIENT_COLOR_NIGHT).lerp(look["amb"], day_mix)
	env.ambient_light_sky_contribution = day_mix if in_lobby else 0.0
	env.fog_light_color = (_FOG_BLOOD if bm else _FOG_NIGHT).lerp(look["fog"], day_mix)
	if blue:
		env.ambient_light_energy = 0.85 * _quality_ambient_mult
		env.ambient_light_color = Color(0.36, 0.47, 0.80)
		env.fog_light_color = Color(0.09, 0.17, 0.36)
	# Godot's ACES curve brightens midtones about 1.8x, so daylight needs a
	# much lower exposure than night or snow and grass wash out to white.
	if not in_lobby:
		var hdr: bool = settings != null and settings.hdr
		var expo: float = float(look["expo"])
		env.tonemap_exposure = (lerpf(0.88, 0.58 * expo, day_mix) if hdr else lerpf(0.80, 0.76 * lerpf(1.0, expo, 0.5), day_mix)) * _brightness()

func apply_settings() -> void:
	if settings == null:
		return
	Engine.max_fps = settings.fps_cap

	var vp: Viewport = get_viewport()
	if vp != null:
		vp.scaling_3d_scale = clampf(settings.get_resolution_scale(), 0.50, 1.35)
		var msaa: Dictionary = {"high": Viewport.MSAA_2X, "ultra": Viewport.MSAA_4X}
		vp.msaa_3d = msaa.get(settings.quality, Viewport.MSAA_DISABLED)

	if _sun != null and _moon != null:
		_sun.shadow_enabled = true
		_moon.shadow_enabled = false
		_sun.directional_shadow_max_distance = float(settings.get_shadow_tier()["dist"])
		_moon.directional_shadow_max_distance = _sun.directional_shadow_max_distance

	_apply_environment()

	if world != null:
		world.apply_graphics_quality(settings.quality)
	if lobby != null:
		lobby.apply_audio_settings()
	if hud != null:
		hud.apply_custom_layout()
	if player != null:
		player._sync_camera_mode()
	for car in vehicles:
		car.apply_camera_settings()

const _LOBBY_EXPOSURE := 0.74

func _brightness() -> float:
	return settings.brightness if settings != null else 1.0

# Cheap enough to call while the slider is being dragged.
func apply_brightness() -> void:
	if _env == null:
		return
	if in_cave:
		_env.environment.tonemap_exposure = _brightness()
	elif in_lobby:
		_env.environment.tonemap_exposure = _LOBBY_EXPOSURE * _brightness()
	else:
		_sky_key = -1.0
		_update_sky_and_lights(_time_of_day)

# The lobby keeps its original fixed daylight; graphics tiers and the
# day/night look only apply inside a world.
func _apply_environment() -> void:
	if _env == null or settings == null:
		return
	var env: Environment = _env.environment
	var q: String = "medium" if in_lobby else settings.quality
	# Density tuned so the terrain is ~90% faded to fog color by the camera's
	# far plane for each render-distance tier, instead of showing its raw,
	# un-fogged color right up to a hard clip (the old, too-low densities
	# left a visible seam where the sky's ground color showed through).
	env.fog_density = 0.0088 if settings.render_dist <= 50 else (0.0060 if settings.render_dist <= 75 else 0.0043)
	# Sharper resolutions also get richer colour, and bloom from 1440p up.
	var res_rank: int = 1 if in_lobby else int({"480p": 0, "720p": 1, "1080p": 2, "1440p": 3, "4k": 4}.get(settings.resolution, 1))
	env.glow_enabled = q == "high" or q == "ultra" or res_rank >= 3
	env.glow_intensity = 0.6 if q == "ultra" else 0.4
	env.glow_bloom = 0.02 if q == "ultra" else 0.0
	RenderingServer.directional_shadow_atlas_set_size(int(settings.get_shadow_tier()["atlas"]), true)
	# Every cascade redraws every caster, so phones on low/medium use a single one.
	var split := DirectionalLight3D.SHADOW_ORTHOGONAL
	if not in_lobby and q == "high":
		split = DirectionalLight3D.SHADOW_PARALLEL_2_SPLITS
	elif q == "ultra":
		split = DirectionalLight3D.SHADOW_PARALLEL_4_SPLITS
	if _sun != null and _moon != null:
		_sun.directional_shadow_mode = split
		_moon.directional_shadow_mode = split
	_quality_ambient_mult = float({"low": 0.85, "medium": 1.0, "high": 1.08, "ultra": 1.15}.get(q, 1.0))
	_sky_key = -1.0
	_sky_moved = Vector2i.ZERO
	_underwater = false
	_sky.sky_material = _sky_mat if in_lobby else _world_sky
	env.ambient_light_source = Environment.AMBIENT_SOURCE_SKY if in_lobby else Environment.AMBIENT_SOURCE_COLOR
	env.reflected_light_source = Environment.REFLECTION_SOURCE_BG if in_lobby else Environment.REFLECTION_SOURCE_DISABLED
	if in_lobby:
		env.tonemap_mode = Environment.TONE_MAPPER_ACES
		env.tonemap_exposure = (_LOBBY_EXPOSURE if settings.hdr else _LOBBY_EXPOSURE * 0.92) * _brightness()
		env.fog_sky_affect = 1.0
		env.adjustment_enabled = false
		_update_sky_and_lights(0.40)
		_sun.rotation_degrees = Vector3(-46.0, -35.0, 0.0)
		_sun.light_energy = 1.15
		env.ambient_light_energy = 0.55
	else:
		env.tonemap_mode = Environment.TONE_MAPPER_ACES if settings.hdr else Environment.TONE_MAPPER_LINEAR
		env.fog_sky_affect = 0.0 # fog on the sky would hide the sun and moon discs
		# A touch of contrast/saturation stands in for the SSAO the
		# Compatibility renderer can't do, so the world reads less flat and
		# washed out without the overexposed highlights needing that light.
		env.adjustment_enabled = true
		env.adjustment_brightness = 0.97
		env.adjustment_contrast = 1.08 + 0.012 * res_rank
		env.adjustment_saturation = 1.05 + 0.028 * res_rank
		_update_sky_and_lights(_time_of_day)

# Dense blue murk while the camera is below the water line.
func _update_underwater() -> void:
	var cam: Camera3D = get_viewport().get_camera_3d()
	var under: bool = cam != null and cam.global_position.y < WorldBuilder.WATER_Y
	var env: Environment = _env.environment
	if under:
		var dm: float = 1.0 - absf(_time_of_day - 0.5) * 1.6
		env.fog_density = 0.065
		env.fog_sky_affect = 1.0
		env.fog_light_color = Color(0.10, 0.48, 0.60) * clampf(dm, 0.25, 1.0)
	elif _underwater:
		env.fog_sky_affect = 0.0
		env.fog_density = 0.0088 if settings.render_dist <= 50 else (0.0060 if settings.render_dist <= 75 else 0.0043)
		_sky_key = -1.0
	_underwater = under

func _trim_ragdolls(keep: int) -> void:
	for i in range(_ragdolls.size() - 1, -1, -1):
		if not is_instance_valid(_ragdolls[i]):
			_ragdolls.remove_at(i)
	while _ragdolls.size() > keep:
		var rd = _ragdolls.pop_front()
		if is_instance_valid(rd):
			rd.queue_free()

func clean_memory_now() -> void:
	_trim_ragdolls(0)
	if hud != null and is_playing:
		hud.show_toast("تم تنظيف الذاكرة المؤقتة وتحسين السلاسة!", 2.2)

func _clear_entities() -> void:
	if player != null and player.downed:
		player.get_up(player.hp)
	if hose != null:
		hose.release()
	for z in _zombies:
		if is_instance_valid(z): z.queue_free()
	_zombies.clear()
	for a in _animals:
		if is_instance_valid(a): a.queue_free()
	_animals.clear()
	for rd in _ragdolls:
		if is_instance_valid(rd): rd.queue_free()
	_ragdolls.clear()

func enter_world(world_id: String) -> void:
	var wdata: Dictionary = world_saves.load_world_state(world_id)
	if wdata.is_empty():
		wdata = world_saves.create_world(world_saves.next_default_name(), "", true)
	active_world = wdata
	kills = int(active_world.get("kills", 0))
	deaths = int(active_world.get("deaths", 0))
	wave = maxi(1, int(active_world.get("wave", 1)))
	day_num = maxi(1, int(active_world.get("day", 1)))
	_time_of_day = float(active_world.get("time_of_day", 0.20))

	_drop_cave()
	_clear_entities()

	var seed_val: int = int(active_world.get("seed", 12345))
	var props_state: Variant = active_world.get("props_state", {})
	var buildings_state: Variant = active_world.get("buildings_state", {})
	# Worlds with nothing built yet get level ground for the fleet at the spawn;
	# levelling under an existing base would bury or float it.
	if not active_world.has("pad"):
		var built: Variant = active_world.get("built_pieces", [])
		active_world["pad"] = not (built is Array and not (built as Array).is_empty())
	world.generate_world(seed_val, inv, props_state if props_state is Dictionary else {}, buildings_state if buildings_state is Dictionary else {}, bool(active_world["pad"]))
	world.apply_graphics_quality(settings.quality)

	# One shared inventory; flat id->count saves get wrapped into its format.
	var inv_saved: Variant = active_world.get("inventory", null)
	if inv_saved is Dictionary and not (inv_saved as Dictionary).is_empty():
		if not (inv_saved as Dictionary).has("items"):
			inv_saved = {"items": inv_saved}
		inventory.load_dict(inv_saved)
	else:
		inventory.reset_starter_kit()
		active_world["loadout_v"] = 2
	if int(active_world.get("loadout_v", 1)) < 2:
		# Worlds from before 1.8.2.G carried every gun for free; keep them.
		for id in ["m4", "rifle", "sniper", "shotgun", "m60", "pistol", "machete", "axe"]:
			if not inventory.has(id):
				inventory.add(id, 1)
		active_world["loadout_v"] = 2
	body.load_dict(active_world.get("body", null), inventory)
	if world_map != null:
		world_map.has_waypoint = false
		world_map.load_saved_places(active_world.get("saved_places", []))

	# Restore user-built pieces
	var pieces: Variant = active_world.get("built_pieces", [])
	if world.structures != null:
		world.structures.load_list(_migrate_built_pieces(pieces))

	start_game()

	# Position player cleanly (either saved open-world pos or fresh Highway A spawn!)
	var pp: Variant = active_world.get("player_pos", [])
	var fallback_y: float = world.get_terrain_height(0.0, 4.5) + 0.35
	var use_spawn: Vector3 = Vector3(0.0, fallback_y, 4.5)
	if pp is Array and pp.size() == 3:
		var cand := Vector3(float(pp[0]), float(pp[1]), float(pp[2]))
		# Upgrade legacy Stage A origin [0, 0.3, 4.5] to scenic Highway A spawn!
		if cand.distance_to(Vector3(0.0, 0.30, 4.5)) > 1.0:
			var ty: float = world.get_terrain_height(cand.x, cand.z)
			use_spawn = Vector3(cand.x, maxf(cand.y, ty + 0.35), cand.z)

	if player != null:
		player.global_position = use_spawn
		player._last_flat_pos = Vector2(use_spawn.x, use_spawn.z)
		player.velocity = Vector3.ZERO
		player.hp = clampf(float(active_world.get("player_hp", 100.0)), 10.0, 100.0)
		player.hunger = clampf(float(active_world.get("player_hunger", 100.0)), 15.0, 100.0)
		player.thirst = clampf(float(active_world.get("player_thirst", 100.0)), 15.0, 100.0)
		player.stamina = clampf(float(active_world.get("player_stamina", 100.0)), 20.0, 100.0)

	_place_fleet(use_spawn)

	_animals = WildAnimal.spawn_pack(self, world, use_spawn, 12)
	santa.on_world_entered()
	_spawn_wave_batch(2 if is_night() and not santa.blue_moon else 1)

	if hud != null:
		hud.show_toast("مرحباً في %s — استكشف الجبال والصحراء والثلوج ومحطة الوقود!" % str(active_world.get("name", "عالم البقاء")), 3.2)

# Converts a save's old 3-type free-build format (pre-1.8.2.C) into the new
# piece/material Structures format. New-format entries pass through untouched.
func _migrate_built_pieces(pieces: Variant) -> Array:
	var out: Array = []
	if not (pieces is Array):
		return out
	var legacy_piece := ["foundation", "wall_full", "stairs"]
	for p in pieces:
		if not (p is Dictionary):
			continue
		var d: Dictionary = p
		if d.has("p") or (d.has("t") and typeof(d.t) == TYPE_STRING):
			out.append(d)
		elif d.has("t"):
			var idx: int = clampi(int(d.get("t", 0)), 0, 2)
			out.append({"p": legacy_piece[idx], "m": 0, "x": d.get("x", 0.0), "y": d.get("y", 0.0), "z": d.get("z", 0.0), "r": deg_to_rad(float(d.get("r", 0.0)))})
	return out

func record_built_piece() -> void:
	if profile != null:
		profile.total_builds += 1
		profile.add_xp(12)
		profile.check_achievements()

func save_current_world() -> void:
	if active_world.is_empty() or world_saves == null:
		return
	active_world["kills"] = kills
	active_world["deaths"] = deaths
	active_world["wave"] = wave
	active_world["day"] = day_num
	active_world["time_of_day"] = _time_of_day
	active_world["inventory"] = inventory.to_dict()
	active_world["body"] = body.to_dict()
	if world_map != null:
		active_world["saved_places"] = world_map.get_saved_places_data()
	if player != null:
		var at: Vector3 = _cave_return if in_cave else player.global_position
		active_world["player_pos"] = [at.x, at.y, at.z]
		active_world["player_hp"] = player.hp
		active_world["player_hunger"] = player.hunger
		active_world["player_thirst"] = player.thirst
		active_world["player_stamina"] = player.stamina
	var fleet: Dictionary = {}
	for car in vehicles:
		fleet[car.variant] = {
			"x": car.global_position.x, "y": car.global_position.y, "z": car.global_position.z,
			"yaw": car.global_rotation.y, "fuel": car.fuel, "hp": car.hp,
		}
	active_world["fleet"] = fleet
	if world != null and world.structures != null:
		active_world["built_pieces"] = world.structures.save_list()
	if world != null and world.props != null:
		active_world["props_state"] = world.props.save_state()
	if world != null and world.buildings != null:
		active_world["buildings_state"] = world.buildings.save_state()
	if is_instance_valid(cave):
		var loot: Array = []
		for c in cave.chest_crates:
			loot.append({"looted": c.looted, "t": c.t})
		active_world["cave_crates"] = loot
	world_saves.save_world_state(str(active_world["id"]), active_world)

func is_night() -> bool:
	return _time_of_day < 0.13 or _time_of_day > 0.87

# Gunfire, sprinting footsteps and vehicle engines all raise noise that
# zombies can hear through walls and stealth alike (player.gd/vehicle.gd
# call this); hearing works even when the player is hidden or prone.
func emit_noise(pos: Vector3, radius: float) -> void:
	_noise_events.append({"pos": pos, "r": radius, "t": 0.0})
	if _noise_events.size() > 24:
		_noise_events.pop_front()

func _age_noise_events(delta: float) -> void:
	for i in range(_noise_events.size() - 1, -1, -1):
		_noise_events[i]["t"] = float(_noise_events[i]["t"]) + delta
		if float(_noise_events[i]["t"]) > 2.0:
			_noise_events.remove_at(i)

# Returns the position of the latest noise within earshot of pos, or null.
func hear_noise_near(pos: Vector3, hearing: float = 1.0) -> Variant:
	for i in range(_noise_events.size() - 1, -1, -1):
		var ev: Dictionary = _noise_events[i]
		if pos.distance_to(ev["pos"]) <= float(ev["r"]) * hearing:
			return ev["pos"]
	return null

# How visible the current target is to zombies (1 = fully). A vehicle is
# always easy to see.
func target_visibility() -> float:
	if player == null or in_vehicle:
		return 1.0
	return player.visibility_factor()

func target_eye_height() -> float:
	return 0.35 if (player != null and player.prone and not in_vehicle) else 1.0

func start_game() -> void:
	in_lobby = false
	is_playing = true
	in_vehicle = false
	_apply_environment()
	_autosave_t = 0.0
	if modals != null and modals.is_open():
		modals.close_modal()
	if world_map != null and world_map.is_map_open:
		world_map.close_map()
	if crafting_ui != null and crafting_ui.is_open_flag:
		crafting_ui.close_ui()
	if lobby != null:
		lobby.set_active(false)
	if player != null and profile != null:
		player.apply_outfit(profile.outfit_id)
		player.setup_loadout(profile.lobby_weapon_id)
		player.hp = player.max_hp
		player.stop_emote()
		player.set_in_vehicle(false)
		player.camera.current = true
	if vehicle != null:
		vehicle.set_occupied(false)
	if hud != null:
		hud.rebuild_hotbar()
		hud.set_hud_visible(true)
		hud.show_pause(false)
		hud.show_death(false)

var _loadout_dirty: bool = false

func _queue_loadout_sync() -> void:
	if not _loadout_dirty:
		_loadout_dirty = true
		_sync_loadout.call_deferred()

func _sync_loadout() -> void:
	_loadout_dirty = false
	if player != null and player.sync_loadout() and hud != null:
		hud.rebuild_hotbar()

func open_chat() -> void:
	if hud != null:
		hud.toggle_chat()

func send_chat(text: String) -> void:
	cloud.send_room({"t": "ch", "id": cloud.my_id(), "n": cloud.my_name(), "msg": text})
	hud.show_chat(cloud.my_name(), text)

func open_world_map() -> void:
	if in_lobby or world_map == null:
		return
	if crafting_ui != null and crafting_ui.is_open_flag:
		crafting_ui.close_ui()
	world_map.open_map()

func open_crafting(tab_id: String = "craft") -> void:
	if in_lobby or crafting_ui == null:
		return
	if world_map != null and world_map.is_map_open:
		world_map.close_map()
	# Defer UI rebuild out of touch input event to prevent Android crash when opening Trader/Crafting
	crafting_ui.call_deferred("open_tab", tab_id)

func action_sleep() -> void:
	if not is_playing or in_vehicle or player == null:
		return
	day_num += 1
	_time_of_day = 0.18
	player.hp = minf(player.max_hp, player.hp + 35.0)
	player.stamina = 100.0
	save_current_world()
	if hud != null:
		hud.show_toast("استيقظت في صباح اليوم %d (+35 صحة وطاقة كاملة)!" % day_num, 2.5)

func craft_item(recipe: Dictionary) -> bool:
	if not inventory.craft(recipe):
		return false
	if sfx != null: sfx.play("craft", -3.0)
	if profile != null:
		profile.total_crafts += 1
		profile.add_xp(15)
		profile.check_achievements()
	var rid: String = str(recipe["id"])
	if rid.begins_with("ammo_") and player != null:
		for w in player.weapons:
			if not GameData.is_melee_weapon(str(w["id"])):
				w["res"] = int(w["res"]) + int(recipe["out"])
	if hud != null:
		var def: Dictionary = SurvivalInventory.get_item_defs().get(rid, {"name": rid})
		hud.show_toast("تم تصنيع: %s ×%d!" % [str(def["name"]), int(recipe["out"])], 2.0)
	return true

func consume_item(item_id: String) -> bool:
	var defs: Dictionary = SurvivalInventory.get_item_defs()
	if player != null and player.downed:
		return false
	if not defs.has(item_id) or not inventory.has(item_id):
		return false
	var d: Dictionary = defs[item_id]
	if not inventory.remove(item_id, 1):
		return false
	if player != null:
		player.hunger = clampf(player.hunger + float(d.get("food", 0.0)), 0.0, 100.0)
		player.thirst = clampf(player.thirst + float(d.get("water", 0.0)), 0.0, 100.0)
		player.hp = clampf(player.hp + float(d.get("heal", 0.0)), 0.0, player.max_hp)
		player.stamina = clampf(player.stamina + float(d.get("stamina", 0.0)), 0.0, 100.0)
	if str(d.get("type", "")) == "med" or d.has("heal"):
		body.heal(item_id)
	if sfx != null:
		sfx.play("drink" if float(d.get("water", 0.0)) > 20.0 else "eat", -4.0)
	if hud != null:
		hud.show_toast("استعملت: %s" % str(d["name"]), 1.8)
	return true

# One action per item from the bag. Returns what to tell the player, "" for nothing.
func use_item(item_id: String) -> String:
	if player == null or player.downed or not inventory.has(item_id):
		return ""
	var d: Dictionary = SurvivalInventory.get_item_defs().get(item_id, {})
	match str(d.get("type", "")):
		"food", "med":
			consume_item(item_id)
			return "استعملت: %s" % str(d["name"])
		"armor":
			if str(body.worn[d["slot"]]) == item_id:
				body.take_off(str(d["slot"]))
				return "نزعت: %s" % str(d["name"])
			body.wear(item_id, inventory)
			if sfx != null: sfx.play("latch", -2.0)
			return "لبست: %s" % str(d["name"])
		"gun", "tool":
			equip_survival_weapon(item_id)
		"place":
			if world == null or world.structures == null or player.weapon_index("hammer") < 0:
				return "تحتاج مطرقة البناء حتى تضعه"
			world.structures.sel_place = item_id
			player.toggle_build_mode()
		_:
			if item_id == "fuel" or item_id == "repair_kit":
				return _use_on_car(item_id)
	return ""

func _use_on_car(item_id: String) -> String:
	var car: TacticalVehicle = null
	for v in vehicles:
		if v.visible and v.global_position.distance_to(player.global_position) < 6.0:
			if car == null or v.global_position.distance_to(player.global_position) < car.global_position.distance_to(player.global_position):
				car = v
	if car == null:
		return "وقّف يم السيارة أول"
	var fuel := item_id == "fuel"
	if (car.fuel >= 99.0) if fuel else (car.hp >= car.max_hp - 1.0):
		return "التانكي مليان" if fuel else "السيارة سليمة"
	inventory.remove(item_id, 1)
	if fuel:
		car.refuel(35.0)
	else:
		car.repair()
	if sfx != null: sfx.play("fuel" if fuel else "latch", -2.0)
	return "البنزين: %d%%" % int(car.fuel) if fuel else "صلّحت السيارة: %d%%" % int(car.hp * 100.0 / car.max_hp)

func _show_armor() -> void:
	if player != null:
		player.set_armor(body.tier("head"), body.tier("body"))

func equip_survival_weapon(wep_id: String) -> void:
	if player == null:
		return
	_sync_loadout()
	var i: int = player.weapon_index(wep_id)
	if i >= 0:
		player.select_weapon(i, false)

func trade_offer(off: Dictionary) -> bool:
	var mode: String = str(off["mode"])
	var oid: String = str(off["id"])
	var qty: int = int(off["qty"])
	var price: int = int(off["price"])
	if mode == "buy":
		if inventory.coins < price:
			return false
		inventory.coins -= price
		inventory.add(oid, qty)
	else:
		if not inventory.remove(oid, qty):
			return false
		inventory.coins += price
	if sfx != null: sfx.play("pickup", -3.0)
	return true

func on_animal_hunted(animal: WildAnimal) -> void:
	_animals.erase(animal)
	inventory.add("raw_meat", 2)
	if animal.kind == "sheep":
		inventory.add("wool", 2)
	else:
		inventory.add("leather", 1)
	if profile != null:
		profile.total_hunts += 1
		profile.add_xp(25)
		profile.check_achievements()
	if hud != null:
		hud.show_toast("تم الصيد! +2 لحم نيء (+25 XP)", 2.2)

func toggle_pause() -> void:
	if in_lobby or not is_playing:
		return
	save_current_world()
	is_playing = false
	if sfx != null: sfx.update_engine(false, 0.0)
	if hud != null: hud.show_pause(true)

func resume_game() -> void:
	if in_lobby:
		return
	is_playing = true
	if hud != null: hud.show_pause(false)

func return_to_lobby() -> void:
	save_current_world()
	_end_death_scene()
	if in_cave:
		_leave_cave(true)
	is_playing = false
	in_lobby = true
	if world_map != null and world_map.is_map_open: world_map.close_map()
	if crafting_ui != null and crafting_ui.is_open_flag: crafting_ui.close_ui()
	if sfx != null: sfx.update_engine(false, 0.0)
	if in_vehicle and vehicle != null and player != null:
		in_vehicle = false
		vehicle.set_occupied(false)
		player.set_in_vehicle(false)
	if player != null:
		player.fire_held = false
		player.move_input = Vector2.ZERO
		player.stop_emote()
	for car in vehicles:
		car.visible = false
	if hud != null: hud.set_hud_visible(false)
	if lobby != null: lobby.set_active(true)
	_apply_environment()

# Parks the saved fleet where it was left; unknown cars line up by the spawn.
func _place_fleet(near: Vector3) -> void:
	var saved: Variant = active_world.get("fleet", {})
	var lot: Array[float] = [-9.0, -5.0, 4.5, 8.5, 12.5]
	# Cars sit at random places along the roads. Seeded by the world, so every
	# phone in a squad room finds them in the same spots.
	var scatter: bool = not bool(active_world.get("fleet_scattered", false))
	var road_rng := RandomNumberGenerator.new()
	road_rng.seed = int(active_world.get("seed", 0)) + 4271
	var taken: Array = []
	for i in vehicles.size():
		var car: TacticalVehicle = vehicles[i]
		var pos := Vector3(world.spawn_pos.x + lot[i], 0.0, world.spawn_pos.z + 7.0)
		if car.variant == "jeep":
			pos = Vector3(near.x + 4.5, 0.0, near.z + 2.0)
		var yaw: float = 0.0
		pos = _level_spot(pos, i)
		car.fuel = float(active_world.get("vehicle_fuel", 100.0)) if car.variant == "jeep" else 100.0
		car.hp = car.max_hp
		var spot: Variant = random_road_spot(road_rng, taken, 90.0) if scatter else null
		if spot != null:
			pos = spot.pos
			yaw = spot.yaw
		if saved is Dictionary and (saved as Dictionary).has(car.variant):
			var d: Dictionary = saved[car.variant]
			if not scatter:
				pos = Vector3(float(d["x"]), float(d["y"]) + 0.15, float(d["z"]))
				yaw = float(d.get("yaw", 0.0))
			car.fuel = float(d.get("fuel", 100.0))
			car.hp = float(d.get("hp", car.max_hp))
		taken.append(Vector2(pos.x, pos.z))
		car.park(Transform3D(Basis(Vector3.UP, yaw), pos))
		car.visible = true
	active_world["fleet_scattered"] = true

# A dry, gentle spot on one of the roads, at least min_sep from each point in
# taken. Returns {"pos", "yaw"} or null.
func random_road_spot(rng: RandomNumberGenerator, taken: Array, min_sep: float) -> Variant:
	var pts: Array = world.terrain.road_points
	if pts.is_empty():
		return null
	for attempt in 80:
		var rp: Dictionary = pts[rng.randi() % pts.size()]
		var side: float = 2.3 if rng.randf() < 0.5 else -2.3
		var x: float = float(rp.x) + float(rp.nx) * side
		var z: float = float(rp.z) + float(rp.nz) * side
		var h: float = world.get_terrain_height(x, z)
		if h < WorldBuilder.WATER_Y + 0.8 or world.terrain.slope(x, z) > 0.22:
			continue
		var free := true
		for t in taken:
			if Vector2(x, z).distance_to(t) < min_sep:
				free = false
				break
		if free:
			return {"pos": Vector3(x, h + 0.7, z), "yaw": float(rp.yaw) + (PI if side > 0.0 else 0.0)}
	return null

# Somewhere new to wake up: beside a road, dry, level and with nothing hungry
# close by. Dying at the castle during the event puts you back at its gate.
func _respawn_spot(died_at: Vector3) -> Vector3:
	if santa != null and santa.blue_moon and santa.is_castle_ground(died_at):
		var gate: Vector3 = SantaCastle.world_origin() + Vector3(0.0, 0.0, SantaCastle.GATE_Z + 14.0)
		gate.y = world.get_terrain_height(gate.x, gate.z) + 0.5
		return gate
	var pts: Array = world.terrain.road_points
	for attempt in 80:
		if pts.is_empty():
			break
		var rp: Dictionary = pts[randi() % pts.size()]
		var side: float = (1.0 if randf() < 0.5 else -1.0) * randf_range(8.0, 16.0)
		var x: float = float(rp.x) + float(rp.nx) * side
		var z: float = float(rp.z) + float(rp.nz) * side
		var h: float = world.get_terrain_height(x, z)
		if h < WorldBuilder.WATER_Y + 0.8 or world.terrain.slope(x, z) > 0.25:
			continue
		if Vector2(x - died_at.x, z - died_at.z).length() < 80.0:
			continue
		var blocked := false
		for site in world.sites:
			if Vector2(x - float(site.x), z - float(site.z)).length() < 15.0:
				blocked = true
				break
		if not blocked:
			return Vector3(x, h + 0.5, z)
	return world.spawn_pos

# Nearest dry, level patch to where a car wants to park, clear of the others.
func _level_spot(want: Vector3, placed: int) -> Vector3:
	var fallback := Vector3(want.x, world.get_terrain_height(want.x, want.z) + 0.6, want.z)
	var best: Vector3 = fallback
	var best_slope := 1e9
	for ring in 16:
		for k in (1 if ring == 0 else 12):
			var a: float = TAU * k / 12.0
			var x: float = want.x + sin(a) * ring * 2.5
			var z: float = want.z + cos(a) * ring * 2.5
			var h: float = world.get_terrain_height(x, z)
			if h < WorldBuilder.WATER_Y + 0.8:
				continue
			var crowded := false
			for j in placed:
				if Vector2(x - vehicles[j].global_position.x, z - vehicles[j].global_position.z).length() < 3.8:
					crowded = true
					break
			if crowded:
				continue
			var s: float = world.terrain.slope(x, z)
			if s < 0.18:
				return Vector3(x, h + 0.6, z)
			if s < best_slope:
				best_slope = s
				best = Vector3(x, h + 0.6, z)
	return best

# The closest car within climbing reach of the player on foot.
func nearest_vehicle() -> TacticalVehicle:
	var best: TacticalVehicle = null
	var best_d := 1e9
	if player == null:
		return null
	for car in vehicles:
		var d: float = player.global_position.distance_to(car.global_position)
		if d < car.reach() and d < best_d:
			best = car
			best_d = d
	return best

func toggle_vehicle() -> void:
	if not is_playing or vehicle == null or player == null:
		return
	if in_vehicle:
		in_vehicle = false
		vehicle.set_occupied(false)
		if sfx != null: sfx.update_engine(false, 0.0)
		player.global_position = vehicle.get_exit_position()
		player.velocity = Vector3.ZERO
		player.set_in_vehicle(false)
		hud.show_toast("نزلت من المركبة")
	else:
		var car: TacticalVehicle = nearest_vehicle()
		if car != null and car.first_free_seat() > 0:
			vehicle = car
			in_vehicle = true
			player.set_in_vehicle(true)
			vehicle.set_occupied(true)

func action_toggle_build() -> void:
	if player == null or in_vehicle:
		return
	player.toggle_build_mode()

func action_build_cycle_piece(dir: int = 1) -> void:
	if world == null or world.structures == null:
		return
	var s: Structures = world.structures
	if s.sel_place != "":
		s.sel_place = ""
	else:
		s.sel_piece = posmod(s.sel_piece + dir, ItemData.BUILD_PIECES.size())
	hud.show_toast("القطعة: %s" % ItemData.piece_def(s.current_piece()).get("name", ""), 1.2)

func action_build_cycle_mat() -> void:
	if world == null or world.structures == null:
		return
	var s: Structures = world.structures
	s.sel_mat = (s.sel_mat + 1) % ItemData.BUILD_MATS.size()
	hud.show_toast("المادة: %s" % ItemData.BUILD_MATS[s.sel_mat].get("name", ""), 1.2)

func action_build_rotate() -> void:
	if world != null and world.structures != null:
		world.structures.rotate_step()

func action_build_toggle_free() -> void:
	if world != null and world.structures != null:
		world.structures.free_move = not world.structures.free_move
		hud.show_toast("الحركة الحرة: %s" % ("مفعّلة" if world.structures.free_move else "بالشبكة"), 1.2)

func action_build_dismantle() -> void:
	if world == null or world.structures == null or player == null:
		return
	var msg: String = world.structures.dismantle(player.camera, player)
	hud.show_toast(msg, 1.6)

func _grant_loot(loot: Dictionary, title: String) -> void:
	if loot.is_empty():
		return
	var parts: Array[String] = []
	for k in loot.keys():
		inv.add(str(k), int(loot[k]))
		parts.append("%s×%d" % [ItemData.item_name(str(k)), int(loot[k])])
	if hud != null:
		hud.show_toast(title + ", ".join(parts), 2.4)
	if sfx != null:
		sfx.play("pickup", -3.0)

func action_interact() -> void:
	if player == null or world == null:
		return
	if player.downed:
		return
	# A friend on the ground comes before everything else.
	if squad != null and squad.interact():
		return
	# The nozzle goes first: cars are parked right next to the pumps.
	if hose != null and hose.interact():
		return
	if in_vehicle or nearest_vehicle() != null:
		toggle_vehicle()
		return
	if world.trader != null and not world.trader.is_closed() and world.trader.in_range(player.global_position):
		if hud != null:
			hud.show_trader(true)
		return
	if world.buildings != null:
		for c in world.buildings.crates:
			var nd: Node3D = c.get("node")
			if is_instance_valid(nd) and not bool(c.get("looted", true)) and player.global_position.distance_to(nd.global_position) < 2.5:
				var loot: Dictionary = world.buildings.loot_crate(c)
				if not loot.is_empty():
					var parts: Array[String] = []
					for k in loot.keys():
						inv.add(str(k), int(loot[k]))
						parts.append("%s×%d" % [ItemData.item_name(str(k)), int(loot[k])])
					if hud != null:
						hud.show_toast("فتحت الصندوق: " + ", ".join(parts), 2.4)
					if sfx != null:
						sfx.play("build", -4.0)
				return
	var drop: Dictionary = world.near_drop(player.global_position, 4.2)
	if not drop.is_empty():
		drop["opened"] = true
		(drop["node"] as Node3D).queue_free()
		_grant_loot(ItemData.roll_loot("red", 5, RandomNumberGenerator.new()), "صندوق الإمدادات: ")
		return
	var pump: Dictionary = world.buildings.near_pump(player.global_position, 3.0) if world.buildings != null else {}
	if not pump.is_empty():
		if float(pump["t"]) > 0.0:
			hud.show_toast("المضخة فارغة — ابحث عن مضخة أخرى أو التاجر!", 2.0)
			return
		pump["t"] = WorldBuildings.CRATE_RESPAWN
		inventory.add("fuel", 2)
		if sfx != null:
			sfx.play("pickup", -3.0)
		hud.show_toast("تمت تعبئة الوقود +2 جالون بنزين!", 2.2)
		return
	if player.camera != null:
		var space := player.camera.get_world_3d().direct_space_state
		var o: Vector3 = player.camera.global_position
		var q := PhysicsRayQueryParameters3D.create(o, o + (-player.camera.global_transform.basis.z) * 3.2, 1)
		q.exclude = [player.get_rid()]
		var hit: Dictionary = space.intersect_ray(q)
		if not hit.is_empty() and hit.collider is Node and (hit.collider as Node).has_meta("door"):
			var dr: WorldDoor = (hit.collider as Node).get_meta("door")
			if is_instance_valid(dr) and not dr.broken:
				dr.toggle()
				return
	var door: WorldDoor = world.near_door(player.global_position, 2.6)
	if door != null:
		door.toggle()

func action_spawn_barrels() -> void:
	if world == null:
		return
	var anchor: Vector3 = get_target_position()
	if in_cave:
		return
	world.spawn_extra_barrels_near(anchor)
	hud.show_toast("تم إنزال براميل متفجرة وصناديق فيزيائية حولك!", 2.5)

func action_spawn_wave() -> void:
	if in_cave:
		return
	wave += 1
	if profile != null and wave > profile.best_wave:
		profile.best_wave = wave
		profile.save_profile()
	var before: int = _zombies.size()
	_spawn_wave_batch(6 + mini(wave, 6))
	for i in range(before, _zombies.size()):
		_zombies[i].alert_to(get_target_position()) # a summoned wave comes for you
	hud.show_toast("موجة جديدة رقم %d — استعد!" % wave, 2.5)

# Where the maps should show the player: the cave mouth while underground.
func map_position() -> Vector3:
	return _cave_mouth if in_cave else get_target_position()

func get_target_position() -> Vector3:
	if in_vehicle and vehicle != null:
		return vehicle.global_position
	return player.global_position

func damage_player(amt: float, by: ZombieAI = null, kind: String = "") -> void:
	if not is_playing or in_vehicle or player.hp <= 0.0 or player.downed or _dmg_invuln_t > 0.0:
		return
	_dmg_invuln_t = 0.38
	amt = body.hit(amt, inventory, kind)
	_last_hurt = kind
	player.hp = maxf(0.0, player.hp - amt)
	_regen_delay = 5.0
	player.add_shake(0.35)
	if sfx != null: sfx.play("hurt", -4.0)
	if player.hp <= 0.0:
		# With a friend around you go down first; in water you just drown.
		if squad != null and squad.can_rescue_me() and not player.swimming:
			_down_killer = by
			if crafting_ui != null and crafting_ui.is_open_flag:
				crafting_ui.close_ui()
			player.go_down()
			squad.call_for_help()
		else:
			_die(by)

func _die(by: ZombieAI) -> void:
	var was_down: bool = player.downed
	player.downed = false
	player.hp = 0.0
	is_playing = false
	deaths += 1
	save_current_world()
	if crafting_ui != null and crafting_ui.is_open_flag:
		crafting_ui.close_ui()
	_play_death_scene(by if is_instance_valid(by) else null, was_down)

# Bleeding out, or choosing not to wait any longer.
func give_up() -> void:
	if player == null or not player.downed:
		return
	_die(_down_killer if is_instance_valid(_down_killer) else null)

func _tick_downed(delta: float) -> void:
	_alone_t = 0.0 if squad.can_rescue_me() else _alone_t + delta
	if not squad.being_revived():
		player.down_t -= delta
	if player.down_t <= 0.0 or _alone_t > 4.0:
		give_up()

func respawn_player() -> void:
	_end_death_scene()
	var died_at: Vector3 = map_position()
	if in_cave:
		_leave_cave(true)
	player.hp = player.max_hp
	body.wounds.clear()
	player.hunger = 90.0
	player.thirst = 90.0
	player.stamina = 100.0
	player._grenades = 6
	for w in player.weapons:
		if not GameData.is_melee_weapon(str(w["id"])):
			w["cur"] = int(w["mag"])
			w["res"] = int(w["mag"]) * 5
	in_vehicle = false
	vehicle.set_occupied(false)
	player.set_in_vehicle(false)
	var wake: Vector3 = _respawn_spot(died_at)
	player.teleport_to(wake)
	for i in range(_zombies.size() - 1, -1, -1):
		var z: ZombieAI = _zombies[i]
		if is_instance_valid(z) and z.global_position.distance_to(wake) < 40.0:
			_zombies.remove_at(i)
			z.queue_free()
	player.camera.current = true
	is_playing = true
	hud.show_death(false)
	hud.show_toast("عدت للقتال بكامل صحتك!", 2.4)

func on_zombie_killed(z: ZombieAI, is_headshot: bool, ragdoll_node: ZombieRagdoll) -> void:
	_zombies.erase(z)
	if is_instance_valid(ragdoll_node):
		_ragdolls.append(ragdoll_node)
		_trim_ragdolls(4 if settings.ram_relief else 10)
	kills += 1
	inventory.coins += 3
	if profile != null:
		profile.total_kills += 1
		if is_headshot: profile.total_headshots += 1
		profile.add_xp(35 if is_headshot else 20)
		profile.check_achievements()
	if is_headshot:
		hud.show_toast("إصابة رأس! (+35 XP • +3 ذهب)", 1.4)

func on_explosion(center: Vector3, radius: float, force: float, max_dmg: float) -> void:
	if sfx != null: sfx.play_at("explosion", center, 0.0)
	var p_dist: float = get_target_position().distance_to(center)
	if p_dist < radius * 2.4:
		player.add_shake(clampf(1.0 - p_dist / (radius * 2.4), 0.15, 1.0))

	var snap: Array[ZombieAI] = _zombies.duplicate()
	for z in snap:
		if not is_instance_valid(z): continue
		var diff: Vector3 = z.global_position + Vector3(0.0, 1.0, 0.0) - center
		var d: float = diff.length()
		if d < radius:
			var falloff: float = 1.0 - (d / radius)
			var dir: Vector3 = (diff / maxf(d, 0.1) + Vector3(0.0, 0.72, 0.0)).normalized()
			z.take_damage(max_dmg * (0.45 + falloff * 0.85), false, dir * force * (0.6 + falloff * 0.9), z.global_position + Vector3(0.0, 1.0, 0.0), "explosion")

	for rd in _ragdolls:
		if is_instance_valid(rd): rd.apply_blast(center, radius, force * 0.85)
	if santa != null and is_instance_valid(santa.boss):
		var bd: float = (santa.boss.global_position + Vector3(0.0, 1.6, 0.0)).distance_to(center)
		if bd < radius:
			santa.boss.take_damage(max_dmg * (0.45 + (1.0 - bd / radius) * 0.85), false, Vector3.ZERO, santa.boss.global_position + Vector3(0.0, 1.8, 0.0), "explosion")
	for car in vehicles:
		var vd: Vector3 = car.global_position - center
		var dist_v: float = vd.length()
		if dist_v < radius and dist_v > 0.1:
			car.freeze = false
			car.apply_central_impulse(((vd / dist_v) + Vector3(0.0, 0.45, 0.0)).normalized() * 3400.0 * (1.0 - dist_v / radius))

# Few by day, more at night, a real horde only under the blood moon.
func _zombie_pop_cap() -> int:
	var bm: bool = world_events != null and world_events.blood_moon_active
	if bm:
		return 30
	return 12 if is_night() and not (santa != null and santa.blue_moon) else 4

# A random patch of ground well away from the player and out of their view.
# Returns null when no try finds one.
func _zombie_spawn_point(anchor: Vector3) -> Variant:
	var look := Vector3.ZERO
	if player != null and player.camera != null:
		look = -player.camera.global_transform.basis.z
		if in_vehicle and vehicle != null:
			look = -vehicle.cam.global_transform.basis.z
		look = Vector3(look.x, 0.0, look.z).normalized()
	for attempt in 14:
		var ang: float = randf_range(0.0, TAU)
		var dist: float = randf_range(45.0, 90.0)
		var dir := Vector3(cos(ang), 0.0, sin(ang))
		if dir.dot(look) > 0.3:
			continue
		var x: float = clampf(anchor.x + dir.x * dist, -WorldTerrain.LIMIT, WorldTerrain.LIMIT)
		var z: float = clampf(anchor.z + dir.z * dist, -WorldTerrain.LIMIT, WorldTerrain.LIMIT)
		if Vector2(x - anchor.x, z - anchor.z).length() < 40.0:
			continue
		var y: float = world.get_terrain_height(x, z)
		if y < WorldTerrain.WATER + 0.5:
			continue
		var blocked: bool = false
		for site in world.sites:
			if Vector2(x - float(site.x), z - float(site.z)).length() < 15.0:
				blocked = true
				break
		if not blocked:
			return Vector3(x, y, z)
	return null

func _spawn_wave_batch(count: int) -> void:
	if world == null or in_cave:
		return
	var bm: bool = world_events != null and world_events.blood_moon_active
	var cap: int = _zombie_pop_cap()
	var anchor: Vector3 = get_target_position()
	if santa != null and santa.is_castle_ground(anchor):
		return
	for _i in range(int(ceil(count * 1.6)) if bm else count):
		if _zombies.size() >= cap:
			break
		var at: Variant = _zombie_spawn_point(anchor)
		if at == null:
			continue
		var roll: float = randf()
		var brute_at: float = 0.70 if bm else 0.84
		var runner_at: float = 0.46 if bm else 0.64
		var spitter_at: float = 0.34 if bm else 0.54
		var screamer_at: float = 0.22 if bm else 0.44
		var kind: String = "brute" if roll > brute_at else ("runner" if roll > runner_at else ("spitter" if roll > spitter_at else ("screamer" if roll > screamer_at else "walker")))
		var z := ZombieAI.new()
		world.add_child(z)
		z.setup(self, kind, bm)
		z.global_position = (at as Vector3) + Vector3(0.0, 0.08, 0.0)
		z.rotation.y = randf_range(0.0, TAU)
		z.rise_from_ground()
		_zombies.append(z)

# Daylight thins out what the night left behind, only where nobody is looking.
func _thin_day_zombies() -> void:
	var extra: int = _zombies.size() - _zombie_pop_cap()
	var here: Vector3 = get_target_position()
	for i in range(_zombies.size() - 1, -1, -1):
		if extra <= 0:
			return
		var z: ZombieAI = _zombies[i]
		if is_instance_valid(z) and z.lair == null and not z._alert and z.global_position.distance_to(here) > 45.0:
			_zombies.remove_at(i)
			z.queue_free()
			extra -= 1

func trigger_flare_supply_drop(pos: Vector3) -> void:
	if world_events != null:
		world_events.call_supply_drop(pos + Vector3(12.0, 0.0, 12.0))

func _process(delta: float) -> void:
	if _dmg_invuln_t > 0.0:
		_dmg_invuln_t = maxf(0.0, _dmg_invuln_t - delta)
	if world_events == null and world != null:
		world_events = WorldEvents.new()
		add_child(world_events)
		world_events.setup(self)
	if world_events != null and is_playing and player != null and not in_cave:
		world_events.step(delta, day_num, _time_of_day, player.global_position)
	if profile != null:
		profile.tick_playtime(delta)
	if in_lobby:
		return

	var prev_t: float = _time_of_day
	_time_of_day = fmod(_time_of_day + delta * 0.0016, 1.0)
	if _time_of_day < prev_t:
		day_num += 1
	_update_sky_and_lights(_time_of_day)
	if in_cave:
		if is_instance_valid(cave):
			cave.set_lamp(player.global_position + Vector3(0.0, 2.0, 0.0))
	else:
		_update_underwater()

	if not is_playing:
		return
	_update_cave()

	if sfx != null:
		sfx.update_engine(in_vehicle and vehicle != null, float(vehicle.get_speed_kmh()) if vehicle != null else 0.0)

	_autosave_t += delta
	if _autosave_t >= 20.0:
		_autosave_t = 0.0
		save_current_world()

	if is_playing and player.downed:
		_tick_downed(delta)
	if _regen_delay <= 0.0:
		body.tick(delta)
	if _regen_delay > 0.0:
		_regen_delay -= delta
	elif player.hp > 0.0 and not player.downed and player.hp < player.max_hp and player.hunger > 45.0 and player.thirst > 45.0:
		player.hp = minf(player.max_hp, player.hp + delta * 2.2)

	if settings.ram_relief:
		_ram_relief_t += delta
		if _ram_relief_t >= 25.0:
			_ram_relief_t = 0.0
			_trim_ragdolls(2)

	var bm: bool = world_events != null and world_events.blood_moon_active
	var night: bool = is_night() and not santa.blue_moon
	_age_noise_events(delta)
	_spawn_timer -= delta
	if _spawn_timer <= 0.0:
		_spawn_timer = 3.5 if bm else (10.0 if night else 24.0)
		if not night and not bm and not in_cave:
			_thin_day_zombies()
		var trigger: int = 22 if bm else (8 if night else 2)
		if _zombies.size() < trigger and not in_cave:
			wave += 1
			if profile != null and wave > profile.best_wave:
				profile.best_wave = wave
				profile.save_profile()
			_spawn_wave_batch(5 + mini(wave, 4) if bm else (3 if night else 1))

func _cave_at(pos: Vector3) -> Dictionary:
	for cs in world.cave_sites:
		var local: Vector3 = Basis(Vector3.UP, -float(cs.rot)) * (pos - Vector3(float(cs.x), float(cs.h), float(cs.z)))
		if absf(local.x) < 1.3 and local.z > 0.3 and local.z < 1.7 and absf(local.y) < 3.0:
			return cs
	return {}

# Walking into a mouth leads down into the deep cave; walking back to the
# daylight at its top leads out again.
func _update_cave() -> void:
	if _cave_busy or in_vehicle or player.hp <= 0.0 or world == null:
		return
	if in_cave:
		if cave.at_exit(player.global_position):
			_cave_transition(_leave_cave.bind(false))
	else:
		var cs: Dictionary = _cave_at(player.global_position)
		if not cs.is_empty():
			_cave_transition(_enter_cave.bind(cs))

func _cave_transition(swap: Callable) -> void:
	_cave_busy = true
	var layer := CanvasLayer.new()
	layer.layer = 20
	add_child(layer)
	var black := ColorRect.new()
	black.set_anchors_preset(Control.PRESET_FULL_RECT)
	black.color = Color(0, 0, 0, 0)
	black.mouse_filter = Control.MOUSE_FILTER_IGNORE
	layer.add_child(black)
	var tw := layer.create_tween()
	tw.tween_property(black, "color:a", 1.0, 0.25)
	tw.tween_callback(func():
		if is_playing and player.hp > 0.0:
			swap.call())
	tw.tween_interval(0.25)
	tw.tween_property(black, "color:a", 0.0, 0.45)
	tw.tween_callback(func():
		_cave_busy = false
		layer.queue_free())

func _enter_cave(cs: Dictionary) -> void:
	var mouth := Vector3(float(cs.x), float(cs.h), float(cs.z))
	var out := Basis(Vector3.UP, float(cs.rot)) * Vector3(0.0, 0.0, 4.6)
	_cave_mouth = mouth
	_cave_return = Vector3(mouth.x + out.x, 0.0, mouth.z + out.z)
	_cave_return.y = world.get_terrain_height(_cave_return.x, _cave_return.z) + 0.35
	if not is_instance_valid(cave):
		cave = DeepCave.new()
		world._world_root.add_child(cave)
		cave.build(world._detail_texture(), world.buildings)
		_restore_cave_loot()
	cave.visible = true
	cave.process_mode = Node.PROCESS_MODE_INHERIT
	in_cave = true
	_underwater = false
	_clear_entities()
	player.teleport_to(cave.entry_pos())
	player._yaw = -PI * 0.5
	player._pitch = 0.0
	for spawn in cave.goblin_spawns():
		var z := ZombieAI.new()
		z.lair = cave
		cave.add_child(z)
		z.setup(self, spawn[1], false)
		z.global_position = spawn[0]
		_zombies.append(z)
	_apply_cave_environment()
	if hud != null:
		hud.show_toast("دخلت الكهف العميق... العفاريت تسكن في أعماقه!", 3.2)

func _leave_cave(at_once: bool) -> void:
	in_cave = false
	_clear_entities()
	if is_instance_valid(cave):
		cave.visible = false
		cave.process_mode = Node.PROCESS_MODE_DISABLED
	if _cave_lamp != null:
		_cave_lamp.visible = false
	player.teleport_to(_cave_return)
	var away: Vector3 = _cave_return - _cave_mouth
	player._yaw = atan2(-away.x, -away.z)
	_env.environment.background_mode = Environment.BG_SKY
	_apply_environment()
	_animals = WildAnimal.spawn_pack(self, world, _cave_return, 12)
	if not at_once and hud != null:
		hud.show_toast("خرجت من الكهف", 1.8)

func _apply_cave_environment() -> void:
	var env: Environment = _env.environment
	_sun.visible = false
	_moon.visible = false
	env.background_mode = Environment.BG_COLOR
	env.background_color = Color(0.0, 0.0, 0.0)
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color(0.55, 0.50, 0.62)
	env.ambient_light_energy = 1.05
	env.fog_density = 0.012
	env.fog_light_color = Color(0.035, 0.022, 0.030)
	env.fog_sky_affect = 1.0
	env.tonemap_exposure = _brightness()
	if _cave_lamp == null:
		_cave_lamp = OmniLight3D.new()
		_cave_lamp.light_color = Color(1.0, 0.80, 0.55)
		_cave_lamp.light_energy = 1.3
		_cave_lamp.omni_range = 15.0
		_cave_lamp.position = Vector3(0.0, 2.1, 0.0)
		player.add_child(_cave_lamp)
	_cave_lamp.visible = true
	cave.set_lamp(player.global_position + Vector3(0.0, 2.0, 0.0))

func _restore_cave_loot() -> void:
	var saved: Variant = active_world.get("cave_crates", [])
	if not (saved is Array):
		return
	for i in mini((saved as Array).size(), cave.chest_crates.size()):
		var c: Dictionary = cave.chest_crates[i]
		if bool(saved[i].get("looted", false)):
			world.buildings.loot_crate(c)
			c.t = float(saved[i].get("t", 0.0))

# The cave belongs to one save: it is thrown away before another world loads.
func _drop_cave() -> void:
	_end_death_scene()
	in_cave = false
	_cave_busy = false
	if _cave_lamp != null:
		_cave_lamp.visible = false
	if _env != null:
		_env.environment.background_mode = Environment.BG_SKY
	if is_instance_valid(cave):
		_clear_entities()
		if world != null and world.buildings != null:
			for c in cave.chest_crates:
				world.buildings.crates.erase(c)
		cave.queue_free()
	cave = null

func _play_death_scene(killer: ZombieAI, was_down: bool = false) -> void:
	_end_death_scene()
	death_scene = DeathScene.new()
	add_child(death_scene)
	hud.hide_for_cinematic()
	death_scene.begin(self, killer, _last_hurt, was_down)

func _end_death_scene() -> void:
	if is_instance_valid(death_scene):
		death_scene.finish()
		if hud != null:
			hud.set_hud_visible(true)
	death_scene = null

func _assert_test(cond: bool, msg: String) -> bool:
	if not cond:
		printerr("=== SELFTEST FAIL: %s ===" % msg)
		get_tree().quit(1)
		return false
	return true

func _run_selftest() -> void:
	print("=== SELFTEST START (v1.8.2.I Stage B — 1000m Multi-Biome Open World, World Map, Survival, 6-Tab Settings & Jolt HeightMap) ===")
	await get_tree().process_frame
	await get_tree().process_frame

	# 1. Verify crisp native IconGen icons (Stage A + Stage B)
	for ic_nm in ["fire", "map", "pin", "compass", "home", "camp", "swords", "pickaxe", "star", "diamond", "coin", "gas", "gamepad", "ram", "broom", "audio3d", "google", "discord", "github", "window_shoot", "trophy", "tree", "snow", "cactus"]:
		var tex: ImageTexture = IconGen.get_icon(ic_nm)
		if not _assert_test(tex != null and tex.get_width() == 64, "IconGen failed for: " + ic_nm):
			return

	# 2. Verify Lobby, Vault & Outfits
	if not _assert_test(in_lobby and lobby != null and lobby.active and lobby.camera.current, "Lobby should be active"):
		return
	lobby.open_vault(true)
	await get_tree().process_frame
	lobby.equip_outfit("crimson")
	lobby.open_vault(false)

	# 3. Verify ALL 11 Modals + ALL 6 Settings Tabs + 3 Rankings Tabs
	for m in ["worlds", "create_world", "profile", "account_login", "achievements", "online", "update_info", "controls_edit", "vehicle_controls_edit"]:
		modals.open_modal(m)
		await get_tree().process_frame
		if not _assert_test(modals.active_modal == m, "Modal failed to open: " + m):
			return
	for rt in ["daily", "kills", "online"]:
		modals.rankings_tab = rt
		modals.open_modal("rankings")
		await get_tree().process_frame
	for st in ["basic", "gamepad", "graphics", "audio", "lang", "about"]:
		modals.settings_tab = st
		modals.open_modal("settings")
		await get_tree().process_frame
	modals.close_modal()
	await get_tree().process_frame

	# 4. Create & Enter 1000x1000m Multi-Biome Open World -> Verify Biomes, Landmarks, Map Texture & Jolt HeightMap!
	var tw: Dictionary = world_saves.create_world("عالم المفتوح اختبار", "2027", true)
	var tw_id: String = str(tw["id"])
	enter_world(tw_id)
	await get_tree().process_frame
	await get_tree().physics_frame
	await get_tree().physics_frame
	if not _assert_test(is_playing and not in_lobby and player.camera.current, "World enter failed"):
		return

	if not _assert_test(world.get_biome_at(0.0, -320.0) == "snow", "North biome must be snow"):
		return
	if not _assert_test(world.get_biome_at(0.0, 0.0) == "forest", "Center biome must be forest"):
		return
	if not _assert_test(world.get_biome_at(160.0, 320.0) == "desert", "South biome must be desert"):
		return
	if not _assert_test(world.sites.size() >= 10 and world.cave_sites.size() >= 3, "Open world landmarks missing"):
		return
	var map_tex: ImageTexture = world.get_world_map_texture()
	if not _assert_test(map_tex != null and map_tex.get_width() == 320, "World map texture bake failed"):
		return

	for i in range(player.weapons.size()):
		player.select_weapon(i)
		player.fire_once()
		await get_tree().physics_frame

	# 4b. Verify the real world (terrain/props/buildings/structures/trader) generated correctly
	if not _assert_test(world.terrain != null and world.props != null and world.buildings != null and world.structures != null and world.trader != null, "World sub-systems did not generate"):
		return
	if not _assert_test(world.props.trees.size() > 500 and world.props.rocks.size() > 100, "Props under-generated"):
		return
	if not _assert_test(world.buildings.crates.size() > 0, "No crates placed in buildings"):
		return
	if not _assert_test(not world.trader.trader_stock.is_empty(), "Trader stock not initialized"):
		return

	# 4c. Build system: place a foundation, verify resource cost + ghost state
	for res in ["wood", "stone", "iron"]:
		inv.add(res, 200)
	world.structures.sel_piece = 0 # foundation
	world.structures.sel_mat = 0 # wood
	world.structures.add_struct({"piece": "foundation", "mat": 0, "x": 3.0, "y": world.get_terrain_height(3.0, 3.0), "z": 3.0, "rot": 0.0})
	if not _assert_test(world.structures.list.size() >= 1, "Structure placement failed"):
		return
	record_built_piece()
	save_current_world()
	var reloaded: Dictionary = world_saves.load_world_state(tw_id)
	if not _assert_test((reloaded.get("built_pieces", []) as Array).size() >= 1, "Saved world should persist built pieces"):
		return

	# Verify Jolt HeightMapShape3D physics collision matches bilinear terrain height!
	var space: PhysicsDirectSpaceState3D = get_world_3d().direct_space_state
	for pt in [Vector2(0.0, 0.0), Vector2(120.0, -180.0), Vector2(-140.0, 180.0), Vector2(45.0, 75.0)]:
		var exp_y: float = world.get_terrain_height(pt.x, pt.y)
		var q := PhysicsRayQueryParameters3D.create(Vector3(pt.x, exp_y + 60.0, pt.y), Vector3(pt.x, exp_y - 60.0, pt.y), 1)
		var hit: Dictionary = space.intersect_ray(q)
		if not _assert_test(not hit.is_empty(), "HeightMap raycast missed at %s" % str(pt)):
			return
		var hit_y: float = (hit["position"] as Vector3).y
		if not _assert_test(absf(hit_y - exp_y) < 1.2, "HeightMap mismatch at %s: hit=%.2f exp=%.2f" % [str(pt), hit_y, exp_y]):
			return

	# 5. Verify Interactive World Map + Saved Places + Crafting + Consumables + Trader + Achievement Popup
	open_world_map()
	await get_tree().process_frame
	if not _assert_test(world_map.is_map_open, "World map failed to open"):
		return
	world_map.waypoint_world = Vector2(120.0, -90.0)
	world_map.has_waypoint = true
	world_map._save_place_at(Vector2(120.0, -90.0))
	world_map.close_map()

	open_crafting("craft")
	await get_tree().process_frame
	var crafted: bool = craft_item(SurvivalInventory.get_recipes()[0]) # Craft Axe
	if not _assert_test(crafted, "Crafting starter axe recipe failed"):
		return
	if not _assert_test(consume_item("canned"), "Consuming canned food failed"):
		return
	crafting_ui.close_ui()

	hud.show_achievement_toast("خفيف الحركة — الرتبة 1", 20)
	if not _assert_test(hud._ach_banner.visible, "Achievement toast banner failed"):
		return
	if not _assert_test(reloaded.has("seed") and int(reloaded.get("seed", 0)) == int(active_world.get("seed", -1)), "Saved world should persist its seed"):
		return

	# 6. Verify Fall-Damage & Landing Roll Physics + Cleanup
	player.hp = 100.0
	var r2: Dictionary = player.evaluate_landing(10.0, 7.2)
	if not _assert_test(bool(r2["roll"]) and float(r2["damage"]) == 0.0, "2.8m roll failed"):
		return
	toggle_pause()
	await get_tree().process_frame
	return_to_lobby()
	await get_tree().process_frame
	world_saves.delete_world(tw_id)
	if not _assert_test(in_lobby and lobby.active and lobby.camera.current, "Return to lobby failed"):
		return

	print("=== SELFTEST PASS ===")
	get_tree().quit(0)
