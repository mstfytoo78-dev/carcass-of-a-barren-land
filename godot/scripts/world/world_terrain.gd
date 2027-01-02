# WorldTerrain V1.0.0
# By Jv Perm
# 03-19-2000
extends RefCounted
class_name WorldTerrain

const HALF := 500.0
const WORLD := 1000.0
const WATER := -3.0
const LIMIT := 475.0
const N := 220

# The castle valley beyond the northern mountains, reached up road B.
const CASTLE_X := -37.545 # fb(-HALF)
const CASTLE_Z := -660.0
const CASTLE_H := 22.0
const EXT_I0 := 69
const EXT_NX := 65
const EXT_NZ := 66
var ext_heights := PackedFloat32Array()
var ext_x0 := 0.0
var ext_z0 := 0.0
var pass_h0 := 0.0

var seed_v: int
var n1: WorldNoise.Simplex
var n2: WorldNoise.Simplex
var n3: WorldNoise.Simplex
var n4: WorldNoise.Simplex
var cell: float = WORLD / float(N)
var heights := PackedFloat32Array()
var sites: Array = []
var cave_sites: Array = []
var clear_zones: Array = []
var road_points: Array = []

# A level parking pad around the spawn, for the vehicle fleet.
const PAD_AT := Vector2(1.5, 9.0)
var pad := false
var pad_h := 0.0

func _init(sd: int, with_pad: bool = false) -> void:
	seed_v = sd
	var r := WorldNoise.Rng.new(sd)
	n1 = WorldNoise.Simplex.new(r)
	n2 = WorldNoise.Simplex.new(r)
	n3 = WorldNoise.Simplex.new(r)
	n4 = WorldNoise.Simplex.new(r)
	var cm0 := _components(fb(-350.0), -350.0)
	pass_h0 = maxf(cm0.y, WATER + 1.5)
	_pick_sites()
	_pick_caves()
	if with_pad:
		var sum := 0.0
		for k in 16:
			var a: float = TAU * k / 16.0
			sum += height(PAD_AT.x + sin(a) * 22.0, PAD_AT.y + cos(a) * 22.0)
		pad_h = clampf(sum / 16.0, WATER + 2.2, 30.0)
		pad = true
	heights.resize((N + 1) * (N + 1))
	for j in N + 1:
		for i in N + 1:
			heights[j * (N + 1) + i] = height(-HALF + i * cell, -HALF + j * cell)
	ext_x0 = -HALF + EXT_I0 * cell
	ext_z0 = -HALF - EXT_NZ * cell
	ext_heights.resize((EXT_NX + 1) * (EXT_NZ + 1))
	for j in EXT_NZ + 1:
		for i in EXT_NX + 1:
			ext_heights[j * (EXT_NX + 1) + i] = height(ext_x0 + i * cell, ext_z0 + j * cell)

static func fa(x: float) -> float:
	return 110.0 * sin(x * 0.006 + 0.5) + 35.0 * sin(x * 0.017 + 1.3)
static func dfa(x: float) -> float:
	return 0.66 * cos(x * 0.006 + 0.5) + 0.595 * cos(x * 0.017 + 1.3)
static func fb(z: float) -> float:
	return 80.0 * sin(z * 0.007 + 2.0) + 30.0 * sin(z * 0.019) + 40.0
static func dfb(z: float) -> float:
	return 0.56 * cos(z * 0.007 + 2.0) + 0.57 * cos(z * 0.019)

func road_dist(x: float, z: float) -> float:
	var a: float = absf(z - fa(x)) / sqrt(1.0 + dfa(x) * dfa(x))
	var bz: float = maxf(z, -HALF)
	var b: float = absf(x - fb(bz)) / sqrt(1.0 + dfb(bz) * dfb(bz))
	if z < CASTLE_Z + 48.0:
		b = 9999.0
	return minf(a, b)

# The pass up to the castle and the level ground it stands on.
func _castle_shape(x: float, z: float, h: float) -> float:
	if z > -340.0:
		return h
	var cx: float = fb(maxf(z, -HALF))
	var t: float = smoothstep(0.0, 1.0, clampf((-350.0 - z) / 230.0, 0.0, 1.0))
	var k: float = (1.0 - smoothstep(12.0, 36.0, absf(x - cx))) * smoothstep(-340.0, -380.0, z) * smoothstep(-640.0, -600.0, z)
	h = lerpf(h, lerpf(pass_h0, CASTLE_H, t), k)
	var dx: float = maxf(absf(x - CASTLE_X) - 52.0, 0.0)
	var dz: float = maxf(maxf(-722.0 - z, z + 592.0), 0.0)
	return lerpf(h, CASTLE_H, 1.0 - smoothstep(0.0, 40.0, sqrt(dx * dx + dz * dz)))

# The walkable land: the old square plus the castle valley on its north side.
static func clamp_playable(p: Vector3) -> Vector3:
	if absf(p.x) <= LIMIT and absf(p.z) <= LIMIT:
		return p
	if absf(p.x - CASTLE_X) <= 52.0 and p.z >= -722.0 and p.z <= -440.0:
		return p
	var a := Vector3(clampf(p.x, -LIMIT, LIMIT), p.y, clampf(p.z, -LIMIT, LIMIT))
	var b := Vector3(clampf(p.x, CASTLE_X - 52.0, CASTLE_X + 52.0), p.y, clampf(p.z, -722.0, -440.0))
	return a if a.distance_squared_to(p) <= b.distance_squared_to(p) else b

func _components(x: float, z: float) -> Vector2:
	var c: float = n1.fbm(x * 0.0022, z * 0.0022)
	var hills: float = n2.fbm(x * 0.009, z * 0.009)
	var detail: float = n3.at(x * 0.06, z * 0.06)
	var rid: float = 1.0 - absf(n4.at(x * 0.004, z * 0.004))
	var e: float = maxf(absf(x), absf(z)) / HALF
	var base: float = c * 42.0 + 5.0 + smoothstep(0.15, 0.55, c) * rid * rid * 38.0 + smoothstep(0.78, 0.98, e) * 75.0
	return Vector2(base + hills * 8.0 + detail * 0.5, base + hills * 2.5)

func height(x: float, z: float) -> float:
	var cm := _components(x, z)
	var rd: float = road_dist(x, z)
	var h: float = lerpf(maxf(cm.y, WATER + 1.3), cm.x, smoothstep(5.0, 15.0, rd))
	h = _castle_shape(x, z, h)
	for s in sites:
		var dx: float = x - s.x
		var dz: float = z - s.z
		var d: float = sqrt(dx * dx + dz * dz)
		# A forecourt is wider than its clearing, so it levels further out.
		var flat: float = s.get("flat", s.r)
		var blend: float = s.get("blend", 10.0)
		if d < flat + blend:
			h = lerpf(s.h, h, smoothstep(flat, flat + blend, d))
	if pad:
		var pd: float = Vector2(x, z).distance_to(PAD_AT)
		if pd < 46.0:
			h = lerpf(pad_h, h, smoothstep(17.0, 46.0, pd))
	for cs in cave_sites:
		var front: float = Vector2(x - cs.x - sin(cs.rot) * 4.0, z - cs.z - cos(cs.rot) * 4.0).length()
		if front < 14.0:
			h = lerpf(cs.h - 0.05, h, smoothstep(6.5, 14.0, front))
	return h

func biome_weights(x: float, z: float) -> Vector2:
	var warp: float = n4.at(x * 0.0024, z * 0.0024) * 65.0
	var snow: float = smoothstep(-75.0, -175.0, z + warp)
	var desert: float = smoothstep(80.0, 185.0, z - warp * 0.75 + x * 0.35) * (1.0 - snow)
	return Vector2(snow, desert)

func biome_at(x: float, z: float) -> String:
	var w := biome_weights(x, z)
	if w.x > 0.52:
		return "snow"
	if w.y > 0.52:
		return "desert"
	return "forest"

func _try_add(px: float, pz: float, rot: float, type: String, r: float) -> bool:
	if absf(px) > 400.0 or absf(pz) > 400.0:
		return false
	for s in sites:
		if Vector2(s.x - px, s.z - pz).length() < s.r + r + 12.0:
			return false
	if road_dist(px, pz) < r + 4.0:
		return false
	var cm := _components(px, pz)
	var rd: float = road_dist(px, pz)
	var h: float = _castle_shape(px, pz, lerpf(maxf(cm.y, WATER + 1.3), cm.x, smoothstep(5.0, 15.0, rd)))
	if h < WATER + 2.2 or h > 42.0:
		return false
	sites.append({"x": px, "z": pz, "rot": rot, "type": type, "r": r, "h": h + 0.15})
	if type == "station":
		sites[-1].merge({"flat": 16.0, "blend": 8.0})
	clear_zones.append({"x": px, "z": pz, "r": r + 2.5})
	return true

static func snap(a: float) -> float:
	return roundf(a / (PI / 2.0)) * (PI / 2.0)

func _pick_sites() -> void:
	var rng := WorldNoise.Rng.new(seed_v + 77)
	var mega := [
		[55.0, fa(55.0) + 34.0, PI],
		[-145.0, fa(-145.0) - 34.0, 0.0],
		[fb(-215.0) + 36.0, -215.0, -PI / 2.0],
		[fb(215.0) - 36.0, 215.0, PI / 2.0],
		[210.0, fa(210.0) + 34.0, PI],
	]
	for m in mega:
		if not _try_add(m[0], m[1], snap(m[2]), "mega", 13.0):
			for o in [[25, 0], [-25, 0], [0, 28], [0, -28], [45, 25], [-45, -25]]:
				if _try_add(m[0] + o[0], m[1] + o[1], snap(m[2]), "mega", 13.0):
					break
	for z in [-300.0, 300.0, -220.0, 220.0, -150.0, 150.0]:
		var ok := false
		for side in [1.0, -1.0]:
			if _try_add(fb(z) + side * 48.0, z, 0.0, "camp", 20.0):
				ok = true
				break
		if ok:
			break
	for x in [140.0, -160.0, 260.0, -260.0]:
		var z0: float = fa(x)
		if _try_add(x, z0 + 22.0, PI, "station", 9.0) or _try_add(x, z0 - 22.0, 0.0, "station", 9.0):
			break
	for w in [[-110.0, 90.0], [180.0, -130.0], [-240.0, -180.0], [95.0, 220.0]]:
		_try_add(w[0], w[1], snap(rng.next() * PI * 2.0), "warehouse", 10.0)
	var x := -400.0
	while x < 400.0:
		var z0: float = fa(x)
		var d: float = dfa(x)
		var ln: float = sqrt(1.0 + d * d)
		var side: float = -1.0 if rng.next() < 0.5 else 1.0
		var nx: float = -d / ln * side
		var nz: float = 1.0 / ln * side
		var kind := "ruin" if rng.next() < 0.55 else "house"
		_try_add(x + nx * 18.0, z0 + nz * 18.0, snap(atan2(-nx, -nz)), kind, 6.5)
		x += 38.0 + rng.next() * 42.0
	var zz := -400.0
	while zz < 400.0:
		var x0: float = fb(zz)
		var d2: float = dfb(zz)
		var ln2: float = sqrt(1.0 + d2 * d2)
		var side2: float = -1.0 if rng.next() < 0.5 else 1.0
		var nx2: float = 1.0 / ln2 * side2
		var nz2: float = -d2 / ln2 * side2
		var kind2 := "ruin" if rng.next() < 0.55 else "house"
		_try_add(x0 + nx2 * 18.0, zz + nz2 * 18.0, snap(atan2(-nx2, -nz2)), kind2, 6.5)
		zz += 40.0 + rng.next() * 45.0
	var found := false
	for off in [25.0, 32.0, 40.0, 50.0, 62.0]:
		for tx in [34.0, 52.0, 18.0, 70.0, 4.0, 88.0, -16.0, -34.0, 106.0, -52.0]:
			var z1: float = fa(tx)
			if _try_add(tx, z1 - off, 0.0, "trader", 7.0) or _try_add(tx, z1 + off, 0.0, "trader", 7.0):
				found = true
				break
		if found:
			break
	clear_zones.append({"x": 0.0, "z": 10.0, "r": 17.0})

# Five fixed cave-mouth candidates (mirrors js/terrain.js's caveTargets),
# accepted when clear of other sites/roads and not underwater. Interior
# geometry is built by WorldBuildings; this just records where each mouth is.
func _pick_caves() -> void:
	var targets := [
		[78.0, fa(78.0) - 52.0, 0.0],
		[-175.0, -245.0, 0.0],
		[220.0, 210.0, PI],
		[-235.0, 135.0, PI / 2.0],
		[185.0, -165.0, -PI / 2.0],
	]
	for t in targets:
		var cx: float = t[0]
		var cz: float = t[1]
		var rot: float = t[2]
		var ok := true
		for s in sites:
			if Vector2(s.x - cx, s.z - cz).length() < float(s.r) + 20.0:
				ok = false
				break
		if ok:
			for cs in cave_sites:
				if Vector2(cs.x - cx, cs.z - cz).length() < 90.0:
					ok = false
					break
		if ok and road_dist(cx, cz) < 14.0:
			ok = false
		var h: float = height(cx, cz)
		if ok and h < WATER + 2.0:
			ok = false
		if ok:
			cave_sites.append({"x": cx, "z": cz, "rot": _open_side(cx, cz, h, rot), "h": h})

# Turns a cave mouth toward whichever side the ground rises least.
func _open_side(x: float, z: float, h: float, first: float) -> float:
	var best: float = first
	var least := 1e9
	for i in 8:
		var a: float = first + i * PI * 0.25
		var cost := 0.0
		for k in [4.0, 8.0, 12.0, 16.0]:
			var d: float = height(x + sin(a) * k, z + cos(a) * k) - h
			cost += d * 2.0 if d > 0.0 else -d
		if cost < least:
			least = cost
			best = a
	return best

func get_height(x: float, z: float) -> float:
	if z < -HALF and not ext_heights.is_empty():
		return _sample(ext_heights, EXT_NX, EXT_NZ, (x - ext_x0) / cell, (z - ext_z0) / cell)
	return _sample(heights, N, N, (x + HALF) / cell, (z + HALF) / cell)

static func _sample(hs: PackedFloat32Array, nx: int, nz: int, gx: float, gz: float) -> float:
	var fx: float = clampf(gx, 0.0, nx - 0.0001)
	var fz: float = clampf(gz, 0.0, nz - 0.0001)
	var i: int = int(fx)
	var j: int = int(fz)
	var u: float = fx - i
	var v: float = fz - j
	var w: int = nx + 1
	var ha: float = hs[j * w + i]
	var hb: float = hs[j * w + i + 1]
	var hc: float = hs[(j + 1) * w + i]
	var hd: float = hs[(j + 1) * w + i + 1]
	if u + v <= 1.0:
		return ha + (hb - ha) * u + (hc - ha) * v
	return hd + (hc - hd) * (1.0 - u) + (hb - hd) * (1.0 - v)

func slope(x: float, z: float) -> float:
	var e := 1.5
	var dx: float = get_height(x + e, z) - get_height(x - e, z)
	var dz: float = get_height(x, z + e) - get_height(x, z - e)
	return sqrt(dx * dx + dz * dz) / (2.0 * e)

func is_clear(x: float, z: float, margin: float = 0.0) -> bool:
	for c in clear_zones:
		var dx: float = x - c.x
		var dz: float = z - c.z
		var r: float = c.r + margin
		if dx * dx + dz * dz < r * r:
			return false
	return true

func site_of_type(t: String) -> Dictionary:
	for s in sites:
		if s.type == t:
			return s
	return {}

func vertex_color(x: float, z: float, h: float, slope_v: float) -> Color:
	var nv: float = n2.at(x * 0.03, z * 0.03) * 0.5 + 0.5
	var dry: float = smoothstep(0.3, 0.8, n3.at(x * 0.008 + 50.0, z * 0.008))
	var bw := biome_weights(x, z)
	var snow: float = bw.x
	var desert: float = bw.y
	var tmp: Color = Color.html("#3f6b22").lerp(Color.html("#5c7f2c"), nv).lerp(Color.html("#7d7a3a"), dry * 0.45)
	if desert > 0.01:
		tmp = tmp.lerp(Color.html("#dcc17e").lerp(Color.html("#c89f58"), nv), desert)
	if snow > 0.01:
		tmp = tmp.lerp(Color.html("#d2d8e0"), snow * 0.96)
	var dirt := Color.html("#6b5236")
	var rd: float = road_dist(x, z)
	tmp = tmp.lerp(dirt, (1.0 - smoothstep(5.0, 8.0, rd)) * (1.0 - snow * 0.5))
	tmp = tmp.lerp(dirt, smoothstep(0.55, 0.9, n1.at(x * 0.05, z * 0.05)) * 0.45 * (1.0 - snow * 0.7) * (1.0 - desert * 0.6))
	for s in sites:
		var d: float = Vector2(x - s.x, z - s.z).length()
		if d < s.r + 4.0:
			tmp = tmp.lerp(dirt, (1.0 - smoothstep(s.r - 2.0, s.r + 4.0, d)) * 0.65)
	var rock := Color.html("#77736b")
	if snow > 0.5:
		rock = Color.html("#8ea3b5")
	elif desert > 0.5:
		rock = Color.html("#a8916c")
	tmp = tmp.lerp(rock, smoothstep(0.5, 0.85, slope_v))
	tmp = tmp.lerp(rock, smoothstep(38.0, 50.0, h) * 0.75)
	tmp = tmp.lerp(Color.html("#e4e9ef"), smoothstep(58.0, 70.0, h))
	tmp = tmp.lerp(Color.html("#c2b280"), (1.0 - smoothstep(WATER + 0.8, WATER + 2.0, h)) * (1.0 - snow * 0.5))
	tmp = tmp.lerp(Color.html("#4d4433"), 1.0 - smoothstep(WATER - 2.0, WATER, h))
	return tmp

func build_mesh() -> ArrayMesh:
	return _grid_mesh(-HALF, -HALF, N, N, heights)

func build_castle_mesh() -> ArrayMesh:
	return _grid_mesh(ext_x0, ext_z0, EXT_NX, EXT_NZ, ext_heights)

func _grid_mesh(x0: float, z0: float, nx: int, nz: int, hs: PackedFloat32Array) -> ArrayMesh:
	var w: int = nx + 1
	var verts := PackedVector3Array()
	var cols := PackedColorArray()
	var sand := PackedVector2Array() # x = how much the shader paints pure sand
	verts.resize(w * (nz + 1))
	cols.resize(w * (nz + 1))
	sand.resize(w * (nz + 1))
	for j in nz + 1:
		for i in w:
			var k: int = j * w + i
			var x: float = x0 + i * cell
			var z: float = z0 + j * cell
			var h: float = hs[k]
			var hx: float = hs[j * w + mini(i + 1, nx)] - hs[j * w + maxi(i - 1, 0)]
			var hz: float = hs[mini(j + 1, nz) * w + i] - hs[maxi(j - 1, 0) * w + i]
			var sl: float = sqrt(hx * hx + hz * hz) / (2.0 * cell)
			verts[k] = Vector3(x, h, z)
			cols[k] = vertex_color(x, z, h, sl)
			sand[k] = Vector2(biome_weights(x, z).y * smoothstep(5.5, 9.0, road_dist(x, z)) * smoothstep(WATER - 0.5, WATER + 0.3, h) * (1.0 - smoothstep(48.0, 62.0, h)), 0.0)
	var idx := PackedInt32Array()
	for j in nz:
		for i in nx:
			var a: int = j * w + i
			var b: int = a + 1
			var c: int = a + w
			var d: int = c + 1
			idx.append_array([a, b, c, b, d, c])
	var arr := []
	arr.resize(Mesh.ARRAY_MAX)
	arr[Mesh.ARRAY_VERTEX] = verts
	arr[Mesh.ARRAY_COLOR] = cols
	arr[Mesh.ARRAY_TEX_UV] = sand
	arr[Mesh.ARRAY_INDEX] = idx
	var tmp := ArrayMesh.new()
	tmp.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arr)
	var st := SurfaceTool.new()
	st.create_from(tmp, 0)
	st.generate_normals()
	return st.commit()

func build_road_meshes() -> Array:
	var out := []
	for axis in ["A", "B"]:
		var lift: float = 0.12 if axis == "A" else 0.14
		var verts := PackedVector3Array()
		var idx := PackedInt32Array()
		var uvs := PackedVector2Array()
		var k := 0
		var run := 0.0
		var last := Vector2.ZERO
		var t := -HALF if axis == "A" else CASTLE_Z + 48.0
		while t <= HALF:
			var x: float
			var z: float
			var tx: float
			var tz: float
			if axis == "A":
				x = t
				z = fa(t)
				tx = 1.0
				tz = dfa(t)
			else:
				z = t
				x = fb(maxf(t, -HALF))
				tz = 1.0
				tx = dfb(t) if t > -HALF else 0.0
			var l: float = sqrt(tx * tx + tz * tz)
			tx /= l
			tz /= l
			var nx: float = -tz
			var nz: float = tx
			for s in 3:
				var off: float = (s - 1) * 4.6
				var px: float = x + nx * off
				var pz: float = z + nz * off
				verts.append(Vector3(px, get_height(px, pz) + lift, pz))
			if k > 0:
				run += last.distance_to(Vector2(x, z))
			last = Vector2(x, z)
			for s in 3:
				uvs.append(Vector2(s * 0.5, run))
			if k > 0:
				var b: int = (k - 1) * 3
				var c: int = k * 3
				for s in 2:
					idx.append_array([b + s, c + s, b + s + 1, b + s + 1, c + s, c + s + 1])
			if k % 6 == 0 and absf(x) < LIMIT - 20.0 and absf(z) < LIMIT - 20.0:
				road_points.append({"x": x, "z": z, "yaw": atan2(tx, tz), "nx": nx, "nz": nz})
			k += 1
			t += 2.0
		var arr := []
		arr.resize(Mesh.ARRAY_MAX)
		arr[Mesh.ARRAY_VERTEX] = verts
		arr[Mesh.ARRAY_TEX_UV] = uvs
		arr[Mesh.ARRAY_INDEX] = idx
		var m := ArrayMesh.new()
		m.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arr)
		var st := SurfaceTool.new()
		st.create_from(m, 0)
		st.generate_normals()
		out.append(st.commit())
	return out

# How deep the ground lies under the water line, for colouring the water.
func water_depth_texture() -> ImageTexture:
	var img := Image.create(N + 1, N + 1, false, Image.FORMAT_R8)
	for j in N + 1:
		for i in N + 1:
			var d: float = clampf((WATER - heights[j * (N + 1) + i]) / 7.0, 0.0, 1.0)
			img.set_pixel(i, j, Color(d, 0.0, 0.0))
	return ImageTexture.create_from_image(img)
