import { useEffect, useRef } from 'react';
import { MapContainer, Marker, Polyline, Popup, TileLayer, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import markerIcon from 'leaflet/dist/images/marker-icon.png';
import markerIcon2x from 'leaflet/dist/images/marker-icon-2x.png';
import markerShadow from 'leaflet/dist/images/marker-shadow.png';
import { fmtDateTime, fmtNumber } from '../../services/format';

// Vite empaqueta las imágenes con otro nombre: se indican explícitamente al ícono por defecto
L.Icon.Default.mergeOptions({ iconUrl: markerIcon, iconRetinaUrl: markerIcon2x, shadowUrl: markerShadow });

// Ajusta la vista al recorrido solo cuando cambia de envío (el polling no mueve el mapa del usuario)
function FitToRoute({ path, position, routeKey }) {
  const map = useMap();
  const fitted = useRef(null);
  useEffect(() => {
    if (fitted.current === routeKey) return;
    if (path.length > 1) map.fitBounds(path, { padding: [36, 36], maxZoom: 13 });
    else if (position) map.setView(position, 13);
    fitted.current = routeKey;
  }, [map, path, position, routeKey]);
  return null;
}

export default function VehicleMap({ shipmentId, latestTelemetry, lastFix, path, height = 450 }) {
  if (!lastFix) {
    return (
      <div className="flex items-center justify-center rounded-lg bg-slate-100 p-4 text-center text-sm text-slate-500" style={{ height }}>
        Esperando señal GPS del vehículo…
      </div>
    );
  }
  const currentPosition = [Number(lastFix.latitude), Number(lastFix.longitude)];
  // El popup muestra la lectura más reciente; la posición es la última con GPS válido
  const reading = latestTelemetry || lastFix;

  return (
    <MapContainer center={currentPosition} zoom={13} scrollWheelZoom={false} style={{ height, width: '100%', borderRadius: '8px' }}>
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      <FitToRoute path={path} position={currentPosition} routeKey={shipmentId} />

      {/* Trazo del historial de ruta */}
      {path.length > 1 && <Polyline positions={path} pathOptions={{ color: '#2563eb', weight: 4, opacity: 0.7 }} />}

      {/* Marcador en la última posición conocida */}
      <Marker position={currentPosition}>
        <Popup>
          <div className="min-w-[180px] space-y-0.5 font-sans text-sm">
            <h4 className="mb-1 text-base font-bold text-slate-800">Envío: {shipmentId}</h4>
            <p><strong>Temp:</strong> {fmtNumber(reading.temperature_c)} °C</p>
            <p><strong>Humedad:</strong> {fmtNumber(reading.humidity_pct)} %</p>
            <p><strong>Velocidad:</strong> {fmtNumber(lastFix.speed_kmh)} km/h</p>
            <p className="pt-1 text-xs text-slate-500">Última lectura: {fmtDateTime(reading.timestamp)}</p>
            {reading.gps_valid === false && <p className="text-xs text-amber-700">Lectura sin GPS: se muestra la última posición válida.</p>}
          </div>
        </Popup>
      </Marker>
    </MapContainer>
  );
}
