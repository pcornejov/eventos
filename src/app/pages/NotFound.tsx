import { Link } from 'react-router-dom';

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-3 p-6 text-center">
      <p className="font-display-tight text-8xl text-lime [-webkit-text-stroke:2px_#3b0d55]">404</p>
      <h1 className="font-display text-2xl">Página no encontrada</h1>
      <Link to="/" className="btn-primary">Volver al inicio</Link>
    </div>
  );
}
