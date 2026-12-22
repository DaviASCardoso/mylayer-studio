import type { Ficha } from './tipos.ts';

/** Uma troca de cor ou pausa que a macro pediu, lida do `_trocas.txt`. */
export interface EventoCamada {
  tipo: 'troca' | 'pausa';
  descricao: string;
  /** A cor nova (ou a pausa) começa logo acima desta altura, em mm. */
  acima_de: number;
}

export interface PlanoTrocas {
  /** Altura de camada que a macro usou para alinhar as cores. */
  camada: number | null;
  primeira: number | null;
  eventos: EventoCamada[];
}

/** O que o Studio sabe de um fatiamento feito pelo Bambu Studio. */
export interface Fatiamento {
  /** O .gcode.3mf pronto para mandar para a impressora. */
  arquivo: string;
  gramas: number;
  minutos: number;
  /** Pausas colocadas nas camadas de troca de cor. */
  pausas: number;
  processo: string;
  filamento: string;
  avisos: string[];
}

const num = (s: string) => Number(s.replace(',', '.'));

/** Lê o `_trocas.txt` que as macros gravam ao lado do 3MF. */
export function lerTrocas(texto: string): PlanoTrocas {
  const cab = texto.match(/Camada\s+([\d.,]+)\s*mm\s*\(1.\s*([\d.,]+)\s*mm\)/i);
  const eventos: EventoCamada[] = [];
  const re = /•\s*(TROCA|PAUSA)\b:?\s*([^\n]*)\n[^\n]*?logo acima de\s+([\d.,]+)\s*mm/gi;
  for (const m of texto.matchAll(re)) {
    eventos.push({ tipo: m[1].toUpperCase() === 'PAUSA' ? 'pausa' : 'troca', descricao: m[2].trim(), acima_de: num(m[3]) });
  }
  return { camada: cab ? num(cab[1]) : null, primeira: cab ? num(cab[2]) : null, eventos };
}

const r4 = (n: number) => Math.round(n * 10000) / 10000;

/**
 * Onde a pausa entra para um evento "acima de z" com a camada do perfil de fatiamento:
 * o topo da primeira camada inteira acima de z. `exato` diz se z cai numa divisa de
 * camadas; se não cai, uma camada sai com as duas cores misturadas.
 */
export function topoAcimaDe(z: number, camada: number, primeira: number): { topo: number; exato: boolean } {
  const eps = 1e-4;
  let divisa = primeira;
  if (z > primeira + eps) divisa = primeira + Math.ceil((z - primeira) / camada - eps) * camada;
  const exato = Math.abs(divisa - z) < 0.005 || (z <= eps && divisa === primeira);
  return { topo: r4(divisa + camada), exato };
}

/** `Metadata/custom_gcode_per_layer.xml` com uma pausa (M400 U1, como na A1 sem AMS) em cada topo. */
export function xmlPausas(topos: number[]): string {
  const unicos = [...new Set(topos.map(r4))].sort((a, b) => a - b);
  const linhas = unicos.map((z) => `<layer top_z="${z}" type="1" extruder="1" color="" extra="" gcode="M400 U1"/>`);
  return [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<custom_gcodes_per_layer>',
    '<plate>',
    '<plate_info id="1"/>',
    ...linhas,
    '<mode value="SingleExtruder"/>',
    '</plate>',
    '</custom_gcodes_per_layer>',
    '',
  ].join('\n');
}

/**
 * A ficha com os gramas e o tempo do fatiamento. Sem AMS tudo sai de um bico só, então o
 * fatiador dá o total: com mais de um filamento na ficha, o total é dividido na mesma
 * proporção que já estava lá (ou em partes iguais).
 */
export function fichaComFatia(ficha: Ficha | null | undefined, gramas: number, minutos: number): Ficha {
  const base: Ficha = ficha ?? { filamentos: [], minutos: 0, materiais: [], minutos_trabalho: 0 };
  const atuais = base.filamentos.length ? base.filamentos : [{ filamento_id: null, gramas: 0 }];
  const soma = atuais.reduce((s, f) => s + (f.gramas > 0 ? f.gramas : 0), 0);
  const r1 = (n: number) => Math.round(n * 10) / 10;
  const filamentos = atuais.map((f) => ({
    filamento_id: f.filamento_id,
    gramas: r1(soma > 0 ? (gramas * Math.max(0, f.gramas)) / soma : gramas / atuais.length),
  }));
  return { ...base, filamentos, minutos: Math.max(1, Math.round(minutos)) };
}

/** Uma mesa a imprimir de uma peça pronta: `copias` do 3MF original, impressa `vezes` vezes. */
export interface MesaPlano {
  copias: number;
  vezes: number;
}

export interface PlanoMesas {
  /** Quantas cópias do 3MF original, somando todas as mesas. */
  copias: number;
  /** Unidades que saem da impressora (pode passar do pedido quando o 3MF traz várias). */
  unidades: number;
  /** Unidades a mais que o pedido. */
  sobra: number;
  mesas: MesaPlano[];
}

/**
 * Como dividir um pedido de `qtd` unidades em mesas. `porArquivo` = unidades que o 3MF
 * original já traz; `cabem` = cópias do 3MF que cabem numa mesa (null = ainda não se sabe,
 * tenta tudo numa mesa só). As mesas saem equilibradas (7 + 7 + 6, não 8 + 8 + 4): o tempo
 * de cada uma fica parecido e nunca há mais de dois arquivos diferentes.
 */
export function planoMesas(qtd: number, porArquivo: number, cabem: number | null | undefined): PlanoMesas {
  const u = Math.max(1, Math.floor(porArquivo) || 1);
  const copias = Math.max(1, Math.ceil((Number(qtd) || 1) / u));
  const limite = cabem && cabem > 0 ? Math.floor(cabem) : copias;
  const n = Math.ceil(copias / limite);
  const base = Math.floor(copias / n);
  const maiores = copias % n;
  const mesas: MesaPlano[] = [];
  if (maiores) mesas.push({ copias: base + 1, vezes: maiores });
  if (n - maiores) mesas.push({ copias: base, vezes: n - maiores });
  const unidades = copias * u;
  return { copias, unidades, sobra: unidades - Math.max(1, Number(qtd) || 1), mesas };
}
