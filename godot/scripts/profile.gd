extends RefCounted
class_name PlayerProfile

# Persistent Player Profile stored in user://profile.cfg (Outfit, Lobby Weapon, Favorite Emote, Name & Avatar)

const SAVE_PATH: String = "user://profile.cfg"

var player_name: String = "أسم لاعب"
var avatar: String = "🪖"
var player_id: String = ""
var outfit_id: String = "ranger"
var lobby_weapon_id: String = "m4"
var emote_id: String = "hiphop"

func _init() -> void:
	load_profile()

func load_profile() -> void:
	var cfg := ConfigFile.new()
	var err: int = cfg.load(SAVE_PATH)
	if err == OK:
		player_name = str(cfg.get_value("profile", "name", "أسم لاعب"))
		avatar = str(cfg.get_value("profile", "avatar", "🪖"))
		player_id = str(cfg.get_value("profile", "id", ""))
		outfit_id = str(cfg.get_value("profile", "outfit", "ranger"))
		lobby_weapon_id = str(cfg.get_value("profile", "lobby_weapon", "m4"))
		emote_id = str(cfg.get_value("profile", "emote", "hiphop"))

	var dirty: bool = false
	if player_name.strip_edges().is_empty():
		player_name = "أسم لاعب"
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
	cfg.set_value("profile", "avatar", avatar)
	cfg.set_value("profile", "id", player_id)
	cfg.set_value("profile", "outfit", outfit_id)
	cfg.set_value("profile", "lobby_weapon", lobby_weapon_id)
	cfg.set_value("profile", "emote", emote_id)
	cfg.save(SAVE_PATH)

func cycle_avatar() -> String:
	var avatars: PackedStringArray = GameData.get_avatars()
	var idx: int = avatars.find(avatar)
	idx = (idx + 1) % avatars.size()
	avatar = avatars[idx]
	save_profile()
	return avatar
