extends RefCounted
class_name IconGen

# Procedural Crisp RGBA Vector-Raster Icon Generator for Android & Desktop
# Fixes Android NotoColorEmoji invisibility in Godot 4 SystemFont — every HUD, Lobby,
# Vault, Settings & World button gets a sharp, colorful 64x64 ImageTexture cached in memory!

const SZ: int = 64
static var _cache: Dictionary = {}

static func get_icon(icon_name: String) -> ImageTexture:
	if _cache.has(icon_name):
		return _cache[icon_name] as ImageTexture
	var img := Image.create(SZ, SZ, false, Image.FORMAT_RGBA8)
	img.fill(Color(0, 0, 0, 0))
	_draw_icon(img, icon_name)
	var tex := ImageTexture.create_from_image(img)
	_cache[icon_name] = tex
	return tex

static func _blend(img: Image, x: int, y: int, col: Color) -> void:
	if x < 0 or y < 0 or x >= SZ or y >= SZ or col.a <= 0.001:
		return
	var dst: Color = img.get_pixel(x, y)
	var a: float = col.a
	var out_a: float = a + dst.a * (1.0 - a)
	if out_a <= 0.001:
		return
	var r: float = (col.r * a + dst.r * dst.a * (1.0 - a)) / out_a
	var g: float = (col.g * a + dst.g * dst.a * (1.0 - a)) / out_a
	var b: float = (col.b * a + dst.b * dst.a * (1.0 - a)) / out_a
	img.set_pixel(x, y, Color(r, g, b, out_a))

static func _circle(img: Image, cx: float, cy: float, r: float, col: Color) -> void:
	var x0: int = maxi(0, int(floor(cx - r - 1.5)))
	var x1: int = mini(SZ - 1, int(ceil(cx + r + 1.5)))
	var y0: int = maxi(0, int(floor(cy - r - 1.5)))
	var y1: int = mini(SZ - 1, int(ceil(cy + r + 1.5)))
	for y in range(y0, y1 + 1):
		for x in range(x0, x1 + 1):
			var d: float = sqrt((float(x) - cx) * (float(x) - cx) + (float(y) - cy) * (float(y) - cy))
			var aa: float = clampf(r + 0.6 - d, 0.0, 1.0)
			if aa > 0.0:
				_blend(img, x, y, Color(col.r, col.g, col.b, col.a * aa))

static func _ring(img: Image, cx: float, cy: float, r: float, thick: float, col: Color) -> void:
	var half_t: float = thick * 0.5
	var x0: int = maxi(0, int(floor(cx - r - half_t - 1.5)))
	var x1: int = mini(SZ - 1, int(ceil(cx + r + half_t + 1.5)))
	var y0: int = maxi(0, int(floor(cy - r - half_t - 1.5)))
	var y1: int = mini(SZ - 1, int(ceil(cy + r + half_t + 1.5)))
	for y in range(y0, y1 + 1):
		for x in range(x0, x1 + 1):
			var d: float = absf(sqrt((float(x) - cx) * (float(x) - cx) + (float(y) - cy) * (float(y) - cy)) - r)
			var aa: float = clampf(half_t + 0.6 - d, 0.0, 1.0)
			if aa > 0.0:
				_blend(img, x, y, Color(col.r, col.g, col.b, col.a * aa))

static func _rect(img: Image, x0: float, y0: float, w: float, h: float, col: Color, rad: float = 0.0) -> void:
	var ix0: int = maxi(0, int(floor(x0 - 1.0)))
	var ix1: int = mini(SZ - 1, int(ceil(x0 + w + 1.0)))
	var iy0: int = maxi(0, int(floor(y0 - 1.0)))
	var iy1: int = mini(SZ - 1, int(ceil(y0 + h + 1.0)))
	var cx: float = x0 + w * 0.5
	var cy: float = y0 + h * 0.5
	var hw: float = maxf(0.1, w * 0.5 - rad)
	var hh: float = maxf(0.1, h * 0.5 - rad)
	for y in range(iy0, iy1 + 1):
		for x in range(ix0, ix1 + 1):
			var dx: float = maxf(absf(float(x) - cx) - hw, 0.0)
			var dy: float = maxf(absf(float(y) - cy) - hh, 0.0)
			var d: float = sqrt(dx * dx + dy * dy) - rad
			var aa: float = clampf(0.6 - d, 0.0, 1.0)
			if aa > 0.0:
				if col.a <= 0.001:
					img.set_pixel(x, y, Color(0, 0, 0, 0))
				else:
					_blend(img, x, y, Color(col.r, col.g, col.b, col.a * aa))

static func _seg(img: Image, p0: Vector2, p1: Vector2, thick: float, col: Color) -> void:
	var half_t: float = thick * 0.5
	var x0: int = maxi(0, int(floor(minf(p0.x, p1.x) - half_t - 1.5)))
	var x1: int = mini(SZ - 1, int(ceil(maxf(p0.x, p1.x) + half_t + 1.5)))
	var y0: int = maxi(0, int(floor(minf(p0.y, p1.y) - half_t - 1.5)))
	var y1: int = mini(SZ - 1, int(ceil(maxf(p0.y, p1.y) + half_t + 1.5)))
	var ab: Vector2 = p1 - p0
	var len_sq: float = maxf(0.0001, ab.length_squared())
	for y in range(y0, y1 + 1):
		for x in range(x0, x1 + 1):
			var p := Vector2(float(x), float(y))
			var t: float = clampf((p - p0).dot(ab) / len_sq, 0.0, 1.0)
			var d: float = p.distance_to(p0 + ab * t)
			var aa: float = clampf(half_t + 0.6 - d, 0.0, 1.0)
			if aa > 0.0:
				_blend(img, x, y, Color(col.r, col.g, col.b, col.a * aa))

static func _tri(img: Image, a: Vector2, b: Vector2, c: Vector2, col: Color) -> void:
	var x0: int = maxi(0, int(floor(minf(a.x, minf(b.x, c.x)) - 1.0)))
	var x1: int = mini(SZ - 1, int(ceil(maxf(a.x, maxf(b.x, c.x)) + 1.0)))
	var y0: int = maxi(0, int(floor(minf(a.y, minf(b.y, c.y)) - 1.0)))
	var y1: int = mini(SZ - 1, int(ceil(maxf(a.y, maxf(b.y, c.y)) + 1.0)))
	var area: float = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)
	var sgn: float = 1.0 if area >= 0.0 else -1.0
	for y in range(y0, y1 + 1):
		for x in range(x0, x1 + 1):
			var px: float = float(x)
			var py: float = float(y)
			var e1: float = ((b.x - a.x) * (py - a.y) - (b.y - a.y) * (px - a.x)) * sgn
			var e2: float = ((c.x - b.x) * (py - b.y) - (c.y - b.y) * (px - b.x)) * sgn
			var e3: float = ((a.x - c.x) * (py - c.y) - (a.y - c.y) * (px - c.x)) * sgn
			if e1 >= -0.5 and e2 >= -0.5 and e3 >= -0.5:
				_blend(img, x, y, col)

static func _draw_icon(img: Image, n: String) -> void:
	var white := Color(0.98, 0.99, 1.0, 1.0)
	var gold := Color(1.0, 0.80, 0.22, 1.0)
	var orange := Color(0.98, 0.48, 0.12, 1.0)
	var red := Color(0.94, 0.24, 0.20, 1.0)
	var cyan := Color(0.28, 0.82, 1.0, 1.0)
	var green := Color(0.26, 0.88, 0.44, 1.0)
	var steel := Color(0.76, 0.82, 0.88, 1.0)
	var dark := Color(0.14, 0.17, 0.22, 1.0)
	var purple := Color(0.84, 0.50, 1.0, 1.0)
	var brown := Color(0.68, 0.44, 0.24, 1.0)

	match n:
		"fire", "avatar_flame":
			# Vibrant multi-tone flame icon (matching Screenshot 3 & 6!)
			_circle(img, 32, 40, 16, orange)
			_tri(img, Vector2(16, 38), Vector2(32, 8), Vector2(48, 38), orange)
			_tri(img, Vector2(20, 42), Vector2(22, 18), Vector2(34, 34), orange)
			_tri(img, Vector2(30, 34), Vector2(44, 20), Vector2(44, 42), red)
			_circle(img, 32, 43, 10, gold)
			_tri(img, Vector2(23, 42), Vector2(32, 20), Vector2(41, 42), gold)
			_circle(img, 32, 46, 5, Color(1.0, 0.97, 0.82, 1.0))
		"scope":
			_ring(img, 32, 32, 19, 3.6, cyan)
			_seg(img, Vector2(8, 32), Vector2(23, 32), 3.4, cyan)
			_seg(img, Vector2(41, 32), Vector2(56, 32), 3.4, cyan)
			_seg(img, Vector2(32, 8), Vector2(32, 23), 3.4, cyan)
			_seg(img, Vector2(32, 41), Vector2(32, 56), 3.4, cyan)
			_circle(img, 32, 32, 4.2, red)
		"jump":
			_tri(img, Vector2(32, 10), Vector2(14, 30), Vector2(50, 30), white)
			_rect(img, 24, 28, 16, 24, white, 3.0)
		"crouch":
			# Bent yellow/amber leg silhouette (like Screenshot 6!)
			_seg(img, Vector2(28, 13), Vector2(42, 32), 9.0, gold)
			_seg(img, Vector2(42, 32), Vector2(22, 48), 8.5, gold)
			_rect(img, 14, 45, 16, 7, orange, 3.0)
			_circle(img, 42, 32, 5.0, orange)
		"reload":
			_ring(img, 32, 32, 17, 4.6, cyan)
			# Cut two arc gaps and add directional arrowheads
			_rect(img, 44, 24, 12, 12, Color(0, 0, 0, 0))
			_tri(img, Vector2(48, 16), Vector2(54, 29), Vector2(39, 25), cyan)
			_tri(img, Vector2(16, 48), Vector2(10, 35), Vector2(25, 39), cyan)
		"grenade":
			_circle(img, 32, 38, 15, Color(0.28, 0.56, 0.28))
			_rect(img, 25, 18, 14, 7, steel, 2.0)
			_seg(img, Vector2(38, 20), Vector2(46, 14), 3.5, gold)
			_ring(img, 21, 19, 5.5, 2.6, gold)
			_seg(img, Vector2(20, 34), Vector2(44, 34), 2.4, dark)
			_seg(img, Vector2(20, 42), Vector2(44, 42), 2.4, dark)
			_circle(img, 48, 12, 4.5, orange)
		"eye":
			_seg(img, Vector2(10, 32), Vector2(32, 17), 4.0, white)
			_seg(img, Vector2(32, 17), Vector2(54, 32), 4.0, white)
			_seg(img, Vector2(10, 32), Vector2(32, 47), 4.0, white)
			_seg(img, Vector2(32, 47), Vector2(54, 32), 4.0, white)
			_circle(img, 32, 32, 10.5, cyan)
			_circle(img, 32, 32, 5.0, dark)
			_circle(img, 29, 29, 2.2, white)
		"pause":
			_rect(img, 18, 14, 10, 36, gold, 3.0)
			_rect(img, 36, 14, 10, 36, gold, 3.0)
		"play":
			_tri(img, Vector2(18, 12), Vector2(52, 32), Vector2(18, 52), white)
		"dance":
			# Expressive dancing character silhouette in bright purple/white
			_circle(img, 32, 13, 6.5, purple)
			_seg(img, Vector2(32, 20), Vector2(30, 38), 6.5, white)
			_seg(img, Vector2(31, 24), Vector2(14, 15), 5.0, purple)
			_seg(img, Vector2(31, 24), Vector2(49, 29), 5.0, purple)
			_seg(img, Vector2(30, 38), Vector2(18, 54), 5.5, white)
			_seg(img, Vector2(30, 38), Vector2(46, 52), 5.5, white)
		"build", "hammer":
			_seg(img, Vector2(16, 50), Vector2(40, 26), 7.5, brown)
			_rect(img, 28, 12, 24, 12, steel, 3.0)
			_rect(img, 42, 10, 8, 16, white, 2.0)
		"car":
			_rect(img, 10, 30, 44, 14, green, 4.0)
			_rect(img, 18, 18, 26, 14, Color(0.22, 0.72, 0.36), 4.0)
			_rect(img, 22, 21, 18, 8, cyan, 2.0)
			_circle(img, 20, 45, 7.0, dark)
			_circle(img, 20, 45, 3.0, steel)
			_circle(img, 44, 45, 7.0, dark)
			_circle(img, 44, 45, 3.0, steel)
		"vault":
			# Red/gold tactical toolbox (like Screenshot 3!)
			_rect(img, 10, 22, 44, 30, red, 5.0)
			_rect(img, 22, 13, 20, 10, dark, 3.0)
			_rect(img, 25, 16, 14, 6, Color(0, 0, 0, 0))
			_rect(img, 10, 33, 44, 4, Color(0.55, 0.10, 0.08))
			_rect(img, 27, 30, 10, 10, gold, 2.0)
		"settings":
			_ring(img, 32, 32, 14, 7.0, steel)
			_circle(img, 32, 32, 6.0, dark)
			for i in range(8):
				var a: float = float(i) * PI * 0.25
				var p0 := Vector2(32.0 + cos(a) * 16.0, 32.0 + sin(a) * 16.0)
				var p1 := Vector2(32.0 + cos(a) * 24.0, 32.0 + sin(a) * 24.0)
				_seg(img, p0, p1, 6.5, steel)
		"rankings":
			# Gold medal + ribbon (Screenshot 3!)
			_tri(img, Vector2(18, 8), Vector2(30, 8), Vector2(32, 28), red)
			_tri(img, Vector2(46, 8), Vector2(34, 8), Vector2(32, 28), Color(0.18, 0.50, 0.92))
			_circle(img, 32, 39, 15, gold)
			_ring(img, 32, 39, 11, 2.5, orange)
			_circle(img, 32, 39, 5, white)
		"achievements":
			# Golden Trophy cup (Screenshot 3!)
			_rect(img, 19, 12, 26, 20, gold, 6.0)
			_ring(img, 16, 21, 6.0, 3.2, gold)
			_ring(img, 48, 21, 6.0, 3.2, gold)
			_rect(img, 28, 32, 8, 13, orange, 2.0)
			_rect(img, 18, 45, 28, 7, gold, 3.0)
		"online", "world":
			_circle(img, 32, 32, 21, Color(0.12, 0.56, 0.88))
			_circle(img, 24, 24, 9, green)
			_circle(img, 41, 36, 8, green)
			_ring(img, 32, 32, 21, 3.0, cyan)
			_seg(img, Vector2(12, 32), Vector2(52, 32), 2.0, Color(0.7, 0.92, 1.0, 0.65))
			_seg(img, Vector2(32, 12), Vector2(32, 52), 2.0, Color(0.7, 0.92, 1.0, 0.65))
		"info":
			_circle(img, 32, 32, 21, Color(0.16, 0.52, 0.92))
			_circle(img, 32, 20, 4.0, white)
			_rect(img, 28, 28, 8, 18, white, 3.0)
		"exit":
			_rect(img, 14, 10, 26, 44, brown, 3.0)
			_circle(img, 34, 33, 3.2, gold)
			_seg(img, Vector2(36, 32), Vector2(54, 32), 4.5, red)
			_tri(img, Vector2(56, 32), Vector2(46, 23), Vector2(46, 41), red)
		"close":
			_seg(img, Vector2(16, 16), Vector2(48, 48), 6.5, white)
			_seg(img, Vector2(48, 16), Vector2(16, 48), 6.5, white)
		"back":
			_seg(img, Vector2(48, 32), Vector2(16, 32), 5.5, white)
			_tri(img, Vector2(12, 32), Vector2(26, 18), Vector2(26, 46), white)
		"plus":
			_rect(img, 28, 12, 8, 40, white, 3.0)
			_rect(img, 12, 28, 40, 8, white, 3.0)
		"trash":
			_rect(img, 18, 22, 28, 30, red, 4.0)
			_rect(img, 14, 15, 36, 6, white, 2.0)
			_rect(img, 25, 10, 14, 5, white, 2.0)
			_seg(img, Vector2(26, 28), Vector2(26, 46), 3.0, dark)
			_seg(img, Vector2(32, 28), Vector2(32, 46), 3.0, dark)
			_seg(img, Vector2(38, 28), Vector2(38, 46), 3.0, dark)
		"edit":
			_seg(img, Vector2(16, 48), Vector2(44, 20), 8.0, gold)
			_tri(img, Vector2(11, 53), Vector2(15, 42), Vector2(22, 49), white)
			_seg(img, Vector2(42, 22), Vector2(49, 15), 8.0, orange)
		"check":
			_seg(img, Vector2(14, 34), Vector2(26, 46), 6.5, green)
			_seg(img, Vector2(26, 46), Vector2(50, 18), 6.5, green)
		"clothes":
			_rect(img, 20, 16, 24, 36, green, 4.0)
			_tri(img, Vector2(20, 16), Vector2(8, 26), Vector2(20, 32), green)
			_tri(img, Vector2(44, 16), Vector2(56, 26), Vector2(44, 32), green)
			_circle(img, 32, 16, 6.0, dark)
		"mic":
			_rect(img, 25, 12, 14, 24, cyan, 7.0)
			_ring(img, 32, 30, 13, 3.4, white)
			_rect(img, 16, 12, 32, 18, Color(0, 0, 0, 0))
			_rect(img, 25, 12, 14, 24, cyan, 7.0)
			_seg(img, Vector2(32, 43), Vector2(32, 52), 4.0, white)
			_seg(img, Vector2(22, 52), Vector2(42, 52), 4.0, white)
		"speaker":
			_rect(img, 12, 25, 11, 14, white, 2.0)
			_tri(img, Vector2(21, 25), Vector2(35, 14), Vector2(35, 50), white)
			_tri(img, Vector2(21, 39), Vector2(35, 14), Vector2(35, 50), white)
			_seg(img, Vector2(43, 24), Vector2(43, 40), 3.6, cyan)
			_seg(img, Vector2(50, 18), Vector2(50, 46), 3.6, cyan)
		"chat":
			_rect(img, 10, 14, 44, 28, white, 8.0)
			_tri(img, Vector2(18, 40), Vector2(14, 53), Vector2(30, 40), white)
			_circle(img, 23, 28, 3.5, dark)
			_circle(img, 32, 28, 3.5, dark)
			_circle(img, 41, 28, 3.5, dark)
		"backpack":
			_rect(img, 15, 18, 34, 36, red, 8.0)
			_rect(img, 24, 11, 16, 8, dark, 3.0)
			_rect(img, 20, 32, 24, 16, orange, 4.0)
			_rect(img, 28, 27, 8, 5, gold, 1.5)
		"flashlight":
			_seg(img, Vector2(16, 48), Vector2(38, 26), 10.0, steel)
			_seg(img, Vector2(36, 28), Vector2(44, 20), 14.0, gold)
			_tri(img, Vector2(42, 22), Vector2(58, 10), Vector2(54, 28), Color(1.0, 0.96, 0.55, 0.78))
		"bed":
			_rect(img, 10, 34, 44, 10, brown, 2.0)
			_rect(img, 10, 24, 6, 26, brown, 2.0)
			_rect(img, 48, 30, 6, 20, brown, 2.0)
			_rect(img, 17, 26, 12, 8, white, 3.0)
			_rect(img, 29, 28, 19, 8, cyan, 3.0)
		"heart":
			_circle(img, 23, 25, 11, red)
			_circle(img, 41, 25, 11, red)
			_tri(img, Vector2(13, 29), Vector2(51, 29), Vector2(32, 52), red)
		"food":
			_circle(img, 26, 26, 13, orange)
			_seg(img, Vector2(34, 34), Vector2(48, 48), 7.0, white)
			_circle(img, 50, 46, 4.0, white)
			_circle(img, 46, 50, 4.0, white)
		"water":
			_circle(img, 32, 39, 14, cyan)
			_tri(img, Vector2(19, 36), Vector2(32, 10), Vector2(45, 36), cyan)
			_circle(img, 27, 41, 3.5, white)
		"bolt":
			_tri(img, Vector2(36, 8), Vector2(18, 35), Vector2(34, 35), gold)
			_tri(img, Vector2(28, 56), Vector2(46, 29), Vector2(30, 29), gold)
		"skull", "avatar_skull":
			_circle(img, 32, 28, 16, white)
			_rect(img, 22, 38, 20, 12, white, 3.0)
			_circle(img, 25, 28, 4.5, dark)
			_circle(img, 39, 28, 4.5, dark)
			_rect(img, 30, 35, 4, 5, dark, 1.0)
		"sun":
			_circle(img, 32, 32, 13, gold)
			for i in range(8):
				var a: float = float(i) * PI * 0.25
				_seg(img, Vector2(32 + cos(a) * 17, 32 + sin(a) * 17), Vector2(32 + cos(a) * 24, 32 + sin(a) * 24), 3.6, gold)
		"barrel":
			_rect(img, 18, 12, 28, 40, red, 4.0)
			_rect(img, 17, 22, 30, 6, gold, 1.0)
			_rect(img, 17, 38, 30, 6, gold, 1.0)
		"wave":
			_circle(img, 32, 28, 15, green)
			_circle(img, 26, 26, 4.0, red)
			_circle(img, 38, 26, 4.0, red)
			_rect(img, 23, 36, 18, 5, dark, 2.0)
		"gun", "m4", "rifle":
			_rect(img, 10, 24, 42, 8, steel, 2.0)
			_rect(img, 48, 26, 10, 4, white, 1.0)
			_rect(img, 8, 26, 10, 11, dark, 2.0)
			_rect(img, 24, 32, 6, 13, dark, 2.0)
			_seg(img, Vector2(34, 32), Vector2(38, 45), 6.0, brown)
		"sniper":
			_rect(img, 6, 28, 52, 6, steel, 2.0)
			_rect(img, 22, 19, 18, 6, cyan, 2.0)
			_rect(img, 6, 29, 12, 11, brown, 2.0)
			_rect(img, 24, 34, 6, 10, dark, 2.0)
		"shotgun":
			_rect(img, 8, 25, 48, 7, steel, 2.0)
			_rect(img, 26, 32, 16, 6, brown, 2.0)
			_seg(img, Vector2(18, 30), Vector2(8, 44), 8.0, brown)
		"m60":
			_rect(img, 8, 22, 48, 10, steel, 2.0)
			_rect(img, 24, 32, 14, 14, green, 2.0)
			_rect(img, 10, 32, 6, 12, dark, 2.0)
		"pistol", "flare_gun":
			var col_p: Color = orange if n == "flare_gun" else steel
			_rect(img, 16, 20, 34, 11, col_p, 2.0)
			_seg(img, Vector2(22, 30), Vector2(17, 48), 9.0, dark)
		"axe":
			_seg(img, Vector2(16, 50), Vector2(46, 20), 6.5, brown)
			_tri(img, Vector2(34, 12), Vector2(52, 22), Vector2(40, 34), steel)
		"machete":
			_seg(img, Vector2(14, 50), Vector2(24, 40), 7.0, brown)
			_tri(img, Vector2(22, 38), Vector2(48, 12), Vector2(52, 26), steel)
			_tri(img, Vector2(22, 38), Vector2(34, 42), Vector2(52, 26), steel)
		"bat":
			_seg(img, Vector2(14, 50), Vector2(50, 14), 8.0, brown)
			_circle(img, 49, 15, 6.0, brown)
		"spear":
			_seg(img, Vector2(12, 52), Vector2(44, 20), 5.0, brown)
			_tri(img, Vector2(54, 10), Vector2(38, 18), Vector2(46, 26), steel)
		"bow":
			_ring(img, 24, 32, 20, 4.0, brown)
			_rect(img, 4, 8, 22, 48, Color(0, 0, 0, 0))
			_seg(img, Vector2(26, 12), Vector2(26, 52), 2.2, white)
			_seg(img, Vector2(18, 32), Vector2(52, 32), 3.0, gold)
			_tri(img, Vector2(56, 32), Vector2(46, 26), Vector2(46, 38), steel)
		"hands", "fist":
			_rect(img, 16, 22, 32, 26, gold, 8.0)
			_rect(img, 20, 44, 24, 10, orange, 3.0)
			_seg(img, Vector2(24, 22), Vector2(24, 34), 2.5, dark)
			_seg(img, Vector2(32, 22), Vector2(32, 34), 2.5, dark)
			_seg(img, Vector2(40, 22), Vector2(40, 34), 2.5, dark)
		"avatar_helmet":
			_circle(img, 32, 30, 18, green)
			_rect(img, 14, 30, 36, 10, dark, 3.0)
			_rect(img, 18, 32, 28, 7, cyan, 2.0)
		"avatar_crown":
			_rect(img, 14, 38, 36, 12, gold, 3.0)
			_tri(img, Vector2(14, 38), Vector2(16, 18), Vector2(28, 38), gold)
			_tri(img, Vector2(24, 38), Vector2(32, 14), Vector2(40, 38), gold)
			_tri(img, Vector2(36, 38), Vector2(48, 18), Vector2(50, 38), gold)
		"avatar_shield":
			_rect(img, 16, 12, 32, 24, cyan, 4.0)
			_tri(img, Vector2(16, 34), Vector2(48, 34), Vector2(32, 54), cyan)
			_rect(img, 22, 18, 20, 14, dark, 2.0)
		"avatar_wolf":
			_tri(img, Vector2(14, 24), Vector2(18, 10), Vector2(28, 22), steel)
			_tri(img, Vector2(50, 24), Vector2(46, 10), Vector2(36, 22), steel)
			_circle(img, 32, 34, 16, steel)
			_circle(img, 25, 32, 3.2, gold)
			_circle(img, 39, 32, 3.2, gold)
			_tri(img, Vector2(27, 42), Vector2(37, 42), Vector2(32, 49), dark)
		_:
			_circle(img, 32, 32, 16, cyan)

static func weapon_icon_name(wep_id: String) -> String:
	match wep_id:
		"m4", "rifle": return wep_id
		"sniper": return "sniper"
		"shotgun": return "shotgun"
		"m60": return "m60"
		"pistol", "flare_gun": return wep_id
		"axe": return "axe"
		"machete": return "machete"
		"bat": return "bat"
		"hammer": return "hammer"
		"spear": return "spear"
		"bow": return "bow"
		"hands": return "hands"
		_: return "gun"
