import fs from 'node:fs';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import {
  analisarPreco,
  calcularCusto,
  centavos,
  ORCAMENTO_VAZIO,
  precoPorGrama,
  precoSugerido,
  precoUnitario,
  SEM_TAXAS,
  type Canal,
  type Cliente,
  type CustosProjeto,
  type Filamento,
  type Material,
  type OrcamentoProjeto,
  type Projeto,
  type ProjetoDetalhe,
  type ProjetoResumo,
  type Tarefa,
  type Teste,
} from '@mylayer/core';
import { exigirPermitido, garantirEstrutura, listarArquivos, marcarPasta, pastaLivre, slug } from './arquivos.ts';
import { agora, dataLocal, db, ler, lerAjustes, proximoCodigo, tb } from './db.ts';

const projetos = tb<Projeto>('projetos');
const testes = tb<Teste>('testes');
const tarefas = tb<Tarefa>('tarefas');

export function clientePorNome(nome: unknown): number | null {
  const n = typeof nome === 'string' ? nome.trim() : '';
  if (!n) return null;
  const achado = db.prepare('SELECT id FROM clientes WHERE lower(nome) = lower(?)').get(n) as { id: number } | undefined;
  return achado?.id ?? tb<Cliente>('clientes').criar({ nome: n }).id;
}

/** Preço por grama de um filamento; sem filamento escolhido, usa a média dos rolos ativos. */
export function precoGrama(filamento_id: number | null | undefined): number {
  const todos = tb<Filamento>('filamentos').todos();
  const f = todos.find((x) => x.id === filamento_id);
  if (f) return precoPorGrama(f.preco_rolo, f.peso_rolo_g);
  const ativos = todos.filter((x) => x.ativo && x.preco_rolo > 0);
  if (!ativos.length) return 0;
  return ativos.reduce((s, x) => s + precoPorGrama(x.preco_rolo, x.peso_rolo_g), 0) / ativos.length;
}

/**
 * Custo de uma impressão (gramas e tempo). Nos testes, sem a reserva para falhas (o teste já é a falha);
 * na produção final, com a reserva.
 */
export function custoImpressao(gramas: number | null, minutos: number | null, filamento_id: number | null, comReserva = false): number {
  if (!gramas && !minutos) return 0;
  const base = lerAjustes().custos;
  const p = comReserva ? base : { ...base, falha_pct: 0 };
  return calcularCusto({ filamentos: [{ gramas: gramas ?? 0, preco_grama: precoGrama(filamento_id) }], minutos: minutos ?? 0, materiais: [] }, p)
    .total;
}

const custoTeste = (t: Teste) => custoImpressao(t.gramas, t.minutos, t.filamento_id);
const numOuNulo = (v: unknown) => (v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));

export function lerOrcamento(o: Partial<OrcamentoProjeto> | null | undefined): OrcamentoProjeto {
  const x = { ...ORCAMENTO_VAZIO, ...(o ?? {}) };
  return {
    qtd: Number(x.qtd) > 0 ? Number(x.qtd) : 1,
    final_gramas: numOuNulo(x.final_gramas),
    final_minutos: numOuNulo(x.final_minutos),
    final_filamento_id: numOuNulo(x.final_filamento_id),
    materiais: Array.isArray(x.materiais) ? x.materiais : [],
    avulsos: Array.isArray(x.avulsos) ? x.avulsos : [],
    canal_id: x.canal_id ?? null,
  };
}

/** Testes impressos + produção final (o total gasto) + materiais e avulsos, e o que sobra do preço vendido. */
export function calcularCustosProjeto(p: Pick<Projeto, 'valor' | 'orcamento'>, ts: Teste[]): CustosProjeto {
  const o = lerOrcamento(p.orcamento);
  const custoTestes = ts.reduce((s, t) => s + custoTeste(t), 0);

  const materiais = tb<Material>('materiais').todos();
  const impressao_total = custoImpressao(o.final_gramas, o.final_minutos, o.final_filamento_id, true);
  const impressao_peca = impressao_total / o.qtd;
  const materiais_peca = o.materiais.reduce((s, m) => {
    const mat = materiais.find((x) => x.id === m.material_id);
    return s + (mat ? precoUnitario(mat.preco_pacote, mat.qtd_pacote) * (Number(m.qtd) || 0) : 0);
  }, 0);
  const avulsos_peca = o.avulsos.filter((a) => a.por_peca).reduce((s, a) => s + (Number(a.valor) || 0), 0);
  const avulsos_fixos = o.avulsos.filter((a) => !a.por_peca).reduce((s, a) => s + (Number(a.valor) || 0), 0);
  const por_peca = impressao_peca + materiais_peca + avulsos_peca;
  const producao = por_peca * o.qtd;
  const total = custoTestes + producao + avulsos_fixos;

  const canal = o.canal_id ? tb<Canal>('canais').um(o.canal_id) : undefined;
  const taxas = canal ?? SEM_TAXAS;
  const margem_pct = lerAjustes().custos.margem_pct;
  return {
    testes: centavos(custoTestes),
    n_testes: ts.length,
    final_sem_dados: !o.final_gramas && !o.final_minutos,
    impressao_total: centavos(impressao_total),
    impressao_peca: centavos(impressao_peca),
    materiais_peca: centavos(materiais_peca),
    avulsos_peca: centavos(avulsos_peca),
    por_peca: centavos(por_peca),
    qtd: o.qtd,
    producao: centavos(producao),
    avulsos_fixos: centavos(avulsos_fixos),
    total: centavos(total),
    margem_pct,
    sugerido: total > 0 ? precoSugerido(total, taxas, margem_pct) : null,
    venda: p.valor > 0 ? analisarPreco(p.valor, total, taxas) : null,
  };
}

const SQL_RESUMO = `
  SELECT p.*, c.nome AS cliente_nome,
    (SELECT count(*) FROM tarefas t WHERE t.projeto_id = p.id) AS tarefas_total,
    (SELECT count(*) FROM tarefas t WHERE t.projeto_id = p.id AND t.feita = 1) AS tarefas_feitas,
    (SELECT texto FROM tarefas t WHERE t.projeto_id = p.id AND t.feita = 0 ORDER BY t.ordem, t.id LIMIT 1) AS proxima_tarefa,
    (SELECT count(*) FROM testes x WHERE x.projeto_id = p.id) AS testes
  FROM projetos p LEFT JOIN clientes c ON c.id = p.cliente_id`;

/** O 3MF (ou STL) salvo por último na pasta do projeto: é a miniatura do cartão. */
export function capaDaPasta(pasta: string) {
  if (!pasta || !fs.existsSync(pasta)) return undefined;
  return listarArquivos(pasta, 2)
    .filter((a) => (a.ext === '.3mf' && !/\.gcode\.3mf$/i.test(a.nome)) || a.ext === '.stl')
    .sort((a, b) => b.alterado.localeCompare(a.alterado))[0];
}

function resumir(linha: unknown): ProjetoResumo {
  const p = ler<ProjetoResumo>('projetos', linha);
  p.orcamento = lerOrcamento(p.orcamento);
  p.custos = calcularCustosProjeto(p, testes.todos('projeto_id = ?', [p.id]));
  const capa = capaDaPasta(p.pasta);
  p.capa = capa?.caminho ?? null;
  p.capa_marca = capa?.alterado ?? null;
  return p;
}

export function listarProjetos(): ProjetoResumo[] {
  return db.prepare(`${SQL_RESUMO} ORDER BY p.arquivado, p.ordem, p.id DESC`).all().map(resumir);
}

export function detalharProjeto(id: number): ProjetoDetalhe | undefined {
  const linha = db.prepare(`${SQL_RESUMO} WHERE p.id = ?`).get(id);
  if (!linha) return undefined;
  const p = resumir(linha) as ProjetoDetalhe;
  p.tarefas = tarefas.todos('projeto_id = ?', [id], 'ordem, id');
  p.lista_testes = testes.todos('projeto_id = ?', [id], 'numero DESC').map((t) => ({ ...t, custo: custoTeste(t) }));
  p.pasta_existe = Boolean(p.pasta) && fs.existsSync(p.pasta);
  p.arquivos = p.pasta_existe ? listarArquivos(p.pasta, 3) : [];
  return p;
}

export interface NovoProjeto {
  titulo: string;
  cliente_id?: number | null;
  cliente_nome?: string;
  prazo?: string | null;
  valor?: number;
  briefing?: string;
  /** Pasta que já existe (importação). Sem ela, uma nova é criada em sob-medida. */
  pasta?: string;
  sem_tarefas?: boolean;
}

export function criarProjeto(n: NovoProjeto): Projeto {
  const titulo = (n.titulo ?? '').trim();
  if (!titulo) throw Object.assign(new Error('Dê um título ao projeto.'), { statusCode: 400 });
  const codigo = proximoCodigo('projeto');
  let pasta = n.pasta;
  if (!pasta) {
    const base = path.join(garantirEstrutura(), 'sob-medida');
    pasta = pastaLivre(base, `${codigo} ${slug(titulo)}`);
    fs.mkdirSync(pasta, { recursive: true });
  }
  const p = projetos.criar({
    codigo,
    titulo,
    cliente_id: n.cliente_id ?? clientePorNome(n.cliente_nome),
    prazo: n.prazo || null,
    valor: Number(n.valor) || 0,
    briefing: n.briefing ?? '',
    pasta,
    ordem: -Date.now(),
  });
  marcarPasta(pasta, { tipo: 'projeto', id: p.id, codigo, titulo });
  if (!n.sem_tarefas) {
    lerAjustes().tarefas_modelo.forEach((texto, i) => tarefas.criar({ projeto_id: p.id, texto, ordem: i }));
  }
  return p;
}

// ---------------------------------------------------------------- pastas

/** Na inicialização: reencontra as pastas de projetos que foram movidas ou renomeadas. */
export function religarPastas() {
  const perdidos = projetos.todos('arquivado = 0').filter((p) => !p.pasta || !fs.existsSync(p.pasta));
  if (perdidos.length) religar(perdidos);
}

function religar(perdidos: Projeto[]) {
  const base = lerAjustes().pasta_trabalho;
  const ids = new Map(perdidos.map((p) => [p.id, p]));
  const andar = (dir: string, nivel: number) => {
    let itens: fs.Dirent[];
    try {
      itens = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const it of itens) {
      if (!it.isDirectory() || it.name.startsWith('.')) continue;
      const cheio = path.join(dir, it.name);
      try {
        const marca = JSON.parse(fs.readFileSync(path.join(cheio, '.mylayer.json'), 'utf8'));
        if (marca?.tipo === 'projeto' && ids.has(marca.id)) {
          projetos.mudar(marca.id, { pasta: cheio });
          ids.delete(marca.id);
        }
      } catch {
        /* sem marca */
      }
      if (nivel < 2) andar(cheio, nivel + 1);
    }
  };
  andar(base, 0);
}

// ---------------------------------------------------------------- rotas

export function rotasProjetos(app: FastifyInstance) {
  app.get('/api/projetos', () => listarProjetos());

  app.post('/api/projetos', (req) => {
    const p = criarProjeto(req.body as NovoProjeto);
    return detalharProjeto(p.id);
  });

  app.get('/api/projetos/:id', (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    const d = detalharProjeto(id);
    if (!d) return reply.code(404).send({ erro: 'Projeto não encontrado.' });
    return d;
  });

  app.put('/api/projetos/:id', (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    const corpo = { ...(req.body as Record<string, unknown>) };
    if ('cliente_nome' in corpo) {
      corpo.cliente_id = clientePorNome(corpo.cliente_nome);
      delete corpo.cliente_nome;
    }
    delete corpo.codigo;
    if ('orcamento' in corpo) corpo.orcamento = lerOrcamento(corpo.orcamento as Partial<OrcamentoProjeto>);
    if (typeof corpo.pasta === 'string' && corpo.pasta) corpo.pasta = exigirPermitido(corpo.pasta);
    if ('pago_em' in corpo) corpo.pago_em = typeof corpo.pago_em === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(corpo.pago_em) ? corpo.pago_em : null;
    const p = projetos.mudar(id, { ...corpo, atualizado_em: agora() });
    if (!p) return reply.code(404).send({ erro: 'Projeto não encontrado.' });
    return detalharProjeto(id);
  });

  // Tira o projeto do app. A pasta e os arquivos continuam no disco.
  app.delete('/api/projetos/:id', (req) => {
    const id = Number((req.params as { id: string }).id);
    projetos.apagar(id);
    return { ok: true };
  });

  app.post('/api/projetos/:id/tarefas', (req) => {
    const id = Number((req.params as { id: string }).id);
    const { texto } = req.body as { texto: string };
    const max = db.prepare('SELECT coalesce(max(ordem), 0) AS m FROM tarefas WHERE projeto_id = ?').get(id) as { m: number };
    return tarefas.criar({ projeto_id: id, texto: String(texto ?? '').trim() || 'Nova tarefa', ordem: max.m + 1 });
  });

  // ---- testes impressos

  const lerTeste = (corpo: Record<string, unknown>): Partial<Teste> => {
    const t: Partial<Teste> = {};
    if ('impresso_em' in corpo) t.impresso_em = typeof corpo.impresso_em === 'string' && corpo.impresso_em ? corpo.impresso_em : null;
    if ('resultado' in corpo && ['pendente', 'ok', 'falhou'].includes(String(corpo.resultado))) t.resultado = corpo.resultado as Teste['resultado'];
    if ('motivo' in corpo) t.motivo = String(corpo.motivo ?? '');
    if ('nota' in corpo) t.nota = String(corpo.nota ?? '');
    if ('gramas' in corpo) t.gramas = numOuNulo(corpo.gramas);
    if ('minutos' in corpo) t.minutos = numOuNulo(corpo.minutos);
    if ('filamento_id' in corpo) t.filamento_id = numOuNulo(corpo.filamento_id);
    return t;
  };

  app.post('/api/projetos/:id/testes', (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    if (!projetos.um(id)) return reply.code(404).send({ erro: 'Projeto não encontrado.' });
    const max = db.prepare('SELECT coalesce(max(numero), 0) AS m FROM testes WHERE projeto_id = ?').get(id) as { m: number };
    const t = testes.criar({ impresso_em: dataLocal(new Date()), ...lerTeste((req.body ?? {}) as Record<string, unknown>), projeto_id: id, numero: max.m + 1 });
    projetos.mudar(id, { atualizado_em: agora() });
    return t;
  });

  app.put('/api/testes/:id', (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    const t = testes.mudar(id, lerTeste((req.body ?? {}) as Record<string, unknown>));
    if (!t) return reply.code(404).send({ erro: 'Teste não encontrado.' });
    projetos.mudar(t.projeto_id, { atualizado_em: agora() });
    return t;
  });

  app.delete('/api/testes/:id', (req) => {
    const id = Number((req.params as { id: string }).id);
    testes.apagar(id);
    return { ok: true };
  });

  // Foto do teste impresso: fica em .mylayer/fotos dentro da pasta do projeto.
  app.put('/api/testes/:id/foto', (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    const t = testes.um(id);
    const p = t && projetos.um(t.projeto_id);
    if (!t || !p) return reply.code(404).send({ erro: 'Teste não encontrado.' });
    if (!p.pasta || !fs.existsSync(p.pasta)) return reply.code(400).send({ erro: 'A pasta do projeto não foi encontrada.' });
    const corpo = req.body as Buffer;
    if (!Buffer.isBuffer(corpo) || !corpo.length) return reply.code(400).send({ erro: 'Imagem vazia.' });
    const tipo = String(req.headers['content-type'] ?? '');
    const ext = tipo.includes('png') ? '.png' : tipo.includes('webp') ? '.webp' : '.jpg';
    const dir = path.join(p.pasta, '.mylayer', 'fotos');
    fs.mkdirSync(dir, { recursive: true });
    const destino = path.join(dir, `teste${String(t.numero).padStart(2, '0')}-${Date.now()}${ext}`);
    fs.writeFileSync(destino, corpo);
    return testes.mudar(id, { foto: destino });
  });

  app.get('/api/clientes', () =>
    db
      .prepare(
        `SELECT c.*, (SELECT count(*) FROM projetos p WHERE p.cliente_id = c.id) AS projetos,
                (SELECT count(*) FROM pedidos d WHERE d.cliente_id = c.id) AS pedidos
         FROM clientes c ORDER BY c.nome COLLATE NOCASE`,
      )
      .all(),
  );
}

export { dataLocal };
