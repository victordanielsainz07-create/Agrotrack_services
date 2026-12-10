import { Link } from 'react-router-dom';

const LINKS = [
  { to: '/envios', title: 'Gestión de envíos', text: 'Rastreo en el mapa, historial y modificación de envíos.', icon: '🗺️' },
  { to: '/envios/nuevo', title: 'Registrar nuevo envío', text: 'Alta de un traslado con su dispositivo y rangos de tolerancia.', icon: '➕' },
  { to: '/simulador', title: 'Simulador ESP32', text: 'Nodos simulados que envían telemetría a la API.', icon: '📡' },
];

export default function QuickLinks() {
  return (
    <div className="grid gap-3">
      {LINKS.map((l) => (
        <Link key={l.to} to={l.to} className="group flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-4 transition hover:border-agro-500 hover:shadow">
          <span className="text-2xl" aria-hidden="true">{l.icon}</span>
          <span>
            <span className="block font-semibold text-slate-800 group-hover:text-agro-700">{l.title} →</span>
            <span className="block text-sm text-slate-500">{l.text}</span>
          </span>
        </Link>
      ))}
    </div>
  );
}
