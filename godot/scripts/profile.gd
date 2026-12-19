extends RefCounted
class_name PlayerProfile

# Persistent Player Profile + XP/Level Progression + Cloud Account Linking (user://profile.cfg)

const SAVE_PATH: String = "user://profile.cfg"

var player_name: String = "أسم لاعب"
var avatar_icon: String = "avatar_flame" # Rendered crisply via IconGen!
var player_id: String = ""
var outfit_id: String = "ranger"
var lobby_weapon_id: String = "m4"
var emote_id: String = "hiphop"

# Progression & Career Stats
var total_xp: int = 0
var total_kills: int = 0
var total_headshots: int = 0
var total_builds: int = 0
var best_wave: int = 1

# Optional Cloud Account Link (Google / Discord / GitHub compatible key)
var cloud_provider: String = ""
var cloud_identifier: String = ""

static func get_avatar_icons() -> PackedStringArray:
	return PackedStringArray(["avatar_flame", "avatar_helmet", "avatar_skull", "avatar_crown", "avatar_wolf", "avatar_shield"])

func _init() -> void:
	load_profile()

func load_profile() -> void:
	var cfg := ConfigFile.new()
	var err: int = cfg.load(SAVE_PATH)
	if err == OK:
		player_name = str(cfg.get_value("profile", "name", "أسم لاعب"))
		avatar_icon = str(cfg.get_value("profile", "avatar_icon", "avatar_flame"))
		player_id = str(cfg.get_value("profile", "id", ""))
		outfit_id = str(cfg.get_value("profile", "outfit", "ranger"))
		lobby_weapon_id = str(cfg.get_value("profile", "lobby_weapon", "m4"))
		emote_id = str(cfg.get_value("profile", "emote", "hiphop"))
		total_xp = maxi(0, int(cfg.get_value("stats", "total_xp", 0)))
		total_kills = maxi(0, int(cfg.get_value("stats", "total_kills", 0)))
		total_headshots = maxi(0, int(cfg.get_value("stats", "total_headshots", 0)))
		total_builds = maxi(0, int(cfg.get_value("stats", "total_builds", 0)))
		best_wave = maxi(1, int(cfg.get_value("stats", "best_wave", 1)))
		cloud_provider = str(cfg.get_value("cloud", "provider", ""))
		cloud_identifier = str(cfg.get_value("cloud", "identifier", ""))

	var dirty: bool = false
	if player_name.strip_edges().is_empty():
		player_name = "أسم لاعب"
		dirty = true
	if get_avatar_icons().find(avatar_icon) == -1:
		avatar_icon = "avatar_flame"
		dirty = true
	if player_id.is_empty():
		var rng := RandomNumberGenerator.new()
		rng.randomize()
		player_id = "JQ-%06d" % rng.randi_range(100000, 999999)
		dirty = true
	if str(GameData.get_outfit(outfit_id)["id"]) != outfit_id:
		outfit_id = "ranger"
		dirty = true
	if str(GameData.get_weapon(lobby_weapon_id)["id"]) != lobby_weapon_id:
		lobby_weapon_id = "m4"
		dirty = true
	if str(GameData.get_emote(emote_id)["id"]) != emote_id:
		emote_id = "hiphop"
		dirty = true
	if dirty or err != OK:
		save_profile()

func save_profile() -> void:
	var cfg := ConfigFile.new()
	cfg.set_value("profile", "name", player_name)
	cfg.set_value("profile", "avatar_icon", avatar_icon)
	cfg.set_value("profile", "id", player_id)
	cfg.set_value("profile", "outfit", outfit_id)
	cfg.set_value("profile", "lobby_weapon", lobby_weapon_id)
	cfg.set_value("profile", "emote", emote_id)
	cfg.set_value("stats", "total_xp", total_xp)
	cfg.set_value("stats", "total_kills", total_kills)
	cfg.set_value("stats", "total_headshots", total_headshots)
	cfg.set_value("stats", "total_builds", total_builds)
	cfg.set_value("stats", "best_wave", best_wave)
	cfg.set_value("cloud", "provider", cloud_provider)
	cfg.set_value("cloud", "identifier", cloud_identifier)
	cfg.save(SAVE_PATH)

func cycle_avatar() -> String:
	var list: PackedStringArray = get_avatar_icons()
	var idx: int = (list.find(avatar_icon) + 1) % list.size()
	avatar_icon = list[idx]
	save_profile()
	return avatar_icon

func add_xp(amount: int) -> void:
	total_xp += maxi(0, amount)
	save_profile()

# Matches v1.8.1 XP/Level progression curve!
static func xp_required_for_level(lvl: int) -> int:
	return int(round(140.0 + float(maxi(1, lvl) - 1) * 32.0 + pow(float(maxi(1, lvl) - 1), 1.32) * 14.0))

func get_level_info() -> Dictionary:
	var lvl: int = 1
	var rem: int = total_xp
	while lvl < 200:
		var req: int = xp_required_for_level(lvl)
		if rem < req:
			return {"level": lvl, "xp_in_level": rem, "xp_needed": req, "progress": clampf(float(rem) / float(maxi(1, req)), 0.0, 1.0)}
		rem -= req
		lvl += 1
	return {"level": 200, "xp_in_level": rem, "xp_needed": xp_required_for_level(200), "progress": 1.0}

func get_achievements_summary() -> Array[Dictionary]:
	var lvl: int = int(get_level_info()["level"])
	return [
		{"id": "kill_10",   "title": "صياد المبتدئين",   "desc": "اقتل 10 زومبي",           "cur": total_kills,     "goal": 10,  "xp": 150},
		{"id": "kill_50",   "title": "قاتل الجحافل",     "desc": "اقتل 50 زومبي",           "cur": total_kills,     "goal": 50,  "xp": 350},
		{"id": "kill_250",  "title": "أسطورة البقاء",    "desc": "اقتل 250 زومبي",          "cur": total_kills,     "goal": 250, "xp": 900},
		{"id": "hs_15",     "title": "قناص محترف",       "desc": "حقق 15 إصابة رأس",        "cur": total_headshots, "goal": 15,  "xp": 280},
		{"id": "hs_100",    "title": "عين الصقر",        "desc": "حقق 100 إصابة رأس",       "cur": total_headshots, "goal": 100, "xp": 750},
		{"id": "build_10",  "title": "مهندس الملاجئ",    "desc": "ابنِ 10 قطع حماية",      "cur": total_builds,    "goal": 10,  "xp": 200},
		{"id": "build_50",  "title": "معماري القلعة",    "desc": "ابنِ 50 قطعة بناء",       "cur": total_builds,    "goal": 50,  "xp": 600},
		{"id": "wave_5",    "title": "صامد العاصفة",     "desc": "اصمد حتى الموجة 5",       "cur": best_wave,       "goal": 5,   "xp": 300},
		{"id": "wave_15",   "title": "قاهر القمر الدموي","desc": "اصمد حتى الموجة 15",      "cur": best_wave,       "goal": 15,  "xp": 950},
		{"id": "lvl_10",    "title": "قائد ميداني",      "desc": "صل إلى المستوى 10",       "cur": lvl,             "goal": 10,  "xp": 500},
	]
