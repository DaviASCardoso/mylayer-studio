import { useQuery } from '@tanstack/react-query';
import { Archive, Check, Layers, Plus } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { STATUS_PROJETO, type Cliente, type ProjetoDetalhe, type ProjetoResumo } from '@mylayer/core';
import { Miniatura } from '../componentes/Miniatura.tsx';
import { AreaTexto, Botao, Cabecalho, Campo, cx, Entrada, Modal, PilhaCamadas, Selo, Vazio } from '../componentes/ui.tsx';
import { agir } from '../lib/acoes.ts';
import { api } from '../lib/api.ts';
import { moeda, prazo } from '../lib/formato.ts';

export function SeloPrazo({ quando }: { quando: string | null }) {
  const p = prazo(quando);
  if (!p) return null;
  return <Selo tom={p.tom === 'atrasado' ? 'coral' : p.tom === 'perto' ? 'roxo' : 'contorno'}>{p.texto}</Selo>;
}

/** O status específico do projeto: o que o cliente deve, ou a próxima tarefa por fazer. */
export function Andamento({ p, className }: { p: ProjetoResumo; className?: string }) {
  if (p.status === 'concluido') {
    return (
      <div className={cx('flex items-center gap-1.5 text-sm font-semibold', className)}>
        <span className="flex h-4 w-4 items-center justify-center rounded-full bg-turquesa text-roxo">
          <Check size={11} strokeWidth={3.5} />
        </span>
        Concluído
      </div>
    );
  }
  if (p.status === 'aguardando') {
    return (
      <div className={cx('text-sm', className)}>
        <span className="legenda block text-suave">Aguardando o cliente</span>
        <span className="font-semibold break-words">{p.espera || 'Sem dizer o quê'}</span>
      </div>
    );
  }
  return (
    <div className={cx('text-sm', className)}>
      <span className="legenda block text-suave">{p.proxima_tarefa ? 'Agora' : p.tarefas_total ? 'Tarefas' : 'Sem tarefas'}</span>
      <span className="font-semibold break-words">{p.proxima_tarefa ?? (p.tarefas_total ? 'Tudo feito. Falta concluir.' : 'Monte a lista do que fazer')}</span>
    </div>
  );
}

function CartaoProjeto({ p }: { p: ProjetoResumo }) {
  return (
    <Link to={`/sob-medida/${p.id}`} className={cx('entrar flex flex-col overflow-hidden rounded-m bg-papel transition hover:-translate-y-0.5', p.status === 'concluido' && 'opacity-75')}>
      {p.capa && <Miniatura caminho={p.capa} marca={p.capa_marca ?? 0} className="aspect-[16/10]" />}
      <div className="flex flex-1 flex-col p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="legenda text-suave">{p.codigo}</div>
            <div className="mt-0.5 text-lg leading-snug font-bold break-words">{p.titulo}</div>
            {p.cliente_nome && <div className="truncate text-sm text-suave">{p.cliente_nome}</div>}
          </div>
          <PilhaCamadas total={p.tarefas_total} feitas={p.tarefas_feitas} largura={32} className="mt-1 shrink-0" />
        </div>
        <Andamento p={p} className="mt-3 flex-1" />
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          {p.status !== 'concluido' && <SeloPrazo quando={p.prazo} />}
          {p.pago_em && <Selo tom="roxo">Pago</Selo>}
          {p.tarefas_total > 0 && (
            <Selo>
              {p.tarefas_feitas} de {p.tarefas_total} tarefas
            </Selo>
          )}
          {p.testes > 0 && (
            <Selo>
              <Layers size={12} /> {p.testes} {p.testes === 1 ? 'teste' : 'testes'}
            </Selo>
          )}
        </div>
      </div>
    </Link>
  );
}

export function NovoProjeto({ aberto, aoFechar }: { aberto: boolean; aoFechar: () => void }) {
  const navegar = useNavigate();
  const { data: clientes = [] } = useQuery({ queryKey: ['clientes'], queryFn: () => api.get<Cliente[]>('/api/clientes') });
  const [f, setF] = useState({ titulo: '', cliente_nome: '', prazo: '', briefing: '' });
  const [salvando, setSalvando] = useState(false);
  const mudar = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((a) => ({ ...a, [k]: e.target.value }));

  async function criar(e: React.FormEvent) {
    e.preventDefault();
    setSalvando(true);
    const p = await agir(() => api.post<ProjetoDetalhe>('/api/projetos', f));
    setSalvando(false);
    if (p) {
      aoFechar();
      setF({ titulo: '', cliente_nome: '', prazo: '', briefing: '' });
      navegar(`/sob-medida/${p.id}`);
    }
  }

  return (
    <Modal
      aberto={aberto}
      aoFechar={aoFechar}
      titulo="Novo projeto sob medida"
      descricao="Cria a pasta do projeto e a lista de tarefas. O 3MF que você salvar nessa pasta aparece aqui sozinho."
      rodape={
        <>
          <Botao onClick={aoFechar}>Cancelar</Botao>
          <Botao variante="primario" type="submit" form="novo-projeto" disabled={salvando || !f.titulo.trim()}>
            Criar projeto
          </Botao>
        </>
      }
    >
      <form id="novo-projeto" onSubmit={criar} className="grid grid-cols-2 gap-4">
        <Campo rotulo="O que é" className="col-span-2">
          <Entrada autoFocus value={f.titulo} onChange={mudar('titulo')} placeholder="Placa de porta com logo" required />
        </Campo>
        <Campo rotulo="Cliente" className="col-span-2">
          <Entrada value={f.cliente_nome} onChange={mudar('cliente_nome')} list="lista-clientes" placeholder="Nome de quem pediu" />
          <datalist id="lista-clientes">
            {clientes.map((c) => (
              <option key={c.id} value={c.nome} />
            ))}
          </datalist>
        </Campo>
        <Campo rotulo="Prazo" className="col-span-2">
          <Entrada type="date" value={f.prazo} onChange={mudar('prazo')} />
        </Campo>
        <Campo rotulo="Briefing" className="col-span-2" dica="Medidas, cores, referências. Dá para completar depois.">
          <AreaTexto value={f.briefing} onChange={mudar('briefing')} rows={3} />
        </Campo>
      </form>
    </Modal>
  );
}

export function SobMedida() {
  const { data: projetos = [], isLoading } = useQuery({
    queryKey: ['projetos'],
    queryFn: () => api.get<ProjetoResumo[]>('/api/projetos'),
    refetchInterval: 8000,
  });
  const [novo, setNovo] = useState(false);
  const [arquivados, setArquivados] = useState(false);
  const [verConcluidos, setVerConcluidos] = useState(false);

  const visiveis = projetos.filter((p) => p.arquivado === arquivados);
  const nArquivados = projetos.filter((p) => p.arquivado).length;
  const porPrazo = (a: ProjetoResumo, b: ProjetoResumo) => (a.prazo ?? '9999').localeCompare(b.prazo ?? '9999') || b.id - a.id;
  const abertos = visiveis.filter((p) => p.status !== 'concluido');
  const grupos = STATUS_PROJETO.map((g) => ({ ...g, lista: visiveis.filter((p) => p.status === g.id).sort(porPrazo) }));

  return (
    <>
      <Cabecalho
        legenda="Sob medida"
        titulo="Projetos"
        resumo="Peças que você desenvolve para um cliente. Cada projeto anda pela própria lista de tarefas: a próxima por fazer é o status dele."
        acoes={
          <>
            {nArquivados > 0 && (
              <Botao variante="fantasma" icone={<Archive size={17} />} onClick={() => setArquivados((v) => !v)}>
                {arquivados ? 'Ver ativos' : `Arquivados (${nArquivados})`}
              </Botao>
            )}
            <Botao variante="primario" icone={<Plus size={18} />} onClick={() => setNovo(true)}>
              Novo projeto
            </Botao>
          </>
        }
      />

      {!isLoading && visiveis.length === 0 ? (
        <Vazio
          titulo={arquivados ? 'Nenhum projeto arquivado' : 'Nenhum projeto ainda'}
          acao={
            !arquivados && (
              <>
                <Botao variante="primario" icone={<Plus size={18} />} onClick={() => setNovo(true)}>
                  Novo projeto
                </Botao>
                <Link to="/ajustes?aba=importar">
                  <Botao>Trazer pastas que já existem</Botao>
                </Link>
              </>
            )
          }
        >
          Crie um projeto para cada encomenda. Ele ganha uma pasta, uma lista de tarefas que você ajusta como quiser e o
          histórico de cada versão que você salvar no Bambu Studio.
        </Vazio>
      ) : (
        <div className="flex flex-col gap-8">
          {grupos.map((g) => {
            if (!g.lista.length) return null;
            const recolhido = g.id === 'concluido' && !verConcluidos;
            return (
              <section key={g.id}>
                <header className="mb-3 flex items-baseline gap-3">
                  <h2 className="text-xl">{g.nome}</h2>
                  <span className="font-semibold text-suave">{g.lista.length}</span>
                  {g.id === 'concluido' && (
                    <button type="button" className="text-sm font-semibold text-acao" onClick={() => setVerConcluidos((v) => !v)}>
                      {verConcluidos ? 'Esconder' : 'Mostrar'}
                    </button>
                  )}
                </header>
                {!recolhido && (
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
                    {g.lista.map((p) => (
                      <CartaoProjeto key={p.id} p={p} />
                    ))}
                  </div>
                )}
              </section>
            );
          })}
          {abertos.some((p) => p.valor > 0) && (
            <p className="text-sm text-suave">
              Vendido nos projetos em aberto: <strong>{moeda(abertos.reduce((soma, p) => soma + p.valor, 0))}</strong>
            </p>
          )}
        </div>
      )}
      <NovoProjeto aberto={novo} aoFechar={() => setNovo(false)} />
    </>
  );
}
