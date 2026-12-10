// Capa de servicios: configuración de Axios y llamadas a los endpoints de AWS API Gateway.
// La URL base viene de la variable de entorno VITE_API_GATEWAY_URL (archivo .env).
// No se incluyen credenciales de AWS en el front-end.
import axios from 'axios';

export const API_URL = (import.meta.env.VITE_API_GATEWAY_URL || '').replace(/\/$/, '');

const http = axios.create({
  baseURL: API_URL,
  timeout: 15000,
  headers: { 'Content-Type': 'application/json' },
});

// Convierte cualquier error de red o HTTP 4xx/5xx en un mensaje claro para el usuario
export function describeError(error) {
  if (!API_URL) return 'La aplicación no tiene configurada la URL de la API (VITE_API_GATEWAY_URL).';
  if (error?.code === 'ECONNABORTED') return 'La API tardó demasiado en responder. Intenta de nuevo.';
  if (!error?.response) return 'No hay conexión con la API. Revisa tu conexión a internet.';
  const { status, data } = error.response;
  const detail = data?.message ? `: ${data.message}` : '';
  if (status === 400) return `Datos inválidos${detail}`;
  if (status === 404) return `No encontrado${detail}`;
  if (status === 409) return `Conflicto${detail}`;
  if (status === 429) return 'Demasiadas solicitudes; espera unos segundos.';
  if (status >= 500) return `Error del servidor (${status}). Intenta más tarde.`;
  return `Error ${status}${detail}`;
}

const id = (value) => encodeURIComponent(value);

export const shipmentsApi = {
  // GET /shipments
  list: () => http.get('/shipments').then((r) => r.data.shipments ?? []),
  // POST /shipments
  create: (shipment) => http.post('/shipments', shipment).then((r) => r.data.shipment),
  // GET /shipments/{id}
  get: (shipmentId) => http.get(`/shipments/${id(shipmentId)}`).then((r) => r.data.shipment),
  // GET /shipments/{id}/latest
  // Si el envío aún no tiene mediciones la API responde 404: se interpreta como "sin datos"
  latest: (shipmentId) =>
    http
      .get(`/shipments/${id(shipmentId)}/latest`)
      .then((r) => r.data.latest ?? null)
      .catch((e) => {
        if (e.response?.status === 404) return null;
        throw e;
      }),
  // GET /shipments/{id}/telemetry
  telemetry: (shipmentId, params = {}) =>
    http.get(`/shipments/${id(shipmentId)}/telemetry`, { params }).then((r) => r.data.telemetry ?? []),
  // PATCH /shipments/{id}/status
  updateStatus: (shipmentId, changes) =>
    http.patch(`/shipments/${id(shipmentId)}/status`, changes).then((r) => r.data.shipment),
};

export const devicesApi = {
  list: () => http.get('/devices').then((r) => r.data.devices ?? []),
};

export const alertsApi = {
  list: (status) => http.get('/alerts', { params: status ? { status } : {} }).then((r) => r.data.alerts ?? []),
};

// Ingesta de telemetría: la usa el simulador de nodos ESP32 (token del dispositivo en el encabezado)
export const telemetryApi = {
  post: (payload, deviceToken) =>
    http.post('/telemetry', payload, { headers: { 'X-Device-Token': deviceToken } }),
};
