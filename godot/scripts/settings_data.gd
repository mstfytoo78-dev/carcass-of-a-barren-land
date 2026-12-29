extends RefCounted
class_name GameSettings

# Full 6-Tab Settings + Foot & Vehicle Custom HUD Layout Persistence (user://settings.cfg)
# 100% Parity with Screenshots 1–10:
# - Basic: Foot & Vehicle Layout Customizers, Sensitivity, FOV, Vehicle Cam Distance, Touch Toggle, Update Notifications
# - Keyboard & Gamepad: Live controller detection, Xbox/PS glyphs, Gamepad sens, Deadzone, Key rebinding
# - Graphics: Render Engine (Standard / Ultra-Smooth BETA), RAM Relief + Cleaner, FPS Cap, Render Distance,
#   Resolution (480p-4K + live pixels), Quality (Low..Ultra), 5-Level Shadows, HDR
# - Audio: Master / SFX / Music / Ambient / Vehicles & Engine + 3D Spatial Audio Toggle
# - Languages (8) & About

const SAVE_PATH: String = "user://settings.cfg"

var lang: String = "ar"

# Graphics
var ram_relief: bool = true
var fps_cap: int = 60 # 30, 45, 60, 120, 144, 165, 0 (MAX)
var render_dist: int = 75 # 50 | 75 | 100
var resolution: String = "720p" # "480p" | "720p" | "1080p" | "1440p" | "4k"
var quality: String = "medium" # "low" | "medium" | "high" | "ultra"
var brightness: float = 1.0 # exposure multiplier for lobby and world
var hdr: bool = true

# Audio
var master_vol: float = 0.90
var sfx_vol: float = 0.95
var music_vol: float = 0.55
var ambient_vol: float = 0.85
var vehicle_vol: float = 1.00
var audio_3d: bool = true

# Basic Controls
var look_sens: float = 1.45 # 0.3..3.0 (displayed as 30%..300%)
var fov: float = 72.0
var vehicle_cam_dist: float = 7.8 # 4.5..12.0m
var touch_controls: bool = true
var update_notifications: bool = true
var auto_sprint: bool = true

# Keyboard & Gamepad (Tab 2)
var gamepad_glyphs: String = "auto" # "auto" | "xbox" | "ps"
var gamepad_sens: float = 1.80 # 0.5..3.0 (180%)
var gamepad_deadzone: float = 0.15 # 0.05..0.35 (15%)
var keybinds: Dictionary = {}

# Foot & Vehicle Custom HUD Layouts (x, y, s=scale, a=opacity)
var btn_layout: Dictionary = {}
var veh_layout: Dictionary = {}

static func default_keybinds() -> Dictionary:
	return {
		"move_fwd":   KEY_W,
		"move_back":  KEY_S,
		"move_left":  KEY_A,
		"move_right": KEY_D,
		"jump":       KEY_SPACE,
		"crouch":     KEY_C,
		"prone":      KEY_Z,
		"sprint":     KEY_SHIFT,
		"reload":     KEY_R,
		"interact":   KEY_E,
		"craft":      KEY_TAB,
		"map":        KEY_M,
		"flashlight": KEY_F,
		"view":       KEY_V,
		"build":      KEY_B,
		"grenade":    KEY_G,
		"emote":      KEY_H,
	}

static func keybind_labels() -> Dictionary:
	return {
		"move_fwd":   "التحرك للأمام",
		"move_back":  "التحرك للخلف",
		"move_left":  "التحرك يساراً",
		"move_right": "التحرك يميناً",
		"jump":       "القفز",
		"crouch":     "الانحناء",
		"prone":      "الانبطاح",
		"sprint":     "الجري السريع",
		"reload":     "تلقيم السلاح",
		"interact":   "التفاعل / المركبة",
		"craft":      "الصناعة والحقيبة",
		"map":        "خريطة العالم",
		"flashlight": "المصباح اليدوي",
		"view":       "تبديل المنظور",
		"build":      "وضع البناء",
		"grenade":    "رمي قنبلة",
		"emote":      "الرقصات",
	}

static func default_btn_layout() -> Dictionary:
	return {
		"fire":         {"x": 0.23, "y": 0.18, "s": 1.15, "a": 0.90},
		"scope":        {"x": 0.68, "y": 0.27, "s": 1.00, "a": 0.85},
		"jump":         {"x": 0.78, "y": 0.84, "s": 1.00, "a": 0.88},
		"crouch":       {"x": 0.66, "y": 0.56, "s": 0.95, "a": 0.86},
		"reload":       {"x": 0.86, "y": 0.54, "s": 0.95, "a": 0.88},
		"grenade":      {"x": 0.88, "y": 0.72, "s": 0.90, "a": 0.88},
		"view":         {"x": 0.62, "y": 0.08, "s": 0.95, "a": 0.88},
		"pause":        {"x": 0.67, "y": 0.08, "s": 0.95, "a": 0.88},
		"emote_toggle": {"x": 0.57, "y": 0.08, "s": 0.90, "a": 0.86},
		"build":        {"x": 0.88, "y": 0.87, "s": 0.95, "a": 0.88},
		"craft":        {"x": 0.85, "y": 0.24, "s": 1.00, "a": 0.92},
		"flashlight":   {"x": 0.87, "y": 0.35, "s": 0.92, "a": 0.88},
		"sprint":       {"x": 0.94, "y": 0.37, "s": 0.96, "a": 0.88},
		"prone":        {"x": 0.67, "y": 0.72, "s": 0.95, "a": 0.86},
		"interact":     {"x": 0.75, "y": 0.44, "s": 1.00, "a": 0.94},
		"mic":          {"x": 0.52, "y": 0.08, "s": 0.92, "a": 0.90},
		"speaker":      {"x": 0.47, "y": 0.08, "s": 0.92, "a": 0.90},
		"chat":         {"x": 0.42, "y": 0.08, "s": 0.92, "a": 0.90},
	}

static func default_veh_layout() -> Dictionary:
	return {
		"steer_l":    {"x": 0.11, "y": 0.81, "s": 1.00, "a": 0.88},
		"steer_r":    {"x": 0.24, "y": 0.81, "s": 1.00, "a": 0.88},
		"window_atk": {"x": 0.17, "y": 0.76, "s": 1.00, "a": 0.92},
		"brake":      {"x": 0.66, "y": 0.83, "s": 1.00, "a": 0.90},
		"reverse":    {"x": 0.77, "y": 0.80, "s": 1.00, "a": 0.88},
		"gas":        {"x": 0.90, "y": 0.76, "s": 1.05, "a": 0.92},
		"veh_exit":   {"x": 0.76, "y": 0.55, "s": 1.00, "a": 0.92},
		"veh_scope":  {"x": 0.77, "y": 0.67, "s": 0.95, "a": 0.86},
		"veh_lights": {"x": 0.89, "y": 0.56, "s": 0.95, "a": 0.88},
		"veh_seats":  {"x": 0.86, "y": 0.90, "s": 1.00, "a": 0.90},
	}

static func get_languages() -> Array[Dictionary]:
	return [
		{"code": "ar", "name": "العربية"},
		{"code": "en", "name": "English"},
		{"code": "tr", "name": "Türkçe"},
		{"code": "fr", "name": "Français"},
		{"code": "es", "name": "Español"},
		{"code": "de", "name": "Deutsch"},
		{"code": "ru", "name": "Русский"},
		{"code": "fa", "name": "فارسی"},
	]

static func get_resolutions() -> Array[Dictionary]:
	return [
		{"id": "480p",  "label": "480p",  "scale": 0.58, "h": 480},
		{"id": "720p",  "label": "720p",  "scale": 0.78, "h": 720},
		{"id": "1080p", "label": "1080p", "scale": 1.00, "h": 1080},
		{"id": "1440p", "label": "1440p", "scale": 1.15, "h": 1440},
		{"id": "4k",    "label": "4K",    "scale": 1.30, "h": 2160},
	]

static func get_qualities() -> Array[Dictionary]:
	return [
		{"id": "low",    "label": "منخفض"},
		{"id": "medium", "label": "متوسط"},
		{"id": "high",   "label": "عالي"},
		{"id": "ultra",  "label": "فائق"},
	]

static func get_fps_options() -> Array[int]:
	return [30, 45, 60, 120, 144, 165, 0]

func _init() -> void:
	btn_layout = default_btn_layout()
	veh_layout = default_veh_layout()
	keybinds = default_keybinds()
	load_settings()

func load_settings() -> void:
	var cfg := ConfigFile.new()
	var err: int = cfg.load(SAVE_PATH)
	if err == OK:
		lang = str(cfg.get_value("general", "lang", "ar"))
		ram_relief = bool(cfg.get_value("graphics", "ram_relief", true))
		fps_cap = int(cfg.get_value("graphics", "fps_cap", 60))
		render_dist = int(cfg.get_value("graphics", "render_dist", 75))
		quality = str(cfg.get_value("graphics", "quality", "medium"))
		if quality == "ultra_smooth":
			quality = "medium"
		resolution = str(cfg.get_value("graphics", "resolution", "720p"))
		brightness = clampf(float(cfg.get_value("graphics", "brightness", 1.0)), 0.5, 1.6)
		hdr = bool(cfg.get_value("graphics", "hdr", true))

		master_vol = clampf(float(cfg.get_value("audio", "master_vol", 0.90)), 0.0, 1.0)
		sfx_vol = clampf(float(cfg.get_value("audio", "sfx_vol", 0.95)), 0.0, 1.0)
		music_vol = clampf(float(cfg.get_value("audio", "music_vol", 0.55)), 0.0, 1.0)
		ambient_vol = clampf(float(cfg.get_value("audio", "ambient_vol", 0.85)), 0.0, 1.0)
		vehicle_vol = clampf(float(cfg.get_value("audio", "vehicle_vol", 1.00)), 0.0, 1.0)
		audio_3d = bool(cfg.get_value("audio", "audio_3d", true))

		look_sens = clampf(float(cfg.get_value("controls", "look_sens", 1.45)), 0.3, 3.0)
		fov = clampf(float(cfg.get_value("controls", "fov", 72.0)), 55.0, 100.0)
		vehicle_cam_dist = clampf(float(cfg.get_value("controls", "vehicle_cam_dist", 7.8)), 4.5, 12.0)
		touch_controls = bool(cfg.get_value("controls", "touch_controls", true))
		update_notifications = bool(cfg.get_value("controls", "update_notifications", true))
		auto_sprint = bool(cfg.get_value("controls", "auto_sprint", true))

		gamepad_glyphs = str(cfg.get_value("gamepad", "glyphs", "auto"))
		gamepad_sens = clampf(float(cfg.get_value("gamepad", "sens", 1.80)), 0.5, 3.0)
		gamepad_deadzone = clampf(float(cfg.get_value("gamepad", "deadzone", 0.15)), 0.05, 0.35)

		var dk: Dictionary = default_keybinds()
		keybinds = {}
		for k in dk.keys():
			keybinds[k] = int(cfg.get_value("keybinds", str(k), int(dk[k])))

		btn_layout = _load_layout_section(cfg, "layout", default_btn_layout())
		veh_layout = _load_layout_section(cfg, "veh_layout", default_veh_layout())
		# The voice buttons used to sit on top of the craft button.
		var old_x: Dictionary = {"mic": 0.80, "speaker": 0.85, "chat": 0.75}
		for k in old_x:
			var lay: Dictionary = btn_layout.get(k, {})
			if is_equal_approx(float(lay.get("x", 0.0)), float(old_x[k])) and is_equal_approx(float(lay.get("y", 0.0)), 0.24):
				btn_layout[k] = default_btn_layout()[k]
	else:
		btn_layout = default_btn_layout()
		veh_layout = default_veh_layout()
		keybinds = default_keybinds()
		save_settings()

func _load_layout_section(cfg: ConfigFile, sec: String, defs: Dictionary) -> Dictionary:
	var out: Dictionary = {}
	for k in defs.keys():
		var d: Dictionary = defs[k]
		out[k] = {
			"x": clampf(float(cfg.get_value(sec, str(k) + "_x", d["x"])), 0.04, 0.96),
			"y": clampf(float(cfg.get_value(sec, str(k) + "_y", d["y"])), 0.05, 0.95),
			"s": clampf(float(cfg.get_value(sec, str(k) + "_s", d["s"])), 0.55, 1.65),
			"a": clampf(float(cfg.get_value(sec, str(k) + "_a", d.get("a", 0.90))), 0.25, 1.00),
		}
	return out

func save_settings() -> void:
	var cfg := ConfigFile.new()
	cfg.set_value("general", "lang", lang)
	cfg.set_value("graphics", "brightness", brightness)
	cfg.set_value("graphics", "ram_relief", ram_relief)
	cfg.set_value("graphics", "fps_cap", fps_cap)
	cfg.set_value("graphics", "render_dist", render_dist)
	cfg.set_value("graphics", "quality", quality)
	cfg.set_value("graphics", "resolution", resolution)
	cfg.set_value("graphics", "hdr", hdr)
	cfg.set_value("audio", "master_vol", master_vol)
	cfg.set_value("audio", "sfx_vol", sfx_vol)
	cfg.set_value("audio", "music_vol", music_vol)
	cfg.set_value("audio", "ambient_vol", ambient_vol)
	cfg.set_value("audio", "vehicle_vol", vehicle_vol)
	cfg.set_value("audio", "audio_3d", audio_3d)
	cfg.set_value("controls", "look_sens", look_sens)
	cfg.set_value("controls", "fov", fov)
	cfg.set_value("controls", "vehicle_cam_dist", vehicle_cam_dist)
	cfg.set_value("controls", "touch_controls", touch_controls)
	cfg.set_value("controls", "update_notifications", update_notifications)
	cfg.set_value("controls", "auto_sprint", auto_sprint)
	cfg.set_value("gamepad", "glyphs", gamepad_glyphs)
	cfg.set_value("gamepad", "sens", gamepad_sens)
	cfg.set_value("gamepad", "deadzone", gamepad_deadzone)
	for k in keybinds.keys():
		cfg.set_value("keybinds", str(k), int(keybinds[k]))
	for k in btn_layout.keys():
		var d: Dictionary = btn_layout[k]
		cfg.set_value("layout", str(k) + "_x", float(d["x"]))
		cfg.set_value("layout", str(k) + "_y", float(d["y"]))
		cfg.set_value("layout", str(k) + "_s", float(d["s"]))
		cfg.set_value("layout", str(k) + "_a", float(d.get("a", 0.90)))
	for k in veh_layout.keys():
		var d: Dictionary = veh_layout[k]
		cfg.set_value("veh_layout", str(k) + "_x", float(d["x"]))
		cfg.set_value("veh_layout", str(k) + "_y", float(d["y"]))
		cfg.set_value("veh_layout", str(k) + "_s", float(d["s"]))
		cfg.set_value("veh_layout", str(k) + "_a", float(d.get("a", 0.90)))
	cfg.save(SAVE_PATH)

func reset_layout() -> void:
	btn_layout = default_btn_layout()
	save_settings()

func reset_vehicle_layout() -> void:
	veh_layout = default_veh_layout()
	save_settings()

func reset_keybinds() -> void:
	keybinds = default_keybinds()
	save_settings()

func get_resolution_scale() -> float:
	for r in get_resolutions():
		if str(r["id"]) == resolution:
			return float(r["scale"])
	return 0.78

# Shadows follow the resolution: a sharper picture also gets a sharper,
# longer-reaching shadow map.
func get_shadow_tier() -> Dictionary:
	match resolution:
		"480p": return {"atlas": 1024, "dist": 34.0}
		"1080p": return {"atlas": 2048, "dist": 56.0}
		"1440p": return {"atlas": 4096, "dist": 64.0}
		"4k": return {"atlas": 4096, "dist": 48.0}
	return {"atlas": 1536, "dist": 44.0}

func get_resolution_pixel_label(vp_size: Vector2) -> String:
	var aspect: float = vp_size.x / maxf(1.0, vp_size.y)
	for r in get_resolutions():
		if str(r["id"]) == resolution:
			var h: int = int(r["h"])
			var w: int = int(round(float(h) * aspect))
			return "%s (%d×%d)" % [str(r["label"]), w, h]
	return resolution

func get_sfx_db(base_db: float = -4.0) -> float:
	var lin: float = master_vol * sfx_vol
	if lin <= 0.01:
		return -80.0
	return base_db + linear_to_db(lin)

func get_vehicle_db(base_db: float = -10.0) -> float:
	var lin: float = master_vol * vehicle_vol
	if lin <= 0.01:
		return -80.0
	return base_db + linear_to_db(lin)

func get_ambient_db(base_db: float = -8.0) -> float:
	var lin: float = master_vol * ambient_vol
	if lin <= 0.01:
		return -80.0
	return base_db + linear_to_db(lin)

func get_music_db(base_db: float = -10.0) -> float:
	var lin: float = master_vol * music_vol
	if lin <= 0.01:
		return -80.0
	return base_db + linear_to_db(lin)
