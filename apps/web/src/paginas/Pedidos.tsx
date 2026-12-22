import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Check, FolderOpen, Pencil, Plus, Printer, Sparkles, Trash2, TriangleAlert, Undo2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import {
  analisarPreco,
  FICHA_VAZIA,
  precoPorQuantidade,
  SEM_TAXAS,
  STATUS_PEDIDO,
  type Canal,
  type Cliente,
  type Ficha,
  type Item,
  type PedidoResumo,
  type ProdutoDetalhe,
  type ProdutoResumo,
  type ProjetoResumo,
  type StatusPedido,
} from '@mylayer/core';
import { custoDaFicha, EditorFicha, QuadroCusto, useDadosCusto } from '../componentes/Custo.tsx';
import { FormMacro, type Valores } from '../componentes/FormMacro.tsx';
import { Miniatura } from '../componentes/Miniatura.tsx';
import { Abas, AreaTexto, Botao, Cabecalho, Campo, Cartao, cx, Entrada, Linha, Modal, Selecao, Selo, Vazio } from '../componentes/ui.tsx';
import { abrir, agir } from '../lib/acoes.ts';
import { api } from '../lib/api.ts';
import { data, moeda, numero, paraNumero } from '../lib/formato.ts';
import { SeloPrazo } from './SobMedida.tsx';

const TOM_STATUS: Record<StatusPedido, 'neutro' | 'azul' | 'turquesa' | 'contorno' | 'roxo'> = {
  aberto: 'neutro',
  producao: 'azul',
  pronto: 'turquesa',
  enviado: 'contorno',
  cancelado: 'contorno',
};

export const nomeStatus = (s: StatusPedido) => STATUS_PEDIDO.find((x) => x.id === s)?.nome ?? s;

export function SeloStatus({ status }: { status: StatusPedido }) {
  return <Selo tom={TOM_STATUS[status]}>{nomeStatus(status)}</Selo>;
}

// ------------------------------------------------------------------ novo pedido

export function NovoPedido({ aberto, aoFechar }: { aberto: boolean; aoFechar: () => void }) {
  const navegar = useNavigate();
  const { data: clientes = [] } = useQuery({ queryKey: ['clientes'], queryFn: () => api.get<Cliente[]>('/api/clientes') });
  const { data: canais = [] } = useQuery({ queryKey: ['canais'], queryFn: () => api.get<Canal[]>('/api/t/canais') });
  const [f, setF] = useState({ cliente_nome: '', canal_id: '', prazo: '', obs: '' });
  const mudar = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((a) => ({ ...a, [k]: e.target.value }));
  const ativos = canais.filter((c) => c.ativo);

  async function criar(e: React.FormEvent) {
    e.preventDefault();
    const p = await agir(() => api.post<PedidoResumo>('/api/pedidos', { ...f, canal_id: f.canal_id ? Number(f.canal_id) : null, prazo: f.prazo || null }));
    if (p) {
      aoFechar();
      setF({ cliente_nome: '', canal_id: '', prazo: '', obs: '' });
      navegar(`/pedidos/${p.id}`);
    }
  }

  return (
    <Modal
      aberto={aberto}
      aoFechar={aoFechar}
      titulo="Novo pedido"
      descricao="Cria o pedido e a pasta dele. Os itens você adiciona em seguida."
      rodape={
        <>
          <Botao onClick={aoFechar}>Cancelar</Botao>
          <Botao variante="primario" type="submit" form="novo-pedido">
            Criar pedido
          </Botao>
        </>
      }
    >
      <form id="novo-pedido" onSubmit={criar} className="grid grid-cols-2 gap-4">
        <Campo rotulo="Cliente" className="col-span-2">
          <Entrada autoFocus value={f.cliente_nome} onChange={mudar('cliente_nome')} list="clientes-pedido" placeholder="Nome ou usuário da Shopee" />
          <datalist id="clientes-pedido">
            {clientes.map((c) => (
              <option key={c.id} value={c.nome} />
            ))}
          </datalist>
        </Campo>
        <Campo rotulo="Onde vendeu">
          <Selecao value={f.canal_id} onChange={mudar('canal_id')}>
            {ativos.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nome}
              </option>
            ))}
          </Selecao>
        </Campo>
        <Campo rotulo="Enviar até">
          <Entrada type="date" value={f.prazo} onChange={mudar('prazo')} />
        </Campo>
        <Campo rotulo="Observações" className="col-span-2">
          <AreaTexto rows={2} value={f.obs} onChange={mudar('obs')} placeholder="Cor pedida, recado do cliente…" />
        </Campo>
      </form>
    </Modal>
  );
}

/** Corrige o que foi digitado ao criar: cliente, canal, prazo e observações. */
function EditarPedido({ pedido, aberto, aoFechar }: { pedido: PedidoResumo; aberto: boolean; aoFechar: () => void }) {
  const { data: clientes = [] } = useQuery({ queryKey: ['clientes'], queryFn: () => api.get<Cliente[]>('/api/clientes') });
  const { data: canais = [] } = useQuery({ queryKey: ['canais'], queryFn: () => api.get<Canal[]>('/api/t/canais') });
  const inicial = () => ({ cliente_nome: pedido.cliente_nome ?? '', canal_id: pedido.canal_id ? String(pedido.canal_id) : '', prazo: pedido.prazo ?? '', obs: pedido.obs });
  const [f, setF] = useState(inicial);
  const [salvando, setSalvando] = useState(false);
  const mudar = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((a) => ({ ...a, [k]: e.target.value }));
  useEffect(() => {
    if (aberto) setF(inicial());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberto]);

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    const corpo: Record<string, unknown> = { canal_id: f.canal_id ? Number(f.canal_id) : null, prazo: f.prazo || null, obs: f.obs };
    if (f.cliente_nome.trim() !== (pedido.cliente_nome ?? '')) corpo.cliente_nome = f.cliente_nome.trim();
    setSalvando(true);
    const r = await agir(() => api.put<PedidoResumo & { avisos?: string[] }>(`/api/pedidos/${pedido.id}`, corpo), 'Pedido atualizado');
    setSalvando(false);
    if (!r) return;
    for (const a of r.avisos ?? []) toast.warning(a, { duration: 9000 });
    aoFechar();
  }

  const ativos = canais.filter((c) => c.ativo || c.id === pedido.canal_id);
  return (
    <Modal
      aberto={aberto}
      aoFechar={aoFechar}
      titulo={`Editar pedido ${pedido.codigo}`}
      descricao="Trocou o nome do cliente? A pasta do pedido é renomeada junto, e os arquivos dos itens continuam ligados."
      rodape={
        <>
          <Botao onClick={aoFechar}>Cancelar</Botao>
          <Botao variante="primario" type="submit" form="editar-pedido" disabled={salvando}>
            {salvando ? 'Salvando…' : 'Salvar'}
          </Botao>
        </>
      }
    >
      <form id="editar-pedido" onSubmit={salvar} className="grid grid-cols-2 gap-4">
        <Campo rotulo="Cliente" className="col-span-2">
          <Entrada autoFocus value={f.cliente_nome} onChange={mudar('cliente_nome')} list="clientes-editar" placeholder="Nome ou usuário da Shopee" />
          <datalist id="clientes-editar">
            {clientes.map((c) => (
              <option key={c.id} value={c.nome} />
            ))}
          </datalist>
        </Campo>
        <Campo rotulo="Onde vendeu">
          <Selecao value={f.canal_id} onChange={mudar('canal_id')}>
            {ativos.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nome}
              </option>
            ))}
          </Selecao>
        </Campo>
        <Campo rotulo="Enviar até">
          <Entrada type="date" value={f.prazo} onChange={mudar('prazo')} />
        </Campo>
        <Campo rotulo="Observações" className="col-span-2">
          <AreaTexto rows={3} value={f.obs} onChange={mudar('obs')} placeholder="Cor pedida, recado do cliente…" />
        </Campo>
      </form>
    </Modal>
  );
}

// ------------------------------------------------------------------ lista

type Filtro = 'abertos' | 'enviados' | 'todos';

export function Pedidos() {
  const { data: pedidos = [], isLoading } = useQuery({ queryKey: ['pedidos'], queryFn: () => api.get<PedidoResumo[]>('/api/pedidos') });
  const [novo, setNovo] = useState(false);
  const [filtro, setFiltro] = useState<Filtro>('abertos');
  const abertos = pedidos.filter((p) => p.status !== 'enviado' && p.status !== 'cancelado');
  const enviados = pedidos.filter((p) => p.status === 'enviado');
  const lista = filtro === 'abertos' ? [...abertos].sort((a, b) => (a.prazo ?? '9999').localeCompare(b.prazo ?? '9999')) : filtro === 'enviados' ? enviados : pedidos;
  const botao = (
    <Botao variante="primario" icone={<Plus size={18} />} onClick={() => setNovo(true)}>
      Novo pedido
    </Botao>
  );

  return (
    <>
      <Cabecalho legenda="Pedidos" titulo="O que foi vendido" resumo="Cada pedido junta o cliente, o prazo e os itens. Os arquivos gerados ficam na pasta do pedido." acoes={botao} />
      {!isLoading && pedidos.length === 0 ? (
        <Vazio titulo="Nenhum pedido ainda" acao={botao}>
          Chegou uma venda? Crie o pedido, escolha o produto do catálogo, digite o nome e o Studio gera o arquivo e coloca na fila
          de impressão.
        </Vazio>
      ) : (
        <>
          <Abas<Filtro>
            className="mb-4"
            abas={[
              { id: 'abertos', nome: 'Em aberto', contagem: abertos.length },
              { id: 'enviados', nome: 'Enviados', contagem: enviados.length },
              { id: 'todos', nome: 'Todos', contagem: pedidos.length },
            ]}
            atual={filtro}
            aoMudar={setFiltro}
          />
          <Cartao className="p-2">
            {lista.length === 0 && <p className="px-3 py-4 text-suave">Nada por aqui.</p>}
            <ul>
              {lista.map((p) => {
                const feitos = p.itens.filter((i) => i.status === 'impresso').length;
                return (
                  <li key={p.id}>
                    <Link to={`/pedidos/${p.id}`} className="flex flex-wrap items-center gap-x-5 gap-y-1 rounded-p px-3 py-3 hover:bg-realce">
                      <span className="legenda w-20 text-suave">{p.codigo}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-bold">{p.cliente_nome || 'Sem cliente'}</span>
                        <span className="block truncate text-sm text-suave">
                          {p.itens.length ? p.itens.map((i) => (i.qtd > 1 ? `${numero(i.qtd)}× ` : '') + i.descricao).join(' · ') : 'Sem itens ainda'}
                        </span>
                      </span>
                      <span className="hidden w-28 text-sm text-suave md:block">{p.canal_nome}</span>
                      <span className="w-24 text-sm text-suave">{p.itens.length ? `${feitos} de ${p.itens.length} impressos` : ''}</span>
                      <span className="flex w-32 justify-end">{p.status === 'enviado' ? <span className="text-sm text-suave">{data(p.concluido_em)}</span> : <SeloPrazo quando={p.prazo} />}</span>
                      <span className="flex w-28 justify-end">
                        <SeloStatus status={p.status} />
                      </span>
                      <span className="w-24 text-right font-bold">{moeda(p.total)}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </Cartao>
        </>
      )}
      <NovoPedido aberto={novo} aoFechar={() => setNovo(false)} />
    </>
  );
}

// ------------------------------------------------------------------ marcar impresso

export function ModalImprimir({ item, aoFechar }: { item: Item | null; aoFechar: () => void }) {
  const dados = useDadosCusto();
  const [ficha, setFicha] = useState<Ficha>(FICHA_VAZIA);
  useEffect(() => {
    if (item) setFicha(item.ficha ?? { ...FICHA_VAZIA, filamentos: [{ filamento_id: null, gramas: 0 }] });
  }, [item]);
  const custo = custoDaFicha(ficha, dados);
  const semRolo = ficha.filamentos.some((f) => f.gramas > 0 && !f.filamento_id);

  async function confirmar() {
    if (!item) return;
    const ok = await agir(() => api.post(`/api/itens/${item.id}/imprimir`, { ficha }), 'Marcado como impresso');
    if (ok) aoFechar();
  }

  return (
    <Modal
      aberto={Boolean(item)}
      aoFechar={aoFechar}
      titulo="Marcar como impresso"
      descricao={item ? `${item.qtd > 1 ? `${numero(item.qtd)}× ` : ''}${item.descricao}. Confira o que foi gasto em cada unidade: é com isso que o custo fica registrado.` : ''}
      largura="max-w-2xl"
      rodape={
        <>
          <Botao onClick={aoFechar}>Cancelar</Botao>
          <Botao variante="primario" icone={<Check size={17} />} onClick={confirmar}>
            Marcar como impresso
          </Botao>
        </>
      }
    >
      <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_230px]">
        <EditorFicha ficha={ficha} aoMudar={setFicha} dados={dados} />
        <div>
          {custo && <QuadroCusto custo={custo} />}
          {semRolo && (
            <p className="mt-3 rounded-p bg-fundo px-3 py-2 text-xs text-suave">
              Sem escolher o filamento, o custo usa o preço médio dos filamentos cadastrados.
            </p>
          )}
        </div>
      </div>
    </Modal>
  );
}

// ------------------------------------------------------------------ adicionar item

type TipoNovo = 'produto' | 'projeto' | 'avulso';

function AdicionarItem({ pedido, aberto, aoFechar }: { pedido: PedidoResumo; aberto: boolean; aoFechar: () => void }) {
  const { data: produtos = [] } = useQuery({ queryKey: ['produtos'], queryFn: () => api.get<ProdutoResumo[]>('/api/produtos'), enabled: aberto });
  const { data: projetos = [] } = useQuery({ queryKey: ['projetos'], queryFn: () => api.get<ProjetoResumo[]>('/api/projetos'), enabled: aberto });
  const [tipo, setTipo] = useState<TipoNovo>('produto');
  const [produtoId, setProdutoId] = useState<number | null>(null);
  const [projetoId, setProjetoId] = useState<number | null>(null);
  const [valores, setValores] = useState<Valores>({});
  const [qtd, setQtd] = useState('1');
  const [preco, setPreco] = useState('');
  const [descricao, setDescricao] = useState('');
  const [salvando, setSalvando] = useState(false);
  const ativos = produtos.filter((p) => p.ativo);
  const { data: produto } = useQuery({
    queryKey: ['produto', String(produtoId)],
    queryFn: () => api.get<ProdutoDetalhe>(`/api/produtos/${produtoId}`),
    enabled: aberto && produtoId != null,
  });

  useEffect(() => {
    if (aberto) {
      setValores({});
      setQtd('1');
      setPreco('');
      setDescricao('');
    }
  }, [aberto, produtoId, tipo]);
  useEffect(() => {
    if (aberto && produtoId == null && ativos.length) setProdutoId(ativos[0].id);
  }, [aberto, ativos, produtoId]);

  const escolhido = ativos.find((p) => p.id === produtoId);
  // Preço por quantidade: conta o que já tem deste produto no pedido mais o que está entrando.
  const jaNoPedido = pedido.itens.filter((i) => i.produto_id === produtoId).reduce((s, i) => s + i.qtd, 0);
  const qtdTabela = jaNoPedido + (paraNumero(qtd) || 1);
  const tabela = escolhido ? precoPorQuantidade(escolhido.preco, escolhido.faixas, qtdTabela) : null;
  const proxima = escolhido?.faixas?.find((f) => f.a_partir > qtdTabela);
  const dicaPreco =
    tipo === 'produto' && escolhido?.faixas?.length && tabela ? (
      <>
        {tabela.faixa ? `Preço de ${numero(tabela.faixa.a_partir)}+ unidades` : 'Preço base'}
        {jaNoPedido > 0 && ` (${numero(qtdTabela)} no pedido)`}.
        {proxima && ` A partir de ${numero(proxima.a_partir)}, sai ${moeda(proxima.preco)} cada.`}
        {preco.trim() ? ' Com preço digitado, a tabela não vale para este item.' : ''}
      </>
    ) : undefined;
  const macroOk = produto?.tipo === 'macro' && produto.descricao && !produto.descricao.erro;

  async function adicionar(gerar: boolean) {
    setSalvando(true);
    const corpo =
      tipo === 'produto'
        ? { produto_id: produtoId, valores, qtd: paraNumero(qtd) || 1, preco_unit: preco.trim() ? paraNumero(preco) : undefined }
        : tipo === 'projeto'
          ? { projeto_id: projetoId, qtd: paraNumero(qtd) || 1, preco_unit: preco.trim() ? paraNumero(preco) : undefined }
          : { descricao, qtd: paraNumero(qtd) || 1, preco_unit: paraNumero(preco) };
    const item = await agir(() => api.post<Item>(`/api/pedidos/${pedido.id}/itens`, corpo));
    if (item && gerar && tipo === 'produto') {
      const r = await agir(() => api.post<{ item: Item }>(`/api/itens/${item.id}/gerar`), 'Arquivo gerado na pasta do pedido');
      if (r?.item.avisos.length) toast(`A macro avisou: ${r.item.avisos[0]}`, { duration: 9000 });
    }
    setSalvando(false);
    if (item) aoFechar();
  }

  const pode = tipo === 'produto' ? produtoId != null : tipo === 'projeto' ? projetoId != null : descricao.trim().length > 0;

  return (
    <Modal
      aberto={aberto}
      aoFechar={aoFechar}
      titulo="Adicionar item"
      largura="max-w-2xl"
      rodape={
        <>
          <Botao onClick={aoFechar}>Cancelar</Botao>
          {tipo === 'produto' && (
            <Botao onClick={() => adicionar(false)} disabled={!pode || salvando}>
              Só adicionar
            </Botao>
          )}
          <Botao variante="primario" icone={tipo === 'produto' ? <Sparkles size={17} /> : undefined} onClick={() => adicionar(true)} disabled={!pode || salvando}>
            {salvando ? 'Trabalhando…' : tipo === 'produto' ? 'Adicionar e gerar arquivo' : 'Adicionar item'}
          </Botao>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        <Abas<TipoNovo>
          className="self-start bg-fundo"
          abas={[
            { id: 'produto', nome: 'Do catálogo' },
            { id: 'projeto', nome: 'Sob medida' },
            { id: 'avulso', nome: 'Outro' },
          ]}
          atual={tipo}
          aoMudar={setTipo}
        />

        {tipo === 'produto' &&
          (ativos.length ? (
            <>
              <Campo rotulo="Produto">
                <Selecao value={produtoId ?? ''} onChange={(e) => setProdutoId(Number(e.target.value))}>
                  {ativos.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nome}
                      {p.preco ? ` (${moeda(p.preco)})` : ''}
                    </option>
                  ))}
                </Selecao>
              </Campo>
              {macroOk && produto?.descricao && (
                <FormMacro descricao={produto.descricao} base={produto.valores} valores={valores} aoMudar={setValores} rapidos={produto.campos_rapidos} />
              )}
            </>
          ) : (
            <p className="text-suave">
              O catálogo está vazio.{' '}
              <Link to="/catalogo" className="font-semibold text-acao">
                Cadastre um produto
              </Link>{' '}
              primeiro.
            </p>
          ))}

        {tipo === 'projeto' && (
          <Campo rotulo="Projeto sob medida" dica="O valor combinado do projeto vira o preço do item.">
            <Selecao value={projetoId ?? ''} onChange={(e) => setProjetoId(e.target.value ? Number(e.target.value) : null)}>
              <option value="">Escolha um projeto</option>
              {projetos
                .filter((p) => !p.arquivado)
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.codigo} · {p.titulo}
                  </option>
                ))}
            </Selecao>
          </Campo>
        )}

        {tipo === 'avulso' && (
          <Campo rotulo="O que é">
            <Entrada autoFocus value={descricao} onChange={(e) => setDescricao(e.target.value)} placeholder="Frete extra, peça de reposição…" />
          </Campo>
        )}

        <div className="grid grid-cols-2 gap-4">
          <Campo rotulo="Quantidade">
            <Entrada inputMode="decimal" value={qtd} onChange={(e) => setQtd(e.target.value)} />
          </Campo>
          <Campo rotulo="Preço de cada (R$)" dica={dicaPreco}>
            <Entrada
              inputMode="decimal"
              value={preco}
              onChange={(e) => setPreco(e.target.value)}
              placeholder={tipo === 'produto' && tabela?.preco ? tabela.preco.toFixed(2).replace('.', ',') : '0,00'}
            />
          </Campo>
        </div>
      </div>
    </Modal>
  );
}

// ------------------------------------------------------------------ item

export function LinhaItem({ item, pasta, compacto }: { item: Item; pasta: string; compacto?: boolean }) {
  const [gerando, setGerando] = useState(false);
  const [imprimindo, setImprimindo] = useState<Item | null>(null);
  const tresmf = item.arquivos.find((a) => a.toLowerCase().endsWith('.3mf'));
  // Peça pronta: uma mesa por arquivo fatiado ("Nome - 8 un - imprimir 2x.gcode.3mf").
  const mesas = item.arquivos
    .filter((a) => /\.gcode\.3mf$/i.test(a))
    .map((a) => {
      const m = a.match(/ - (\d+) un(?: - imprimir (\d+)x)?(?: \(\d+\))?\.gcode\.3mf$/i);
      return { arquivo: a, unidades: m ? Number(m[1]) : 0, vezes: m?.[2] ? Number(m[2]) : 1 };
    })
    .filter((m) => m.unidades > 0);
  const fatiado = mesas.length === 1 ? mesas[0].arquivo : undefined;
  // Mais de um arquivo, ou uma mesa que se imprime várias vezes: mostra cada mesa com o "× N".
  const listarMesas = mesas.length > 1 || (mesas[0]?.vezes ?? 1) > 1;

  async function gerar() {
    setGerando(true);
    await agir(() => api.post(`/api/itens/${item.id}/gerar`), 'Arquivo gerado na pasta do pedido');
    setGerando(false);
  }

  return (
    <div className={cx('flex flex-wrap items-center gap-4', !compacto && 'rounded-m bg-papel p-4')}>
      <Miniatura caminho={tresmf ?? null} marca={item.arquivos.length} className="h-20 w-20 shrink-0 rounded-m" />
      <div className="min-w-0 flex-1">
        <div className="font-bold break-words">
          {item.qtd > 1 && <span className="text-acao">{numero(item.qtd)}× </span>}
          {item.descricao}
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-1.5">
          {item.status === 'a_gerar' && <Selo tom="roxo">Falta gerar o arquivo</Selo>}
          {item.status === 'a_imprimir' && <Selo tom="azul">Pronto para imprimir</Selo>}
          {item.status === 'impresso' && (
            <Selo tom="turquesa">
              <Check size={12} strokeWidth={3.5} /> Impresso
            </Selo>
          )}
          {item.custo && <Selo>custou {moeda(item.custo.total)} cada</Selo>}
          <span className="text-sm text-suave">{moeda(item.preco_unit)} cada</span>
        </div>
        {item.avisos.map((a, i) => (
          <div key={i} className="mt-1.5 flex gap-1.5 text-sm">
            <TriangleAlert size={15} className="mt-0.5 shrink-0 text-coral" /> {a}
          </div>
        ))}
        {listarMesas && item.status !== 'a_gerar' && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {mesas.map((m) => (
              <button
                key={m.arquivo}
                type="button"
                onClick={() => abrir(m.arquivo, 'bambu')}
                title={`Abrir ${m.arquivo.split(/[\\/]/).pop()} no Bambu Studio`}
                className="inline-flex h-8 items-center gap-1.5 rounded-full bg-realce px-3 text-sm font-semibold transition hover:brightness-95"
              >
                <Printer size={14} /> Mesa com {m.unidades} un.{m.vezes > 1 && <span className="text-acao">× {m.vezes}</span>}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2">
        {item.status === 'a_gerar' && (
          <Botao variante="primario" tamanho="p" icone={<Sparkles size={15} />} onClick={gerar} disabled={gerando}>
            {gerando ? 'Gerando…' : 'Gerar arquivo'}
          </Botao>
        )}
        {item.status === 'a_imprimir' && (
          <>
            {listarMesas ? null : fatiado || tresmf ? (
              <Botao tamanho="p" onClick={() => abrir(fatiado ?? tresmf!, 'bambu')}>
                Abrir no Bambu
              </Botao>
            ) : (
              <Botao tamanho="p" icone={<FolderOpen size={15} />} onClick={() => abrir(pasta, 'pasta')}>
                Pasta
              </Botao>
            )}
            <Botao variante="primario" tamanho="p" icone={<Check size={15} />} onClick={() => setImprimindo(item)}>
              Imprimi
            </Botao>
          </>
        )}
        {item.status === 'impresso' && (
          <Botao
            variante="fantasma"
            tamanho="p"
            icone={<Undo2 size={15} />}
            title="Volta o item para a fila de impressão"
            onClick={() => agir(() => api.post(`/api/itens/${item.id}/desfazer-impressao`), 'Impressão desfeita')}
          >
            Desfazer
          </Botao>
        )}
        {!compacto && item.status !== 'impresso' && (
          <Botao variante="fantasma" tamanho="p" icone={<Trash2 size={15} />} aria-label={`Remover ${item.descricao}`} onClick={() => agir(() => api.del(`/api/itens/${item.id}`), 'Item removido')} />
        )}
      </div>
      <ModalImprimir item={imprimindo} aoFechar={() => setImprimindo(null)} />
    </div>
  );
}

// ------------------------------------------------------------------ pedido

export function Pedido() {
  const { id } = useParams();
  const navegar = useNavigate();
  const { data: p, error } = useQuery({ queryKey: ['pedido', id], queryFn: () => api.get<PedidoResumo>(`/api/pedidos/${id}`) });
  const dados = useDadosCusto();
  const [adicionando, setAdicionando] = useState(false);
  const [removendo, setRemovendo] = useState(false);
  const [editando, setEditando] = useState(false);

  if (error) {
    return (
      <Cartao>
        <h1 className="text-xl">Pedido não encontrado</h1>
        <Link to="/pedidos" className="mt-2 inline-block font-semibold text-acao">
          Voltar para os pedidos
        </Link>
      </Cartao>
    );
  }
  if (!p) return null;

  const canal = dados.canais.find((c) => c.id === p.canal_id) ?? SEM_TAXAS;
  let custo = 0;
  let lucro = 0;
  let estimado = false;
  for (const i of p.itens) {
    const c = i.custo?.total ?? (i.ficha ? (custoDaFicha(i.ficha, dados)?.total ?? 0) : 0);
    if (!i.custo) estimado = true;
    custo += c * i.qtd;
    lucro += analisarPreco(i.preco_unit, c, canal).lucro * i.qtd;
  }
  const taxas = p.total - custo - lucro;
  const mudar = (corpo: Record<string, unknown>, ok?: string) => agir(() => api.put(`/api/pedidos/${p.id}`, corpo), ok);

  return (
    <>
      <Link to="/pedidos" className="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-suave hover:text-tinta">
        <ArrowLeft size={16} /> Pedidos
      </Link>
      <header className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="legenda mb-1 text-acao">Pedido {p.codigo}</div>
          <h1 className="text-[2rem] leading-tight break-words">{p.cliente_nome || 'Sem cliente'}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <SeloStatus status={p.status} />
            {p.status !== 'enviado' && <SeloPrazo quando={p.prazo} />}
            {p.canal_nome && <Selo tom="contorno">{p.canal_nome}</Selo>}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Botao icone={<Pencil size={16} />} onClick={() => setEditando(true)}>
            Editar pedido
          </Botao>
          <Botao icone={<FolderOpen size={16} />} onClick={() => abrir(p.pasta, 'pasta')}>
            Abrir pasta
          </Botao>
          {p.status === 'pronto' && (
            <Botao variante="primario" icone={<Check size={17} />} onClick={() => mudar({ status: 'enviado' }, 'Pedido enviado')}>
              Marcar como enviado
            </Botao>
          )}
        </div>
      </header>

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex flex-col gap-3">
          {p.itens.map((i) => (
            <LinhaItem key={i.id} item={i} pasta={p.pasta} />
          ))}
          {p.itens.length === 0 && (
            <Cartao className="py-8">
              <h2 className="text-xl">O que o cliente pediu?</h2>
              <p className="mt-1 text-suave">Adicione um produto do catálogo, um projeto sob medida ou qualquer outra coisa que entre na conta.</p>
            </Cartao>
          )}
          <div>
            <Botao variante={p.itens.length ? 'secundario' : 'primario'} icone={<Plus size={18} />} onClick={() => setAdicionando(true)}>
              Adicionar item
            </Botao>
          </div>
        </div>

        <aside className="flex flex-col gap-4">
          <Cartao>
            <h2 className="mb-2 text-lg">Contas</h2>
            <Linha rotulo={`Itens (${p.itens.reduce((s, i) => s + i.qtd, 0)})`}>{moeda(p.total)}</Linha>
            {taxas > 0.005 && <Linha rotulo={`Taxas ${p.canal_nome ?? ''}`}>− {moeda(taxas)}</Linha>}
            <Linha rotulo={estimado ? 'Custo estimado' : 'Custo'}>− {moeda(custo)}</Linha>
            <div className="mt-1 flex items-center justify-between border-t border-linha pt-2">
              <span className="font-bold">Lucro</span>
              <span className={cx('rounded-full px-3 py-1 font-bold', lucro < 0 ? 'bg-coral text-white' : 'bg-turquesa text-roxo')}>{moeda(lucro)}</span>
            </div>
            {estimado && p.itens.length > 0 && <p className="mt-2 text-xs text-suave">O custo fica definitivo quando cada item é marcado como impresso.</p>}
          </Cartao>
          <Cartao className="flex flex-col gap-4">
            <Campo rotulo="Situação">
              <Selecao value={p.status} onChange={(e) => mudar({ status: e.target.value })}>
                {STATUS_PEDIDO.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.nome}
                  </option>
                ))}
              </Selecao>
            </Campo>
            <Campo rotulo="Enviar até">
              <Entrada key={p.prazo ?? ''} type="date" defaultValue={p.prazo ?? ''} onBlur={(e) => (e.target.value || null) !== p.prazo && mudar({ prazo: e.target.value || null })} />
            </Campo>
            <Campo rotulo="Onde vendeu">
              <Selecao value={p.canal_id ?? ''} onChange={(e) => mudar({ canal_id: e.target.value ? Number(e.target.value) : null })}>
                {dados.canais.map((c: Canal) => (
                  <option key={c.id} value={c.id}>
                    {c.nome}
                  </option>
                ))}
              </Selecao>
            </Campo>
            <Campo rotulo="Observações">
              <AreaTexto key={p.obs} rows={3} defaultValue={p.obs} onBlur={(e) => e.target.value !== p.obs && mudar({ obs: e.target.value }, 'Observações salvas')} />
            </Campo>
          </Cartao>
          <div>
            <Botao variante="fantasma" tamanho="p" icone={<Trash2 size={15} />} onClick={() => setRemovendo(true)}>
              Excluir pedido
            </Botao>
          </div>
        </aside>
      </div>

      <AdicionarItem pedido={p} aberto={adicionando} aoFechar={() => setAdicionando(false)} />
      <EditarPedido pedido={p} aberto={editando} aoFechar={() => setEditando(false)} />
      <Modal
        aberto={removendo}
        aoFechar={() => setRemovendo(false)}
        titulo="Excluir este pedido?"
        descricao="O pedido e os itens saem do Studio. A pasta com os arquivos continua no disco."
        rodape={
          <>
            <Botao onClick={() => setRemovendo(false)}>Cancelar</Botao>
            <Botao
              variante="alerta"
              onClick={async () => {
                const ok = await agir(() => api.del(`/api/pedidos/${p.id}`), 'Pedido excluído');
                if (ok) navegar('/pedidos');
              }}
            >
              Excluir pedido
            </Botao>
          </>
        }
      >
        <p className="rounded-p bg-fundo px-3 py-2 text-sm font-semibold break-all">{p.pasta}</p>
      </Modal>
    </>
  );
}
