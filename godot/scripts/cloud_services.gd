extends Node
class_name CloudServices

# Live Connection to Existing Zombie Dayjur Backends (Zero Fake Bots!)
# 1. Real Global Rankings Leaderboard: leaderboard.json archive (3 tabs: daily / kills / online + live presence!)
# 2. Cloud Account Vault Restore: https://carcass-of-a-barren-land.mstfytoo78.workers.dev/vault/
# 3. Live GitHub Releases Update Checker (for Settings -> About -> التحقق من التحديثات!)

const RANKINGS_ARCHIVE_URL: String = "https://raw.githubusercontent.com/mstfytoo78-dev/carcass-of-a-barren-land/rankings-data/leaderboard.json"
const CLOUD_VAULT_BASE: String = "https://carcass-of-a-barren-land.mstfytoo78.workers.dev/vault/"
const RELAY_WSS_URL: String = "wss://carcass-of-a-barren-land.mstfytoo78.workers.dev"
const RELEASES_API_URL: String = "https://api.github.com/repos/mstfytoo78-dev/carcass-of-a-barren-land/releases"
const ONLINE_WINDOW_SEC: int = 180

signal rankings_updated(players: Array)
signal cloud_restore_finished(ok: bool, msg: String)
signal update_check_finished(ok: bool, msg: String, tag: String)

var rankings: Array[Dictionary] = []
var rankings_loading: bool = false
var rankings_connected: bool = false
var rankings_status: String = "جاهز للتحديث"
var squad_room_code: String = ""
var squad_connected: bool = false
var squad_status: String = "غير متصل بغرفة"
var squad_members: Array[String] = []
var _ws: WebSocketPeer = null
var update_status: String = ""

var _http_ranks: HTTPRequest
var _http_vault: HTTPRequest
var _http_update: HTTPRequest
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

	_http_update = HTTPRequest.new()
	_http_update.timeout = 10.0
	add_child(_http_update)
	_http_update.request_completed.connect(_on_update_done)

func create_squad_room() -> String:
	var chars: String = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
	var rng := RandomNumberGenerator.new()
	rng.randomize()
	var code: String = "SQ-"
	for i in range(5):
		code += chars[rng.randi_range(0, chars.length() - 1)]
	join_squad_room(code)
	return code

func join_squad_room(code: String) -> void:
	var clean: String = code.strip_edges().to_upper()
	if clean.is_empty():
		return
	squad_room_code = clean
	squad_connected = false
	squad_status = "جاري الاتصال بسيرفر الأونلاين..."
	squad_members.clear()
	if _profile != null:
		squad_members.append("%s (أنت)" % _profile.display_name)
	if OS.get_cmdline_user_args().has("--selftest"):
		squad_connected = true
		squad_status = "متصل بالغرفة %s (وضع الاختبار)" % clean
		return
	if _ws != null:
		_ws.close()
	_ws = WebSocketPeer.new()
	var url: String = "%s/room/%s" % [RELAY_WSS_URL, clean]
	var err: Error = _ws.connect_to_url(url)
	if err != OK:
		squad_status = "تعذّر فتح الاتصال (رمز %d) — الغرفة جاهزة محلياً" % int(err)

# Someone besides me is in my room.
func has_friends() -> bool:
	return squad_connected and squad_members.size() > 1

func leave_squad_room() -> void:
	if _ws != null:
		_ws.close()
		_ws = null
	squad_room_code = ""
	squad_connected = false
	squad_members.clear()
	squad_status = "غير متصل بغرفة"

func _process(_delta: float) -> void:
	if _ws == null:
		return
	_ws.poll()
	var st: int = _ws.get_ready_state()
	if st == WebSocketPeer.STATE_OPEN:
		if not squad_connected:
			squad_connected = true
			squad_status = "متصل بسيرفر الأونلاين — غرفة %s" % squad_room_code
			var hello: Dictionary = {
				"type": "join",
				"room": squad_room_code,
				"id": _profile.player_id if _profile != null else "player",
				"name": _profile.display_name if _profile != null else "لاعب",
				"version": "1.8.2.F"
			}
			_ws.send_text(JSON.stringify(hello))
		while _ws.get_available_packet_count() > 0:
			var raw: String = _ws.get_packet().get_string_from_utf8()
			var parsed = JSON.parse_string(raw)
			if parsed is Dictionary:
				var p_arr = parsed.get("players", [])
				if p_arr is Array:
					squad_members.clear()
					for p in p_arr:
						if p is Dictionary:
							squad_members.append(str(p.get("name", "لاعب")))
	elif st == WebSocketPeer.STATE_CLOSED:
		squad_connected = false
		if not squad_room_code.is_empty():
			squad_status = "انقطع الاتصال — أعد إنشاء أو دخول الغرفة"

static func format_last_seen_ar(last_seen_sec: int, now_sec: int) -> String:
	var diff: int = maxi(0, now_sec - last_seen_sec)
	if diff <= ONLINE_WINDOW_SEC:
		return "متصل الآن"
	if diff < 60:
		return "منذ %d ث" % maxi(1, diff)
	if diff < 3600:
		return "منذ %d د" % maxi(1, diff / 60)
	if diff < 86400:
		return "منذ %d س" % (diff / 3600)
	return "منذ %d يوم" % (diff / 86400)

func fetch_rankings() -> void:
	if rankings_loading or _http_ranks == null:
		return
	if OS.get_cmdline_user_args().has("--selftest"):
		rankings_status = "متصل محلياً (وضع الاختبار)"
		rankings_connected = true
		return
	rankings_loading = true
	rankings_status = "جاري جلب التصنيف العالمي الحقيقي..."
	var err: int = _http_ranks.request(RANKINGS_ARCHIVE_URL, PackedStringArray(["User-Agent: ZombieDayjur-Godot-1.8.2.F"]))
	if err != OK:
		rankings_loading = false
		rankings_status = "تعذّر الاتصال بالسيرفر حالياً"

func _on_ranks_done(result: int, code: int, _headers: PackedStringArray, body: PackedByteArray) -> void:
	rankings_loading = false
	if result != HTTPRequest.RESULT_SUCCESS or code < 200 or code >= 300:
		rankings_connected = false
		rankings_status = "غير متصل بالإنترنت — يعرض بياناتك المحلية"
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
		var last_s: int = int(d.get("lastSeenSec", d.get("lastSeen", d.get("ts", 0))))
		rankings.append({
			"name": str(d.get("name", d.get("playerName", "لاعب"))),
			"id": str(d.get("id", d.get("playerId", ""))),
			"kills": int(d.get("kills", d.get("totalKills", 0))),
			"level": maxi(1, int(d.get("level", 1))),
			"xp": int(d.get("xp", d.get("totalXp", 0))),
			"daily_sec": float(d.get("dailySec", d.get("daily_sec", 0.0))),
			"total_online_sec": float(d.get("totalOnlineSec", d.get("total_online_sec", d.get("onlineSec", 0.0)))),
			"streak_days": maxi(1, int(d.get("streakDays", d.get("streak_days", 1)))),
			"last_seen": last_s,
			"avatar": str(d.get("avatar_icon", "avatar_helmet")),
			"is_self": false,
		})
	rankings_connected = true
	rankings_status = "متصل بالسيرفر"
	rankings_updated.emit(rankings)

func get_sorted_rankings(tab_id: String) -> Array[Dictionary]:
	var now_sec: int = int(Time.get_unix_time_from_system())
	var merged: Array[Dictionary] = []
	var self_id: String = _profile.player_id if _profile != null else ""
	var self_name: String = _profile.player_name if _profile != null else "لاعب"
	var found_self: bool = false

	for r in rankings:
		var rec: Dictionary = r.duplicate(true)
		var is_me: bool = (not self_id.is_empty() and str(rec["id"]) == self_id) or (str(rec["name"]).to_lower() == self_name.to_lower() and not self_name.is_empty())
		if is_me and _profile != null:
			found_self = true
			rec["is_self"] = true
			rec["name"] = _profile.player_name
			rec["avatar"] = _profile.avatar_icon
			rec["kills"] = maxi(int(rec["kills"]), _profile.total_kills)
			rec["level"] = maxi(int(rec["level"]), int(_profile.get_level_info()["level"]))
			rec["daily_sec"] = maxf(float(rec["daily_sec"]), _profile.daily_sec)
			rec["total_online_sec"] = maxf(float(rec["total_online_sec"]), _profile.total_online_sec)
			rec["streak_days"] = maxi(int(rec["streak_days"]), _profile.streak_days)
			rec["last_seen"] = now_sec
		merged.append(rec)

	if not found_self and _profile != null:
		merged.append({
			"name": _profile.player_name,
			"id": _profile.player_id,
			"kills": _profile.total_kills,
			"level": int(_profile.get_level_info()["level"]),
			"xp": _profile.total_xp,
			"daily_sec": _profile.daily_sec,
			"total_online_sec": _profile.total_online_sec,
			"streak_days": _profile.streak_days,
			"last_seen": now_sec,
			"avatar": _profile.avatar_icon,
			"is_self": true,
		})

	match tab_id:
		"kills":
			merged.sort_custom(func(a: Dictionary, b: Dictionary) -> bool:
				return int(a["kills"]) > int(b["kills"])
			)
		"online":
			merged.sort_custom(func(a: Dictionary, b: Dictionary) -> bool:
				return float(a["total_online_sec"]) > float(b["total_online_sec"])
			)
		_:
			merged.sort_custom(func(a: Dictionary, b: Dictionary) -> bool:
				return float(a["daily_sec"]) > float(b["daily_sec"])
			)
	return merged

func count_online_players(rows: Array[Dictionary]) -> int:
	var now_sec: int = int(Time.get_unix_time_from_system())
	var cnt: int = 0
	for r in rows:
		if bool(r.get("is_self", false)) or (now_sec - int(r.get("last_seen", 0))) <= ONLINE_WINDOW_SEC:
			cnt += 1
	return maxi(1, cnt)

func check_for_updates() -> void:
	if _http_update == null:
		return
	if OS.get_cmdline_user_args().has("--selftest"):
		update_status = "أنت على أحدث إصدار (v1.8.2.F)"
		update_check_finished.emit(true, update_status, "v1.8.2")
		return
	update_status = "جاري التحقق من التحديثات..."
	var err: int = _http_update.request(RELEASES_API_URL, PackedStringArray(["User-Agent: ZombieDayjur-Godot-1.8.2.F", "Accept: application/vnd.github+json"]))
	if err != OK:
		update_status = "تعذّر الاتصال بـ GitHub حالياً"
		update_check_finished.emit(false, update_status, "")

func _on_update_done(result: int, code: int, _headers: PackedStringArray, body: PackedByteArray) -> void:
	if result != HTTPRequest.RESULT_SUCCESS or code < 200 or code >= 300:
		update_status = "تعذّر فحص التحديثات — تحقق من الإنترنت"
		update_check_finished.emit(false, update_status, "")
		return
	var parsed: Variant = JSON.parse_string(body.get_string_from_utf8())
	if parsed is Array and (parsed as Array).size() > 0:
		var rel: Dictionary = (parsed as Array)[0]
		var tag: String = str(rel.get("tag_name", "v1.8.2"))
		var rname: String = str(rel.get("name", tag))
		update_status = "أحدث نسخة على السيرفر: %s" % rname
		update_check_finished.emit(true, update_status, tag)
		return
	update_status = "أنت تستخدم أحدث إصدار (1.8.2.F)"
	update_check_finished.emit(true, update_status, "v1.8.2")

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
	var err: int = _http_vault.request(url, PackedStringArray(["User-Agent: ZombieDayjur-Godot-1.8.2.F"]))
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
