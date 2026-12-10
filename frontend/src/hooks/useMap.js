import { useMemo } from 'react';

// Prepara los datos del mapa a partir del historial: coordenadas válidas (polilínea)
// y la última posición conocida con GPS válido (marcador).
export function useMap(telemetry, latest) {
  return useMemo(() => {
    const valid = (telemetry || []).filter(
      (r) => r.gps_valid !== false && Number.isFinite(Number(r.latitude)) && Number.isFinite(Number(r.longitude)),
    );
    const path = valid.map((r) => [Number(r.latitude), Number(r.longitude)]);
    const lastFix = valid.length ? valid[valid.length - 1] : null;
    const gpsPct = telemetry?.length ? Math.round((valid.length / telemetry.length) * 100) : null;
    return {
      path,
      position: lastFix ? [Number(lastFix.latitude), Number(lastFix.longitude)] : null,
      lastFix,
      // la lectura más reciente puede no traer GPS: se informa para no confundir al usuario
      latestWithoutFix: !!latest && latest.gps_valid === false,
      gpsPct,
    };
  }, [telemetry, latest]);
}
