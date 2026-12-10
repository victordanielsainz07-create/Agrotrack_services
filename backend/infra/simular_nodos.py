#!/usr/bin/env python3
"""Simulación por consola de los dos nodos ESP32 (misma carga JSON y encabezado
X-Device-Token que el firmware y que la página Simulador del frontend).
Uso:  python3 backend/infra/simular_nodos.py "$API_URL" [lecturas_por_nodo]
Lee los tokens de ~/.agrotrack_tok_001 y ~/.agrotrack_tok_002 (nunca los imprime)."""
import json, os, random, sys, time, urllib.request, urllib.error
from datetime import datetime, timedelta, timezone

API = sys.argv[1].rstrip("/")
N = int(sys.argv[2]) if len(sys.argv) > 2 else 6
NODOS = [
    # device_id, shipment_id, archivo token, origen, destino, temp base, hum base, lecturas calientes finales
    ("AGT-ESP32-001", "ENV-2026-001", "~/.agrotrack_tok_001", (19.2365, -104.5660), (20.6597, -103.3496), 24.0, 68.0, 0),
    ("AGT-ESP32-002", "ENV-2026-002", "~/.agrotrack_tok_002", (19.4840, -104.6440), (19.0522, -104.3159), 26.0, 72.0, 3),
]

def post(token, body):
    req = urllib.request.Request(API + "/telemetry", data=json.dumps(body).encode(),
                                 headers={"Content-Type": "application/json", "X-Device-Token": token}, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=10) as r:
            return r.status, json.loads(r.read() or b"{}")
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read() or b"{}")

ahora = datetime.now(timezone.utc).replace(microsecond=0)
for dev, shp, tokf, (la0, lo0), (la1, lo1), tb, hb, calientes in NODOS:
    token = open(os.path.expanduser(tokf)).read().strip()
    total = N + calientes
    print(f"== {dev} -> {shp} ({total} lecturas)")
    for i in range(total):
        f = i / max(total - 1, 1)
        ts = ahora - timedelta(minutes=(total - i))
        temp = round(tb + random.uniform(-1.2, 1.2), 1)
        if i >= N:  # últimas lecturas: falla de refrigeración simulada (> 32 °C)
            temp = round(33.5 + random.uniform(0, 1.5), 1)
        gps = not (i == 1)  # una lectura sin fix GPS para probar gps_valid=false
        body = {"device_id": dev, "shipment_id": shp, "message_id": f"sim-{dev[-3:]}-{int(ts.timestamp())}",
                "timestamp": ts.strftime("%Y-%m-%dT%H:%M:%SZ"), "temperature_c": temp,
                "humidity_pct": round(hb + random.uniform(-3, 3), 1), "gps_valid": gps}
        if gps:
            body.update({"latitude": round(la0 + (la1 - la0) * f, 5), "longitude": round(lo0 + (lo1 - lo0) * f, 5),
                         "speed_kmh": round(random.uniform(55, 85), 1)})
        st, data = post(token, body)
        print(f"  {body['timestamp']} T={temp:>5} H={body['humidity_pct']:>5} gps={'si' if gps else 'no'} -> HTTP {st}"
              + (f" alertas={data.get('alerts_created')}" if data.get('alerts_created') else ""))
        time.sleep(0.3)
