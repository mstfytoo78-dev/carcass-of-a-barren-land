extends Node3D
class_name ZombieRagdoll

# True Articulated Multi-Limb Jolt Physics Ragdoll (6 RigidBody3D segments + 5 ConeTwistJoint3D joints)
# Reacts dynamically to bullet hit location, explosions, car impacts, slopes, stairs & walls!

static var _active_ragdolls: Array[ZombieRagdoll] = []
const MAX_RAGDOLLS: int = 10

var _life: float = 18.0
var _bodies: Dictionary = {}

static func spawn(parent: Node, origin: Vector3, yaw: float, scale_mult: float, colors: Dictionary, hit_part: String, impulse: Vector3, hit_offset: Vector3 = Vector3.ZERO, sever: String = "") -> ZombieRagdoll:
	# Prune oldest ragdolls to stay locked at 60 FPS on mobile
	while _active_ragdolls.size() >= MAX_RAGDOLLS:
		var old = _active_ragdolls.pop_front()
		if is_instance_valid(old):
			old.queue_free()

	var rd := ZombieRagdoll.new()
	parent.add_child(rd)
	rd._build(origin, yaw, scale_mult, colors, hit_part, impulse, hit_offset, sever)
	_active_ragdolls.append(rd)
	return rd

func _make_mat(col: Color, rough: float = 0.85) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = col
	m.roughness = rough
	return m

func _add_limb(limb_name: String, local_pos: Vector3, size: Vector3, mass: float, mat: Material, basis_rot: Basis, world_origin: Vector3) -> RigidBody3D:
	var rb := RigidBody3D.new()
	rb.name = limb_name
	rb.mass = mass
	rb.linear_damp = 0.25
	rb.angular_damp = 1.6
	rb.continuous_cd = true
	rb.collision_layer = 8 # Layer 4: PropsAndRagdolls
	rb.collision_mask = 1 | 8 | 16 # World + Props/Ragdolls + Vehicle

	var phys_mat := PhysicsMaterial.new()
	phys_mat.friction = 0.78
	phys_mat.bounce = 0.14
	rb.physics_material_override = phys_mat

	var col := CollisionShape3D.new()
	var shape := BoxShape3D.new()
	shape.size = size
	col.shape = shape
	rb.add_child(col)

	var mi := MeshInstance3D.new()
	var bm := BoxMesh.new()
	bm.size = size
	mi.mesh = bm
	mi.material_override = mat
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON
	rb.add_child(mi)

	add_child(rb)
	rb.global_transform = Transform3D(basis_rot, world_origin + basis_rot * local_pos)
	_bodies[limb_name] = rb
	return rb

func _add_joint(body_a: RigidBody3D, body_b: RigidBody3D, world_anchor: Vector3, swing_deg: float, twist_deg: float) -> void:
	var j := ConeTwistJoint3D.new()
	j.exclude_nodes_from_collision = true
	j.swing_span = deg_to_rad(swing_deg)
	j.twist_span = deg_to_rad(twist_deg)
	j.softness = 0.85
	j.relaxation = 0.8
	add_child(j)
	j.global_position = world_anchor
	j.node_a = j.get_path_to(body_a)
	j.node_b = j.get_path_to(body_b)

func _build(origin: Vector3, yaw: float, sc: float, colors: Dictionary, hit_part: String, impulse: Vector3, hit_offset: Vector3, sever: String = "") -> void:
	var rot := Basis(Vector3.UP, yaw)
	var mat_skin := _make_mat(colors.get("skin", Color(0.36, 0.48, 0.34)), 0.78)
	var mat_shirt := _make_mat(colors.get("shirt", Color(0.24, 0.28, 0.25)), 0.88)
	var mat_pants := _make_mat(colors.get("pants", Color(0.18, 0.20, 0.24)), 0.90)

	var torso := _add_limb("torso", Vector3(0.0, 1.12 * sc, 0.0), Vector3(0.46, 0.60, 0.26) * sc, 24.0 * sc, mat_shirt, rot, origin)
	var head := _add_limb("head", Vector3(0.0, 1.58 * sc, 0.0), Vector3(0.28, 0.28, 0.28) * sc, 5.0 * sc, mat_skin, rot, origin)
	var arm_l := _add_limb("arm_l", Vector3(-0.34 * sc, 1.12 * sc, 0.0), Vector3(0.14, 0.56, 0.14) * sc, 4.5 * sc, mat_skin, rot, origin)
	var arm_r := _add_limb("arm_r", Vector3(0.34 * sc, 1.12 * sc, 0.0), Vector3(0.14, 0.56, 0.14) * sc, 4.5 * sc, mat_skin, rot, origin)
	var leg_l := _add_limb("leg_l", Vector3(-0.14 * sc, 0.42 * sc, 0.0), Vector3(0.17, 0.76, 0.18) * sc, 9.5 * sc, mat_pants, rot, origin)
	var leg_r := _add_limb("leg_r", Vector3(0.14 * sc, 0.42 * sc, 0.0), Vector3(0.17, 0.76, 0.18) * sc, 9.5 * sc, mat_pants, rot, origin)

	# A severed limb (from a heavy melee swing, an explosion or a roadkill) is left
	# without its joint, so it flies free of the body instead of staying attached.
	if sever != "head":
		_add_joint(torso, head, origin + rot * Vector3(0.0, 1.43 * sc, 0.0), 42.0, 35.0)
	if sever != "arm_l":
		_add_joint(torso, arm_l, origin + rot * Vector3(-0.27 * sc, 1.36 * sc, 0.0), 85.0, 50.0)
	if sever != "arm_r":
		_add_joint(torso, arm_r, origin + rot * Vector3(0.27 * sc, 1.36 * sc, 0.0), 85.0, 50.0)
	_add_joint(torso, leg_l, origin + rot * Vector3(-0.14 * sc, 0.80 * sc, 0.0), 75.0, 30.0)
	_add_joint(torso, leg_r, origin + rot * Vector3(0.14 * sc, 0.80 * sc, 0.0), 75.0, 30.0)

	# Apply real directional physics impulse to struck part + momentum to torso!
	var imp: Vector3 = impulse
	if imp.length() > 950.0:
		imp = imp.normalized() * 950.0
	if hit_part == "head" and is_instance_valid(head):
		head.apply_impulse(imp * 0.42)
		torso.apply_impulse(imp * 0.58, hit_offset)
	else:
		torso.apply_impulse(imp * 0.75, hit_offset)
		head.apply_impulse(imp * 0.15)
		arm_l.apply_impulse(imp * 0.05)
		arm_r.apply_impulse(imp * 0.05)

	if sever != "" and _bodies.has(sever):
		var limb: RigidBody3D = _bodies[sever]
		var away: Vector3 = (limb.global_position - torso.global_position)
		away = (away if away.length() > 0.01 else Vector3(randf_range(-1.0, 1.0), 0.0, randf_range(-1.0, 1.0))).normalized()
		limb.apply_central_impulse(away * 260.0 * sc + Vector3(0.0, 95.0 * sc, 0.0))
		var owner: Node = get_parent()
		if owner != null and owner.has_method("spawn_blood_pool"):
			owner.spawn_blood_pool(limb.global_position, 0.55 * sc)
		if owner != null and owner.has_method("spawn_impact_burst"):
			owner.spawn_impact_burst(limb.global_position, Color(0.70, 0.02, 0.02), 9)

func apply_blast(center: Vector3, radius: float, force: float) -> void:
	for k in _bodies.keys():
		var rb: RigidBody3D = _bodies[k]
		if not is_instance_valid(rb):
			continue
		var diff: Vector3 = rb.global_position - center
		var d: float = diff.length()
		if d < radius and d > 0.05:
			var falloff: float = 1.0 - (d / radius)
			var dir: Vector3 = (diff / d + Vector3(0.0, 0.55, 0.0)).normalized()
			rb.apply_central_impulse(dir * force * falloff * (rb.mass / 12.0))

func _process(delta: float) -> void:
	_life -= delta
	if _life <= 0.0:
		queue_free()

# However a body is removed, it must leave the list or the next kill trips on it.
func _exit_tree() -> void:
	_active_ragdolls.erase(self)
