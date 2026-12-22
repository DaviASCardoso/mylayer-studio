import { paraNumero } from './formato.ts';

/** "1h23", "1:23", "83" ou "83min" → minutos. Vazio ou inválido → null. */
export function lerMinutos(texto: string): number | null {
  const t = texto.trim().toLowerCase().replace(/\s+/g, '');
  if (!t) return null;
  const hm = t.match(/^(\d+)(?:h|:)(\d{0,2})(?:m|min)?$/);
  if (hm) return Number(hm[1]) * 60 + Number(hm[2] || 0);
  const m = t.match(/^(\d+(?:[.,]\d+)?)(?:m|min)?$/);
  return m ? Math.round(paraNumero(m[1])) : null;
}

export function escreverMinutos(min: number | null | undefined): string {
  if (min == null) return '';
  const h = Math.floor(min / 60);
  return h ? `${h}h${String(Math.round(min % 60)).padStart(2, '0')}` : `${Math.round(min)}min`;
}
