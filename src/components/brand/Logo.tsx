import { Link } from 'react-router-dom';

/** Logo provisorio de Party Pass: "P" sobre cuadrado lima + nombre. */
export function LogoMark({ size = 34 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="9" fill="#e4f72a" />
      <path d="M11 24V8h6.2c3.6 0 5.8 2 5.8 5.2s-2.2 5.2-5.8 5.2H14.6V24z M14.6 15.4h2.4c1.6 0 2.5-.8 2.5-2.2S18.6 11 17 11h-2.4z" fill="#3b0d55" />
    </svg>
  );
}

export function Logo({ to = '/', tone = 'dark', className = '' }: { to?: string; tone?: 'dark' | 'light'; className?: string }) {
  return (
    <Link to={to} className={`inline-flex items-center gap-2.5 font-display text-xl font-extrabold tracking-tight ${tone === 'light' ? 'text-lime' : 'text-brand-700'} ${className}`} aria-label="Party Pass, inicio">
      <LogoMark />
      <span>Party Pass</span>
    </Link>
  );
}
