"""
AgroTrack - Lambda get_telemetry (consulta de mediciones de un envío)
Solo lee la tabla de telemetría; nunca escribe.

Rutas (API Gateway HTTP API, payload 2.0):
  GET /shipments/{id}/telemetry     Historial (?from=ISO&to=ISO&limit=N), orden cronológico   200 / 400
  GET /shipments/{id}/latest        Última medición del envío                                 200 / 404
Variables de entorno: TELEMETRY_TABLE, ALLOWED_ORIGIN (opcional).
"""
import json
import os
import re
from datetime import datetime
from decimal import Decimal

import boto3
from boto3.dynamodb.conditions import Key


def env(name):
    """Lee un parámetro de las variables de entorno de la Lambda (sin valores fijos en el código)."""
    value = os.environ.get(name)
    if not value:
        raise RuntimeError(f"Falta la variable de entorno {name}")
    return value


dynamodb = boto3.resource("dynamodb")
TELEMETRY = dynamodb.Table(env("TELEMETRY_TABLE"))
ALLOWED_ORIGIN = os.environ.get("ALLOWED_ORIGIN", "*")


# ----------------------------------------- RESPUESTA HTTP
def response(status_code, body):
    return {
        "statusCode": status_code,
        "headers": cors_headers(),
        "body": json.dumps(body, default=json_serializer),
    }


def cors_headers():
    # API Gateway también aplica CORS; la Lambda devuelve el encabezado para cumplir la guía.
    return {
        "Content-Type": "application/json",
        "Access-Control-Allow-Origin": ALLOWED_ORIGIN,
        "Access-Control-Allow-Headers": "Content-Type, X-Device-Token",
        "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, OPTIONS",
    }


def json_serializer(obj):
    if isinstance(obj, Decimal):
        return int(obj) if obj % 1 == 0 else float(obj)
    raise TypeError(f"Tipo no serializable: {type(obj)}")



def valid_timestamp(value):
    if not isinstance(value, str):
        return False
    try:
        datetime.fromisoformat(value.replace("Z", "+00:00"))
        return True
    except ValueError:
        return False



def path_id(event):
    shipment_id = (event.get("pathParameters") or {}).get("id")
    if not shipment_id or not re.fullmatch(r"[A-Za-z0-9_-]{1,64}", shipment_id):
        return None
    return shipment_id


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


ROUTES = {
    "GET /shipments/{id}/telemetry": get_telemetry,
    "GET /shipments/{id}/latest": get_latest,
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
