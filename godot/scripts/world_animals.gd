extends Node3D
class_name WildAnimal

# Lightweight Wild Animal AI for Open World Hunting (Deer, Sheep, Rabbit, Wolf)
# Drops raw_meat + wool/leather into SurvivalInventory when hunted!

var game = null
var kind: String = "deer"
var hp: float = 45.0
var speed: float = 3.2
var hostile: bool = false

var _dir: Vector3 = Vector3.FORWARD
var _wander_t: float = 2.0
var _flee_t: float = 0.0
var _atk_cd: float = 0.0
var _anim_t: float = 0.0
var _legs: Array[MeshInstance3D] = []
var _body_node: CharacterBody3D = null

static func spawn_pack(g, world_node: WorldBuilder, center: Vector3, count: int = 10) -> Array[WildAnimal]:
	var out: Array[WildAnimal] = []
	var kinds: Array[String] = ["deer", "deer", "sheep", "sheep", "rabbit", "wolf"]
	var rng := RandomNumberGenerator.new()
	rng.seed = world_node.world_seed + 333
	for i in range(count):
		var ang: float = rng.randf_range(0.0, TAU)
		var dist: float = rng.randf_range(22.0, 140.0)
		var ax: float = clampf(center.x + cos(ang) * dist, -430.0, 430.0)
		var az: float = clampf(center.z + sin(ang) * dist, -430.0, 430.0)
		var ay: float = world_node.get_terrain_height(ax, az)
		if ay < WorldBuilder.WATER_Y + 1.5:
			continue
		var a := WildAnimal.new()
		world_node.add_child(a)
		a.setup(g, kinds[i % kinds.size()], Vector3(ax, ay + 0.1, az))
		out.append(a)
	return out

func setup(g, animal_kind: String, pos: Vector3) -> void:
	game = g
	kind = animal_kind
	name = "Animal_" + kind
	global_position = pos

	var col_main: Color
	var body_sz: Vector3
	var leg_h: float
	match kind:
		"sheep":
			hp = 38.0; speed = 2.6; hostile = false
			col_main = Color(0.92, 0.90, 0.85); body_sz = Vector3(0.68, 0.56, 1.05); leg_h = 0.48
		"rabbit":
			hp = 18.0; speed = 4.8; hostile = false
			col_main = Color(0.76, 0.68, 0.58); body_sz = Vector3(0.32, 0.28, 0.46); leg_h = 0.20
		"wolf":
			hp = 55.0; speed = 5.4; hostile = true
			col_main = Color(0.36, 0.38, 0.42); body_sz = Vector3(0.52, 0.48, 1.12); leg_h = 0.54
		_:
			hp = 45.0; speed = 4.4; hostile = false
			col_main = Color(0.62, 0.40, 0.22); body_sz = Vector3(0.62, 0.60, 1.35); leg_h = 0.78

	_body_node = CharacterBody3D.new()
	_body_node.collision_layer = 4 # Hittable by player rays!
	_body_node.collision_mask = 1
	_body_node.set_meta("is_animal", true)
	_body_node.set_meta("animal_owner", self)
	add_child(_body_node)

	var col := CollisionShape3D.new()
	var sh := BoxShape3D.new()
	sh.size = Vector3(maxf(0.6, body_sz.x * 1.3), body_sz.y + leg_h, maxf(0.8, body_sz.z * 1.2))
	col.shape = sh
	col.position = Vector3(0.0, (body_sz.y + leg_h) * 0.5, 0.0)
	_body_node.add_child(col)

	var mat := StandardMaterial3D.new()
	mat.albedo_color = col_main
	mat.roughness = 0.88
	var mat_dark := StandardMaterial3D.new()
	mat_dark.albedo_color = col_main.darkened(0.45)

	# Torso
	_add_part(_body_node, Vector3(0.0, leg_h + body_sz.y * 0.45, 0.0), body_sz, mat)
	# Head
	var head_sz: Vector3 = Vector3(body_sz.x * 0.65, body_sz.y * 0.65, body_sz.z * 0.38)
	_add_part(_body_node, Vector3(0.0, leg_h + body_sz.y * 0.82, body_sz.z * 0.58), head_sz, mat_dark if kind == "sheep" else mat)

	# 4 Legs
	_legs.clear()
	for lx in [-body_sz.x * 0.34, body_sz.x * 0.34]:
		for lz in [-body_sz.z * 0.35, body_sz.z * 0.35]:
			var leg := _add_part(_body_node, Vector3(lx, leg_h * 0.5, lz), Vector3(body_sz.x * 0.22, leg_h, body_sz.x * 0.22), mat_dark)
			_legs.append(leg)

	var ang: float = randf_range(0.0, TAU)
	_dir = Vector3(sin(ang), 0.0, cos(ang))

func _add_part(parent: Node, pos: Vector3, sz: Vector3, mat: Material) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var bm := BoxMesh.new()
	bm.size = sz
	mi.mesh = bm
	mi.material_override = mat
	mi.position = pos
	parent.add_child(mi)
	return mi

func take_damage(dmg: float, hit_pos: Vector3) -> void:
	hp -= dmg
	_flee_t = 5.5
	if game != null and game.world != null:
		game.world.spawn_impact_burst(hit_pos, Color(0.85, 0.14, 0.12), 4)
	if hp <= 0.0:
		if game != null and game.has_method("on_animal_hunted"):
			game.on_animal_hunted(self)
		queue_free()

func _physics_process(delta: float) -> void:
	if game == null or not game.is_playing or game.world == null or _body_node == null:
		return
	var ppos: Vector3 = game.get_target_position()
	var my_pos: Vector3 = _body_node.global_position
	var to_p: Vector3 = ppos - my_pos
	to_p.y = 0.0
	var dist: float = to_p.length()

	if dist > 165.0:
		return # Sleep far animals for 60 FPS!

	var move_spd: float = speed * 0.45
	if hostile and dist < 24.0:
		_dir = to_p.normalized()
		move_spd = speed
		if _atk_cd > 0.0:
			_atk_cd -= delta
		elif dist < 2.2:
			_atk_cd = 1.15
			game.damage_player(12.0, null, "bite")
	elif _flee_t > 0.0 or (not hostile and dist < 10.0):
		_flee_t = maxf(0.0, _flee_t - delta)
		if dist > 0.1:
			_dir = (-to_p).normalized()
		move_spd = speed * 1.35
	else:
		_wander_t -= delta
		if _wander_t <= 0.0:
			_wander_t = randf_range(2.5, 6.0)
			var ang: float = randf_range(0.0, TAU)
			_dir = Vector3(sin(ang), 0.0, cos(ang))

	var next_x: float = clampf(my_pos.x + _dir.x * move_spd * delta, -455.0, 455.0)
	var next_z: float = clampf(my_pos.z + _dir.z * move_spd * delta, -455.0, 455.0)
	var ny: float = game.world.get_terrain_height(next_x, next_z)
	if ny < WorldBuilder.WATER_Y + 0.8:
		_dir = -_dir
	else:
		_body_node.global_position = Vector3(next_x, ny, next_z)
		_body_node.rotation.y = lerp_angle(_body_node.rotation.y, atan2(_dir.x, _dir.z), minf(1.0, delta * 7.0))

	_anim_t += delta * move_spd * 2.6
	for i in range(_legs.size()):
		var ph: float = 0.0 if (i == 0 or i == 3) else PI
		_legs[i].rotation.x = sin(_anim_t + ph) * 0.45
