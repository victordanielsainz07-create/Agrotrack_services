// Nodos ESP32 del equipo. Mismos identificadores y rutas que el firmware de /firmware.
export const NODES = [
  {
    deviceId: 'AGT-ESP32-001',
    shipmentId: 'ENV-2026-001',
    owner: 'Victor Daniel Sainz Preciado',
    color: '#16a34a',
    route: 'Cihuatlán → Guadalajara',
    tempBase: 24.0,
    humBase: 68.0,
    points: [
      [19.2365, -104.566],
      [19.6067, -104.4379],
      [19.77, -104.365],
      [19.805, -104.215],
      [20.423, -103.593],
      [20.6597, -103.3496],
    ],
  },
  {
    deviceId: 'AGT-ESP32-002',
    shipmentId: 'ENV-2026-002',
    owner: 'Jacob Reynoso',
    color: '#2563eb',
    route: 'La Huerta → Manzanillo',
    tempBase: 27.0,
    humBase: 72.0,
    points: [
      [19.4836, -104.645],
      [19.383, -104.67],
      [19.205, -104.683],
      [19.2365, -104.566],
      [19.1138, -104.3385],
    ],
  },
];

export const nodeColor = (deviceOrShipment) =>
  NODES.find((n) => n.deviceId === deviceOrShipment || n.shipmentId === deviceOrShipment)?.color || '#64748b';
