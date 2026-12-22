const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const num1 = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });
const num2 = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });

export const moeda = (v: number | null | undefined) => brl.format(Number(v) || 0);
export const numero = (v: number | null | undefined, casas: 1 | 2 = 1) =>
  (casas === 1 ? num1 : num2).format(Number(v) || 0);
export const gramas = (v: number | null | undefined) => (v == null ? '—' : `${numero(v)} g`);

export function duracao(minutos: number | null | undefined): string {
  if (minutos == null) return '—';
  const m = Math.round(minutos);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `${h} h ${r} min` : `${h} h`;
}

export function tamanho(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${numero(bytes / 1024)} KB`;
  return `${numero(bytes / 1024 / 1024)} MB`;
}

const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

function paraData(iso: string | null | undefined): Date | null {
  if (!iso) return null;
  const d = new Date(iso.length === 10 ? `${iso}T12:00:00` : iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function data(iso: string | null | undefined): string {
  const d = paraData(iso);
  if (!d) return '—';
  const ano = d.getFullYear() === new Date().getFullYear() ? '' : ` ${d.getFullYear()}`;
  return `${d.getDate()} ${MESES[d.getMonth()]}${ano}`;
}

export function dataHora(iso: string | null | undefined): string {
  const d = paraData(iso);
  if (!d) return '—';
  return `${data(iso)}, ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function diasAte(iso: string | null | undefined): number | null {
  const d = paraData(iso);
  if (!d) return null;
  const hoje = new Date();
  const a = Date.UTC(hoje.getFullYear(), hoje.getMonth(), hoje.getDate());
  const b = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  return Math.round((b - a) / 86400000);
}

export type TomPrazo = 'atrasado' | 'perto' | 'normal';

export function prazo(iso: string | null | undefined): { texto: string; tom: TomPrazo } | null {
  const dias = diasAte(iso);
  if (dias == null) return null;
  if (dias < 0) return { texto: dias === -1 ? 'Atrasado 1 dia' : `Atrasado ${-dias} dias`, tom: 'atrasado' };
  if (dias === 0) return { texto: 'Para hoje', tom: 'perto' };
  if (dias === 1) return { texto: 'Para amanhã', tom: 'perto' };
  if (dias <= 3) return { texto: `Em ${dias} dias`, tom: 'perto' };
  return { texto: data(iso), tom: 'normal' };
}

export const hojeIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** Aceita "12,5" ou "12.5" e devolve número (0 quando vazio ou inválido). */
export function paraNumero(texto: string | number | null | undefined): number {
  if (typeof texto === 'number') return Number.isFinite(texto) ? texto : 0;
  const n = parseFloat(String(texto ?? '').replace(/\./g, (m, i, s) => (s.includes(',') ? '' : m)).replace(',', '.'));
  return Number.isFinite(n) ? n : 0;
}
