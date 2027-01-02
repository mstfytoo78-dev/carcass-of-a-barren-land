extends Node
class_name SquadPlay

# Squad Play V1.0.0
# By Jv Perm
# 03-19-2000
#
# Online beta: friends in one room load the same map (seeded by the room code),
# see each other on foot and in the water, ride the same vehicles and share the
# clock. Zombies and loot stay local to each phone.

const SEND_STEP := 0.1
const STALE := 3.0
const REVIVE_TIME := 4.0
const REVIVE_REACH := 2.4

var game = null
var _send_t: float = 0.0
var _mates: Dictionary = {} # id -> {"node", "rig", "pkt", "age", "weapon", "car", "tag"}
var reviving: String = "" # id of the friend I am patching up
var revive_t: float = 0.0
var _revive_from: Vector3
var _revive_hp: float = 0.0
var _was_crouching: bool = false

func setup(g) -> void:
	game = g
	game.cloud.squad_packet.connect(_on_packet)

static func room_seed(code: String) -> int:
	return 100000 + absi(("jeefa:" + code).hash()) % 9000000

func enter_room_world() -> void:
	var code: String = game.cloud.squad_room_code
	if code.is_empty():
		return
	var world_name: String = "فريق " + code
	for w in game.world_saves.worlds:
		if str(w.get("name", "")) == world_name:
			game.enter_world(str(w["id"]))
			return
	var meta: Dictionary = game.world_saves.create_world(world_name, str(room_seed(code)), true)
	game.enter_world(str(meta["id"]))

func in_world() -> bool:
	return not game.in_lobby and game.player != null and game.world != null and game.world.terrain != null

func _world_seed() -> int:
	return int(game.active_world.get("seed", 0))

func _state() -> Dictionary:
	var p: PlayerController = game.player
	var at: Vector3 = p.global_position
	var s: Dictionary = {
		"t": "st", "id": game.cloud.my_id(), "n": game.cloud.my_name(), "w": _world_seed(),
		"yw": snappedf(p.global_rotation.y, 0.01),
		"sp": snappedf(Vector2(p.velocity.x, p.velocity.z).length(), 0.1),
		"po": 2 if p.prone else (1 if p.crouching else 0),
		"sw": p.swimming, "wp": str(p.current_weapon()["id"]), "o": game.profile.outfit_id,
		"tod": snappedf(game._time_of_day, 0.001),
	}
	if game.in_vehicle and game.vehicle != null:
		var v: TacticalVehicle = game.vehicle
		at = v.global_position
		s["car"] = v.variant
		s["seat"] = v.seat_idx
		if v.seat_idx == 1:
			var q: Quaternion = v.global_transform.basis.get_rotation_quaternion()
			s["cq"] = [snappedf(q.x, 0.001), snappedf(q.y, 0.001), snappedf(q.z, 0.001), snappedf(q.w, 0.001)]
	s["p"] = [snappedf(at.x, 0.01), snappedf(at.y, 0.01), snappedf(at.z, 0.01)]
	s["ar"] = [game.body.tier("head"), game.body.tier("body")]
	if p.downed:
		s["dn"] = 1
		s["dt"] = ceili(p.down_t)
	if reviving != "":
		s["rv"] = reviving
	return s

func _on_packet(pkt: Dictionary) -> void:
	var id: String = str(pkt.get("id", ""))
	match str(pkt.get("t", "")):
		"st":
			if in_world():
				_apply_state(id, pkt)
		"ch":
			if game.hud != null:
				game.hud.show_chat(str(pkt.get("n", "")).left(24), str(pkt.get("msg", "")).left(80))
		"rv":
			var me: PlayerController = game.player
			if str(pkt.get("to", "")) == game.cloud.my_id() and me != null and me.downed:
				me.get_up(clampf(float(pkt.get("hp", 25)), 10.0, 60.0))
				game.body.halve()
				if game.sfx != null:
					game.sfx.play("pickup", -3.0)
		"vc":
			if game.voice != null:
				game.voice.receive(id, str(pkt.get("d", "")))

func _apply_state(id: String, pkt: Dictionary) -> void:
	var at: Variant = pkt.get("p")
	if int(pkt.get("w", -1)) != _world_seed() or not (at is Array) or (at as Array).size() != 3:
		_remove(id)
		return
	if not _mates.has(id):
		var node := Node3D.new()
		add_child(node)
		var rig := CharacterRig.new()
		node.add_child(rig)
		rig.setup_full_body(str(pkt.get("o", "ranger")), false)
		node.global_position = Vector3(at[0], at[1], at[2])
		var tag := Label3D.new()
		tag.billboard = BaseMaterial3D.BILLBOARD_ENABLED
		tag.no_depth_test = true
		tag.fixed_size = true
		tag.pixel_size = 0.0016
		tag.font_size = 30
		tag.outline_size = 10
		tag.modulate = Color(1.0, 0.36, 0.30)
		tag.position.y = 1.4
		tag.visible = false
		node.add_child(tag)
		_mates[id] = {"node": node, "rig": rig, "pkt": pkt, "age": 0.0, "weapon": "", "car": null, "tag": tag}
	_mates[id]["pkt"] = pkt
	_mates[id]["age"] = 0.0
	# The lowest id in the room keeps the clock.
	if id < game.cloud.my_id() and pkt.has("tod") and absf(game._time_of_day - float(pkt["tod"])) > 0.004:
		game._time_of_day = clampf(float(pkt["tod"]), 0.0, 1.0)

func _remove(id: String) -> void:
	if not _mates.has(id):
		return
	var m: Dictionary = _mates[id]
	if m["car"] != null:
		(m["car"] as TacticalVehicle).net_unseat(id)
	(m["node"] as Node3D).queue_free()
	_mates.erase(id)

func clear() -> void:
	_stop_revive()
	for id in _mates.keys():
		_remove(id)

func mate_count() -> int:
	return _mates.size()

static func _is_down(m: Dictionary) -> bool:
	return int((m["pkt"] as Dictionary).get("dn", 0)) == 1

# Is there a friend in this world still on their feet?
func can_rescue_me() -> bool:
	for m in _mates.values():
		if not _is_down(m):
			return true
	return false

func being_revived() -> bool:
	for m in _mates.values():
		if str((m["pkt"] as Dictionary).get("rv", "")) == game.cloud.my_id():
			return true
	return false

func call_for_help() -> void:
	game.cloud.send_room({"t": "ch", "id": game.cloud.my_id(), "n": game.cloud.my_name(), "msg": "أنا مصاب! تعال أسعفني"})

func downed_near(at: Vector3) -> String:
	for id in _mates:
		var m: Dictionary = _mates[id]
		if _is_down(m) and (m["node"] as Node3D).global_position.distance_to(at) < REVIVE_REACH:
			return id
	return ""

func _medicine() -> String:
	if game.inventory.has("medkit"):
		return "medkit"
	return "bandage" if game.inventory.has("bandage") else ""

# Label for the context button; empty when there is nobody to help.
func prompt() -> String:
	var p: PlayerController = game.player
	if p == null or p.downed or game.in_vehicle:
		return ""
	if reviving != "":
		return "جاري الإسعاف %d%%" % int(revive_t / REVIVE_TIME * 100.0)
	if downed_near(p.global_position) == "":
		return ""
	match _medicine():
		"medkit", "bandage": return "أسعف صديقك"
	return "ما عندك أدوية"

func interact() -> bool:
	var p: PlayerController = game.player
	if reviving != "":
		return true
	if game.in_vehicle or downed_near(p.global_position) == "":
		return false
	var med: String = _medicine()
	if med != "":
		reviving = downed_near(p.global_position)
		revive_t = 0.0
		_revive_from = p.global_position
		_revive_hp = p.hp
		_was_crouching = p.crouching
		if not p.crouching:
			p.toggle_crouch()
	return true

func _stop_revive() -> void:
	if reviving == "":
		return
	reviving = ""
	var p: PlayerController = game.player
	if p != null and p.crouching and not _was_crouching:
		p.toggle_crouch()

func _tick_revive(delta: float) -> void:
	var p: PlayerController = game.player
	var m: Variant = _mates.get(reviving)
	# Walking off, getting hit or losing the friend breaks it off.
	if m == null or not _is_down(m) or p.downed or p.hp < _revive_hp - 0.5 or p.global_position.distance_to(_revive_from) > 0.9:
		_stop_revive()
		return
	revive_t += delta
	if revive_t < REVIVE_TIME:
		return
	var med: String = _medicine()
	if med != "" and game.inventory.remove(med, 1):
		game.cloud.send_room({"t": "rv", "id": game.cloud.my_id(), "to": reviving, "hp": 50 if med == "medkit" else 25})
		if game.sfx != null:
			game.sfx.play("pickup", -3.0)
	_stop_revive()

func _process(delta: float) -> void:
	if game == null or not game.cloud.squad_connected or not in_world():
		clear()
		return
	_send_t -= delta
	if _send_t <= 0.0:
		_send_t = SEND_STEP
		if game.cloud.has_friends():
			game.cloud.send_room(_state())
	for id in _mates.keys():
		var m: Dictionary = _mates[id]
		m["age"] += delta
		if float(m["age"]) > STALE or not game.cloud.peers.has(id):
			_remove(id)
		else:
			_move(id, m, delta)
	if reviving != "":
		_tick_revive(delta)

func _car(variant: String) -> TacticalVehicle:
	for v in game.vehicles:
		if v.variant == variant:
			return v
	return null

func _move(id: String, m: Dictionary, delta: float) -> void:
	var s: Dictionary = m["pkt"]
	var node: Node3D = m["node"]
	var at: Array = s["p"]
	var target := Vector3(at[0], at[1], at[2])
	var car: TacticalVehicle = _car(str(s.get("car", "")))
	if m["car"] != null and m["car"] != car:
		(m["car"] as TacticalVehicle).net_unseat(id)
		m["car"] = null
	if car != null:
		var seat: int = clampi(int(s.get("seat", 1)), 1, car.seat_count)
		node.visible = false
		car.visible = true
		m["car"] = car
		# Two phones claiming one seat: the lower id keeps it.
		if game.in_vehicle and game.vehicle == car and car.seat_idx == seat and id < game.cloud.my_id():
			car.net_seat(id, seat, str(s.get("o", "ranger")))
			car.seat_idx = maxi(1, car.first_free_seat())
			car.select_seat(car.seat_idx)
		car.net_seat(id, seat, str(s.get("o", "ranger")))
		var q: Variant = s.get("cq")
		if seat == 1 and q is Array and (q as Array).size() == 4:
			var rot := Quaternion(q[0], q[1], q[2], q[3]).normalized()
			car.net_drive(id, Transform3D(Basis(rot), target))
		return

	node.visible = true
	var ease: float = minf(1.0, delta * 12.0)
	node.global_position = target if node.global_position.distance_to(target) > 12.0 else node.global_position.lerp(target, ease)
	node.rotation.y = lerp_angle(node.rotation.y, float(s.get("yw", 0.0)), ease)
	var rig: CharacterRig = m["rig"]
	var ar: Variant = s.get("ar")
	if ar is Array and (ar as Array).size() == 2:
		rig.set_armor(clampi(int(ar[0]), 0, 2), clampi(int(ar[1]), 0, 2))
	var down: bool = int(s.get("dn", 0)) == 1
	var tag: Label3D = m["tag"]
	tag.visible = down
	if down:
		tag.text = "مصاب! %d" % int(s.get("dt", 0))
	var weapon: String = "hands" if down else str(s.get("wp", ""))
	if weapon != m["weapon"]:
		m["weapon"] = weapon
		rig.equip_weapon(weapon)
	var stance: int = int(s.get("po", 0))
	var speed: float = float(s.get("sp", 0.0))
	var swimming: bool = bool(s.get("sw", false))
	rig.pose_prone = stance == 2
	rig.sprinting = speed > 5.5
	var tilt: float = 0.0
	var offset := Vector3.ZERO
	if down:
		rig.pose_prone = false
		tilt = PI * 0.5
		offset = Vector3(0.0, 0.22, -0.90)
		rig.update_full_body(delta, speed * 0.6, true, false, 0.0, 0.0, 0.0, false, 0.0, 0.0, 0, 0.0)
	elif swimming:
		var stroke: float = clampf(speed / 1.6, 0.0, 1.0)
		tilt = -PI * 0.47 * stroke
		offset = Vector3(0.0, lerpf(1.05, 1.36, stroke), 0.0) - Basis(Vector3.RIGHT, tilt) * Vector3(0.0, 1.05, 0.0)
		rig.update_swim(delta, stroke)
	else:
		if stance == 2:
			tilt = -PI * 0.5
			offset = Vector3(0.0, 0.22, 0.85)
		rig.update_full_body(delta, speed * (0.6 if stance == 2 else 1.0), true, stance == 1, 0.0, 0.0, 0.0, false, 0.0, 0.0, 0, 0.0)
	rig.rotation.x = lerpf(rig.rotation.x, tilt, ease)
	rig.position = rig.position.lerp(offset, ease)
