import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { CardSkeleton, ErrorState } from '../components/common/Feedback';
import PageHeader from '../components/common/PageHeader';
import StatusBadge from '../components/common/StatusBadge';
import { useToast } from '../components/common/Toast';
import EditShipmentModal from '../components/shipments/EditShipmentModal';
import TrackingPanel from '../components/shipments/TrackingPanel';
import { useShipment } from '../hooks/useShipment';
import { describeError, shipmentsApi } from '../services/api';
import { STATUS_LABELS, fmtDateTime, fmtNumber, limitsOf } from '../services/format';

function Info({ label, children }) {
  return (
    <div>
      <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</dt>
      <dd className="mt-0.5 text-sm text-slate-800">{children || '—'}</dd>
    </div>
  );
}

export default function ShipmentDetail() {
  const { id } = useParams();
  const detail = useShipment(id);
  const notify = useToast();
  const [editing, setEditing] = useState(false);
  const shipment = detail.data?.shipment;
  const lim = limitsOf(shipment);

  // PATCH /shipments/{id}/status
  const save = async (changes) => {
    try {
      const updated = await shipmentsApi.updateStatus(id, changes);
      setEditing(false);
      notify({
        type: 'success',
        title: 'Envío actualizado',
        message: changes.status ? `${id} ahora está ${STATUS_LABELS[updated.status] || updated.status}.` : `Se guardaron los cambios de ${id}.`,
      });
      detail.refresh();
      return null;
    } catch (e) {
      const message = describeError(e);
      notify({ type: 'error', title: 'No se guardaron los cambios', message });
      return message;
    }
  };

  if (detail.error && !shipment) {
    return (
      <>
        <PageHeader title={`Envío ${id}`} actions={<Link to="/envios" className="btn-secondary">← Volver a envíos</Link>} />
        <ErrorState message={detail.error} onRetry={detail.refresh} />
      </>
    );
  }

  return (
    <>
      <nav className="mb-3 text-sm text-slate-500" aria-label="Ruta de navegación">
        <Link to="/envios" className="hover:text-agro-700">Envíos</Link> <span aria-hidden="true">/</span> <span className="text-slate-700">{id}</span>
      </nav>
      <PageHeader
        title={shipment ? `${shipment.shipment_id} · ${shipment.product}` : `Envío ${id}`}
        subtitle={shipment ? `${shipment.origin} → ${shipment.destination}` : 'Cargando…'}
        actions={
          <button type="button" className="btn-primary" disabled={!shipment} onClick={() => setEditing(true)}>
            ✎ Modificar envío
          </button>
        }
      />
      {detail.error && <div className="mb-4"><ErrorState message={detail.error} onRetry={detail.refresh} /></div>}

      <div className="grid gap-6 xl:grid-cols-[1fr_340px]">
        <div className="min-w-0 order-2 xl:order-1">
          <TrackingPanel data={detail.data} loading={detail.loading} />
        </div>

        <aside className="order-1 space-y-4 xl:order-2">
          {!shipment ? (
            <CardSkeleton lines={6} />
          ) : (
            <section className="card p-5">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="font-semibold text-slate-800">Datos del envío</h2>
                <StatusBadge status={shipment.status} />
              </div>
              <dl className="grid grid-cols-2 gap-4 xl:grid-cols-1">
                <Info label="Dispositivo IoT">{shipment.device_id}</Info>
                <Info label="Responsable">{shipment.responsible}</Info>
                <Info label="Salida">{fmtDateTime(shipment.departure_date)}</Info>
                <Info label="Última modificación">{fmtDateTime(shipment.updated_at)}</Info>
                <Info label="Temperatura permitida">{fmtNumber(lim.temp_min_c)} a {fmtNumber(lim.temp_max_c)} °C</Info>
                <Info label="Humedad permitida">{fmtNumber(lim.hum_min_pct, 0)} a {fmtNumber(lim.hum_max_pct, 0)} %</Info>
              </dl>
              <div className="mt-4 border-t border-slate-100 pt-4">
                <Info label="Observaciones del viaje">{shipment.notes || <span className="text-slate-400">Sin observaciones</span>}</Info>
              </div>
              <button type="button" className="btn-secondary mt-4 w-full" onClick={() => setEditing(true)}>Editar estado</button>
            </section>
          )}
        </aside>
      </div>

      <EditShipmentModal open={editing} shipment={shipment} onClose={() => setEditing(false)} onSave={save} />
    </>
  );
}
