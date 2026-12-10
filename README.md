# AgroTrack — Monitoreo de envíos agrícolas (ESP32 simulado + AWS)

Equipo: **Victor Daniel Sainz Preciado** (nodo `AGT-ESP32-001`, envío `ENV-2026-001`) y **Jacob Reynoso** (nodo `AGT-ESP32-002`, envío `ENV-2026-002`).
Tecnológico Superior de Jalisco, campus La Huerta.

Por indicación del docente, el ESP32 no es físico: los nodos se simulan en el frontend (página **Simulador de nodos**) y con `infra/simular_nodos.py`. Ambos usan el mismo contrato que el firmware: JSON por HTTPS con el encabezado `X-Device-Token`.

![Arquitectura](docs/arquitectura.png)

## Estructura

| Carpeta | Contenido |
|---|---|
| `firmware/` | Sketch Arduino de cada integrante (`MODO_SIMULADO 1` = sin sensores, `0` = SHT31 + NEO-6M reales) |
| `backend/lambda_ingest/` | Lambda `POST /telemetry`: valida token, JSON y rangos, guarda la medición y genera alertas |
| `backend/lambda_api/` | Lambda de consulta: envíos, historial, última medición, dispositivos e incidencias (basada en la Lambda del equipo, corregida) |
| `frontend/` | React 18 + Vite + Tailwind CSS + React-Leaflet + Axios: inicio con KPIs, envíos y rastreo en mapa, registro, modificación de envíos (modal + Toast) y simulador de nodos |
| `infra/` | `deploy.sh` (despliegue y limpieza con AWS CLI), datos semilla y simulador por consola |

## Despliegue (AWS CloudShell, us-east-1)

```bash
cd ~/agrotrack
source infra/deploy.sh
# tokens: genera ~/.agrotrack_tok_001 y _002 (chmod 600) y guarda solo su hash en devices.json
# web: compila el frontend con VITE_API_URL=$API_URL y lo sube a S3 + CloudFront (OAC)
tokens && tablas && roles && lambdas && api && web && semilla && pruebas && info
publicar     # después de cambiar el frontend: recompila, sube e invalida CloudFront
python3 infra/simular_nodos.py "$API_URL" 6      # mediciones de los dos nodos
```

No agregues `| tail` después de una función: se ejecutaría en un subshell y perdería las variables. Ejecuta la cadena una sola vez: si se repite, se crean una API y una distribución duplicadas.

## Tablas de DynamoDB

| Tabla | Partición | Ordenación |
|---|---|---|
| AgroTrack-Devices | device_id | — |
| AgroTrack-Shipments | shipment_id | — |
| AgroTrack-Telemetry | shipment_id | timestamp |
| AgroTrack-Alerts | shipment_id | alert_ts |

## Endpoints

`POST /telemetry` · `POST /shipments` · `GET /shipments` · `GET|PUT /shipments/{id}` · `PATCH /shipments/{id}/status` · `GET /shipments/{id}/telemetry` · `GET /shipments/{id}/latest` · `GET /devices` · `GET /alerts`

Respuestas de la ingesta: 201 guardada, 200 duplicada (reintento), 400 JSON o rangos inválidos, 401 sin token, 403 token incorrecto, 409 conflicto (envío entregado o timestamp repetido).

## Desarrollo local del frontend

```bash
cd frontend
cp .env.example .env      # VITE_API_URL=https://<api-id>.execute-api.us-east-1.amazonaws.com/prod
npm install && npm run dev
```

## Eliminar todo

```bash
cd ~/agrotrack && source infra/deploy.sh && limpiar
```
