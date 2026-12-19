extends RefCounted
class_name GameSettings

# Full Game Settings & Custom Control Layout Persistence (user://settings.cfg)
# Covers Graphics (480p-4K, Ultra-Smooth/Low/Med/High/Ultra, Shadows, HDR),
# Audio (Master/SFX/Music), Controls (Sensitivity, FOV, Drag-to-Customize HUD + Mic/Chat/Speaker),
# and 8 Languages matching v1.8.1!

const SAVE_PATH: String = "user://settings.cfg"

var lang: String = "ar"
var quality: String = "medium" # "ultra_smooth" | "low" | "medium" | "high" | "ultra"
var resolution: String = "720p" # "480p" | "720p" | "1080p" | "1440p" | "4k"
var shadows: bool = true
var hdr: bool = false

var master_vol: float = 0.90
var sfx_vol: float = 0.95
var music_vol: float = 0.55

var look_sens: float = 1.0
var fov: float = 72.0
var auto_sprint: bool = true

# Normalized screen positions (0..1) & scale (0.65..1.55) for customizable HUD buttons!
# Includes Combat buttons + Mic, Speaker & Chat buttons!
var btn_layout: Dictionary = {}

static func default_btn_layout() -> Dictionary:
	return {
		"fire":         {"x": 0.91, "y": 0.80, "s": 1.0},
		"scope":        {"x": 0.81, "y": 0.69, "s": 1.0},
		"jump":         {"x": 0.81, "y": 0.85, "s": 1.0},
		"crouch":       {"x": 0.74, "y": 0.87, "s": 1.0},
		"reload":       {"x": 0.93, "y": 0.63, "s": 1.0},
		"grenade":      {"x": 0.86, "y": 0.54, "s": 1.0},
		"view":         {"x": 0.96, "y": 0.16, "s": 1.0},
		"emote_toggle": {"x": 0.96, "y": 0.27, "s": 1.0},
		"build":        {"x": 0.88, "y": 0.16, "s": 1.0},
		"mic":          {"x": 0.78, "y": 0.22, "s": 1.0},
		"speaker":      {"x": 0.72, "y": 0.22, "s": 1.0},
		"chat":         {"x": 0.66, "y": 0.22, "s": 1.0},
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
		{"id": "480p",  "label": "480p (أداء أقصى)", "scale": 0.60},
		{"id": "720p",  "label": "720p (متوازن)",    "scale": 0.78},
		{"id": "1080p", "label": "1080p (عالي)",     "scale": 1.00},
		{"id": "1440p", "label": "1440p (2K)",       "scale": 1.15},
		{"id": "4k",    "label": "4K (فائق)",        "scale": 1.30},
	]

static func get_qualities() -> Array[Dictionary]:
	return [
		{"id": "ultra_smooth", "label": "فائق السلاسة 60 FPS"},
		{"id": "low",          "label": "منخفض"},
		{"id": "medium",       "label": "متوسط"},
		{"id": "high",         "label": "عالي"},
		{"id": "ultra",        "label": "فائق (Ultra)"},
	]

func _init() -> void:
	btn_layout = default_btn_layout()
	load_settings()

func load_settings() -> void:
	var cfg := ConfigFile.new()
	var err: int = cfg.load(SAVE_PATH)
	if err == OK:
		lang = str(cfg.get_value("general", "lang", "ar"))
		quality = str(cfg.get_value("graphics", "quality", "medium"))
		resolution = str(cfg.get_value("graphics", "resolution", "720p"))
		shadows = bool(cfg.get_value("graphics", "shadows", true))
		hdr = bool(cfg.get_value("graphics", "hdr", false))
		master_vol = clampf(float(cfg.get_value("audio", "master_vol", 0.90)), 0.0, 1.0)
		sfx_vol = clampf(float(cfg.get_value("audio", "sfx_vol", 0.95)), 0.0, 1.0)
		music_vol = clampf(float(cfg.get_value("audio", "music_vol", 0.55)), 0.0, 1.0)
		look_sens = clampf(float(cfg.get_value("controls", "look_sens", 1.0)), 0.3, 2.2)
		fov = clampf(float(cfg.get_value("controls", "fov", 72.0)), 60.0, 95.0)
		auto_sprint = bool(cfg.get_value("controls", "auto_sprint", true))

		var defs: Dictionary = default_btn_layout()
		btn_layout = {}
		for k in defs.keys():
			var d: Dictionary = defs[k]
			var lx: float = clampf(float(cfg.get_value("layout", str(k) + "_x", d["x"])), 0.05, 0.96)
			var ly: float = clampf(float(cfg.get_value("layout", str(k) + "_y", d["y"])), 0.06, 0.94)
			var ls: float = clampf(float(cfg.get_value("layout", str(k) + "_s", d["s"])), 0.65, 1.55)
			btn_layout[k] = {"x": lx, "y": ly, "s": ls}
	else:
		btn_layout = default_btn_layout()
		save_settings()

func save_settings() -> void:
	var cfg := ConfigFile.new()
	cfg.set_value("general", "lang", lang)
	cfg.set_value("graphics", "quality", quality)
	cfg.set_value("graphics", "resolution", resolution)
	cfg.set_value("graphics", "shadows", shadows)
	cfg.set_value("graphics", "hdr", hdr)
	cfg.set_value("audio", "master_vol", master_vol)
	cfg.set_value("audio", "sfx_vol", sfx_vol)
	cfg.set_value("audio", "music_vol", music_vol)
	cfg.set_value("controls", "look_sens", look_sens)
	cfg.set_value("controls", "fov", fov)
	cfg.set_value("controls", "auto_sprint", auto_sprint)
	for k in btn_layout.keys():
		var d: Dictionary = btn_layout[k]
		cfg.set_value("layout", str(k) + "_x", float(d["x"]))
		cfg.set_value("layout", str(k) + "_y", float(d["y"]))
		cfg.set_value("layout", str(k) + "_s", float(d["s"]))
	cfg.save(SAVE_PATH)

func reset_layout() -> void:
	btn_layout = default_btn_layout()
	save_settings()

func get_resolution_scale() -> float:
	for r in get_resolutions():
		if str(r["id"]) == resolution:
			return float(r["scale"])
	return 0.78

func get_sfx_db(base_db: float = -4.0) -> float:
	var lin: float = master_vol * sfx_vol
	if lin <= 0.01:
		return -80.0
	return base_db + linear_to_db(lin)

func get_music_db(base_db: float = -10.0) -> float:
	var lin: float = master_vol * music_vol
	if lin <= 0.01:
		return -80.0
	return base_db + linear_to_db(lin)
