extends Node3D
class_name GroundTracks

# Ground Tracks V1.0.0
# By Jv Perm
# 03-19-2000
# Tyre tracks and boot prints pressed into sand and snow: two ring buffers of
# normal-mapped quads laid along the terrain.

const MAX_TYRES := 720
const MAX_FEET := 220
const SAND_PRINT := Color(0.50, 0.37, 0.18)
const SNOW_PRINT := Color(0.48, 0.58, 0.76)

var terrain: WorldTerrain
var _tyres: MultiMesh
var _feet: MultiMesh
var tyre_count: int = 0
var foot_count: int = 0
var _foot_side: float = 1.0

func setup(t: WorldTerrain) -> void:
	terrain = t
	_tyres = _make(MAX_TYRES, _tyre_height(), Vector2(0.38, 1.0))
	_feet = _make(MAX_FEET, _boot_height(), Vector2(0.18, 0.36))

func _tyre_height() -> Image:
	var img := Image.create(32, 64, false, Image.FORMAT_L8)
	for y in 64:
		for x in 32:
			var u: float = (x + 0.5) / 32.0
			var edge: float = smoothstep(0.0, 0.14, u) * smoothstep(1.0, 0.86, u)
			var chevron: float = fposmod(y / 64.0 * 6.0 + absf(u - 0.5) * 1.6, 1.0)
			var deep: float = edge * (0.95 if chevron < 0.55 else 0.45)
			img.set_pixel(x, y, Color(deep, deep, deep))
	return img

func _boot_height() -> Image:
	var img := Image.create(32, 64, false, Image.FORMAT_L8)
	for y in 64:
		for x in 32:
			var p := Vector2((x + 0.5) / 32.0 - 0.5, (y + 0.5) / 64.0)
			var sole: float = 1.0 - Vector2(p.x / 0.46, (p.y - 0.34) / 0.33).length()
			var heel: float = 1.0 - Vector2(p.x / 0.38, (p.y - 0.81) / 0.17).length()
			var deep: float = clampf(maxf(sole, heel) * 3.5, 0.0, 1.0)
			if deep > 0.5 and y % 7 < 2:
				deep *= 0.6
			img.set_pixel(x, y, Color(deep, deep, deep))
	return img

func _make(count: int, height: Image, size: Vector2) -> MultiMesh:
	var w: int = height.get_width()
	var h: int = height.get_height()
	var albedo := Image.create(w, h, false, Image.FORMAT_RGBA8)
	for y in h:
		for x in w:
			albedo.set_pixel(x, y, Color(1.0, 1.0, 1.0, height.get_pixel(x, y).r * 0.62))
	albedo.generate_mipmaps()
	var normal := height.duplicate() as Image
	normal.bump_map_to_normal_map(5.0)
	normal.generate_mipmaps()

	var mat := StandardMaterial3D.new()
	mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	mat.albedo_texture = ImageTexture.create_from_image(albedo)
	mat.vertex_color_use_as_albedo = true
	mat.normal_enabled = true
	mat.normal_texture = ImageTexture.create_from_image(normal)
	mat.normal_scale = 1.6
	mat.roughness = 1.0
	mat.render_priority = -2

	var quad := PlaneMesh.new()
	quad.size = size
	quad.material = mat

	var mm := MultiMesh.new()
	mm.transform_format = MultiMesh.TRANSFORM_3D
	mm.use_colors = true
	mm.mesh = quad
	mm.instance_count = count
	mm.visible_instance_count = 0

	var node := MultiMeshInstance3D.new()
	node.multimesh = mm
	node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	# Instances are spread over the whole map, so never cull them as one box.
	node.custom_aabb = AABB(Vector3(-500.0, -20.0, -500.0), Vector3(1000.0, 140.0, 1000.0))
	add_child(node)
	return mm

func _lay(mm: MultiMesh, idx: int, at: Vector3, yaw: float, stretch: float, col: Color) -> void:
	var gy: float = terrain.get_height(at.x, at.z)
	var up := Vector3(terrain.get_height(at.x - 0.6, at.z) - terrain.get_height(at.x + 0.6, at.z), 1.2, terrain.get_height(at.x, at.z - 0.6) - terrain.get_height(at.x, at.z + 0.6)).normalized()
	var fwd := Vector3(sin(yaw), 0.0, cos(yaw))
	var side: Vector3 = up.cross(fwd).normalized()
	var basis := Basis(side, up, side.cross(up) * stretch)
	var slot: int = idx % mm.instance_count
	mm.set_instance_transform(slot, Transform3D(basis, Vector3(at.x, gy + 0.035, at.z)))
	mm.set_instance_color(slot, col)
	mm.visible_instance_count = mini(idx + 1, mm.instance_count)

func add_tyre(at: Vector3, yaw: float, length: float, snow: bool) -> void:
	var mid := at - Vector3(sin(yaw), 0.0, cos(yaw)) * length * 0.5
	_lay(_tyres, tyre_count, mid, yaw, length * 1.08, SNOW_PRINT if snow else SAND_PRINT)
	tyre_count += 1

func add_foot(at: Vector3, yaw: float, snow: bool) -> void:
	_foot_side = -_foot_side
	var side := Vector3(cos(yaw), 0.0, -sin(yaw)) * 0.13 * _foot_side
	_lay(_feet, foot_count, at + side, yaw + PI, 1.0, SNOW_PRINT if snow else SAND_PRINT)
	foot_count += 1
