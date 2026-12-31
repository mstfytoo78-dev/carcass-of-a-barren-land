# SantaEvent V1.0.0
# By Jv Perm
# 03-19-2000
extends Node
class_name SantaEvent

# The New Year event. On the first of January (by the phone's own date) a blue
# moon rises, Santa flies to his castle and waits there. Once beaten he stays
# away until the next year.
#
# phase: off, coming, arrival, waiting, intro, fight, won, done

const FLIGHT := [Vector3(-170.0, 80.0, 40.0), Vector3(-90.0, 68.0, -20.0), Vector3(10.0, 58.0, -60.0),
	Vector3(75.0, 46.0, -5.0), Vector3(45.0, 34.0, 60.0), Vector3(-12.0, 20.0, 66.0), Vector3(-7.0, 7.0, 26.0), Vector3(0.0, 0.66, 4.0)]
const PARKED := Vector3(-27.0, 0.66, 12.0)
const MOON_PASS := 3.4

var game = null
var castle: SantaCastle
var boss: SantaBoss
var sleigh: SantaSleigh
var phase := "off"
var blue_moon := false
var date_override: Dictionary = {} # tests only

var _check_t := 0.0
var _wait_t := 0.0
var _t := 0.0
var _pre := 0.0
var _marks := {}
var _cam: Camera3D
var _shake := 0.0
var _seen_intro := false
var _gift: Node3D

var _layer: CanvasLayer
var _bars: Array[ColorRect] = []
var _black: ColorRect
var _sub: Label
var _sub_t := 0.0
var _skip: Button
var _boss_box: Control
var _boss_fill: ColorRect

func setup(g) -> void:
	game = g
	_build_ui()

# ------------------------------------------------------------------- dates

func today() -> Dictionary:
	return date_override if not date_override.is_empty() else Time.get_date_dict_from_system()

func is_event_day() -> bool:
	var d := today()
	return int(d.month) == 1 and int(d.day) == 1 and int(d.year) >= 2027

func _saved() -> Dictionary:
	var year: int = int(today().year)
	var v: Variant = game.active_world.get("santa", {})
	if not (v is Dictionary) or int((v as Dictionary).get("year", 0)) != year:
		v = {"year": year, "arrived": false, "defeated": false}
		game.active_world["santa"] = v
	return v

# ------------------------------------------------------------------- world

func on_world_entered() -> void:
	_ensure_nodes()
	_shut_down()
	_seen_intro = false
	_check_date()

func _ensure_nodes() -> void:
	var root_node: Node3D = game.world._world_root
	if is_instance_valid(castle) and castle.get_parent() == root_node:
		return
	castle = SantaCastle.new()
	root_node.add_child(castle)
	castle.build(game.world._detail_texture())
	boss = null
	sleigh = null

func _ensure_actors() -> void:
	if is_instance_valid(boss) and boss.get_parent() == game.world._world_root:
		return
	sleigh = SantaSleigh.new()
	game.world._world_root.add_child(sleigh)
	sleigh.build(game)
	boss = SantaBoss.new()
	game.world._world_root.add_child(boss)
	boss.home = _at(SantaCastle.THRONE + Vector3(0.0, -0.22, -0.45))
	boss.floor_y = SantaCastle.world_origin().y + 0.1
	boss.setup(game)
	boss.died.connect(_on_boss_died)

func _at(local: Vector3) -> Vector3:
	return SantaCastle.world_origin() + local

# Leaves the castle shut and empty.
func _shut_down() -> void:
	_end_cinematic()
	phase = "off"
	_set_blue(false)
	_boss_box.visible = false
	_sub.text = ""
	if is_instance_valid(_gift):
		_gift.queue_free()
	if is_instance_valid(boss):
		boss.visible = false
		boss.set_targetable(false)
		boss.set_solid(false)
		boss.mode = "throne"
	if is_instance_valid(sleigh):
		sleigh.visible = false
		sleigh.ring(false)
	if is_instance_valid(castle):
		castle.open_gate(false, true)

func _set_blue(flag: bool) -> void:
	if blue_moon == flag:
		return
	blue_moon = flag
	if flag:
		game._time_of_day = 0.95
	game._sky_key = -1.0
	game._update_sky_and_lights(game._time_of_day)

func _check_date() -> void:
	if game.active_world.is_empty():
		return
	if not is_event_day():
		if phase != "off":
			_shut_down()
		return
	if phase != "off" or bool(_saved().defeated):
		return
	_set_blue(true)
	_ensure_actors()
	if bool(_saved().arrived):
		_set_waiting()
	else:
		phase = "coming"
		_wait_t = 3.0

func _set_waiting() -> void:
	phase = "waiting"
	_boss_box.visible = false
	boss.reset_fight()
	sleigh.visible = true
	sleigh.ring(false)
	sleigh.global_position = _at(PARKED)
	sleigh.rotation = Vector3(0.0, PI * 0.5, 0.0)
	castle.open_gate(true)

func clear_zombies() -> void:
	for z in game._zombies:
		if is_instance_valid(z):
			z.queue_free()
	game._zombies.clear()

# Is the player near enough the castle that the dead should stay away?
func is_castle_ground(pos: Vector3) -> bool:
	return pos.z < -470.0

func _inside_walls(pos: Vector3) -> bool:
	var o := SantaCastle.world_origin()
	return absf(pos.x - o.x) < 38.0 and pos.z < o.z + 40.0 and pos.z > o.z - 44.0

# ------------------------------------------------------------------ frames

func _process(delta: float) -> void:
	if game == null or game.in_lobby or game.active_world.is_empty() or not is_instance_valid(castle):
		if phase != "off":
			_shut_down()
		_boss_box.visible = false
		return
	if _sub_t > 0.0:
		_sub_t -= delta
		if _sub_t <= 0.0:
			_sub.text = ""
	if blue_moon and not game.in_cave:
		game._time_of_day = 0.95
	_check_t -= delta
	if _check_t <= 0.0 and game.is_playing:
		_check_t = 2.0
		_check_date()

	match phase:
		"coming":
			if game.is_playing and not game.in_cave and game.player.hp > 0.0:
				_wait_t -= delta
				if _wait_t <= 0.0:
					_begin_arrival()
		"arrival":
			_step_arrival(delta)
		"waiting":
			var p: Vector3 = game.get_target_position()
			if game.is_playing and game.player.hp > 0.0 and _inside_walls(p):
				if game.in_vehicle:
					game.toggle_vehicle()
				else:
					_begin_intro()
		"intro":
			_step_intro(delta)
		"fight":
			_boss_fill.size.x = 520.0 * clampf(boss.hp / SantaBoss.MAX_HP, 0.0, 1.0)
			_boss_box.visible = game.is_playing
			if game.player.hp <= 0.0 or game.get_target_position().distance_to(_at(Vector3.ZERO)) > 90.0:
				_set_waiting()
		"won":
			_step_won(delta)
	_shake = maxf(0.0, _shake - delta * 1.6)

# ------------------------------------------------------------ cinematic kit

func _build_ui() -> void:
	_layer = CanvasLayer.new()
	_layer.layer = 15
	add_child(_layer)
	for i in 2:
		var bar := ColorRect.new()
		bar.color = Color.BLACK
		bar.mouse_filter = Control.MOUSE_FILTER_IGNORE
		bar.anchor_right = 1.0
		bar.anchor_top = float(i)
		bar.anchor_bottom = float(i)
		bar.offset_top = 0.0 if i == 0 else -72.0
		bar.offset_bottom = 72.0 if i == 0 else 0.0
		bar.visible = false
		_layer.add_child(bar)
		_bars.append(bar)
	_black = ColorRect.new()
	_black.set_anchors_preset(Control.PRESET_FULL_RECT)
	_black.color = Color(0.0, 0.0, 0.0, 0.0)
	_black.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_layer.add_child(_black)

	_sub = Label.new()
	_sub.anchor_right = 1.0
	_sub.anchor_top = 1.0
	_sub.anchor_bottom = 1.0
	_sub.offset_top = -190.0
	_sub.offset_bottom = -76.0
	_sub.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_sub.vertical_alignment = VERTICAL_ALIGNMENT_BOTTOM
	_sub.add_theme_font_size_override("font_size", 32)
	_sub.add_theme_color_override("font_color", Color(0.93, 0.96, 1.0))
	_sub.add_theme_color_override("font_outline_color", Color(0.0, 0.0, 0.0))
	_sub.add_theme_constant_override("outline_size", 10)
	_sub.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_layer.add_child(_sub)

	_skip = Button.new()
	_skip.text = "تخطي"
	_skip.anchor_left = 1.0
	_skip.anchor_right = 1.0
	_skip.offset_left = -170.0
	_skip.offset_right = -26.0
	_skip.offset_top = 14.0
	_skip.offset_bottom = 62.0
	_skip.add_theme_font_size_override("font_size", 24)
	_skip.visible = false
	_skip.pressed.connect(skip)
	_layer.add_child(_skip)

	_boss_box = Control.new()
	_boss_box.anchor_left = 0.5
	_boss_box.anchor_right = 0.5
	_boss_box.offset_left = -260.0
	_boss_box.offset_right = 260.0
	_boss_box.offset_top = 76.0
	_boss_box.offset_bottom = 122.0
	_boss_box.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_boss_box.visible = false
	_layer.add_child(_boss_box)
	var title := Label.new()
	title.text = "سانتا كلوز"
	title.size = Vector2(520.0, 26.0)
	title.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	title.add_theme_font_size_override("font_size", 20)
	title.add_theme_color_override("font_outline_color", Color.BLACK)
	title.add_theme_constant_override("outline_size", 8)
	_boss_box.add_child(title)
	var back := ColorRect.new()
	back.position = Vector2(-3.0, 29.0)
	back.size = Vector2(526.0, 18.0)
	back.color = Color(0.0, 0.0, 0.0, 0.75)
	back.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_boss_box.add_child(back)
	_boss_fill = ColorRect.new()
	_boss_fill.position = Vector2(0.0, 32.0)
	_boss_fill.size = Vector2(520.0, 12.0)
	_boss_fill.color = Color(0.78, 0.04, 0.06)
	_boss_fill.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_boss_box.add_child(_boss_fill)

func _subtitle(text: String, secs: float) -> void:
	_sub.text = text
	_sub_t = secs

func _begin_cinematic() -> void:
	_t = 0.0
	_marks = {}
	clear_zombies()
	game.is_playing = false
	game.player.fire_held = false
	game.player.move_input = Vector2.ZERO
	game.hud.hide_for_cinematic()
	_cam = Camera3D.new()
	_cam.fov = 66.0
	_cam.far = 700.0
	add_child(_cam)
	_cam.current = true
	for b in _bars:
		b.visible = true
	_skip.visible = true
	_boss_box.visible = false

func _end_cinematic() -> void:
	if not is_instance_valid(_cam):
		return
	_cam.current = false
	_cam.queue_free()
	_cam = null
	for b in _bars:
		b.visible = false
	_skip.visible = false
	_black.color.a = 0.0
	_sub.text = ""
	if not game.in_lobby:
		var back: Camera3D = game.vehicle.cam if game.in_vehicle else game.player.camera
		back.current = true
		game.is_playing = true
		game.hud.set_hud_visible(true)

# True once, the first frame the timeline passes `at`.
func _once(id: String, at: float) -> bool:
	if _t < at or _marks.has(id):
		return false
	_marks[id] = true
	return true

func _look(from: Vector3, to: Vector3) -> void:
	var jitter := Vector3(randf() - 0.5, randf() - 0.5, randf() - 0.5) * _shake
	_cam.global_position = from + jitter
	_cam.look_at(to + jitter * 0.5, Vector3.UP)

static func _spline(pts: Array, u: float) -> Vector3:
	var n: int = pts.size() - 1
	var f: float = clampf(u, 0.0, 0.9999) * n
	var i: int = int(f)
	var a: Vector3 = pts[maxi(i - 1, 0)]
	var b: Vector3 = pts[i]
	var c: Vector3 = pts[i + 1]
	var d: Vector3 = pts[mini(i + 2, n)]
	return b.cubic_interpolate(c, a, d, f - i)

func skip() -> void:
	if phase == "arrival":
		_finish_arrival()
	elif phase == "intro":
		_finish_intro()

# ----------------------------------------------------------------- arrival

func _begin_arrival() -> void:
	phase = "arrival"
	_begin_cinematic()
	_ensure_actors()
	castle.open_gate(false, true)
	sleigh.visible = true
	sleigh.ring(true)
	boss.reset_fight()
	boss.mode = "sit"
	_pre = 0.0
	_subtitle("القمر الأزرق طلع…", 3.5)

func _fly(u: float) -> void:
	var here: Vector3 = _at(_spline(FLIGHT, u))
	var ahead: Vector3 = _at(_spline(FLIGHT, u + 0.02))
	var dir: Vector3 = ahead - here
	if u > 0.93:
		dir = Vector3(0.0, 0.0, 1.0)
	var yaw: float = atan2(dir.x, dir.z)
	var pitch: float = -atan2(dir.y, Vector2(dir.x, dir.z).length())
	var w: float = smoothstep(0.82, 1.0, u)
	sleigh.global_position = here
	sleigh.rotation = Vector3(lerpf(pitch, 0.0, w), lerp_angle(yaw, 0.0, w), sin(u * 11.0) * 0.18 * (1.0 - w))

# Opening shot: the whole sleigh crosses the face of the blue moon.
func _moon_pass(origin: Vector3, u: float) -> void:
	var moon: Vector3 = game._sky_dir(47.8, 20.4)
	var eye := origin + Vector3(0.0, 3.0, 8.0)
	var right := moon.cross(Vector3.UP).normalized()
	sleigh.global_position = eye + moon * 38.0 + right * lerpf(-20.0, 18.0, u) + Vector3(0.0, -3.5 + sin(u * PI) * 1.5, 0.0)
	sleigh.rotation = Vector3(-0.12, atan2(right.x, right.z), 0.0)
	boss.global_transform = sleigh.global_transform * Transform3D(Basis.IDENTITY, Vector3(0.0, -0.3, -0.75))
	_cam.fov = 46.0
	_look(eye, eye + moon * 38.0)

func _step_arrival(delta: float) -> void:
	var origin := SantaCastle.world_origin()
	if _pre < MOON_PASS:
		_pre += delta
		_moon_pass(origin, clampf(_pre / MOON_PASS, 0.0, 1.0))
		return
	_t += delta
	if _t < 9.0:
		var u: float = clampf(_t / 9.0, 0.0, 1.0)
		_fly(u * u * (3.0 - 2.0 * u) * 0.35 + u * 0.65)
		boss.global_transform = sleigh.global_transform * Transform3D(Basis.IDENTITY, Vector3(0.0, -0.3, -0.75))
		var focus: Vector3 = sleigh.global_position + sleigh.global_basis * Vector3(0.0, 1.2, 2.0)
		if _t < 3.0:
			_look(origin + Vector3(14.0, 2.0, 30.0), focus)
		elif _t < 6.4:
			_cam.fov = 56.0
			_look(sleigh.global_position + sleigh.global_basis * Vector3(9.0, 2.5, 12.0 - (_t - 3.0) * 2.4), focus)
		else:
			_cam.fov = 66.0
			_look(origin + Vector3(13.0, 1.6, 15.0), focus)
		return
	var front := origin + Vector3(0.0, 0.1, 18.0)
	if _once("land", 9.0):
		sleigh.global_position = _at(FLIGHT[-1])
		sleigh.rotation = Vector3.ZERO
		sleigh.ring(false)
		_shake = 0.9
		boss.global_position = origin + Vector3(0.0, 0.1, 4.0)
		boss.slam_fx()
		boss.global_position = sleigh.global_position + Vector3(0.0, -0.3, -0.75)
		_marks["from"] = boss.global_position
	if _once("away", 10.0):
		# The sleigh slides off to the side while the camera is on him.
		sleigh.global_position = _at(PARKED)
		sleigh.rotation = Vector3(0.0, PI * 0.5, 0.0)
	if _t < 10.0:
		_look(origin + Vector3(7.0, 2.0, 15.0), boss.global_position + Vector3(0.0, 2.0, 0.0))
		return
	if _t < 11.3:
		boss.strike_pose("air")
		var u: float = clampf((_t - 10.0) / 1.2, 0.0, 1.0)
		boss.rotation = Vector3.ZERO
		boss.global_position = (_marks["from"] as Vector3).lerp(front, u) + Vector3(0.0, sin(u * PI) * 7.0, 0.0)
		_look(front + Vector3(5.0, 0.7, 9.0), boss.global_position + Vector3(0.0, 1.8, 0.0))
		return
	if _once("thud", 11.2):
		boss.global_position = front
		boss.strike_pose("impact")
		boss.slam_fx()
		_shake = 1.0
	if _t < 12.4:
		_look(front + Vector3(3.5, 0.9, 7.5), front + Vector3(0.0, 1.7, 0.0))
		return
	if _once("roar", 12.4):
		boss.mode = "roar"
		boss.say("roar", 6.0)
		_subtitle("رااااااااه!", 2.4)
	if _t < 15.2:
		_shake = maxf(_shake, 0.22)
		_cam.fov = 58.0
		var u: float = (_t - 12.4) / 2.8
		_look(front + Vector3(1.6 - u * 0.8, 1.5, 6.2 - u * 1.8), front + Vector3(0.0, 2.9, 0.0))
		return
	if _once("turn", 15.2):
		boss.mode = "walk"
		boss.walk_speed = 3.4
		boss.rotation.y = PI
		_cam.fov = 66.0
	if _t < 18.6:
		boss.global_position = front + Vector3(0.0, 0.0, -(_t - 15.2) * 3.6)
		_black.color.a = smoothstep(17.8, 18.6, _t)
		_look(front + Vector3(4.5, 2.6, 8.0), boss.global_position + Vector3(0.0, 2.2, -4.0))
		return
	if _once("sit", 18.6):
		boss.reset_fight()
		castle.open_gate(true)
		_subtitle("سانتا كلوز دخل گلعته… وينتظرك.\nالحگ الشارع شمالاً", 5.0)
	_black.color.a = 1.0 - smoothstep(18.6, 19.3, _t)
	var u: float = clampf((_t - 18.6) / 3.0, 0.0, 1.0)
	_look(origin + Vector3(0.0, 4.0, -18.0 - u * 6.0), origin + SantaCastle.THRONE + Vector3(0.0, 2.2, 0.0))
	if _t >= 22.0:
		_finish_arrival()

func _finish_arrival() -> void:
	_saved().arrived = true
	game.save_current_world()
	_end_cinematic()
	_set_waiting()
	_subtitle("سانتا كلوز ينتظرك في گلعته — شمال الخارطة", 5.0)

# ------------------------------------------------------------------- intro

func _begin_intro() -> void:
	phase = "intro"
	_begin_cinematic()
	castle.open_gate(false)
	boss.reset_fight()
	_marks["short"] = _seen_intro

func _step_intro(delta: float) -> void:
	_t += delta
	var origin := SantaCastle.world_origin()
	var throne: Vector3 = boss.home
	var stand := origin + Vector3(0.0, 0.1, -29.0)
	var head_up := Vector3(0.0, 2.9, 0.0)
	# A second try skips straight to the laugh.
	if bool(_marks.short) and _once("jump", 0.0):
		_t = 7.4
		boss.global_position = stand
	if _t < 2.2:
		var u: float = smoothstep(0.0, 1.0, _t / 2.2)
		_cam.fov = lerpf(70.0, 52.0, u)
		_look((origin + Vector3(3.0, 4.0, 14.0)).lerp(origin + Vector3(1.5, 3.4, -24.0), u), throne + Vector3(0.0, 2.2, 0.0))
		return
	if _once("rise", 2.2):
		boss.mode = "stand"
		boss.say("grunt", 4.0)
	if _t < 3.8:
		var u: float = smoothstep(2.2, 3.8, _t)
		boss.global_position = throne.lerp(stand, u) + Vector3(0.0, sin(u * PI) * 0.8, 0.0)
		_cam.fov = 60.0
		_look(stand + Vector3(3.0, 0.8, 7.0), boss.global_position + Vector3(0.0, 2.2, 0.0))
		return
	if _once("face", 3.8):
		boss.global_position = stand
		boss.mode = "talk"
		boss.say("line_face", 8.0)
		_subtitle("FACE ME!… AND GET YOUR GIFT.\nواجهني… واحصل على هديتك", 3.8)
	if _t < 7.4:
		var u: float = (_t - 3.8) / 3.6
		_cam.fov = 48.0
		_look(stand + Vector3(-1.4 + u * 0.6, 2.5, 5.2 - u * 1.4), stand + head_up)
		return
	if _once("laugh", 7.4):
		boss.mode = "laugh"
		boss.say("laugh", 8.0)
		_subtitle("HO… HO… HO…", 3.4)
	if _t < 10.8:
		var u: float = (_t - 7.4) / 3.4
		_cam.fov = 58.0
		_look(stand + Vector3(2.4 - u * 1.2, 0.5, 4.6), stand + head_up)
		return
	if _once("roar", 10.8):
		boss.mode = "roar"
		boss.say("roar", 6.0)
		_shake = 0.5
	_cam.fov = 66.0
	_look(stand + Vector3(1.8, 0.9, 6.6), stand + Vector3(0.0, 2.7, 0.0))
	if _t >= 12.8:
		_finish_intro()

func _finish_intro() -> void:
	_seen_intro = true
	_end_cinematic()
	phase = "fight"
	castle.open_gate(false)
	boss.global_position = SantaCastle.world_origin() + Vector3(0.0, 0.1, -29.0)
	boss.begin_fight()

# ----------------------------------------------------------------- victory

func _on_boss_died() -> void:
	phase = "won"
	_t = 0.0
	_marks = {}
	_boss_box.visible = false
	var s := _saved()
	s.defeated = true
	s.arrived = true
	game.save_current_world()

func _step_won(delta: float) -> void:
	_t += delta
	if _t > 4.5 and is_instance_valid(boss) and boss.visible:
		boss.scale = Vector3.ONE * maxf(0.05, 1.0 - (_t - 4.5) * 0.7)
		if _t > 5.8:
			boss.visible = false
	if _once("gift", 5.8):
		_drop_gift(Vector3(boss.global_position.x, boss.floor_y, boss.global_position.z))
		castle.open_gate(true)
		_set_blue(false)
		_subtitle("هدية سانتا — اقترب وافتحها", 5.0)
	if not is_instance_valid(_gift):
		return
	_gift.rotation.y += delta * 0.8
	if game.is_playing and game.player.hp > 0.0 and game.player.global_position.distance_to(_gift.global_position) < 2.8:
		_open_gift()

func _drop_gift(at: Vector3) -> void:
	_gift = Node3D.new()
	game.world._world_root.add_child(_gift)
	_gift.global_position = at
	var wrap := SantaCastle.mk_mat(Color(0.65, 0.03, 0.05), 0.5, 0.0, 0.35)
	var ribbon := SantaCastle.mk_mat(Color(1.0, 0.78, 0.2), 0.3, 0.7, 1.2)
	for part in [[Vector3(1.5, 1.3, 1.5), wrap, 0.65], [Vector3(1.55, 1.35, 0.24), ribbon, 0.67], [Vector3(0.24, 1.35, 1.55), ribbon, 0.67], [Vector3(0.5, 0.35, 0.5), ribbon, 1.5]]:
		var mi := MeshInstance3D.new()
		var bm := BoxMesh.new()
		bm.size = part[0]
		mi.mesh = bm
		mi.material_override = part[1]
		mi.position.y = part[2]
		_gift.add_child(mi)
	var glow := OmniLight3D.new()
	glow.light_color = Color(1.0, 0.8, 0.35)
	glow.omni_range = 9.0
	glow.position.y = 2.2
	_gift.add_child(glow)

func _open_gift() -> void:
	_gift.queue_free()
	_gift = null
	phase = "done"
	var loot: Dictionary = ItemData.roll_loot("red", 14, RandomNumberGenerator.new())
	loot["medkit"] = int(loot.get("medkit", 0)) + 4
	for ammo in [["ammo_556", 180], ["ammo_762", 200], ["ammo_sniper", 20], ["fuel", 6]]:
		loot[ammo[0]] = int(loot.get(ammo[0], 0)) + int(ammo[1])
	var parts: Array[String] = []
	for k in loot:
		game.inv.add(str(k), int(loot[k]))
		parts.append("%s×%d" % [ItemData.item_name(str(k)), int(loot[k])])
	game.inventory.coins += 1500
	if game.profile != null:
		game.profile.add_xp(1500)
	if game.sfx != null:
		game.sfx.play("pickup", 0.0)
	_subtitle("هدية سانتا: +1500 ذهب\n" + "، ".join(parts.slice(0, 6)) + "…", 7.0)
	game.save_current_world()
