extends Node
class_name CloudServices

# Live Connection to Existing Zombie Dayjur Backends (Zero Fake Bots!)
# 1. Real Global Rankings Leaderboard: leaderboard.json archive (shared with v1.8.1)
# 2. Cloud Account Vault Restore: https://carcass-of-a-barren-land.mstfytoo78.workers.dev/vault/
# 3. Online Relay Health & Squad Room Code Helper

const RANKINGS_ARCHIVE_URL: String = "https://raw.githubusercontent.com/mstfytoo78-dev/carcass-of-a-barren-land/rankings-data/leaderboard.json"
const CLOUD_VAULT_BASE: String = "https://carcass-of-a-barren-land.mstfytoo78.workers.dev/vault/"
const RELAY_WSS_URL: String = "wss://carcass-of-a-barren-land.mstfytoo78.workers.dev"

signal rankings_updated(players: Array)
signal cloud_restore_finished(ok: bool, msg: String)

var rankings: Array[Dictionary] = []
var rankings_loading: bool = false
var rankings_status: String = "جاهز للتحديث"
var squad_room_code: String = ""

var _http_ranks: HTTPRequest
var _http_vault: HTTPRequest
var _profile: PlayerProfile = null

func setup(prof: PlayerProfile) -> void:
	_profile = prof
	name = "CloudServices"

	_http_ranks = HTTPRequest.new()
	_http_ranks.timeout = 12.0
	add_child(_http_ranks)
	_http_ranks.request_completed.connect(_on_ranks_done)

	_http_vault = HTTPRequest.new()
	_http_vault.timeout = 12.0
	add_child(_http_vault)
	_http_vault.request_completed.connect(_on_vault_done)

func create_squad_room() -> String:
	var chars: String = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
	var rng := RandomNumberGenerator.new()
	rng.randomize()
	var code: String = "SQ-"
	for i in range(5):
		code += chars[rng.randi_range(0, chars.length() - 1)]
	squad_room_code = code
	return code

func fetch_rankings() -> void:
	if rankings_loading or _http_ranks == null:
		return
	if OS.get_cmdline_user_args().has("--selftest"):
		rankings_status = "وضع الاختبار المحلي"
		return
	rankings_loading = true
	rankings_status = "جاري جلب التصنيف العالمي الحقيقي..."
	var err: int = _http_ranks.request(RANKINGS_ARCHIVE_URL, PackedStringArray(["User-Agent: ZombieDayjur-Godot-1.8.2"]))
	if err != OK:
		rankings_loading = false
		rankings_status = "تعذّر الاتصال بالسيرفر حالياً"

func _on_ranks_done(result: int, code: int, _headers: PackedStringArray, body: PackedByteArray) -> void:
	rankings_loading = false
	if result != HTTPRequest.RESULT_SUCCESS or code < 200 or code >= 300:
		rankings_status = "غير متصل بالإنترنت — أعد المحاولة لاحقاً"
		rankings_updated.emit(rankings)
		return
	var txt: String = body.get_string_from_utf8()
	var parsed: Variant = JSON.parse_string(txt)
	rankings.clear()
	var raw_list: Array = []
	if parsed is Dictionary and parsed.has("players") and parsed["players"] is Array:
		raw_list = parsed["players"]
	elif parsed is Dictionary and parsed.has("entries") and parsed["entries"] is Array:
		raw_list = parsed["entries"]
	elif parsed is Array:
		raw_list = parsed
	elif parsed is Dictionary:
		for k in parsed.keys():
			if parsed[k] is Dictionary:
				raw_list.append(parsed[k])

	for item in raw_list:
		if not (item is Dictionary):
			continue
		var d: Dictionary = item
		rankings.append({
			"name": str(d.get("name", d.get("playerName", "لاعب"))),
			"id": str(d.get("id", d.get("playerId", ""))),
			"kills": int(d.get("kills", d.get("totalKills", 0))),
			"level": int(d.get("level", 1)),
			"xp": int(d.get("xp", d.get("totalXp", 0))),
		})
	rankings.sort_custom(func(a: Dictionary, b: Dictionary) -> bool:
		return int(a["kills"]) > int(b["kills"])
	)
	rankings_status = "تم التحديث — %d لاعب حقيقي" % rankings.size()
	rankings_updated.emit(rankings)

static func _compute_vault_key(provider: String, identifier: String) -> String:
	var clean: String = identifier.strip_edges().to_lower()
	var seed_str: String = "%s:%s:jeefat-al-qahl-v1" % [provider.to_lower(), clean]
	var h1: int = 2166136261
	var h2: int = 2166136261
	for i in range(seed_str.length()):
		var c: int = seed_str.unicode_at(i)
		h1 = int((h1 ^ c) * 16777619) & 0xFFFFFFFF
		h2 = int((h2 ^ (c + i * 7)) * 16777619) & 0xFFFFFFFF
	return "%s_%08x%08x" % [provider.to_lower(), h1, h2]

func restore_cloud_account(provider: String, identifier: String) -> void:
	if _profile == null or _http_vault == null:
		return
	var clean: String = identifier.strip_edges()
	if clean.is_empty():
		cloud_restore_finished.emit(false, "أدخل بريدك أو اسم حسابك أولاً")
		return
	_profile.cloud_provider = provider
	_profile.cloud_identifier = clean
	_profile.save_profile()
	if OS.get_cmdline_user_args().has("--selftest"):
		cloud_restore_finished.emit(true, "تم ربط الحساب محلياً")
		return
	var key: String = _compute_vault_key(provider, clean)
	var url: String = CLOUD_VAULT_BASE + key
	var err: int = _http_vault.request(url, PackedStringArray(["User-Agent: ZombieDayjur-Godot-1.8.2"]))
	if err != OK:
		cloud_restore_finished.emit(false, "تعذّر الاتصال بالخزنة السحابية")

func _on_vault_done(result: int, code: int, _headers: PackedStringArray, body: PackedByteArray) -> void:
	if result != HTTPRequest.RESULT_SUCCESS or code < 200 or code >= 300:
		cloud_restore_finished.emit(false, "تم ربط الحساب (لا توجد نسخة سحابية قديمة بعد)")
		return
	var parsed: Variant = JSON.parse_string(body.get_string_from_utf8())
	if not (parsed is Dictionary):
		cloud_restore_finished.emit(false, "بيانات سحابية غير صالحة")
		return
	var d: Dictionary = parsed
	if d.has("profile") and d["profile"] is Dictionary:
		var p: Dictionary = d["profile"]
		if str(p.get("name", "")).strip_edges() != "":
			_profile.player_name = str(p["name"])
		if str(p.get("outfit", "")) != "":
			_profile.outfit_id = str(p["outfit"])
		if str(p.get("lobbyWeapon", "")) != "":
			_profile.lobby_weapon_id = str(p["lobbyWeapon"])
		if str(p.get("id", "")) != "":
			_profile.player_id = str(p["id"])
	if d.has("xp"):
		_profile.total_xp = maxi(_profile.total_xp, int(d["xp"]))
	elif d.has("totalXp"):
		_profile.total_xp = maxi(_profile.total_xp, int(d["totalXp"]))
	if d.has("kills"):
		_profile.total_kills = maxi(_profile.total_kills, int(d["kills"]))
	_profile.save_profile()
	cloud_restore_finished.emit(true, "تمت استعادة حسابك وتقدمك من السحابة بنجاح!")
