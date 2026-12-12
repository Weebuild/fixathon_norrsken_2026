"""Inspelnings-UI för AI-träningen: välj ljudsort i webbläsaren, kortets ljudfingeravtryck sparas med den etiketten.
Kör (dashboarden stängd):  python record_ui.py [/dev/cu.usbmodem101]   och öppna http://localhost:8765
Varje körning sparar till en egen fil: data/inspelning_<datum-tid>.csv"""
import csv, glob, json, pathlib, sys, threading, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import serial

PORT = sys.argv[1] if len(sys.argv) > 1 else "/dev/cu.usbmodem101"
LABELS = [("burk", "Knacka på burken"), ("burk_prat", "Burk + prat samtidigt"), ("knapp", "Fingerknäpp"),
          ("bord", "Knacka i bordet"), ("rorelse", "Rörelse runt bordet"), ("prat", "Prat / skratt / hosta"),
          ("rum", "Rumsljud (stolar, steg, kopp)"), ("tyst", "Tystnad")]
COLS = ["t", "label", "level", "chunk", "high", "ratio", "sharpness", "flow_level"] + [f"b{i}" for i in range(8)]
OUT = pathlib.Path(__file__).parent / "data" / time.strftime("inspelning_%Y%m%d_%H%M%S.csv")
OUT.parent.mkdir(exist_ok=True)

lock = threading.Lock()
state = {"port": None, "label": None, "since": 0.0, "rows": [], "last": None, "error": None}


def save_all():
    with OUT.open("w", newline="") as f:
        w = csv.writer(f)
        w.writerow(COLS)
        w.writerows(state["rows"])


def open_port():
    # shortcut: tar första usbmodem-porten om den angivna saknas; ange port som argument om flera kort sitter i
    ports = [PORT] if pathlib.Path(PORT).exists() else sorted(glob.glob("/dev/cu.usbmodem*"))
    for p in ports:
        try:
            ser = serial.Serial(p, 115200, timeout=1)
            state["error"], state["port"] = None, p
            return ser
        except serial.SerialException as e:
            state["error"] = f"Kan inte öppna {p}: {e}. Är dashboarden stängd?"
    if not ports:
        state["error"] = "Inget kort hittat. Koppla in kortet med USB."
    return None


def reader():
    ser = None
    while True:
        if ser is None:
            ser = open_port()
            if ser is None:
                time.sleep(1)
                continue
        try:
            line = ser.readline().decode(errors="ignore").strip()
        except (serial.SerialException, OSError):
            ser, state["error"] = None, "Kortet kopplades ur, väntar..."
            continue
        if '"features"' not in line:
            continue
        try:
            p = json.loads(line)["payload"]
        except ValueError:
            continue
        with lock:
            state["last"] = p
            if state["label"]:
                row = [f"{time.time():.3f}", state["label"], p["level"], p["chunk"], p["high"], p["ratio"],
                       p["sharpness"], p["flow_level"]] + p["b"]
                state["rows"].append(row)
                with OUT.open("a", newline="") as f:
                    if f.tell() == 0:
                        csv.writer(f).writerow(COLS)
                    csv.writer(f).writerow(row)


PAGE = """<!DOCTYPE html><html lang="sv"><head><meta charset="utf-8"><title>Inspelning – burkknack</title>
<style>
body{font-family:system-ui,sans-serif;max-width:760px;margin:24px auto;padding:0 16px;background:#111;color:#eee}
h1{font-size:22px;margin:0 0 4px}.sub{color:#999;margin-bottom:16px}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:10px}
button{font-size:17px;padding:16px;border-radius:10px;border:2px solid #444;background:#222;color:#eee;cursor:pointer;text-align:left}
button.on{border-color:#e33;background:#401010}
button .n{float:right;color:#9c9}
#stop{background:#333;margin-top:12px;width:100%;text-align:center}
#status{font-size:20px;margin:16px 0;padding:12px;border-radius:8px;background:#1b1b1b}
.rec{color:#f55;font-weight:bold}
#bar{height:14px;background:#2a2a2a;border-radius:7px;overflow:hidden;margin-top:8px}#bar div{height:100%;background:#4c4;width:0}
#err{color:#f66}.small{color:#888;font-size:13px;margin-top:16px}
.del{font-size:13px;padding:4px 8px;margin-left:8px}
</style></head><body>
<h1>Inspelning för AI:n</h1><div class="sub">Klicka på vad ni gör, gör det ca 30 s, klicka Paus. Allt sparas direkt.</div>
<div id="err"></div>
<div id="status">Paus</div>
<div class="grid" id="grid"></div>
<button id="stop" onclick="go('')">⏸ Paus (spara inget)</button>
<div class="small">Fil: <span id="file"></span><br>Ångra: knappen "rensa" tar bort allt inspelat för den sorten i den här filen.</div>
<script>
const LABELS=%LABELS%;
const g=document.getElementById('grid');
for(const [k,t] of LABELS){const b=document.createElement('button');b.id='b_'+k;b.innerHTML=t+'<span class="n" id="n_'+k+'">0</span>';b.onclick=()=>go(k);g.appendChild(b);}
function go(k){fetch('/label?l='+k,{method:'POST'}).then(tick)}
function clr(k){if(confirm('Ta bort allt inspelat för '+k+'?'))fetch('/clear?l='+k,{method:'POST'}).then(tick)}
async function tick(){const s=await (await fetch('/state')).json();
 document.getElementById('err').textContent=s.error||'';document.getElementById('file').textContent=s.file+'  (kort: '+(s.port||'-')+')';
 for(const [k,t] of LABELS){document.getElementById('b_'+k).className=s.label==k?'on':'';
  document.getElementById('n_'+k).innerHTML=(s.counts[k]||0)+(s.counts[k]?' <span class="del" onclick="event.stopPropagation();clr(\\''+k+'\\')">rensa</span>':'');}
 const lv=s.last?s.last.level:0;
 document.getElementById('status').innerHTML=(s.label?'<span class="rec">● SPELAR IN: '+LABELS.find(x=>x[0]==s.label)[1]+'</span> &nbsp; '+s.secs+' s':'Paus')+
  '<div id="bar"><div style="width:'+Math.min(100,lv/10)+'%"></div></div><small>nivå '+lv+'</small>';}
setInterval(tick,300);tick();
</script></body></html>"""


class H(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def send(self, body, ctype="application/json"):
        b = body.encode()
        self.send_response(200)
        self.send_header("Content-Type", ctype + "; charset=utf-8")
        self.send_header("Content-Length", str(len(b)))
        self.end_headers()
        self.wfile.write(b)

    def do_GET(self):
        if self.path == "/state":
            with lock:
                counts = {}
                for r in state["rows"]:
                    counts[r[1]] = counts.get(r[1], 0) + 1
                self.send(json.dumps({"label": state["label"], "counts": counts, "last": state["last"],
                                      "secs": int(time.time() - state["since"]) if state["label"] else 0,
                                      "error": state["error"], "file": str(OUT.name), "port": state["port"]}))
        else:
            self.send(PAGE.replace("%LABELS%", json.dumps(LABELS)), "text/html")

    def do_POST(self):
        arg = self.path.split("l=", 1)[1] if "l=" in self.path else ""
        valid = {k for k, _ in LABELS}
        with lock:
            if self.path.startswith("/label"):
                state["label"] = arg if arg in valid else None
                state["since"] = time.time()
            elif self.path.startswith("/clear") and arg in valid:
                state["rows"] = [r for r in state["rows"] if r[1] != arg]
                save_all()
        self.send("{}")


threading.Thread(target=reader, daemon=True).start()
print(f"Öppna http://localhost:8765  (sparar till {OUT})")
ThreadingHTTPServer(("127.0.0.1", 8765), H).serve_forever()
