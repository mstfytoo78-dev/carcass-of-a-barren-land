# BuildingLayoutsB V1.0.0
# By Jv Perm
# 03-19-2000
extends RefCounted
class_name BuildingLayoutsB

static func ruin(rng: WorldNoise.Rng) -> Dictionary:
	var w := 8.6
	var d := 7.4
	var H := 3.1
	var t := 0.34
	var conc: int = [0x8b867e, 0x7d7870, 0x938a7c][int(rng.next() * 3.0)]
	var brick: int = [0x8a4d3a, 0x7b4534, 0x6e4a3d][int(rng.next() * 3.0)]
	var colC := 0x5d5a54
	var beamC := 0x3b3632
	var g := WorldGeo.new()
	var walls: Array = []
	var windows: Array = []
	g.box(w + 0.6, 3.6, d + 0.6, 0x6a6761, {y = -1.8, vary = 0.08})
	g.box(w, 0.16, d, 0x5d5a55, {y = 0.08, vary = 0.1})
	g.box(2.6, 0.14, 0.9, 0x76726b, {x = 0.2, y = 0.07, z = d / 2 + 0.45})
	for p in [[-w / 2, -d / 2, H], [w / 2, -d / 2, 2.2], [-w / 2, d / 2, H], [w / 2, d / 2, 2.4], [0.2, -0.3, H]]:
		g.box(0.46, p[2], 0.46, colC, {x = p[0], y = p[2] / 2, z = p[1]})
		walls.append({x = p[0], z = p[1], hx = 0.25, hz = 0.25, h = p[2] + 0.12})
	g.box(4.8, H, t, conc, {x = -1.9, y = H / 2, z = -d / 2, vary = 0.1})
	g.box(3.8, 1.55, t, brick, {x = 2.4, y = 0.775, z = -d / 2, vary = 0.12})
	g.box(3.85, 0.14, t + 0.08, colC, {x = 2.4, y = 1.58, z = -d / 2})
	walls.append({x = -1.9, z = -d / 2, hx = 2.45, hz = t / 2 + 0.08, h = H + 0.15})
	walls.append({x = 2.4, z = -d / 2, hx = 1.95, hz = t / 2 + 0.08, h = 1.62})
	var winBot := 1.15
	var winH := 1.1
	var winTop := winBot + winH
	g.box(t, H, 2.2, brick, {x = -w / 2, y = H / 2, z = -2.2, vary = 0.1})
	g.box(t, H, 1.25, brick, {x = -w / 2, y = H / 2, z = 2.5, vary = 0.1})
	g.box(t, winBot, 1.8, brick, {x = -w / 2, y = winBot / 2, z = 0.3})
	g.box(t, H - winTop, 1.8, brick, {x = -w / 2, y = winTop + (H - winTop) / 2, z = 0.3})
	g.box(t + 0.16, 0.14, 1.95, colC, {x = -w / 2, y = winBot, z = 0.3})
	g.box(t + 0.10, 0.14, 1.90, colC, {x = -w / 2, y = winTop, z = 0.3})
	windows.append({x = -w / 2, y = winBot + winH / 2, z = 0.3, w = 1.78, h = winH, ry = PI / 2, inX = 1, inZ = 0})
	walls.append({x = -w / 2, z = -2.2, hx = t / 2 + 0.08, hz = 1.13, h = H + 0.15})
	walls.append({x = -w / 2, z = 2.5, hx = t / 2 + 0.08, hz = 0.655, h = H + 0.15})
	walls.append({x = -w / 2, z = 0.3, hx = t / 2 + 0.08, hz = 0.92, h = winBot})
	walls.append({x = -w / 2, z = 0.3, hx = t / 2 + 0.08, hz = 0.92, minY = winTop, h = H + 0.15, isCeiling = true})
	g.box(t, 1.30, 4.6, conc, {x = w / 2, y = 0.65, z = -1.4, vary = 0.12})
	g.box(t + 0.06, 0.14, 4.65, colC, {x = w / 2, y = 1.33, z = -1.4})
	g.box(t, 2.4, 2.8, conc, {x = w / 2, y = 1.2, z = 2.3, vary = 0.1})
	walls.append({x = w / 2, z = -1.4, hx = t / 2 + 0.08, hz = 2.35, h = 1.38})
	walls.append({x = w / 2, z = 2.3, hx = t / 2 + 0.08, hz = 1.45, h = 2.45})
	g.box(3.2, H, t, conc, {x = -2.7, y = H / 2, z = d / 2, vary = 0.1})
	g.box(2.8, 2.4, t, conc, {x = 2.9, y = 1.2, z = d / 2, vary = 0.1})
	g.box(0.18, 2.5, t + 0.08, beamC, {x = -1.1, y = 1.25, z = d / 2})
	g.box(0.18, 2.4, t + 0.08, beamC, {x = 1.5, y = 1.2, z = d / 2})
	walls.append({x = -2.7, z = d / 2, hx = 1.65, hz = t / 2 + 0.08, h = H + 0.15})
	walls.append({x = 2.9, z = d / 2, hx = 1.45, hz = t / 2 + 0.08, h = 2.45})
	g.box(4.8, 0.22, d + 0.3, 0x524f4a, {x = -2.0, y = H + 0.11, vary = 0.08})
	g.box(4.95, 0.14, 0.24, colC, {x = -2.0, y = H + 0.26, z = -d / 2})
	g.box(4.95, 0.14, 0.24, colC, {x = -2.0, y = H + 0.26, z = d / 2})
	for bz in [-2.4, -0.3, 1.8]:
		g.box(4.6, 0.18, 0.18, beamC, {x = -2.0, y = H - 0.09, z = bz})
	g.box(2.1, 0.92, 0.8, 0x6d6860, {x = 2.6, y = 0.54, z = -2.7})
	walls.append({x = 2.6, z = -2.7, hx = 1.08, hz = 0.44, h = 1.02})
	g.box(1.1, 0.65, 1.0, brick, {x = 3.1, y = 0.4, z = -0.6, vary = 0.15})
	walls.append({x = 3.1, z = -0.6, hx = 0.58, hz = 0.52, h = 0.74})
	return {geo = g, walls = walls,
		ceilings = [{x = -2.0, z = 0, hx = 2.45, hz = d / 2 + 0.18, minY = H - 0.12, h = H + 0.30}],
		floors = [{x = 0, z = 0, hx = w / 2, hz = d / 2, y = 0.16}, {x = 0.2, z = d / 2 + 0.45, hx = 1.3, hz = 0.45, y = 0.14}],
		windows = windows, doorSlots = [{x = 0.2, z = d / 2, y = 0.16, w = 1.45, h = 2.20, ry = 0.0, mode = "ruin"}],
		crates = [[-2.4, -2.0, "green", 0.16], [2.4, 1.8, "car", 0.16]], floorY = 0.16, sleepSpots = [[-1.6, 0.6, 0.16]]}

static func warehouse() -> Dictionary:
	var w := 14.0
	var d := 10.0
	var H := 4.4
	var t := 0.3
	var steel := 0x5a6368
	var rust := 0x6f432c
	var conc := 0x7b7872
	var trim := 0x3b3d3e
	var g := WorldGeo.new()
	var windows: Array = []
	g.box(w + 0.7, 3.6, d + 0.7, 0x65625d, {y = -1.8})
	g.box(w, 0.16, d, 0x5c5b58, {y = 0.08, vary = 0.08})
	var winBot := 1.3
	var winH := 1.3
	var winTop := winBot + winH
	g.box(6, H, t, steel, {x = -4, y = H / 2, z = -d / 2, vary = 0.1})
	g.box(6, H, t, steel, {x = 4, y = H / 2, z = -d / 2, vary = 0.1})
	g.box(2.0, winBot, t, steel, {x = 0, y = winBot / 2, z = -d / 2})
	g.box(2.0, H - winTop, t, steel, {x = 0, y = winTop + (H - winTop) / 2, z = -d / 2})
	g.box(2.16, 0.10, t + 0.16, trim, {x = 0, y = winBot, z = -d / 2})
	g.box(2.10, 0.10, t + 0.10, trim, {x = 0, y = winTop, z = -d / 2})
	windows.append({x = 0.0, y = winBot + winH / 2, z = -d / 2, w = 1.96, h = winH, ry = 0.0, inX = 0, inZ = 1})
	g.box(t, H, d, steel, {x = -w / 2, y = H / 2, vary = 0.1})
	g.box(t, 2.4, 5.5, conc, {x = w / 2, y = 1.2, z = -2.0, vary = 0.12})
	g.box(t, H, 3.6, rust, {x = w / 2, y = H / 2, z = 3.2, vary = 0.12})
	g.box(4.6, H, t, steel, {x = -4.7, y = H / 2, z = d / 2, vary = 0.1})
	g.box(4.6, H, t, rust, {x = 4.7, y = H / 2, z = d / 2, vary = 0.1})
	g.box(5.0, 0.65, t + 0.1, trim, {y = H - 0.32, z = d / 2})
	g.box(9.2, 0.24, d + 0.6, rust, {x = -2.5, y = H + 0.12, vary = 0.12})
	var rx := -6.8
	while rx <= 1.8:
		g.box(0.14, 0.10, d + 0.56, trim, {x = rx, y = H + 0.28})
		rx += 1.45
	g.box(9.35, 0.18, 0.16, trim, {x = -2.5, y = H + 0.20, z = -d / 2 - 0.30})
	g.box(9.35, 0.18, 0.16, trim, {x = -2.5, y = H + 0.20, z = d / 2 + 0.30})
	for bz in [-3.2, 0.0, 3.2]:
		g.box(w, 0.22, 0.24, trim, {y = H - 0.11, z = bz})
	var cols := [[-4.0, -2.5], [-4.0, 2.5], [2.2, -2.5], [2.2, 2.5], [-w / 2, -d / 2], [-w / 2, d / 2], [w / 2, -d / 2], [w / 2, d / 2]]
	for c in cols:
		g.box(0.36, H, 0.36, trim, {x = c[0], y = H / 2, z = c[1]})
	g.box(2.4, 2.2, 1.2, 0x6e4b2e, {x = -5.2, y = 1.18, z = -3.2})
	g.box(1.8, 1.4, 1.2, 0x3e523a, {x = -5.4, y = 0.78, z = 2.2})
	var walls: Array = [
		{x = -4, z = -d / 2, hx = 3.03, hz = 0.22, h = H + 0.18},
		{x = 4, z = -d / 2, hx = 3.03, hz = 0.22, h = H + 0.18},
		{x = 0, z = -d / 2, hx = 1.02, hz = 0.22, h = winBot},
		{x = 0, z = -d / 2, hx = 1.02, hz = 0.22, minY = winTop, h = H + 0.18, isCeiling = true},
		{x = -w / 2, z = 0, hx = 0.22, hz = d / 2 + 0.05, h = H + 0.18},
		{x = w / 2, z = -2.0, hx = 0.22, hz = 2.8, h = 2.45},
		{x = w / 2, z = 3.2, hx = 0.22, hz = 1.85, h = H + 0.18},
		{x = -4.7, z = d / 2, hx = 2.35, hz = 0.22, h = H + 0.18},
		{x = 4.7, z = d / 2, hx = 2.35, hz = 0.22, h = H + 0.18},
		{x = 0, z = d / 2, hx = 2.5, hz = 0.22, minY = H - 0.65, h = H + 0.18, isCeiling = true},
		{x = -5.2, z = -3.2, hx = 1.22, hz = 0.62, h = 2.30},
		{x = -5.4, z = 2.2, hx = 0.92, hz = 0.62, h = 1.50}]
	for c in cols:
		walls.append({x = c[0], z = c[1], hx = 0.22, hz = 0.22, h = H + 0.1})
	return {geo = g, walls = walls,
		ceilings = [{x = -2.5, z = 0, hx = 4.68, hz = d / 2 + 0.35, minY = H - 0.12, h = H + 0.34}],
		floors = [{x = 0, z = 0, hx = w / 2, hz = d / 2, y = 0.16}], windows = windows,
		crates = [[-2.4, -3.5, "green", 0.16], [3.6, 3.2, "green", 0.16], [-1.8, 2.8, "car", 0.16]], floorY = 0.16, sleepSpots = [[1.0, -2.5, 0.16]]}

static func mega(rng: WorldNoise.Rng) -> Dictionary:
	var w := 16.0
	var d := 12.0
	var fh := 3.6
	var ry := fh * 2.0
	var t := 0.3
	var conc: int = [0x828588, 0x7a7d79, 0x8b8378][int(rng.next() * 3.0)]
	var trim := 0x4c5156
	var dark := 0x2a2d30
	var stairC := 0x6f7478
	var nosingC := 0x3b4045
	var railC := 0x2f353b
	var g := WorldGeo.new()
	var floors: Array = []
	var ceilings: Array = []
	var walls: Array = []
	var windows: Array = []
	g.box(w + 0.8, 3.2, d + 0.8, 0x5c5b58, {y = -1.6})
	g.box(w, 0.16, d, 0x62625e, {y = 0.08, vary = 0.08})
	floors.append({x = 0, z = 0, hx = w / 2, hz = d / 2, y = 0.16})
	for cx in [-7.7, -2.6, 2.6, 7.7]:
		for cz in [-5.7, 5.7]:
			g.box(0.55, ry + 1.4, 0.55, trim, {x = cx, y = (ry + 1.4) / 2, z = cz})
			walls.append({x = cx, z = cz, hx = 0.29, hz = 0.29, h = ry + 1.42})
	for fl in 2:
		var by: float = fl * fh
		var wb := 1.15
		var wh := 1.45
		var wt: float = wb + wh
		for sideZ in [-d / 2, d / 2]:
			var is_front: bool = sideZ > 0.0
			var inZ: int = -1 if is_front else 1
			g.box(1.5, fh, t, conc, {x = -7.25, y = by + fh / 2, z = sideZ, vary = 0.12})
			g.box(1.5, fh, t, conc, {x = 7.25, y = by + fh / 2, z = sideZ, vary = 0.12})
			if is_front:
				g.box(1.5, fh, t, conc, {x = -3.15, y = by + fh / 2, z = sideZ, vary = 0.12})
				g.box(1.5, fh, t, conc, {x = 3.15, y = by + fh / 2, z = sideZ, vary = 0.12})
			else:
				g.box(7.8, fh, t, conc, {x = 0, y = by + fh / 2, z = sideZ, vary = 0.12})
			for wx in [-5.2, 5.2]:
				g.box(2.6, wb, t, conc, {x = wx, y = by + wb / 2, z = sideZ, vary = 0.10})
				g.box(2.6, fh - wt, t, conc, {x = wx, y = by + wt + (fh - wt) / 2, z = sideZ, vary = 0.10})
				g.box(2.74, 0.12, t + 0.14, trim, {x = wx, y = by + wb, z = sideZ})
				g.box(2.70, 0.12, t + 0.10, trim, {x = wx, y = by + wt, z = sideZ})
				windows.append({x = wx, y = by + wb + wh / 2, z = sideZ, w = 2.56, h = wh, ry = 0.0, inX = 0, inZ = inZ})
		for sideX in [-w / 2, w / 2]:
			var inX: int = 1 if sideX < 0.0 else -1
			g.box(t, fh, 2.2, conc, {x = sideX, y = by + fh / 2, z = -4.9, vary = 0.12})
			g.box(t, fh, 2.8, conc, {x = sideX, y = by + fh / 2, z = 0.0, vary = 0.12})
			g.box(t, fh, 2.2, conc, {x = sideX, y = by + fh / 2, z = 4.9, vary = 0.12})
			for wz in [-2.6, 2.6]:
				g.box(t, wb, 2.4, conc, {x = sideX, y = by + wb / 2, z = wz, vary = 0.10})
				g.box(t, fh - wt, 2.4, conc, {x = sideX, y = by + wt + (fh - wt) / 2, z = wz, vary = 0.10})
				g.box(t + 0.14, 0.12, 2.54, trim, {x = sideX, y = by + wb, z = wz})
				g.box(t + 0.10, 0.12, 2.50, trim, {x = sideX, y = by + wt, z = wz})
				windows.append({x = sideX, y = by + wb + wh / 2, z = wz, w = 2.36, h = wh, ry = PI / 2, inX = inX, inZ = 0})
		if fl == 1:
			g.box(4.8, 1.0, t, trim, {x = 0, y = by + 0.5, z = d / 2})
		else:
			g.box(5.0, 0.6, t + 0.1, trim, {x = 0, y = by + fh - 0.3, z = d / 2})
	g.box(12.2, 0.24, d, 0x6b6c6a, {x = -1.9, y = fh - 0.12, vary = 0.08})
	g.box(3.8, 0.24, 2.8, 0x6b6c6a, {x = 6.1, y = fh - 0.12, z = -4.6})
	floors.append({x = -1.9, z = 0, hx = 6.1, hz = d / 2, y = fh})
	floors.append({x = 6.1, z = -4.6, hx = 1.9, hz = 1.4, y = fh})
	ceilings.append({x = -1.9, z = 0, hx = 6.1, hz = d / 2, minY = fh - 0.26, h = fh})
	ceilings.append({x = 6.1, z = -4.6, hx = 1.9, hz = 1.4, minY = fh - 0.26, h = fh})
	g.box(12.2, 0.26, d, 0x646668, {x = 1.9, y = ry - 0.13, vary = 0.1})
	g.box(3.8, 0.26, 2.8, 0x646668, {x = -6.1, y = ry - 0.13, z = 4.6})
	floors.append({x = 1.9, z = 0, hx = 6.1, hz = d / 2, y = ry})
	floors.append({x = -6.1, z = 4.6, hx = 1.9, hz = 1.4, y = ry})
	ceilings.append({x = 1.9, z = 0, hx = 6.1, hz = d / 2, minY = ry - 0.28, h = ry})
	ceilings.append({x = -6.1, z = 4.6, hx = 1.9, hz = 1.4, minY = ry - 0.28, h = ry})
	_staircase(g, walls, floors, 6.1, 0.0, 3.24, -1.0, -1.0, fh, stairC, nosingC, trim, railC)
	_staircase(g, walls, floors, -6.1, fh, -3.24, 1.0, 1.0, fh, stairC, nosingC, trim, railC)
	g.box(w, 1.15, t, trim, {y = ry + 0.57, z = -d / 2})
	g.box(w, 1.15, t, trim, {y = ry + 0.57, z = d / 2})
	g.box(t, 1.15, d, trim, {x = -w / 2, y = ry + 0.57})
	g.box(t, 1.15, d, trim, {x = w / 2, y = ry + 0.57})
	g.box(3.8, 2.6, 3.2, 0x52575c, {x = 5.2, y = ry + 1.3, z = -3.4, vary = 0.08})
	g.box(3.96, 0.18, 3.36, trim, {x = 5.2, y = ry + 2.62, z = -3.4})
	g.box(1.1, 1.9, 0.12, dark, {x = 3.3, y = ry + 1.0, z = -3.4, ry = PI / 2})
	g.cyl(0.14, 0.22, 6.2, 8, 0x8b3a2e, {x = 5.2, y = ry + 5.7, z = -3.4})
	g.box(1.8, 0.1, 0.1, 0xcc4433, {x = 5.2, y = ry + 7.7, z = -3.4})
	g.box(0.35, 0.35, 0.35, 0xff2222, {x = 5.2, y = ry + 8.8, z = -3.4})
	for fl in 2:
		var by: float = fl * fh
		var wb := 1.15
		var wh := 1.45
		var wt: float = wb + wh
		walls.append_array([
			{x = -7.25, z = -d / 2, hx = 0.77, hz = t / 2 + 0.05, minY = by, h = by + fh},
			{x = 7.25, z = -d / 2, hx = 0.77, hz = t / 2 + 0.05, minY = by, h = by + fh},
			{x = -7.25, z = d / 2, hx = 0.77, hz = t / 2 + 0.05, minY = by, h = by + fh},
			{x = 7.25, z = d / 2, hx = 0.77, hz = t / 2 + 0.05, minY = by, h = by + fh},
			{x = 0, z = -d / 2, hx = 3.92, hz = t / 2 + 0.05, minY = by, h = by + fh},
			{x = -3.15, z = d / 2, hx = 0.77, hz = t / 2 + 0.05, minY = by, h = by + fh},
			{x = 3.15, z = d / 2, hx = 0.77, hz = t / 2 + 0.05, minY = by, h = by + fh}])
		for sideZ in [-d / 2, d / 2]:
			for wx in [-5.2, 5.2]:
				walls.append({x = wx, z = sideZ, hx = 1.32, hz = t / 2 + 0.05, minY = by, h = by + wb})
				walls.append({x = wx, z = sideZ, hx = 1.32, hz = t / 2 + 0.05, minY = by + wt, h = by + fh, isCeiling = true})
		for sideX in [-w / 2, w / 2]:
			walls.append({x = sideX, z = -4.9, hx = t / 2 + 0.05, hz = 1.12, minY = by, h = by + fh})
			walls.append({x = sideX, z = 0.0, hx = t / 2 + 0.05, hz = 1.42, minY = by, h = by + fh})
			walls.append({x = sideX, z = 4.9, hx = t / 2 + 0.05, hz = 1.12, minY = by, h = by + fh})
			for wz in [-2.6, 2.6]:
				walls.append({x = sideX, z = wz, hx = t / 2 + 0.05, hz = 1.22, minY = by, h = by + wb})
				walls.append({x = sideX, z = wz, hx = t / 2 + 0.05, hz = 1.22, minY = by + wt, h = by + fh, isCeiling = true})
	walls.append_array([
		{x = 0, z = -d / 2, hx = w / 2 + 0.02, hz = t / 2 + 0.05, minY = ry, h = ry + 1.18},
		{x = -w / 2, z = 0, hx = t / 2 + 0.05, hz = d / 2 + 0.02, minY = ry, h = ry + 1.18},
		{x = w / 2, z = 0, hx = t / 2 + 0.05, hz = d / 2 + 0.02, minY = ry, h = ry + 1.18},
		{x = -5.2, z = d / 2, hx = 2.8, hz = t / 2 + 0.05, minY = ry, h = ry + 1.18},
		{x = 5.2, z = d / 2, hx = 2.8, hz = t / 2 + 0.05, minY = ry, h = ry + 1.18},
		{x = 0, z = d / 2, hx = 2.45, hz = 0.22, minY = fh - 0.62, h = fh, isCeiling = true},
		{x = 0, z = d / 2, hx = 2.45, hz = 0.22, minY = fh, h = fh + 1.05},
		{x = 0, z = d / 2, hx = 2.45, hz = 0.22, minY = ry, h = ry + 1.18},
		{x = 5.2, z = -3.4, hx = 1.92, hz = 1.62, minY = ry - 0.05, h = ry + 2.70, isCeiling = true},
		{x = 5.2, z = -3.4, hx = 0.24, hz = 0.24, minY = ry + 2.65, h = ry + 9.0}])
	floors.append({x = 5.2, z = -3.4, hx = 1.92, hz = 1.62, y = ry + 2.70})
	return {geo = g, walls = walls, floors = floors, ceilings = ceilings, windows = windows,
		stairs = [[6.1, 0.0, 3.24, -1.0], [-6.1, fh, -3.24, 1.0]], fh = fh,
		crates = [[-4.5, -2.5, "green", 0.16], [1.8, -3.5, "green", fh], [1.6, 1.2, "red", ry]], floorY = 0.16,
		sleepSpots = [[-1.2, -3.5, 0.16], [-0.5, 2.2, fh], [0.5, -2.4, ry]]}

static func _staircase(g: WorldGeo, walls: Array, floors: Array, sx: float, baseY: float, startZ: float, dirZ: float, railSideX: float, fh: float, stairC: int, nosingC: int, trim: int, railC: int) -> void:
	var steps := 12
	var rise: float = fh / steps
	var run := 0.56
	var stairW := 3.16
	var midZ: float = startZ + dirZ * (run * (steps - 1) * 0.5)
	var spanZ: float = run * steps
	var slopeAng: float = atan2(fh, spanZ)
	var diagLen: float = Vector2(fh, spanZ).length()
	for i in steps:
		var sy: float = baseY + (i + 1) * rise
		var sz: float = startZ + dirZ * (i * run)
		var thick: float = rise if i == 0 else 0.34
		var minY: float = baseY if i == 0 else sy - thick
		g.box(stairW, thick, run + 0.04, stairC, {x = sx, y = sy - thick * 0.5, z = sz, vary = 0.06})
		g.box(stairW + 0.02, 0.045, 0.07, nosingC, {x = sx, y = sy - 0.015, z = sz - dirZ * (run * 0.46)})
		floors.append({x = sx, z = sz, hx = stairW * 0.5, hz = run * 0.54, y = sy})
		walls.append({x = sx, z = sz, hx = stairW * 0.5, hz = run * 0.50, minY = minY, h = sy, isCeiling = true, isStairStep = true})
	var innerX: float = sx + railSideX * (stairW * 0.5 + 0.06)
	var outerX: float = sx - railSideX * (stairW * 0.5 + 0.04)
	var pitchX: float = slopeAng if dirZ < 0.0 else -slopeAng
	g.box(0.14, 0.34, diagLen + 0.2, trim, {x = innerX, y = baseY + fh * 0.5 - 0.14, z = midZ, rx = pitchX})
	g.box(0.10, 0.30, diagLen + 0.15, trim, {x = outerX, y = baseY + fh * 0.5 - 0.14, z = midZ, rx = pitchX})
	g.box(0.08, 0.08, diagLen + 0.25, railC, {x = innerX, y = baseY + fh * 0.5 + 0.88, z = midZ, rx = pitchX})
	for k in 4:
		var f: float = k / 3.0
		var pz: float = startZ + dirZ * (f * (steps - 1) * run)
		var py: float = baseY + (0.5 + f * (steps - 1)) * rise
		g.box(0.07, 0.94, 0.07, railC, {x = innerX, y = py + 0.47, z = pz})
	var railEdgeX: float = 4.28 if railSideX < 0.0 else -4.28
	var guardMidZ: float = 1.35 if dirZ < 0.0 else -1.35
	var guardLen := 8.9
	g.box(0.10, 0.08, guardLen, railC, {x = railEdgeX, y = baseY + fh + 0.95, z = guardMidZ})
	g.box(0.10, 0.06, guardLen, railC, {x = railEdgeX, y = baseY + fh + 0.50, z = guardMidZ})
	var p := -4.0
	while p <= 4.0:
		g.box(0.08, 1.0, 0.08, railC, {x = railEdgeX, y = baseY + fh + 0.50, z = guardMidZ + p})
		p += 2.0
	walls.append({x = railEdgeX, z = guardMidZ, hx = 0.10, hz = guardLen * 0.5, minY = baseY + fh, h = baseY + fh + 1.02})
