import { STATUS_LABELS } from '../../services/format';

const COLORS = {
  EN_TRANSITO: 'bg-sky-100 text-sky-800 ring-sky-200',
  EN_REVISION: 'bg-amber-100 text-amber-800 ring-amber-200',
  ENTREGADO: 'bg-agro-100 text-agro-800 ring-agro-200',
  CANCELADO: 'bg-slate-200 text-slate-700 ring-slate-300',
  PENDIENTE: 'bg-violet-100 text-violet-800 ring-violet-200',
  ABIERTA: 'bg-red-100 text-red-800 ring-red-200',
  CONECTADO: 'bg-agro-100 text-agro-800 ring-agro-200',
  DESCONECTADO: 'bg-slate-100 text-slate-600 ring-slate-200',
};

export default function StatusBadge({ status, label }) {
  return (
    <span className={`inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${COLORS[status] || COLORS.CANCELADO}`}>
      {label || STATUS_LABELS[status] || status}
    </span>
  );
}
