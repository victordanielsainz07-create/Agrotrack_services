import { useEffect } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { EmptyState, ErrorState } from '../components/common/Feedback';
import PageHeader from '../components/common/PageHeader';
import StatusBadge from '../components/common/StatusBadge';
import ShipmentSelector from '../components/shipments/ShipmentSelector';
import TrackingPanel from '../components/shipments/TrackingPanel';
import { usePolling } from '../hooks/usePolling';
import { useShipment } from '../hooks/useShipment';
import { shipmentsApi } from '../services/api';
import { ACTIVE_STATUSES } from '../services/format';

export default function Shipments() {
  const [params, setParams] = useSearchParams();
  const list = usePolling(shipmentsApi.list, 60000);
  const selectedId = params.get('id');

  // Si no hay envío elegido se selecciona el primero activo
  useEffect(() => {
    if (!selectedId && list.data?.length) {
      const first = list.data.find((s) => ACTIVE_STATUSES.includes(s.status)) || list.data[0];
      setParams({ id: first.shipment_id }, { replace: true });
    }
  }, [selectedId, list.data, setParams]);

  const detail = useShipment(selectedId);
  const shipment = detail.data?.shipment;

  return (
    <>
      <PageHeader
        title="Envíos y rastreo geográfico"
        subtitle={detail.updatedAt ? `Posición actualizada cada 30 s · última consulta ${detail.updatedAt.toLocaleTimeString('es-MX')}` : 'Selecciona un envío para ver su recorrido'}
        actions={<Link to="/envios/nuevo" className="btn-secondary">+ Registrar envío</Link>}
      />
      {list.error && <div className="mb-4"><ErrorState message={list.error} onRetry={list.refresh} /></div>}

      <div className="grid gap-6 lg:grid-cols-[320px_1fr]">
        <ShipmentSelector shipments={list.data} loading={list.loading} selectedId={selectedId} onSelect={(id) => setParams({ id })} />

        <div className="min-w-0 space-y-4">
          {!list.loading && list.data?.length === 0 && (
            <EmptyState title="No hay envíos registrados"><Link className="text-agro-700 underline" to="/envios/nuevo">Registra un envío</Link> para comenzar el rastreo.</EmptyState>
          )}
          {detail.error && <ErrorState message={detail.error} onRetry={detail.refresh} />}
          {shipment && (
            <div className="card flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-lg font-bold text-slate-800">{shipment.shipment_id} · {shipment.product}</h2>
                  <StatusBadge status={shipment.status} />
                </div>
                <p className="text-sm text-slate-500">{shipment.origin} → {shipment.destination} · {shipment.device_id}</p>
              </div>
              <Link to={`/envios/${encodeURIComponent(shipment.shipment_id)}`} className="btn-primary">Ver detalle y modificar</Link>
            </div>
          )}
          {selectedId && !detail.error && <TrackingPanel data={detail.data} loading={detail.loading} />}
        </div>
      </div>
    </>
  );
}
