import { useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { API_URL } from '../../services/api';

const LINKS = [
  { to: '/', label: 'Inicio', end: true },
  { to: '/envios', label: 'Envíos y rastreo' },
  { to: '/envios/nuevo', label: 'Registrar envío' },
  { to: '/simulador', label: 'Simulador ESP32' },
];

function Leaf() {
  return (
    <svg viewBox="0 0 24 24" className="h-6 w-6 fill-current" aria-hidden="true">
      <path d="M17 8C8 10 5.9 16.2 3.8 21.3l1.9.7.9-2.3c.5.2 1 .3 1.4.3C19 20 22 3 22 3c-1 2-8 2.3-13 3.3S2 11.5 2 13.5s1.8 3.8 1.8 3.8C7 8 17 8 17 8z" />
    </svg>
  );
}

export default function Layout() {
  const [open, setOpen] = useState(false);
  const linkClass = ({ isActive }) =>
    `block whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium transition ${isActive ? 'bg-white/15 text-white' : 'text-agro-100 hover:bg-white/10 hover:text-white'}`;

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-30 bg-agro-800 text-white shadow">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6">
          <NavLink to="/" className="flex items-center gap-2" onClick={() => setOpen(false)}>
            <span className="text-agro-500"><Leaf /></span>
            <span>
              <span className="block text-lg font-bold leading-tight">AgroTrack</span>
              <span className="hidden text-xs text-agro-100 sm:block">Monitoreo de productos agrícolas en transporte</span>
            </span>
          </NavLink>
          <nav className="hidden items-center gap-1 lg:flex" aria-label="Principal">
            {LINKS.map((l) => (
              <NavLink key={l.to} to={l.to} end={l.end} className={linkClass}>{l.label}</NavLink>
            ))}
          </nav>
          <button
            type="button"
            className="rounded-lg p-2 hover:bg-white/10 lg:hidden"
            aria-label={open ? 'Cerrar menú' : 'Abrir menú'}
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
          >
            <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              {open ? <path d="M6 6l12 12M18 6L6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
            </svg>
          </button>
        </div>
        {open && (
          <nav className="space-y-1 border-t border-white/10 px-4 py-3 lg:hidden" aria-label="Principal móvil">
            {LINKS.map((l) => (
              <NavLink key={l.to} to={l.to} end={l.end} className={linkClass} onClick={() => setOpen(false)}>{l.label}</NavLink>
            ))}
          </nav>
        )}
      </header>

      {!API_URL && (
        <div className="bg-red-600 px-4 py-2 text-center text-sm text-white">
          Falta configurar VITE_API_GATEWAY_URL en el archivo .env: la aplicación no puede consultar la API.
        </div>
      )}

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6">
        <Outlet />
      </main>

      <footer className="border-t border-slate-200 bg-white py-4 text-center text-xs text-slate-500">
        AgroTrack · Victor Daniel Sainz Preciado · React + Vite · AWS API Gateway + Lambda + DynamoDB
      </footer>
    </div>
  );
}
