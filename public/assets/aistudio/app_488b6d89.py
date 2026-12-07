# Chạy server:        python3 app.py
# Báo cáo 6h sáng:    crontab -e  ->  0 6 * * * cd /home/pi/durian && TG_TOKEN=xxx TG_CHAT=yyy python3 app.py --report
# Cần: pip install flask requests  (và múi giờ Pi = Asia/Ho_Chi_Minh)
import os, sys, time, hmac, sqlite3, datetime as dt
import requests
from flask import Flask, request, jsonify, send_from_directory

HERE = os.path.dirname(os.path.abspath(__file__))
DB = os.path.join(HERE, "durian.db")
LAT, LON = 10.664168, 107.381530      # toạ độ vườn
FLOWER_DATE = dt.date(2026, 11, 1)    # TODO: ngày xử lý ra hoa của vụ này
API_KEY = os.getenv("API_KEY", "doi-key-nay")      # ESP gửi kèm header X-Key
TG_TOKEN, TG_CHAT = os.getenv("TG_TOKEN", ""), os.getenv("TG_CHAT", "")
READ_KEY = os.getenv("READ_KEY", "")                # nếu đặt, app phải gửi ?k=READ_KEY hoặc header X-Key để đọc dữ liệu
NTFY_TOPIC = os.getenv("NTFY_TOPIC", "")           # tên topic ntfy, đặt dài và khó đoán như mật khẩu
CAL = {1: (20000, 9000), 2: (20000, 9000)}         # node: (ADC đất khô, ADC đất ướt) - đo bằng đất vườn
IRRIG_WINDOW, IRRIG_MIN = "05:30-07:00", 20        # lịch tưới cố định hiện tại

# (ngày kể từ xử lý ra hoa, giai đoạn, ngưỡng thấp %, ngưỡng cao %)
# SỐ MẪU: thay bằng ngưỡng rút ra từ dữ liệu và tư vấn của kỹ thuật viên vườn.
STAGES = [(0, "Cắt nước, xử lý ra hoa", None, None), (20, "Ra nụ", 35, 60),
          (40, "Nở hoa", 35, 55), (55, "Đậu trái", 45, 70),
          (80, "Nuôi trái (đầu)", 50, 75), (120, "Nuôi trái (cuối)", 45, 70),
          (155, "Chín, thu hoạch", 40, 60), (175, "Phục hồi sau thu hoạch", 50, 75)]

LINES = ["H1", "H2", "H3", "H4", "H5", "H6", "H7", "H8"]     # 8 hàng, mỗi hàng một line tưới
NODES = (1, 2, 3)
NODE_LINE = {1: "H7", 2: "H5", 3: "H3"}            # node đặt ở hàng nào (theo sơ đồ khu thực nghiệm)
ADMIN_KEY = os.getenv("ADMIN_KEY", "") or API_KEY  # khóa để ghi tuổi cây và mốc giai đoạn (mặc định dùng API_KEY)

def _key_ok(given, expected):   # khóa rỗng nghĩa là CHƯA cấu hình: từ chối tất cả (kể cả header rỗng)
    return bool(expected) and hmac.compare_digest((given or "").encode(), expected.encode())
RAIN_NOW_MM = 1.0                                  # SỐ MẪU: từ mức này trong 20 phút qua coi là đang mưa
RAIN_SKIP_MM = 5.0                                 # SỐ MẪU: mưa đo được trong RAIN_WINDOW_H giờ qua đạt mức này thì bỏ lượt tưới
RAIN_WINDOW_H = 6
YOUNG_YEARS = 3                                    # SỐ MẪU: dưới số năm này coi là cây non, chưa cho trái; kiểm tra theo giống
YOUNG = ("Cây non (chưa cho trái)", 45, 70)        # SỐ MẪU: tên, ngưỡng thấp %, ngưỡng cao %
DUR = [STAGES[i + 1][0] - STAGES[i][0] for i in range(len(STAGES) - 1)]   # số ngày dự kiến của từng giai đoạn

app = Flask(__name__)

@app.after_request
def cors(r):   # cho phép app web/APK ở tên miền khác đọc dữ liệu
    r.headers["Access-Control-Allow-Origin"] = "*"
    r.headers["Access-Control-Allow-Headers"] = "X-Key, Content-Type"
    r.headers["Access-Control-Allow-Methods"] = "GET, POST, DELETE, OPTIONS"
    return r

@app.before_request
def guard():   # bảo vệ đọc dữ liệu khi mở ra internet qua tunnel
    if READ_KEY and request.method == "GET" and request.path in ("/api/status", "/api/history", "/api/crop"):
        if not _key_ok(request.headers.get("X-Key") or request.args.get("k"), READ_KEY): return "forbidden", 401

def db():
    c = sqlite3.connect(DB); c.row_factory = sqlite3.Row; return c

with db() as c:
    c.execute("CREATE TABLE IF NOT EXISTS d(ts INTEGER, node INTEGER, s15 REAL, s30 REAL, at REAL, ah REAL, rain REAL, irr INTEGER)")
    c.execute("CREATE TABLE IF NOT EXISTS crop_cfg(line TEXT PRIMARY KEY, planted TEXT, variety TEXT)")   # ngày trồng, giống (line = ALL hoặc H1..H8)
    c.execute("CREATE TABLE IF NOT EXISTS crop_ev(id INTEGER PRIMARY KEY AUTOINCREMENT, line TEXT, stage INTEGER, date TEXT, note TEXT, created INTEGER)")  # mốc giai đoạn đã xác nhận

def pct(node, raw):
    if raw is None: return None
    dry, wet = CAL.get(node, (20000, 9000))
    return round(max(0, min(100, (dry - raw) / (dry - wet) * 100)), 1)

@app.post("/api/data")
def ingest():   # ESP gửi JSON: {"node":1,"ts":epoch,"s15":raw,"s30":raw,"at":..,"ah":..,"rain":mm,"irr":0}
    if not _key_ok(request.headers.get("X-Key"), API_KEY): return "forbidden", 401
    j = request.get_json(force=True)
    with db() as c:
        c.execute("INSERT INTO d VALUES(?,?,?,?,?,?,?,?)", (j.get("ts") or int(time.time()), j["node"],
                  j.get("s15"), j.get("s30"), j.get("at"), j.get("ah"), j.get("rain", 0), j.get("irr", 0)))
    return "ok"

def latest():
    nodes = {}
    with db() as c:
        for n in NODES:
            # ưu tiên bản ghi mới nhất có số liệu đất, để bản ghi chỉ có mưa (gửi sớm khi đang mưa) không làm trống độ ẩm đất
            r = c.execute("SELECT * FROM d WHERE node=? AND s15 IS NOT NULL ORDER BY ts DESC LIMIT 1", (n,)).fetchone() \
                or c.execute("SELECT * FROM d WHERE node=? ORDER BY ts DESC LIMIT 1", (n,)).fetchone()
            if r: nodes[n] = {"s15": pct(n, r["s15"]), "s30": pct(n, r["s30"]), "age": int(time.time()) - r["ts"]}
        r = c.execute("SELECT at, ah FROM d WHERE at IS NOT NULL ORDER BY ts DESC LIMIT 1").fetchone()
        rs = lambda sec: c.execute("SELECT SUM(rain) FROM d WHERE ts>?", (time.time() - sec,)).fetchone()[0] or 0
        rain, rain6, rain20 = rs(86400), rs(RAIN_WINDOW_H * 3600), rs(1200)
    return {"nodes": nodes, "air": dict(r) if r else {}, "rain24": round(rain, 1),
            "rain6": round(rain6, 1), "rain20": round(rain20, 1)}   # mưa đo được: 24 giờ, 6 giờ, 20 phút qua

_fc = {"t": 0, "v": None}
def forecast():   # Open-Meteo (miễn phí, không cần key), cache 30 phút
    if time.time() - _fc["t"] > 1800:
        try:
            _fc.update(t=time.time(), v=requests.get("https://api.open-meteo.com/v1/forecast", timeout=10, params={
                "latitude": LAT, "longitude": LON, "timezone": "Asia/Ho_Chi_Minh", "forecast_days": 6,
                "daily": "weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum",
                "hourly": "precipitation"}).json())
        except Exception: pass
    return _fc["v"]

def rain_next(h=12):
    f = forecast()
    if not f: return 0
    t, now = f["hourly"]["time"], dt.datetime.now().strftime("%Y-%m-%dT%H:00")
    i = t.index(now) if now in t else 0
    return sum(f["hourly"]["precipitation"][i:i + h])

def _cfg(line):
    with db() as c:
        r = c.execute("SELECT * FROM crop_cfg WHERE line=?", (line,)).fetchone() or \
            c.execute("SELECT * FROM crop_cfg WHERE line='ALL'").fetchone()
    return dict(r) if r else {}

def _event(line):   # mốc mới nhất (không ở tương lai) của hàng, nếu không có thì lấy của cả vườn (ALL)
    today = dt.date.today().isoformat()
    with db() as c:
        for ln in (line, "ALL"):
            r = c.execute("SELECT * FROM crop_ev WHERE line=? AND date<=? ORDER BY date DESC, id DESC LIMIT 1", (ln, today)).fetchone()
            if r: return dict(r)
    return None

def age_of(planted):
    if not planted: return None
    p, t = dt.date.fromisoformat(planted), dt.date.today()
    m = max(0, (t.year - p.year) * 12 + t.month - p.month - (1 if t.day < p.day else 0))
    return {"planted": planted, "years": m // 12, "months": m % 12, "total_months": m}

def stage_for(line):
    """Giai đoạn của một hàng: lấy mốc người dùng đã xác nhận làm điểm neo rồi tự nhảy theo số ngày dự kiến của từng giai đoạn."""
    cfg, ev, today = _cfg(line), _event(line), dt.date.today()
    age = age_of(cfg.get("planted"))
    base = {"line": line, "age": age, "variety": cfg.get("variety")}
    if ev: a_idx, a_date, src = ev["stage"], dt.date.fromisoformat(ev["date"]), "confirmed"
    elif age and age["years"] < YOUNG_YEARS:
        return {**base, "source": "age", "young": True, "idx": None, "name": YOUNG[0], "low": YOUNG[1], "high": YOUNG[2],
                "day": None, "in_stage": None, "next_in": None, "next_name": None, "anchor": None, "needs_confirm": False}
    else: a_idx, a_date, src = 0, FLOWER_DATE, "default"     # chưa nhập mốc: dùng ngày xử lý ra hoa mặc định
    idx, rem = a_idx, max(0, (today - a_date).days)
    while idx < len(DUR) and rem >= DUR[idx]: rem -= DUR[idx]; idx += 1
    anchor_days = (today - a_date).days
    return {**base, "source": src, "young": False, "idx": idx, "name": STAGES[idx][1], "low": STAGES[idx][2], "high": STAGES[idx][3],
            "day": STAGES[idx][0] + rem, "in_stage": rem,
            "next_in": (DUR[idx] - rem) if idx < len(DUR) else None, "next_name": STAGES[idx + 1][1] if idx < len(DUR) else None,
            "anchor": {"stage": a_idx, "name": STAGES[a_idx][1], "date": a_date.isoformat(), "days_ago": anchor_days},
            "needs_confirm": src == "default" or anchor_days > 30}     # nhắc xác nhận lại nếu mốc đã cũ hơn 30 ngày (SỐ MẪU)

def stage(): return stage_for(NODE_LINE.get(1, "ALL"))   # giai đoạn tham chiếu cho các chỗ cũ (báo cáo, /api/status)

def _auth(): return _key_ok(request.headers.get("X-Key"), ADMIN_KEY)
def _lines(j):   # nhận danh sách hoặc chuỗi, không phân biệt hoa thường; "Cả vườn" tính là ALL
    ls = j.get("lines") or j.get("line") or ["ALL"]
    if isinstance(ls, str): ls = ls.replace(";", ",").split(",")
    names, out = {"CẢ VƯỜN": "ALL", "CA VUON": "ALL", "TẤT CẢ": "ALL"}, []
    for x in ls:
        x = str(x).strip().upper(); x = names.get(x, x)
        if x in set(LINES) | {"ALL"} and x not in out: out.append(x)
    return out

def _date(x):   # nhận yyyy-mm-dd hoặc dd/mm/yyyy
    for f in ("%Y-%m-%d", "%d/%m/%Y"):
        try: return dt.datetime.strptime(str(x).strip(), f).date()
        except ValueError: pass
    raise ValueError("ngày không hợp lệ")

@app.get("/api/crop")
def crop_get():
    with db() as c:
        evs = [dict(r) for r in c.execute("SELECT * FROM crop_ev ORDER BY created DESC LIMIT 30")]
    return jsonify(lines={l: stage_for(l) for l in LINES}, default=stage_for("ALL"), events=evs, young_years=YOUNG_YEARS,
                   stages=[{"idx": i, "name": s[1], "start_day": s[0], "low": s[2], "high": s[3]} for i, s in enumerate(STAGES)])

@app.post("/api/crop/config")   # {"lines":["H1","H2"] hoặc ["ALL"], "planted":"2021-03-15" hoặc "age_years":4,"age_months":6, "variety":"Ri6"}
def crop_cfg_set():
    if not _auth(): return jsonify(error="Sai hoặc chưa đặt khóa quản trị"), 401
    j = request.get_json(force=True, silent=True) or {}
    lines = _lines(j)
    if not lines: return jsonify(error="Không có hàng hợp lệ (H1-H8 hoặc ALL)"), 400
    try:
        if j.get("planted"): planted = _date(j["planted"]).isoformat()
        elif j.get("age_years") not in (None, ""):        # nhập tuổi cây thay cho ngày trồng
            months = int(j["age_years"]) * 12 + int(j.get("age_months") or 0)
            if months < 0: raise ValueError("tuổi âm")
            t = dt.date.today(); y, m0 = divmod(t.year * 12 + t.month - 1 - months, 12)
            planted = dt.date(y, m0 + 1, min(t.day, 28)).isoformat()
        else: return jsonify(error="Thiếu ngày trồng hoặc tuổi cây"), 400
    except (ValueError, TypeError): return jsonify(error="Ngày trồng hoặc tuổi cây không hợp lệ"), 400
    if _date(planted) > dt.date.today(): return jsonify(error="Ngày trồng không được ở tương lai"), 400
    with db() as c:
        for l in lines:
            c.execute("INSERT INTO crop_cfg(line, planted, variety) VALUES(?,?,?) ON CONFLICT(line) DO UPDATE SET planted=excluded.planted, variety=excluded.variety",
                      (l, planted, j.get("variety")))
    return jsonify(ok=True, planted=planted, lines=lines)

@app.post("/api/crop/event")    # {"lines":["H5"], "stage":2, "date":"2026-11-20", "note":"..."}: ghi mốc giai đoạn ĐÃ xảy ra
def crop_ev_add():
    if not _auth(): return jsonify(error="Sai hoặc chưa đặt khóa quản trị"), 401
    j = request.get_json(force=True, silent=True) or {}
    lines = _lines(j)
    if not lines: return jsonify(error="Không có hàng hợp lệ (H1-H8 hoặc ALL)"), 400
    try:
        idx = int(j["stage"]); d = _date(j.get("date") or dt.date.today().isoformat())
    except (KeyError, ValueError, TypeError): return jsonify(error="Thiếu hoặc sai giai đoạn/ngày"), 400
    if not 0 <= idx < len(STAGES): return jsonify(error="Giai đoạn không hợp lệ"), 400
    if d > dt.date.today(): return jsonify(error="Ngày của mốc không được ở tương lai"), 400
    with db() as c:
        for l in lines:
            c.execute("INSERT INTO crop_ev(line, stage, date, note, created) VALUES(?,?,?,?,?)", (l, idx, d.isoformat(), j.get("note", ""), int(time.time())))
    return jsonify(ok=True, lines=lines)

@app.delete("/api/crop/event/<int:eid>")
def crop_ev_del(eid):
    if not _auth(): return jsonify(error="Sai hoặc chưa đặt khóa quản trị"), 401
    with db() as c: c.execute("DELETE FROM crop_ev WHERE id=?", (eid,))
    return jsonify(ok=True)

def advice_node(n, v, rn, L):
    line = NODE_LINE.get(n, "ALL"); st = stage_for(line)
    s, lo, hi = v["s15"], st["low"], st["high"]
    tag = f"Node {n} (hàng {line}, {st['name'].lower()})"
    win = f"Khung giờ {IRRIG_WINDOW}, khoảng {IRRIG_MIN} phút (lịch cố định)."
    if lo is None: a, why, w, lv = "Không tưới", f"{tag}: giữ khô theo kế hoạch.", "", "ok"
    elif L["rain20"] >= RAIN_NOW_MM:
        a, why, w, lv = "Hoãn tưới, đang mưa", f"{tag}: đang mưa ({L['rain20']} mm trong 20 phút qua). Nếu đang tưới thì nên dừng; kiểm tra lại sau 15 phút.", "", "info"
    elif s < lo: a, why, w, lv = "Tưới", f"{tag}: đất {s:.0f}% thấp hơn ngưỡng {lo}%.", win, "warn"
    elif L["rain6"] >= RAIN_SKIP_MM: a, why, w, lv = "Bỏ lượt tưới", f"{tag}: đã mưa {L['rain6']} mm trong {RAIN_WINDOW_H} giờ qua, đất {s:.0f}%.", "", "ok"
    elif rn >= 5: a, why, w, lv = "Bỏ lượt tưới", f"{tag}: dự báo mưa {rn:.0f} mm trong 12 giờ tới, đất {s:.0f}%.", "", "ok"
    elif s > hi: a, why, w, lv = "Bỏ lượt tưới", f"{tag}: đất {s:.0f}% cao hơn ngưỡng {hi}%.", "", "ok"
    elif s < (lo + hi) / 2: a, why, w, lv = "Tưới", f"{tag}: đất {s:.0f}%, nằm ở nửa thấp của khoảng {lo}-{hi}%.", win, "info"
    else: a, why, w, lv = "Có thể bỏ lượt", f"{tag}: đất {s:.0f}%, nằm ở nửa cao của khoảng {lo}-{hi}%.", "", "ok"
    return {"node": n, "line": line, "stage": st["name"], "action": a, "detail": why, "window": w, "level": lv, "soil": round(s, 1), "rain12": round(rn, 1),
            "rain6": L["rain6"], "rain20": L["rain20"]}

def advice():   # mỗi node dùng giai đoạn của hàng nó đứng; kết quả chung lấy node cần chú ý nhất
    L, rn = latest(), rain_next()
    items = [advice_node(n, v, rn, L) for n, v in L["nodes"].items() if v["age"] < 3600 and v["s15"] is not None]
    if not items: return {"action": "Chưa có dữ liệu", "detail": "Node không gửi dữ liệu trong 1 giờ qua. Kiểm tra nguồn và WiFi.", "level": "warn"}
    worst = min(items, key=lambda a: {"warn": 0, "info": 1, "ok": 2}[a["level"]])
    return {**worst, "per_node": items}

@app.get("/api/status")
def status():
    d = (forecast() or {}).get("daily", {})
    days = [{"d": d["time"][i], "code": d["weather_code"][i], "max": d["temperature_2m_max"][i],
             "min": d["temperature_2m_min"][i], "rain": d["precipitation_sum"][i]} for i in range(len(d.get("time", [])))]
    return jsonify(latest=latest(), stage=stage(), stages=[s[1] for s in STAGES], advice=advice(), forecast=days)

@app.get("/api/history")
def history():
    out, since = {}, time.time() - 86400
    with db() as c:
        for n in NODES:
            out[n] = [[r["ts"], pct(n, r["s15"])] for r in c.execute(
                "SELECT ts, s15 FROM d WHERE node=? AND ts>? AND s15 IS NOT NULL ORDER BY ts", (n, since))]
    return jsonify(out)

DIST = os.path.join(HERE, "dist")   # thư mục build của giao diện mới (npm run build), chép vào cạnh app.py

@app.get("/")
@app.get("/<path:path>")
def web(path="index.html"):
    # Chỉ phục vụ nội dung trong dist; tuyệt đối không phục vụ cả thư mục (có app.py, .env, durian.db).
    if path.startswith("api/"): return "not found", 404
    if os.path.isfile(os.path.join(DIST, "index.html")):
        if not os.path.isfile(os.path.join(DIST, path)): path = "index.html"   # đường dẫn lạ thì trả trang chính (ứng dụng một trang)
        return send_from_directory(DIST, path)
    return send_from_directory(HERE, "index.html")   # chưa có dist: dùng giao diện cũ

def notify(msg):
    """Gửi qua ntfy (app ntfy trên điện thoại, nhận được cả khi dùng 4G) và Telegram nếu có cấu hình. Mỗi kênh in kết quả ra log."""
    sent = False
    if NTFY_TOPIC:
        try:
            r = requests.post(f"https://ntfy.sh/{NTFY_TOPIC}", data=msg.encode("utf-8"), headers={"Title": "Vuon sau rieng"}, timeout=15)
            print("ntfy:", r.status_code); sent = sent or r.ok
        except Exception as e: print("ntfy loi:", e)
    if TG_TOKEN and TG_CHAT:
        try:
            r = requests.post(f"https://api.telegram.org/bot{TG_TOKEN}/sendMessage", data={"chat_id": TG_CHAT, "text": msg}, timeout=15)
            print("telegram:", r.status_code); sent = sent or r.ok
        except Exception as e: print("telegram loi:", e)
    if not sent: print("KHONG gui duoc thong bao: kiem tra NTFY_TOPIC trong .env va ket noi mang")
    return sent

def in_window(now=None):   # giờ hiện tại có nằm trong khung giờ tưới thường lệ không
    a, b = IRRIG_WINDOW.split("-"); return a <= (now or dt.datetime.now()).strftime("%H:%M") <= b

def _cooldown(key, sec):   # True nếu đã quá sec giây kể từ lần gửi cảnh báo này (và ghi nhận lần gửi mới)
    now = int(time.time())
    with db() as c:
        c.execute("CREATE TABLE IF NOT EXISTS alert_state(key TEXT PRIMARY KEY, ts INTEGER)")
        r = c.execute("SELECT ts FROM alert_state WHERE key=?", (key,)).fetchone()
        if r and now - r["ts"] < sec: return False
        c.execute("INSERT INTO alert_state(key, ts) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET ts=excluded.ts", (key, now))
    return True

def alerts():
    """Chạy bằng cron mỗi 5 phút: python3 app.py --alerts. Đẩy cảnh báo tức thời qua ntfy, có chống gửi lặp."""
    L, sent = latest(), []
    if L["rain20"] >= RAIN_NOW_MM and _cooldown("rain", 45 * 60):   # mỗi đợt mưa báo một lần (tối thiểu cách 45 phút)
        tip = "Đang trong khung giờ tưới: hoãn hoặc tắt van." if in_window() else "Nếu sắp tưới thì nên hoãn."
        sent.append(notify(f"Đang mưa: gàu mưa ghi {L['rain20']} mm trong 20 phút qua (24 giờ: {L['rain24']} mm). {tip}"))
    for n, v in L["nodes"].items():
        if v["age"] > 3600 and _cooldown(f"off{n}", 3 * 3600):         # node im lặng quá 1 giờ, nhắc lại sau mỗi 3 giờ
            sent.append(notify(f"Node {n} mất kết nối {v['age'] // 3600} giờ. Kiểm tra nguồn và WiFi."))
    if not sent and sys.stdout.isatty(): print("Không có cảnh báo mới.")
    return sent

def report():   # gọi bằng cron lúc 6h: python3 app.py --report
    a, L, st = advice(), latest(), stage()
    a_ = L["air"]; off = [f"Node {k}" for k, v in L["nodes"].items() if v["age"] > 3600]
    msg = (f"Báo cáo vườn sầu riêng {dt.datetime.now():%d/%m %H:%M}\n"
           f"Giai đoạn: {st['name']} (ngày {st['day']})\n"
           f"Khuyến nghị: {a['action']}. {a['detail']} {a.get('window', '')}\n"
           f"Đất: " + ", ".join(f"Node {k} {v['s15']}%/{v['s30']}%" for k, v in L["nodes"].items()) + "\n"
           f"Không khí: {a_.get('at', '--')}°C, {a_.get('ah', '--')}%. Mưa 6h: {L['rain6']} mm, 24h: {L['rain24']} mm"
           + (f"\nMất kết nối: {', '.join(off)}" if off else ""))
    notify(msg)

if __name__ == "__main__":
    if "--notify-test" in sys.argv: notify(f"Thông báo thử {dt.datetime.now():%d/%m %H:%M}: kênh thông báo hoạt động.")
    elif "--alerts" in sys.argv: alerts()
    elif "--report" in sys.argv: report()
    else: app.run(host="0.0.0.0", port=5000)
