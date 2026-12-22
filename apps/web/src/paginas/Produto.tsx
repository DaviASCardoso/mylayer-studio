import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Check, FolderOpen, Layers, ScanLine, Sparkles, Trash2, TriangleAlert } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import type { Fatiamento, Ficha, Geracao, PerfilFatia, Predefinicao, ProdutoDetalhe } from '@mylayer/core';
import { custoDaFicha, EditorFicha, QuadroCusto, QuadroPreco, useDadosCusto } from '../componentes/Custo.tsx';
import { FormMacro, type Valores } from '../componentes/FormMacro.tsx';
import { useEstado } from '../componentes/Layout.tsx';
import { SeletorPerfis, usePerfisFatia } from '../componentes/PerfisFatia.tsx';
import { EditorFaixas, faixasDaEdicao, faixasParaEdicao, type FaixaEditada } from '../componentes/PrecoQuantidade.tsx';
import { Miniatura } from '../componentes/Miniatura.tsx';
import { Visualizador } from '../componentes/Visualizador.tsx';
import { Abas, AreaTexto, Botao, Campo, Cartao, cx, Entrada, Interruptor, Modal, Selecao, Selo } from '../componentes/ui.tsx';
import { abrir, agir } from '../lib/acoes.ts';
import { api } from '../lib/api.ts';
import { numero, paraNumero } from '../lib/formato.ts';

type Aba = 'gerar' | 'ficha' | 'campos';

const nomeArquivo = (c: string) => c.split(/[\\/]/).pop() ?? c;

/** Resultado de uma geração: a peça em 3D, o recado da macro e os atalhos. */
export function ResultadoGeracao({ r }: { r: Geracao }) {
  const tresmf = r.arquivos.find((a) => a.toLowerCase().endsWith('.3mf'));
  if (!r.ok) {
    return (
      <Cartao className="ring-2 ring-coral ring-inset">
        <div className="flex items-center gap-2 font-bold">
          <TriangleAlert size={18} className="text-coral" /> Não gerou{r.nome && `: ${r.nome}`}
        </div>
        <p className="mt-2 whitespace-pre-wrap">{r.erro}</p>
      </Cartao>
    );
  }
  return (
    <Cartao className="entrar">
      {tresmf && <Visualizador caminho={tresmf} className="h-72" />}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 font-bold">
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-turquesa text-roxo">
              <Check size={13} strokeWidth={3.5} />
            </span>
            <span className="truncate">{tresmf ? nomeArquivo(tresmf) : 'Peça gerada'}</span>
          </div>
          <div className="text-sm text-suave">{r.arquivos.length} arquivos na pasta</div>
        </div>
        {tresmf && (
          <div className="flex gap-2">
            <Botao tamanho="p" icone={<FolderOpen size={15} />} onClick={() => abrir(tresmf, 'pasta')}>
              Pasta
            </Botao>
            <Botao tamanho="p" variante="primario" onClick={() => abrir(tresmf, 'bambu')}>
              Abrir no Bambu Studio
            </Botao>
          </div>
        )}
      </div>
      {r.avisos.length > 0 && (
        <ul className="mt-3 flex flex-col gap-1.5">
          {r.avisos.map((a, i) => (
            <li key={i} className="flex gap-2 rounded-p bg-fundo px-3 py-2 text-sm">
              <TriangleAlert size={16} className="mt-0.5 shrink-0 text-coral" /> {a}
            </li>
          ))}
        </ul>
      )}
      {r.resumo && <p className="mt-3 text-sm whitespace-pre-wrap text-suave">{r.resumo}</p>}
    </Cartao>
  );
}

function Gerar({ p }: { p: ProdutoDetalhe }) {
  const d = p.descricao!;
  const [valores, setValores] = useState<Valores>({});
  const [lote, setLote] = useState(false);
  const [nomes, setNomes] = useState('');
  const [gerando, setGerando] = useState(false);
  const [resultados, setResultados] = useState<Geracao[]>([]);
  const [salvando, setSalvando] = useState(false);
  const [nomePre, setNomePre] = useState('');
  const campoNome = d.campos.find((c) => c.nome === d.campo_nome);
  const podeLote = Boolean(campoNome) && !campoNome?.multilinha;
  const lista = nomes.split('\n').map((n) => n.trim()).filter(Boolean);

  async function gerar() {
    setGerando(true);
    const r = await agir(() => api.post<Geracao[]>(`/api/produtos/${p.id}/gerar`, { valores, nomes: lote ? lista : undefined }));
    setGerando(false);
    if (!r) return;
    setResultados(r);
    const ok = r.filter((x) => x.ok).length;
    if (ok === r.length) toast.success(ok === 1 ? 'Peça gerada' : `${ok} peças geradas`);
    else toast.error(`${r.length - ok} de ${r.length} não geraram`);
  }

  async function salvarPre(e: React.FormEvent) {
    e.preventDefault();
    const ok = await agir(() => api.post('/api/t/predefinicoes', { produto_id: p.id, nome: nomePre.trim(), valores }), 'Predefinição salva');
    if (ok) {
      setSalvando(false);
      setNomePre('');
    }
  }

  return (
    <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <Cartao className="flex flex-col gap-5">
        {p.predefinicoes.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-sm font-semibold">Predefinições</span>
            {p.predefinicoes.map((pre: Predefinicao) => (
              <span key={pre.id} className="group inline-flex items-center rounded-full bg-realce">
                <button type="button" className="h-8 pr-2 pl-3 text-sm font-semibold" onClick={() => setValores({ ...pre.valores })}>
                  {pre.nome}
                </button>
                <button
                  type="button"
                  className="pr-2.5 text-suave hover:text-coral"
                  aria-label={`Excluir predefinição ${pre.nome}`}
                  onClick={() => agir(() => api.del(`/api/t/predefinicoes/${pre.id}`), 'Predefinição excluída')}
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        )}

        {lote && podeLote ? (
          <Campo rotulo={`${campoNome?.rotulo ?? 'Nomes'}, um por linha`} dica={lista.length ? `${lista.length} peças, um arquivo para cada` : 'Cole a lista de nomes do pedido.'}>
            <AreaTexto rows={6} value={nomes} onChange={(e) => setNomes(e.target.value)} placeholder={'Laura\nMiguel\nHelena'} autoFocus />
          </Campo>
        ) : null}

        <FormMacro
          descricao={d}
          base={p.valores}
          valores={valores}
          aoMudar={setValores}
          rapidos={p.campos_rapidos}
          ocultar={lote && podeLote && campoNome ? [campoNome.nome] : []}
        />

        {Object.keys(valores).length > 0 && (
          <div className="-mb-2 flex flex-wrap gap-1">
            <Botao tamanho="p" variante="fantasma" onClick={() => setSalvando(true)}>
              Salvar como predefinição
            </Botao>
            <Botao tamanho="p" variante="fantasma" onClick={() => setValores({})}>
              Voltar aos padrões
            </Botao>
          </div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-linha pt-4">
          <div>{podeLote && <Interruptor ligado={lote} aoMudar={setLote} rotulo="Vários nomes" />}</div>
          <Botao variante="primario" icone={<Sparkles size={17} />} onClick={gerar} disabled={gerando || (lote && podeLote && !lista.length)}>
            {gerando ? 'Gerando no FreeCAD…' : lote && lista.length > 1 ? `Gerar ${lista.length} peças` : 'Gerar peça'}
          </Botao>
        </div>
      </Cartao>

      <div className="flex flex-col gap-4">
        {gerando && (
          <Cartao className="flex h-40 items-center justify-center text-suave">
            <span className="animate-pulse font-semibold">O FreeCAD está desenhando a peça…</span>
          </Cartao>
        )}
        {!gerando && resultados.map((r, i) => <ResultadoGeracao key={i} r={r} />)}
        {!gerando && !resultados.length && (
          <Cartao className="text-suave">
            Preencha o nome e gere. O 3MF sai montado, com as cores separadas, e você abre direto no Bambu Studio. As peças
            avulsas ficam em <span className="font-semibold break-all text-tinta">{p.pasta}\avulsos</span>; as de um pedido vão para a
            pasta do pedido.
          </Cartao>
        )}
      </div>

      <Modal
        aberto={salvando}
        aoFechar={() => setSalvando(false)}
        titulo="Salvar como predefinição"
        descricao="Guarda os ajustes que você mexeu agora, para aplicar com um clique da próxima vez."
        rodape={
          <>
            <Botao onClick={() => setSalvando(false)}>Cancelar</Botao>
            <Botao variante="primario" type="submit" form="form-pre" disabled={!nomePre.trim()}>
              Salvar predefinição
            </Botao>
          </>
        }
      >
        <form id="form-pre" onSubmit={salvarPre}>
          <Campo rotulo="Nome">
            <Entrada autoFocus value={nomePre} onChange={(e) => setNomePre(e.target.value)} placeholder="Tamanho grande, sem argola…" />
          </Campo>
        </form>
      </Modal>
    </div>
  );
}

export function FichaPreco({ p }: { p: ProdutoDetalhe }) {
  const dados = useDadosCusto();
  const [ficha, setFicha] = useState<Ficha>(p.ficha);
  const [preco, setPreco] = useState(p.preco ? String(p.preco).replace('.', ',') : '');
  const [canalId, setCanalId] = useState<number | null>(p.canal_id);
  const [faixas, setFaixas] = useState<FaixaEditada[]>(() => faixasParaEdicao(p.faixas));
  useEffect(() => {
    setFicha(p.ficha);
  }, [p.id, p.ficha]);
  useEffect(() => {
    setFaixas(faixasParaEdicao(p.faixas));
  }, [p.id, p.faixas]);
  const [perfil, setPerfil] = useState<Partial<PerfilFatia>>(p.perfil_fatia ?? {});
  useEffect(() => {
    setPerfil(p.perfil_fatia ?? {});
  }, [p.id, p.perfil_fatia]);
  const perfilLimpo = { processo: perfil.processo || '', filamento: perfil.filamento || '' };
  const perfilSalvo = { processo: p.perfil_fatia?.processo || '', filamento: p.perfil_fatia?.filamento || '' };
  const canais = dados.canais.filter((c) => c.ativo);
  const canal = canais.find((c) => c.id === canalId) ?? canais[0];
  const custo = custoDaFicha(ficha, dados);
  const faixasLimpas = faixasDaEdicao(faixas);
  const mudou =
    JSON.stringify(ficha) !== JSON.stringify(p.ficha) ||
    paraNumero(preco) !== p.preco ||
    (canal?.id ?? null) !== p.canal_id ||
    JSON.stringify(faixasLimpas) !== JSON.stringify(p.faixas ?? []) ||
    JSON.stringify(perfilLimpo) !== JSON.stringify(perfilSalvo);

  async function lerFatiado() {
    const f = await agir(() => api.get<Pick<Ficha, 'filamentos' | 'minutos'>>(`/api/produtos/${p.id}/fatiado`));
    if (f) {
      setFicha((a) => ({ ...a, filamentos: f.filamentos, minutos: f.minutos }));
      toast.success('Gramas e tempo lidos do arquivo fatiado');
    }
  }

  if (!custo || !dados.parametros) return null;
  return (
    <div className="grid items-start gap-5 lg:grid-cols-2">
      <div className="flex flex-col gap-5">
        <Cartao>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg">Ficha técnica</h2>
            <Botao tamanho="p" variante="fantasma" icone={<ScanLine size={15} />} onClick={lerFatiado} title="Procura um .gcode.3mf na pasta do produto">
              Ler do arquivo fatiado
            </Botao>
          </div>
          <EditorFicha ficha={ficha} aoMudar={setFicha} dados={dados} />
        </Cartao>
        {p.tipo === 'fixo' ? (
          <CartaoMedir p={p} aoMedir={setFicha} />
        ) : (
          <CartaoFatiar p={p} perfil={perfil} aoMudarPerfil={setPerfil} aoFatiar={(f) => setFicha(f)} />
        )}
      </div>
      <div className="flex flex-col gap-5">
        <Cartao>
          <QuadroCusto custo={custo} />
        </Cartao>
        <Cartao>
          <div className="mb-4 grid grid-cols-2 gap-3">
            <Campo rotulo="Onde vende">
              <Selecao value={canal?.id ?? ''} onChange={(e) => setCanalId(Number(e.target.value))}>
                {canais.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome}
                  </option>
                ))}
              </Selecao>
            </Campo>
            <Campo rotulo="Preço de venda (R$)">
              <Entrada inputMode="decimal" value={preco} onChange={(e) => setPreco(e.target.value)} placeholder="0,00" />
            </Campo>
          </div>
          <QuadroPreco custo={custo.total} canal={canal} margem={dados.parametros.margem_pct} preco={paraNumero(preco)} />
        </Cartao>
        <Cartao>
          <h2 className="text-lg">Preço por quantidade</h2>
          <p className="mt-1 mb-4 text-sm text-suave">
            Quanto mais unidades no pedido, menor o preço de cada. Itens deste produto no mesmo pedido somam: 10 chaveiros com nomes
            diferentes contam como 10.
          </p>
          <EditorFaixas
            base={paraNumero(preco)}
            faixas={faixas}
            aoMudar={setFaixas}
            custo={custo.total}
            canal={canal}
            margem={dados.parametros.margem_pct}
          />
        </Cartao>
        <div className="flex justify-end">
          <Botao
            variante="primario"
            disabled={!mudou}
            onClick={() => agir(() => api.put(`/api/produtos/${p.id}`, { ficha, preco: paraNumero(preco), canal_id: canal?.id ?? null, faixas: faixasLimpas, perfil_fatia: perfilLimpo }), 'Ficha e preços salvos')}
          >
            Salvar ficha e preços
          </Botao>
        </div>
      </div>
    </div>
  );
}

/** Fatia a amostra agora no Bambu Studio e joga os gramas e o tempo na ficha (falta salvar). */
function CartaoFatiar({
  p,
  perfil,
  aoMudarPerfil,
  aoFatiar,
}: {
  p: ProdutoDetalhe;
  perfil: Partial<PerfilFatia>;
  aoMudarPerfil: (v: Partial<PerfilFatia>) => void;
  aoFatiar: (ficha: Ficha) => void;
}) {
  const { data: estado } = useEstado();
  const { data: perfis } = usePerfisFatia();
  const [fatiando, setFatiando] = useState(false);
  const [ultimo, setUltimo] = useState<Fatiamento | null>(null);
  if (!estado || !perfis) return null;
  const a = estado.ajustes.fatiar;
  const herdado = { processo: a.processo || perfis.automatico.processo, filamento: a.filamento || perfis.automatico.filamento };

  async function fatiarAgora() {
    setFatiando(true);
    try {
      const r = await api.post<Fatiamento & { ficha: Ficha }>(`/api/produtos/${p.id}/fatiar`, perfil);
      setUltimo(r);
      aoFatiar(r.ficha);
      toast.success('Fatiado. Gramas e tempo na ficha: confira e salve.');
      for (const av of r.avisos) toast.warning(av);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Não consegui fatiar.');
    } finally {
      setFatiando(false);
    }
  }

  return (
    <Cartao className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-lg">Fatiamento</h2>
          <p className="mt-1 text-sm text-suave">
            {a.automatico ? 'Toda peça gerada sai fatiada com estes perfis.' : 'Fatiar sozinho está desligado em Ajustes; aqui dá para fatiar a amostra na hora.'}
          </p>
        </div>
        <Botao tamanho="p" icone={<Layers size={15} />} onClick={fatiarAgora} disabled={fatiando || !perfis.ok}>
          {fatiando ? 'Fatiando…' : 'Fatiar a amostra'}
        </Botao>
      </div>
      {perfis.ok ? (
        <SeletorPerfis valor={perfil} aoMudar={aoMudarPerfil} herdado={herdado} nomeHerdado="Igual aos Ajustes" perfis={perfis} />
      ) : (
        <Selo tom="coral">
          <TriangleAlert size={13} /> {perfis.erro}
        </Selo>
      )}
      {ultimo && (
        <div className="flex flex-wrap items-center gap-2 rounded-m bg-fundo p-3 text-sm">
          <Selo tom="turquesa">
            <Check size={13} strokeWidth={3} /> {numero(ultimo.gramas)} g · {ultimo.minutos} min
          </Selo>
          {ultimo.pausas > 0 && <Selo tom="roxo">{ultimo.pausas === 1 ? '1 pausa' : `${ultimo.pausas} pausas`} na troca de cor</Selo>}
          <button type="button" className="text-suave underline-offset-2 hover:underline" onClick={() => abrir(ultimo.arquivo, 'bambu')}>
            Abrir no Bambu Studio
          </button>
        </div>
      )}
    </Cartao>
  );
}

/** Peça pronta: fatia uma cópia do 3MF com as configurações dele e põe na ficha o que dá por unidade. */
function CartaoMedir({ p, aoMedir }: { p: ProdutoDetalhe; aoMedir: (ficha: Ficha) => void }) {
  const [medindo, setMedindo] = useState(false);
  const [ultimo, setUltimo] = useState<Fatiamento | null>(null);
  const u = Math.max(1, p.unidades_arquivo || 1);

  async function medir() {
    setMedindo(true);
    try {
      const r = await api.post<Fatiamento & { ficha: Ficha }>(`/api/produtos/${p.id}/fatiar`, {});
      setUltimo(r);
      aoMedir(r.ficha);
      toast.success('Medido. Gramas e tempo de uma unidade na ficha: confira e salve.');
      for (const av of r.avisos) toast.warning(av);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Não consegui medir.');
    } finally {
      setMedindo(false);
    }
  }

  return (
    <Cartao className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <h2 className="text-lg">Fatiamento</h2>
          <p className="mt-1 text-sm text-suave">
            Vale o que está no 3MF: processo, filamento e pausas. O Studio fatia uma cópia
            {u > 1 ? ` e divide pelas ${u} unidades que ela traz` : ''}.
          </p>
        </div>
        <Botao tamanho="p" icone={<Layers size={15} />} onClick={medir} disabled={medindo || !p.arquivo_fixo}>
          {medindo ? 'Medindo…' : 'Medir no Bambu Studio'}
        </Botao>
      </div>
      {ultimo && (
        <div className="flex flex-wrap items-center gap-2 rounded-m bg-fundo p-3 text-sm">
          <Selo tom="turquesa">
            <Check size={13} strokeWidth={3} /> {numero(ultimo.gramas)} g · {ultimo.minutos} min por unidade
          </Selo>
          {ultimo.pausas > 0 && <Selo tom="roxo">{ultimo.pausas === 1 ? '1 pausa' : `${ultimo.pausas} pausas`}</Selo>}
        </div>
      )}
    </Cartao>
  );
}

function CamposPadroes({ p }: { p: ProdutoDetalhe }) {
  const d = p.descricao!;
  const [rapidos, setRapidos] = useState<string[]>(p.campos_rapidos);
  const [valores, setValores] = useState<Valores>(p.valores);
  useEffect(() => {
    setRapidos(p.campos_rapidos);
    setValores(p.valores);
  }, [p.id, p.campos_rapidos, p.valores]);
  const mudou = JSON.stringify(rapidos) !== JSON.stringify(p.campos_rapidos) || JSON.stringify(valores) !== JSON.stringify(p.valores);
  const grupos = [...new Set(d.campos.map((c) => c.grupo))];
  const limpos = Object.fromEntries(Object.entries(valores).filter(([k, v]) => v !== d.campos.find((c) => c.nome === k)?.padrao));

  return (
    <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <Cartao>
        <h2 className="text-lg">O que aparece no dia a dia</h2>
        <p className="mt-1 mb-4 text-sm text-suave">Marque só o que muda de um pedido para o outro. O resto fica guardado em "Mais ajustes".</p>
        <div className="flex flex-col gap-4">
          {grupos.map((g) => (
            <fieldset key={g}>
              <legend className="legenda mb-1.5 text-suave">{g}</legend>
              <div className="flex flex-wrap gap-1.5">
                {d.campos
                  .filter((c) => c.grupo === g)
                  .map((c) => {
                    const on = rapidos.includes(c.nome);
                    return (
                      <button
                        key={c.nome}
                        type="button"
                        aria-pressed={on}
                        onClick={() => setRapidos((a) => (on ? a.filter((x) => x !== c.nome) : [...a, c.nome]))}
                        className={cx('h-8 rounded-full px-3 text-sm font-semibold transition', on ? 'bg-roxo text-cinza' : 'bg-realce text-tinta hover:brightness-95')}
                      >
                        {c.rotulo}
                      </button>
                    );
                  })}
              </div>
            </fieldset>
          ))}
        </div>
      </Cartao>
      <Cartao>
        <h2 className="text-lg">Padrões deste produto</h2>
        <p className="mt-1 mb-4 text-sm text-suave">
          Valores que toda peça deste produto usa, no lugar dos padrões da macro. A macro em si não é alterada.
        </p>
        <FormMacro descricao={d} base={{}} valores={valores} aoMudar={setValores} rapidos={[]} />
      </Cartao>
      <div className="flex items-center justify-end gap-3 xl:col-span-2">
        {Object.keys(limpos).length > 0 && <span className="text-sm text-suave">{Object.keys(limpos).length} ajustes diferentes da macro</span>}
        <Botao variante="primario" disabled={!mudou} onClick={() => agir(() => api.put(`/api/produtos/${p.id}`, { campos_rapidos: rapidos, valores: limpos }), 'Ajustes do produto salvos')}>
          Salvar ajustes
        </Botao>
      </div>
    </div>
  );
}

/** A página inteira recomeça ao trocar de produto: aba, preço digitado e ficha nunca vêm do produto anterior. */
export function Produto() {
  const { id } = useParams();
  return <PaginaProduto key={id} id={id} />;
}

function PaginaProduto({ id }: { id: string | undefined }) {
  const navegar = useNavigate();
  const { data: p, error } = useQuery({ queryKey: ['produto', id], queryFn: () => api.get<ProdutoDetalhe>(`/api/produtos/${id}`) });
  const [aba, setAba] = useState<Aba | null>(null);
  const [removendo, setRemovendo] = useState(false);

  if (error) {
    return (
      <Cartao>
        <h1 className="text-xl">Produto não encontrado</h1>
        <Link to="/catalogo" className="mt-2 inline-block font-semibold text-acao">
          Voltar para o catálogo
        </Link>
      </Cartao>
    );
  }
  if (!p) return null;
  if (p.tipo === 'fixo') return <Navigate to={`/prontas/${p.id}`} replace />;
  const macroOk = p.tipo === 'macro' && p.descricao && !p.descricao.erro;
  const atual: Aba = aba ?? (macroOk ? 'gerar' : 'ficha');

  return (
    <>
      <Link to="/catalogo" className="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-suave hover:text-tinta">
        <ArrowLeft size={16} /> Catálogo
      </Link>
      <header className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <Miniatura caminho={p.capa || p.arquivo_fixo || null} marca={p.id} alt={p.nome} className="h-20 w-20 shrink-0 rounded-m" />
        <div className="min-w-0 flex-1">
          <div className="legenda mb-1 text-acao">Macro {p.macro.replace(/\.FCMacro$/i, '')}</div>
          <input
            key={p.nome}
            defaultValue={p.nome}
            aria-label="Nome do produto"
            onBlur={(e) => e.target.value.trim() && e.target.value.trim() !== p.nome && agir(() => api.put(`/api/produtos/${p.id}`, { nome: e.target.value.trim() }), 'Nome salvo')}
            onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
            className="w-full rounded-p bg-transparent text-[2rem] leading-tight font-bold outline-none hover:bg-papel focus:bg-papel focus:ring-2 focus:ring-acao"
          />
          {!p.ativo && <Selo tom="contorno">Fora de linha</Selo>}
        </div>
        <div className="flex flex-wrap gap-2">
          <Botao variante="fantasma" onClick={() => agir(() => api.put(`/api/produtos/${p.id}`, { ativo: !p.ativo }), p.ativo ? 'Produto fora de linha' : 'Produto de volta ao catálogo')}>
            {p.ativo ? 'Tirar de linha' : 'Voltar ao catálogo'}
          </Botao>
          <Botao variante="fantasma" icone={<Trash2 size={16} />} aria-label="Excluir do catálogo" title="Excluir do catálogo" onClick={() => setRemovendo(true)} />
          <Botao icone={<FolderOpen size={16} />} onClick={() => abrir(p.pasta, 'pasta')} disabled={!p.pasta_existe}>
            Abrir pasta
          </Botao>
        </div>
      </header>

      {!macroOk && (
        <Cartao className="mb-5 ring-2 ring-coral ring-inset">
          <strong>Esta macro não roda sozinha.</strong>
          <p className="mt-1 text-sm">{p.descricao?.erro}</p>
        </Cartao>
      )}

      <Abas<Aba>
        className="mb-5"
        abas={[
          ...(macroOk ? [{ id: 'gerar' as Aba, nome: 'Gerar peça' }] : []),
          { id: 'ficha', nome: 'Custo e preço' },
          ...(macroOk ? [{ id: 'campos' as Aba, nome: 'Ajustes da macro' }] : []),
        ]}
        atual={atual}
        aoMudar={setAba}
      />
      {atual === 'gerar' && macroOk && <Gerar p={p} />}
      {atual === 'ficha' && <FichaPreco key={p.id} p={p} />}
      {atual === 'campos' && macroOk && <CamposPadroes p={p} />}

      <Modal
        aberto={removendo}
        aoFechar={() => setRemovendo(false)}
        titulo="Excluir este produto do catálogo?"
        descricao="A ficha, o preço e as predefinições saem do Studio. A pasta do produto e os arquivos continuam no disco."
        rodape={
          <>
            <Botao onClick={() => setRemovendo(false)}>Cancelar</Botao>
            <Botao
              variante="alerta"
              onClick={async () => {
                const ok = await agir(() => api.del(`/api/produtos/${p.id}`), 'Produto excluído do catálogo');
                if (ok) navegar('/catalogo');
              }}
            >
              Excluir do catálogo
            </Botao>
          </>
        }
      >
        <p className="rounded-p bg-fundo px-3 py-2 text-sm font-semibold break-all">{p.pasta}</p>
      </Modal>
    </>
  );
}
