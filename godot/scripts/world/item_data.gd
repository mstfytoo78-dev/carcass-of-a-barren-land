# ItemData V1.0.0
# By Jv Perm
# 03-19-2000
extends RefCounted
class_name ItemData

const ITEMS := {
	"wood": {"name": "خشب", "icon": "🪵", "type": "res"},
	"stone": {"name": "حجر", "icon": "🪨", "type": "res"},
	"fiber": {"name": "ألياف", "icon": "🌿", "type": "res"},
	"scrap": {"name": "خردة معدنية", "icon": "🔩", "type": "res"},
	"iron": {"name": "خام الحديد", "icon": "⛓️", "type": "res"},
	"gold": {"name": "ذهب خالص", "icon": "🪙", "type": "res"},
	"coal": {"name": "فحم حجري", "icon": "⬛", "type": "res"},
	"cloth": {"name": "قماش", "icon": "🧵", "type": "res"},
	"fuel": {"name": "جالون وقود", "icon": "⛽", "type": "res"},
	"repair_kit": {"name": "عدة إصلاح", "icon": "🧰", "type": "res"},
	"berries": {"name": "توت بري", "icon": "🫐", "type": "food", "food": 14, "water": 5},
	"raw_fish": {"name": "سمك طازج", "icon": "🐟", "type": "food", "food": 22, "water": 7},
	"raw_meat": {"name": "لحم نيء", "icon": "🥩", "type": "food", "food": 24, "water": 0},
	"cooked_meat": {"name": "لحم مشوي", "icon": "🍖", "type": "food", "food": 82, "water": 0, "heal": 20, "stamina": 22},
	"wool": {"name": "صوف", "icon": "🧶", "type": "res"},
	"leather": {"name": "جلد", "icon": "🟫", "type": "res"},
	"helmet1": {"name": "خوذة", "icon": "⛑️", "type": "armor"},
	"helmet2": {"name": "خوذة قتالية", "icon": "🪖", "type": "armor"},
	"vest1": {"name": "درع خفيف", "icon": "🦺", "type": "armor"},
	"vest2": {"name": "درع ثقيل", "icon": "🛡️", "type": "armor"},
	"turret": {"name": "برج رشاش آلي", "icon": "🔫", "type": "place"},
	"landmine": {"name": "لغم أرضي", "icon": "💣", "type": "place"},
	"cooked_fish": {"name": "سمك مشوي", "icon": "🍣", "type": "food", "food": 66, "water": 14, "heal": 18, "stamina": 25},
	"canned": {"name": "طعام معلّب", "icon": "🥫", "type": "food", "food": 42, "water": 6},
	"water_bottle": {"name": "زجاجة ماء", "icon": "🧴", "type": "food", "water": 48},
	"soda": {"name": "مشروب غازي", "icon": "🥤", "type": "food", "food": 6, "water": 30, "stamina": 50},
	"bandage": {"name": "ضمادة", "icon": "🩹", "type": "med", "heal": 25},
	"medkit": {"name": "حقيبة إسعاف", "icon": "💊", "type": "med", "heal": 75},
	"ammo_9mm": {"name": "رصاص 9 ملم", "icon": "🔸", "type": "ammo"},
	"ammo_shell": {"name": "خرطوش", "icon": "🔴", "type": "ammo"},
	"ammo_556": {"name": "رصاص 5.56 (M4)", "icon": "🟢", "type": "ammo"},
	"ammo_762": {"name": "رصاص 7.62", "icon": "🟡", "type": "ammo"},
	"ammo_sniper": {"name": "رصاص قناص .308", "icon": "🟣", "type": "ammo"},
	"arrow": {"name": "سهام", "icon": "➶", "type": "ammo"},
	"flare_ammo": {"name": "طلقة فلير", "icon": "🧨", "type": "ammo"},
	"hands": {"name": "اليدين", "icon": "✊", "type": "melee"},
	"axe": {"name": "فأس", "icon": "🪓", "type": "melee"},
	"pickaxe": {"name": "معول", "icon": "⛏️", "type": "melee"},
	"fishing_rod": {"name": "سنارة صيد", "icon": "🎣", "type": "fishing"},
	"spear": {"name": "رمح", "icon": "🔱", "type": "melee"},
	"bat": {"name": "مضرب بيسبول", "icon": "🏏", "type": "melee"},
	"machete": {"name": "ساطور", "icon": "🔪", "type": "melee"},
	"bow": {"name": "قوس", "icon": "🏹", "type": "bow"},
	"pistol": {"name": "مسدس", "icon": "🔫", "type": "gun"},
	"flare_gun": {"name": "مسدس النجاة (فلير)", "icon": "🚨", "type": "gun"},
	"shotgun": {"name": "بندقية خرطوش", "icon": "💥", "type": "gun"},
	"rifle": {"name": "رشاش AKM", "icon": "🔫", "type": "gun"},
	"m4": {"name": "بندقية M4", "icon": "🪖", "type": "gun"},
	"m60": {"name": "بيكيسي PKM", "icon": "🔥", "type": "gun"},
	"sniper": {"name": "قناص", "icon": "🎯", "type": "gun"},
	"hammer": {"name": "مطرقة البناء", "icon": "🔨", "type": "hammer"},
	"workbench": {"name": "طاولة التصنيع", "icon": "🧰", "type": "place"},
	"campfire": {"name": "نار مخيم", "icon": "🔥", "type": "place"},
	"wall": {"name": "حاجز خشبي", "icon": "🧱", "type": "place"},
	"spikes": {"name": "فخ أشواك", "icon": "📌", "type": "place"},
	"torch_post": {"name": "عمود إنارة", "icon": "🕯️", "type": "place"},
}

const BUILD_MATS := [
	{"id": "wood", "name": "خشب", "icon": "🪵", "res": "wood", "hp": 1.0, "col": 0x8b623b, "trim": 0x614124, "rough": 0.90, "metal": 0.04},
	{"id": "stone", "name": "حجر", "icon": "🪨", "res": "stone", "hp": 2.0, "col": 0x7a7d80, "trim": 0x575a5e, "rough": 0.94, "metal": 0.08},
	{"id": "iron", "name": "حديد", "icon": "🔩", "res": "scrap", "hp": 3.4, "col": 0x5a6875, "trim": 0x39434d, "rough": 0.45, "metal": 0.58},
]

const BUILD_PIECES := [
	{"id": "foundation", "name": "أرضية", "icon": "⬜", "cost": 2, "hp": 180},
	{"id": "wall_full", "name": "جدار", "icon": "🧱", "cost": 2, "hp": 170},
	{"id": "wall_door", "name": "إطار باب", "icon": "⛩️", "cost": 2, "hp": 150},
	{"id": "door", "name": "باب", "icon": "🚪", "cost": 2, "hp": 160},
	{"id": "wall_win", "name": "نافذة", "icon": "🪟", "cost": 2, "hp": 150},
	{"id": "corner", "name": "زاوية", "icon": "📐", "cost": 3, "hp": 200},
	{"id": "roof", "name": "سقف", "icon": "🏠", "cost": 2, "hp": 160},
	{"id": "stairs", "name": "درج", "icon": "🪜", "cost": 3, "hp": 160},
]

const RECIPES := [
	{"id": "axe", "out": 1, "need": {"wood": 3, "stone": 2}, "cat": "أدوات (باليد)", "bench": false},
	{"id": "hammer", "out": 1, "need": {"wood": 3, "stone": 2}, "cat": "بناء (باليد)", "bench": false},
	{"id": "workbench", "out": 1, "need": {"wood": 4, "stone": 2}, "cat": "أساسي (باليد)", "bench": false},
	{"id": "pickaxe", "out": 1, "need": {"wood": 3, "stone": 3}, "cat": "أدوات", "bench": true},
	{"id": "fishing_rod", "out": 1, "need": {"wood": 3, "fiber": 3, "stone": 1}, "cat": "صيد", "bench": true},
	{"id": "cooked_fish", "out": 1, "need": {"raw_fish": 1, "coal": 1}, "cat": "طعام", "bench": true},
	{"id": "cooked_fish", "out": 1, "need": {"raw_fish": 1, "wood": 1}, "cat": "طعام", "bench": true},
	{"id": "campfire", "out": 1, "need": {"wood": 5, "stone": 3}, "cat": "بقاء", "bench": true},
	{"id": "cooked_meat", "out": 1, "need": {"raw_meat": 1, "wood": 1}, "cat": "طعام", "bench": true},
	{"id": "bed", "out": 1, "need": {"wool": 6, "wood": 4}, "cat": "بقاء", "bench": true},
	{"id": "bandage", "out": 1, "need": {"fiber": 3}, "cat": "علاج", "bench": true},
	{"id": "scrap", "out": 4, "need": {"iron": 2, "coal": 1}, "cat": "صهر معادن", "bench": true},
	{"id": "spear", "out": 1, "need": {"wood": 4, "stone": 1, "fiber": 2}, "cat": "أسلحة", "bench": true},
	{"id": "bow", "out": 1, "need": {"wood": 5, "fiber": 6}, "cat": "أسلحة", "bench": true},
	{"id": "arrow", "out": 6, "need": {"wood": 2, "stone": 1, "fiber": 1}, "cat": "ذخيرة", "bench": true},
	{"id": "machete", "out": 1, "need": {"scrap": 6, "wood": 2, "cloth": 1}, "cat": "أسلحة", "bench": true},
	{"id": "m4", "out": 1, "need": {"scrap": 14, "wood": 4, "cloth": 2}, "cat": "أسلحة", "bench": true},
	{"id": "sniper", "out": 1, "need": {"scrap": 18, "wood": 5, "stone": 3}, "cat": "أسلحة", "bench": true},
	{"id": "m60", "out": 1, "need": {"scrap": 24, "cloth": 4, "wood": 4}, "cat": "أسلحة", "bench": true},
	{"id": "ammo_9mm", "out": 12, "need": {"scrap": 3}, "cat": "ذخيرة", "bench": true},
	{"id": "ammo_shell", "out": 6, "need": {"scrap": 4, "fiber": 1}, "cat": "ذخيرة", "bench": true},
	{"id": "ammo_556", "out": 20, "need": {"scrap": 5}, "cat": "ذخيرة", "bench": true},
	{"id": "ammo_762", "out": 20, "need": {"scrap": 6}, "cat": "ذخيرة", "bench": true},
	{"id": "ammo_762", "out": 40, "need": {"iron": 2, "coal": 2}, "cat": "ذخيرة", "bench": true},
	{"id": "ammo_sniper", "out": 8, "need": {"scrap": 5, "stone": 1}, "cat": "ذخيرة", "bench": true},
	{"id": "ammo_sniper", "out": 16, "need": {"iron": 2, "gold": 1}, "cat": "ذخيرة", "bench": true},
	{"id": "bandage", "out": 2, "need": {"cloth": 2}, "cat": "طب", "bench": true},
	{"id": "medkit", "out": 1, "need": {"bandage": 2, "cloth": 2, "scrap": 1}, "cat": "طب", "bench": true},
	{"id": "medkit", "out": 2, "need": {"gold": 1, "bandage": 1}, "cat": "طب", "bench": true},
	{"id": "wall", "out": 1, "need": {"wood": 6}, "cat": "دفاع", "bench": true},
	{"id": "spikes", "out": 1, "need": {"wood": 4, "stone": 2}, "cat": "دفاع", "bench": true},
	{"id": "torch_post", "out": 1, "need": {"wood": 3, "fiber": 2, "cloth": 1}, "cat": "إضاءة", "bench": true},
	{"id": "turret", "out": 1, "need": {"iron": 5, "scrap": 6, "gold": 2}, "cat": "دفاع", "bench": true},
	{"id": "landmine", "out": 2, "need": {"scrap": 4, "coal": 2, "iron": 1}, "cat": "دفاع", "bench": true},
	{"id": "repair_kit", "out": 1, "need": {"scrap": 5, "cloth": 2, "wood": 2}, "cat": "مركبات", "bench": true},
]

const LOOT := {
	"green": [["canned", 1, 2, 3], ["water_bottle", 1, 2, 3], ["soda", 1, 2, 2], ["bandage", 1, 2, 2.5], ["cloth", 1, 3, 2.5], ["scrap", 2, 5, 2.5], ["ammo_9mm", 8, 16, 2.4], ["ammo_shell", 4, 8, 1.8], ["ammo_556", 10, 20, 1.5], ["fuel", 1, 1, 1.2], ["repair_kit", 1, 1, 0.8], ["pistol", 1, 1, 0.8], ["shotgun", 1, 1, 0.7], ["bat", 1, 1, 0.6], ["medkit", 1, 1, 0.7], ["fishing_rod", 1, 1, 0.6], ["helmet1", 1, 1, 0.5], ["vest1", 1, 1, 0.4]],
	"red": [["sniper", 1, 1, 2.4], ["m4", 1, 1, 2.5], ["m60", 1, 1, 2.2], ["rifle", 1, 1, 1.5], ["ammo_sniper", 8, 16, 3.2], ["ammo_556", 30, 60, 3.5], ["ammo_762", 45, 90, 3.5], ["medkit", 1, 3, 3.0], ["repair_kit", 1, 2, 1.8], ["fuel", 1, 2, 1.5], ["scrap", 6, 12, 1.5], ["gold", 1, 3, 1.2], ["flare_gun", 1, 1, 0.22], ["flare_ammo", 1, 2, 0.35], ["helmet2", 1, 1, 1.2], ["vest2", 1, 1, 1.2]],
	"car": [["scrap", 2, 5, 5], ["fuel", 1, 1, 1.5], ["cloth", 1, 2, 2], ["water_bottle", 1, 1, 1.5], ["soda", 1, 1, 1.5], ["ammo_9mm", 6, 12, 1.4], ["ammo_556", 8, 16, 1.0], ["ammo_shell", 3, 6, 0.9], ["repair_kit", 1, 1, 0.7], ["canned", 1, 1, 1], ["machete", 1, 1, 0.4]],
	"station": [["fuel", 1, 2, 5], ["soda", 1, 3, 3], ["canned", 1, 2, 2], ["scrap", 2, 4, 2], ["repair_kit", 1, 1, 1.5], ["shotgun", 1, 1, 0.7], ["m4", 1, 1, 0.5]],
	"zombie": [["cloth", 1, 2, 4], ["scrap", 1, 2, 3], ["ammo_9mm", 4, 10, 2], ["ammo_556", 6, 12, 1.5], ["bandage", 1, 1, 1.5], ["canned", 1, 1, 1], ["ammo_shell", 2, 4, 1], ["ammo_762", 6, 14, 0.8], ["ammo_sniper", 2, 4, 0.5]],
}

const TRADER_DEALS := [
	{"id": "buy_pistol", "cat": "weapons", "preview": "pistol", "label": "مسدس 9 ملم + 24 طلقة", "cost": {"gold": 2}, "give": {"pistol": 1, "ammo_9mm": 24}, "max": 2, "sell": false},
	{"id": "buy_shotgun", "cat": "weapons", "preview": "shotgun", "label": "بندقية خرطوش + 12 طلقة", "cost": {"gold": 3}, "give": {"shotgun": 1, "ammo_shell": 12}, "max": 2, "sell": false},
	{"id": "buy_rifle", "cat": "weapons", "preview": "rifle", "label": "رشاش AKM + 30 طلقة", "cost": {"gold": 4}, "give": {"rifle": 1, "ammo_762": 30}, "max": 2, "sell": false},
	{"id": "buy_m4", "cat": "weapons", "preview": "m4", "label": "بندقية M4 + 30 طلقة", "cost": {"gold": 4}, "give": {"m4": 1, "ammo_556": 30}, "max": 2, "sell": false},
	{"id": "buy_m60", "cat": "weapons", "preview": "m60", "label": "بيكيسي PKM + 60 طلقة", "cost": {"gold": 6}, "give": {"m60": 1, "ammo_762": 60}, "max": 1, "sell": false},
	{"id": "buy_sniper", "cat": "weapons", "preview": "sniper", "label": "قناص + 10 طلقات .308", "cost": {"gold": 6}, "give": {"sniper": 1, "ammo_sniper": 10}, "max": 1, "sell": false},
	{"id": "buy_flare_gun", "cat": "weapons", "preview": "flare_gun", "label": "مسدس النجاة (فلير) + طلقة", "cost": {"gold": 5}, "give": {"flare_gun": 1, "flare_ammo": 1}, "max": 1, "sell": false},
	{"id": "buy_machete", "cat": "weapons", "preview": "machete", "label": "ساطور قتالي", "cost": {"gold": 2}, "give": {"machete": 1}, "max": 3, "sell": false},
	{"id": "buy_bow", "cat": "weapons", "preview": "bow", "label": "قوس صيد + 12 سهم", "cost": {"gold": 2}, "give": {"bow": 1, "arrow": 12}, "max": 2, "sell": false},
	{"id": "buy_flare_ammo", "cat": "ammo", "preview": "flare_ammo", "label": "طلقات فلير ×2", "cost": {"gold": 3}, "give": {"flare_ammo": 2}, "max": 3, "sell": false},
	{"id": "buy_9mm_am", "cat": "ammo", "preview": "ammo_9mm", "label": "رصاص 9 ملم ×36", "cost": {"gold": 1}, "give": {"ammo_9mm": 36}, "max": 6, "sell": false},
	{"id": "buy_shell_am", "cat": "ammo", "preview": "ammo_shell", "label": "خرطوش ×18", "cost": {"gold": 2}, "give": {"ammo_shell": 18}, "max": 5, "sell": false},
	{"id": "buy_556_am", "cat": "ammo", "preview": "ammo_556", "label": "رصاص M4 (5.56) ×40", "cost": {"gold": 2}, "give": {"ammo_556": 40}, "max": 5, "sell": false},
	{"id": "buy_762_am", "cat": "ammo", "preview": "ammo_762", "label": "رصاص AKM/PKM (7.62) ×40", "cost": {"gold": 2}, "give": {"ammo_762": 40}, "max": 5, "sell": false},
	{"id": "buy_sniper_am", "cat": "ammo", "preview": "ammo_sniper", "label": "رصاص قناص .308 ×12", "cost": {"gold": 2}, "give": {"ammo_sniper": 12}, "max": 4, "sell": false},
	{"id": "buy_armor1", "cat": "defense", "preview": "helmet1", "label": "خوذة + درع خفيف", "cost": {"gold": 3}, "give": {"helmet1": 1, "vest1": 1}, "max": 2, "sell": false},
	{"id": "buy_armor2", "cat": "defense", "preview": "vest2", "label": "خوذة قتالية + درع ثقيل", "cost": {"gold": 6}, "give": {"helmet2": 1, "vest2": 1}, "max": 1, "sell": false},
	{"id": "buy_medkit", "cat": "supplies", "preview": "medkit", "label": "حقيبة إسعاف ×2", "cost": {"gold": 2}, "give": {"medkit": 2}, "max": 4, "sell": false},
	{"id": "buy_foodpack", "cat": "supplies", "preview": "canned", "label": "طعام معلّب ×3 + ماء ×3", "cost": {"gold": 1}, "give": {"canned": 3, "water_bottle": 3}, "max": 6, "sell": false},
	{"id": "buy_waterpack", "cat": "supplies", "preview": "water_bottle", "label": "زجاجات ماء ×4 + مشروب ×2", "cost": {"gold": 1}, "give": {"water_bottle": 4, "soda": 2}, "max": 6, "sell": false},
	{"id": "buy_rod", "cat": "supplies", "preview": "fishing_rod", "label": "سنارة صيد + فأس", "cost": {"gold": 2}, "give": {"fishing_rod": 1, "axe": 1}, "max": 2, "sell": false},
	{"id": "buy_fuel", "cat": "supplies", "preview": "fuel", "label": "جالون وقود ×2 + عدة إصلاح", "cost": {"gold": 2}, "give": {"fuel": 2, "repair_kit": 1}, "max": 4, "sell": false},
	{"id": "buy_turret", "cat": "defense", "preview": "turret", "label": "برج رشاش آلي (دفاع)", "cost": {"gold": 4}, "give": {"turret": 1}, "max": 2, "sell": false},
	{"id": "buy_mine", "cat": "defense", "preview": "landmine", "label": "ألغام أرضية ×3", "cost": {"gold": 2}, "give": {"landmine": 3}, "max": 4, "sell": false},
	{"id": "sell_scrap", "cat": "sell", "preview": "scrap", "label": "بيع 15 خردة ← 2 ذهب", "cost": {"scrap": 15}, "give": {"gold": 2}, "max": 8, "sell": true},
	{"id": "sell_iron", "cat": "sell", "preview": "iron", "label": "بيع 6 حديد ← 2 ذهب", "cost": {"iron": 6}, "give": {"gold": 2}, "max": 8, "sell": true},
]

static func roll_loot(table: String, rolls: int, rng: RandomNumberGenerator) -> Dictionary:
	var lst: Array = LOOT.get(table, LOOT["green"])
	var total := 0.0
	for e in lst:
		total += float(e[3])
	var out := {}
	for _r in rolls:
		var x: float = rng.randf() * total
		for e in lst:
			x -= float(e[3])
			if x <= 0.0:
				out[e[0]] = int(out.get(e[0], 0)) + int(e[1]) + rng.randi_range(0, int(e[2]) - int(e[1]))
				break
	if table == "red":
		var tops := ["sniper", "m4", "m60"]
		var has := false
		for g in tops:
			if out.has(g):
				has = true
		if not has:
			var pick: String = tops[rng.randi() % 3]
			out[pick] = 1
			var am: String = {"sniper": "ammo_sniper", "m4": "ammo_556", "m60": "ammo_762"}[pick]
			out[am] = int(out.get(am, 0)) + (10 if pick == "sniper" else (80 if pick == "m60" else 30))
	return out

static func item_name(id: String) -> String:
	return str(ITEMS.get(id, {}).get("name", id))

static func item_icon(id: String) -> String:
	return str(ITEMS.get(id, {}).get("icon", "▫"))

static func piece_def(id: String) -> Dictionary:
	for p in BUILD_PIECES:
		if p["id"] == id:
			return p
	return {}

static func mat_def(id: String) -> Dictionary:
	for m in BUILD_MATS:
		if m["id"] == id:
			return m
	return BUILD_MATS[0]

static func day_hash(day: int, seed_v: int = 171) -> float:
	var x: int = ((day * 2654435761) ^ (seed_v * 374761393)) & 0xFFFFFFFF
	x = (WorldNoise.imul(x ^ (x >> 15), 2246822507)) & 0xFFFFFFFF
	x = (WorldNoise.imul(x ^ (x >> 13), 3266489909)) & 0xFFFFFFFF
	return float((x ^ (x >> 16)) & 0xFFFFFFFF) / 4294967296.0

const AMMO_FOR := {
	"ammo_9mm": ["pistol"], "ammo_shell": ["shotgun"], "ammo_556": ["m4"], "ammo_762": ["rifle", "m60"],
	"ammo_sniper": ["sniper"], "flare_ammo": ["flare_gun"], "arrow": ["bow"],
}
