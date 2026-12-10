"""
AgroTrack - Lambda ingest_telemetry (ingesta de telemetría de los nodos ESP32)
Ruta: POST /telemetry  (API Gateway HTTP API, payload 2.0)
Variables de entorno: DEVICES_TABLE, SHIPMENTS_TABLE, TELEMETRY_TABLE, ALERTS_TABLE,
ALERT_PERSISTENCE (opcional, 3), ALLOWED_ORIGIN (opcional).
Respuestas: 201 guardada, 200 duplicada, 400 datos inválidos, 401 sin token,
403 token inválido, 404/409 envío no válido, 413 mensaje grande, 500 error interno.

Flujo: validar método -> validar token del dispositivo -> parsear JSON ->
validar campos/rangos -> comprobar dispositivo y envío -> guardar en DynamoDB ->
evaluar alertas (3 lecturas consecutivas fuera de rango) -> responder 201.

Nunca se registra el token en CloudWatch.
"""
import hashlib
import hmac
import json
import os
from datetime import datetime, timedelta, timezone
from decimal import Decimal

import boto3
from boto3.dynamodb.conditions import Key, Attr

def env(name):
    """Lee un parámetro de las variables de entorno de la Lambda (sin valores fijos en el código)."""
    value = os.environ.get(name)
    if not value:
        raise RuntimeError(f"Falta la variable de entorno {name}")
    return value


dynamodb = boto3.resource("dynamodb")
DEVICES = dynamodb.Table(env("DEVICES_TABLE"))
SHIPMENTS = dynamodb.Table(env("SHIPMENTS_TABLE"))
TELEMETRY = dynamodb.Table(env("TELEMETRY_TABLE"))
ALERTS = dynamodb.Table(env("ALERTS_TABLE"))
ALLOWED_ORIGIN = os.environ.get("ALLOWED_ORIGIN", "*")

MAX_BODY_BYTES = 2048
PERSISTENCE = int(os.environ.get("ALERT_PERSISTENCE", "3"))  # lecturas consecutivas
ACTIVE_STATUSES = {"PENDIENTE", "EN_TRANSITO", "EN_REVISION"}


def response(status, body):
    return {
        "statusCode": status,
        "headers": cors_headers(),
        "body": json.dumps(body, default=_json_default),
    }


def cors_headers():
    # API Gateway también aplica CORS; la Lambda devuelve el encabezado para cumplir la guía.
    return {
        "Content-Type": "application/json",
        "Access-Control-Allow-Origin": ALLOWED_ORIGIN,
        "Access-Control-Allow-Headers": "Content-Type, X-Device-Token",
        "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, OPTIONS",
    }


def _json_default(obj):
    if isinstance(obj, Decimal):
        return int(obj) if obj % 1 == 0 else float(obj)
    raise TypeError(type(obj))


def _parse_ts(value):
    if not isinstance(value, str) or len(value) > 40:
        return None
    try:
        dt = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None
    if dt.tzinfo is None:
        return None
    return dt.astimezone(timezone.utc)


def _number(payload, field, low, high, errors, required=True):
    value = payload.get(field)
    if value is None:
        if required:
            errors.append(f"{field} es obligatorio")
        return None
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        errors.append(f"{field} debe ser numérico")
        return None
    if not (low <= value <= high):
        errors.append(f"{field} fuera de rango [{low}, {high}]")
        return None
    return Decimal(str(round(float(value), 6)))


def _text(payload, field, errors, max_len=64):
    value = payload.get(field)
    if not isinstance(value, str) or not value.strip() or len(value) > max_len:
        errors.append(f"{field} debe ser texto de 1 a {max_len} caracteres")
        return None
    return value.strip()


def validate(payload):
    errors = []
    item = {
        "device_id": _text(payload, "device_id", errors),
        "shipment_id": _text(payload, "shipment_id", errors),
        "message_id": _text(payload, "message_id", errors),
        "temperature_c": _number(payload, "temperature_c", -40, 125, errors),
        "humidity_pct": _number(payload, "humidity_pct", 0, 100, errors),
    }
    ts = _parse_ts(payload.get("timestamp"))
    if ts is None:
        errors.append("timestamp debe ser ISO 8601 con zona horaria (UTC)")
    elif ts > datetime.now(timezone.utc) + timedelta(minutes=5):
        errors.append("timestamp no puede estar en el futuro")
    else:
        item["timestamp"] = ts.strftime("%Y-%m-%dT%H:%M:%SZ")

    gps_valid = payload.get("gps_valid", "latitude" in payload)
    if not isinstance(gps_valid, bool):
        errors.append("gps_valid debe ser booleano")
    item["gps_valid"] = bool(gps_valid)
    if gps_valid is True:
        item["latitude"] = _number(payload, "latitude", -90, 90, errors)
        item["longitude"] = _number(payload, "longitude", -180, 180, errors)
        item["speed_kmh"] = _number(payload, "speed_kmh", 0, 300, errors, required=False)
    elif "latitude" in payload or "longitude" in payload:
        errors.append("sin fix GPS (gps_valid=false) no se envían coordenadas")

    return {k: v for k, v in item.items() if v is not None}, errors


def check_token(device, token):
    expected = device.get("token_sha256", "")
    received = hashlib.sha256(token.encode()).hexdigest()
    return bool(expected) and hmac.compare_digest(expected, received)


def out_of_range(reading, shipment):
    issues = []
    t, h = reading["temperature_c"], reading["humidity_pct"]
    if "temp_max_c" in shipment and t > shipment["temp_max_c"]:
        issues.append(("TEMPERATURA_ALTA", t, shipment["temp_max_c"]))
    if "temp_min_c" in shipment and t < shipment["temp_min_c"]:
        issues.append(("TEMPERATURA_BAJA", t, shipment["temp_min_c"]))
    if "hum_max_pct" in shipment and h > shipment["hum_max_pct"]:
        issues.append(("HUMEDAD_ALTA", h, shipment["hum_max_pct"]))
    if "hum_min_pct" in shipment and h < shipment["hum_min_pct"]:
        issues.append(("HUMEDAD_BAJA", h, shipment["hum_min_pct"]))
    return issues


def evaluate_alerts(item, shipment):
    """Crea una alerta solo si las últimas PERSISTENCE lecturas exceden el mismo umbral
    y no existe ya una alerta ABIERTA del mismo tipo (histéresis / persistencia)."""
    current = out_of_range(item, shipment)
    if not current:
        return []
    last = TELEMETRY.query(
        KeyConditionExpression=Key("shipment_id").eq(item["shipment_id"]),
        ScanIndexForward=False,
        Limit=PERSISTENCE,
    )["Items"]
    if len(last) < PERSISTENCE:
        return []
    created = []
    for alert_type, value, limit in current:
        if not all(alert_type in r.get("out_of_range", []) for r in last):
            continue
        open_alerts = ALERTS.query(
            KeyConditionExpression=Key("shipment_id").eq(item["shipment_id"]),
            FilterExpression=Attr("alert_type").eq(alert_type) & Attr("status").eq("ABIERTA"),
        )["Items"]
        if open_alerts:
            continue
        alert = {
            "shipment_id": item["shipment_id"],
            "alert_ts": item["timestamp"] + "#" + alert_type,
            "alert_type": alert_type,
            "device_id": item["device_id"],
            "timestamp": item["timestamp"],
            "observed_value": value,
            "threshold": limit,
            "consecutive_readings": PERSISTENCE,
            "status": "ABIERTA",
            "created_at": datetime.now(timezone.utc).isoformat(),
        }
        ALERTS.put_item(Item=alert)
        created.append(alert_type)
    return created


def lambda_handler(event, context):
    try:
        return handle(event)
    except Exception as e:  # error interno controlado, sin datos sensibles
        print(json.dumps({"event": "error", "type": type(e).__name__}))
        return response(500, {"message": "Error interno"})


def handle(event):
    method = event.get("requestContext", {}).get("http", {}).get("method")
    if method != "POST":
        return response(405, {"message": "Método no permitido"})

    headers = {k.lower(): v for k, v in (event.get("headers") or {}).items()}
    token = headers.get("x-device-token")
    if not token:
        return response(401, {"message": "Falta el encabezado X-Device-Token"})

    body = event.get("body") or ""
    if event.get("isBase64Encoded"):
        return response(400, {"message": "Cuerpo no soportado"})
    if len(body.encode()) > MAX_BODY_BYTES:
        return response(413, {"message": "Mensaje demasiado grande"})
    try:
        payload = json.loads(body, parse_float=float)
        if not isinstance(payload, dict):
            raise ValueError
    except ValueError:
        return response(400, {"message": "JSON inválido"})

    item, errors = validate(payload)
    if errors:
        print(json.dumps({"event": "rechazado", "motivo": errors, "device_id": payload.get("device_id")}))
        return response(400, {"message": "Datos inválidos", "errors": errors})

    device = DEVICES.get_item(Key={"device_id": item["device_id"]}).get("Item")
    if not device or not check_token(device, token):
        print(json.dumps({"event": "token_invalido", "device_id": item["device_id"]}))
        return response(403, {"message": "Dispositivo o token no autorizado"})
    if device.get("status") != "ACTIVO":
        return response(403, {"message": "Dispositivo revocado o inactivo"})
    if device.get("shipment_id") != item["shipment_id"]:
        return response(409, {"message": "El dispositivo no está asignado a ese envío"})

    shipment = SHIPMENTS.get_item(Key={"shipment_id": item["shipment_id"]}).get("Item")
    if not shipment:
        return response(404, {"message": "Envío no encontrado"})
    if shipment.get("status") not in ACTIVE_STATUSES:
        return response(409, {"message": f"El envío está {shipment.get('status')}"})

    now = datetime.now(timezone.utc)
    item["received_at"] = now.strftime("%Y-%m-%dT%H:%M:%S.%fZ")
    issues = out_of_range(item, shipment)
    if issues:
        item["out_of_range"] = [i[0] for i in issues]

    try:
        TELEMETRY.put_item(
            Item=item,
            ConditionExpression="attribute_not_exists(shipment_id) AND attribute_not_exists(#ts)",
            ExpressionAttributeNames={"#ts": "timestamp"},
        )
    except TELEMETRY.meta.client.exceptions.ConditionalCheckFailedException:
        existing = TELEMETRY.get_item(
            Key={"shipment_id": item["shipment_id"], "timestamp": item["timestamp"]}).get("Item", {})
        if existing.get("message_id") == item["message_id"]:
            # Reintento del mismo mensaje: respuesta idempotente, no se duplica
            return response(200, {"accepted": True, "duplicate": True, "message_id": item["message_id"]})
        return response(409, {"message": "Ya existe otra medición con ese timestamp para el envío"})

    alerts = evaluate_alerts(item, shipment)

    DEVICES.update_item(
        Key={"device_id": item["device_id"]},
        UpdateExpression="SET last_seen = :r, last_timestamp = :t",
        ExpressionAttributeValues={":r": item["received_at"], ":t": item["timestamp"]},
    )

    print(json.dumps({"event": "aceptado", "device_id": item["device_id"],
                      "shipment_id": item["shipment_id"], "timestamp": item["timestamp"],
                      "alerts": alerts}))
    return response(201, {
        "accepted": True,
        "message_id": item["message_id"],
        "shipment_id": item["shipment_id"],
        "timestamp": item["timestamp"],
        "received_at": item["received_at"],
        "out_of_range": item.get("out_of_range", []),
        "alerts_created": alerts,
    })
