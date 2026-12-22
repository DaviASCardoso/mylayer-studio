import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, Check, FileBox, FolderOpen, Minus, Package, Plus, Printer, Repeat, Trash2, TriangleAlert, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import {
  analisarPreco,
  limparFaixas,
  planoMesas,
  precoPorQuantidade,
  SEM_TAXAS,
  type Canal,
  type Cliente,
  type Geracao,
  type MesaGerada,
  type PedidoResumo,
  type ProdutoDetalhe,
} from '@mylayer/core';
import { Miniatura } from '../componentes/Miniatura.tsx';
import { Visualizador } from '../componentes/Visualizador.tsx';
import { Abas, AreaTexto, Botao, Campo, Cartao, cx, Entrada, Modal, Selecao, Selo } from '../componentes/ui.tsx';
import { abrir, agir } from '../lib/acoes.ts';
import { api, recarregar } from '../lib/api.ts';
import { duracao, moeda, numero, paraNumero } from '../lib/formato.ts';
import { FichaPreco } from './Produto.tsx';
import { escolher3mf, nomeArquivo, porMesa } from './Prontas.tsx';

type Aba = 'pedido' | 'ficha' | 'arquivo';

interface Montado {
  ok: boolean;
  erro?: string;
  resumo: string;
  mesas: MesaGerada[];
  avisos: string[];
  pedido?: PedidoResumo;
  qtd: number;
}

const RAPIDAS = [1, 5, 10, 25, 50, 100];

// ------------------------------------------------------------------ fazer pedido

function Quantidade({ valor, aoMudar, faixas }: { valor: number; aoMudar: (n: number) => void; faixas: number[] }) {
  const [texto, setTexto] = useState(String(valor));
  useEffect(() => setTexto(String(valor)), [valor]);
  const atalhos = [...new Set([...RAPIDAS, ...faixas])].sort((a, b) => a - b);
  const mudar = (n: number) => aoMudar(Math.max(1, Math.min(9999, Math.floor(n) || 1)));
  return (
    <div>
      <div className="mb-1.5 text-sm font-semibold">Quantas unidades</div>
      <div className="flex items-center gap-2">
        <Botao type="button" variante="secundario" icone={<Minus size={18} />} aria-label="Uma a menos" onClick={() => mudar(valor - 1)} disabled={valor <= 1} />
        <input
          inputMode="numeric"
          aria-label="Quantidade"
          value={texto}
          onChange={(e) => {
            const t = e.target.value.replace(/\D/g, '').slice(0, 4);
            setTexto(t);
            if (Number(t) > 0) mudar(Number(t));
          }}
          onBlur={() => setTexto(String(valor))}
          className="h-14 w-28 rounded-m bg-fundo text-center text-3xl font-bold tabular-nums outline-none focus:ring-2 focus:ring-acao"
        />
        <Botao type="button" variante="secundario" icone={<Plus size={18} />} aria-label="Uma a mais" onClick={() => mudar(valor + 1)} />
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {atalhos.map((n) => (
          <button
            key={n}
            type="button"
            onClick={() => mudar(n)}
            aria-pressed={n === valor}
            className={cx(
              'h-8 min-w-10 rounded-full px-3 text-sm font-semibold tabular-nums transition',
              n === valor ? 'bg-roxo text-cinza' : faixas.includes(n) ? 'bg-realce text-acao ring-1 ring-acao/40 ring-inset' : 'bg-realce hover:brightness-95',
            )}
            title={faixas.includes(n) ? 'Começa uma faixa de preço' : undefined}
          >
            {n}
          </button>
        ))}
      </div>
    </div>
  );
}

function CartaoMesa({ m, destaque }: { m: MesaGerada; destaque?: boolean }) {
  return (
    <div className={cx('flex items-center gap-3 rounded-m p-3', destaque ? 'bg-realce' : 'bg-fundo')}>
      <Miniatura caminho={m.projeto} marca={m.fatiado} className="h-16 w-16 shrink-0 rounded-p" />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2 font-bold">
          {numero(m.unidades)} un. na mesa
          {m.vezes > 1 && (
            <Selo tom="roxo">
              <Repeat size={12} /> imprimir {m.vezes}×
            </Selo>
          )}
        </div>
        <div className="text-sm text-suave">
          {numero(m.gramas)} g · {duracao(m.minutos)}
          {m.vezes > 1 ? ' cada' : ''}
        </div>
      </div>
      <div className="flex shrink-0 gap-1.5">
        <Botao tamanho="p" variante="fantasma" icone={<FolderOpen size={15} />} aria-label="Mostrar na pasta" title="Mostrar na pasta" onClick={() => abrir(m.fatiado, 'pasta')} />
        <Botao tamanho="p" variante="primario" icone={<Printer size={15} />} onClick={() => abrir(m.fatiado, 'bambu')} title={nomeArquivo(m.fatiado)}>
          Abrir
        </Botao>
      </div>
    </div>
  );
}

function Resultado({ r }: { r: Montado }) {
  if (!r.ok) {
    return (
      <Cartao className="ring-2 ring-coral ring-inset">
        <div className="flex items-center gap-2 font-bold">
          <TriangleAlert size={18} className="text-coral" /> Não montei as mesas
        </div>
        <p className="mt-2 whitespace-pre-wrap">{r.erro}</p>
        {r.pedido && (
          <p className="mt-2 text-sm text-suave">
            O pedido {r.pedido.codigo} foi criado mesmo assim: dá para tentar de novo em{' '}
            <Link to={`/pedidos/${r.pedido.id}`} className="font-semibold text-acao">
              Gerar arquivo
            </Link>
            .
          </p>
        )}
      </Cartao>
    );
  }
  const total = r.mesas.reduce((s, m) => s + m.vezes, 0);
  return (
    <Cartao className="entrar flex flex-col gap-4">
      {r.mesas[0] && <Visualizador caminho={r.mesas[0].projeto} className="h-72" />}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 font-bold">
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-turquesa text-roxo">
              <Check size={13} strokeWidth={3.5} />
            </span>
            {numero(r.qtd)} un. em {total === 1 ? '1 mesa' : `${total} mesas`}
          </div>
          <div className="text-sm text-suave">{r.pedido ? `Na pasta do pedido ${r.pedido.codigo}` : 'Na pasta avulsos da peça'}, já fatiadas.</div>
        </div>
        {r.pedido && (
          <Link to={`/pedidos/${r.pedido.id}`}>
            <Botao tamanho="p" icone={<ArrowRight size={15} />}>
              Ir para o pedido
            </Botao>
          </Link>
        )}
      </div>
      <div className="flex flex-col gap-2">
        {r.mesas.map((m, i) => (
          <CartaoMesa key={m.fatiado} m={m} destaque={i === 0} />
        ))}
      </div>
      {r.avisos.length > 0 && (
        <ul className="flex flex-col gap-1.5">
          {r.avisos.map((a, i) => (
            <li key={i} className="flex gap-2 rounded-p bg-fundo px-3 py-2 text-sm">
              <TriangleAlert size={16} className="mt-0.5 shrink-0 text-coral" /> {a}
            </li>
          ))}
        </ul>
      )}
      <p className="text-sm whitespace-pre-wrap text-suave">{r.resumo}</p>
    </Cartao>
  );
}

function FazerPedido({ p, aoMedir }: { p: ProdutoDetalhe; aoMedir: () => void }) {
  const { data: canais = [] } = useQuery({ queryKey: ['canais'], queryFn: () => api.get<Canal[]>('/api/t/canais') });
  const { data: clientes = [] } = useQuery({ queryKey: ['clientes'], queryFn: () => api.get<Cliente[]>('/api/clientes') });
  const [qtd, setQtd] = useState(1);
  const [f, setF] = useState({ cliente_nome: '', canal_id: '', prazo: '', obs: '' });
  const [montando, setMontando] = useState<'pedido' | 'avulso' | null>(null);
  const [resultado, setResultado] = useState<Montado | null>(null);
  const mudar = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((a) => ({ ...a, [k]: e.target.value }));

  const ativos = canais.filter((c) => c.ativo);
  const canal = ativos.find((c) => String(c.id) === f.canal_id) ?? ativos.find((c) => c.id === p.canal_id) ?? ativos[0] ?? SEM_TAXAS;
  const faixas = limparFaixas(p.faixas);
  const { preco, faixa } = precoPorQuantidade(p.preco, faixas, qtd);
  const proxima = faixas.find((x) => x.a_partir > qtd);
  const analise = analisarPreco(preco, p.custo.total, canal);
  const u = Math.max(1, p.unidades_arquivo || 1);
  const mesa = porMesa(p);
  const plano = planoMesas(qtd, u, mesa ? mesa / u : null);
  const nMesas = plano.mesas.reduce((s, m) => s + m.vezes, 0);
  const tempo = p.ficha?.minutos ? p.ficha.minutos * qtd : null;

  async function montar(tipo: 'pedido' | 'avulso') {
    setMontando(tipo);
    setResultado(null);
    try {
      if (tipo === 'pedido') {
        const r = await api.post<Omit<Montado, 'qtd'> & { pedido: PedidoResumo }>(`/api/produtos/${p.id}/pedido`, {
          qtd,
          cliente_nome: f.cliente_nome,
          canal_id: 'id' in canal ? canal.id : null,
          prazo: f.prazo || null,
          obs: f.obs,
        });
        setResultado({ ...r, qtd });
        if (r.ok) toast.success(`Pedido ${r.pedido.codigo} criado, mesas prontas`);
        else toast.error(`Pedido ${r.pedido.codigo} criado, mas as mesas não saíram`);
        setF({ cliente_nome: '', canal_id: f.canal_id, prazo: '', obs: '' });
      } else {
        const [g] = await api.post<(Geracao & { nome: string })[]>(`/api/produtos/${p.id}/gerar`, { qtd });
        setResultado({ ok: g.ok, erro: g.erro, resumo: g.resumo, mesas: g.mesas ?? [], avisos: g.avisos, qtd });
        if (g.ok) toast.success('Mesas montadas na pasta avulsos');
      }
      await recarregar();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Não consegui montar as mesas.');
    } finally {
      setMontando(null);
    }
  }

  return (
    <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <Cartao className="flex flex-col gap-5">
        <Quantidade valor={qtd} aoMudar={setQtd} faixas={faixas.map((x) => x.a_partir)} />

        <div className="rounded-m bg-fundo p-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <div className="text-sm text-suave">Total</div>
              <div className="text-3xl leading-tight font-bold tabular-nums">{moeda(preco * qtd)}</div>
            </div>
            <div className="text-right">
              <div className="font-semibold tabular-nums">{moeda(preco)} cada</div>
              {faixa ? <Selo tom="roxo">faixa {numero(faixa.a_partir)}+ un.</Selo> : faixas.length > 0 && <span className="text-sm text-suave">preço cheio</span>}
            </div>
          </div>
          {p.custo.total > 0 && preco > 0 && (
            <div className={cx('mt-3 border-t border-linha pt-3 text-sm', analise.lucro < 0 ? 'text-coral' : 'text-suave')}>
              Lucro no pedido ≈ <strong className={analise.lucro < 0 ? '' : 'text-tinta'}>{moeda(analise.lucro * qtd)}</strong> ({numero(analise.margem_pct)}% depois das
              taxas {'nome' in canal && canal.nome ? `da ${canal.nome}` : ''})
            </div>
          )}
          {proxima && (
            <div className="mt-2 text-sm text-suave">
              Com mais {numero(proxima.a_partir - qtd)} un. (a partir de {numero(proxima.a_partir)}), cada uma sai por{' '}
              <button type="button" className="font-semibold text-acao hover:underline" onClick={() => setQtd(proxima.a_partir)}>
                {moeda(proxima.preco)}
              </button>
              .
            </div>
          )}
          {!p.preco && <div className="mt-2 text-sm text-coral">Sem preço ainda: defina em Custo e preço.</div>}
        </div>

        <div className="flex items-start gap-3 rounded-m p-1 text-sm">
          <FileBox size={18} className="mt-0.5 shrink-0 text-acao" />
          <div>
            {mesa ? (
              <>
                Cabem {numero(mesa)} un. por mesa:{' '}
                <strong>
                  {nMesas === 1
                    ? `1 mesa com ${numero(plano.mesas[0].copias * u)} un.`
                    : `${nMesas} mesas (${plano.mesas.map((m) => `${m.vezes > 1 ? `${m.vezes}× ` : ''}${numero(m.copias * u)} un.`).join(' + ')})`}
                </strong>
              </>
            ) : (
              <>O Bambu Studio descobre quantas cabem na mesa ao montar (só na primeira vez demora mais).</>
            )}
            {tempo != null && <span className="text-suave"> · ≈ {duracao(tempo)} de impressora</span>}
            {plano.sobra > 0 && (
              <div className="mt-0.5 text-suave">
                O 3MF traz {u} un. por cópia: saem {numero(plano.unidades)} ({numero(plano.sobra)} a mais).
              </div>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4 border-t border-linha pt-4">
          <Campo rotulo="Cliente" className="col-span-2">
            <Entrada value={f.cliente_nome} onChange={mudar('cliente_nome')} list="clientes-pronta" placeholder="Nome ou usuário da Shopee (opcional)" />
            <datalist id="clientes-pronta">
              {clientes.map((c) => (
                <option key={c.id} value={c.nome} />
              ))}
            </datalist>
          </Campo>
          <Campo rotulo="Onde vendeu">
            <Selecao value={'id' in canal ? String(canal.id) : ''} onChange={mudar('canal_id')}>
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
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-linha pt-4">
          <Botao variante="fantasma" tamanho="p" onClick={() => montar('avulso')} disabled={montando != null} title="Para estoque: as mesas vão para a pasta avulsos da peça">
            {montando === 'avulso' ? 'Montando…' : 'Só as mesas, sem pedido'}
          </Botao>
          <Botao variante="primario" icone={<Package size={17} />} onClick={() => montar('pedido')} disabled={montando != null || !p.arquivo_fixo}>
            {montando === 'pedido' ? 'Montando as mesas…' : `Criar pedido de ${numero(qtd)} un.`}
          </Botao>
        </div>
      </Cartao>

      <div className="flex flex-col gap-4">
        {montando && (
          <Cartao className="flex h-48 flex-col items-center justify-center gap-1 text-center text-suave">
            <span className="animate-pulse font-semibold">O Bambu Studio está organizando {numero(plano.copias)} {plano.copias === 1 ? 'cópia' : 'cópias'} na mesa…</span>
            <span className="text-sm">{mesa ? 'Alguns segundos.' : 'Na primeira vez ele testa quantas cabem: pode levar meio minuto.'}</span>
          </Cartao>
        )}
        {!montando && resultado && <Resultado r={resultado} />}
        {!montando && !resultado && (
          <Cartao>
            {p.arquivo_fixo ? <Visualizador caminho={p.arquivo_fixo} className="h-80" /> : <p className="text-suave">Esta peça ainda não tem um 3MF. Escolha em Arquivo.</p>}
            <div className="mt-4 flex flex-wrap items-center gap-1.5 text-sm">
              {p.unidades_arquivo > 1 && <Selo tom="contorno">{p.unidades_arquivo} un. no 3MF</Selo>}
              {p.acompanha.map((a) => (
                <Selo key={a} tom="azul">
                  + {a}
                </Selo>
              ))}
              {p.obs && <p className="mt-1 w-full text-suave">{p.obs}</p>}
            </div>
            {!p.ficha?.minutos && p.arquivo_fixo && (
              <button type="button" className="mt-3 text-sm font-semibold text-acao hover:underline" onClick={aoMedir}>
                A ficha ainda não tem gramas e tempo: medir no Bambu Studio
              </button>
            )}
          </Cartao>
        )}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ arquivo e detalhes

function ArquivoDetalhes({ p }: { p: ProdutoDetalhe }) {
  const [unidades, setUnidades] = useState(String(p.unidades_arquivo || 1));
  const [acompanha, setAcompanha] = useState<string[]>(p.acompanha ?? []);
  const [novo, setNovo] = useState('');
  const [obs, setObs] = useState(p.obs);
  const [trocando, setTrocando] = useState(false);
  useEffect(() => {
    setUnidades(String(p.unidades_arquivo || 1));
    setAcompanha(p.acompanha ?? []);
    setObs(p.obs);
  }, [p.id, p.unidades_arquivo, p.acompanha, p.obs]);
  const u = Math.max(1, Math.floor(paraNumero(unidades)) || 1);
  const mudou = u !== p.unidades_arquivo || JSON.stringify(acompanha) !== JSON.stringify(p.acompanha ?? []) || obs !== p.obs;
  const mesa = porMesa(p);
  const outros = p.arquivos.filter((a) => a.ext === '.3mf' && a.caminho !== p.arquivo_fixo);

  function incluir() {
    const t = novo.trim();
    if (t && !acompanha.includes(t)) setAcompanha([...acompanha, t]);
    setNovo('');
  }

  async function trocar(origem?: string) {
    const c = origem ?? (await escolher3mf(p.arquivo_fixo));
    if (!c) return;
    setTrocando(true);
    try {
      const r = await api.post<ProdutoDetalhe & { avisos: string[] }>(`/api/produtos/${p.id}/arquivo`, { arquivo: c });
      await recarregar();
      toast.success('3MF trocado e medido de novo');
      for (const a of r.avisos ?? []) toast.warning(a);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Não consegui trocar o 3MF.');
    } finally {
      setTrocando(false);
    }
  }

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_380px]">
      <Cartao>
        {p.arquivo_fixo ? <Visualizador caminho={p.arquivo_fixo} className="h-[56vh]" /> : <p className="text-suave">Escolha o 3MF da peça ao lado.</p>}
      </Cartao>
      <div className="flex flex-col gap-5">
        <Cartao className="flex flex-col gap-3">
          <div>
            <div className="text-sm font-semibold">3MF da peça</div>
            <div className="mt-0.5 text-sm break-all text-suave">{p.arquivo_fixo ? nomeArquivo(p.arquivo_fixo) : 'Nenhum'}</div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {mesa ? <Selo tom="azul">cabem {numero(mesa)} un. por mesa</Selo> : <Selo tom="contorno">mesa ainda não medida</Selo>}
          </div>
          <div className="flex flex-wrap gap-2">
            <Botao tamanho="p" variante="primario" disabled={!p.arquivo_fixo} onClick={() => abrir(p.arquivo_fixo, 'bambu')}>
              Abrir no Bambu Studio
            </Botao>
            <Botao tamanho="p" onClick={() => trocar()} disabled={trocando}>
              {trocando ? 'Trocando…' : 'Trocar 3MF…'}
            </Botao>
          </div>
          {outros.length > 0 && (
            <details className="text-sm">
              <summary className="cursor-pointer text-suave">Outros 3MF na pasta ({outros.length})</summary>
              <ul className="mt-2 flex flex-col gap-1">
                {outros.map((a) => (
                  <li key={a.caminho} className="flex items-center justify-between gap-2">
                    <span className="min-w-0 truncate" title={a.rel}>
                      {a.rel}
                    </span>
                    <button type="button" className="shrink-0 font-semibold text-acao hover:underline" onClick={() => trocar(a.caminho)} disabled={trocando}>
                      Usar
                    </button>
                  </li>
                ))}
              </ul>
            </details>
          )}
          <p className="text-xs text-suave">Mexeu no 3MF no Bambu Studio e salvou? O Studio percebe e mede a mesa de novo no próximo pedido.</p>
        </Cartao>

        <Cartao className="flex flex-col gap-4">
          <Campo rotulo="Unidades no 3MF" dica="Quantas peças vendidas uma cópia do arquivo traz.">
            <Entrada inputMode="numeric" value={unidades} onChange={(e) => setUnidades(e.target.value.replace(/\D/g, ''))} />
          </Campo>
          <div>
            <div className="mb-1.5 text-sm font-semibold">Acompanha</div>
            <div className="flex flex-wrap gap-1.5">
              {acompanha.map((a) => (
                <span key={a} className="inline-flex h-8 items-center gap-1 rounded-full bg-realce pr-1.5 pl-3 text-sm font-semibold">
                  {a}
                  <button type="button" aria-label={`Tirar ${a}`} className="text-suave hover:text-coral" onClick={() => setAcompanha(acompanha.filter((x) => x !== a))}>
                    <X size={14} />
                  </button>
                </span>
              ))}
              <input
                value={novo}
                onChange={(e) => setNovo(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ',') {
                    e.preventDefault();
                    incluir();
                  }
                }}
                onBlur={incluir}
                placeholder={acompanha.length ? 'Mais um…' : 'Argola, saquinho…'}
                className="h-8 min-w-32 flex-1 rounded-full bg-fundo px-3 text-sm outline-none focus:ring-2 focus:ring-acao"
              />
            </div>
            <p className="mt-1.5 text-xs text-suave">Enter para incluir. O custo de cada item vai na ficha, em Materiais.</p>
          </div>
          <Campo rotulo="Descrição">
            <AreaTexto rows={3} value={obs} onChange={(e) => setObs(e.target.value)} placeholder="Medidas, cores, como montar…" />
          </Campo>
          <div className="flex justify-end">
            <Botao
              variante="primario"
              disabled={!mudou}
              onClick={() => agir(() => api.put(`/api/produtos/${p.id}`, { unidades_arquivo: u, acompanha, obs }), 'Detalhes salvos')}
            >
              Salvar detalhes
            </Botao>
          </div>
        </Cartao>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ página

/** A página recomeça ao trocar de peça: quantidade e resultado nunca vêm da anterior. */
export function PecaPronta() {
  const { id } = useParams();
  return <Pagina key={id} id={id} />;
}

function Pagina({ id }: { id: string | undefined }) {
  const navegar = useNavigate();
  const { data: p, error } = useQuery({ queryKey: ['produto', id], queryFn: () => api.get<ProdutoDetalhe>(`/api/produtos/${id}`) });
  const [aba, setAba] = useState<Aba>('pedido');
  const [removendo, setRemovendo] = useState(false);

  if (error) {
    return (
      <Cartao>
        <h1 className="text-xl">Peça não encontrada</h1>
        <Link to="/prontas" className="mt-2 inline-block font-semibold text-acao">
          Voltar para as peças prontas
        </Link>
      </Cartao>
    );
  }
  if (!p) return null;
  if (p.tipo !== 'fixo') return <Navigate to={`/catalogo/${p.id}`} replace />;

  return (
    <>
      <Link to="/prontas" className="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-suave hover:text-tinta">
        <ArrowLeft size={16} /> Peças prontas
      </Link>
      <header className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <Miniatura caminho={p.capa || p.arquivo_fixo || null} marca={`${p.id}-${p.arquivo_fixo}`} alt={p.nome} className="h-20 w-20 shrink-0 rounded-m" />
        <div className="min-w-0 flex-1">
          <div className="legenda mb-1 text-acao">Peça pronta</div>
          <input
            key={p.nome}
            defaultValue={p.nome}
            aria-label="Nome da peça"
            onBlur={(e) => e.target.value.trim() && e.target.value.trim() !== p.nome && agir(() => api.put(`/api/produtos/${p.id}`, { nome: e.target.value.trim() }), 'Nome salvo')}
            onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
            className="w-full rounded-p bg-transparent text-[2rem] leading-tight font-bold outline-none hover:bg-papel focus:bg-papel focus:ring-2 focus:ring-acao"
          />
          {!p.ativo && <Selo tom="contorno">Fora de linha</Selo>}
        </div>
        <div className="flex flex-wrap gap-2">
          <Botao variante="fantasma" onClick={() => agir(() => api.put(`/api/produtos/${p.id}`, { ativo: !p.ativo }), p.ativo ? 'Peça fora de linha' : 'Peça de volta')}>
            {p.ativo ? 'Tirar de linha' : 'Voltar a vender'}
          </Botao>
          <Botao variante="fantasma" icone={<Trash2 size={16} />} aria-label="Excluir peça" title="Excluir peça" onClick={() => setRemovendo(true)} />
          <Botao icone={<FolderOpen size={16} />} onClick={() => abrir(p.pasta, 'pasta')} disabled={!p.pasta_existe}>
            Abrir pasta
          </Botao>
        </div>
      </header>

      <Abas<Aba>
        className="mb-5"
        abas={[
          { id: 'pedido', nome: 'Fazer pedido' },
          { id: 'ficha', nome: 'Custo e preço' },
          { id: 'arquivo', nome: 'Arquivo e detalhes' },
        ]}
        atual={aba}
        aoMudar={setAba}
      />
      {aba === 'pedido' && <FazerPedido p={p} aoMedir={() => setAba('ficha')} />}
      {aba === 'ficha' && <FichaPreco key={p.id} p={p} />}
      {aba === 'arquivo' && <ArquivoDetalhes p={p} />}

      <Modal
        aberto={removendo}
        aoFechar={() => setRemovendo(false)}
        titulo="Excluir esta peça?"
        descricao="A ficha e o preço saem do Studio. A pasta da peça e os arquivos continuam no disco."
        rodape={
          <>
            <Botao onClick={() => setRemovendo(false)}>Cancelar</Botao>
            <Botao
              variante="alerta"
              onClick={async () => {
                const ok = await agir(() => api.del(`/api/produtos/${p.id}`), 'Peça excluída');
                if (ok) navegar('/prontas');
              }}
            >
              Excluir peça
            </Botao>
          </>
        }
      >
        <p className="rounded-p bg-fundo px-3 py-2 text-sm font-semibold break-all">{p.pasta}</p>
      </Modal>
    </>
  );
}
