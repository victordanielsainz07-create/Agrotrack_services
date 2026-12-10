// Reglas de validación compartidas por el formulario de alta y el de modificación
export const ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

export function validateLimits(v, errors = {}) {
  const num = (x) => x !== '' && x !== null && x !== undefined && Number.isFinite(Number(x));
  const checks = [
    ['temp_min_c', -40, 125, 'Temperatura mínima'],
    ['temp_max_c', -40, 125, 'Temperatura máxima'],
    ['hum_min_pct', 0, 100, 'Humedad mínima'],
    ['hum_max_pct', 0, 100, 'Humedad máxima'],
  ];
  for (const [key, lo, hi, label] of checks) {
    if (!num(v[key])) errors[key] = `${label}: escribe un número.`;
    else if (Number(v[key]) < lo || Number(v[key]) > hi) errors[key] = `${label}: debe estar entre ${lo} y ${hi}.`;
  }
  if (!errors.temp_min_c && !errors.temp_max_c && Number(v.temp_min_c) >= Number(v.temp_max_c)) {
    errors.temp_max_c = 'La temperatura máxima debe ser mayor que la mínima.';
  }
  if (!errors.hum_min_pct && !errors.hum_max_pct && Number(v.hum_min_pct) >= Number(v.hum_max_pct)) {
    errors.hum_max_pct = 'La humedad máxima debe ser mayor que la mínima.';
  }
  return errors;
}

export function validateShipment(v) {
  const errors = {};
  if (!v.shipment_id.trim()) errors.shipment_id = 'El identificador es obligatorio.';
  else if (!ID_PATTERN.test(v.shipment_id.trim())) errors.shipment_id = 'Usa solo letras, números, guion o guion bajo (ej. ENV-2026-003).';
  const product = v.product === 'OTRO' ? v.productOther : v.product;
  if (!product?.trim()) errors.product = 'Indica el producto agrícola.';
  if (v.origin.trim().length < 3) errors.origin = 'Indica el origen (mínimo 3 caracteres).';
  if (v.destination.trim().length < 3) errors.destination = 'Indica el destino (mínimo 3 caracteres).';
  if (!errors.origin && !errors.destination && v.origin.trim().toLowerCase() === v.destination.trim().toLowerCase()) {
    errors.destination = 'El destino debe ser distinto del origen.';
  }
  if (!v.device_id) errors.device_id = 'Selecciona el dispositivo IoT asignado.';
  if (!v.departure_date || Number.isNaN(new Date(v.departure_date).getTime())) errors.departure_date = 'Indica la fecha y hora de salida.';
  return validateLimits(v, errors);
}

export const toNumberLimits = (v) => ({
  temp_min_c: Number(v.temp_min_c),
  temp_max_c: Number(v.temp_max_c),
  hum_min_pct: Number(v.hum_min_pct),
  hum_max_pct: Number(v.hum_max_pct),
});
