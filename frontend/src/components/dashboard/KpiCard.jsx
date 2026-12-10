import { Skeleton } from '../common/Feedback';

const ACCENTS = {
  green: 'border-l-agro-500',
  blue: 'border-l-sky-500',
  red: 'border-l-red-500',
  amber: 'border-l-amber-500',
};

export default function KpiCard({ label, value, hint, accent = 'green', loading, icon }) {
  return (
    <div className={`card border-l-4 p-5 ${ACCENTS[accent]}`}>
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm font-medium text-slate-500">{label}</p>
        {icon && <span className="text-xl" aria-hidden="true">{icon}</span>}
      </div>
      {loading ? (
        <>
          <Skeleton className="mt-3 h-8 w-20" />
          <Skeleton className="mt-2 h-3 w-32" />
        </>
      ) : (
        <>
          <p className="mt-2 text-3xl font-bold text-slate-800">{value}</p>
          {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
        </>
      )}
    </div>
  );
}
