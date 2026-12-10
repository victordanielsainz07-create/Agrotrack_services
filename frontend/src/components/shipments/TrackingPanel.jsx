import { useMap as useRouteMap } from '../../hooks/useMap';
import { limitsOf } from '../../services/format';
import { Skeleton } from '../common/Feedback';
import LiveMetrics from '../map/LiveMetrics';
import TelemetryChart from '../map/TelemetryChart';
import VehicleMap from '../map/VehicleMap';

// Bloque reutilizable de rastreo: métricas en tiempo real, mapa Leaflet y gráficas
export default function TrackingPanel({ data, loading, mapHeight = 450 }) {
  const map = useRouteMap(data?.telemetry, data?.latest);
  if (loading || !data) {
    return (
      <div className="space-y-4" aria-busy="true">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-24" />)}</div>
        <Skeleton className="h-[450px]" />
        <Skeleton className="h-64" />
      </div>
    );
  }
  const { shipment, latest, telemetry } = data;
  return (
    <div className="space-y-4">
      <LiveMetrics latest={latest} lastFix={map.lastFix} shipment={shipment} />

      <section className="card p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold text-slate-800">Ubicación y recorrido</h2>
          <span className="text-xs text-slate-500">
            {map.path.length} posiciones GPS válidas{map.gpsPct != null ? ` (${map.gpsPct} % de las lecturas)` : ''}
          </span>
        </div>
        <VehicleMap shipmentId={shipment.shipment_id} latestTelemetry={latest} lastFix={map.lastFix} path={map.path} height={mapHeight} />
        {map.latestWithoutFix && <p className="mt-2 text-xs text-amber-700">La lectura más reciente llegó sin señal GPS; el marcador muestra la última posición válida.</p>}
      </section>

      <section className="card p-4">
        <h2 className="mb-3 font-semibold text-slate-800">Temperatura y humedad</h2>
        <TelemetryChart telemetry={telemetry} limits={limitsOf(shipment)} />
      </section>
    </div>
  );
}
