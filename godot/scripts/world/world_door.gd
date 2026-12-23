# WorldDoor V1.0.0
# By Jv Perm
# 03-19-2000
extends Node3D
class_name WorldDoor

var w: float = 1.4
var h: float = 2.16
var iron: bool = false
var hp: float = 160.0
var max_hp: float = 160.0
var open: bool = false
var broken: bool = false
var struct_ref = null
var _pivot: Node3D
var _body: StaticBody3D
var _ang: float = 0.0
var _target: float = 0.0

static func leaf_mesh(w_: float, h_: float, iron_: bool) -> ArrayMesh:
	var g := WorldGeo.new()
	var dc: int = 0x52606d if iron_ else 0x7b5230
	var dt: int = 0x2d3740 if iron_ else 0x4b311b
	var knob: int = 0xcbd5e1 if iron_ else 0xd9a441
	g.box(w_, h_, 0.10, dc, {x = w_ / 2, y = h_ / 2, vary = 0.04 if iron_ else 0.11})
	g.box(w_ + 0.02, 0.12, 0.13, dt, {x = w_ / 2, y = 0.28})
	g.box(w_ + 0.02, 0.12, 0.13, dt, {x = w_ / 2, y = h_ - 0.28})
	g.box(0.24, 0.09, 0.14, 0x22262b, {x = 0.12, y = 0.42})
	g.box(0.24, 0.09, 0.14, 0x22262b, {x = 0.12, y = h_ - 0.42})
	g.box(0.15, 0.06, 0.24, knob, {x = w_ - 0.16, y = 1.02})
	if iron_:
		g.box(w_ + 0.02, 0.13, 0.14, dt, {x = w_ / 2, y = h_ * 0.50})
		g.box(0.10, h_, 0.13, dt, {x = 0.05, y = h_ / 2})
		g.box(0.10, h_, 0.13, dt, {x = w_ - 0.05, y = h_ / 2})
		g.box(0.40, 0.22, 0.14, 0x11161c, {x = w_ / 2, y = minf(h_ - 0.48, 1.56)})
	else:
		g.box(w_ * 0.92, 0.10, 0.12, dt, {x = w_ / 2, y = h_ * 0.52, rz = 0.68})
		g.box(0.05, h_ - 0.12, 0.12, dt, {x = w_ * 0.33, y = h_ / 2})
		g.box(0.05, h_ - 0.12, 0.12, dt, {x = w_ * 0.67, y = h_ / 2})
	return g.to_mesh()

func setup(w_: float, h_: float, is_iron: bool, hp_v: float = -1.0) -> void:
	w = w_
	h = h_
	iron = is_iron
	max_hp = 1e9 if iron else 160.0
	hp = max_hp if hp_v < 0.0 else hp_v
	_pivot = Node3D.new()
	_pivot.position = Vector3(-w * 0.5, 0, 0)
	add_child(_pivot)
	var mi := MeshInstance3D.new()
	mi.mesh = leaf_mesh(w, h, iron)
	mi.material_override = WorldGeo.vc_material(0.42 if iron else 0.88, 0.6 if iron else 0.05)
	_pivot.add_child(mi)
	_body = StaticBody3D.new()
	_body.collision_layer = 1
	var cs := CollisionShape3D.new()
	var bs := BoxShape3D.new()
	bs.size = Vector3(w, h, 0.14)
	cs.shape = bs
	cs.position = Vector3(w * 0.5, h * 0.5, 0)
	_body.add_child(cs)
	_body.set_meta("door", self)
	_pivot.add_child(_body)

func toggle() -> void:
	if broken:
		return
	open = not open
	_target = -1.75 if open else 0.0
	_body.collision_layer = 0 if open else 1

func damage(amt: float) -> bool:
	if iron or broken:
		return false
	hp -= amt
	if hp <= 0.0:
		broken = true
		_body.collision_layer = 0
		_body.queue_free()
		_pivot.visible = false
		return true
	return false

func force_state(hp_v: float, open_v: bool, broken_v: bool) -> void:
	hp = hp_v
	if broken_v and not broken:
		broken = true
		_body.collision_layer = 0
		_body.queue_free()
		_pivot.visible = false
	elif not broken_v:
		open = open_v
		_target = -1.75 if open else 0.0
		_ang = _target
		_pivot.rotation.y = _ang
		_body.collision_layer = 0 if open else 1

func _process(dt: float) -> void:
	if absf(_ang - _target) > 0.001:
		_ang = move_toward(_ang, _target, dt * 4.5)
		_pivot.rotation.y = _ang
