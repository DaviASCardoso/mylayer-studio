import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import type { Ajustes } from '@mylayer/core';
import { BACKUPS, DADOS, ajustesPadrao } from './config.ts';

const ARQUIVO = path.join(DADOS, 'mylayer.db');
export const db = new Database(ARQUIVO);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

const AGORA = `(strftime('%Y-%m-%dT%H:%M:%S','now','localtime'))`;

const MIGRACOES: string[] = [
  `
  CREATE TABLE ajustes (chave TEXT PRIMARY KEY, valor TEXT NOT NULL);
  CREATE TABLE clientes (
    id INTEGER PRIMARY KEY, nome TEXT NOT NULL, contato TEXT NOT NULL DEFAULT '', obs TEXT NOT NULL DEFAULT '',
    criado_em TEXT NOT NULL DEFAULT ${AGORA});
  CREATE TABLE filamentos (
    id INTEGER PRIMARY KEY, marca TEXT NOT NULL DEFAULT '', material TEXT NOT NULL DEFAULT 'PLA',
    cor_nome TEXT NOT NULL DEFAULT '', cor_hex TEXT NOT NULL DEFAULT '#52489C',
    peso_rolo_g REAL NOT NULL DEFAULT 1000, preco_rolo REAL NOT NULL DEFAULT 0,
    saldo_g REAL NOT NULL DEFAULT 1000, alerta_g REAL NOT NULL DEFAULT 150,
    ativo INTEGER NOT NULL DEFAULT 1, obs TEXT NOT NULL DEFAULT '');
  CREATE TABLE materiais (
    id INTEGER PRIMARY KEY, nome TEXT NOT NULL, categoria TEXT NOT NULL DEFAULT '',
    qtd_pacote REAL NOT NULL DEFAULT 1, preco_pacote REAL NOT NULL DEFAULT 0,
    estoque REAL NOT NULL DEFAULT 0, alerta REAL NOT NULL DEFAULT 0, ativo INTEGER NOT NULL DEFAULT 1);
  CREATE TABLE canais (
    id INTEGER PRIMARY KEY, nome TEXT NOT NULL, comissao_pct REAL NOT NULL DEFAULT 0,
    taxa_fixa REAL NOT NULL DEFAULT 0, imposto_pct REAL NOT NULL DEFAULT 0, ativo INTEGER NOT NULL DEFAULT 1);
  CREATE TABLE projetos (
    id INTEGER PRIMARY KEY, codigo TEXT NOT NULL, titulo TEXT NOT NULL,
    cliente_id INTEGER REFERENCES clientes(id) ON DELETE SET NULL,
    etapa TEXT NOT NULL DEFAULT 'briefing', briefing TEXT NOT NULL DEFAULT '', prazo TEXT,
    valor REAL NOT NULL DEFAULT 0, pasta TEXT NOT NULL DEFAULT '', arquivado INTEGER NOT NULL DEFAULT 0,
    ordem REAL NOT NULL DEFAULT 0,
    criado_em TEXT NOT NULL DEFAULT ${AGORA}, atualizado_em TEXT NOT NULL DEFAULT ${AGORA});
  CREATE TABLE tarefas (
    id INTEGER PRIMARY KEY, projeto_id INTEGER NOT NULL REFERENCES projetos(id) ON DELETE CASCADE,
    texto TEXT NOT NULL, feita INTEGER NOT NULL DEFAULT 0, ordem REAL NOT NULL DEFAULT 0);
  CREATE TABLE versoes (
    id INTEGER PRIMARY KEY, projeto_id INTEGER NOT NULL REFERENCES projetos(id) ON DELETE CASCADE,
    numero INTEGER NOT NULL, arquivo TEXT NOT NULL, copia TEXT NOT NULL DEFAULT '', hash TEXT NOT NULL,
    tamanho INTEGER NOT NULL DEFAULT 0, info TEXT NOT NULL DEFAULT '{}',
    resultado TEXT NOT NULL DEFAULT 'pendente', motivo TEXT NOT NULL DEFAULT '', nota TEXT NOT NULL DEFAULT '',
    gramas REAL, minutos REAL, filamento_id INTEGER REFERENCES filamentos(id) ON DELETE SET NULL,
    foto TEXT NOT NULL DEFAULT '', criado_em TEXT NOT NULL DEFAULT ${AGORA});
  CREATE INDEX versoes_projeto ON versoes(projeto_id, numero);
  CREATE TABLE produtos (
    id INTEGER PRIMARY KEY, nome TEXT NOT NULL, tipo TEXT NOT NULL DEFAULT 'macro', macro TEXT NOT NULL DEFAULT '',
    campos_rapidos TEXT NOT NULL DEFAULT '[]', valores TEXT NOT NULL DEFAULT '{}',
    arquivo_fixo TEXT NOT NULL DEFAULT '', pasta TEXT NOT NULL DEFAULT '', preco REAL NOT NULL DEFAULT 0,
    canal_id INTEGER REFERENCES canais(id) ON DELETE SET NULL,
    ficha TEXT NOT NULL DEFAULT '{"filamentos":[],"minutos":0,"materiais":[],"minutos_trabalho":0}',
    capa TEXT NOT NULL DEFAULT '', obs TEXT NOT NULL DEFAULT '', ativo INTEGER NOT NULL DEFAULT 1,
    criado_em TEXT NOT NULL DEFAULT ${AGORA});
  CREATE TABLE predefinicoes (
    id INTEGER PRIMARY KEY, produto_id INTEGER NOT NULL REFERENCES produtos(id) ON DELETE CASCADE,
    nome TEXT NOT NULL, valores TEXT NOT NULL DEFAULT '{}');
  CREATE TABLE pedidos (
    id INTEGER PRIMARY KEY, codigo TEXT NOT NULL,
    cliente_id INTEGER REFERENCES clientes(id) ON DELETE SET NULL,
    canal_id INTEGER REFERENCES canais(id) ON DELETE SET NULL,
    prazo TEXT, status TEXT NOT NULL DEFAULT 'aberto', frete REAL NOT NULL DEFAULT 0,
    obs TEXT NOT NULL DEFAULT '', pasta TEXT NOT NULL DEFAULT '',
    criado_em TEXT NOT NULL DEFAULT ${AGORA}, concluido_em TEXT);
  CREATE TABLE itens (
    id INTEGER PRIMARY KEY, pedido_id INTEGER NOT NULL REFERENCES pedidos(id) ON DELETE CASCADE,
    tipo TEXT NOT NULL DEFAULT 'produto',
    produto_id INTEGER REFERENCES produtos(id) ON DELETE SET NULL,
    projeto_id INTEGER REFERENCES projetos(id) ON DELETE SET NULL,
    descricao TEXT NOT NULL DEFAULT '', qtd REAL NOT NULL DEFAULT 1, preco_unit REAL NOT NULL DEFAULT 0,
    valores TEXT NOT NULL DEFAULT '{}', arquivos TEXT NOT NULL DEFAULT '[]', avisos TEXT NOT NULL DEFAULT '[]',
    status TEXT NOT NULL DEFAULT 'a_gerar', ficha TEXT, custo TEXT, impresso_em TEXT);
  CREATE TABLE movimentos (
    id INTEGER PRIMARY KEY, tipo TEXT NOT NULL, ref_id INTEGER NOT NULL, delta REAL NOT NULL,
    motivo TEXT NOT NULL DEFAULT '', item_id INTEGER, versao_id INTEGER,
    criado_em TEXT NOT NULL DEFAULT ${AGORA});
  CREATE TABLE macros_cache (arquivo TEXT PRIMARY KEY, hash TEXT NOT NULL, descricao TEXT NOT NULL);
  INSERT INTO canais (nome, comissao_pct, taxa_fixa) VALUES ('Shopee', 20, 4), ('Venda direta', 0, 0);
  `,
  // Sai o funil de etapas fixas: o andamento passa a ser a lista de tarefas, e o status diz de quem é a vez.
  `
  ALTER TABLE projetos ADD COLUMN status TEXT NOT NULL DEFAULT 'andamento';
  ALTER TABLE projetos ADD COLUMN espera TEXT NOT NULL DEFAULT '';
  UPDATE projetos SET status = 'concluido' WHERE etapa = 'entregue';
  UPDATE projetos SET status = 'aguardando' WHERE etapa = 'aprovacao';
  ALTER TABLE projetos DROP COLUMN etapa;
  `,
  // Filamento é um cadastro (material, cor, preço do rolo), não um estoque: sai o saldo e o aviso.
  `
  ALTER TABLE filamentos DROP COLUMN saldo_g;
  ALTER TABLE filamentos DROP COLUMN alerta_g;
  DELETE FROM movimentos WHERE tipo = 'filamento';
  `,
  // Link do anúncio, para comprar o mesmo filamento de novo.
  `ALTER TABLE filamentos ADD COLUMN link TEXT NOT NULL DEFAULT '';`,
  `ALTER TABLE materiais ADD COLUMN link TEXT NOT NULL DEFAULT '';`,
  // Custos do sob medida: cada versão diz se foi impressa, e o projeto guarda versão final, quantidade, materiais e avulsos.
  `
  ALTER TABLE versoes ADD COLUMN impressa INTEGER NOT NULL DEFAULT 0;
  UPDATE versoes SET impressa = 1 WHERE resultado != 'pendente';
  ALTER TABLE projetos ADD COLUMN orcamento TEXT NOT NULL DEFAULT '{}';
  `,
  // Materiais também viram só cadastro (o que é e quanto custa): sai o estoque e o aviso.
  `
  ALTER TABLE materiais DROP COLUMN estoque;
  ALTER TABLE materiais DROP COLUMN alerta;
  DELETE FROM movimentos;
  `,
  // Foto do material: o endereço da imagem do anúncio.
  `ALTER TABLE materiais ADD COLUMN imagem TEXT NOT NULL DEFAULT '';`,
  // Preço por quantidade. Itens que já existem ficam com o preço que têm (manual).
  `
  ALTER TABLE produtos ADD COLUMN faixas TEXT NOT NULL DEFAULT '[]';
  ALTER TABLE itens ADD COLUMN preco_manual INTEGER NOT NULL DEFAULT 1;
  `,
  // Fatiar sozinho: perfis do Bambu Studio só deste produto (vazio = os dos Ajustes).
  `ALTER TABLE produtos ADD COLUMN perfil_fatia TEXT NOT NULL DEFAULT '{}';`,
  // Peças prontas: unidades no 3MF, o que acompanha e quantas cópias cabem na mesa.
  `
  ALTER TABLE produtos ADD COLUMN unidades_arquivo INTEGER NOT NULL DEFAULT 1;
  ALTER TABLE produtos ADD COLUMN acompanha TEXT NOT NULL DEFAULT '[]';
  ALTER TABLE produtos ADD COLUMN mesa TEXT;
  `,
  // Sob medida: sai o histórico automático de versões, entra o cadastro de testes impressos.
  // A produção final passa a ser o total gasto (gramas e tempo de todas as unidades), e o projeto
  // ganha a data em que foi pago. A tabela versoes fica como estava, só não é mais usada.
  `
  CREATE TABLE testes (
    id INTEGER PRIMARY KEY, projeto_id INTEGER NOT NULL REFERENCES projetos(id) ON DELETE CASCADE,
    numero INTEGER NOT NULL, impresso_em TEXT, resultado TEXT NOT NULL DEFAULT 'pendente',
    motivo TEXT NOT NULL DEFAULT '', nota TEXT NOT NULL DEFAULT '',
    gramas REAL, minutos REAL, filamento_id INTEGER REFERENCES filamentos(id) ON DELETE SET NULL,
    foto TEXT NOT NULL DEFAULT '', criado_em TEXT NOT NULL DEFAULT ${AGORA});
  CREATE INDEX testes_projeto ON testes(projeto_id, numero);
  UPDATE projetos SET orcamento = json_set(orcamento,
      '$.final_gramas', (SELECT v.gramas * coalesce(json_extract(projetos.orcamento, '$.qtd'), 1) FROM versoes v
                         WHERE v.id = json_extract(projetos.orcamento, '$.versao_final_id')),
      '$.final_minutos', (SELECT v.minutos * coalesce(json_extract(projetos.orcamento, '$.qtd'), 1) FROM versoes v
                          WHERE v.id = json_extract(projetos.orcamento, '$.versao_final_id')),
      '$.final_filamento_id', (SELECT v.filamento_id FROM versoes v
                               WHERE v.id = json_extract(projetos.orcamento, '$.versao_final_id')))
    WHERE json_extract(orcamento, '$.versao_final_id') IS NOT NULL;
  INSERT INTO testes (projeto_id, numero, impresso_em, resultado, motivo, nota, gramas, minutos, filamento_id, foto, criado_em)
    SELECT v.projeto_id, row_number() OVER (PARTITION BY v.projeto_id ORDER BY v.numero), substr(v.criado_em, 1, 10),
           v.resultado, v.motivo, v.nota, v.gramas, v.minutos, v.filamento_id, v.foto, v.criado_em
    FROM versoes v JOIN projetos p ON p.id = v.projeto_id
    WHERE v.impressa = 1 AND v.id IS NOT json_extract(p.orcamento, '$.versao_final_id');
  ALTER TABLE projetos ADD COLUMN pago_em TEXT;
  `,
];

function migrar() {
  const atual = db.pragma('user_version', { simple: true }) as number;
  for (let i = atual; i < MIGRACOES.length; i++) {
    db.transaction(() => {
      db.exec(MIGRACOES[i]);
      db.pragma(`user_version = ${i + 1}`);
    })();
  }
}
migrar();

interface Def {
  json?: string[];
  bool?: string[];
}

const DEFS: Record<string, Def> = {
  clientes: {},
  filamentos: { bool: ['ativo'] },
  materiais: { bool: ['ativo'] },
  canais: { bool: ['ativo'] },
  projetos: { bool: ['arquivado'], json: ['orcamento'] },
  tarefas: { bool: ['feita'] },
  versoes: { json: ['info'], bool: ['impressa'] },
  testes: {},
  produtos: { json: ['campos_rapidos', 'valores', 'ficha', 'faixas', 'perfil_fatia', 'acompanha', 'mesa'], bool: ['ativo'] },
  predefinicoes: { json: ['valores'] },
  pedidos: {},
  itens: { json: ['valores', 'arquivos', 'avisos', 'ficha', 'custo'], bool: ['preco_manual'] },
  movimentos: {},
};

const colunasCache = new Map<string, string[]>();
function colunas(tabela: string): string[] {
  let c = colunasCache.get(tabela);
  if (!c) {
    c = (db.prepare(`PRAGMA table_info(${tabela})`).all() as { name: string }[]).map((r) => r.name);
    colunasCache.set(tabela, c);
  }
  return c;
}

type Linha = Record<string, unknown>;

export function ler<T = Linha>(tabela: string, linha: unknown): T {
  if (!linha) return linha as T;
  const def = DEFS[tabela] ?? {};
  const r = { ...(linha as Linha) };
  for (const k of def.json ?? []) {
    if (typeof r[k] === 'string') {
      try {
        r[k] = JSON.parse(r[k] as string);
      } catch {
        r[k] = null;
      }
    }
  }
  for (const k of def.bool ?? []) if (k in r) r[k] = Boolean(r[k]);
  return r as T;
}

function gravar(tabela: string, obj: Linha): Linha {
  const def = DEFS[tabela] ?? {};
  const validas = colunas(tabela);
  const r: Linha = {};
  for (const [k, v] of Object.entries(obj)) {
    if (k === 'id' || !validas.includes(k) || v === undefined) continue;
    if (def.json?.includes(k)) r[k] = v === null ? null : JSON.stringify(v);
    else if (def.bool?.includes(k)) r[k] = v ? 1 : 0;
    else if (typeof v === 'boolean') r[k] = v ? 1 : 0;
    else r[k] = v;
  }
  return r;
}

/** Acesso simples a uma tabela, já convertendo JSON e booleanos. */
export function tb<T = Linha>(tabela: string) {
  if (!DEFS[tabela]) throw new Error(`Tabela desconhecida: ${tabela}`);
  return {
    todos(where = '', params: unknown[] = [], ordem = 'id'): T[] {
      const sql = `SELECT * FROM ${tabela} ${where ? 'WHERE ' + where : ''} ORDER BY ${ordem}`;
      return db.prepare(sql).all(...params).map((l) => ler<T>(tabela, l));
    },
    um(id: number | string): T | undefined {
      const l = db.prepare(`SELECT * FROM ${tabela} WHERE id = ?`).get(id);
      return l ? ler<T>(tabela, l) : undefined;
    },
    criar(obj: Linha): T {
      const d = gravar(tabela, obj);
      const ks = Object.keys(d);
      const sql = ks.length
        ? `INSERT INTO ${tabela} (${ks.join(',')}) VALUES (${ks.map(() => '?').join(',')})`
        : `INSERT INTO ${tabela} DEFAULT VALUES`;
      const r = db.prepare(sql).run(...Object.values(d));
      return this.um(Number(r.lastInsertRowid)) as T;
    },
    mudar(id: number | string, obj: Linha): T | undefined {
      const d = gravar(tabela, obj);
      const ks = Object.keys(d);
      if (ks.length) {
        db.prepare(`UPDATE ${tabela} SET ${ks.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`).run(
          ...Object.values(d),
          id,
        );
      }
      return this.um(id);
    },
    apagar(id: number | string): void {
      db.prepare(`DELETE FROM ${tabela} WHERE id = ?`).run(id);
    },
  };
}

export const agora = () => {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
};

export const dataLocal = (d: Date) => {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
};

// ---------------------------------------------------------------- ajustes

function valor<T>(chave: string): T | undefined {
  const l = db.prepare('SELECT valor FROM ajustes WHERE chave = ?').get(chave) as { valor: string } | undefined;
  if (!l) return undefined;
  try {
    return JSON.parse(l.valor) as T;
  } catch {
    return undefined;
  }
}

function guardar(chave: string, v: unknown) {
  db.prepare('INSERT INTO ajustes (chave, valor) VALUES (?, ?) ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor').run(
    chave,
    JSON.stringify(v),
  );
}

export function lerAjustes(): Ajustes {
  const padrao = ajustesPadrao();
  const salvo = valor<Partial<Ajustes>>('ajustes') ?? {};
  const r = { ...padrao, ...salvo, custos: { ...padrao.custos, ...(salvo.custos ?? {}) }, fatiar: { ...padrao.fatiar, ...(salvo.fatiar ?? {}) } };
  // Caminhos vazios voltam para o que foi detectado.
  for (const k of ['pasta_macros', 'freecadcmd', 'freecad', 'bambu', 'pasta_trabalho'] as const) {
    if (!r[k]) r[k] = padrao[k];
  }
  return r;
}

export function salvarAjustes(novos: Partial<Ajustes>): Ajustes {
  const atual = valor<Partial<Ajustes>>('ajustes') ?? {};
  guardar('ajustes', {
    ...atual,
    ...novos,
    custos: { ...(atual.custos ?? {}), ...(novos.custos ?? {}) },
    fatiar: { ...(atual.fatiar ?? {}), ...(novos.fatiar ?? {}) },
  });
  return lerAjustes();
}

/** Próximo código no formato AAAA-NNN (um contador por tipo e por ano). */
export function proximoCodigo(tipo: 'projeto' | 'pedido'): string {
  const ano = new Date().getFullYear();
  const chave = `contador_${tipo}_${ano}`;
  const n = (valor<number>(chave) ?? 0) + 1;
  guardar(chave, n);
  return `${ano}-${String(n).padStart(3, '0')}`;
}

// ---------------------------------------------------------------- backup

/** Uma cópia do banco por dia; guarda as 14 mais recentes. */
export async function backupDiario() {
  const hoje = agora().slice(0, 10);
  const destino = path.join(BACKUPS, `mylayer-${hoje}.db`);
  if (fs.existsSync(destino)) return;
  await db.backup(destino);
  const antigos = fs
    .readdirSync(BACKUPS)
    .filter((f) => /^mylayer-\d{4}-\d{2}-\d{2}\.db$/.test(f))
    .sort()
    .reverse()
    .slice(14);
  for (const f of antigos) fs.rmSync(path.join(BACKUPS, f), { force: true });
}
