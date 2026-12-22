import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { DescricaoMacro, ResultadoGerar } from '@mylayer/core';
import { RAIZ, TEMP } from './config.ts';
import { db, lerAjustes } from './db.ts';
import { erro, info, tempo } from './registro.ts';
import { limparSvgs } from './svg.ts';

const RUNNER = path.join(RAIZ, 'freecad', 'runner.py');
const LIMITE_MS = 6 * 60 * 1000;

interface Resposta {
  ok: boolean;
  formato?: DescricaoMacro['formato'];
  erro?: string;
  detalhe?: string;
  [chave: string]: unknown;
}

let fila: Promise<unknown> = Promise.resolve();
let contador = 0;

/** Roda o runner dentro do FreeCAD sem interface. Um trabalho por vez. */
function rodar(trabalho: Record<string, unknown>): Promise<Resposta> {
  const tarefa = fila.then(
    () =>
      new Promise<Resposta>((resolver) => {
        const { freecadcmd } = lerAjustes();
        if (!freecadcmd || !fs.existsSync(freecadcmd)) {
          return resolver({ ok: false, erro: 'FreeCAD não encontrado. Confira o caminho do freecadcmd.exe em Ajustes.' });
        }
        const id = `${Date.now()}-${++contador}`;
        const arqJob = path.join(TEMP, `job-${id}.json`);
        const arqSaida = path.join(TEMP, `saida-${id}.json`);
        fs.writeFileSync(arqJob, JSON.stringify({ ...trabalho, saida: arqSaida }));
        const macro = path.basename(String(trabalho.macro ?? ''));
        const inicio = Date.now();
        info('freecad', `${trabalho.comando}: ${macro}`, trabalho.comando === 'gerar' ? { valores: trabalho.valores, destino: trabalho.destino } : undefined);
        let log = '';
        let estourou = false;
        const filho = spawn(freecadcmd, [RUNNER], {
          env: { ...process.env, MYLAYER_JOB: arqJob, PYTHONIOENCODING: 'utf-8' },
          windowsHide: true,
          stdio: ['ignore', 'pipe', 'pipe'],
        });
        const juntar = (d: Buffer) => {
          log = (log + d.toString('utf8')).slice(-20000);
        };
        filho.stdout.on('data', juntar);
        filho.stderr.on('data', juntar);
        const relogio = setTimeout(() => {
          estourou = true;
          filho.kill();
        }, LIMITE_MS);
        let acabou = false;
        const fim = (falha?: string, codigo?: number | null) => {
          if (acabou) return;
          acabou = true;
          clearTimeout(relogio);
          let r: Resposta;
          try {
            r = JSON.parse(fs.readFileSync(arqSaida, 'utf8')) as Resposta;
          } catch {
            r = { ok: false, erro: falha ?? motivoSemResposta(estourou, codigo), detalhe: log.slice(-3000) };
          }
          fs.rmSync(arqJob, { force: true });
          fs.rmSync(arqSaida, { force: true });
          const dur = tempo(Date.now() - inicio);
          if (r.ok) {
            info('freecad', `${trabalho.comando} ok em ${dur}: ${macro}`, trabalho.comando === 'gerar' ? { arquivos: r.arquivos, avisos: r.avisos } : undefined);
          } else {
            erro('freecad', `${trabalho.comando} falhou em ${dur}: ${macro}: ${r.erro}`, {
              codigo_saida: codigo ?? null,
              valores: trabalho.valores,
              detalhe: r.detalhe || log.slice(-4000) || '(o FreeCAD não escreveu nada)',
            });
          }
          resolver(r);
        };
        filho.on('error', (e) => fim(`Não consegui abrir o FreeCAD: ${e.message}`));
        filho.on('close', (codigo) => fim(undefined, codigo));
      }),
  );
  fila = tarefa.catch(() => {});
  return tarefa;
}

/** Por que o FreeCAD saiu sem entregar resultado, em palavras. */
function motivoSemResposta(estourou: boolean, codigo?: number | null): string {
  if (estourou) return `A macro passou de ${LIMITE_MS / 60000} minutos e foi interrompida. O arquivo de entrada (logo, STL) pode ser pesado demais.`;
  // 0xC0000005 = acesso inválido à memória (o FreeCAD "crashou"), 0xC00000FD = estouro de pilha
  if (codigo === 3221225477 || codigo === 3221225725 || codigo === -1073741819 || codigo === -1073741571 || codigo === 139)
    return 'O FreeCAD travou e fechou no meio da geração (erro interno da geometria). Costuma ser um arquivo de entrada complicado demais.';
  return `O FreeCAD fechou sem responder${codigo ? ` (código ${codigo})` : ''}.`;
}

const hashDe = (arquivo: string) => crypto.createHash('sha1').update(fs.readFileSync(arquivo)).digest('hex');

export function pastaMacros(): string {
  return lerAjustes().pasta_macros;
}

export function caminhoMacro(nome: string): string {
  return path.join(pastaMacros(), path.basename(nome));
}

/** Descreve uma macro (campos, padrões, formato). O resultado fica em cache enquanto o arquivo não mudar. */
export async function descreverMacro(nome: string): Promise<DescricaoMacro> {
  const arquivo = caminhoMacro(nome);
  const base: DescricaoMacro = {
    arquivo: path.basename(nome),
    nome: path.basename(nome).replace(/\.FCMacro$/i, ''),
    titulo: '',
    resumo: '',
    formato: 'desconhecido',
    campos: [],
    campo_nome: null,
    hash: '',
  };
  if (!fs.existsSync(arquivo)) return { ...base, erro: 'Macro não encontrada na pasta de macros.' };
  const hash = `${hashDe(arquivo)}:${hashDe(RUNNER).slice(0, 8)}`;
  const cache = db.prepare('SELECT hash, descricao FROM macros_cache WHERE arquivo = ?').get(base.arquivo) as
    | { hash: string; descricao: string }
    | undefined;
  if (cache?.hash === hash) {
    try {
      return JSON.parse(cache.descricao) as DescricaoMacro;
    } catch {
      /* refaz */
    }
  }
  const r = await rodar({ comando: 'descrever', macro: arquivo });
  const d: DescricaoMacro = {
    ...base,
    hash,
    formato: r.formato ?? 'desconhecido',
    titulo: (r.titulo as string) || base.nome,
    resumo: (r.resumo as string) || '',
    campos: (r.campos as DescricaoMacro['campos']) ?? [],
    campo_nome: (r.campo_nome as string | null) ?? null,
    erro: r.ok ? undefined : r.erro,
  };
  db.prepare(
    'INSERT INTO macros_cache (arquivo, hash, descricao) VALUES (?, ?, ?) ON CONFLICT(arquivo) DO UPDATE SET hash = excluded.hash, descricao = excluded.descricao',
  ).run(base.arquivo, hash, JSON.stringify(d));
  return d;
}

export async function listarMacros(): Promise<DescricaoMacro[]> {
  const pasta = pastaMacros();
  let arquivos: string[] = [];
  try {
    arquivos = fs.readdirSync(pasta).filter((f) => /\.FCMacro$/i.test(f)).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  } catch {
    return [];
  }
  const saida: DescricaoMacro[] = [];
  for (const a of arquivos) saida.push(await descreverMacro(a));
  return saida;
}

export interface Geracao extends ResultadoGerar {
  ok: boolean;
  erro?: string;
  detalhe?: string;
}

export async function gerarComMacro(macro: string, valores: Record<string, unknown>, destino: string): Promise<Geracao> {
  const arquivo = caminhoMacro(macro);
  if (!fs.existsSync(arquivo)) return { ok: false, erro: 'Macro não encontrada na pasta de macros.', arquivos: [], avisos: [], resumo: '' };
  // Logo vetorizado de foto trava o FreeCAD: a macro recebe uma cópia limpa do SVG.
  const limpo = limparSvgs(valores);
  const r = await rodar({ comando: 'gerar', macro: arquivo, valores: limpo.valores, destino });
  return {
    ok: r.ok,
    erro: r.erro,
    detalhe: r.detalhe,
    arquivos: (r.arquivos as string[]) ?? [],
    avisos: [...limpo.avisos, ...((r.avisos as string[]) ?? [])],
    resumo: (r.resumo as string) ?? '',
  };
}
