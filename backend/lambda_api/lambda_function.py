"""
AgroTrack - Lambda de consulta y gestión de envíos (API para el frontend)
Basada en la Lambda de envíos del equipo (POST/GET/PUT /shipments) y ampliada con
las rutas de consulta de la guía. Solo lee telemetría; nunca la escribe.

Rutas (API Gateway HTTP API, payload 2.0, se enrutan por routeKey):
  POST  /shipments                       Registrar envío
  GET   /shipments                       Listar envíos
  GET   /shipments/{id}                  Detalle del envío
  PUT   /shipments/{id}                  Actualizar envío
  PATCH /shipments/{id}/status           Actualizar estado
  GET   /shipments/{id}/telemetry        Historial (?from=ISO&to=ISO&limit=N)
  GET   /shipments/{id}/latest           Última medición
  GET   /devices                         Dispositivos (sin token)
  GET   /alerts                          Incidencias (?status=ABIERTA)
"""
import json
import os
import re
from datetime import datetime, timezone
from decimal import Decimal

import boto3
from boto3.dynamodb.conditions import Key, Attr

dynamodb = boto3.resource("dynamodb")
SHIPMENTS = dynamodb.Table(os.environ["SHIPMENTS_TABLE"])
TELEMETRY = dynamodb.Table(os.environ["TELEMETRY_TABLE"])
DEVICES = dynamodb.Table(os.environ["DEVICES_TABLE"])
ALERTS = dynamodb.Table(os.environ["ALERTS_TABLE"])

STATUSES = ["PENDIENTE", "EN_TRANSITO", "EN_REVISION", "ENTREGADO", "CANCELADO"]
NOTES_MAX = 500
LIMIT_FIELDS = {"temp_min_c": (-40, 125), "temp_max_c": (-40, 125),
                "hum_min_pct": (0, 100), "hum_max_pct": (0, 100)}


# ----------------------------------------- RESPUESTA HTTP
def response(status_code, body):
    # CORS lo resuelve API Gateway (solo el dominio de CloudFront)
    return {
        "statusCode": status_code,
        "headers": {"Content-Type": "application/json"},
        "body": json.dumps(body, default=json_serializer),
    }


def json_serializer(obj):
    if isinstance(obj, Decimal):
        return int(obj) if obj % 1 == 0 else float(obj)
    raise TypeError(f"Tipo no serializable: {type(obj)}")


def get_body(event):
    body = event.get("body")
    if not body:
        raise ValueError("El cuerpo de la petición está vacío")
    data = json.loads(body) if isinstance(body, str) else body
    if not isinstance(data, dict):
        raise ValueError("El cuerpo debe ser un objeto JSON")
    return data


def valid_timestamp(value):
    if not isinstance(value, str):
        return False
    try:
        datetime.fromisoformat(value.replace("Z", "+00:00"))
        return True
    except ValueError:
        return False


def parse_limits(data):
    limits = {}
    for field, (low, high) in LIMIT_FIELDS.items():
        if field in data:
            value = data[field]
            if isinstance(value, bool) or not isinstance(value, (int, float)) or not low <= value <= high:
                raise ValueError(f"{field} debe ser numérico entre {low} y {high}")
            limits[field] = Decimal(str(value))
    if "temp_min_c" in limits and "temp_max_c" in limits and limits["temp_min_c"] >= limits["temp_max_c"]:
        raise ValueError("temp_min_c debe ser menor que temp_max_c")
    if "hum_min_pct" in limits and "hum_max_pct" in limits and limits["hum_min_pct"] >= limits["hum_max_pct"]:
        raise ValueError("hum_min_pct debe ser menor que hum_max_pct")
    return limits


def path_id(event):
    shipment_id = (event.get("pathParameters") or {}).get("id")
    if not shipment_id or not re.fullmatch(r"[A-Za-z0-9_-]{1,64}", shipment_id):
        return None
    return shipment_id


# ----------------------------------------- POST /shipments
def create_shipment(event):
    data = get_body(event)
    required = ["shipment_id", "device_id", "product", "origin", "destination", "departure_date"]
    missing = [f for f in required if not isinstance(data.get(f), str) or not data[f].strip()]
    if missing:
        return response(400, {"message": "Faltan campos obligatorios", "fields": missing})
    if not valid_timestamp(data["departure_date"]):
        return response(400, {"message": "departure_date debe ser una fecha ISO 8601"})
    shipment_id = data["shipment_id"].strip()
    if not re.fullmatch(r"[A-Za-z0-9_-]{1,64}", shipment_id):
        return response(400, {"message": "shipment_id tiene un formato inválido"})

    now = datetime.now(timezone.utc).isoformat()
    item = {
        "shipment_id": shipment_id,
        "device_id": data["device_id"].strip(),
        "product": data["product"].strip(),
        "origin": data["origin"].strip(),
        "destination": data["destination"].strip(),
        "departure_date": data["departure_date"],
        "status": "EN_TRANSITO",
        "created_at": now,
        "updated_at": now,
        **parse_limits(data),
    }
    if "responsible" in data:
        if not isinstance(data["responsible"], str):
            return response(400, {"message": "responsible debe ser texto"})
        item["responsible"] = data["responsible"].strip()
    try:
        SHIPMENTS.put_item(Item=item, ConditionExpression="attribute_not_exists(shipment_id)")
    except SHIPMENTS.meta.client.exceptions.ConditionalCheckFailedException:
        return response(409, {"message": "El shipment_id ya existe"})
    return response(201, {"message": "Envío registrado correctamente", "shipment": item})


# ----------------------------------------- GET /shipments
def list_shipments(event):
    items, kwargs = [], {}
    while True:
        page = SHIPMENTS.scan(**kwargs)
        items.extend(page["Items"])
        if "LastEvaluatedKey" not in page:
            break
        kwargs["ExclusiveStartKey"] = page["LastEvaluatedKey"]
    items.sort(key=lambda s: s.get("created_at", ""), reverse=True)
    return response(200, {"count": len(items), "shipments": items})


# ----------------------------------------- GET /shipments/{id}
def get_shipment(event):
    shipment_id = path_id(event)
    if not shipment_id:
        return response(400, {"message": "Debe proporcionar un shipment_id válido"})
    item = SHIPMENTS.get_item(Key={"shipment_id": shipment_id}).get("Item")
    if not item:
        return response(404, {"message": "Envío no encontrado"})
    return response(200, {"message": "Envío encontrado", "shipment": item})


# ----------------------------------------- PUT /shipments/{id}  y  PATCH /shipments/{id}/status
def update_shipment(event, only_status=False):
    shipment_id = path_id(event)
    if not shipment_id:
        return response(400, {"message": "Debe proporcionar un shipment_id válido"})
    data = get_body(event)
    # PATCH (botón "Modificar envío"): estado, límites y observaciones. PUT: todos los datos.
    allowed = ["status", "notes"] if only_status else [
        "device_id", "product", "origin", "destination", "departure_date", "status", "responsible", "notes"]
    updates = {k: v for k, v in data.items() if k in allowed}
    updates.update(parse_limits(data))
    merged = {}
    if any(k in updates for k in LIMIT_FIELDS):
        current = SHIPMENTS.get_item(Key={"shipment_id": shipment_id}).get("Item")
        if not current:
            return response(404, {"message": "El envío no existe"})
        merged = {k: updates.get(k, current.get(k)) for k in LIMIT_FIELDS}
    if merged.get("temp_min_c") is not None and merged.get("temp_max_c") is not None and merged["temp_min_c"] >= merged["temp_max_c"]:
        return response(400, {"message": "temp_min_c debe ser menor que temp_max_c"})
    if merged.get("hum_min_pct") is not None and merged.get("hum_max_pct") is not None and merged["hum_min_pct"] >= merged["hum_max_pct"]:
        return response(400, {"message": "hum_min_pct debe ser menor que hum_max_pct"})
    if not updates:
        return response(400, {"message": "No hay campos válidos para actualizar"})
    if "status" in updates and updates["status"] not in STATUSES:
        return response(400, {"message": "Estado de envío no válido", "allowed": STATUSES})
    if "departure_date" in updates and not valid_timestamp(updates["departure_date"]):
        return response(400, {"message": "departure_date debe ser una fecha ISO 8601"})
    for key, value in list(updates.items()):
        if key in LIMIT_FIELDS:
            continue
        if key == "notes":
            if not isinstance(value, str) or len(value) > NOTES_MAX:
                return response(400, {"message": f"notes debe ser texto de hasta {NOTES_MAX} caracteres"})
            updates[key] = value.strip()
            continue
        if not isinstance(value, str) or not value.strip():
            return response(400, {"message": f"El campo {key} debe contener texto"})
        updates[key] = value.strip()
    updates["updated_at"] = datetime.now(timezone.utc).isoformat()

    try:
        result = SHIPMENTS.update_item(
            Key={"shipment_id": shipment_id},
            UpdateExpression="SET " + ", ".join(f"#{k} = :{k}" for k in updates),
            ExpressionAttributeNames={f"#{k}": k for k in updates},
            ExpressionAttributeValues={f":{k}": v for k, v in updates.items()},
            ConditionExpression="attribute_exists(shipment_id)",
            ReturnValues="ALL_NEW",
        )
    except SHIPMENTS.meta.client.exceptions.ConditionalCheckFailedException:
        return response(404, {"message": "El envío no existe"})
    return response(200, {"message": "Envío actualizado correctamente", "shipment": result["Attributes"]})


# ----------------------------------------- GET /shipments/{id}/telemetry
def get_telemetry(event):
    shipment_id = path_id(event)
    if not shipment_id:
        return response(400, {"message": "Debe proporcionar un shipment_id válido"})
    qs = event.get("queryStringParameters") or {}
    date_from, date_to = qs.get("from"), qs.get("to")
    try:
        limit = min(max(int(qs.get("limit", 500)), 1), 1000)
    except ValueError:
        return response(400, {"message": "limit debe ser entero"})
    for value in (date_from, date_to):
        if value and not valid_timestamp(value):
            return response(400, {"message": "from/to deben ser ISO 8601"})

    cond = Key("shipment_id").eq(shipment_id)
    if date_from and date_to:
        cond = cond & Key("timestamp").between(date_from, date_to)
    elif date_from:
        cond = cond & Key("timestamp").gte(date_from)
    elif date_to:
        cond = cond & Key("timestamp").lte(date_to)
    # Se piden las más recientes y se devuelven en orden cronológico
    items = TELEMETRY.query(KeyConditionExpression=cond, ScanIndexForward=False, Limit=limit)["Items"]
    items.reverse()
    return response(200, {"shipment_id": shipment_id, "count": len(items), "telemetry": items})


# ----------------------------------------- GET /shipments/{id}/latest
def get_latest(event):
    shipment_id = path_id(event)
    if not shipment_id:
        return response(400, {"message": "Debe proporcionar un shipment_id válido"})
    items = TELEMETRY.query(KeyConditionExpression=Key("shipment_id").eq(shipment_id),
                            ScanIndexForward=False, Limit=1)["Items"]
    if not items:
        return response(404, {"message": "Sin mediciones para este envío"})
    return response(200, {"shipment_id": shipment_id, "latest": items[0]})


# ----------------------------------------- GET /devices
def list_devices(event):
    items = DEVICES.scan(ProjectionExpression="device_id, #o, shipment_id, #s, last_seen, last_timestamp, model",
                         ExpressionAttributeNames={"#o": "owner", "#s": "status"})["Items"]
    items.sort(key=lambda d: d["device_id"])
    return response(200, {"count": len(items), "devices": items})


# ----------------------------------------- GET /alerts
def list_alerts(event):
    status = (event.get("queryStringParameters") or {}).get("status")
    kwargs = {"FilterExpression": Attr("status").eq(status)} if status else {}
    items = ALERTS.scan(**kwargs)["Items"]
    items.sort(key=lambda a: a.get("timestamp", ""), reverse=True)
    return response(200, {"count": len(items), "alerts": items})


ROUTES = {
    "POST /shipments": create_shipment,
    "GET /shipments": list_shipments,
    "GET /shipments/{id}": get_shipment,
    "PUT /shipments/{id}": update_shipment,
    "PATCH /shipments/{id}/status": lambda e: update_shipment(e, only_status=True),
    "GET /shipments/{id}/telemetry": get_telemetry,
    "GET /shipments/{id}/latest": get_latest,
    "GET /devices": list_devices,
    "GET /alerts": list_alerts,
}


def lambda_handler(event, context):
    handler = ROUTES.get(event.get("routeKey", ""))
    if not handler:
        return response(404, {"message": "Endpoint no encontrado"})
    try:
        return handler(event)
    except json.JSONDecodeError:
        return response(400, {"message": "JSON inválido"})
    except ValueError as e:
        return response(400, {"message": str(e)})
    except Exception as e:  # error interno controlado, sin datos sensibles
        print(json.dumps({"event": "error", "route": event.get("routeKey"), "type": type(e).__name__}))
        return response(500, {"message": "Error interno"})
