import { shipmentsApi } from '../services/api';
import { usePolling } from './usePolling';

export const POLL_MS = 30000; // actualización de la última posición cada 30 s

// Datos de un envío: detalle, última lectura e historial de mediciones (para mapa y gráficas)
export function useShipment(shipmentId) {
  return usePolling(
    async () => {
      if (!shipmentId) return null;
      const [shipment, latest, telemetry] = await Promise.all([
        shipmentsApi.get(shipmentId),
        shipmentsApi.latest(shipmentId),
        shipmentsApi.telemetry(shipmentId, { limit: 300 }),
      ]);
      return { shipment, latest, telemetry };
    },
    POLL_MS,
    [shipmentId],
  );
}
