import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { TEMP } from './config.ts';
import { aviso, info } from './registro.ts';

/**
 * SVG pesado (logo vetorizado de foto: milhares de curvinhas quase retas) faz o FreeCAD
 * travar nos offsets e nas booleanas. Antes de entregar para a macro, o Studio faz uma cópia
 * limpa: cada curva vira linha reta e os pontos que não mudam o desenho saem (Douglas-Peucker,
 * com tolerância de 1/3000 do tamanho do desenho: na peça, centésimos de milímetro).
 * O arquivo original não é tocado. SVG leve passa direto.
 */

type P = [number, number];

const LIMITE_PONTOS = 3000;

function numeros(t: string): number[] {
  return (t.match(/-?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g) ?? []).map(Number);
}

function cubica(p0: P, p1: P, p2: P, p3: P, n: number, out: P[]) {
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    const u = 1 - t;
    out.push([
      u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
      u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1],
    ]);
  }
}

function quadratica(p0: P, p1: P, p2: P, n: number, out: P[]) {
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    const u = 1 - t;
    out.push([u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0], u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1]]);
  }
}

/** Arco elíptico do SVG (ponto final) em pontos, pela conversão para centro do padrão SVG. */
function arco(p0: P, rx: number, ry: number, rot: number, grande: number, horario: number, p1: P, out: P[]) {
  rx = Math.abs(rx);
  ry = Math.abs(ry);
  if (!rx || !ry || (p0[0] === p1[0] && p0[1] === p1[1])) return void out.push(p1);
  const fi = (rot * Math.PI) / 180;
  const c = Math.cos(fi);
  const s = Math.sin(fi);
  const dx = (p0[0] - p1[0]) / 2;
  const dy = (p0[1] - p1[1]) / 2;
  const x1 = c * dx + s * dy;
  const y1 = -s * dx + c * dy;
  const l = (x1 * x1) / (rx * rx) + (y1 * y1) / (ry * ry);
  if (l > 1) {
    rx *= Math.sqrt(l);
    ry *= Math.sqrt(l);
  }
  const num = rx * rx * ry * ry - rx * rx * y1 * y1 - ry * ry * x1 * x1;
  const den = rx * rx * y1 * y1 + ry * ry * x1 * x1;
  let k = Math.sqrt(Math.max(0, num / den));
  if (grande === horario) k = -k;
  const cx1 = (k * rx * y1) / ry;
  const cy1 = (-k * ry * x1) / rx;
  const cx = c * cx1 - s * cy1 + (p0[0] + p1[0]) / 2;
  const cy = s * cx1 + c * cy1 + (p0[1] + p1[1]) / 2;
  const ang = (ux: number, uy: number, vx: number, vy: number) => Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
  const t1 = ang(1, 0, (x1 - cx1) / rx, (y1 - cy1) / ry);
  let dt = ang((x1 - cx1) / rx, (y1 - cy1) / ry, (-x1 - cx1) / rx, (-y1 - cy1) / ry);
  if (!horario && dt > 0) dt -= 2 * Math.PI;
  if (horario && dt < 0) dt += 2 * Math.PI;
  const n = Math.max(4, Math.ceil(Math.abs(dt) / (Math.PI / 18)));
  for (let i = 1; i <= n; i++) {
    const t = t1 + (dt * i) / n;
    out.push([cx + rx * Math.cos(t) * c - ry * Math.sin(t) * s, cy + rx * Math.cos(t) * s + ry * Math.sin(t) * c]);
  }
}

/** "d" de um path -> contornos (listas de pontos absolutos). null se não entendeu. */
export function achatarPath(d: string): P[][] | null {
  const partes = d.match(/[MmLlHhVvCcSsQqTtAaZz][^MmLlHhVvCcSsQqTtAaZz]*/g);
  if (!partes) return null;
  const conts: P[][] = [];
  let atual: P[] | null = null;
  let pos: P = [0, 0];
  let inicio: P = [0, 0];
  let ctrl: P | null = null; // último controle (para S e T)
  let ultimo = '';
  const N = 8;
  for (const parte of partes) {
    const cmd = parte[0];
    const C = cmd.toUpperCase();
    const rel = cmd !== C;
    const v = numeros(parte.slice(1));
    const r = (x: number, y: number): P => (rel && C !== 'Z' ? [pos[0] + x, pos[1] + y] : [x, y]);
    if (C === 'Z') {
      if (atual && atual.length) conts.push(atual);
      atual = null;
      pos = inicio;
      ctrl = null;
      ultimo = 'Z';
      continue;
    }
    const passo = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7 }[C as 'M'];
    if (!passo || v.length === 0 || v.length % passo !== 0) return null;
    for (let i = 0; i < v.length; i += passo) {
      const a = v.slice(i, i + passo);
      if (C === 'M' && i === 0) {
        if (atual && atual.length) conts.push(atual);
        pos = r(a[0], a[1]);
        inicio = pos;
        atual = [pos];
        ctrl = null;
        continue;
      }
      if (!atual) atual = [pos];
      let fim: P;
      if (C === 'M' || C === 'L') {
        fim = r(a[0], a[1]);
        atual.push(fim);
        ctrl = null;
      } else if (C === 'H') {
        fim = [rel ? pos[0] + a[0] : a[0], pos[1]];
        atual.push(fim);
        ctrl = null;
      } else if (C === 'V') {
        fim = [pos[0], rel ? pos[1] + a[0] : a[0]];
        atual.push(fim);
        ctrl = null;
      } else if (C === 'C' || C === 'S') {
        const c1: P = C === 'C' ? r(a[0], a[1]) : ctrl && /[CS]/.test(ultimo) ? [2 * pos[0] - ctrl[0], 2 * pos[1] - ctrl[1]] : pos;
        const c2 = C === 'C' ? r(a[2], a[3]) : r(a[0], a[1]);
        fim = C === 'C' ? r(a[4], a[5]) : r(a[2], a[3]);
        cubica(pos, c1, c2, fim, N, atual);
        ctrl = c2;
      } else if (C === 'Q' || C === 'T') {
        const c1: P = C === 'Q' ? r(a[0], a[1]) : ctrl && /[QT]/.test(ultimo) ? [2 * pos[0] - ctrl[0], 2 * pos[1] - ctrl[1]] : pos;
        fim = C === 'Q' ? r(a[2], a[3]) : r(a[0], a[1]);
        quadratica(pos, c1, fim, N, atual);
        ctrl = c1;
      } else {
        fim = r(a[5], a[6]);
        arco(pos, a[0], a[1], a[2], a[3], a[4], fim, atual);
        ctrl = null;
      }
      pos = fim;
      ultimo = C;
    }
    if (C !== 'M') ultimo = C;
    else ultimo = 'L';
  }
  if (atual && atual.length) conts.push(atual);
  return conts;
}

/** Douglas-Peucker (iterativo, para contorno com dezenas de milhares de pontos). */
function simplificar(pts: P[], tol: number): P[] {
  if (pts.length < 4) return pts;
  const manter = new Uint8Array(pts.length);
  manter[0] = manter[pts.length - 1] = 1;
  const pilha: [number, number][] = [[0, pts.length - 1]];
  while (pilha.length) {
    const [a, b] = pilha.pop()!;
    const [x1, y1] = pts[a];
    const [x2, y2] = pts[b];
    const dx = x2 - x1;
    const dy = y2 - y1;
    const L = Math.hypot(dx, dy);
    let max = -1;
    let qual = -1;
    for (let i = a + 1; i < b; i++) {
      const [x, y] = pts[i];
      const dist = L > 1e-12 ? Math.abs(dy * x - dx * y + x2 * y1 - y2 * x1) / L : Math.hypot(x - x1, y - y1);
      if (dist > max) {
        max = dist;
        qual = i;
      }
    }
    if (max > tol) {
      manter[qual] = 1;
      pilha.push([a, qual], [qual, b]);
    }
  }
  return pts.filter((_, i) => manter[i]);
}

/** Contorno fechado: simplifica em duas metades, para o ponto inicial não prender a forma. */
function simplificarAnel(c: P[], tol: number): P[] {
  const m = Math.floor(c.length / 2);
  return [...simplificar(c.slice(0, m + 1), tol).slice(0, -1), ...simplificar([...c.slice(m), c[0]], tol).slice(0, -1)];
}

const fmt = (n: number) => String(Math.round(n * 1000) / 1000);

export interface SvgLimpo {
  caminho: string;
  antes: number;
  depois: number;
}

/** Devolve o caminho de uma cópia limpa, ou null se o SVG já é leve (ou se não deu para limpar). */
export function svgLimpo(original: string): SvgLimpo | null {
  let txt: string;
  try {
    txt = fs.readFileSync(original, 'utf8');
  } catch {
    return null;
  }
  const raiz = txt.match(/<svg\b[^>]*>/i)?.[0] ?? '';
  const vb = numeros(raiz.match(/viewBox\s*=\s*["']([^"']*)["']/i)?.[1] ?? '');
  const w = vb.length === 4 ? vb[2] : numeros(raiz.match(/\swidth\s*=\s*["']([^"']*)["']/i)?.[1] ?? '')[0];
  const h = vb.length === 4 ? vb[3] : numeros(raiz.match(/\sheight\s*=\s*["']([^"']*)["']/i)?.[1] ?? '')[0];
  if (!w || !h) return null;
  const tol = Math.hypot(w, h) / 3000;

  const RE = /(<path\b[^>]*?\sd\s*=\s*)(["'])([\s\S]*?)\2/gi;
  let antes = 0;
  let depois = 0;
  let falhou = false;
  const novo = txt.replace(RE, (tudo, ini: string, aspas: string, d: string) => {
    const conts = achatarPath(d);
    if (!conts) {
      falhou = true;
      return tudo;
    }
    antes += conts.reduce((s, c) => s + c.length, 0);
    const limpos = conts.map((c) => simplificarAnel(c, tol)).filter((c) => c.length >= 3);
    depois += limpos.reduce((s, c) => s + c.length, 0);
    const dNovo = limpos.map((c) => `M${c.map((p) => `${fmt(p[0])},${fmt(p[1])}`).join(' L')} Z`).join(' ');
    return `${ini}${aspas}${dNovo}${aspas}`;
  });
  if (antes < LIMITE_PONTOS) return null;
  if (falhou) {
    aviso('svg', `Não consegui limpar todos os caminhos de ${path.basename(original)}; vai o original.`);
    return null;
  }
  const hash = crypto.createHash('sha1').update(txt).digest('hex').slice(0, 12);
  const pasta = path.join(TEMP, 'svg', hash);
  fs.mkdirSync(pasta, { recursive: true });
  const caminho = path.join(pasta, path.basename(original));
  fs.writeFileSync(caminho, novo);
  info('svg', `${path.basename(original)} simplificado para a macro: ${antes} → ${depois} pontos`, { original, copia: caminho });
  return { caminho, antes, depois };
}

/** Troca, nos valores de uma geração, cada SVG pesado pela cópia limpa. */
export function limparSvgs(valores: Record<string, unknown>): { valores: Record<string, unknown>; avisos: string[] } {
  const saida = { ...valores };
  const avisos: string[] = [];
  for (const [k, v] of Object.entries(valores)) {
    if (typeof v !== 'string' || !/\.svg$/i.test(v.trim()) || !fs.existsSync(v.trim())) continue;
    const l = svgLimpo(v.trim());
    if (!l) continue;
    saida[k] = l.caminho;
    avisos.push(`O SVG ${path.basename(v)} era pesado (${l.antes.toLocaleString('pt-BR')} pontos): o Studio entregou à macro uma cópia simplificada, com ${l.depois.toLocaleString('pt-BR')}. O desenho é o mesmo; o arquivo original não mudou.`);
  }
  return { valores: saida, avisos };
}
