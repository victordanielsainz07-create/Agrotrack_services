export const STATUS_LABELS = {
  EN_TRANSITO: 'En tránsito',
  EN_REVISION: 'En revisión',
  ENTREGADO: 'Entregado',
  CANCELADO: 'Cancelado',
  PENDIENTE: 'Pendiente',
};
export const EDITABLE_STATUSES = ['EN_TRANSITO', 'EN_REVISION', 'ENTREGADO', 'CANCELADO'];
export const ACTIVE_STATUSES = ['EN_TRANSITO', 'EN_REVISION', 'PENDIENTE'];

export const DEFAULT_LIMITS = { temp_min_c: 5, temp_max_c: 32, hum_min_pct: 40, hum_max_pct: 95 };
export const limitsOf = (s) => ({ ...DEFAULT_LIMITS, ...Object.fromEntries(Object.keys(DEFAULT_LIMITS).filter((k) => s?.[k] != null).map((k) => [k, Number(s[k])])) });

export const fmtNumber = (v, digits = 1) => (v == null || Number.isNaN(Number(v)) ? '—' : Number(v).toFixed(digits));
export const fmtDateTime = (iso) =>
  iso ? new Date(iso).toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'medium' }) : '—';
export const fmtTime = (iso) => (iso ? new Date(iso).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' }) : '');

export function timeAgo(iso) {
  if (!iso) return 'sin datos';
  const s = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 60) return `hace ${s} s`;
  if (s < 3600) return `hace ${Math.round(s / 60)} min`;
  if (s < 86400) return `hace ${Math.round(s / 3600)} h`;
  return `hace ${Math.round(s / 86400)} d`;
}

// Un dispositivo se considera conectado si reportó en los últimos 5 minutos
export const CONNECTED_WINDOW_MS = 5 * 60 * 1000;
export const isConnected = (lastSeen) => !!lastSeen && Date.now() - new Date(lastSeen).getTime() < CONNECTED_WINDOW_MS;

export const ALERT_LABELS = {
  TEMPERATURA_ALTA: 'Temperatura alta',
  TEMPERATURA_BAJA: 'Temperatura baja',
  HUMEDAD_ALTA: 'Humedad alta',
  HUMEDAD_BAJA: 'Humedad baja',
};
