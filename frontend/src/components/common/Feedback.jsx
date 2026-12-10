// Estados visuales: esqueletos de carga, spinner, error y vacío
export function Skeleton({ className = 'h-4 w-full' }) {
  return <div className={`skeleton ${className}`} aria-hidden="true" />;
}

export function CardSkeleton({ lines = 3 }) {
  return (
    <div className="card space-y-3 p-5" aria-busy="true" aria-label="Cargando">
      <Skeleton className="h-4 w-1/3" />
      {Array.from({ length: lines }).map((_, i) => <Skeleton key={i} className={`h-3 ${i % 2 ? 'w-2/3' : 'w-full'}`} />)}
    </div>
  );
}

export function Spinner({ label = 'Cargando…', className = 'text-slate-500' }) {
  return (
    <span className={`inline-flex items-center gap-2 text-sm ${className}`} role="status">
      <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent opacity-80" aria-hidden="true" />
      {label}
    </span>
  );
}

export function ErrorState({ message, onRetry }) {
  return (
    <div className="flex flex-col items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800 sm:flex-row sm:items-center" role="alert">
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-red-600 font-bold text-white">!</span>
      <p className="flex-1"><b>No se pudieron cargar los datos.</b> {message}</p>
      {onRetry && <button type="button" className="btn-secondary" onClick={onRetry}>Reintentar</button>}
    </div>
  );
}

export function EmptyState({ title, children }) {
  return (
    <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
      <p className="font-semibold text-slate-700">{title}</p>
      {children && <div className="mt-1">{children}</div>}
    </div>
  );
}
