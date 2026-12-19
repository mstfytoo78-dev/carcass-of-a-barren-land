extends RefCounted
class_name PlayerProfile

# Persistent Player Profile + XP/Level Progression + Playtime/Streak + Live Achievements + JSON Backup

signal achievement_unlocked(title: String, subtitle: String, xp_reward: int)

const SAVE_PATH: String = "user://profile.cfg"
const BACKUP_PATH: String = "user://zombie_dayjur_backup.json"

var player_name: String = "أسم لاعب"
var avatar_icon: String = "avatar_flame"
var player_id: String = ""
var outfit_id: String = "ranger"
var lobby_weapon_id: String = "m4"
var emote_id: String = "hiphop"

# Career Stats & Live Rankings Metrics
var total_xp: int = 0
var total_kills: int = 0
var total_headshots: int = 0
var total_builds: int = 0
var total_crafts: int = 0
var total_hunts: int = 0
var distance_walked: float = 0.0
var best_wave: int = 1

# Daily & Total Playtime + Streak (matches Rankings Screenshot 11!)
var play_date: String = ""
var daily_sec: float = 0.0
var total_online_sec: float = 0.0
var streak_days: int = 1

# Unlocked achievement IDs (so each unlocks once and shows the golden popup toast!)
var unlocked_achs: Dictionary = {}

# Cloud Account Link
var cloud_provider: String = ""
var cloud_identifier: String = ""

var _save_acc: float = 0.0

static func get_avatar_icons() -> PackedStringArray:
	return PackedStringArray(["avatar_flame", "avatar_helmet", "avatar_skull", "avatar_crown", "avatar_wolf", "avatar_shield"])

static func today_date_key() -> String:
	var dt: Dictionary = Time.get_datetime_dict_from_system()
	return "%04d-%02d-%02d" % [int(dt.get("year", 2026)), int(dt.get("month", 12)), int(dt.get("day", 19))]

static func format_duration_ar(total_sec: float) -> String:
	var s: int = maxi(0, int(floor(total_sec)))
	var hrs: int = s / 3600
	var mins: int = (s % 3600) / 60
	var secs: int = s % 60
	if hrs >= 1:
		return "%dس %dد" % [hrs, mins]
	if mins >= 1:
		return "%dد %dث" % [mins, secs]
	return "%dث" % secs

func _init() -> void:
	load_profile()

func _roll_day_if_needed() -> void:
	var today: String = today_date_key()
	if play_date.is_empty():
		play_date = today
		streak_days = maxi(1, streak_days)
	elif play_date != today:
		streak_days += 1
		play_date = today
		daily_sec = 0.0
		save_profile()

func tick_playtime(dt: float) -> void:
	if dt <= 0.0:
		return
	var step: float = minf(dt, 1.0)
	daily_sec += step
	total_online_sec += step
	_save_acc += step
	if _save_acc >= 12.0:
		_save_acc = 0.0
		_roll_day_if_needed()
		save_profile()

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
		total_crafts = maxi(0, int(cfg.get_value("stats", "total_crafts", 0)))
		total_hunts = maxi(0, int(cfg.get_value("stats", "total_hunts", 0)))
		distance_walked = maxf(0.0, float(cfg.get_value("stats", "distance_walked", 0.0)))
		best_wave = maxi(1, int(cfg.get_value("stats", "best_wave", 1)))
		play_date = str(cfg.get_value("rankings", "play_date", today_date_key()))
		daily_sec = maxf(0.0, float(cfg.get_value("rankings", "daily_sec", 0.0)))
		total_online_sec = maxf(0.0, float(cfg.get_value("rankings", "total_online_sec", 0.0)))
		streak_days = maxi(1, int(cfg.get_value("rankings", "streak_days", 1)))
		cloud_provider = str(cfg.get_value("cloud", "provider", ""))
		cloud_identifier = str(cfg.get_value("cloud", "identifier", ""))
		var u_str: String = str(cfg.get_value("stats", "unlocked_achs", ""))
		unlocked_achs = {}
		if not u_str.is_empty():
			for part in u_str.split(",", false):
				unlocked_achs[part] = true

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
	_roll_day_if_needed()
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
	cfg.set_value("stats", "total_crafts", total_crafts)
	cfg.set_value("stats", "total_hunts", total_hunts)
	cfg.set_value("stats", "distance_walked", distance_walked)
	cfg.set_value("stats", "best_wave", best_wave)
	cfg.set_value("stats", "unlocked_achs", ",".join(unlocked_achs.keys()))
	cfg.set_value("rankings", "play_date", play_date)
	cfg.set_value("rankings", "daily_sec", daily_sec)
	cfg.set_value("rankings", "total_online_sec", total_online_sec)
	cfg.set_value("rankings", "streak_days", streak_days)
	cfg.set_value("cloud", "provider", cloud_provider)
	cfg.set_value("cloud", "identifier", cloud_identifier)
	cfg.save(SAVE_PATH)

func export_json_backup() -> String:
	var d: Dictionary = {
		"version": "1.8.2.B",
		"profile": {
			"name": player_name,
			"avatar": avatar_icon,
			"id": player_id,
			"outfit": outfit_id,
			"lobbyWeapon": lobby_weapon_id,
			"emote": emote_id,
		},
		"stats": {
			"xp": total_xp,
			"kills": total_kills,
			"headshots": total_headshots,
			"builds": total_builds,
			"crafts": total_crafts,
			"hunts": total_hunts,
			"distance": distance_walked,
			"bestWave": best_wave,
			"dailySec": daily_sec,
			"totalOnlineSec": total_online_sec,
			"streakDays": streak_days,
		},
		"cloud": {"provider": cloud_provider, "identifier": cloud_identifier},
	}
	var txt: String = JSON.stringify(d, "\t")
	var f: FileAccess = FileAccess.open(BACKUP_PATH, FileAccess.WRITE)
	if f != null:
		f.store_string(txt)
		f.close()
	return txt

func import_json_backup(raw_json: String) -> bool:
	var txt: String = raw_json.strip_edges()
	if txt.is_empty() and FileAccess.file_exists(BACKUP_PATH):
		var f: FileAccess = FileAccess.open(BACKUP_PATH, FileAccess.READ)
		if f != null:
			txt = f.get_as_text()
			f.close()
	var parsed: Variant = JSON.parse_string(txt)
	if not (parsed is Dictionary):
		return false
	var d: Dictionary = parsed
	if d.has("profile") and d["profile"] is Dictionary:
		var p: Dictionary = d["profile"]
		if not str(p.get("name", "")).strip_edges().is_empty():
			player_name = str(p["name"]).substr(0, 18)
		if not str(p.get("id", "")).is_empty():
			player_id = str(p["id"])
		if not str(p.get("outfit", "")).is_empty():
			outfit_id = str(p["outfit"])
		if not str(p.get("lobbyWeapon", "")).is_empty():
			lobby_weapon_id = str(p["lobbyWeapon"])
	if d.has("stats") and d["stats"] is Dictionary:
		var s: Dictionary = d["stats"]
		total_xp = maxi(total_xp, int(s.get("xp", 0)))
		total_kills = maxi(total_kills, int(s.get("kills", 0)))
		total_headshots = maxi(total_headshots, int(s.get("headshots", 0)))
		total_builds = maxi(total_builds, int(s.get("builds", 0)))
		total_crafts = maxi(total_crafts, int(s.get("crafts", 0)))
		total_hunts = maxi(total_hunts, int(s.get("hunts", 0)))
		total_online_sec = maxf(total_online_sec, float(s.get("totalOnlineSec", 0.0)))
		streak_days = maxi(streak_days, int(s.get("streakDays", 1)))
	save_profile()
	return true

func cycle_avatar() -> String:
	var list: PackedStringArray = get_avatar_icons()
	var idx: int = (list.find(avatar_icon) + 1) % list.size()
	avatar_icon = list[idx]
	save_profile()
	return avatar_icon

func add_xp(amount: int) -> void:
	total_xp += maxi(0, amount)
	save_profile()

func check_achievements() -> void:
	var changed: bool = false
	for a in get_achievements_summary():
		var aid: String = str(a["id"])
		if unlocked_achs.has(aid):
			continue
		if int(a["cur"]) >= int(a["goal"]):
			unlocked_achs[aid] = true
			var xp_r: int = int(a["xp"])
			total_xp += xp_r
			changed = true
			achievement_unlocked.emit(str(a["title"]), str(a["rank_label"]), xp_r)
	if changed:
		save_profile()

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
	var dist_m: int = int(floor(distance_walked))
	return [
		{"id": "move_1",    "title": "خفيف الحركة",      "rank_label": "خفيف الحركة — الرتبة 1", "desc": "اقطع مسافة 60 متر استكشاف", "cur": dist_m,          "goal": 60,   "xp": 20},
		{"id": "move_2",    "title": "خفيف الحركة",      "rank_label": "خفيف الحركة — الرتبة 2", "desc": "اقطع مسافة 250 متر استكشاف","cur": dist_m,          "goal": 250,  "xp": 25},
		{"id": "move_3",    "title": "رحّالة العالم المفتوح","rank_label": "رحّالة العالم — الرتبة 3","desc": "اقطع مسافة 1000 متر",    "cur": dist_m,          "goal": 1000, "xp": 120},
		{"id": "craft_1",   "title": "حرفي البقاء",      "rank_label": "حرفي البقاء — الرتبة 1", "desc": "اصنع 3 عناصر في الصناعة",  "cur": total_crafts,    "goal": 3,    "xp": 50},
		{"id": "hunt_1",    "title": "صياد البراري",     "rank_label": "صياد البراري — الرتبة 1","desc": "اصطد 3 حيوانات برية",      "cur": total_hunts,     "goal": 3,    "xp": 60},
		{"id": "kill_10",   "title": "صياد المبتدئين",   "rank_label": "صياد المبتدئين",          "desc": "اقتل 10 زومبي",            "cur": total_kills,     "goal": 10,   "xp": 150},
		{"id": "kill_50",   "title": "قاتل الجحافل",     "rank_label": "قاتل الجحافل",            "desc": "اقتل 50 زومبي",            "cur": total_kills,     "goal": 50,   "xp": 350},
		{"id": "kill_250",  "title": "أسطورة البقاء",    "rank_label": "أسطورة البقاء",           "desc": "اقتل 250 زومبي",           "cur": total_kills,     "goal": 250,  "xp": 900},
		{"id": "hs_15",     "title": "قناص محترف",       "rank_label": "قناص محترف",              "desc": "حقق 15 إصابة رأس",         "cur": total_headshots, "goal": 15,   "xp": 280},
		{"id": "build_10",  "title": "مهندس الملاجئ",    "rank_label": "مهندس الملاجئ",           "desc": "ابنِ 10 قطع حماية",       "cur": total_builds,    "goal": 10,   "xp": 200},
		{"id": "wave_5",    "title": "صامد العاصفة",     "rank_label": "صامد العاصفة",            "desc": "اصمد حتى الموجة 5",        "cur": best_wave,       "goal": 5,    "xp": 300},
		{"id": "lvl_10",    "title": "قائد ميداني",      "rank_label": "قائد ميداني",             "desc": "صل إلى المستوى 10",        "cur": lvl,             "goal": 10,   "xp": 500},
	]
