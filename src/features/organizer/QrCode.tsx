import { useEffect, useState } from 'react';

/** QR generado en el navegador (lib `qrcode`, cargada bajo demanda). */
export function QrCode({ value, size = 160, label }: { value: string; size?: number; label?: string }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    import('qrcode').then((m) => m.toDataURL(value, { width: size * 2, margin: 1, errorCorrectionLevel: 'M' })).then((d) => alive && setSrc(d));
    return () => { alive = false; };
  }, [value, size]);
  return src ? <img src={src} width={size} height={size} alt={label ? `QR de ${label}` : 'Código QR'} /> : <div className="skeleton" style={{ width: size, height: size }} />;
}
