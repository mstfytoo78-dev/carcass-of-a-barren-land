# WorldTrader V1.0.0
# By Jv Perm
# 03-19-2000
extends Node3D
class_name WorldTrader

var game = null
var terrain: WorldTerrain
var seed_v: int = 171

var house_x: float = 0.0
var house_z: float = 0.0
var ground_y: float = 0.0
var floor_y: float = 0.24
var safe_radius: float = 14.0
var interact_radius: float = 2.15
var interact_pos: Vector3 = Vector3.ZERO
var closed: bool = false

var trader_day: int = 0
var trader_discount: int = 0
var trader_stock: Dictionary = {}

var _npc: Node3D
var _shutter: Node3D
var _shop_light: OmniLight3D
var _rng := RandomNumberGenerator.new()

func setup(g, t: WorldTerrain, seed_val: int) -> void:
	game = g
	terrain = t
	seed_v = seed_val
	_rng.seed = seed_val + 919
	var spot := _find_flat_spot()
	house_x = spot.x
	house_z = spot.z
	ground_y = spot.y
	_build_camp()
	interact_pos = Vector3(house_x, ground_y + floor_y, house_z + 3.05)
	_init_trader_day(1)

func _find_flat_spot() -> Vector3:
	var site := terrain.site_of_type("trader")
	if not site.is_empty():
		return Vector3(site.x, terrain.get_height(site.x, site.z), site.z)
	var best_x := 36.0
	var best_z := 24.0
	var best_score := 1e9
	var angle := 0.0
	while angle < TAU:
		for rad in [28.0, 38.0, 48.0, 58.0]:
			var cx: float = cos(angle) * rad
			var cz: float = sin(angle) * rad
			var h0: float = terrain.get_height(cx, cz)
			if h0 < 2.2 or h0 > 24.0:
				continue
			var hs := [h0, terrain.get_height(cx + 3.4, cz + 3.0), terrain.get_height(cx - 3.4, cz + 3.0), terrain.get_height(cx + 3.4, cz - 3.0), terrain.get_height(cx - 3.4, cz - 3.0)]
			var min_h: float = hs.min()
			var max_h: float = hs.max()
			var slope: float = max_h - min_h
			var score: float = slope * 10.0 + absf(rad - 36.0) * 0.04
			if score < best_score:
				best_score = score
				best_x = cx
				best_z = cz
		angle += PI / 12.0
	return Vector3(best_x, terrain.get_height(best_x, best_z), best_z)

func _build_npc() -> Node3D:
	var npc := Node3D.new()
	var g := WorldGeo.new()
	var skin := 0xd9a882
	var hair := 0x241a13
	var shirt := 0xe7d9c4
	var jacket := 0x7c3f2c
	var apron := 0x4b3621
	var pants := 0x334155
	var boots := 0x261d17
	for sx in [-0.11, 0.11]:
		g.box(0.16, 0.72, 0.17, pants, {x = sx, y = 0.44})
		g.box(0.17, 0.16, 0.24, boots, {x = sx, y = 0.08, z = 0.03})
	g.box(0.42, 0.56, 0.23, shirt, {y = 1.12})
	g.box(0.15, 0.55, 0.25, jacket, {x = -0.145, y = 1.12})
	g.box(0.15, 0.55, 0.25, jacket, {x = 0.145, y = 1.12})
	g.box(0.44, 0.55, 0.08, jacket, {y = 1.12, z = -0.10})
	g.box(0.32, 0.36, 0.04, apron, {y = 1.00, z = 0.125})
	g.box(0.13, 0.44, 0.14, jacket, {x = -0.29, y = 1.15, z = -0.09, rx = -0.58})
	g.box(0.10, 0.12, 0.10, skin, {x = -0.29, y = 0.93, z = -0.24, rx = -0.58})
	g.box(0.13, 0.44, 0.14, jacket, {x = 0.29, y = 1.15, z = -0.09, rx = -0.58})
	g.box(0.10, 0.12, 0.10, skin, {x = 0.29, y = 0.93, z = -0.24, rx = -0.58})
	g.cyl(0.075, 0.085, 0.10, 8, skin, {y = 1.72})
	g.box(0.25, 0.27, 0.25, skin, {y = 1.89})
	g.box(0.27, 0.09, 0.27, hair, {y = 2.02, z = -0.01})
	g.box(0.27, 0.19, 0.07, hair, {y = 1.92, z = -0.115})
	g.box(0.04, 0.12, 0.18, hair, {x = -0.125, y = 1.96, z = -0.03})
	g.box(0.04, 0.12, 0.18, hair, {x = 0.125, y = 1.96, z = -0.03})
	for ex in [-0.058, 0.058]:
		g.box(0.052, 0.036, 0.016, 0xf8fafc, {x = ex, y = 1.845, z = 0.124})
		g.box(0.024, 0.026, 0.020, 0x111827, {x = ex, y = 1.844, z = 0.128})
		g.box(0.062, 0.014, 0.022, hair, {x = ex, y = 1.882, z = 0.126})
	g.box(0.032, 0.042, 0.032, skin, {y = 1.805, z = 0.132})
	g.box(0.068, 0.014, 0.012, 0x7a4236, {y = 1.758, z = 0.126})
	npc.add_child(_mesh_from(g, 0.9, 0.0))
	return npc

func _mesh_from(g: WorldGeo, rough: float, metal: float) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	mi.mesh = g.to_mesh()
	mi.material_override = WorldGeo.vc_material(rough, metal)
	return mi

func _build_camp() -> void:
	var g := WorldGeo.new()
	var wood := 0x7c5434
	var dwood := 0x47301d
	var stone := 0x575d66
	var roof := 0x3b4d3e
	var red := 0xb91c1c
	var cream := 0xfef3c7
	var lantern := 0xffe484

	g.box(7.4, 1.8, 6.2, stone, {y = -0.78})
	g.box(7.0, 0.16, 5.8, dwood, {y = 0.16})
	floor_y = 0.24
	var fy := floor_y

	g.box(6.2, 3.1, 0.24, wood, {y = fy + 1.55, z = -2.3})
	g.box(0.24, 3.1, 4.6, wood, {x = -3.1, y = fy + 1.55})
	g.box(0.24, 3.1, 4.6, wood, {x = 3.1, y = fy + 1.55})

	g.box(1.85, 3.1, 0.24, wood, {x = -2.175, y = fy + 1.55, z = 2.3})
	g.box(1.85, 3.1, 0.24, wood, {x = 2.175, y = fy + 1.55, z = 2.3})
	g.box(2.5, 1.05, 0.24, wood, {y = fy + 0.525, z = 2.3})
	g.box(2.5, 0.65, 0.24, wood, {y = fy + 2.775, z = 2.3})
	g.box(2.8, 0.12, 0.62, dwood, {y = fy + 1.08, z = 2.32})

	g.box(6.9, 0.24, 5.3, roof, {y = fy + 3.22})
	g.box(6.4, 0.42, 4.7, roof, {y = fy + 3.52})
	for i in 6:
		var sx: float = -1.25 + float(i) * 0.5
		g.box(0.49, 0.08, 1.05, red if i % 2 == 0 else cream, {x = sx, y = fy + 2.52, z = 2.82, rx = 0.24})

	g.box(2.3, 0.08, 0.06, 0x3b2414, {y = fy + 3.05, z = 2.52})
	g.box(0.18, 0.26, 0.18, lantern, {x = -1.35, y = fy + 2.30, z = 2.58})
	g.box(0.18, 0.26, 0.18, lantern, {x = 1.35, y = fy + 2.30, z = 2.58})

	g.box(2.4, 1.65, 0.08, dwood, {x = -1.45, y = fy + 1.85, z = -2.14})
	for i in 2:
		var wy: float = fy + (2.38 if i == 0 else 1.94)
		g.box(0.72, 0.16, 0.10, 0x37414a, {x = -1.45, y = wy, z = -1.98})
		g.box(0.05, 0.05, 0.14, dwood, {x = -1.45 - 0.28, y = wy - 0.07, z = -2.02})
		g.box(0.05, 0.05, 0.14, dwood, {x = -1.45 + 0.28, y = wy - 0.07, z = -2.02})
	g.box(0.46, 0.14, 0.10, 0x2a2e33, {x = -1.92, y = fy + 1.46, z = -1.98})
	g.box(0.40, 0.12, 0.10, 0xb5651d, {x = -1.02, y = fy + 1.46, z = -1.98})

	g.box(3.4, 0.14, 0.95, dwood, {y = 0.06, z = 3.25})
	g.box(0.16, 2.5, 0.16, dwood, {x = -2.9, y = fy + 1.25, z = 2.95})
	g.box(0.16, 2.5, 0.16, dwood, {x = 2.9, y = fy + 1.25, z = 2.95})

	for sy in [1.25, 1.75, 2.25]:
		g.box(2.2, 0.07, 0.44, dwood, {x = 1.45, y = fy + sy, z = -1.96})
	for mx in [0.75, 1.30, 1.85]:
		g.box(0.36, 0.24, 0.24, 0xf8fafc, {x = mx, y = fy + 2.40, z = -1.95})
		g.box(0.16, 0.05, 0.26, 0xdc2626, {x = mx, y = fy + 2.40, z = -1.95})
	for i in 4:
		var ax: float = 0.65 + float(i) * 0.52
		g.box(0.38, 0.22, 0.24, 0x3f6212 if i % 2 == 0 else 0xca8a04, {x = ax, y = fy + 1.90, z = -1.95})
	for i in 3:
		g.cyl(0.09, 0.09, 0.22, 8, 0xea580c, {x = 0.62 + float(i) * 0.26, y = fy + 1.40, z = -1.95})
	for i in 4:
		g.cyl(0.065, 0.07, 0.28, 8, 0x38bdf8 if i % 2 == 0 else 0xef4444, {x = 1.52 + float(i) * 0.22, y = fy + 1.43, z = -1.95})

	var root := Node3D.new()
	root.position = Vector3(house_x, ground_y, house_z)
	add_child(root)
	root.add_child(_mesh_from(g, 0.86, 0.0))

	_shop_light = OmniLight3D.new()
	_shop_light.light_color = Color(1.0, 0.81, 0.47)
	_shop_light.omni_range = 16.0
	_shop_light.light_energy = 1.8
	_shop_light.position = Vector3(0, fy + 2.35, 1.1)
	root.add_child(_shop_light)

	var shutter_g := WorldGeo.new()
	shutter_g.box(2.56, 1.42, 0.10, dwood, {})
	_shutter = Node3D.new()
	_shutter.position = Vector3(0, fy + 1.78, 2.34)
	_shutter.visible = false
	_shutter.add_child(_mesh_from(shutter_g, 0.9, 0.0))
	root.add_child(_shutter)

	_npc = _build_npc()
	_npc.position = Vector3(0, fy, 1.55)
	root.add_child(_npc)

	var body := StaticBody3D.new()
	body.collision_layer = 1
	root.add_child(body)
	_box(body, 0, 0, 3.7, 3.1, -1.6, fy)
	_box(body, 0, 3.25, 1.75, 0.5, -0.2, 0.13)
	_box(body, 0, 0, 3.30, 2.50, fy, fy + 3.15)
	_box(body, 0, 0, 3.48, 2.68, fy + 3.08, fy + 3.38)
	_box(body, 0, 0, 3.22, 2.38, fy + 3.32, fy + 3.74)
	_box(body, 0, 2.82, 1.55, 0.56, fy + 2.38, fy + 2.68)
	_box(body, -2.9, 2.95, 0.14, 0.14, fy, fy + 2.6)
	_box(body, 2.9, 2.95, 0.14, 0.14, fy, fy + 2.6)

func _box(body: StaticBody3D, lx: float, lz: float, hx: float, hz: float, y0: float, y1: float) -> void:
	var cs := CollisionShape3D.new()
	var bs := BoxShape3D.new()
	bs.size = Vector3(hx * 2.0, y1 - y0, hz * 2.0)
	cs.shape = bs
	cs.position = Vector3(lx, (y0 + y1) * 0.5, lz)
	body.add_child(cs)

func _init_trader_day(day: int) -> void:
	trader_day = maxi(1, day)
	var r: float = ItemData.day_hash(trader_day, seed_v)
	if r < 0.20:
		trader_discount = 30
	elif r < 0.36:
		trader_discount = 25
	elif r < 0.52:
		trader_discount = 20
	else:
		trader_discount = 0
	trader_stock.clear()
	for d in ItemData.TRADER_DEALS:
		trader_stock[str(d.id)] = int(d.max)

func get_deal_cost(deal: Dictionary) -> Dictionary:
	var out := {}
	var is_sell: bool = bool(deal.get("sell", false))
	for k in (deal.cost as Dictionary).keys():
		var n: int = int(deal.cost[k])
		if is_sell or trader_discount <= 0:
			out[k] = n
		else:
			out[k] = maxi(1, roundi(float(n) * (1.0 - float(trader_discount) / 100.0)))
	return out

func get_deal_stock(deal_id: String) -> int:
	if trader_stock.has(deal_id):
		return int(trader_stock[deal_id])
	for d in ItemData.TRADER_DEALS:
		if d.id == deal_id:
			return int(d.max)
	return 0

func is_closed() -> bool:
	return closed

func in_range(pos: Vector3) -> bool:
	return pos.distance_to(interact_pos) < interact_radius + 1.0

func execute_trade(deal_id: String, inv: Inventory) -> String:
	var deal: Variant = null
	for d in ItemData.TRADER_DEALS:
		if d.id == deal_id:
			deal = d
	if deal == null:
		return "صفقة غير معروفة"
	var rem: int = get_deal_stock(deal_id)
	if rem <= 0:
		return "نفد هذا الغرض من المخزون — يتجدد غداً!"
	var cost := get_deal_cost(deal)
	if not inv.can_afford(cost):
		return "مواردك لا تكفي لإتمام الصفقة!"
	inv.pay(cost)
	for k in (deal.give as Dictionary).keys():
		inv.add(k, int(deal.give[k]))
	trader_stock[deal_id] = maxi(0, rem - 1)
	return "تم البيع: %s" % str(deal.label) if bool(deal.get("sell", false)) else "تم الشراء: %s" % str(deal.label)

func tick(dt: float, zombies: Array) -> void:
	if game == null:
		return
	if int(game.day_num) != trader_day:
		_init_trader_day(int(game.day_num))
	var is_night_now: bool = bool(game.is_night()) if game.has_method("is_night") else false
	if closed != is_night_now:
		closed = is_night_now
		if _shutter != null:
			_shutter.visible = is_night_now
		if _npc != null:
			_npc.visible = not is_night_now
		if _shop_light != null:
			_shop_light.light_energy = 0.35 if is_night_now else 1.8
	if not is_night_now:
		for z in zombies:
			if not is_instance_valid(z) or z.get("_dead"):
				continue
			var d: float = Vector2(z.global_position.x - house_x, z.global_position.z - house_z).length()
			if d < safe_radius and d > 0.1:
				var push: float = (safe_radius - d) * 0.6 * dt * 6.0
				var dir := Vector2(z.global_position.x - house_x, z.global_position.z - house_z) / d
				z.global_position.x += dir.x * push
				z.global_position.z += dir.y * push
