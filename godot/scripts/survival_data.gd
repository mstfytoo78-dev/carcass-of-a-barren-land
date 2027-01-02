extends RefCounted
class_name SurvivalInventory

# Full Survival Inventory, Durability, Crafting Recipes, Trader Catalog & Crate Loot Roller
# Mirrors js/items.js faithfully so survival gathering, cooking, healing, crafting & trading work natively!

signal changed()

var items: Dictionary = {}
var dur: Dictionary = {}
var coins: int = 25

static func get_item_defs() -> Dictionary:
	return {
		# Resources
		"wood":        {"name": "خشب",          "icon": "wood",     "type": "res"},
		"stone":       {"name": "حجر",          "icon": "stone",    "type": "res"},
		"fiber":       {"name": "ألياف",        "icon": "tree",     "type": "res"},
		"scrap":       {"name": "خردة معدنية",  "icon": "iron",     "type": "res"},
		"iron":        {"name": "خام الحديد",   "icon": "iron",     "type": "res"},
		"gold":        {"name": "ذهب خالص",     "icon": "coin",     "type": "res"},
		"coal":        {"name": "فحم حجري",     "icon": "stone",    "type": "res"},
		"cloth":       {"name": "قماش",         "icon": "bandage",  "type": "res"},
		"fuel":        {"name": "جالون وقود",   "icon": "gas",      "type": "res"},
		"repair_kit":  {"name": "عدة إصلاح",    "icon": "vault",    "type": "res"},
		"wool":        {"name": "صوف",          "icon": "snow",     "type": "res"},
		"leather":     {"name": "جلد",          "icon": "wood",     "type": "res"},
		# Armor
		"helmet1":     {"name": "خوذة",          "icon": "helmet",  "type": "armor", "slot": "head", "tier": 1, "protect": 0.30, "max_dur": 60},
		"helmet2":     {"name": "خوذة قتالية",   "icon": "helmet2", "type": "armor", "slot": "head", "tier": 2, "protect": 0.45, "max_dur": 110},
		"vest1":       {"name": "درع خفيف",      "icon": "vest",    "type": "armor", "slot": "body", "tier": 1, "protect": 0.25, "max_dur": 90},
		"vest2":       {"name": "درع ثقيل",      "icon": "vest2",   "type": "armor", "slot": "body", "tier": 2, "protect": 0.40, "max_dur": 160},
		# Consumables
		"raw_fish":    {"name": "سمك طازج",     "icon": "fish",     "type": "food", "food": 22.0, "water": 7.0},
		"cooked_fish": {"name": "سمك مشوي",     "icon": "fish",     "type": "food", "food": 66.0, "water": 14.0, "heal": 18.0, "stamina": 25.0},
		"berries":     {"name": "توت بري",      "icon": "berries",  "type": "food", "food": 16.0, "water": 6.0},
		"raw_meat":    {"name": "لحم نيء",      "icon": "meat",     "type": "food", "food": 24.0, "water": 0.0},
		"cooked_meat": {"name": "لحم مشوي",     "icon": "meat",     "type": "food", "food": 78.0, "water": 0.0, "heal": 20.0, "stamina": 25.0},
		"canned":      {"name": "طعام معلّب",   "icon": "meat",     "type": "food", "food": 44.0, "water": 8.0},
		"water_bottle":{"name": "زجاجة ماء",    "icon": "water",    "type": "food", "food": 0.0,  "water": 52.0},
		"soda":        {"name": "مشروب غازي",   "icon": "water",    "type": "food", "food": 8.0,  "water": 32.0, "stamina": 50.0},
		"bandage":     {"name": "ضمادة",        "icon": "bandage",  "type": "med",  "heal": 28.0},
		"medkit":      {"name": "حقيبة إسعاف",  "icon": "medkit",   "type": "med",  "heal": 78.0},
		# Ammo
		"ammo_9mm":    {"name": "رصاص 9 ملم",   "icon": "pistol",   "type": "ammo"},
		"ammo_shell":  {"name": "خرطوش",        "icon": "shotgun",  "type": "ammo"},
		"ammo_556":    {"name": "رصاص 5.56",    "icon": "m4",       "type": "ammo"},
		"ammo_762":    {"name": "رصاص 7.62",    "icon": "rifle",    "type": "ammo"},
		"ammo_sniper": {"name": "رصاص قناص",    "icon": "sniper",   "type": "ammo"},
		"arrow":       {"name": "سهام",         "icon": "bow",      "type": "ammo"},
		"flare_ammo":  {"name": "طلقة فلير",    "icon": "flare_gun","type": "ammo"},
		# Tools & Weapons (with durability for melee tools!)
		"hands":       {"name": "اليدين",       "icon": "hands",    "type": "tool"},
		"axe":         {"name": "فأس",          "icon": "axe",      "type": "tool", "max_dur": 45},
		"pickaxe":     {"name": "معول",         "icon": "pickaxe",  "type": "tool", "max_dur": 55},
		"hammer":      {"name": "مطرقة البناء", "icon": "hammer",   "type": "tool"},
		"spear":       {"name": "رمح",          "icon": "spear",    "type": "tool", "max_dur": 40},
		"bat":         {"name": "مضرب بيسبول",  "icon": "bat",      "type": "tool", "max_dur": 45},
		"machete":     {"name": "ساطور",        "icon": "machete",  "type": "tool", "max_dur": 60},
		"bow":         {"name": "قوس",          "icon": "bow",      "type": "gun"},
		"pistol":      {"name": "مسدس 9mm",     "icon": "pistol",   "type": "gun"},
		"shotgun":     {"name": "خرطوش",        "icon": "shotgun",  "type": "gun"},
		"rifle":       {"name": "رشاش AKM",     "icon": "rifle",    "type": "gun"},
		"m4":          {"name": "بندقية M4",    "icon": "m4",       "type": "gun"},
		"m60":         {"name": "بيكيسي PKM",   "icon": "m60",      "type": "gun"},
		"sniper":      {"name": "قناص AWM",     "icon": "sniper",   "type": "gun"},
		"flare_gun":   {"name": "مسدس فلير",    "icon": "flare_gun","type": "gun"},
		# Survival Placeables
		"workbench":   {"name": "طاولة التصنيع","icon": "crate",    "type": "place"},
		"campfire":    {"name": "نار مخيم",     "icon": "fire",     "type": "place"},
		"bed":         {"name": "سرير",         "icon": "bed",      "type": "place"},
		"wall":        {"name": "حاجز خشبي",    "icon": "crate",    "type": "place"},
		"spikes":      {"name": "فخ أشواك",     "icon": "spear",    "type": "place"},
		"torch_post":  {"name": "عمود إنارة",   "icon": "fire",     "type": "place"},
		"turret":      {"name": "برج رشاش آلي", "icon": "m60",      "type": "place"},
		"landmine":    {"name": "لغم أرضي",     "icon": "grenade",  "type": "place"},
		"fishing_rod": {"name": "سنارة صيد",    "icon": "spear",    "type": "res"},
	}

# One plain line per item so nothing in the bag is a mystery.
const DESCRIPTIONS := {
	"wood": "من قطع الأشجار. للبناء وصناعة الأدوات.",
	"stone": "من تكسير الصخور. للأدوات والبناء.",
	"fiber": "من الأعشاب. للضمادات والقوس.",
	"scrap": "من السيارات والصناديق. لصناعة السلاح والرصاص.",
	"iron": "من الكهف والصخور. لصناعة المعادن والسلاح.",
	"gold": "تدفعه للتاجر، ويدخل بالصناعات القوية.",
	"coal": "يدخل بصناعة الرصاص والألغام.",
	"cloth": "من الزومبي والصناديق. للضمادات وحقيبة الإسعاف.",
	"fuel": "بنزين بجلكان: استعمله يم سيارتك.",
	"repair_kit": "تصلّح بيها سيارتك المتضررة.",
	"wool": "من الخرفان. تحتاجه للسرير.",
	"leather": "جلد من صيد الحيوانات.",
	"helmet1": "تحمي راسك من ثلث الضربة.",
	"helmet2": "خوذة قوية بواقي وجه، تحمي أكثر وتدوم أطول.",
	"vest1": "يحمي صدرك من ربع الضربة.",
	"vest2": "صفائح ثقيلة للصدر والكتف، تحمي أكثر.",
	"raw_fish": "اشويه يشبع أكثر.",
	"cooked_fish": "يشبع ويرجّع صحة وطاقة.",
	"berries": "أكل خفيف يشبع ويروي شوية.",
	"raw_meat": "من الصيد. اشويه يصير أحسن بكثير.",
	"cooked_meat": "يشبع كثير ويرجّع صحة وطاقة.",
	"canned": "أكل معلّب يشبع.",
	"water_bottle": "تروي العطش.",
	"soda": "تروي وترجّع طاقة الركض.",
	"bandage": "ترجّع 28 صحة وتعالج أسوأ إصابة.",
	"medkit": "ترجّع 78 صحة وتعالج كل الإصابات، وبيها تنقذ صديقك.",
	"ammo_9mm": "رصاص المسدس.",
	"ammo_shell": "رصاص بندقية الخرطوش.",
	"ammo_556": "رصاص بندقية M4.",
	"ammo_762": "رصاص AKM والبيكيسي.",
	"ammo_sniper": "رصاص القناص.",
	"arrow": "سهام القوس.",
	"flare_ammo": "طلقة مسدس الفلير.",
	"axe": "تقطع بيها الخشب وتضرب.",
	"pickaxe": "تكسر بيه الصخر والمعادن.",
	"hammer": "للبناء ووضع الأغراض بالأرض.",
	"spear": "سلاح يد طويل.",
	"bat": "سلاح يد للضرب.",
	"machete": "سلاح يد حاد.",
	"bow": "سلاح هادئ ما يجلب الزومبي، يحتاج سهام.",
	"pistol": "مسدس خفيف.",
	"shotgun": "قوي من القريب.",
	"rifle": "رشاش قوي.",
	"m4": "بندقية دقيقة وسريعة.",
	"m60": "رشاش ثقيل بشريط طويل.",
	"sniper": "قنص من بعيد بمنظار.",
	"flare_gun": "إشارة ضوئية تطلب بيها إمدادات.",
	"workbench": "ضعها حتى تصنع الأشياء المتقدمة.",
	"campfire": "ضعها للطبخ والدفا.",
	"bed": "ضعه حتى تنام.",
	"wall": "حاجز يوقف الزومبي.",
	"spikes": "فخ يأذي الزومبي اللي يدوس عليه.",
	"torch_post": "يضوّي مكانك بالليل.",
	"turret": "يرمي الزومبي القريبين وحده.",
	"landmine": "ينفجر على الزومبي.",
	"fishing_rod": "الصيد بالسنارة بعده ما مفعّل بهاللعبة.",
}

static func get_recipes() -> Array[Dictionary]:
	return [
		{"id": "axe",         "out": 1,  "cat": "أدوات",   "need": {"wood": 3, "stone": 2}},
		{"id": "pickaxe",     "out": 1,  "cat": "أدوات",   "need": {"wood": 3, "stone": 3}},
		{"id": "hammer",      "out": 1,  "cat": "بناء",    "need": {"wood": 3, "stone": 2}},
		{"id": "workbench",   "out": 1,  "cat": "أساسي",   "need": {"wood": 4, "stone": 2}},
		{"id": "campfire",    "out": 1,  "cat": "بقاء",    "need": {"wood": 5, "stone": 3}},
		{"id": "bed",         "out": 1,  "cat": "بقاء",    "need": {"wool": 4, "wood": 4}},
		{"id": "cooked_meat", "out": 1,  "cat": "طعام",    "need": {"raw_meat": 1, "wood": 1}},
		{"id": "helmet1",     "out": 1,  "cat": "دروع",    "need": {"scrap": 6, "cloth": 2}},
		{"id": "helmet2",     "out": 1,  "cat": "دروع",    "need": {"scrap": 8, "iron": 4, "cloth": 2}},
		{"id": "vest1",       "out": 1,  "cat": "دروع",    "need": {"cloth": 5, "scrap": 4}},
		{"id": "vest2",       "out": 1,  "cat": "دروع",    "need": {"cloth": 6, "scrap": 8, "iron": 5}},
		{"id": "bandage",     "out": 2,  "cat": "علاج",    "need": {"fiber": 3}},
		{"id": "medkit",      "out": 1,  "cat": "علاج",    "need": {"bandage": 2, "cloth": 2, "scrap": 1}},
		{"id": "scrap",       "out": 4,  "cat": "معادن",   "need": {"iron": 2, "coal": 1}},
		{"id": "spear",       "out": 1,  "cat": "أسلحة",   "need": {"wood": 4, "stone": 1, "fiber": 2}},
		{"id": "bow",         "out": 1,  "cat": "أسلحة",   "need": {"wood": 5, "fiber": 5}},
		{"id": "machete",     "out": 1,  "cat": "أسلحة",   "need": {"scrap": 5, "wood": 2}},
		{"id": "pistol",      "out": 1,  "cat": "أسلحة",   "need": {"scrap": 6, "iron": 2}},
		{"id": "shotgun",     "out": 1,  "cat": "أسلحة",   "need": {"scrap": 10, "wood": 3}},
		{"id": "m4",          "out": 1,  "cat": "أسلحة",   "need": {"scrap": 14, "wood": 4, "cloth": 2}},
		{"id": "rifle",       "out": 1,  "cat": "أسلحة",   "need": {"scrap": 14, "wood": 4}},
		{"id": "sniper",      "out": 1,  "cat": "أسلحة",   "need": {"scrap": 18, "wood": 5, "stone": 3}},
		{"id": "m60",         "out": 1,  "cat": "أسلحة",   "need": {"scrap": 24, "cloth": 4, "wood": 4}},
		{"id": "ammo_9mm",    "out": 16, "cat": "ذخيرة",   "need": {"scrap": 2}},
		{"id": "ammo_shell",  "out": 8,  "cat": "ذخيرة",   "need": {"scrap": 3}},
		{"id": "ammo_556",    "out": 30, "cat": "ذخيرة",   "need": {"scrap": 4}},
		{"id": "ammo_762",    "out": 30, "cat": "ذخيرة",   "need": {"scrap": 5}},
		{"id": "ammo_sniper", "out": 10, "cat": "ذخيرة",   "need": {"scrap": 5, "stone": 1}},
		{"id": "repair_kit",  "out": 1,  "cat": "مركبات",  "need": {"scrap": 4, "wood": 2}},
	]

static func get_trader_offers() -> Array[Dictionary]:
	return [
		{"mode": "buy",  "id": "medkit",       "qty": 1,  "price": 18},
		{"mode": "buy",  "id": "helmet1",      "qty": 1,  "price": 30},
		{"mode": "buy",  "id": "vest1",        "qty": 1,  "price": 40},
		{"mode": "buy",  "id": "helmet2",      "qty": 1,  "price": 70},
		{"mode": "buy",  "id": "vest2",        "qty": 1,  "price": 90},
		{"mode": "buy",  "id": "canned",       "qty": 2,  "price": 10},
		{"mode": "buy",  "id": "water_bottle", "qty": 2,  "price": 8},
		{"mode": "buy",  "id": "fuel",         "qty": 1,  "price": 14},
		{"mode": "buy",  "id": "ammo_556",     "qty": 30, "price": 16},
		{"mode": "buy",  "id": "ammo_762",     "qty": 30, "price": 18},
		{"mode": "buy",  "id": "ammo_sniper",  "qty": 10, "price": 22},
		{"mode": "buy",  "id": "m4",           "qty": 1,  "price": 65},
		{"mode": "buy",  "id": "sniper",       "qty": 1,  "price": 85},
		{"mode": "sell", "id": "wood",         "qty": 5,  "price": 6},
		{"mode": "sell", "id": "stone",        "qty": 5,  "price": 8},
		{"mode": "sell", "id": "iron",         "qty": 3,  "price": 15},
		{"mode": "sell", "id": "gold",         "qty": 1,  "price": 30},
		{"mode": "sell", "id": "raw_meat",     "qty": 2,  "price": 10},
	]

func _init() -> void:
	reset_starter_kit()

func reset_starter_kit() -> void:
	items = {
		"hands": 1,
		"axe": 1,
		"wood": 6,
		"stone": 4,
		"fiber": 4,
		"canned": 2,
		"water_bottle": 2,
		"bandage": 2,
		"medkit": 1,
		"fuel": 1,
	}
	dur = {"axe": 45}
	coins = 30
	changed.emit()

func count(id: String) -> int:
	return int(items.get(id, 0))

func has(id: String, n: int = 1) -> bool:
	return count(id) >= n

func get_durability(id: String) -> int:
	var defs: Dictionary = get_item_defs()
	if not defs.has(id) or not (defs[id] as Dictionary).has("max_dur"):
		return -1
	if not has(id):
		return 0
	if not dur.has(id):
		dur[id] = int((defs[id] as Dictionary)["max_dur"])
	return int(dur[id])

func get_max_durability(id: String) -> int:
	var defs: Dictionary = get_item_defs()
	if defs.has(id) and (defs[id] as Dictionary).has("max_dur"):
		return int((defs[id] as Dictionary)["max_dur"])
	return -1

func damage_tool(id: String, amt: int = 1) -> Dictionary:
	var max_d: int = get_max_durability(id)
	if max_d <= 0 or not has(id):
		return {"broken": false, "left": -1, "max": -1}
	var cur: int = get_durability(id) - amt
	if cur <= 0:
		remove(id, 1)
		if has(id):
			dur[id] = max_d
		changed.emit()
		return {"broken": true, "left": get_durability(id), "max": max_d}
	dur[id] = cur
	changed.emit()
	return {"broken": false, "left": cur, "max": max_d}

func add(id: String, n: int = 1) -> void:
	if n <= 0:
		return
	items[id] = count(id) + n
	var max_d: int = get_max_durability(id)
	if max_d > 0 and (not dur.has(id) or int(dur[id]) <= 0):
		dur[id] = max_d
	changed.emit()

func remove(id: String, n: int = 1) -> bool:
	if not has(id, n):
		return false
	items[id] = count(id) - n
	if int(items[id]) <= 0:
		items.erase(id)
		dur.erase(id)
	changed.emit()
	return true

func can_craft(recipe: Dictionary) -> bool:
	var need: Dictionary = recipe["need"]
	for k in need.keys():
		if not has(str(k), int(need[k])):
			return false
	return true

func craft(recipe: Dictionary) -> bool:
	if not can_craft(recipe):
		return false
	var need: Dictionary = recipe["need"]
	for k in need.keys():
		remove(str(k), int(need[k]))
	add(str(recipe["id"]), int(recipe["out"]))
	return true

static func roll_crate_loot(tier: String, rng: RandomNumberGenerator) -> Dictionary:
	var out: Dictionary = {}
	match tier:
		"red":
			var guns: Array[String] = ["m4", "rifle", "sniper", "m60"]
			var g: String = guns[rng.randi_range(0, guns.size() - 1)]
			out[g] = 1
			out["medkit"] = rng.randi_range(1, 2)
			out["helmet2" if rng.randf() < 0.5 else "vest2"] = 1
			out["scrap"] = rng.randi_range(5, 10)
			out["gold"] = rng.randi_range(1, 3)
			out["fuel"] = 1
		"station":
			out["fuel"] = rng.randi_range(1, 2)
			out["soda"] = rng.randi_range(1, 3)
			out["canned"] = rng.randi_range(1, 2)
			out["scrap"] = rng.randi_range(3, 6)
			if rng.randf() < 0.55:
				out["shotgun"] = 1
		"cave":
			out["iron"] = rng.randi_range(4, 8)
			out["coal"] = rng.randi_range(3, 6)
			out["gold"] = rng.randi_range(2, 4)
			out["medkit"] = 1
		_:
			out["canned"] = rng.randi_range(1, 2)
			out["water_bottle"] = rng.randi_range(1, 2)
			out["bandage"] = rng.randi_range(1, 2)
			out["scrap"] = rng.randi_range(2, 5)
			out["cloth"] = rng.randi_range(1, 3)
			if rng.randf() < 0.22:
				out["helmet1" if rng.randf() < 0.55 else "vest1"] = 1
			if rng.randf() < 0.45:
				out["pistol"] = 1
			elif rng.randf() < 0.35:
				out["shotgun"] = 1
	return out

func to_dict() -> Dictionary:
	return {"items": items.duplicate(true), "dur": dur.duplicate(true), "coins": coins}

func load_dict(d: Variant) -> void:
	if not (d is Dictionary):
		reset_starter_kit()
		return
	var dd: Dictionary = d
	items = (dd.get("items", {}) as Dictionary).duplicate(true)
	dur = (dd.get("dur", {}) as Dictionary).duplicate(true)
	coins = int(dd.get("coins", 30))
	items["hands"] = 1
	if items.size() <= 1:
		reset_starter_kit()
	else:
		changed.emit()
