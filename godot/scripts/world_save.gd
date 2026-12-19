extends RefCounted
class_name WorldSaveManager

# Full Saved Worlds & Create New World Persistence (matching Screenshots 4 & 5!)
# Stores world index in user://worlds_index.json and each world's full state in user://worlds/<id>.json

const INDEX_PATH: String = "user://worlds_index.json"
const WORLDS_DIR: String = "user://worlds"

var worlds: Array[Dictionary] = []

func _init() -> void:
	_ensure_dir()
	load_index()

func _ensure_dir() -> void:
	if not DirAccess.dir_exists_absolute(WORLDS_DIR):
		DirAccess.make_dir_recursive_absolute(WORLDS_DIR)

func _today_str() -> String:
	var dt: Dictionary = Time.get_datetime_dict_from_system()
	return "%04d/%02d/%02d" % [int(dt.get("year", 2026)), int(dt.get("month", 12)), int(dt.get("day", 19))]

func load_index() -> void:
	worlds.clear()
	if not FileAccess.file_exists(INDEX_PATH):
		return
	var f: FileAccess = FileAccess.open(INDEX_PATH, FileAccess.READ)
	if f == null:
		return
	var parsed: Variant = JSON.parse_string(f.get_as_text())
	f.close()
	if parsed is Array:
		for item in parsed:
			if item is Dictionary:
				worlds.append(item)

func save_index() -> void:
	var f: FileAccess = FileAccess.open(INDEX_PATH, FileAccess.WRITE)
	if f == null:
		return
	f.store_string(JSON.stringify(worlds, "\t"))
	f.close()

func next_default_name() -> String:
	return "عالم البقاء %d" % (worlds.size() + 1)

func create_world(w_name: String, seed_str: String, keep_inventory: bool) -> Dictionary:
	var clean_name: String = w_name.strip_edges()
	if clean_name.is_empty():
		clean_name = next_default_name()

	var seed_val: int = 0
	var clean_seed: String = seed_str.strip_edges()
	if clean_seed.is_empty():
		var rng := RandomNumberGenerator.new()
		rng.randomize()
		seed_val = rng.randi_range(100000, 9999999)
	elif clean_seed.is_valid_int():
		seed_val = clean_seed.to_int()
	else:
		seed_val = absi(clean_seed.hash())

	var wid: String = "w_%d_%d" % [int(Time.get_unix_time_from_system()), randi() % 9999]
	var today: String = _today_str()
	var meta: Dictionary = {
		"id": wid,
		"name": clean_name,
		"seed": seed_val,
		"seed_label": clean_seed if not clean_seed.is_empty() else str(seed_val),
		"keep_inventory": keep_inventory,
		"day": 1,
		"kills": 0,
		"wave": 1,
		"date": today,
		"updated_at": int(Time.get_unix_time_from_system()),
	}
	worlds.insert(0, meta)
	save_index()

	var full_data: Dictionary = meta.duplicate(true)
	full_data["player_pos"] = [0.0, 0.30, 4.5]
	full_data["player_hp"] = 100.0
	full_data["player_hunger"] = 100.0
	full_data["player_thirst"] = 100.0
	full_data["player_stamina"] = 100.0
	full_data["time_of_day"] = 0.28
	full_data["built_pieces"] = []
	save_world_state(wid, full_data)
	return full_data

func load_world_state(world_id: String) -> Dictionary:
	var path: String = "%s/%s.json" % [WORLDS_DIR, world_id]
	if FileAccess.file_exists(path):
		var f: FileAccess = FileAccess.open(path, FileAccess.READ)
		if f != null:
			var parsed: Variant = JSON.parse_string(f.get_as_text())
			f.close()
			if parsed is Dictionary:
				return parsed
	for w in worlds:
		if str(w["id"]) == world_id:
			return w.duplicate(true)
	return {}

func save_world_state(world_id: String, state: Dictionary) -> void:
	_ensure_dir()
	state["date"] = _today_str()
	state["updated_at"] = int(Time.get_unix_time_from_system())

	# Sync metadata in index
	for i in range(worlds.size()):
		if str(worlds[i]["id"]) == world_id:
			worlds[i]["name"] = str(state.get("name", worlds[i]["name"]))
			worlds[i]["day"] = int(state.get("day", worlds[i].get("day", 1)))
			worlds[i]["kills"] = int(state.get("kills", worlds[i].get("kills", 0)))
			worlds[i]["wave"] = int(state.get("wave", worlds[i].get("wave", 1)))
			worlds[i]["keep_inventory"] = bool(state.get("keep_inventory", worlds[i].get("keep_inventory", true)))
			worlds[i]["date"] = state["date"]
			worlds[i]["updated_at"] = state["updated_at"]
			break
	save_index()

	var path: String = "%s/%s.json" % [WORLDS_DIR, world_id]
	var f: FileAccess = FileAccess.open(path, FileAccess.WRITE)
	if f != null:
		f.store_string(JSON.stringify(state))
		f.close()

func delete_world(world_id: String) -> void:
	for i in range(worlds.size() - 1, -1, -1):
		if str(worlds[i]["id"]) == world_id:
			worlds.remove_at(i)
	save_index()
	var path: String = "%s/%s.json" % [WORLDS_DIR, world_id]
	if FileAccess.file_exists(path):
		DirAccess.remove_absolute(path)
