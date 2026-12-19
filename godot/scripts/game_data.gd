extends RefCounted
class_name GameData

# Central Catalog for Zombie Dayjur 2.0 (Godot 4 + Jolt Physics)
# Outfits (exact palette parity with v1.8.1), 14 Weapons, 8 Dances/Emotes & Profile Avatars.

static var _outfits_cache: Array[Dictionary] = []
static var _weapons_cache: Array[Dictionary] = []
static var _emotes_cache: Array[Dictionary] = []

static func get_avatars() -> PackedStringArray:
	return PackedStringArray(["🪖", "💀", "🐺", "🦅", "🔥", "🎯", "⚔️", "🛡️", "🧟", "👑"])

static func get_outfits() -> Array[Dictionary]:
	if not _outfits_cache.is_empty():
		return _outfits_cache
	_outfits_cache = [
		{
			"id": "ranger", "name": "جندي الغابة", "icon": "🌲",
			"jacket": Color.html("#3b4f3a"), "vest": Color.html("#262c28"),
			"pants": Color.html("#2c343d"), "boots": Color.html("#1d1b19"),
			"pack": Color.html("#6b4e30"), "hair": Color.html("#26201a"),
			"skin": Color.html("#d2a37e"),
		},
		{
			"id": "desert", "name": "مرتزق الصحراء", "icon": "🏜️",
			"jacket": Color.html("#9c8258"), "vest": Color.html("#5c4b34"),
			"pants": Color.html("#69593e"), "boots": Color.html("#3a2d1e"),
			"pack": Color.html("#7c6340"), "hair": Color.html("#241c14"),
			"skin": Color.html("#c9966e"),
		},
		{
			"id": "arctic", "name": "شبح الثلج", "icon": "❄️",
			"jacket": Color.html("#d6e2ec"), "vest": Color.html("#7d8f9e"),
			"pants": Color.html("#9aa9b5"), "boots": Color.html("#2c343d"),
			"pack": Color.html("#5a6872"), "hair": Color.html("#3b342e"),
			"skin": Color.html("#dab496"),
		},
		{
			"id": "shadow", "name": "قناص الليل", "icon": "🕶️",
			"jacket": Color.html("#1d2026"), "vest": Color.html("#111317"),
			"pants": Color.html("#191c22"), "boots": Color.html("#0f1012"),
			"pack": Color.html("#2b2f36"), "hair": Color.html("#151517"),
			"skin": Color.html("#d0a27d"),
		},
		{
			"id": "crimson", "name": "قائد المقاومة", "icon": "🔥",
			"jacket": Color.html("#7c2320"), "vest": Color.html("#2c2220"),
			"pants": Color.html("#26282e"), "boots": Color.html("#181514"),
			"pack": Color.html("#4f3422"), "hair": Color.html("#221a14"),
			"skin": Color.html("#d2a37e"),
		},
		{
			"id": "cobalt", "name": "كشّاف التكتيك", "icon": "🛡️",
			"jacket": Color.html("#2a4d6e"), "vest": Color.html("#1b2d40"),
			"pants": Color.html("#232d38"), "boots": Color.html("#171a1e"),
			"pack": Color.html("#3d4d5c"), "hair": Color.html("#2e231a"),
			"skin": Color.html("#d7ab88"),
		},
	]
	return _outfits_cache

static func get_outfit(id: String) -> Dictionary:
	for o in get_outfits():
		if str(o["id"]) == id:
			return o
	return get_outfits()[0]

static func get_weapons() -> Array[Dictionary]:
	if not _weapons_cache.is_empty():
		return _weapons_cache
	_weapons_cache = [
		{
			"id": "m4", "name": "M4A1", "short": "M4A1", "icon": "🔫", "hold": "rifle",
			"dmg": 42.0, "rate": 0.085, "auto": true, "mag": 30, "reload": 1.85,
			"range": 230.0, "imp": 185.0, "pellets": 1, "spread": 0.008, "scope_fov": 52.0,
			"sfx": "m4", "ingame": true, "desc": "بندقية هجومية متوازنة",
		},
		{
			"id": "rifle", "name": "AKM", "short": "AKM", "icon": "🔫", "hold": "rifle",
			"dmg": 45.0, "rate": 0.098, "auto": true, "mag": 30, "reload": 2.15,
			"range": 210.0, "imp": 230.0, "pellets": 1, "spread": 0.012, "scope_fov": 52.0,
			"sfx": "akm", "ingame": true, "desc": "قوة نارية عالية وارتداد قوي",
		},
		{
			"id": "sniper", "name": "قناص", "short": "قناص", "icon": "🎯", "hold": "sniper",
			"dmg": 135.0, "rate": 1.25, "auto": false, "mag": 5, "reload": 2.50,
			"range": 300.0, "imp": 460.0, "pellets": 1, "spread": 0.001, "scope_fov": 20.0,
			"sfx": "sniper", "ingame": true, "desc": "ضرر خارق ومنظار تقريب بعيد",
		},
		{
			"id": "shotgun", "name": "شوتجن", "short": "شوتجن", "icon": "💥", "hold": "rifle",
			"dmg": 18.0, "rate": 0.85, "auto": false, "mag": 6, "reload": 2.20,
			"range": 48.0, "imp": 340.0, "pellets": 9, "spread": 0.070, "scope_fov": 58.0,
			"sfx": "shotgun", "ingame": true, "desc": "9 شظايا فتاكة للمدى القريب",
		},
		{
			"id": "m60", "name": "PKM رشاش", "short": "PKM", "icon": "🔥", "hold": "lmg",
			"dmg": 52.0, "rate": 0.092, "auto": true, "mag": 100, "reload": 3.40,
			"range": 220.0, "imp": 250.0, "pellets": 1, "spread": 0.016, "scope_fov": 54.0,
			"sfx": "akm", "ingame": true, "desc": "رشاش ثقيل بمخزن 100 طلقة",
		},
		{
			"id": "pistol", "name": "مسدس", "short": "مسدس", "icon": "🔫", "hold": "pistol",
			"dmg": 38.0, "rate": 0.21, "auto": false, "mag": 12, "reload": 1.35,
			"range": 140.0, "imp": 140.0, "pellets": 1, "spread": 0.010, "scope_fov": 56.0,
			"sfx": "pistol", "ingame": true, "desc": "مسدس تكتيكي سريع بيد واحدة",
		},
		{
			"id": "flare_gun", "name": "مسدس إشارة", "short": "إشارة", "icon": "🎇", "hold": "pistol",
			"dmg": 22.0, "rate": 1.45, "auto": false, "mag": 1, "reload": 1.75,
			"range": 180.0, "imp": 160.0, "pellets": 1, "spread": 0.008, "scope_fov": 60.0,
			"sfx": "pistol", "ingame": false, "desc": "إشارة ضوئية نارية",
		},
		{
			"id": "machete", "name": "ساطور", "short": "ساطور", "icon": "🔪", "hold": "melee",
			"dmg": 52.0, "rate": 0.48, "auto": true, "mag": 1, "reload": 0.0,
			"range": 2.9, "imp": 270.0, "pellets": 1, "spread": 0.0, "scope_fov": 72.0,
			"sfx": "axe", "ingame": true, "desc": "نصل حاد سريع للقتال القريب",
		},
		{
			"id": "axe", "name": "فأس", "short": "فأس", "icon": "🪓", "hold": "melee",
			"dmg": 48.0, "rate": 0.60, "auto": true, "mag": 1, "reload": 0.0,
			"range": 2.8, "imp": 290.0, "pellets": 1, "spread": 0.0, "scope_fov": 72.0,
			"sfx": "axe", "ingame": true, "desc": "فأس تخييم ثقيل وقوي",
		},
		{
			"id": "bat", "name": "مضرب", "short": "مضرب", "icon": "🏏", "hold": "melee",
			"dmg": 38.0, "rate": 0.56, "auto": true, "mag": 1, "reload": 0.0,
			"range": 2.9, "imp": 340.0, "pellets": 1, "spread": 0.0, "scope_fov": 72.0,
			"sfx": "axe", "ingame": false, "desc": "يطير الزومبي بضربة قوية",
		},
		{
			"id": "hammer", "name": "مطرقة", "short": "مطرقة", "icon": "🔨", "hold": "melee",
			"dmg": 26.0, "rate": 0.58, "auto": true, "mag": 1, "reload": 0.0,
			"range": 2.6, "imp": 220.0, "pellets": 1, "spread": 0.0, "scope_fov": 72.0,
			"sfx": "build", "ingame": false, "desc": "أداة البناء والصيانة",
		},
		{
			"id": "spear", "name": "رمح", "short": "رمح", "icon": "🔱", "hold": "spear",
			"dmg": 40.0, "rate": 0.65, "auto": true, "mag": 1, "reload": 0.0,
			"range": 3.5, "imp": 250.0, "pellets": 1, "spread": 0.0, "scope_fov": 72.0,
			"sfx": "axe", "ingame": false, "desc": "مدى طعن طويل بيدين",
		},
		{
			"id": "bow", "name": "قوس", "short": "قوس", "icon": "🏹", "hold": "bow",
			"dmg": 65.0, "rate": 0.85, "auto": false, "mag": 1, "reload": 0.45,
			"range": 135.0, "imp": 220.0, "pellets": 1, "spread": 0.004, "scope_fov": 52.0,
			"sfx": "axe", "ingame": false, "desc": "قوس صامت ودقيق",
		},
		{
			"id": "hands", "name": "قبضة", "short": "قبضة", "icon": "✊", "hold": "hands",
			"dmg": 16.0, "rate": 0.45, "auto": true, "mag": 1, "reload": 0.0,
			"range": 2.3, "imp": 190.0, "pellets": 1, "spread": 0.0, "scope_fov": 72.0,
			"sfx": "axe", "ingame": false, "desc": "قتال بالأيدي المجردة",
		},
	]
	return _weapons_cache

static func get_weapon(id: String) -> Dictionary:
	for w in get_weapons():
		if str(w["id"]) == id:
			return w
	return get_weapons()[0]

static func is_melee_weapon(id: String) -> bool:
	var h: String = str(get_weapon(id)["hold"])
	return h == "melee" or h == "spear" or h == "hands"

static func get_emotes() -> Array[Dictionary]:
	if not _emotes_cache.is_empty():
		return _emotes_cache
	_emotes_cache = [
		{"id": "wave",    "name": "تلويح",        "icon": "👋", "loop": false, "dur": 2.6, "desc": "تحية ودودة باليد"},
		{"id": "salute",  "name": "تحية عسكرية",   "icon": "🫡", "loop": false, "dur": 2.4, "desc": "تحية تكتيكية رسمية"},
		{"id": "clap",    "name": "تصفيق",        "icon": "👏", "loop": true,  "dur": 1.2, "desc": "تصفيق متواصل بحماس"},
		{"id": "hiphop",  "name": "هيب هوب",      "icon": "🕺", "loop": true,  "dur": 2.0, "desc": "رقصة شارع بإيقاع حيوي"},
		{"id": "robot",   "name": "الروبوت",      "icon": "🤖", "loop": true,  "dur": 2.4, "desc": "حركات آلية متقطعة"},
		{"id": "victory", "name": "احتفال النصر", "icon": "🏆", "loop": false, "dur": 2.8, "desc": "قفزة احتفال مزدوجة"},
		{"id": "shuffle", "name": "الشفل",        "icon": "⚡", "loop": true,  "dur": 1.6, "desc": "حركة أقدام سريعة"},
		{"id": "disco",   "name": "الديسكو",      "icon": "✨", "loop": true,  "dur": 2.0, "desc": "رقصة ديسكو كلاسيكية"},
	]
	return _emotes_cache

static func get_emote(id: String) -> Dictionary:
	for e in get_emotes():
		if str(e["id"]) == id:
			return e
	return get_emotes()[0]
