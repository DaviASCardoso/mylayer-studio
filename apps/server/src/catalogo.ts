import fs from 'node:fs';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import {
  calcularCusto,
  fichaComFatia,
  limparFaixas,
  precoUnitario,
  type DescricaoMacro,
  type Ficha,
  type Material,
  type Predefinicao,
  type Produto,
  type Projeto,
  type ResultadoCusto,
} from '@mylayer/core';
import { analisar, garantirEstrutura, listarArquivos, marcarPasta, pastaLivre, slug } from './arquivos.ts';
import { lerAjustes, tb } from './db.ts';
import { ErroFatiar, fatiar, montarMesas, prepararPronta, textoFatia, textoMesas, type Montagem } from './fatiador.ts';
import { descreverMacro, gerarComMacro, listarMacros, type Geracao } from './freecad.ts';
import { capaDaPasta, lerOrcamento, precoGrama } from './projetos.ts';

const produtos = tb<Produto>('produtos');

const RAPIDOS = ['nome', 'nomes', 'telefone', 'texto', 'frase', 'idade', 'fonte'];

/** Custo de uma unidade a partir da ficha técnica, com os preços de agora. */
export function custoFicha(ficha: Ficha | null | undefined): ResultadoCusto {
  const f = ficha ?? { filamentos: [], minutos: 0, materiais: [], minutos_trabalho: 0 };
  const materiais = tb<Material>('materiais').todos();
  return calcularCusto(
    {
      filamentos: (f.filamentos ?? []).map((x) => ({ gramas: x.gramas, preco_grama: precoGrama(x.filamento_id) })),
      minutos: f.minutos ?? 0,
      minutos_trabalho: f.minutos_trabalho ?? 0,
      materiais: (f.materiais ?? []).map((m) => {
        const mat = materiais.find((x) => x.id === m.material_id);
        return { qtd: m.qtd, preco_unit: mat ? precoUnitario(mat.preco_pacote, mat.qtd_pacote) : 0 };
      }),
    },
    lerAjustes().custos,
  );
}

export async function criarProduto(n: Partial<Produto> & { nome: string }): Promise<Produto> {
  const nome = (n.nome ?? '').trim();
  if (!nome) throw Object.assign(new Error('Dê um nome ao produto.'), { statusCode: 400 });
  let pasta = n.pasta;
  if (!pasta) {
    pasta = pastaLivre(path.join(garantirEstrutura(), 'catalogo'), slug(nome));
    fs.mkdirSync(pasta, { recursive: true });
  }
  let campos_rapidos = n.campos_rapidos;
  if (!campos_rapidos && n.tipo !== 'fixo' && n.macro) {
    const d = await descreverMacro(n.macro);
    const nomes = d.campos.map((c) => c.nome);
    campos_rapidos = [...new Set([d.campo_nome, ...RAPIDOS].filter((c): c is string => Boolean(c) && nomes.includes(c as string)))];
  }
  const p = produtos.criar({ ...n, nome, pasta, tipo: n.tipo ?? (n.macro ? 'macro' : 'fixo'), campos_rapidos: campos_rapidos ?? [] });
  marcarPasta(pasta, { tipo: 'produto', id: p.id, nome });
  return p;
}

/**
 * Gera uma peça do produto na pasta de destino. Peça pronta: o Bambu Studio monta as mesas
 * com `qtd` unidades a partir do 3MF original (e já fatia). Macro: uma peça por vez.
 */
export async function gerarPeca(p: Produto, valores: Record<string, unknown>, destino: string, qtd = 1): Promise<Geracao> {
  fs.mkdirSync(destino, { recursive: true });
  if (p.tipo === 'fixo') return gerarPronta(p, destino, qtd);
  const r = await gerarComMacro(p.macro, { ...p.valores, ...valores }, destino);
  if (r.ok && !p.capa) {
    const capa = r.arquivos.find((a) => a.toLowerCase().endsWith('.3mf'));
    if (capa) produtos.mudar(p.id, { capa });
  }
  if (r.ok && lerAjustes().fatiar.automatico) await fatiarGeracao(p, r);
  return r;
}

// ---------------------------------------------------------------- peças prontas

/** Nome que dá para usar em arquivo no Windows. */
const nomeArquivo = (t: string) => t.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'peca';

const mtime = (c: string) => Math.round(fs.statSync(c).mtimeMs);

/** Quantas cópias cabem na mesa, se já se sabe e o 3MF não mudou desde então. */
function cabemDe(p: Produto): number | null {
  const m = p.mesa;
  if (!m || !p.arquivo_fixo || m.arquivo !== p.arquivo_fixo || !fs.existsSync(p.arquivo_fixo)) return null;
  return m.mtime === mtime(p.arquivo_fixo) ? m.cabem : null;
}

function guardarCapacidade(p: Produto, t: Montagem) {
  if (t.cabem && t.cabem !== cabemDe(p)) produtos.mudar(p.id, { mesa: { arquivo: p.arquivo_fixo, mtime: mtime(p.arquivo_fixo), cabem: t.cabem } });
}

async function montarPronta(p: Produto, destino: string, qtd: number): Promise<Montagem> {
  if (!p.arquivo_fixo || !fs.existsSync(p.arquivo_fixo)) throw new ErroFatiar('Esta peça não tem um 3MF. Escolha o arquivo na página dela.');
  const t = await montarMesas({
    arquivo: p.arquivo_fixo,
    porArquivo: p.unidades_arquivo || 1,
    qtd,
    cabem: cabemDe(p),
    destino,
    nome: nomeArquivo(p.nome),
  });
  guardarCapacidade(p, t);
  return t;
}

/** Gramas e minutos de uma unidade do pedido (as que sobram entram no custo das pedidas). */
const porUnidade = (t: Montagem, qtd: number) => ({ gramas: Math.round((t.gramas / qtd) * 100) / 100, minutos: t.minutos / qtd });

async function gerarPronta(p: Produto, destino: string, qtd: number): Promise<Geracao> {
  const n = Math.max(1, Math.floor(qtd) || 1);
  try {
    const t = await montarPronta(p, destino, n);
    const u = porUnidade(t, n);
    return {
      ok: true,
      arquivos: t.mesas.flatMap((m) => [m.projeto, m.fatiado]),
      avisos: t.avisos,
      resumo: textoMesas(t, n),
      mesas: t.mesas,
      fatiado: { arquivo: t.mesas[0].fatiado, gramas: u.gramas, minutos: u.minutos, pausas: t.pausas, processo: 'configurações do 3MF', filamento: '', avisos: t.avisos },
    };
  } catch (e) {
    return { ok: false, erro: e instanceof ErroFatiar ? e.message : String(e), arquivos: [], avisos: [], resumo: '' };
  }
}

/** Mede uma unidade (uma cópia do 3MF) e devolve a ficha com os gramas e o tempo dela. */
async function medirPronta(p: Produto) {
  const u = Math.max(1, p.unidades_arquivo || 1);
  const t = await montarPronta(p, path.join(p.pasta, 'amostra'), u);
  const un = porUnidade(t, u);
  return { montagem: t, ficha: fichaComFatia(p.ficha, un.gramas, un.minutos), ...un };
}

/** Troca o 3MF de uma peça pronta e mede de novo. Devolve os avisos do caminho. */
async function trocarArquivoPronta(p: Produto, origem: string): Promise<string[]> {
  const prep = await prepararPronta(origem, p.pasta, p.perfil_fatia);
  const atual = produtos.mudar(p.id, { arquivo_fixo: prep.arquivo, mesa: null, capa: '' })!;
  const avisos = [...prep.avisos];
  try {
    const m = await medirPronta(atual);
    // Ficha nova só quando ainda não tem tempo: a que você ajustou à mão não é apagada.
    if (!atual.ficha?.minutos) produtos.mudar(p.id, { ficha: m.ficha });
    avisos.push(...m.montagem.avisos);
  } catch (e) {
    avisos.push(`Não consegui medir no Bambu Studio: ${e instanceof Error ? e.message : String(e)}`);
  }
  return avisos;
}

/** Fatia o 3MF que acabou de sair. Se não der, a peça continua gerada e vem um aviso. */
async function fatiarGeracao(p: Produto, r: Geracao): Promise<void> {
  const tresmf = r.arquivos.find((a) => /\.3mf$/i.test(a) && !/\.gcode\.3mf$/i.test(a));
  if (!tresmf) return;
  try {
    const f = await fatiar(tresmf, p.perfil_fatia);
    r.fatiado = f;
    r.arquivos = [...r.arquivos.filter((a) => a !== f.arquivo), f.arquivo];
    r.avisos = [...r.avisos, ...f.avisos];
    r.resumo = [r.resumo, textoFatia(f)].filter(Boolean).join('\n\n');
  } catch (e) {
    r.fatiado = null;
    r.avisos = [...r.avisos, `Não fatiei sozinho: ${e instanceof ErroFatiar ? e.message : String(e)}`];
  }
}

/** O 3MF que representa o produto: a amostra mais nova, a capa ou o 3MF pronto. */
function tresmfDoProduto(p: Produto): string | null {
  const amostras = fs.existsSync(path.join(p.pasta, 'amostra'))
    ? listarArquivos(path.join(p.pasta, 'amostra'), 0)
        .filter((a) => a.ext === '.3mf' && !/\.gcode\.3mf$/i.test(a.nome))
        .sort((a, b) => b.alterado.localeCompare(a.alterado))
    : [];
  const candidatos = [amostras[0]?.caminho, p.capa, p.arquivo_fixo].filter((c): c is string => Boolean(c));
  return candidatos.find((c) => !/\.gcode\.3mf$/i.test(c) && fs.existsSync(c)) ?? null;
}

/** Lê gramas e tempo do arquivo fatiado (.gcode.3mf) mais recente de uma pasta. */
function lerFatiado(pasta: string): Pick<Ficha, 'filamentos' | 'minutos'> | null {
  const fatiados = listarArquivos(pasta, 3)
    .filter((a) => /\.gcode\.3mf$/i.test(a.nome))
    .sort((a, b) => b.alterado.localeCompare(a.alterado));
  for (const a of fatiados) {
    try {
      const { info } = analisar(a.caminho);
      if (!info.fatiado) continue;
      const usados = info.filamentos.filter((f) => (f.gramas ?? 0) > 0);
      return {
        filamentos: usados.length
          ? usados.map((f) => ({ filamento_id: null, gramas: Math.round((f.gramas ?? 0) * 10) / 10 }))
          : [{ filamento_id: null, gramas: info.gramas ?? 0 }],
        minutos: Math.round((info.segundos ?? 0) / 60),
      };
    } catch {
      /* tenta o próximo */
    }
  }
  return null;
}

async function detalhar(id: number) {
  const p = produtos.um(id);
  if (!p) return undefined;
  let descricao: DescricaoMacro | null = null;
  if (p.tipo === 'macro' && p.macro) descricao = await descreverMacro(p.macro);
  const pasta_existe = Boolean(p.pasta) && fs.existsSync(p.pasta);
  return {
    ...p,
    descricao,
    predefinicoes: tb<Predefinicao>('predefinicoes').todos('produto_id = ?', [id], 'nome COLLATE NOCASE'),
    pasta_existe,
    arquivos: pasta_existe ? listarArquivos(p.pasta, 3) : [],
    custo: custoFicha(p.ficha),
  };
}

export function rotasCatalogo(app: FastifyInstance) {
  app.get('/api/macros', () => listarMacros());

  app.get('/api/produtos', () =>
    produtos.todos('', [], 'ativo DESC, nome COLLATE NOCASE').map((p) => ({ ...p, custo: custoFicha(p.ficha) })),
  );

  app.post('/api/produtos', async (req) => {
    const p = await criarProduto(req.body as Partial<Produto> & { nome: string });
    // Uma peça de amostra com os padrões da macro: vira a capa do produto e, fatiada, enche a ficha.
    if (p.tipo === 'macro') {
      void gerarPeca(p, {}, path.join(p.pasta, 'amostra'))
        .then((r) => {
          const atual = produtos.um(p.id);
          if (r.fatiado && atual && !atual.ficha?.minutos) produtos.mudar(p.id, { ficha: fichaComFatia(atual.ficha, r.fatiado.gramas, r.fatiado.minutos) });
        })
        .catch(() => {});
    }
    return detalhar(p.id);
  });

  app.get('/api/produtos/:id', async (req, reply) => {
    const d = await detalhar(Number((req.params as { id: string }).id));
    return d ?? reply.code(404).send({ erro: 'Produto não encontrado.' });
  });

  app.put('/api/produtos/:id', async (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    const corpo = req.body as Record<string, unknown>;
    if ('faixas' in corpo) corpo.faixas = limparFaixas(corpo.faixas);
    if ('acompanha' in corpo) corpo.acompanha = (Array.isArray(corpo.acompanha) ? corpo.acompanha : []).map((x) => String(x).trim()).filter(Boolean);
    if ('unidades_arquivo' in corpo) corpo.unidades_arquivo = Math.max(1, Math.floor(Number(corpo.unidades_arquivo)) || 1);
    // Outro 3MF: quanto cabe na mesa precisa ser medido de novo.
    if ('arquivo_fixo' in corpo) corpo.mesa = null;
    const p = produtos.mudar(id, corpo);
    if (!p) return reply.code(404).send({ erro: 'Produto não encontrado.' });
    return detalhar(id);
  });

  // Tira o produto do catálogo. A pasta e os arquivos continuam no disco.
  app.delete('/api/produtos/:id', (req) => {
    produtos.apagar(Number((req.params as { id: string }).id));
    return { ok: true };
  });

  app.post('/api/produtos/:id/gerar', async (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    const p = produtos.um(id);
    if (!p) return reply.code(404).send({ erro: 'Produto não encontrado.' });
    const { valores = {}, nomes } = req.body as { valores?: Record<string, unknown>; nomes?: string[] };
    const destino = path.join(p.pasta, 'avulsos');
    const lista = (nomes ?? []).map((n) => n.trim()).filter(Boolean);
    if (p.tipo === 'fixo') {
      const qtd = Math.max(1, Math.floor(Number((req.body as { qtd?: number }).qtd)) || 1);
      return [{ nome: '', ...(await gerarPeca(p, {}, destino, qtd)) }];
    }
    if (!lista.length) return [{ nome: '', ...(await gerarPeca(p, valores, destino)) }];

    const d = await descreverMacro(p.macro);
    const campo = d.campos.find((c) => c.nome === d.campo_nome);
    if (!campo) return reply.code(400).send({ erro: 'Esta macro não tem um campo de nome para gerar em lote.' });
    // Macro que aceita vários nomes de uma vez: tudo sai junto, numa mesa só.
    if ((campo as { multilinha?: boolean }).multilinha) {
      return [{ nome: lista.join(', '), ...(await gerarPeca(p, { ...valores, [campo.nome]: lista.join('\n') }, destino)) }];
    }
    const saida = [];
    for (const nome of lista) saida.push({ nome, ...(await gerarPeca(p, { ...valores, [campo.nome]: nome }, destino)) });
    return saida;
  });

  app.get('/api/produtos/:id/fatiado', (req, reply) => {
    const p = produtos.um(Number((req.params as { id: string }).id));
    if (!p) return reply.code(404).send({ erro: 'Produto não encontrado.' });
    const f = p.pasta && fs.existsSync(p.pasta) ? lerFatiado(p.pasta) : null;
    return f ?? reply.code(404).send({ erro: 'Não achei arquivo fatiado (.gcode.3mf) na pasta do produto. No Bambu Studio: fatie e use "Exportar arquivo fatiado da mesa".' });
  });

  // Fatia a amostra do produto agora e devolve a ficha com gramas e tempo (a tela decide se salva).
  app.post('/api/produtos/:id/fatiar', async (req, reply) => {
    const p = produtos.um(Number((req.params as { id: string }).id));
    if (!p) return reply.code(404).send({ erro: 'Produto não encontrado.' });
    const perfil = (req.body ?? {}) as { processo?: string; filamento?: string };
    if (p.tipo === 'fixo') {
      try {
        const m = await medirPronta(p);
        return {
          arquivo: m.montagem.mesas[0].fatiado,
          gramas: m.gramas,
          minutos: Math.round(m.minutos),
          pausas: m.montagem.pausas,
          processo: 'configurações do 3MF',
          filamento: '',
          avisos: m.montagem.avisos,
          ficha: m.ficha,
        };
      } catch (e) {
        if (e instanceof ErroFatiar) return reply.code(422).send({ erro: e.message });
        throw e;
      }
    }
    const alvo = tresmfDoProduto(p);
    if (!alvo) return reply.code(400).send({ erro: 'O produto ainda não tem um 3MF. Gere uma peça primeiro.' });
    try {
      const f = await fatiar(alvo, { processo: perfil.processo || p.perfil_fatia?.processo, filamento: perfil.filamento || p.perfil_fatia?.filamento });
      return { ...f, ficha: fichaComFatia(p.ficha, f.gramas, f.minutos) };
    } catch (e) {
      if (e instanceof ErroFatiar) return reply.code(422).send({ erro: e.message });
      throw e;
    }
  });

  // Peça pronta nova: o 3MF vem de qualquer pasta do PC (a janela do Windows) e é copiado para a pasta do produto.
  app.post('/api/prontas', async (req, reply) => {
    const b = (req.body ?? {}) as { nome?: string; arquivo?: string; unidades_arquivo?: number; preco?: number; acompanha?: string[] };
    const origem = typeof b.arquivo === 'string' ? b.arquivo.trim().replace(/^"(.*)"$/, '$1') : '';
    if (!origem || !/\.3mf$/i.test(origem)) return reply.code(400).send({ erro: 'Escolha o 3MF da peça.' });
    if (!fs.existsSync(origem)) return reply.code(400).send({ erro: 'Não achei esse 3MF. Ele foi movido?' });
    const nome = (b.nome ?? '').trim() || path.basename(origem).replace(/(\.gcode)?\.3mf$/i, '');
    const p = await criarProduto({
      nome,
      tipo: 'fixo',
      unidades_arquivo: Math.max(1, Math.floor(Number(b.unidades_arquivo)) || 1),
      preco: Number(b.preco) > 0 ? Number(b.preco) : 0,
      acompanha: (b.acompanha ?? []).map((x) => String(x).trim()).filter(Boolean),
    });
    let avisos: string[];
    try {
      avisos = await trocarArquivoPronta(p, origem);
    } catch (e) {
      avisos = [`Não consegui usar o 3MF: ${e instanceof Error ? e.message : String(e)}`];
    }
    return { ...(await detalhar(p.id)), avisos };
  });

  app.post('/api/produtos/:id/arquivo', async (req, reply) => {
    const p = produtos.um(Number((req.params as { id: string }).id));
    if (!p || p.tipo !== 'fixo') return reply.code(404).send({ erro: 'Peça pronta não encontrada.' });
    const origem = String((req.body as { arquivo?: string } | null)?.arquivo ?? '').trim().replace(/^"(.*)"$/, '$1');
    if (!origem) return reply.code(400).send({ erro: 'Escolha o 3MF da peça.' });
    try {
      const avisos = await trocarArquivoPronta(p, origem);
      return { ...(await detalhar(p.id)), avisos };
    } catch (e) {
      if (e instanceof ErroFatiar) return reply.code(422).send({ erro: e.message });
      throw e;
    }
  });

  // Projeto sob medida que deu certo vira produto do catálogo (cópia do 3MF mais recente da pasta).
  app.post('/api/projetos/:id/virar-produto', async (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    const proj = tb<Projeto>('projetos').um(id);
    if (!proj) return reply.code(404).send({ erro: 'Projeto não encontrado.' });
    const orc = lerOrcamento(proj.orcamento);
    const boa = capaDaPasta(proj.pasta);
    if (!boa || boa.ext !== '.3mf') return reply.code(400).send({ erro: 'A pasta do projeto ainda não tem um 3MF para virar produto.' });
    const p = await criarProduto({ nome: proj.titulo, tipo: 'fixo', preco: Math.round((proj.valor / orc.qtd) * 100) / 100 });
    const alvo = path.join(p.pasta, boa.nome);
    fs.copyFileSync(boa.caminho, alvo);
    // Gramas e tempo de uma peça: o total da produção final dividido pela quantidade.
    const ficha: Ficha = {
      filamentos: orc.final_gramas ? [{ filamento_id: orc.final_filamento_id, gramas: Math.round((orc.final_gramas / orc.qtd) * 10) / 10 }] : [],
      minutos: orc.final_minutos ? Math.round(orc.final_minutos / orc.qtd) : 0,
      materiais: orc.materiais,
      minutos_trabalho: 0,
    };
    produtos.mudar(p.id, { arquivo_fixo: alvo, ficha, obs: `Nasceu do projeto ${proj.codigo}.` });
    return detalhar(p.id);
  });
}
