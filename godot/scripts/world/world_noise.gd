# WorldNoise V1.0.0
# By Jv Perm
# 03-19-2000
extends RefCounted
class_name WorldNoise

static func i32(v: int) -> int:
	return ((v + 0x80000000) & 0xFFFFFFFF) - 0x80000000

static func imul(a: int, b: int) -> int:
	return i32(i32(a) * i32(b))

static func u32(v: int) -> int:
	return v & 0xFFFFFFFF

static func hash2(x: int, z: int, seed: int = 0) -> float:
	var h: int = i32(imul(x, 374761393) + imul(z, 668265263) + imul(seed, 1442695041))
	h = imul(h ^ (u32(h) >> 13), 1274126177)
	return float(u32(h ^ (u32(h) >> 16))) / 4294967296.0

class Rng extends RefCounted:
	var a: int = 0
	func _init(seed: int) -> void:
		a = WorldNoise.i32(seed)
	func next() -> float:
		a = WorldNoise.i32(a + 0x6D2B79F5)
		var t: int = WorldNoise.imul(a ^ (WorldNoise.u32(a) >> 15), 1 | a)
		t = WorldNoise.i32(t + WorldNoise.imul(t ^ (WorldNoise.u32(t) >> 7), 61 | t)) ^ t
		return float(WorldNoise.u32(t ^ (WorldNoise.u32(t) >> 14))) / 4294967296.0

class Simplex extends RefCounted:
	const GRAD := [[1, 1], [-1, 1], [1, -1], [-1, -1], [1, 0], [-1, 0], [0, 1], [0, -1]]
	var perm := PackedInt32Array()
	func _init(rng: Rng) -> void:
		var p := PackedInt32Array()
		p.resize(256)
		for i in 256:
			p[i] = i
		var i: int = 255
		while i > 0:
			var j: int = int(floor(rng.next() * float(i + 1)))
			var t: int = p[i]
			p[i] = p[j]
			p[j] = t
			i -= 1
		perm.resize(512)
		for k in 512:
			perm[k] = p[k & 255]
	func at(xin: float, yin: float) -> float:
		var F2: float = 0.5 * (sqrt(3.0) - 1.0)
		var G2: float = (3.0 - sqrt(3.0)) / 6.0
		var n0 := 0.0
		var n1 := 0.0
		var n2 := 0.0
		var s: float = (xin + yin) * F2
		var i: int = int(floor(xin + s))
		var j: int = int(floor(yin + s))
		var t: float = float(i + j) * G2
		var x0: float = xin - (float(i) - t)
		var y0: float = yin - (float(j) - t)
		var i1: int = 0
		var j1: int = 1
		if x0 > y0:
			i1 = 1
			j1 = 0
		var x1: float = x0 - i1 + G2
		var y1: float = y0 - j1 + G2
		var x2: float = x0 - 1.0 + 2.0 * G2
		var y2: float = y0 - 1.0 + 2.0 * G2
		var ii: int = i & 255
		var jj: int = j & 255
		var t0: float = 0.5 - x0 * x0 - y0 * y0
		if t0 > 0.0:
			var g = GRAD[perm[ii + perm[jj]] & 7]
			t0 *= t0
			n0 = t0 * t0 * (g[0] * x0 + g[1] * y0)
		var t1: float = 0.5 - x1 * x1 - y1 * y1
		if t1 > 0.0:
			var g1 = GRAD[perm[ii + i1 + perm[jj + j1]] & 7]
			t1 *= t1
			n1 = t1 * t1 * (g1[0] * x1 + g1[1] * y1)
		var t2: float = 0.5 - x2 * x2 - y2 * y2
		if t2 > 0.0:
			var g2 = GRAD[perm[ii + 1 + perm[jj + 1]] & 7]
			t2 *= t2
			n2 = t2 * t2 * (g2[0] * x2 + g2[1] * y2)
		return 70.0 * (n0 + n1 + n2)
	func fbm(x: float, z: float, oct: int = 4) -> float:
		var a := 1.0
		var f := 1.0
		var s := 0.0
		var n := 0.0
		for _i in oct:
			s += at(x * f, z * f) * a
			n += a
			a *= 0.5
			f *= 2.0
		return s / n
