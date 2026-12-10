import { useEffect, useState } from 'react';
import { EDITABLE_STATUSES, STATUS_LABELS, limitsOf } from '../../services/format';
import { Spinner } from '../common/Feedback';
import Modal from '../common/Modal';
import Field from './Field';
import LimitsFields from './LimitsFields';
import { toNumberLimits, validateLimits } from './validation';

const STATUS_HELP = {
  EN_TRANSITO: 'El vehículo va en camino; se reciben mediciones.',
  EN_REVISION: 'Se detuvo para revisar la carga o el equipo; se siguen recibiendo mediciones.',
  ENTREGADO: 'El envío llegó a destino; el nodo deja de registrar mediciones.',
  CANCELADO: 'El envío se canceló; no se aceptan más mediciones.',
};

// Modal de modificación: estado operativo, límites y observaciones del viaje
export default function EditShipmentModal({ open, shipment, onClose, onSave }) {
  const [values, setValues] = useState(null);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [serverError, setServerError] = useState('');

  useEffect(() => {
    if (open && shipment) {
      const lim = limitsOf(shipment);
      setValues({
        status: EDITABLE_STATUSES.includes(shipment.status) ? shipment.status : 'EN_TRANSITO',
        notes: shipment.notes || '',
        ...Object.fromEntries(Object.entries(lim).map(([k, v]) => [k, String(v)])),
      });
      setErrors({});
      setServerError('');
    }
  }, [open, shipment]);

  if (!values) return null;
  const set = (key, value) => setValues((v) => ({ ...v, [key]: value }));

  const save = async () => {
    const found = validateLimits(values, {});
    if (values.notes.length > 500) found.notes = 'Máximo 500 caracteres.';
    setErrors(found);
    if (Object.keys(found).length) return;
    // Solo se envían los campos que cambiaron
    const before = limitsOf(shipment);
    const limits = toNumberLimits(values);
    const changes = {};
    if (values.status !== shipment.status) changes.status = values.status;
    if (values.notes.trim() !== (shipment.notes || '')) changes.notes = values.notes.trim();
    for (const [k, v] of Object.entries(limits)) if (v !== before[k]) changes[k] = v;
    if (Object.keys(changes).length === 0) {
      setServerError('No hay cambios que guardar.');
      return;
    }
    setSaving(true);
    setServerError('');
    const error = await onSave(changes);
    setSaving(false);
    if (error) setServerError(error);
  };

  return (
    <Modal
      open={open}
      title={`Modificar envío ${shipment?.shipment_id || ''}`}
      onClose={saving ? () => {} : onClose}
      footer={
        <>
          <button type="button" className="btn-secondary" onClick={onClose} disabled={saving}>Cancelar</button>
          <button type="button" className="btn-primary" onClick={save} disabled={saving}>
            {saving ? <Spinner label="Guardando…" className="text-white" /> : 'Guardar cambios'}
          </button>
        </>
      }
    >
      <div className="space-y-5">
        {serverError && <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800" role="alert">{serverError}</div>}

        <Field id="status" label="Estado del envío" hint={STATUS_HELP[values.status]} required>
          <select id="status" className="input" value={values.status} onChange={(e) => set('status', e.target.value)}>
            {EDITABLE_STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABELS[s]} ({s})</option>)}
          </select>
        </Field>

        <div>
          <p className="label">Límites de tolerancia</p>
          <LimitsFields values={values} errors={errors} onChange={set} />
        </div>

        <Field id="notes" label="Observaciones del viaje" error={errors.notes} hint={`${values.notes.length}/500 caracteres`}>
          <textarea id="notes" rows={3} maxLength={500} className={`input ${errors.notes ? 'input-error' : ''}`} value={values.notes}
            placeholder="Ej. Revisión de la caja refrigerada en caseta de Colima" onChange={(e) => set('notes', e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}
