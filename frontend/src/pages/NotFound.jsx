import { Link } from 'react-router-dom';

export default function NotFound() {
  return (
    <div className="py-20 text-center">
      <p className="text-5xl font-bold text-agro-600">404</p>
      <h1 className="mt-2 text-xl font-semibold text-slate-800">Página no encontrada</h1>
      <Link to="/" className="btn-primary mt-6">Ir al panel general</Link>
    </div>
  );
}
