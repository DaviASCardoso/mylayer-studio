import fs from 'node:fs';
import path from 'node:path';
import { DADOS } from './config.ts';

/**
 * Registro do que o Studio faz por baixo dos panos: cada geração na macro, cada fatiamento
 * no Bambu Studio e cada erro que aparece na tela. Um arquivo por dia em data/logs,
 * guardado por 60 dias. É o que dá para ler depois que o toast de erro já sumiu.
 */
export const PASTA_LOGS = path.join(DADOS, 'logs');
const DIAS = 60;

export type Nivel = 'info' | 'aviso' | 'erro';

export interface Linha {
  quando: string;
  nivel: Nivel;
  area: string;
  msg: string;
  dados?: Record<string, unknown>;
}

const doisDig = (n: number) => String(n).padStart(2, '0');
function hoje(d = new Date()) {
  return `${d.getFullYear()}-${doisDig(d.getMonth() + 1)}-${doisDig(d.getDate())}`;
}
function horario(d = new Date()) {
  return `${hoje(d)}T${doisDig(d.getHours())}:${doisDig(d.getMinutes())}:${doisDig(d.getSeconds())}`;
}

let limpo = '';
function limparAntigos() {
  const dia = hoje();
  if (limpo === dia) return;
  limpo = dia;
  const limite = Date.now() - DIAS * 86400000;
  try {
    for (const f of fs.readdirSync(PASTA_LOGS)) {
      const c = path.join(PASTA_LOGS, f);
      if (/^\d{4}-\d{2}-\d{2}\.log$/.test(f) && fs.statSync(c).mtimeMs < limite) fs.rmSync(c, { force: true });
    }
  } catch {
    /* sem pasta ainda */
  }
}

/** Grava uma linha (JSON por linha, fácil de ler e de filtrar). Nunca derruba quem chamou. */
export function registrar(nivel: Nivel, area: string, msg: string, dados?: Record<string, unknown>) {
  const l: Linha = { quando: horario(), nivel, area, msg, ...(dados && Object.keys(dados).length ? { dados } : {}) };
  try {
    fs.mkdirSync(PASTA_LOGS, { recursive: true });
    limparAntigos();
    fs.appendFileSync(path.join(PASTA_LOGS, `${hoje()}.log`), JSON.stringify(l) + '\n');
  } catch {
    /* disco cheio ou pasta sem permissão: segue sem registro */
  }
  if (nivel === 'erro') console.error(`[${area}] ${msg}`);
}

export const info = (area: string, msg: string, dados?: Record<string, unknown>) => registrar('info', area, msg, dados);
export const aviso = (area: string, msg: string, dados?: Record<string, unknown>) => registrar('aviso', area, msg, dados);
export const erro = (area: string, msg: string, dados?: Record<string, unknown>) => registrar('erro', area, msg, dados);

/** Últimas linhas dos últimos dias, mais novas primeiro. */
export function lerRegistro(limite = 300, nivel?: Nivel): Linha[] {
  let arquivos: string[] = [];
  try {
    arquivos = fs
      .readdirSync(PASTA_LOGS)
      .filter((f) => /^\d{4}-\d{2}-\d{2}\.log$/.test(f))
      .sort()
      .reverse();
  } catch {
    return [];
  }
  const saida: Linha[] = [];
  for (const f of arquivos) {
    const linhas = fs.readFileSync(path.join(PASTA_LOGS, f), 'utf8').split('\n').filter(Boolean).reverse();
    for (const t of linhas) {
      try {
        const l = JSON.parse(t) as Linha;
        if (!nivel || l.nivel === nivel || (nivel === 'aviso' && l.nivel === 'erro')) saida.push(l);
      } catch {
        /* linha cortada */
      }
      if (saida.length >= limite) return saida;
    }
  }
  return saida;
}

/** Duração legível: 850 ms, 12,3 s, 4 min 05 s. */
export function tempo(ms: number) {
  if (ms < 1000) return `${Math.round(ms)} ms`;
  if (ms < 60000) return `${(ms / 1000).toFixed(1).replace('.', ',')} s`;
  const s = Math.round(ms / 1000);
  return `${Math.floor(s / 60)} min ${doisDig(s % 60)} s`;
}
