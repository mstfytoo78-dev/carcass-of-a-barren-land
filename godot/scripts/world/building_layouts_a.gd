# BuildingLayoutsA V1.0.0
# By Jv Perm
# 03-19-2000
extends RefCounted
class_name BuildingLayoutsA

static func house(rng: WorldNoise.Rng) -> Dictionary:
	var w := 8.2
	var d := 7.2
	var H := 3.1
	var t := 0.3
	var wallC: int = [0xcfc4a8, 0xa9b8c2, 0xd8d0c4, 0xb59a7a, 0x9aa58a][int(rng.next() * 5.0)]
	var roofC: int = [0x6a2e24, 0x3e4a52, 0x4a3a30][int(rng.next() * 3.0)]
	var trim := 0x524c46
	var frame := 0x2b2826
	var g := WorldGeo.new()
	g.box(w + 0.5, 3.6, d + 0.5, 0x77736d, {y = -1.8})
	g.box(w, 0.14, d, 0x6b5038, {y = 0.07, vary = 0.08})
	g.box(2.0, 0.12, 0.9, 0x807c76, {x = 1.5, y = 0.06, z = d / 2 + 0.45})
	for p in [[-w / 2, -d / 2], [w / 2, -d / 2], [-w / 2, d / 2], [w / 2, d / 2]]:
		g.box(0.42, H + 0.1, 0.42, trim, {x = p[0], y = H / 2, z = p[1]})
	var windows: Array = []
	var winH := 0.96
	var winBot := 1.12
	var winTop := winBot + winH
	g.box(1.44, H, t, wallC, {x = -3.38, y = H / 2, z = -d / 2, vary = 0.06})
	g.box(2.68, H, t, wallC, {x = 0, y = H / 2, z = -d / 2, vary = 0.06})
	g.box(1.44, H, t, wallC, {x = 3.38, y = H / 2, z = -d / 2, vary = 0.06})
	for wx in [-2.0, 2.0]:
		g.box(1.32, winBot, t, wallC, {x = wx, y = winBot / 2, z = -d / 2})
		g.box(1.32, H - winTop, t, wallC, {x = wx, y = winTop + (H - winTop) / 2, z = -d / 2})
		g.box(1.48, 0.10, t + 0.16, trim, {x = wx, y = winBot, z = -d / 2})
		g.box(1.44, 0.10, t + 0.10, frame, {x = wx, y = winTop, z = -d / 2})
		windows.append({x = wx, y = winBot + winH / 2, z = -d / 2, w = 1.30, h = winH, ry = 0.0, inX = 0, inZ = 1})
	g.box(t, H, 2.90, wallC, {x = -w / 2, y = H / 2, z = -2.15, vary = 0.06})
	g.box(t, H, 2.90, wallC, {x = -w / 2, y = H / 2, z = 2.15, vary = 0.06})
	g.box(t, winBot, 1.40, wallC, {x = -w / 2, y = winBot / 2, z = 0})
	g.box(t, H - winTop, 1.40, wallC, {x = -w / 2, y = winTop + (H - winTop) / 2, z = 0})
	g.box(t + 0.16, 0.10, 1.54, trim, {x = -w / 2, y = winBot, z = 0})
	g.box(t + 0.10, 0.10, 1.50, frame, {x = -w / 2, y = winTop, z = 0})
	windows.append({x = -w / 2, y = winBot + winH / 2, z = 0.0, w = 1.38, h = winH, ry = PI / 2, inX = 1, inZ = 0})
	g.box(t, H, 2.10, wallC, {x = w / 2, y = H / 2, z = -2.55, vary = 0.06})
	g.box(t, H, 3.70, wallC, {x = w / 2, y = H / 2, z = 1.75, vary = 0.06})
	g.box(t, winBot, 1.40, wallC, {x = w / 2, y = winBot / 2, z = -0.8})
	g.box(t, H - winTop, 1.40, wallC, {x = w / 2, y = winTop + (H - winTop) / 2, z = -0.8})
	g.box(t + 0.16, 0.10, 1.54, trim, {x = w / 2, y = winBot, z = -0.8})
	g.box(t + 0.10, 0.10, 1.50, frame, {x = w / 2, y = winTop, z = -0.8})
	windows.append({x = w / 2, y = winBot + winH / 2, z = -0.8, w = 1.38, h = winH, ry = PI / 2, inX = -1, inZ = 0})
	g.box(1.44, H, t, wallC, {x = -3.38, y = H / 2, z = d / 2, vary = 0.06})
	g.box(2.09, H, t, wallC, {x = -0.295, y = H / 2, z = d / 2, vary = 0.06})
	g.box(1.32, winBot, t, wallC, {x = -2.0, y = winBot / 2, z = d / 2})
	g.box(1.32, H - winTop, t, wallC, {x = -2.0, y = winTop + (H - winTop) / 2, z = d / 2})
	g.box(1.48, 0.10, t + 0.16, trim, {x = -2.0, y = winBot, z = d / 2})
	g.box(1.44, 0.10, t + 0.10, frame, {x = -2.0, y = winTop, z = d / 2})
	windows.append({x = -2.0, y = winBot + winH / 2, z = d / 2, w = 1.30, h = winH, ry = 0.0, inX = 0, inZ = -1})
	g.box(1.85, H, t, wallC, {x = 3.175, y = H / 2, z = d / 2, vary = 0.06})
	g.box(1.6, 0.85, t, wallC, {x = 1.5, y = H - 0.425, z = d / 2})
	g.box(1.8, 0.16, t + 0.12, frame, {x = 1.5, y = 2.28, z = d / 2})
	g.box(0.14, 2.28, t + 0.1, frame, {x = 0.72, y = 1.14, z = d / 2})
	g.box(0.14, 2.28, t + 0.1, frame, {x = 2.28, y = 1.14, z = d / 2})
	var roofDark := 0x3b261d
	var eaveC := 0x3f3731
	var brick := 0x7b4536
	g.box(w + 0.32, 0.20, d + 0.32, 0x4b423a, {y = H + 0.08})
	for bz in [-2.2, 0.0, 2.2]:
		g.box(w - 0.35, 0.16, 0.18, 0x3b2c20, {y = H - 0.08, z = bz})
	g.box(w + 0.72, 0.16, 0.14, eaveC, {y = H + 0.16, z = -d / 2 - 0.38})
	g.box(w + 0.72, 0.16, 0.14, eaveC, {y = H + 0.16, z = d / 2 + 0.38})
	g.box(0.14, 0.16, d + 0.88, eaveC, {x = -w / 2 - 0.32, y = H + 0.16})
	g.box(0.14, 0.16, d + 0.88, eaveC, {x = w / 2 + 0.32, y = H + 0.16})
	g.prism(d / 2 + 0.44, 1.85, w + 0.68, roofC, {y = H + 0.14, vary = 0.07})
	var roofHalfZ: float = d / 2 + 0.44
	var roofAng: float = atan2(1.85, roofHalfZ)
	for ti in 5:
		var f: float = (ti + 0.5) / 5.0
		var zOff: float = roofHalfZ * (1.0 - f)
		var yOff: float = H + 0.14 + 1.85 * f + 0.05
		var tc: int = roofC if ti % 2 == 0 else roofDark
		g.box(w + 0.76, 0.09, 0.88, tc, {y = yOff, z = -zOff, rx = roofAng, vary = 0.06})
		g.box(w + 0.76, 0.09, 0.88, tc, {y = yOff, z = zOff, rx = -roofAng, vary = 0.06})
	g.box(w + 0.82, 0.18, 0.26, roofDark, {y = H + 2.02, z = 0})
	g.box(0.84, 2.35, 0.84, brick, {x = 2.4, y = H + 1.25, z = -1.6, vary = 0.10})
	g.box(0.98, 0.14, 0.98, trim, {x = 2.4, y = H + 2.44, z = -1.6})
	g.box(0.54, 0.08, 0.54, 0x161414, {x = 2.4, y = H + 2.50, z = -1.6})
	g.box(1.6, 0.82, 0.9, 0x5a4030, {x = 2.2, y = 0.48, z = -2.2})
	g.box(2.0, 0.26, 1.2, 0x6b4423, {x = -2.5, y = 0.13, z = 1.5})
	g.box(1.9, 0.18, 1.1, 0xe9e4d8, {x = -2.5, y = 0.35, z = 1.5, vary = 0.03})
	g.box(1.3, 0.07, 0.78, 0xb94a48, {x = -2.75, y = 0.47, z = 1.5})
	g.box(0.38, 0.14, 0.82, 0xf5f1e6, {x = -3.24, y = 0.50, z = 1.5, vary = 0.02})
	g.box(0.10, 0.62, 1.2, 0x6b4423, {x = -3.48, y = 0.31, z = 1.5})
	g.box(0.10, 0.40, 1.2, 0x6b4423, {x = -1.52, y = 0.20, z = 1.5})
	g.box(0.7, 1.9, 0.5, 0x4a3828, {x = 3.45, y = 1.02, z = 1.6})
	var walls: Array = [
		{x = -w / 2, z = -d / 2, hx = 0.23, hz = 0.23, h = H + 0.14},
		{x = w / 2, z = -d / 2, hx = 0.23, hz = 0.23, h = H + 0.14},
		{x = -w / 2, z = d / 2, hx = 0.23, hz = 0.23, h = H + 0.14},
		{x = w / 2, z = d / 2, hx = 0.23, hz = 0.23, h = H + 0.14},
		{x = -3.38, z = -d / 2, hx = 0.75, hz = t / 2 + 0.05, h = H + 0.18}]
	walls.append_array(_win_z(-2.0, -d / 2, 0.66, t, winBot, winTop, H))
	walls.append({x = 0, z = -d / 2, hx = 1.37, hz = t / 2 + 0.05, h = H + 0.18})
	walls.append_array(_win_z(2.0, -d / 2, 0.66, t, winBot, winTop, H))
	walls.append({x = 3.38, z = -d / 2, hx = 0.75, hz = t / 2 + 0.05, h = H + 0.18})
	walls.append({x = -w / 2, z = -2.15, hx = t / 2 + 0.05, hz = 1.48, h = H + 0.18})
	walls.append_array(_win_x(-w / 2, 0.0, 0.70, t, winBot, winTop, H))
	walls.append({x = -w / 2, z = 2.15, hx = t / 2 + 0.05, hz = 1.48, h = H + 0.18})
	walls.append({x = w / 2, z = -2.55, hx = t / 2 + 0.05, hz = 1.08, h = H + 0.18})
	walls.append_array(_win_x(w / 2, -0.8, 0.70, t, winBot, winTop, H))
	walls.append({x = w / 2, z = 1.75, hx = t / 2 + 0.05, hz = 1.88, h = H + 0.18})
	walls.append({x = -3.38, z = d / 2, hx = 0.75, hz = t / 2 + 0.05, h = H + 0.18})
	walls.append_array(_win_z(-2.0, d / 2, 0.66, t, winBot, winTop, H))
	walls.append({x = -0.295, z = d / 2, hx = 1.075, hz = t / 2 + 0.05, h = H + 0.18})
	walls.append({x = 3.175, z = d / 2, hx = 0.95, hz = t / 2 + 0.05, h = H + 0.18})
	walls.append({x = 1.5, z = d / 2, hx = 0.85, hz = t / 2 + 0.05, minY = 2.25, h = H + 0.18, isCeiling = true})
	walls.append({x = 2.2, z = -2.2, hx = 0.82, hz = 0.48, h = 0.90})
	walls.append({x = -2.5, z = 1.5, hx = 1.02, hz = 0.62, h = 0.64})
	walls.append({x = 3.45, z = 1.6, hx = 0.38, hz = 0.28, h = 1.98})
	walls.append({x = 2.4, z = -1.6, hx = 0.44, hz = 0.44, minY = H + 0.10, h = H + 2.52})
	var roofHalfW: float = w / 2 + 0.36
	var ceilings: Array = [{x = 0, z = 0, hx = roofHalfW, hz = d / 2 + 0.44, minY = H - 0.04, h = H + 0.22}]
	for si in 6:
		var f0: float = float(si) / 6.0
		var f1: float = float(si + 1) / 6.0
		ceilings.append({x = 0, z = 0, hx = roofHalfW, hz = maxf(0.45, roofHalfZ * (1.0 - f0)), minY = H + 0.14 + 1.85 * f0 - 0.04, h = H + 0.16 + 1.85 * f1})
	var floors: Array = [{x = 0, z = 0, hx = w / 2, hz = d / 2, y = 0.14}, {x = 1.5, z = d / 2 + 0.45, hx = 1.0, hz = 0.45, y = 0.12}]
	return {geo = g, walls = walls, ceilings = ceilings, floors = floors, windows = windows,
		doorSlots = [{x = 1.5, z = d / 2, y = 0.14, w = 1.44, h = 2.16, ry = 0.0, mode = "house"}],
		crates = [[-2.6, -2.3, "green"]], floorY = 0.14, sleepSpots = [[0.2, -1.2, 0.14]]}

static func _win_z(wx: float, wz: float, hw: float, t: float, winBot: float, winTop: float, H: float) -> Array:
	return [{x = wx, z = wz, hx = hw + 0.02, hz = t / 2 + 0.05, h = winBot},
		{x = wx, z = wz, hx = hw + 0.02, hz = t / 2 + 0.05, minY = winTop, h = H + 0.18, isCeiling = true}]

static func _win_x(wx: float, wz: float, hw: float, t: float, winBot: float, winTop: float, H: float) -> Array:
	return [{x = wx, z = wz, hx = t / 2 + 0.05, hz = hw + 0.02, h = winBot},
		{x = wx, z = wz, hx = t / 2 + 0.05, hz = hw + 0.02, minY = winTop, h = H + 0.18, isCeiling = true}]

static func station() -> Dictionary:
	var g := WorldGeo.new()
	var walls: Array = []
	var windows: Array = []
	g.box(21, 3.4, 15, 0x6c6864, {x = -0.5, y = -1.64, z = -1})
	g.box(8.2, 0.18, 6.2, 0x777270, {x = -6, y = 0.09, z = -4})
	var winBot := 1.05
	var winH := 1.0
	var winTop := winBot + winH
	g.box(3.3, 3, 0.28, 0xe0dcd0, {x = -8.45, y = 1.5, z = -7})
	g.box(3.3, 3, 0.28, 0xe0dcd0, {x = -3.55, y = 1.5, z = -7})
	g.box(1.6, winBot, 0.28, 0xe0dcd0, {x = -6, y = winBot / 2, z = -7})
	g.box(1.6, 3 - winTop, 0.28, 0xe0dcd0, {x = -6, y = winTop + (3 - winTop) / 2, z = -7})
	g.box(1.76, 0.10, 0.44, 0x4c4642, {x = -6, y = winBot, z = -7})
	g.box(1.70, 0.10, 0.38, 0x2b2826, {x = -6, y = winTop, z = -7})
	windows.append({x = -6.0, y = winBot + winH / 2, z = -7.0, w = 1.58, h = winH, ry = 0.0, inX = 0, inZ = 1})
	g.box(0.28, 3, 6, 0xe0dcd0, {x = -10, y = 1.5, z = -4})
	g.box(0.28, 3, 6, 0xe0dcd0, {x = -2, y = 1.5, z = -4})
	g.box(1.2, 3, 0.28, 0xe0dcd0, {x = -9.4, y = 1.5, z = -1})
	g.box(1.2, 3, 0.28, 0xe0dcd0, {x = -5.0, y = 1.5, z = -1})
	g.box(3.2, winBot, 0.28, 0xe0dcd0, {x = -7.2, y = winBot / 2, z = -1})
	g.box(3.2, 3 - winTop, 0.28, 0xe0dcd0, {x = -7.2, y = winTop + (3 - winTop) / 2, z = -1})
	g.box(3.36, 0.10, 0.44, 0x4c4642, {x = -7.2, y = winBot, z = -1})
	g.box(3.32, 0.10, 0.38, 0x2b2826, {x = -7.2, y = winTop, z = -1})
	windows.append({x = -7.2, y = winBot + winH / 2, z = -1.0, w = 3.16, h = winH, ry = 0.0, inX = 0, inZ = -1})
	g.box(1.0, 3, 0.28, 0xe0dcd0, {x = -2.5, y = 1.5, z = -1})
	g.box(1.4, 0.8, 0.28, 0xe0dcd0, {x = -3.7, y = 2.6, z = -1})
	g.box(8.4, 0.34, 6.4, 0xb02020, {x = -6, y = 3.12, z = -4})
	g.box(8.56, 0.16, 0.20, 0x7e1818, {x = -6, y = 3.34, z = -7.12})
	g.box(8.56, 0.16, 0.20, 0x7e1818, {x = -6, y = 3.34, z = -0.88})
	g.box(10, 0.4, 7, 0xe8e4dc, {x = 4, y = 4.4, z = 1})
	g.box(10.1, 0.5, 7.1, 0xc02424, {x = 4, y = 4.0, z = 1})
	g.box(0.32, 6.2, 0.32, 0x3b4048, {x = 9.2, y = 3.1, z = -5.2})
	g.box(2.2, 1.35, 0.34, 0xc82323, {x = 9.2, y = 5.7, z = -5.2})
	g.box(1.9, 0.86, 0.38, 0xfacc15, {x = 9.2, y = 5.7, z = -5.2})
	walls.append({x = 9.2, z = -5.2, hx = 0.22, hz = 0.22, h = 6.2})
	for p in [[0, -2], [8, -2], [0, 4], [8, 4]]:
		g.box(0.38, 4, 0.38, 0xd0d0d0, {x = p[0], y = 2, z = p[1]})
	for x in [2.5, 5.5]:
		g.box(1.6, 0.3, 1.0, 0x888888, {x = x, y = 0.15, z = 1})
		g.box(0.7, 1.6, 0.5, 0xc8c8c0, {x = x, y = 1.1, z = 1})
		g.box(0.72, 0.4, 0.52, 0xc02424, {x = x, y = 1.75, z = 1})
		g.box(0.42, 0.28, 0.54, 0x16222c, {x = x, y = 1.36, z = 1})
	walls.append_array([
		{x = -8.45, z = -7, hx = 1.67, hz = 0.2, h = 3.25},
		{x = -3.55, z = -7, hx = 1.67, hz = 0.2, h = 3.25},
		{x = -6, z = -7, hx = 0.82, hz = 0.2, h = winBot},
		{x = -6, z = -7, hx = 0.82, hz = 0.2, minY = winTop, h = 3.25, isCeiling = true},
		{x = -10, z = -4, hx = 0.2, hz = 3.1, h = 3.25},
		{x = -2, z = -4, hx = 0.2, hz = 3.1, h = 3.25},
		{x = -9.4, z = -1, hx = 0.62, hz = 0.2, h = 3.25},
		{x = -5.0, z = -1, hx = 0.62, hz = 0.2, h = 3.25},
		{x = -7.2, z = -1, hx = 1.62, hz = 0.2, h = winBot},
		{x = -7.2, z = -1, hx = 1.62, hz = 0.2, minY = winTop, h = 3.25, isCeiling = true},
		{x = -2.5, z = -1, hx = 0.55, hz = 0.2, h = 3.25},
		{x = -3.7, z = -1, hx = 0.72, hz = 0.2, minY = 2.2, h = 3.25, isCeiling = true},
		{x = 2.5, z = 1, hx = 0.8, hz = 0.5, h = 1.98},
		{x = 5.5, z = 1, hx = 0.8, hz = 0.5, h = 1.98}])
	for p in [[0, -2], [8, -2], [0, 4], [8, 4]]:
		walls.append({x = p[0], z = p[1], hx = 0.22, hz = 0.22, h = 4.0})
	return {geo = g, walls = walls,
		ceilings = [{x = -6, z = -4, hx = 4.25, hz = 3.25, minY = 2.95, h = 3.38}, {x = 4, z = 1, hx = 5.08, hz = 3.58, minY = 3.75, h = 4.65}],
		floors = [{x = -6, z = -4, hx = 4, hz = 3, y = 0.18}], windows = windows,
		doorSlots = [{x = -3.7, z = -1, y = 0.18, w = 1.38, h = 2.12, ry = 0.0, mode = "station"}],
		fuelPumps = [{x = 2.5, y = 0.30, z = 1.0, sideX = -0.44}, {x = 5.5, y = 0.30, z = 1.0, sideX = 0.44}],
		crates = [[-8.5, -6, "green"], [-3, -5.8, "station"]], floorY = 0.18, sleepSpots = [[-6, -4.5, 0.2]]}

static func camp() -> Dictionary:
	var g := WorldGeo.new()
	var walls: Array = []
	var ceilings: Array = []
	var S := 18.0
	var olive := 0x4b5320
	var i := -S
	while i <= S:
		for p in [[i, -S], [i, S], [-S, i], [S, i]]:
			if p[1] == S and absf(p[0]) < 4.0:
				continue
			g.box(0.15, 1.18, 0.15, 0x6a6a60, {x = p[0], y = 0.59, z = p[1]})
		i += 3.0
	var rails := [[0.0, -S, 2 * S, 0.06], [-S, 0.0, 0.06, 2 * S], [S, 0.0, 0.06, 2 * S], [-(S + 4) / 2 - 0.5, S, S - 4, 0.06], [(S + 4) / 2 + 0.5, S, S - 4, 0.06]]
	for r in rails:
		for y in [0.48, 1.06]:
			g.box(r[2], 0.07, r[3], 0x8a8a80, {x = r[0], y = y, z = r[1]})
	walls.append_array([{x = 0, z = -S, hx = S, hz = 0.2, h = 1.18}, {x = -S, z = 0, hx = 0.2, hz = S, h = 1.18}, {x = S, z = 0, hx = 0.2, hz = S, h = 1.18},
		{x = -(S + 4) / 2, z = S, hx = (S - 4) / 2, hz = 0.2, h = 1.18}, {x = (S + 4) / 2, z = S, hx = (S - 4) / 2, hz = 0.2, h = 1.18}])
	for p in [[-10, -10], [-10, -2], [10, -10], [10, -2]]:
		g.prism(1.8, 2.2, 4.2, olive, {x = p[0], z = p[1], vary = 0.1})
		g.box(4.36, 0.12, 0.14, 0x3b3526, {x = p[0], y = 2.22, z = p[1]})
		walls.append({x = p[0], z = p[1], hx = 2.12, hz = 1.82, h = 0.85})
		walls.append({x = p[0], z = p[1], hx = 2.12, hz = 1.22, minY = 0.78, h = 1.55})
		walls.append({x = p[0], z = p[1], hx = 2.12, hz = 0.62, minY = 1.48, h = 2.28})
	for p in [[11, 11], [14, 11], [11, 14], [14, 14]]:
		g.box(0.25, 6.65, 0.25, 0x5a4a38, {x = p[0], y = 3.325, z = p[1]})
		walls.append({x = p[0], z = p[1], hx = 0.16, hz = 0.16, h = 6.68})
	g.box(4.2, 0.26, 4.2, 0x6a5a40, {x = 12.5, y = 5.0, z = 12.5})
	for rz in [10.6, 14.4]:
		g.box(3.8, 0.12, 0.12, 0x5a4a38, {x = 12.5, y = 6.02, z = rz})
		walls.append({x = 12.5, z = rz, hx = 1.92, hz = 0.12, minY = 5.12, h = 6.08})
	for rx in [10.6, 14.4]:
		g.box(0.12, 0.12, 3.8, 0x5a4a38, {x = rx, y = 6.02, z = 12.5})
		walls.append({x = rx, z = 12.5, hx = 0.12, hz = 1.92, minY = 5.12, h = 6.08})
	g.box(4.5, 0.16, 4.5, 0x3b3526, {x = 12.5, y = 6.62, z = 12.5})
	g.prism(2.3, 1.2, 4.5, olive, {x = 12.5, y = 6.68, z = 12.5})
	g.box(4.62, 0.14, 0.18, 0x383e18, {x = 12.5, y = 7.90, z = 12.5})
	ceilings.append_array([{x = 12.5, z = 12.5, hx = 2.12, hz = 2.12, minY = 4.86, h = 5.14},
		{x = 12.5, z = 12.5, hx = 2.28, hz = 2.28, minY = 6.54, h = 7.12},
		{x = 12.5, z = 12.5, hx = 2.28, hz = 1.25, minY = 7.06, h = 7.92}])
	for p in [[-6, 14, 5, 1], [6, 14, 5, 1], [0, 4, 6, 1]]:
		g.box(p[2], 1.0, p[3], 0x9a8a62, {x = p[0], y = 0.5, z = p[1], vary = 0.15})
		walls.append({x = p[0], z = p[1], hx = p[2] / 2.0, hz = p[3] / 2.0, h = 1.0})
	return {geo = g, walls = walls, ceilings = ceilings, floors = [],
		crates = [[-10, -6, "green"], [10, -6, "green"], [0, -14, "red"], [-14, 8, "green"]], floorY = 0.0, sleepSpots = [[0, -8, 0.05]]}
