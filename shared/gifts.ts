/** Comisión en basis points (350 = 3,5 %), redondeo half-up a peso entero. */
export function giftFee(amountClp: number, feeBps: number): { fee: number; net: number } {
  if (!Number.isInteger(amountClp) || amountClp < 0) throw new Error('Monto inválido');
  const fee = Math.floor((amountClp * feeBps + 5000) / 10000);
  return { fee, net: amountClp - fee };
}

export const bpsToPercentLabel = (bps: number) => `${(bps / 100).toLocaleString('es-CL', { maximumFractionDigits: 2 })}%`;
