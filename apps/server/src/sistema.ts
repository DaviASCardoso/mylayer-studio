import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import type { Ajustes, Estado } from '@mylayer/core';
import { analisar, exigirPermitido, garantirEstrutura, miniaturaEmCache, salvarMiniatura, tipoMime } from './arquivos.ts';
import { VERSAO } from './config.ts';
import { lerAjustes, salvarAjustes, tb } from './db.ts';

const existe = (p: string) => Boolean(p) && fs.existsSync(p);

export function estado(): Estado {
  const ajustes = lerAjustes();
  return {
    ajustes,
    ok: {
      pasta_trabalho: existe(ajustes.pasta_trabalho),
      pasta_macros: existe(ajustes.pasta_macros),
      freecadcmd: existe(ajustes.freecadcmd),
      bambu: existe(ajustes.bambu),
    },
    versao: VERSAO,
  };
}

function soltar(comando: string, args: string[]) {
  const filho = spawn(comando, args, { detached: true, stdio: 'ignore', windowsHide: false });
  filho.on('error', () => {});
  filho.unref();
}

/** "SVG (*.svg);;Imagens (*.png *.jpg)" (filtro do Qt, como as macros escrevem) -> filtro do Windows. */
export function filtroWindows(filtro: string | undefined): string {
  const partes: string[] = [];
  for (const trecho of (filtro ?? '').split(';;')) {
    const m = trecho.match(/^(.*?)\(([^)]*)\)\s*$/);
    const padroes = (m ? m[2] : trecho).trim().split(/\s+/).filter((x) => /^\*/.test(x));
    if (!padroes.length) continue;
    const nome = (m ? m[1] : '').trim() || padroes.join(', ');
    partes.push(`${nome} (${padroes.join(', ')})|${padroes.join(';')}`);
  }
  if (!partes.some((p) => p.endsWith('|*.*'))) partes.push('Todos os arquivos (*.*)|*.*');
  return partes.join('|');
}

const SCRIPT_ESCOLHER = `
[Console]::OutputEncoding = [Text.Encoding]::UTF8
Add-Type -AssemblyName System.Windows.Forms
$dono = New-Object System.Windows.Forms.Form
$dono.TopMost = $true
$d = New-Object System.Windows.Forms.OpenFileDialog
$d.Title = $env:MYLAYER_TITULO
$d.Filter = $env:MYLAYER_FILTRO
$d.RestoreDirectory = $true
if ($env:MYLAYER_INICIAL -and (Test-Path -LiteralPath $env:MYLAYER_INICIAL)) {
  $item = Get-Item -LiteralPath $env:MYLAYER_INICIAL
  if ($item.PSIsContainer) { $d.InitialDirectory = $item.FullName } else { $d.InitialDirectory = $item.DirectoryName; $d.FileName = $item.Name }
}
if ($d.ShowDialog($dono) -eq [System.Windows.Forms.DialogResult]::OK) { [Console]::Out.Write($d.FileName) }
$dono.Dispose()
`;

/** Abre a janela "Abrir arquivo" do Windows (o servidor roda no próprio PC) e devolve o caminho escolhido, ou '' se cancelar. */
function escolherArquivo(titulo: string, filtro: string, inicial: string): Promise<string> {
  return new Promise((ok, falha) => {
    // -EncodedCommand: pela entrada padrão (-Command -) o PowerShell corta os blocos de várias linhas e a janela nem abre.
    const codificado = Buffer.from(SCRIPT_ESCOLHER, 'utf16le').toString('base64');
    const filho = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-STA', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', codificado], {
      env: { ...process.env, MYLAYER_TITULO: titulo, MYLAYER_FILTRO: filtro, MYLAYER_INICIAL: inicial },
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let saida = '';
    let erro = '';
    filho.stdout.setEncoding('utf8').on('data', (t: string) => (saida += t));
    filho.stderr.setEncoding('utf8').on('data', (t: string) => (erro += t));
    filho.on('error', falha);
    filho.on('close', (codigo) => (codigo === 0 ? ok(saida.trim()) : falha(new Error(erro.trim() || `PowerShell saiu com código ${codigo}`))));
  });
}

let escolhendo = false;

/** Tabelas simples, editadas direto pela interface. */
const CRUD = new Set(['clientes', 'filamentos', 'materiais', 'canais', 'tarefas', 'predefinicoes']);

export function rotasSistema(app: FastifyInstance) {
  app.get('/api/estado', () => estado());

  app.put('/api/ajustes', (req, reply) => {
    const novos = req.body as Partial<Ajustes>;
    if (novos.pasta_trabalho) {
      // Só aceita uma pasta de trabalho que dê para criar: evita salvar um caminho digitado errado.
      try {
        if (!path.isAbsolute(novos.pasta_trabalho)) throw new Error('relativo');
        fs.mkdirSync(novos.pasta_trabalho, { recursive: true });
      } catch {
        return reply.code(400).send({ erro: 'Não consegui usar essa pasta de trabalho. Confira o caminho (ex.: D:\\fatiamentos).' });
      }
    }
    salvarAjustes(novos);
    if (novos.pasta_trabalho) garantirEstrutura();
    return estado();
  });

  app.post('/api/abrir', (req, reply) => {
    const { caminho, com } = req.body as { caminho: string; com: 'pasta' | 'bambu' | 'freecad' | 'padrao' };
    const alvo = exigirPermitido(caminho);
    if (!fs.existsSync(alvo)) return reply.code(404).send({ erro: 'Esse arquivo não está mais na pasta.' });
    const a = lerAjustes();
    if (com === 'pasta') {
      if (fs.statSync(alvo).isDirectory()) soltar('explorer.exe', [alvo]);
      else soltar('explorer.exe', [`/select,${alvo}`]);
    } else if (com === 'bambu') {
      if (!existe(a.bambu)) return reply.code(400).send({ erro: 'Bambu Studio não encontrado. Confira o caminho em Ajustes.' });
      soltar(a.bambu, [alvo]);
    } else if (com === 'freecad') {
      if (!existe(a.freecad)) return reply.code(400).send({ erro: 'FreeCAD não encontrado. Confira o caminho em Ajustes.' });
      soltar(a.freecad, [alvo]);
    } else {
      soltar('cmd.exe', ['/c', 'start', '""', alvo]);
    }
    return { ok: true };
  });

  // Campo de arquivo das macros (logo SVG, STL base, fonte): escolhe no PC e devolve o caminho completo.
  app.post('/api/escolher-arquivo', async (req, reply) => {
    if (escolhendo) return reply.code(409).send({ erro: 'Já tem uma janela de escolher arquivo aberta. Veja na barra de tarefas.' });
    const { titulo, filtro, inicial } = (req.body ?? {}) as { titulo?: string; filtro?: string; inicial?: string };
    escolhendo = true;
    try {
      const caminho = await escolherArquivo(titulo || 'Escolher arquivo', filtroWindows(filtro), inicial || '');
      return { caminho };
    } catch (e) {
      return reply.code(500).send({ erro: `Não consegui abrir a janela de arquivos: ${(e as Error).message}` });
    } finally {
      escolhendo = false;
    }
  });

  app.get('/api/arquivo', (req, reply) => {
    const alvo = exigirPermitido((req.query as { caminho?: string }).caminho);
    if (!fs.existsSync(alvo) || !fs.statSync(alvo).isFile()) return reply.code(404).send({ erro: 'Arquivo não encontrado.' });
    return reply.header('cache-control', 'no-cache').type(tipoMime(alvo)).send(fs.createReadStream(alvo));
  });

  app.get('/api/info3mf', (req, reply) => {
    const alvo = exigirPermitido((req.query as { caminho?: string }).caminho);
    if (!fs.existsSync(alvo)) return reply.code(404).send({ erro: 'Arquivo não encontrado.' });
    const an = analisar(alvo);
    return { info: an.info, tem_miniatura: Boolean(an.miniatura) };
  });

  app.get('/api/miniatura', (req, reply) => {
    const alvo = exigirPermitido((req.query as { caminho?: string }).caminho);
    if (!fs.existsSync(alvo)) return reply.code(404).send({ erro: 'Arquivo não encontrado.' });
    let png: string | null = null;
    try {
      png = path.extname(alvo).toLowerCase() === '.3mf' ? analisar(alvo).miniatura : miniaturaEmCache(alvo);
    } catch {
      png = null;
    }
    if (!png) return reply.code(404).send({ erro: 'Sem miniatura.' });
    return reply.header('cache-control', 'no-cache').type('image/png').send(fs.createReadStream(png));
  });

  app.put('/api/miniatura', (req, reply) => {
    const alvo = exigirPermitido((req.query as { caminho?: string }).caminho);
    const corpo = req.body as Buffer;
    if (!fs.existsSync(alvo) || !Buffer.isBuffer(corpo) || !corpo.length) return reply.code(400).send({ erro: 'Nada para salvar.' });
    salvarMiniatura(alvo, corpo);
    return { ok: true };
  });

  app.get('/api/t/:tabela', (req, reply) => {
    const { tabela } = req.params as { tabela: string };
    if (!CRUD.has(tabela)) return reply.code(404).send({ erro: 'Tabela desconhecida.' });
    return tb(tabela).todos();
  });

  app.post('/api/t/:tabela', (req, reply) => {
    const { tabela } = req.params as { tabela: string };
    if (!CRUD.has(tabela)) return reply.code(404).send({ erro: 'Tabela desconhecida.' });
    return tb(tabela).criar(req.body as Record<string, unknown>);
  });

  app.put('/api/t/:tabela/:id', (req, reply) => {
    const { tabela, id } = req.params as { tabela: string; id: string };
    if (!CRUD.has(tabela)) return reply.code(404).send({ erro: 'Tabela desconhecida.' });
    const r = tb(tabela).mudar(Number(id), req.body as Record<string, unknown>);
    return r ?? reply.code(404).send({ erro: 'Registro não encontrado.' });
  });

  app.delete('/api/t/:tabela/:id', (req, reply) => {
    const { tabela, id } = req.params as { tabela: string; id: string };
    if (!CRUD.has(tabela)) return reply.code(404).send({ erro: 'Tabela desconhecida.' });
    tb(tabela).apagar(Number(id));
    return { ok: true };
  });
}
