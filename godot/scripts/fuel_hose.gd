# FuelHose V1.0.0
# By Jv Perm
# 03-19-2000
extends Node3D
class_name FuelHose

# The nozzle at a gas station: take it from the pump, carry it to a car's fuel
# cap, push it in and watch the tank fill. The hose trails back to the pump.

enum {IDLE, HELD, FILLING}

const MAX_LEN := 9.0
const RATE := 14.0 # percent of a tank per second
const SEGMENTS := 16
const PUMP_REACH := 1.8
const PORT_REACH := 2.2

var game = null
var state: int = IDLE
var car: TacticalVehicle = null
var _anchor := Vector3.ZERO
var _nozzle: Node3D
var _segs: Array[MeshInstance3D] = []
var _gauge: Label3D
var _glug_t: float = 0.0
var _note_t: float = 0.0

func setup(g) -> void:
	game = g
	var black := StandardMaterial3D.new()
	black.albedo_color = Color(0.04, 0.04, 0.045)
	black.roughness = 0.6
	var red := StandardMaterial3D.new()
	red.albedo_color = Color(0.75, 0.06, 0.05)
	red.roughness = 0.35
	var steel := StandardMaterial3D.new()
	steel.albedo_color = Color(0.72, 0.74, 0.78)
	steel.metallic = 0.85
	steel.roughness = 0.3

	var tube := CylinderMesh.new()
	tube.top_radius = 0.034
	tube.bottom_radius = 0.034
	tube.height = 1.0
	tube.radial_segments = 6
	tube.rings = 1
	for i in SEGMENTS:
		var seg := MeshInstance3D.new()
		seg.mesh = tube
		seg.material_override = black
		add_child(seg)
		_segs.append(seg)

	# Spout points along -Z.
	_nozzle = Node3D.new()
	add_child(_nozzle)
	_box(Vector3(0.07, 0.10, 0.22), Vector3(0.0, 0.0, 0.0), red)
	_box(Vector3(0.05, 0.15, 0.06), Vector3(0.0, -0.10, 0.07), black, Vector3(0.35, 0.0, 0.0))
	_box(Vector3(0.012, 0.07, 0.10), Vector3(0.0, -0.085, -0.02), steel)
	_box(Vector3(0.036, 0.036, 0.20), Vector3(0.0, 0.015, -0.20), steel)
	_box(Vector3(0.030, 0.085, 0.030), Vector3(0.0, -0.015, -0.29), steel)

	_gauge = Label3D.new()
	_gauge.billboard = BaseMaterial3D.BILLBOARD_ENABLED
	_gauge.no_depth_test = true
	_gauge.font_size = 56
	_gauge.pixel_size = 0.005
	_gauge.outline_size = 14
	_gauge.modulate = Color(1.0, 0.9, 0.3)
	add_child(_gauge)
	_show(false)

func _box(sz: Vector3, pos: Vector3, mat: Material, rot: Vector3 = Vector3.ZERO) -> void:
	var mi := MeshInstance3D.new()
	var bm := BoxMesh.new()
	bm.size = sz
	mi.mesh = bm
	mi.material_override = mat
	mi.position = pos
	mi.rotation = rot
	_nozzle.add_child(mi)

func _show(flag: bool) -> void:
	_nozzle.visible = flag
	for s in _segs:
		s.visible = flag
	_gauge.visible = false

func _pump_near(pos: Vector3) -> Dictionary:
	if game.world == null or game.world.buildings == null:
		return {}
	for p in game.world.buildings.fuel_pumps:
		if pos.distance_to(p["pos"]) < PUMP_REACH:
			return p
	return {}

func _car_needs_near(at: Vector3, radius: float) -> bool:
	for v in game.vehicles:
		if v.hp > 0.0 and v.fuel < 99.5 and v.global_position.distance_to(at) < radius:
			return true
	return false

func _car_at_port(pos: Vector3) -> TacticalVehicle:
	var best: TacticalVehicle = null
	var best_d := PORT_REACH
	for v in game.vehicles:
		var port: Vector3 = v.fuel_port()
		var d: float = Vector2(pos.x - port.x, pos.z - port.z).length()
		if d < best_d and absf(pos.y - port.y) < 2.0:
			best = v
			best_d = d
	return best

# What the action button would do right now; empty when the hose has no say.
func prompt() -> String:
	if game == null or game.in_vehicle or game.in_cave or game.player == null:
		return ""
	var at: Vector3 = game.player.global_position
	match state:
		IDLE:
			var p := _pump_near(at)
			if not p.is_empty() and _car_needs_near(p["pos"], MAX_LEN + 3.0):
				return "خذ خرطوم البنزين"
		HELD:
			if _car_at_port(at) != null:
				return "دخّل الخرطوم"
			if not _pump_near(at).is_empty():
				return "رجّع الخرطوم"
		FILLING:
			if car != null and at.distance_to(car.fuel_port()) < PORT_REACH + 1.0:
				return "اسحب الخرطوم"
	return ""

func interact() -> bool:
	if prompt() == "":
		return false
	var at: Vector3 = game.player.global_position
	match state:
		IDLE:
			var p := _pump_near(at)
			_anchor = p["anchor"]
			state = HELD
			_show(true)
			_sound("reload", at)
		HELD:
			var v := _car_at_port(at)
			if v == null:
				release()
			elif v.fuel >= 99.5:
				_note("الخزان ممتلئ", v.fuel_port())
			elif v.fuel_port().distance_to(_anchor) > MAX_LEN:
				_note("قرّب السيارة من المضخة", v.fuel_port())
			else:
				car = v
				state = FILLING
				_glug_t = 0.0
				_sound("reload", v.fuel_port())
		FILLING:
			car = null
			state = HELD
			_gauge.visible = false
			_sound("reload", at)
	return true

func release() -> void:
	if state == IDLE:
		return
	state = IDLE
	car = null
	_show(false)
	if game.sfx != null:
		game.sfx.play("reload", -10.0)

# In-game pop-ups are switched off, so short messages hang in the world.
func _note(text: String, at: Vector3) -> void:
	_gauge.text = text
	_gauge.global_position = at + Vector3(0.0, 1.0, 0.0)
	_gauge.visible = true
	_note_t = 1.8

func _sound(id: String, at: Vector3) -> void:
	if game.sfx != null:
		game.sfx.play_at(id, at, -3.0, 0.05)

func _process(delta: float) -> void:
	if _note_t > 0.0:
		_note_t -= delta
		if _note_t <= 0.0 and state != FILLING:
			_gauge.visible = false
	if state == IDLE:
		return
	if game.in_lobby or game.in_vehicle or game.in_cave or game.player == null or (game.player.hp <= 0.0 or game.player.downed):
		release()
		return
	var tail: Vector3
	if state == FILLING:
		if car.linear_velocity.length() > 1.0 or car.occupied or car.fuel_port().distance_to(_anchor) > MAX_LEN + 0.5:
			release()
			return
		var port: Vector3 = car.fuel_port()
		var inward: Vector3 = -car.global_transform.basis.x
		_nozzle.global_transform = Transform3D(Basis.looking_at(inward + Vector3(0.0, -0.25, 0.0), Vector3.UP), port - inward * 0.27 + Vector3(0.0, 0.05, 0.0))
		car.refuel(RATE * delta)
		_gauge.visible = true
		_gauge.global_position = port + Vector3(0.0, 1.0, 0.0)
		_gauge.text = "%d%%" % int(car.fuel)
		_glug_t -= delta
		if _glug_t <= 0.0:
			_glug_t = 0.55
			_sound("fuel", port)
		if car.fuel >= 100.0:
			car = null
			state = HELD
			_sound("pickup", port)
			_note("امتلأ الخزان", port)
			return
	else:
		var p: PlayerController = game.player
		var b := Basis(Vector3.UP, p._yaw)
		_nozzle.global_transform = Transform3D(b, p.global_position + b * Vector3(0.34, 0.98, -0.30))
		if p.global_position.distance_to(_anchor) > MAX_LEN:
			release()
			return
	tail = _nozzle.global_transform * Vector3(0.0, -0.17, 0.10)
	_draw_hose(_anchor, tail)

func _draw_hose(a: Vector3, b: Vector3) -> void:
	var sag: float = clampf((MAX_LEN - a.distance_to(b)) * 0.3, 0.2, 1.6)
	var floor_y: float = game.world.get_terrain_height((a.x + b.x) * 0.5, (a.z + b.z) * 0.5) + 0.06
	var mid: Vector3 = (a + b) * 0.5
	mid.y = maxf(floor_y - 0.4, minf(a.y, b.y) - sag)
	var prev: Vector3 = a
	for i in SEGMENTS:
		var t: float = float(i + 1) / SEGMENTS
		var next: Vector3 = a.lerp(mid, t).lerp(mid.lerp(b, t), t)
		next.y = maxf(next.y, floor_y)
		var d: Vector3 = next - prev
		var length: float = maxf(d.length(), 0.001)
		var up: Vector3 = d / length
		var side: Vector3 = up.cross(Vector3.FORWARD if absf(up.z) < 0.9 else Vector3.RIGHT).normalized()
		_segs[i].global_transform = Transform3D(Basis(side, up * (length * 1.08), side.cross(up)), (prev + next) * 0.5)
		prev = next
