import { useQuery } from '@tanstack/react-query';
import {
  Archive,
  ArrowLeft,
  Box,
  Camera,
  Check,
  FileText,
  FolderOpen,
  Image as IconeImagem,
  LayoutGrid,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  STATUS_PROJETO,
  type ArquivoPasta,
  type Filamento,
  type ProjetoDetalhe,
  type ResultadoTeste,
  type Tarefa,
  type Teste,
} from '@mylayer/core';
import { useDadosCusto } from '../componentes/Custo.tsx';
import { Visualizador } from '../componentes/Visualizador.tsx';
import {
  Abas,
  Amostra,
  AreaTexto,
  Botao,
  Cartao,
  Campo,
  cx,
  Entrada,
  Linha,
  Modal,
  PilhaCamadas,
  Selo,
} from '../componentes/ui.tsx';
import { abrir, agir } from '../lib/acoes.ts';
import { api, urlArquivo } from '../lib/api.ts';
import { dataHora, moeda, tamanho } from '../lib/formato.ts';
import { CampoGramas, CampoTempo, CustosDoProjeto, EscolhaFilamento } from './ProjetoCustos.tsx';
import { SeloPrazo } from './SobMedida.tsx';

const ehImagem = (ext: string) => ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg'].includes(ext);
const eh3d = (a: { ext: string; nome: string }) => (a.ext === '.3mf' && !/\.gcode\.3mf$/i.test(a.nome)) || a.ext === '.stl';


// ------------------------------------------------------------------ tarefas

function Tarefas({ p }: { p: ProjetoDetalhe }) {
  const [nova, setNova] = useState('');
  const [editando, setEditando] = useState<number | null>(null);

  const alternar = (t: Tarefa) => agir(() => api.put(`/api/t/tarefas/${t.id}`, { feita: !t.feita }));
  const [sobre, setSobre] = useState<number | null>(null);

  /** Solta a tarefa arrastada logo acima da tarefa alvo. */
  function mover(id: number, alvo: Tarefa) {
    setSobre(null);
    if (!id || id === alvo.id) return;
    const i = p.tarefas.findIndex((t) => t.id === alvo.id);
    const anterior = p.tarefas[i - 1];
    if (anterior?.id === id) return;
    const ordem = anterior ? (anterior.ordem + alvo.ordem) / 2 : alvo.ordem - 1;
    agir(() => api.put(`/api/t/tarefas/${id}`, { ordem }));
  }
  const renomear = (t: Tarefa, texto: string) => {
    setEditando(null);
    if (texto.trim() && texto !== t.texto) agir(() => api.put(`/api/t/tarefas/${t.id}`, { texto: texto.trim() }));
  };
  async function adicionar(e: React.FormEvent) {
    e.preventDefault();
    if (!nova.trim()) return;
    await agir(() => api.post(`/api/projetos/${p.id}/tarefas`, { texto: nova }));
    setNova('');
  }

  return (
    <Cartao>
      <div className="mb-3 flex items-end justify-between gap-3">
        <div>
          <h2 className="text-lg">Tarefas</h2>
          <p className="text-sm text-suave">
            {p.tarefas_total ? `${p.tarefas_feitas} de ${p.tarefas_total} feitas · arraste para reordenar` : 'Nenhuma tarefa ainda'}
          </p>
        </div>
        <PilhaCamadas total={p.tarefas_total} feitas={p.tarefas_feitas} largura={54} maximo={12} />
      </div>
      <ul className="-mx-2 flex flex-col">
        {p.tarefas.map((t) => (
          <li
            key={t.id}
            draggable={editando !== t.id}
            onDragStart={(e) => {
              e.dataTransfer.setData('text/plain', String(t.id));
              e.dataTransfer.effectAllowed = 'move';
            }}
            onDragOver={(e) => {
              e.preventDefault();
              setSobre(t.id);
            }}
            onDragLeave={() => setSobre((atual) => (atual === t.id ? null : atual))}
            onDrop={(e) => {
              e.preventDefault();
              mover(Number(e.dataTransfer.getData('text/plain')), t);
            }}
            className={cx('group flex cursor-grab items-start gap-2.5 rounded-p px-2 py-1.5 hover:bg-realce', sobre === t.id && 'shadow-[inset_0_2px_0_var(--acao)]')}
          >
            <button
              type="button"
              role="checkbox"
              aria-checked={t.feita}
              aria-label={t.texto}
              onClick={() => alternar(t)}
              className={cx(
                'mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full ring-2 transition ring-inset',
                t.feita ? 'bg-turquesa text-roxo ring-turquesa' : 'ring-linha hover:ring-acao',
              )}
            >
              {t.feita && <Check size={13} strokeWidth={3.5} />}
            </button>
            {editando === t.id ? (
              <input
                autoFocus
                defaultValue={t.texto}
                onBlur={(e) => renomear(t, e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                  if (e.key === 'Escape') setEditando(null);
                }}
                className="min-w-0 flex-1 rounded bg-papel px-1 ring-2 ring-acao outline-none"
              />
            ) : (
              <span
                onDoubleClick={() => setEditando(t.id)}
                className={cx('min-w-0 flex-1 leading-snug break-words', t.feita && 'text-suave line-through')}
                title="Dê dois cliques para editar"
              >
                {t.texto}
              </span>
            )}
            <button
              type="button"
              onClick={() => agir(() => api.del(`/api/t/tarefas/${t.id}`))}
              className="mt-0.5 text-suave opacity-0 transition group-hover:opacity-100 hover:text-coral focus-visible:opacity-100"
              aria-label={`Remover tarefa: ${t.texto}`}
            >
              <X size={16} />
            </button>
          </li>
        ))}
      </ul>
      <form onSubmit={adicionar} className="mt-3 flex gap-2">
        <Entrada value={nova} onChange={(e) => setNova(e.target.value)} placeholder="Adicionar tarefa" aria-label="Nova tarefa" />
        <Botao type="submit" icone={<Plus size={18} />} aria-label="Adicionar tarefa" disabled={!nova.trim()} />
      </form>
    </Cartao>
  );
}

// ------------------------------------------------------------------ situação

/** De quem é a vez (você, o cliente ou encerrado) e, ao lado, o status específico: a próxima tarefa. */
function Situacao({ p }: { p: ProjetoDetalhe }) {
  const mudar = (corpo: Record<string, unknown>, ok?: string) => agir(() => api.put(`/api/projetos/${p.id}`, corpo), ok);
  const tudoFeito = p.tarefas_total > 0 && p.tarefas_feitas === p.tarefas_total;
  return (
    <Cartao className="mb-6 flex flex-wrap items-center gap-x-6 gap-y-4">
      <div className="inline-flex flex-wrap gap-1 rounded-full bg-fundo p-1" role="radiogroup" aria-label="De quem é a vez">
        {STATUS_PROJETO.map((st) => (
          <button
            key={st.id}
            type="button"
            role="radio"
            aria-checked={p.status === st.id}
            title={st.dica}
            onClick={() => p.status !== st.id && mudar({ status: st.id })}
            className={cx(
              'h-9 rounded-full px-4 text-sm font-semibold whitespace-nowrap transition',
              p.status !== st.id && 'text-suave hover:text-tinta',
              p.status === st.id && (st.id === 'concluido' ? 'bg-turquesa font-bold text-roxo' : 'bg-roxo text-cinza'),
            )}
          >
            {st.nome}
          </button>
        ))}
      </div>

      <div className="min-w-[240px] flex-1">
        {p.status === 'aguardando' ? (
          <Entrada
            key={`${p.id}${p.espera}`}
            defaultValue={p.espera}
            placeholder="O que falta o cliente responder? Ex.: aprovar a foto do teste"
            aria-label="O que falta o cliente responder"
            onBlur={(e) => e.target.value.trim() !== p.espera && mudar({ espera: e.target.value.trim() })}
            onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
          />
        ) : p.status === 'concluido' ? (
          <span className="text-suave">Projeto encerrado. Reabra escolhendo "Com você".</span>
        ) : (
          <div>
            <div className="legenda text-suave">{p.proxima_tarefa ? 'Agora' : 'Tarefas'}</div>
            <div className="font-bold break-words">
              {p.proxima_tarefa ?? (tudoFeito ? 'Tudo feito.' : 'Monte ao lado a lista do que fazer neste projeto.')}
            </div>
          </div>
        )}
      </div>

      {p.status === 'andamento' && tudoFeito && (
        <Botao variante="primario" icone={<Check size={17} />} onClick={() => mudar({ status: 'concluido' }, 'Projeto concluído')}>
          Concluir projeto
        </Botao>
      )}
    </Cartao>
  );
}

// ------------------------------------------------------------------ testes

const RESULTADOS: { id: ResultadoTeste; nome: string }[] = [
  { id: 'pendente', nome: 'Sem resultado' },
  { id: 'ok', nome: 'Funcionou' },
  { id: 'falhou', nome: 'Falhou' },
];

function CartaoTeste({ t, filamentos }: { t: Teste; filamentos: Filamento[] }) {
  const foto = useRef<HTMLInputElement>(null);
  const [apagando, setApagando] = useState(false);
  const salvar = (dados: Partial<Teste>) => agir(() => api.put(`/api/testes/${t.id}`, dados));

  async function enviarFoto(arquivo: File | undefined) {
    if (!arquivo) return;
    await agir(() => api.put(`/api/testes/${t.id}/foto`, arquivo, arquivo.type || 'image/jpeg'), 'Foto guardada');
  }

  return (
    <Cartao className="entrar flex flex-col gap-5 md:flex-row">
      <div className="flex shrink-0 flex-col gap-2 md:w-44">
        {t.foto ? (
          <a href={urlArquivo(t.foto)} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-m" title="Foto do teste impresso">
            <img src={urlArquivo(t.foto)} alt={`Foto do teste ${t.numero}`} className="aspect-square w-full object-cover" />
          </a>
        ) : (
          <button
            type="button"
            onClick={() => foto.current?.click()}
            className="flex aspect-square w-full flex-col items-center justify-center gap-1 rounded-m bg-fundo text-sm text-suave hover:text-tinta"
          >
            <Camera size={22} />
            Foto do teste
          </button>
        )}
        <input ref={foto} type="file" accept="image/*" hidden onChange={(e) => enviarFoto(e.target.files?.[0])} />
        {t.foto && (
          <Botao tamanho="p" variante="fantasma" icone={<Camera size={15} />} onClick={() => foto.current?.click()}>
            Trocar foto
          </Botao>
        )}
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <h3 className="text-2xl">Teste {t.numero}</h3>
          <div className="w-40">
            <Entrada
              type="date"
              aria-label="Dia em que foi impresso"
              value={t.impresso_em ?? ''}
              onChange={(e) => salvar({ impresso_em: e.target.value || null })}
            />
          </div>
          {(t.custo ?? 0) > 0 && <span className="text-sm text-suave">custou {moeda(t.custo ?? 0)}</span>}
          <span className="flex-1" />
          <Botao tamanho="p" variante="fantasma" icone={<Trash2 size={15} />} aria-label={`Apagar teste ${t.numero}`} onClick={() => setApagando(true)} />
        </div>

        <div className="mt-3 inline-flex flex-wrap gap-1 rounded-full bg-fundo p-1" role="radiogroup" aria-label="Resultado do teste">
          {RESULTADOS.map((r) => (
            <button
              key={r.id}
              type="button"
              role="radio"
              aria-checked={t.resultado === r.id}
              onClick={() => t.resultado !== r.id && salvar({ resultado: r.id })}
              className={cx(
                'h-8 rounded-full px-3.5 text-sm font-semibold transition',
                t.resultado !== r.id && 'text-suave hover:text-tinta',
                t.resultado === r.id && r.id === 'ok' && 'bg-turquesa font-bold text-roxo',
                t.resultado === r.id && r.id === 'falhou' && 'bg-coral font-bold text-white',
                t.resultado === r.id && r.id === 'pendente' && 'bg-papel text-tinta',
              )}
            >
              {r.nome}
            </button>
          ))}
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <CampoGramas valor={t.gramas} aoSalvar={(gramas) => salvar({ gramas })} />
          <CampoTempo valor={t.minutos} aoSalvar={(minutos) => salvar({ minutos })} />
          <EscolhaFilamento className="col-span-2" valor={t.filamento_id} filamentos={filamentos} aoMudar={(filamento_id) => salvar({ filamento_id })} />
        </div>

        <div className="mt-3 grid gap-3">
          <Campo rotulo="O que foi testado">
            <AreaTexto
              key={`n${t.id}`}
              rows={2}
              defaultValue={t.nota}
              placeholder="Encaixe com 0,2 mm de folga, letra em relevo…"
              onBlur={(e) => e.target.value !== t.nota && salvar({ nota: e.target.value })}
            />
          </Campo>
          {t.resultado === 'falhou' && (
            <Campo rotulo="O que deu errado">
              <Entrada
                key={`m${t.id}`}
                defaultValue={t.motivo}
                placeholder="Encaixe ficou apertado, descolou da mesa…"
                onBlur={(e) => e.target.value !== t.motivo && salvar({ motivo: e.target.value })}
              />
            </Campo>
          )}
        </div>
      </div>

      <Modal
        aberto={apagando}
        aoFechar={() => setApagando(false)}
        titulo={`Apagar o teste ${t.numero}?`}
        rodape={
          <>
            <Botao onClick={() => setApagando(false)}>Cancelar</Botao>
            <Botao variante="alerta" onClick={() => agir(() => api.del(`/api/testes/${t.id}`), 'Teste apagado').then(() => setApagando(false))}>
              Apagar
            </Botao>
          </>
        }
      >
        <p className="text-suave">Ele sai da lista e do custo do projeto. A foto continua na pasta do projeto.</p>
      </Modal>
    </Cartao>
  );
}

function Testes({ p, filamentos }: { p: ProjetoDetalhe; filamentos: Filamento[] }) {
  const novo = () => agir(() => api.post(`/api/projetos/${p.id}/testes`, {}), 'Teste cadastrado');
  return (
    <div className="flex flex-col gap-4">
      {p.lista_testes.length ? (
        p.lista_testes.map((t) => <CartaoTeste key={t.id} t={t} filamentos={filamentos} />)
      ) : (
        <Cartao className="py-10">
          <h2 className="text-xl">Nenhum teste ainda</h2>
          <p className="mt-2 max-w-xl text-suave">
            Cada vez que imprimir um teste, cadastre aqui com as gramas e o tempo que o fatiador mostrou. Eles somam no custo do
            projeto, na aba Custos.
          </p>
          <Botao className="mt-4 self-start" variante="primario" icone={<Plus size={17} />} onClick={novo}>
            Cadastrar teste
          </Botao>
        </Cartao>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ arquivos

function ListaArquivos({ p, aoVer }: { p: ProjetoDetalhe; aoVer: (caminho: string, titulo: string) => void }) {
  if (!p.arquivos.length) {
    return <Cartao className="text-suave">A pasta está vazia. Salve aqui o 3MF, os STL e as imagens de referência.</Cartao>;
  }
  return (
    <Cartao className="p-2">
      <ul>
        {p.arquivos.map((a: ArquivoPasta) => {
          const Icone = eh3d(a) ? Box : ehImagem(a.ext) ? IconeImagem : FileText;
          const podeVer = eh3d(a) || ehImagem(a.ext);
          return (
            <li key={a.rel} className="group flex items-center gap-3 rounded-p px-3 py-2 hover:bg-realce">
              <Icone size={18} className="shrink-0 text-suave" />
              <span className="min-w-0 flex-1 truncate font-semibold" title={a.rel}>
                {a.rel}
              </span>
              <span className="hidden w-20 text-right text-sm text-suave sm:block">{tamanho(a.tamanho)}</span>
              <span className="hidden w-32 text-right text-sm text-suave lg:block">{dataHora(a.alterado)}</span>
              <span className="flex w-56 justify-end gap-1">
                {podeVer && (
                  <Botao tamanho="p" variante="fantasma" onClick={() => aoVer(a.caminho, a.rel)}>
                    Ver
                  </Botao>
                )}
                {(a.ext === '.3mf' || a.ext === '.stl') && (
                  <Botao tamanho="p" variante="fantasma" onClick={() => abrir(a.caminho, 'bambu')}>
                    Bambu
                  </Botao>
                )}
                {['.fcstd', '.step', '.stp', '.fcmacro'].includes(a.ext) && (
                  <Botao tamanho="p" variante="fantasma" onClick={() => abrir(a.caminho, 'freecad')}>
                    FreeCAD
                  </Botao>
                )}
                <Botao
                  tamanho="p"
                  variante="fantasma"
                  icone={<FolderOpen size={15} />}
                  aria-label={`Mostrar ${a.nome} na pasta`}
                  title="Mostrar na pasta"
                  onClick={() => abrir(a.caminho, 'pasta')}
                />
              </span>
            </li>
          );
        })}
      </ul>
    </Cartao>
  );
}

// ------------------------------------------------------------------ editar

function EditarProjeto({ p, aberto, aoFechar }: { p: ProjetoDetalhe; aberto: boolean; aoFechar: () => void }) {
  const [f, setF] = useState({ titulo: '', cliente_nome: '', prazo: '' });
  useEffect(() => {
    if (aberto) setF({ titulo: p.titulo, cliente_nome: p.cliente_nome ?? '', prazo: p.prazo ?? '' });
  }, [aberto, p]);
  const mudar = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((a) => ({ ...a, [k]: e.target.value }));

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    const ok = await agir(() => api.put(`/api/projetos/${p.id}`, { ...f, prazo: f.prazo || null }));
    if (ok) aoFechar();
  }

  return (
    <Modal
      aberto={aberto}
      aoFechar={aoFechar}
      titulo="Editar projeto"
      rodape={
        <>
          <Botao onClick={aoFechar}>Cancelar</Botao>
          <Botao variante="primario" type="submit" form="editar-projeto" disabled={!f.titulo.trim()}>
            Salvar
          </Botao>
        </>
      }
    >
      <form id="editar-projeto" onSubmit={salvar} className="grid grid-cols-2 gap-4">
        <Campo rotulo="O que é" className="col-span-2">
          <Entrada value={f.titulo} onChange={mudar('titulo')} required />
        </Campo>
        <Campo rotulo="Cliente" className="col-span-2">
          <Entrada value={f.cliente_nome} onChange={mudar('cliente_nome')} />
        </Campo>
        <Campo rotulo="Prazo">
          <Entrada type="date" value={f.prazo} onChange={mudar('prazo')} />
        </Campo>
      </form>
    </Modal>
  );
}

// ------------------------------------------------------------------ página

type Aba = 'testes' | 'custos' | 'arquivos' | 'briefing';

export function Projeto() {
  const { id } = useParams();
  const navegar = useNavigate();
  const { data: p, error } = useQuery({
    queryKey: ['projeto', id],
    queryFn: () => api.get<ProjetoDetalhe>(`/api/projetos/${id}`),
    refetchInterval: 4000,
  });
  const dadosCusto = useDadosCusto();
  const filamentos = dadosCusto.filamentos;
  const [aba, setAba] = useState<Aba>('testes');
  const [vendo, setVendo] = useState<{ caminho: string; titulo: string } | null>(null);
  const [editando, setEditando] = useState(false);
  const [removendo, setRemovendo] = useState(false);

  if (error) {
    return (
      <Cartao>
        <h1 className="text-xl">Projeto não encontrado</h1>
        <Link to="/sob-medida" className="mt-2 inline-block font-semibold text-acao">
          Voltar para os projetos
        </Link>
      </Cartao>
    );
  }
  if (!p) return null;

  const ver = (caminho: string, titulo: string) => setVendo({ caminho, titulo });
  const imagens = p.arquivos.filter((a) => ehImagem(a.ext));
  const vendoImagem = vendo && /\.(png|jpe?g|webp|gif|svg)$/i.test(vendo.caminho);

  return (
    <>
      <Link to="/sob-medida" className="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-suave hover:text-tinta">
        <ArrowLeft size={16} /> Projetos
      </Link>

      <header className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="legenda mb-1 flex flex-wrap items-center gap-2 text-acao">
            {p.codigo}
            {p.cliente_nome && <span>· {p.cliente_nome}</span>}
          </div>
          <h1 className="text-[2rem] leading-tight break-words">{p.titulo}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <SeloPrazo quando={p.prazo} />
            {p.arquivado && <Selo tom="contorno">Arquivado</Selo>}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Botao icone={<Pencil size={16} />} onClick={() => setEditando(true)}>
            Editar
          </Botao>
          <Botao variante="primario" icone={<FolderOpen size={17} />} onClick={() => abrir(p.pasta, 'pasta')} disabled={!p.pasta_existe}>
            Abrir pasta
          </Botao>
        </div>
      </header>

      {!p.pasta_existe && (
        <Cartao className="mb-5 ring-2 ring-coral ring-inset">
          <strong>Não achei a pasta deste projeto.</strong>
          <p className="text-sm text-suave">
            Ela estava em <span className="break-all">{p.pasta || '(sem pasta)'}</span>. Se você moveu ou renomeou, reinicie o
            MyLayer Studio que eu procuro de novo.
          </p>
        </Cartao>
      )}

      <Situacao p={p} />

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <Abas<Aba>
              abas={[
                { id: 'testes', nome: 'Testes', contagem: p.lista_testes.length },
                { id: 'custos', nome: 'Custos' },
                { id: 'arquivos', nome: 'Arquivos', contagem: p.arquivos.length },
                { id: 'briefing', nome: 'Briefing' },
              ]}
              atual={aba}
              aoMudar={setAba}
            />
            {aba === 'testes' && p.lista_testes.length > 0 && (
              <Botao
                variante="fantasma"
                tamanho="p"
                icone={<Plus size={15} />}
                onClick={() => agir(() => api.post(`/api/projetos/${p.id}/testes`, {}), 'Teste cadastrado')}
              >
                Cadastrar teste
              </Botao>
            )}
          </div>

          {aba === 'testes' && <Testes p={p} filamentos={filamentos} />}

          {aba === 'custos' && <CustosDoProjeto p={p} dados={dadosCusto} aoVerTestes={() => setAba('testes')} />}

          {aba === 'arquivos' && <ListaArquivos p={p} aoVer={ver} />}

          {aba === 'briefing' && (
            <div className="flex flex-col gap-4">
              <Cartao>
                <Campo rotulo="O que o cliente pediu" dica="Salva sozinho quando você sai do campo.">
                  <AreaTexto
                    key={p.id}
                    rows={8}
                    defaultValue={p.briefing}
                    placeholder="Medidas, cores, onde vai ser usado, o que não pode acontecer…"
                    onBlur={(e) => e.target.value !== p.briefing && agir(() => api.put(`/api/projetos/${p.id}`, { briefing: e.target.value }), 'Briefing salvo')}
                  />
                </Campo>
              </Cartao>
              <Cartao>
                <h2 className="text-lg">Referências</h2>
                {imagens.length ? (
                  <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                    {imagens.map((a) => (
                      <button key={a.rel} type="button" onClick={() => ver(a.caminho, a.rel)} className="overflow-hidden rounded-m bg-fundo" title={a.rel}>
                        <img src={urlArquivo(a.caminho)} alt={a.nome} loading="lazy" className="aspect-square w-full object-cover" />
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="mt-1 text-sm text-suave">As imagens que você salvar na pasta do projeto aparecem aqui.</p>
                )}
              </Cartao>
            </div>
          )}
        </div>

        <aside className="flex flex-col gap-4">
          <Tarefas p={p} />
          <Cartao>
            <div className="mb-2 flex items-baseline justify-between">
              <h2 className="text-lg">Contas</h2>
              <button type="button" className="text-sm font-semibold text-acao" onClick={() => setAba('custos')}>
                Ver custos
              </button>
            </div>
            <Linha rotulo="Custo do projeto">{moeda(p.custos.total)}</Linha>
            <Linha rotulo="Vendido por">{p.valor ? moeda(p.valor) : '—'}</Linha>
            {p.custos.venda && (
              <div className="mt-1 border-t border-linha pt-1">
                <Linha rotulo="Lucro">
                  <span className={cx('rounded-full px-2 py-0.5 font-bold', p.custos.venda.lucro < 0 ? 'bg-coral text-white' : 'bg-turquesa text-roxo')}>
                    {moeda(p.custos.venda.lucro)}
                  </span>
                </Linha>
              </div>
            )}
          </Cartao>
          {p.capa && (
            <Cartao>
              <h2 className="text-lg">Deu certo?</h2>
              <p className="mt-1 text-sm text-suave">Leve o 3MF mais recente da pasta para o catálogo e venda de novo sem refazer nada.</p>
              <Botao
                className="mt-3"
                icone={<LayoutGrid size={16} />}
                onClick={async () => {
                  const prod = await agir(() => api.post<{ id: number }>(`/api/projetos/${p.id}/virar-produto`), 'Produto criado no catálogo');
                  if (prod) navegar(`/prontas/${prod.id}`);
                }}
              >
                Virar produto
              </Botao>
            </Cartao>
          )}
          <div className="flex flex-wrap gap-2">
            <Botao
              variante="fantasma"
              tamanho="p"
              icone={<Archive size={15} />}
              onClick={() => agir(() => api.put(`/api/projetos/${p.id}`, { arquivado: !p.arquivado }), p.arquivado ? 'Projeto reativado' : 'Projeto arquivado')}
            >
              {p.arquivado ? 'Reativar' : 'Arquivar'}
            </Botao>
            <Botao variante="fantasma" tamanho="p" icone={<Trash2 size={15} />} onClick={() => setRemovendo(true)}>
              Tirar do Studio
            </Botao>
          </div>
        </aside>
      </div>

      <EditarProjeto p={p} aberto={editando} aoFechar={() => setEditando(false)} />

      <Modal
        aberto={removendo}
        aoFechar={() => setRemovendo(false)}
        titulo="Tirar este projeto do Studio?"
        descricao="Tarefas, notas e o histórico de versões saem do app. A pasta e todos os arquivos continuam no disco."
        rodape={
          <>
            <Botao onClick={() => setRemovendo(false)}>Cancelar</Botao>
            <Botao
              variante="alerta"
              onClick={async () => {
                const ok = await agir(() => api.del(`/api/projetos/${p.id}`), 'Projeto removido do Studio');
                if (ok) navegar('/sob-medida');
              }}
            >
              Tirar do Studio
            </Botao>
          </>
        }
      >
        <p className="rounded-p bg-fundo px-3 py-2 text-sm font-semibold break-all">{p.pasta}</p>
      </Modal>

      <Modal aberto={Boolean(vendo)} aoFechar={() => setVendo(null)} titulo={vendo?.titulo ?? ''} largura="max-w-4xl">
        {vendo &&
          (vendoImagem ? (
            <img src={urlArquivo(vendo.caminho)} alt={vendo.titulo} className="mx-auto max-h-[70vh] rounded-m" />
          ) : (
            <Visualizador caminho={vendo.caminho} className="h-[62vh]" />
          ))}
        {vendo && !vendoImagem && (
          <div className="mt-4 flex justify-end">
            <Botao tamanho="p" onClick={() => abrir(vendo.caminho, 'pasta')} icone={<FolderOpen size={15} />}>
              Mostrar na pasta
            </Botao>
          </div>
        )}
      </Modal>
    </>
  );
}
