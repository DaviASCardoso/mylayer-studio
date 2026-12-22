import fs from 'node:fs';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import {
  analisarPreco,
  fichaComFatia,
  precoPorQuantidade,
  SEM_TAXAS,
  type Canal,
  type Ficha,
  type Item,
  type Pedido,
  type PedidoResumo,
  type Produto,
  type Projeto,
} from '@mylayer/core';
import { garantirEstrutura, marcarPasta, pastaLivre, slug } from './arquivos.ts';
import { custoFicha, gerarPeca } from './catalogo.ts';
import { moverRegistro } from './fatiador.ts';
import { agora, db, ler, proximoCodigo, tb } from './db.ts';
import { clientePorNome, listarProjetos } from './projetos.ts';

const pedidos = tb<Pedido>('pedidos');
const itens = tb<Item>('itens');
const produtos = tb<Produto>('produtos');

const SQL = `SELECT d.*, c.nome AS cliente_nome, k.nome AS canal_nome
  FROM pedidos d LEFT JOIN clientes c ON c.id = d.cliente_id LEFT JOIN canais k ON k.id = d.canal_id`;

function montar(linha: unknown): PedidoResumo {
  const p = ler<PedidoResumo>('pedidos', linha);
  p.itens = itens.todos('pedido_id = ?', [p.id]);
  p.total = Math.round(p.itens.reduce((s, i) => s + i.qtd * i.preco_unit, 0) * 100) / 100;
  return p;
}

/**
 * Preço por quantidade: os itens do mesmo produto no pedido somam a quantidade
 * (10 chaveiros, cada um com um nome, contam como 10). Item com preço digitado à mão
 * não muda; pedido enviado ou cancelado também não.
 */
function reprecificar(pedido_id: number, produto_id: number | null | undefined) {
  const pedido = pedidos.um(pedido_id);
  const produto = produto_id ? produtos.um(produto_id) : undefined;
  if (!pedido || !produto || pedido.status === 'enviado' || pedido.status === 'cancelado') return;
  const doProduto = itens.todos('pedido_id = ? AND produto_id = ?', [pedido_id, produto.id]);
  const qtd = doProduto.reduce((s, i) => s + i.qtd, 0);
  const { preco } = precoPorQuantidade(produto.preco, produto.faixas, qtd);
  for (const i of doProduto) if (!i.preco_manual && i.preco_unit !== preco) itens.mudar(i.id, { preco_unit: preco });
}

const listar = () => db.prepare(`${SQL} ORDER BY d.id DESC`).all().map(montar);
const um = (id: number) => {
  const l = db.prepare(`${SQL} WHERE d.id = ?`).get(id);
  return l ? montar(l) : undefined;
};

function criarPedido(n: { cliente_nome?: string; cliente_id?: number | null; canal_id?: number | null; prazo?: string | null; obs?: string }) {
  const codigo = proximoCodigo('pedido');
  const cliente_id = n.cliente_id ?? clientePorNome(n.cliente_nome);
  const base = path.join(garantirEstrutura(), 'pedidos');
  const pasta = pastaLivre(base, `${codigo}${n.cliente_nome?.trim() ? ' ' + slug(n.cliente_nome, 30) : ''}`);
  fs.mkdirSync(pasta, { recursive: true });
  const canal = n.canal_id ?? (db.prepare('SELECT id FROM canais WHERE ativo = 1 ORDER BY id LIMIT 1').get() as { id: number } | undefined)?.id ?? null;
  const p = pedidos.criar({ codigo, cliente_id, canal_id: canal, prazo: n.prazo || null, obs: n.obs ?? '', pasta });
  marcarPasta(pasta, { tipo: 'pedido', id: p.id, codigo });
  return p;
}

function descreverItem(produto: Produto | undefined, valores: Record<string, unknown>): string {
  if (!produto) return '';
  const nome = ['nome', 'nomes', 'texto', 'frase'].map((k) => valores[k]).find((v) => typeof v === 'string' && v.trim());
  return nome ? `${produto.nome} · ${String(nome).split('\n').join(', ')}` : produto.nome;
}

/** Depois de mexer nos itens, o status do pedido acompanha: tudo impresso = pronto. */
function acompanhar(pedido_id: number) {
  const p = pedidos.um(pedido_id);
  if (!p || p.status === 'enviado' || p.status === 'cancelado') return;
  const lista = itens.todos('pedido_id = ?', [pedido_id]);
  if (!lista.length) return;
  const impressos = lista.filter((i) => i.status === 'impresso').length;
  const novo = impressos === lista.length ? 'pronto' : impressos > 0 ? 'producao' : p.status === 'pronto' ? 'producao' : p.status;
  if (novo !== p.status) pedidos.mudar(pedido_id, { status: novo });
}

function criarItem(pedido_id: number, n: Partial<Item>): Item {
  const produto = n.produto_id ? produtos.um(n.produto_id) : undefined;
  const projeto = n.projeto_id ? tb<Projeto>('projetos').um(n.projeto_id) : undefined;
  const valores = n.valores ?? {};
  const tipo = produto ? 'produto' : projeto ? 'projeto' : 'avulso';
  const item = itens.criar({
    pedido_id,
    tipo,
    produto_id: produto?.id ?? null,
    projeto_id: projeto?.id ?? null,
    descricao: n.descricao?.trim() || descreverItem(produto, valores) || projeto?.titulo || 'Item',
    qtd: Number(n.qtd) > 0 ? Number(n.qtd) : 1,
    // Produto sem preço digitado: quem dá o preço é a tabela por quantidade (logo abaixo).
    preco_unit: n.preco_unit ?? produto?.preco ?? (projeto ? Math.round((projeto.valor / (projeto.orcamento?.qtd || 1)) * 100) / 100 : 0),
    preco_manual: !produto || n.preco_unit != null,
    valores,
    ficha: produto?.ficha ?? null,
    status: produto ? 'a_gerar' : 'a_imprimir',
  });
  reprecificar(pedido_id, item.produto_id);
  acompanhar(pedido_id);
  return itens.um(item.id)!;
}

const usosCliente = (cliente_id: number) =>
  (db.prepare('SELECT (SELECT count(*) FROM pedidos WHERE cliente_id = ?) + (SELECT count(*) FROM projetos WHERE cliente_id = ?) AS n').get(cliente_id, cliente_id) as { n: number }).n;

/**
 * Corrige o cliente do pedido. Nome digitado errado num cliente que só aparece neste pedido:
 * o cadastro é renomeado (fica com o contato e as notas). Senão, o pedido passa para o
 * cliente com o nome novo, e o antigo some se ficou sem pedido, sem projeto e sem anotação.
 */
function trocarCliente(pedido: Pedido, nome: string): number | null {
  const antigo = pedido.cliente_id ? (db.prepare('SELECT * FROM clientes WHERE id = ?').get(pedido.cliente_id) as { id: number; nome: string; contato: string; obs: string } | undefined) : undefined;
  const existente = nome ? (db.prepare('SELECT id FROM clientes WHERE lower(nome) = lower(?)').get(nome) as { id: number } | undefined) : undefined;
  if (nome && antigo && (!existente || existente.id === antigo.id) && usosCliente(antigo.id) <= 1) {
    db.prepare('UPDATE clientes SET nome = ? WHERE id = ?').run(nome, antigo.id);
    return antigo.id;
  }
  const novo = nome ? clientePorNome(nome) : null;
  if (antigo && novo !== antigo.id) {
    db.prepare('UPDATE pedidos SET cliente_id = ? WHERE id = ?').run(novo, pedido.id);
    if (usosCliente(antigo.id) === 0 && !antigo.contato && !antigo.obs) db.prepare('DELETE FROM clientes WHERE id = ?').run(antigo.id);
  }
  return novo;
}

/** A pasta do pedido leva o nome do cliente ("2026-005 Joao"). Acompanha a correção, se der. */
function renomearPasta(pedido: Pedido, nome: string): string | null {
  const de = pedido.pasta;
  if (!de || !fs.existsSync(de)) return null;
  // Só mexe em pasta que o Studio criou: "<código>" ou "<código> <cliente>" (com " (2)" opcional).
  const base = path.basename(de);
  if (!base.startsWith(pedido.codigo)) return null;
  const desejado = `${pedido.codigo}${nome ? ' ' + slug(nome, 30) : ''}`;
  if (base === desejado || base.replace(/ \(\d+\)$/, '') === desejado) return null;
  const para = pastaLivre(path.dirname(de), desejado);
  try {
    fs.renameSync(de, para);
  } catch {
    return `A pasta continua como "${base}": algum arquivo dela está aberto (no Bambu Studio ou no Explorer). Feche e salve o nome de novo para renomear.`;
  }
  const trocar = (c: string) => (c.toLowerCase().startsWith(de.toLowerCase() + path.sep) ? para + c.slice(de.length) : c);
  pedidos.mudar(pedido.id, { pasta: para });
  for (const i of itens.todos('pedido_id = ?', [pedido.id])) {
    if (i.arquivos.some((c) => trocar(c) !== c)) itens.mudar(i.id, { arquivos: i.arquivos.map(trocar) });
  }
  moverRegistro(de, para);
  return null;
}

const mesAtual = () => agora().slice(0, 7);
const hoje = () => agora().slice(0, 10);

export function rotasPedidos(app: FastifyInstance) {
  app.get('/api/pedidos', () => listar());

  app.post('/api/pedidos', (req) => um(criarPedido(req.body as Parameters<typeof criarPedido>[0]).id));

  app.get('/api/pedidos/:id', (req, reply) => um(Number((req.params as { id: string }).id)) ?? reply.code(404).send({ erro: 'Pedido não encontrado.' }));

  app.put('/api/pedidos/:id', (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    const corpo = { ...(req.body as Record<string, unknown>) };
    const atual = pedidos.um(id);
    if (!atual) return reply.code(404).send({ erro: 'Pedido não encontrado.' });
    const avisos: string[] = [];
    if ('cliente_nome' in corpo) {
      const nome = typeof corpo.cliente_nome === 'string' ? corpo.cliente_nome.trim() : '';
      corpo.cliente_id = trocarCliente(atual, nome);
      delete corpo.cliente_nome;
      const aviso = renomearPasta(atual, nome);
      if (aviso) avisos.push(aviso);
    }
    delete corpo.codigo;
    delete corpo.pasta;
    if (corpo.status === 'enviado') corpo.concluido_em = agora();
    if (corpo.status && corpo.status !== 'enviado') corpo.concluido_em = null;
    pedidos.mudar(id, corpo);
    return { ...um(id)!, avisos };
  });

  // Tira o pedido do app. A pasta com os arquivos gerados continua no disco.
  app.delete('/api/pedidos/:id', (req) => {
    pedidos.apagar(Number((req.params as { id: string }).id));
    return { ok: true };
  });

  app.post('/api/pedidos/:id/itens', (req, reply) => {
    const pedido_id = Number((req.params as { id: string }).id);
    if (!pedidos.um(pedido_id)) return reply.code(404).send({ erro: 'Pedido não encontrado.' });
    return criarItem(pedido_id, req.body as Partial<Item>);
  });

  // Peça pronta: cria o pedido com a quantidade e já monta as mesas na pasta dele.
  app.post('/api/produtos/:id/pedido', async (req, reply) => {
    const produto = produtos.um(Number((req.params as { id: string }).id));
    if (!produto) return reply.code(404).send({ erro: 'Produto não encontrado.' });
    const b = (req.body ?? {}) as { qtd?: number; cliente_nome?: string; canal_id?: number | null; prazo?: string | null; obs?: string };
    const qtd = Math.max(1, Math.floor(Number(b.qtd)) || 1);
    const pedido = criarPedido({ cliente_nome: b.cliente_nome, canal_id: b.canal_id || null, prazo: b.prazo || null, obs: b.obs ?? '' });
    const item = criarItem(pedido.id, { produto_id: produto.id, qtd });
    const r = await gerarPeca(produto, {}, pedido.pasta, qtd);
    if (!r.ok) {
      itens.mudar(item.id, { avisos: [`Não montei as mesas: ${r.erro ?? 'erro desconhecido'}`] });
      return { pedido: um(pedido.id), ok: false, erro: r.erro ?? 'Não montei as mesas.', resumo: '', mesas: [], avisos: [] };
    }
    const ficha = r.fatiado ? fichaComFatia(item.ficha ?? produto.ficha, r.fatiado.gramas, r.fatiado.minutos) : item.ficha;
    itens.mudar(item.id, { arquivos: r.arquivos, avisos: r.avisos, status: 'a_imprimir', ficha });
    return { pedido: um(pedido.id), ok: true, resumo: r.resumo, mesas: r.mesas ?? [], avisos: r.avisos };
  });

  app.put('/api/itens/:id', (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    // preco_unit: null devolve o item à tabela de preços do produto.
    const { descricao, qtd, valores, ficha } = req.body as Partial<Item>;
    const preco_unit = (req.body as { preco_unit?: number | null }).preco_unit;
    const antes = itens.um(id);
    if (!antes) return reply.code(404).send({ erro: 'Item não encontrado.' });
    const pronta = antes.produto_id ? produtos.um(antes.produto_id)?.tipo === 'fixo' : false;
    // Mudou o nome ou outro valor (ou a quantidade de uma peça pronta, que muda as mesas): o arquivo gerado deixa de valer.
    const mudou =
      (valores !== undefined && JSON.stringify(valores) !== JSON.stringify(antes.valores)) || (pronta && qtd !== undefined && Number(qtd) !== antes.qtd);
    itens.mudar(id, {
      descricao,
      qtd,
      ...(preco_unit === null ? { preco_manual: !antes.produto_id } : preco_unit !== undefined ? { preco_unit, preco_manual: true } : {}),
      valores,
      ficha,
      ...(mudou && antes.status === 'a_imprimir' && antes.tipo === 'produto' ? { status: 'a_gerar', arquivos: [], avisos: [] } : {}),
    });
    if (qtd !== undefined || preco_unit !== undefined) reprecificar(antes.pedido_id, antes.produto_id);
    return itens.um(id);
  });

  app.delete('/api/itens/:id', (req) => {
    const id = Number((req.params as { id: string }).id);
    const item = itens.um(id);
    itens.apagar(id);
    if (item) {
      reprecificar(item.pedido_id, item.produto_id);
      acompanhar(item.pedido_id);
    }
    return { ok: true };
  });

  app.post('/api/itens/:id/gerar', async (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    const item = itens.um(id);
    const pedido = item && pedidos.um(item.pedido_id);
    const produto = item?.produto_id ? produtos.um(item.produto_id) : undefined;
    if (!item || !pedido) return reply.code(404).send({ erro: 'Item não encontrado.' });
    if (!produto) return reply.code(400).send({ erro: 'Este item não está ligado a um produto do catálogo.' });
    const r = await gerarPeca(produto, item.valores, pedido.pasta, item.qtd);
    if (!r.ok) return reply.code(422).send({ erro: r.erro ?? 'A macro não conseguiu gerar a peça.', detalhe: r.detalhe });
    // Fatiado: a ficha do item passa a ter os gramas e o tempo desta peça (nome comprido gasta mais).
    const ficha = r.fatiado ? fichaComFatia(item.ficha ?? produto.ficha, r.fatiado.gramas, r.fatiado.minutos) : item.ficha;
    return { item: itens.mudar(id, { arquivos: r.arquivos, avisos: r.avisos, status: 'a_imprimir', ficha }), resumo: r.resumo };
  });

  // Marca como impresso: congela o custo com os preços de hoje.
  app.post('/api/itens/:id/imprimir', (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    const item = itens.um(id);
    if (!item) return reply.code(404).send({ erro: 'Item não encontrado.' });
    if (item.status === 'impresso') return item;
    const ficha = ((req.body as { ficha?: Ficha } | null)?.ficha ?? item.ficha ?? { filamentos: [], minutos: 0, materiais: [], minutos_trabalho: 0 }) as Ficha;
    itens.mudar(id, { ficha, custo: custoFicha(ficha), status: 'impresso', impresso_em: agora() });
    acompanhar(item.pedido_id);
    return itens.um(id);
  });

  app.post('/api/itens/:id/desfazer-impressao', (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    const item = itens.um(id);
    if (!item) return reply.code(404).send({ erro: 'Item não encontrado.' });
    if (item.status !== 'impresso') return item;
    itens.mudar(id, { custo: null, status: 'a_imprimir', impresso_em: null });
    acompanhar(item.pedido_id);
    return itens.um(id);
  });

  app.get('/api/producao', () => {
    const abertos = listar().filter((p) => p.status !== 'cancelado' && p.status !== 'enviado');
    const prods = new Map(produtos.todos().map((p) => [p.id, p]));
    const fila = abertos.flatMap((p) =>
      p.itens
        .filter((i) => i.status !== 'impresso')
        .map((i) => ({
          ...i,
          pedido_codigo: p.codigo,
          cliente_nome: p.cliente_nome,
          prazo: p.prazo,
          pasta: p.pasta,
          produto_nome: i.produto_id ? (prods.get(i.produto_id)?.nome ?? null) : null,
          produto_tipo: i.produto_id ? (prods.get(i.produto_id)?.tipo ?? null) : null,
          capa: i.arquivos.find((a) => a.toLowerCase().endsWith('.3mf')) ?? (i.produto_id ? prods.get(i.produto_id)?.capa || prods.get(i.produto_id)?.arquivo_fixo || null : null),
        })),
    );
    fila.sort((a, b) => (a.prazo ?? '9999').localeCompare(b.prazo ?? '9999') || a.id - b.id);
    const projetos = listarProjetos().filter((p) => !p.arquivado && p.status === 'andamento' && /imprim|impress/i.test(p.proxima_tarefa ?? ''));
    return { fila, projetos };
  });

  app.get('/api/inicio', () => {
    const todos = listar();
    const abertos = todos.filter((p) => p.status !== 'cancelado' && p.status !== 'enviado');
    const projetos = listarProjetos().filter((p) => !p.arquivado && p.status !== 'concluido');
    const canais = new Map(tb<Canal>('canais').todos().map((c) => [c.id, c]));
    const mes = mesAtual();

    let faturamento = 0;
    let custo = 0;
    let lucro = 0;
    let pecas = 0;
    for (const p of todos) {
      if (p.status === 'cancelado') continue;
      const taxas = (p.canal_id && canais.get(p.canal_id)) || SEM_TAXAS;
      for (const i of p.itens) {
        if (i.status !== 'impresso' || !i.impresso_em?.startsWith(mes)) continue;
        const c = i.custo?.total ?? 0;
        faturamento += i.qtd * i.preco_unit;
        custo += i.qtd * c;
        lucro += i.qtd * analisarPreco(i.preco_unit, c, taxas).lucro;
        pecas += i.qtd;
      }
    }
    // Sob medida entra no mês em que o cliente pagou, com o custo do projeto inteiro (testes incluídos).
    let projetos_pagos = 0;
    for (const p of listarProjetos()) {
      if (!p.pago_em?.startsWith(mes) || !(p.valor > 0)) continue;
      faturamento += p.valor;
      custo += p.custos.total;
      lucro += p.custos.venda?.lucro ?? p.valor - p.custos.total;
      projetos_pagos += 1;
    }
    const r2 = (n: number) => Math.round(n * 100) / 100;
    return {
      hoje: hoje(),
      pedidos: abertos.map((p) => ({ ...p, faltam: p.itens.filter((i) => i.status !== 'impresso').length })),
      projetos,
      a_imprimir: abertos.reduce((s, p) => s + p.itens.filter((i) => i.status !== 'impresso').length, 0),
      mes: { faturamento: r2(faturamento), custo: r2(custo), lucro: r2(lucro), pecas, projetos_pagos },
      vazio: !todos.length && !listarProjetos().length && !produtos.todos().length,
    };
  });
}
