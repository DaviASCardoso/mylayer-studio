import fs from 'node:fs';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import type { Destino, PastaImportacao, Produto } from '@mylayer/core';
import { ESTRUTURA, garantirEstrutura, listarArquivos, marcarPasta, pastaLivre } from './arquivos.ts';
import { DADOS } from './config.ts';
import { agora, lerAjustes, tb } from './db.ts';
import { criarProjeto } from './projetos.ts';

const REGISTRO = path.join(DADOS, 'movimentos.json');

interface Movimento {
  lote: string;
  de: string;
  para: string;
  destino: Destino;
  tipo: 'projeto' | 'produto' | null;
  id: number | null;
  quando: string;
}

function lerRegistro(): Movimento[] {
  try {
    return JSON.parse(fs.readFileSync(REGISTRO, 'utf8')) as Movimento[];
  } catch {
    return [];
  }
}

function sugerir(nome: string, pasta: string): { sugestao: Destino; motivo: string; tresmf: string[]; arquivos: number; tamanho: number; alterado: string } {
  const arqs = listarArquivos(pasta, 3);
  const tresmf = arqs.filter((a) => a.ext === '.3mf');
  const tamanho = arqs.reduce((s, a) => s + a.tamanho, 0);
  const alterado = arqs.reduce((m, a) => (a.alterado > m ? a.alterado : m), '');
  const base = { tresmf: tresmf.map((a) => a.caminho), arquivos: arqs.length, tamanho, alterado };
  if (nome.startsWith('_')) return { ...base, sugestao: 'manter', motivo: 'Pasta de ferramentas: fica onde está.' };
  if (!tresmf.length) return { ...base, sugestao: 'acervo', motivo: 'Não tem projeto de fatiamento (3MF).' };
  let subpastas: string[] = [];
  try {
    subpastas = fs.readdirSync(pasta, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
  } catch {
    /* segue */
  }
  const temTestes = subpastas.some((s) => /^(v\d|teste|test|vers|tentativa)/i.test(s));
  if (temTestes) return { ...base, sugestao: 'sob-medida', motivo: 'Tem pastas de teste ou de versão.' };
  if (tresmf.length >= 2) return { ...base, sugestao: 'sob-medida', motivo: `Tem ${tresmf.length} projetos 3MF, parece desenvolvimento.` };
  // O catálogo é para produtos de venda: pasta solta só entra lá se você escolher.
  return { ...base, sugestao: 'acervo', motivo: 'Um projeto só. Troque para Catálogo se for produto de venda.' };
}

export function listarImportacao(): PastaImportacao[] {
  const base = lerAjustes().pasta_trabalho;
  let itens: fs.Dirent[];
  try {
    itens = fs.readdirSync(base, { withFileTypes: true });
  } catch {
    return [];
  }
  return itens
    .filter((d) => d.isDirectory() && !d.name.startsWith('.') && !(ESTRUTURA as readonly string[]).includes(d.name))
    .map((d) => {
      const caminho = path.join(base, d.name);
      return { nome: d.name, caminho, ...sugerir(d.name, caminho) };
    })
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
}

export interface PedidoImportacao {
  nome: string;
  destino: Destino;
  titulo?: string;
}

export function importar(pedidos: PedidoImportacao[]) {
  const base = garantirEstrutura();
  const lote = agora();
  const registro = lerRegistro();
  const feitos: Movimento[] = [];
  const erros: { nome: string; erro: string }[] = [];

  for (const ped of pedidos) {
    if (ped.destino === 'manter') continue;
    const de = path.join(base, path.basename(ped.nome));
    if (!fs.existsSync(de) || (ESTRUTURA as readonly string[]).includes(path.basename(de))) {
      erros.push({ nome: ped.nome, erro: 'Pasta não encontrada.' });
      continue;
    }
    const para = pastaLivre(path.join(base, ped.destino), path.basename(de));
    try {
      fs.renameSync(de, para);
    } catch (e) {
      const cod = (e as NodeJS.ErrnoException).code;
      erros.push({
        nome: ped.nome,
        erro: cod === 'EPERM' || cod === 'EBUSY' ? 'Tem arquivo aberto nessa pasta (Bambu Studio, Explorer?). Feche e tente de novo.' : String(e),
      });
      continue;
    }
    const titulo = (ped.titulo ?? '').trim() || path.basename(de).replace(/[_-]+/g, ' ');
    const mov: Movimento = { lote, de, para, destino: ped.destino, tipo: null, id: null, quando: agora() };
    try {
      if (ped.destino === 'sob-medida') {
        const p = criarProjeto({ titulo, pasta: para, sem_tarefas: true });
        mov.tipo = 'projeto';
        mov.id = p.id;
      } else if (ped.destino === 'catalogo') {
        const tresmf = listarArquivos(para, 3).filter((a) => a.ext === '.3mf' && !/\.gcode\.3mf$/i.test(a.nome));
        const prod = tb<Produto>('produtos').criar({ nome: titulo, tipo: 'fixo', pasta: para, arquivo_fixo: tresmf[0]?.caminho ?? '' });
        marcarPasta(para, { tipo: 'produto', id: prod.id, nome: titulo });
        mov.tipo = 'produto';
        mov.id = prod.id;
      }
    } catch (e) {
      erros.push({ nome: ped.nome, erro: `Movida, mas não cadastrada: ${String(e)}` });
    }
    feitos.push(mov);
  }
  fs.writeFileSync(REGISTRO, JSON.stringify([...registro, ...feitos], null, 2));
  return { movidas: feitos.length, erros, lote };
}

/** Desfaz o último lote: devolve as pastas ao lugar e tira os cadastros criados. */
export function desfazerUltimo() {
  const registro = lerRegistro();
  if (!registro.length) return { desfeitas: 0, erros: [] as { nome: string; erro: string }[] };
  const lote = registro[registro.length - 1].lote;
  const erros: { nome: string; erro: string }[] = [];
  const resto: Movimento[] = [];
  let desfeitas = 0;
  for (const m of registro) {
    if (m.lote !== lote) {
      resto.push(m);
      continue;
    }
    try {
      if (fs.existsSync(m.para) && !fs.existsSync(m.de)) fs.renameSync(m.para, m.de);
      if (m.tipo === 'projeto' && m.id) tb('projetos').apagar(m.id);
      if (m.tipo === 'produto' && m.id) tb('produtos').apagar(m.id);
      desfeitas += 1;
    } catch (e) {
      erros.push({ nome: path.basename(m.de), erro: String(e) });
      resto.push(m);
    }
  }
  fs.writeFileSync(REGISTRO, JSON.stringify(resto, null, 2));
  return { desfeitas, erros };
}

export function rotasImportacao(app: FastifyInstance) {
  app.get('/api/importacao', () => ({ pastas: listarImportacao(), pode_desfazer: lerRegistro().length > 0 }));
  app.post('/api/importacao', (req) => importar((req.body as { pastas: PedidoImportacao[] }).pastas ?? []));
  app.post('/api/importacao/desfazer', () => desfazerUltimo());
}
