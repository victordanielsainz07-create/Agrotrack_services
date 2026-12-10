# AgroTrack IoT AWS — Monitoreo de envíos agrícolas

Sistema IoT para el **rastreo y monitoreo de la cadena de frío de productos agrícolas en transporte**. Un nodo **ESP32** con sensor de temperatura y humedad (SHT31) y GPS (NEO-6M) envía cada 60 s una medición en JSON por HTTPS a **AWS API Gateway**. Tres funciones **AWS Lambda** (Python) validan y guardan los datos en **Amazon DynamoDB**. Un frontend en **React + Leaflet** muestra los envíos en el mapa, el historial de lecturas y las incidencias.

![ESP32](https://img.shields.io/badge/ESP32-Arduino%20%7C%20PlatformIO-E7352C?logo=espressif&logoColor=white)
![C++](https://img.shields.io/badge/C++-firmware-00599C?logo=cplusplus&logoColor=white)
![Python](https://img.shields.io/badge/Python-3.12-3776AB?logo=python&logoColor=white)
![AWS Lambda](https://img.shields.io/badge/AWS-Lambda-FF9900?logo=awslambda&logoColor=white)
![API Gateway](https://img.shields.io/badge/AWS-API%20Gateway-FF4F8B?logo=amazonapigateway&logoColor=white)
![DynamoDB](https://img.shields.io/badge/AWS-DynamoDB-4053D6?logo=amazondynamodb&logoColor=white)
![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=black)
![Vite](https://img.shields.io/badge/Vite-5-646CFF?logo=vite&logoColor=white)
![Leaflet](https://img.shields.io/badge/Leaflet-mapas-199900?logo=leaflet&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind%20CSS-3-06B6D4?logo=tailwindcss&logoColor=white)
![License](https://img.shields.io/badge/licencia-MIT-green)

## Arquitectura

![Arquitectura de AgroTrack](docs/arquitectura.png)

```
ESP32 (SHT31 + NEO-6M)
   │  HTTPS POST /telemetry · JSON · X-Device-Token · cada 60 s
   ▼
AWS API Gateway (HTTP API, stage prod, CORS + throttling)
   ├──► Lambda ingest_telemetry ──► DynamoDB (Telemetry, Alerts, Devices)
   ├──► Lambda get_shipments    ──► DynamoDB (Shipments, Devices, Alerts)
   └──► Lambda get_telemetry    ──► DynamoDB (Telemetry, solo lectura)
   ▲
   │  Axios (src/services/api.js) · polling cada 30 s
Frontend React + Vite + Leaflet (S3 privado + CloudFront)
```

| Tabla DynamoDB | Clave de partición | Clave de ordenación |
|---|---|---|
| AgroTrack-Devices | `device_id` | — |
| AgroTrack-Shipments | `shipment_id` | — |
| AgroTrack-Telemetry | `shipment_id` | `timestamp` |
| AgroTrack-Alerts | `shipment_id` | `alert_ts` |

## Estructura del repositorio

```
agrotrack-iot-aws/
├── .gitignore
├── LICENSE
├── README.md
├── backend/
│   ├── lambdas/
│   │   ├── ingest_telemetry/   # POST /telemetry: valida token, JSON y rangos; guarda y genera alertas
│   │   │   ├── lambda_function.py
│   │   │   └── requirements.txt
│   │   ├── get_shipments/      # envíos (alta, consulta, PUT, PATCH de estado), dispositivos e incidencias
│   │   │   ├── lambda_function.py
│   │   │   └── requirements.txt
│   │   └── get_telemetry/      # historial y última medición de un envío
│   │       ├── lambda_function.py
│   │       └── requirements.txt
│   ├── docs/
│   │   └── openapi-spec.json   # contrato OpenAPI 3 de los 10 endpoints
│   └── infra/                  # deploy.sh (AWS CLI), datos semilla y simulador de nodos por consola
├── frontend/
│   ├── .env.example
│   ├── index.html
│   ├── package.json
│   ├── vite.config.js
│   ├── public/
│   └── src/
│       ├── components/         # Layout, mapa, gráficas, modal, Toast, tablas
│       ├── hooks/              # usePolling, useShipment, useMap
│       ├── pages/              # Inicio, Envíos, Registro, Detalle, Simulador
│       ├── router/
│       ├── services/           # api.js: única capa que habla con API Gateway
│       ├── App.jsx
│       └── main.jsx
├── firmware/
│   ├── include/
│   │   ├── config.h.example          # plantilla del nodo AGT-ESP32-001
│   │   └── config.nodo002.h.example  # plantilla del nodo AGT-ESP32-002
│   ├── src/main.cpp
│   └── platformio.ini
└── docs/
    ├── arquitectura.png
    └── img/                     # capturas de evidencia
```

## Endpoints

| Método | Ruta | Lambda | Descripción |
|---|---|---|---|
| POST | `/telemetry` | ingest_telemetry | Medición del nodo (requiere `X-Device-Token`) |
| POST | `/shipments` | get_shipments | Registrar envío |
| GET | `/shipments` | get_shipments | Listar envíos |
| GET | `/shipments/{id}` | get_shipments | Detalle del envío |
| PUT | `/shipments/{id}` | get_shipments | Actualizar datos del envío |
| PATCH | `/shipments/{id}/status` | get_shipments | Estado, límites de temperatura/humedad y observaciones |
| GET | `/shipments/{id}/telemetry` | get_telemetry | Historial (`?from`, `?to`, `?limit`) |
| GET | `/shipments/{id}/latest` | get_telemetry | Última medición |
| GET | `/devices` | get_shipments | Dispositivos (sin el hash del token) |
| GET | `/alerts` | get_shipments | Incidencias (`?status=ABIERTA`) |

Todas las respuestas incluyen `Content-Type: application/json` y `Access-Control-Allow-Origin`. Códigos usados: **200** consulta o duplicado, **201** creado, **400** datos inválidos, **401** falta el token, **403** token incorrecto, **404** no existe, **409** conflicto, **413** mensaje grande y **500** error interno. El contrato completo está en [`backend/docs/openapi-spec.json`](backend/docs/openapi-spec.json) (se puede abrir en [editor.swagger.io](https://editor.swagger.io)).

Ejemplo de mensaje del ESP32:

```json
{
  "device_id": "AGT-ESP32-001",
  "shipment_id": "ENV-2026-001",
  "message_id": "AGT-ESP32-001-2026-11-20T18:00:00Z-42",
  "timestamp": "2026-11-20T18:00:00Z",
  "temperature_c": 24.6,
  "humidity_pct": 67.8,
  "gps_valid": true,
  "latitude": 19.6066,
  "longitude": -104.4313,
  "speed_kmh": 62.5
}
```

## Instalación y ejecución

### Requisitos

- Cuenta de AWS (todo cabe en la capa gratuita) y AWS CloudShell o AWS CLI v2 en `us-east-1`.
- Node.js 18 o superior.
- Python 3.12.
- VS Code + PlatformIO (o PlatformIO Core: `pip install platformio`).

### 1. Backend en AWS

Desde AWS CloudShell, con el repositorio clonado:

```bash
git clone https://github.com/victordanielsainz07-create/Agrotrack_services.git agrotrack
cd agrotrack
source backend/infra/deploy.sh
tokens && tablas && roles && lambdas && api && web && semilla && pruebas && info
```

| Función | Qué hace |
|---|---|
| `tokens` | Genera un token por nodo en `~/.agrotrack_tok_00X` (permiso 600). En DynamoDB solo se guarda su hash SHA-256. |
| `tablas` | Crea las 4 tablas DynamoDB en modo bajo demanda. |
| `roles` | Un rol IAM por Lambda con mínimo privilegio (cada uno solo accede a sus tablas). |
| `lambdas` | Crea `agrotrack-ingest`, `agrotrack-api` y `agrotrack-telemetry`. Los nombres de las tablas van en variables de entorno. |
| `api` | HTTP API, integraciones, 10 rutas y stage `prod` con throttling. |
| `web` | Compila el frontend con `VITE_API_GATEWAY_URL` y lo publica en S3 + CloudFront (OAC). |
| `semilla` / `pruebas` / `info` | Datos de ejemplo, pruebas con `curl` y resumen de URLs. |
| `limpiar` | Elimina todos los recursos. |

Ejecuta la cadena **una sola vez**: si se repite, se crean una API y una distribución duplicadas. No agregues `| tail` después de una función, porque correría en un subshell y perdería las variables.

Para probar sin hardware: `python3 backend/infra/simular_nodos.py "$API_URL" 6`.

### 2. Frontend

```bash
cd frontend
cp .env.example .env        # escribe la URL de tu API en VITE_API_GATEWAY_URL
npm install
npm run dev                 # http://localhost:5173
npm run build               # genera dist/ para S3 + CloudFront
```

### 3. Firmware (ESP32)

```bash
cd firmware
cp include/config.h.example include/config.h     # nodo 002: copia config.nodo002.h.example
# edita include/config.h: Wi-Fi, URL de la API, token del dispositivo y MODO_SIMULADO
pio run                     # compilar
pio run -t upload           # cargar al ESP32
pio device monitor          # monitor serie a 115200 baudios
```

El firmware:

- Reconecta el Wi-Fi si se pierde la señal.
- Sincroniza la hora por NTP.
- Valida el fix del GPS: si no hay posición válida, envía `gps_valid: false` y no manda coordenadas.
- Envía por HTTPS (certificado Amazon Root CA 1) cada 60 s.
- Si no hay red, guarda hasta 20 mediciones en una cola y las reenvía al reconectar.

Con `MODO_SIMULADO 1` funciona sin sensores, generando lecturas y recorriendo una ruta; con `0` usa el SHT31 (I²C) y el NEO-6M (UART2) reales.

## Archivos de entorno y secretos

Ninguna contraseña, token ni credencial de AWS está en el repositorio.

| Archivo | ¿Se sube? | Contenido |
|---|---|---|
| `frontend/.env.example` | Sí | Plantilla con `VITE_API_GATEWAY_URL` |
| `frontend/.env`, `.env.production` | No (`.gitignore`) | URL real de la API |
| `firmware/include/config.h.example` | Sí | Plantilla del nodo con valores de ejemplo |
| `firmware/include/config.h` | No (`.gitignore`) | SSID, contraseña Wi-Fi, URL de la API y token del dispositivo |
| `~/.agrotrack_tok_00X` (CloudShell) | No | Token de cada nodo, fuera del repositorio |
| Variables de entorno de cada Lambda | — | `SHIPMENTS_TABLE`, `TELEMETRY_TABLE`, `DEVICES_TABLE`, `ALERTS_TABLE`, `ALLOWED_ORIGIN` |

Las Lambdas usan el rol IAM de ejecución; no contienen claves de acceso.

## Evidencias visuales

| Panel general | Envíos y rastreo en el mapa |
|---|---|
| ![Inicio](docs/img/inicio.jpg) | ![Mapa de envíos](docs/img/envios-mapa.jpg) |

| Ubicación del envío (Leaflet) | Monitoreo de temperatura y humedad |
|---|---|
| ![Popup del mapa](docs/img/mapa-popup.jpg) | ![Gráfica](docs/img/monitoreo-grafica.jpg) |

| Detalle del envío | Modificar envío (estado y límites) |
|---|---|
| ![Detalle](docs/img/detalle-envio.jpg) | ![Modal](docs/img/modificar-envio.jpg) |

**Incidencias abiertas** (alerta generada tras 3 lecturas seguidas fuera de rango):

![Incidencias](docs/img/incidencias.jpg)

| Simulador de nodos ESP32 | Vista móvil |
|---|---|
| ![Simulador](docs/img/simulador-nodos.jpg) | ![Móvil](docs/img/movil-envios.jpg) |

## Créditos

- **Autor:** Victor Daniel Sainz Preciado — backend, frontend, firmware y despliegue en AWS (nodo `AGT-ESP32-001`).
- **Equipo:** Jacob Reynoso — nodo `AGT-ESP32-002` (envío `ENV-2026-002`).
- **Institución:** Tecnológico Superior de Jalisco (TecMM), campus La Huerta.
- **Licencia:** [MIT](LICENSE).
