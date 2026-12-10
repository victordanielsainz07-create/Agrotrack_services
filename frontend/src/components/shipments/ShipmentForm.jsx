import { useState } from 'react';
import { DEFAULT_LIMITS } from '../../services/format';
import { Spinner } from '../common/Feedback';
import Field from './Field';
import LimitsFields from './LimitsFields';
import { toNumberLimits, validateShipment } from './validation';

export const PRODUCTS = ['Aguacate Hass', 'Limón persa', 'Jitomate', 'Mango Ataulfo', 'Papaya Maradol', 'Plátano', 'Fresa'];

const localNow = () => {
  const d = new Date();
  d.setSeconds(0, 0);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};

const EMPTY = {
  shipment_id: '',
  product: '',
  productOther: '',
  origin: '',
  destination: '',
  device_id: '',
  responsible: '',
  departure_date: localNow(),
  ...Object.fromEntries(Object.entries(DEFAULT_LIMITS).map(([k, v]) => [k, String(v)])),
};

// Formulario de alta de envío con validación de campos obligatorios y tipos de datos
export default function ShipmentForm({ devices, devicesLoading, onSubmit, serverError }) {
  const [values, setValues] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [touched, setTouched] = useState(false);
  const [sending, setSending] = useState(false);

  const set = (key, value) => {
    const next = { ...values, [key]: value };
    setValues(next);
    if (touched) setErrors(validateShipment(next));
  };

  const submit = async (e) => {
    e.preventDefault();
    setTouched(true);
    const found = validateShipment(values);
    setErrors(found);
    if (Object.keys(found).length) {
      document.getElementById(Object.keys(found)[0])?.focus();
      return;
    }
    const payload = {
      shipment_id: values.shipment_id.trim(),
      product: (values.product === 'OTRO' ? values.productOther : values.product).trim(),
      origin: values.origin.trim(),
      destination: values.destination.trim(),
      device_id: values.device_id,
      departure_date: new Date(values.departure_date).toISOString(),
      ...toNumberLimits(values),
      ...(values.responsible.trim() ? { responsible: values.responsible.trim() } : {}),
    };
    setSending(true);
    const fieldError = await onSubmit(payload);
    setSending(false);
    if (fieldError) setErrors((prev) => ({ ...prev, ...fieldError }));
  };

  const text = (key, label, placeholder, extra = {}) => (
    <Field id={key} label={label} error={errors[key]} required={!extra.optional} hint={extra.hint}>
      <input
        id={key}
        className={`input ${errors[key] ? 'input-error' : ''}`}
        value={values[key]}
        placeholder={placeholder}
        maxLength={extra.maxLength || 80}
        aria-invalid={!!errors[key]}
        aria-describedby={errors[key] ? `${key}-error` : undefined}
        onChange={(e) => set(key, e.target.value)}
      />
    </Field>
  );

  const errorCount = Object.keys(errors).length;

  return (
    <form noValidate onSubmit={submit} className="space-y-6">
      {touched && errorCount > 0 && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800" role="alert">
          Revisa {errorCount === 1 ? 'el campo marcado' : `los ${errorCount} campos marcados`} antes de registrar el envío.
        </div>
      )}
      {serverError && <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800" role="alert">{serverError}</div>}

      <section className="card p-5">
        <h2 className="mb-4 font-semibold text-slate-800">Datos del envío</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          {text('shipment_id', 'Identificador de envío (shipment_id)', 'ENV-2026-003', { hint: 'Letras, números y guiones. Debe ser único.', maxLength: 64 })}

          <Field id="product" label="Producto agrícola" error={errors.product} required>
            <select id="product" className={`input ${errors.product ? 'input-error' : ''}`} value={values.product} aria-invalid={!!errors.product} onChange={(e) => set('product', e.target.value)}>
              <option value="">Selecciona un producto…</option>
              {PRODUCTS.map((p) => <option key={p} value={p}>{p}</option>)}
              <option value="OTRO">Otro (escribir)</option>
            </select>
          </Field>
          {values.product === 'OTRO' && (
            <div className="sm:col-span-2">{text('productOther', 'Nombre del producto', 'Ej. Chile jalapeño')}</div>
          )}

          {text('origin', 'Origen (ciudad o almacén)', 'Cihuatlán, Jal.')}
          {text('destination', 'Destino (ciudad o almacén)', 'Guadalajara, Jal.')}

          <Field id="device_id" label="Dispositivo IoT asignado (device_id)" error={errors.device_id} required
            hint={devicesLoading ? 'Cargando dispositivos registrados…' : 'Nodos ESP32 registrados en DynamoDB.'}>
            <select id="device_id" className={`input ${errors.device_id ? 'input-error' : ''}`} value={values.device_id} disabled={devicesLoading} aria-invalid={!!errors.device_id} onChange={(e) => set('device_id', e.target.value)}>
              <option value="">{devicesLoading ? 'Cargando…' : 'Selecciona un ESP32…'}</option>
              {(devices || []).map((d) => (
                <option key={d.device_id} value={d.device_id}>{d.device_id}{d.owner ? ` · ${d.owner}` : ''}</option>
              ))}
            </select>
          </Field>

          <Field id="departure_date" label="Fecha y hora de salida" error={errors.departure_date} required>
            <input id="departure_date" type="datetime-local" className={`input ${errors.departure_date ? 'input-error' : ''}`} value={values.departure_date} onChange={(e) => set('departure_date', e.target.value)} />
          </Field>

          <div className="sm:col-span-2">{text('responsible', 'Responsable', 'Nombre de quien da seguimiento', { optional: true, hint: 'Opcional.' })}</div>
        </div>
      </section>

      <section className="card p-5">
        <h2 className="font-semibold text-slate-800">Rangos de tolerancia</h2>
        <p className="mb-4 mt-1 text-sm text-slate-500">
          Si 3 lecturas seguidas salen de estos rangos se genera una incidencia. Los valores por defecto son de demostración;
          ajústalos según la ficha técnica del producto.
        </p>
        <LimitsFields values={values} errors={errors} onChange={set} />
      </section>

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button type="button" className="btn-secondary" onClick={() => { setValues({ ...EMPTY, departure_date: localNow() }); setErrors({}); setTouched(false); }} disabled={sending}>
          Limpiar formulario
        </button>
        <button type="submit" className="btn-primary" disabled={sending}>
          {sending ? <Spinner label="Registrando…" className="text-white" /> : 'Registrar envío'}
        </button>
      </div>
    </form>
  );
}
