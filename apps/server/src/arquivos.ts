import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { ler3mf, type ArquivoPasta, type Info3mf } from '@mylayer/core';
import { DADOS, MINIATURAS } from './config.ts';
import { dataLocal, lerAjustes } from './db.ts';

export const ESTRUTURA = ['pedidos', 'sob-medida', 'catalogo', 'acervo'] as const;

export function slug(texto: string, limite = 48): string {
  const s = texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, limite)
    .replace(/-+$/, '');
  return s || 'sem-nome';
}

function dentro(base: string, alvo: string): boolean {
  if (!base) return false;
  const rel = path.relative(path.resolve(base), path.resolve(alvo));
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

/** O app só lê e grava dentro da pasta de trabalho, da pasta de macros e dos próprios dados. */
export function permitido(caminho: string): boolean {
  const a = lerAjustes();
  return dentro(a.pasta_trabalho, caminho) || dentro(DADOS, caminho) || dentro(a.pasta_macros, caminho);
}

export function exigirPermitido(caminho: unknown): string {
  if (typeof caminho !== 'string' || !caminho) throw Object.assign(new Error('Caminho não informado.'), { statusCode: 400 });
  const abs = path.resolve(caminho);
  if (!permitido(abs)) {
    throw Object.assign(new Error('Esse caminho fica fora das pastas do MyLayer Studio.'), { statusCode: 403 });
  }
  return abs;
}

export function hashArquivo(caminho: string): string {
  return crypto.createHash('sha1').update(fs.readFileSync(caminho)).digest('hex');
}

function chave(caminho: string): string {
  const st = fs.statSync(caminho);
  return crypto
    .createHash('sha1')
    .update(`${path.resolve(caminho).toLowerCase()}|${st.size}|${Math.round(st.mtimeMs)}`)
    .digest('hex');
}

export interface Analise {
  info: Info3mf;
  /** Caminho do PNG em cache, ou null quando o arquivo não traz miniatura. */
  miniatura: string | null;
}

/** Lê um 3MF e guarda o resultado em cache (a chave muda quando o arquivo muda). */
export function analisar(caminho: string): Analise {
  const k = chave(caminho);
  const arqInfo = path.join(MINIATURAS, `${k}.json`);
  const arqPng = path.join(MINIATURAS, `${k}.png`);
  if (fs.existsSync(arqInfo)) {
    try {
      const info = JSON.parse(fs.readFileSync(arqInfo, 'utf8')) as Info3mf;
      return { info, miniatura: fs.existsSync(arqPng) ? arqPng : null };
    } catch {
      /* cache corrompido: refaz */
    }
  }
  const { info, miniatura } = ler3mf(new Uint8Array(fs.readFileSync(caminho)));
  fs.writeFileSync(arqInfo, JSON.stringify(info));
  if (miniatura) fs.writeFileSync(arqPng, miniatura);
  return { info, miniatura: miniatura ? arqPng : fs.existsSync(arqPng) ? arqPng : null };
}

/** Guarda uma miniatura renderizada pelo navegador (para 3MF e STL sem imagem embutida). */
export function salvarMiniatura(caminho: string, png: Buffer): void {
  fs.writeFileSync(path.join(MINIATURAS, `${chave(caminho)}.png`), png);
}

export function miniaturaEmCache(caminho: string): string | null {
  const p = path.join(MINIATURAS, `${chave(caminho)}.png`);
  return fs.existsSync(p) ? p : null;
}

const IGNORAR = new Set(['__pycache__', 'node_modules']);

export function listarArquivos(pasta: string, profundidade = 3): ArquivoPasta[] {
  const saida: ArquivoPasta[] = [];
  const andar = (dir: string, nivel: number) => {
    let itens: fs.Dirent[];
    try {
      itens = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const it of itens) {
      if (it.name.startsWith('.') || IGNORAR.has(it.name)) continue;
      const cheio = path.join(dir, it.name);
      if (it.isDirectory()) {
        if (nivel < profundidade) andar(cheio, nivel + 1);
      } else if (it.isFile()) {
        try {
          const st = fs.statSync(cheio);
          saida.push({
            nome: it.name,
            rel: path.relative(pasta, cheio),
            caminho: cheio,
            tamanho: st.size,
            alterado: dataLocal(st.mtime),
            ext: path.extname(it.name).toLowerCase(),
          });
        } catch {
          /* arquivo sumiu no meio da leitura */
        }
      }
    }
  };
  andar(pasta, 0);
  return saida.sort((a, b) => a.rel.localeCompare(b.rel, 'pt-BR', { numeric: true }));
}

/** Garante as quatro pastas da estrutura dentro da pasta de trabalho. */
export function garantirEstrutura(): string {
  const base = lerAjustes().pasta_trabalho;
  for (const d of ESTRUTURA) fs.mkdirSync(path.join(base, d), { recursive: true });
  return base;
}

/** Nome de pasta livre: acrescenta " (2)", " (3)"… se já existir. */
export function pastaLivre(base: string, nome: string): string {
  let alvo = path.join(base, nome);
  for (let i = 2; fs.existsSync(alvo); i++) alvo = path.join(base, `${nome} (${i})`);
  return alvo;
}

export function marcarPasta(pasta: string, dados: Record<string, unknown>): void {
  try {
    fs.writeFileSync(path.join(pasta, '.mylayer.json'), JSON.stringify(dados, null, 2));
  } catch {
    /* pasta somente leitura: o vínculo fica só no banco */
  }
}

const TIPOS: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.gif': 'image/gif',
  '.pdf': 'application/pdf',
  '.txt': 'text/plain; charset=utf-8',
  '.json': 'application/json',
  '.3mf': 'model/3mf',
  '.stl': 'model/stl',
};

export const tipoMime = (caminho: string) => TIPOS[path.extname(caminho).toLowerCase()] ?? 'application/octet-stream';
