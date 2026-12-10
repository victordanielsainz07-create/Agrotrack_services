import { useState } from 'react';
import { Skeleton } from '../common/Feedback';
import StatusBadge from '../common/StatusBadge';

// Panel lateral desplegable para elegir el envío a consultar
export default function ShipmentSelector({ shipments, loading, selectedId, onSelect }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const selected = shipments?.find((s) => s.shipment_id === selectedId);
  const q = query.trim().toLowerCase();
  const list = (shipments || []).filter(
    (s) => !q || [s.shipment_id, s.product, s.origin, s.destination, s.device_id].some((v) => v?.toLowerCase().includes(q)),
  );

  return (
    <aside className="card overflow-hidden lg:sticky lg:top-20">
      <button
        type="button"
        className="flex w-full items-center justify-between gap-2 border-b border-slate-200 px-4 py-3 text-left lg:cursor-default"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <span>
          <span className="block text-xs font-medium uppercase tracking-wide text-slate-500">Envío seleccionado</span>
          <span className="block font-semibold text-slate-800">{selected ? `${selected.shipment_id} · ${selected.product}` : 'Elige un envío'}</span>
        </span>
        <span className="text-slate-400 lg:hidden" aria-hidden="true">{open ? '▲' : '▼'}</span>
      </button>

      <div className={`${open ? 'block' : 'hidden'} lg:block`}>
        <div className="p-3">
          <input className="input" type="search" placeholder="Buscar por ID, producto o ciudad" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Buscar envío" />
        </div>
        <ul className="max-h-[60vh] overflow-y-auto px-2 pb-2">
          {loading &&
            [0, 1, 2].map((i) => (
              <li key={i} className="space-y-2 p-3"><Skeleton className="h-4 w-2/3" /><Skeleton className="h-3 w-full" /></li>
            ))}
          {!loading && list.length === 0 && <li className="p-3 text-sm text-slate-500">No hay envíos que coincidan.</li>}
          {list.map((s) => (
            <li key={s.shipment_id}>
              <button
                type="button"
                onClick={() => { onSelect(s.shipment_id); setOpen(false); }}
                className={`mb-1 w-full rounded-lg p-3 text-left transition ${s.shipment_id === selectedId ? 'bg-agro-50 ring-1 ring-agro-500' : 'hover:bg-slate-50'}`}
              >
                <span className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-800">{s.shipment_id}</span>
                  <StatusBadge status={s.status} />
                </span>
                <span className="mt-1 block text-sm text-slate-600">{s.product}</span>
                <span className="block text-xs text-slate-500">{s.origin} → {s.destination} · {s.device_id}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </aside>
  );
}
