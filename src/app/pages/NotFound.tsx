import { Link } from 'react-router-dom';

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-3 p-6 text-center">
      <div className="text-5xl">🎈</div>
      <h1 className="font-display text-2xl">Página no encontrada</h1>
      <Link to="/" className="btn-primary">Volver al inicio</Link>
    </div>
  );
}
