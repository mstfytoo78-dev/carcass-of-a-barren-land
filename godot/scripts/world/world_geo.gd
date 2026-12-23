# WorldGeo V1.0.0
# By Jv Perm
# 03-19-2000
extends RefCounted
class_name WorldGeo

var vs := PackedVector3Array()
var ns := PackedVector3Array()
var cs := PackedColorArray()

static func hex(c: int) -> Color:
	return Color(float((c >> 16) & 255) / 255.0, float((c >> 8) & 255) / 255.0, float(c & 255) / 255.0)

static func make_basis(o: Dictionary) -> Basis:
	var b := Basis()
	var rx: float = o.get("rx", 0.0)
	var ry: float = o.get("ry", 0.0)
	var rz: float = o.get("rz", 0.0)
	if rx != 0.0:
		b = Basis(Vector3.RIGHT, rx) * b
	if ry != 0.0:
		b = Basis(Vector3.UP, ry) * b
	if rz != 0.0:
		b = Basis(Vector3.BACK, rz) * b
	return b

func _tri(a: Vector3, b: Vector3, c: Vector3, n: Vector3, col: Color) -> void:
	vs.append(a)
	vs.append(c)
	vs.append(b)
	ns.append(n)
	ns.append(n)
	ns.append(n)
	cs.append(col)
	cs.append(col)
	cs.append(col)

func _emit(tris: Array, color: int, o: Dictionary, smooth: bool = false) -> void:
	var base := hex(color)
	var vary: float = o.get("vary", 0.0)
	var seed_v: int = int(o.get("seed", 1))
	var bas := make_basis(o)
	var off := Vector3(o.get("x", 0.0), o.get("y", 0.0), o.get("z", 0.0))
	var sc := Vector3(o.get("sx", 1.0), o.get("sy", 1.0), o.get("sz", 1.0))
	var jit: float = o.get("jit", 0.0)
	var n_tri: int = tris.size() / 3
	for t in n_tri:
		var p: Array = []
		for k in 3:
			var v: Vector3 = tris[t * 3 + k]
			if jit > 0.0:
				var kx: int = int(roundf(v.x * 100.0))
				var ky: int = int(roundf(v.y * 100.0))
				var kz: int = int(roundf(v.z * 100.0))
				v += Vector3(WorldNoise.hash2(kx + ky * 7, kz, seed_v) - 0.5, WorldNoise.hash2(ky, kz + kx * 3, seed_v + 1) - 0.5, WorldNoise.hash2(kz + 11, kx - ky, seed_v + 2) - 0.5) * jit
			v = v * sc
			p.append(bas * v + off)
		var n: Vector3 = ((p[1] - p[0]).cross(p[2] - p[0]))
		if n.length() < 1e-9:
			continue
		n = n.normalized()
		var f: float = 1.0 + (WorldNoise.hash2(vs.size() / 3, seed_v, 9) - 0.5) * vary if vary > 0.0 else 1.0
		_tri(p[0], p[1], p[2], n, Color(base.r * f, base.g * f, base.b * f))

func box(w: float, h: float, d: float, color: int, o: Dictionary = {}) -> void:
	var x := w * 0.5
	var y := h * 0.5
	var z := d * 0.5
	var c := [
		Vector3(-x, -y, -z), Vector3(x, -y, -z), Vector3(x, y, -z), Vector3(-x, y, -z),
		Vector3(-x, -y, z), Vector3(x, -y, z), Vector3(x, y, z), Vector3(-x, y, z)]
	var faces := [[1, 2, 6, 5], [4, 7, 3, 0], [3, 7, 6, 2], [0, 1, 5, 4], [5, 6, 7, 4], [0, 3, 2, 1]]
	var tris: Array = []
	for f in faces:
		tris.append_array([c[f[0]], c[f[1]], c[f[2]], c[f[0]], c[f[2]], c[f[3]]])
	_emit(tris, color, o)

func prism(hw: float, h: float, length: float, color: int, o: Dictionary = {}) -> void:
	var L := length * 0.5
	var A := Vector3(-L, 0, -hw)
	var B := Vector3(-L, 0, hw)
	var C := Vector3(-L, h, 0)
	var A2 := Vector3(L, 0, -hw)
	var B2 := Vector3(L, 0, hw)
	var C2 := Vector3(L, h, 0)
	_emit([A, B, C, A2, C2, B2, A, A2, B2, A, B2, B, A, C, C2, A, C2, A2, B, B2, C2, B, C2, C], color, o)

func cyl(rt: float, rb: float, h: float, seg: int, color: int, o: Dictionary = {}) -> void:
	var tris: Array = []
	var hy := h * 0.5
	for i in seg:
		var a0 := TAU * float(i) / float(seg)
		var a1 := TAU * float(i + 1) / float(seg)
		var t0 := Vector3(sin(a0) * rt, hy, cos(a0) * rt)
		var t1 := Vector3(sin(a1) * rt, hy, cos(a1) * rt)
		var b0 := Vector3(sin(a0) * rb, -hy, cos(a0) * rb)
		var b1 := Vector3(sin(a1) * rb, -hy, cos(a1) * rb)
		tris.append_array([t0, b0, b1, t0, b1, t1])
		if rt > 0.0:
			tris.append_array([Vector3(0, hy, 0), t0, t1])
		if rb > 0.0:
			tris.append_array([Vector3(0, -hy, 0), b1, b0])
	_emit(tris, color, o)

func sphere(r: float, seg: int, rings: int, color: int, o: Dictionary = {}) -> void:
	var tris: Array = []
	for j in rings:
		var p0 := PI * float(j) / float(rings)
		var p1 := PI * float(j + 1) / float(rings)
		for i in seg:
			var a0 := TAU * float(i) / float(seg)
			var a1 := TAU * float(i + 1) / float(seg)
			var v00 := Vector3(sin(p0) * cos(a0), cos(p0), sin(p0) * sin(a0)) * r
			var v01 := Vector3(sin(p0) * cos(a1), cos(p0), sin(p0) * sin(a1)) * r
			var v10 := Vector3(sin(p1) * cos(a0), cos(p1), sin(p1) * sin(a0)) * r
			var v11 := Vector3(sin(p1) * cos(a1), cos(p1), sin(p1) * sin(a1)) * r
			tris.append_array([v00, v11, v10, v00, v01, v11])
	_emit(tris, color, o)

func to_mesh() -> ArrayMesh:
	var m := ArrayMesh.new()
	if vs.is_empty():
		return m
	var arr := []
	arr.resize(Mesh.ARRAY_MAX)
	arr[Mesh.ARRAY_VERTEX] = vs
	arr[Mesh.ARRAY_NORMAL] = ns
	arr[Mesh.ARRAY_COLOR] = cs
	m.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arr)
	return m

static func vc_material(rough: float = 0.88, metal: float = 0.0) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.vertex_color_use_as_albedo = true
	m.vertex_color_is_srgb = true
	m.roughness = rough
	m.metallic = metal
	return m
