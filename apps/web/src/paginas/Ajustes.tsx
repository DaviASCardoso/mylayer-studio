import { useQuery } from '@tanstack/react-query';
import { Check, FolderInput, FolderOpen, TriangleAlert, Undo2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import type { Ajustes as TAjustes, Destino, PastaImportacao } from '@mylayer/core';
import { useEstado } from '../componentes/Layout.tsx';
import { Miniatura } from '../componentes/Miniatura.tsx';
import { SeletorPerfis, usePerfisFatia } from '../componentes/PerfisFatia.tsx';
import { Abas, AreaTexto, Botao, Cabecalho, Campo, Cartao, cx, Entrada, Interruptor, Modal, Selecao, Selo } from '../componentes/ui.tsx';
import { abrir, agir } from '../lib/acoes.ts';
import { api } from '../lib/api.ts';
import { data, tamanho } from '../lib/formato.ts';

type Aba = 'geral' | 'tarefas' | 'importar' | 'registro';

const DESTINOS: { id: Destino; nome: string }[] = [
  { id: 'sob-medida', nome: 'Sob medida' },
  { id: 'catalogo', nome: 'Catálogo' },
  { id: 'acervo', nome: 'Acervo' },
  { id: 'manter', nome: 'Deixar onde está' },
];

function Caminho({
  rotulo,
  dica,
  valor,
  ok,
  aoSalvar,
}: {
  rotulo: string;
  dica: string;
  valor: string;
  ok: boolean;
  aoSalvar: (v: string) => void;
}) {
  return (
    <Campo rotulo={rotulo} dica={dica}>
      <div className="flex items-center gap-2">
        <Entrada key={valor} defaultValue={valor} onBlur={(e) => e.target.value.trim() !== valor && aoSalvar(e.target.value.trim())} spellCheck={false} />
        {ok ? (
          <Selo tom="turquesa">
            <Check size={13} strokeWidth={3} /> Encontrado
          </Selo>
        ) : (
          <Selo tom="coral">
            <TriangleAlert size={13} /> Não achei
          </Selo>
        )}
      </div>
    </Campo>
  );
}

function Geral() {
  const { data: estado } = useEstado();
  if (!estado) return null;
  const a = estado.ajustes;
  const salvar = (novos: Partial<TAjustes>) => agir(() => api.put('/api/ajustes', novos), 'Ajuste salvo');
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Cartao className="flex flex-col gap-5">
        <h2 className="text-lg">Pastas</h2>
        <Caminho
          rotulo="Pasta de trabalho"
          dica="Onde ficam pedidos, projetos sob medida, catálogo e acervo."
          valor={a.pasta_trabalho}
          ok={estado.ok.pasta_trabalho}
          aoSalvar={(v) => salvar({ pasta_trabalho: v })}
        />
        <Caminho
          rotulo="Pasta de macros do FreeCAD"
          dica="As macros são só lidas, nunca alteradas."
          valor={a.pasta_macros}
          ok={estado.ok.pasta_macros}
          aoSalvar={(v) => salvar({ pasta_macros: v })}
        />
        <div>
          <Botao icone={<FolderOpen size={16} />} onClick={() => abrir(a.pasta_trabalho, 'pasta')} disabled={!estado.ok.pasta_trabalho}>
            Abrir pasta de trabalho
          </Botao>
        </div>
      </Cartao>
      <Cartao className="flex flex-col gap-5">
        <h2 className="text-lg">Programas</h2>
        <Caminho
          rotulo="FreeCAD sem interface (freecadcmd.exe)"
          dica="Roda as macros para gerar as peças do catálogo."
          valor={a.freecadcmd}
          ok={estado.ok.freecadcmd}
          aoSalvar={(v) => salvar({ freecadcmd: v, freecad: v.replace(/freecadcmd\.exe$/i, 'freecad.exe') })}
        />
        <Caminho
          rotulo="Bambu Studio"
          dica="Abre os 3MF e fatia sozinho, sem abrir a janela."
          valor={a.bambu}
          ok={estado.ok.bambu}
          aoSalvar={(v) => salvar({ bambu: v })}
        />
        <Campo rotulo="Aparência">
          <Selecao value={a.tema} onChange={(e) => salvar({ tema: e.target.value as TAjustes['tema'] })}>
            <option value="claro">Clara</option>
            <option value="escuro">Escura</option>
            <option value="sistema">Igual à do Windows</option>
          </Selecao>
        </Campo>
      </Cartao>
      <Fatiar />
    </div>
  );
}

/** Fatiar sozinho: o Bambu Studio roda escondido depois de gerar a peça. */
function Fatiar() {
  const { data: estado } = useEstado();
  const { data: perfis } = usePerfisFatia();
  if (!estado) return null;
  const f = estado.ajustes.fatiar;
  const salvar = (novos: Partial<TAjustes['fatiar']>) => agir(() => api.put('/api/ajustes', { fatiar: { ...f, ...novos } }), 'Ajuste salvo');
  return (
    <Cartao className="flex flex-col gap-4 lg:col-span-2">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg">Fatiar sozinho</h2>
          <p className="mt-1 max-w-2xl text-sm text-suave">
            Depois que a macro gera a peça, o Bambu Studio fatia sem abrir a janela. As pausas de troca de cor entram na camada certa, e o{' '}
            <b>.gcode.3mf</b> fica na pasta pronto para mandar para a impressora. Os gramas e o tempo vão para a ficha do item e do produto.
          </p>
        </div>
        <Interruptor ligado={f.automatico} aoMudar={(v) => salvar({ automatico: v })} rotulo={f.automatico ? 'Ligado' : 'Desligado'} />
      </div>
      {!perfis ? (
        <p className="text-sm text-suave">Lendo os perfis do Bambu Studio…</p>
      ) : !perfis.ok ? (
        <Selo tom="coral">
          <TriangleAlert size={13} /> {perfis.erro}
        </Selo>
      ) : (
        <>
          <SeletorPerfis
            valor={{ processo: f.processo, filamento: f.filamento }}
            aoMudar={(v) => salvar({ processo: v.processo ?? '', filamento: v.filamento ?? '' })}
            herdado={perfis.automatico}
            nomeHerdado="Automático"
            perfis={perfis}
          />
          <p className="text-xs text-suave">
            Impressora: {perfis.maquina}. Cada produto pode usar outros perfis (na página do produto, em Ficha e preço). Um .gcode.3mf que
            você exportou à mão nunca é substituído: o do Studio sai com outro nome.
          </p>
        </>
      )}
    </Cartao>
  );
}

function TarefasModelo() {
  const { data: estado } = useEstado();
  const [texto, setTexto] = useState('');
  useEffect(() => {
    if (estado) setTexto(estado.ajustes.tarefas_modelo.join('\n'));
  }, [estado]);
  if (!estado) return null;
  const linhas = texto.split('\n').map((l) => l.trim()).filter(Boolean);
  const mudou = linhas.join('\n') !== estado.ajustes.tarefas_modelo.join('\n');
  return (
    <Cartao className="max-w-2xl">
      <h2 className="text-lg">Tarefas de todo projeto novo</h2>
      <p className="mt-1 mb-4 text-sm text-suave">
        Uma por linha, na ordem em que você costuma fazer. Cada projeto sob medida nasce com esta lista e você ajusta depois.
      </p>
      <AreaTexto rows={10} value={texto} onChange={(e) => setTexto(e.target.value)} aria-label="Tarefas modelo" />
      <div className="mt-4 flex items-center justify-between">
        <span className="text-sm text-suave">{linhas.length} tarefas</span>
        <Botao variante="primario" disabled={!mudou} onClick={() => agir(() => api.put('/api/ajustes', { tarefas_modelo: linhas }), 'Lista salva')}>
          Salvar lista
        </Botao>
      </div>
    </Cartao>
  );
}

function Importar() {
  const { data: resp } = useQuery({
    queryKey: ['importacao'],
    queryFn: () => api.get<{ pastas: PastaImportacao[]; pode_desfazer: boolean }>('/api/importacao'),
  });
  const { data: estado } = useEstado();
  const [escolhas, setEscolhas] = useState<Record<string, Destino>>({});
  const [confirmando, setConfirmando] = useState(false);
  const [movendo, setMovendo] = useState(false);

  const pastas = resp?.pastas ?? [];
  const destino = (p: PastaImportacao) => escolhas[p.nome] ?? p.sugestao;
  const aMover = pastas.filter((p) => destino(p) !== 'manter');
  const conta = (d: Destino) => pastas.filter((p) => destino(p) === d).length;

  async function mover() {
    setMovendo(true);
    const r = await agir(() =>
      api.post<{ movidas: number; erros: { nome: string; erro: string }[] }>('/api/importacao', {
        pastas: aMover.map((p) => ({ nome: p.nome, destino: destino(p) })),
      }),
    );
    setMovendo(false);
    setConfirmando(false);
    if (!r) return;
    toast.success(`${r.movidas} ${r.movidas === 1 ? 'pasta organizada' : 'pastas organizadas'}`);
    for (const e of r.erros) toast.error(`${e.nome}: ${e.erro}`, { duration: 12000 });
    setEscolhas({});
  }

  async function desfazer() {
    const r = await agir(() => api.post<{ desfeitas: number; erros: { nome: string; erro: string }[] }>('/api/importacao/desfazer'));
    if (!r) return;
    toast.success(`${r.desfeitas} ${r.desfeitas === 1 ? 'pasta voltou' : 'pastas voltaram'} para o lugar`);
    for (const e of r.erros) toast.error(`${e.nome}: ${e.erro}`, { duration: 12000 });
  }

  return (
    <div className="flex flex-col gap-4">
      <Cartao className="flex flex-wrap items-center justify-between gap-4">
        <div className="max-w-2xl">
          <h2 className="text-lg">Organizar as pastas que já existem</h2>
          <p className="mt-1 text-sm text-suave">
            Cada pasta solta em <strong className="break-all">{estado?.ajustes.pasta_trabalho}</strong> vai para um dos três
            lugares. Nada é excluído: as pastas são só movidas, e dá para desfazer.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {resp?.pode_desfazer && (
            <Botao icone={<Undo2 size={16} />} onClick={desfazer}>
              Desfazer a última
            </Botao>
          )}
          <Botao variante="primario" icone={<FolderInput size={17} />} disabled={!aMover.length} onClick={() => setConfirmando(true)}>
            Organizar {aMover.length || ''} {aMover.length === 1 ? 'pasta' : 'pastas'}
          </Botao>
        </div>
      </Cartao>

      {pastas.length === 0 ? (
        <Cartao className="text-suave">Nenhuma pasta solta. Tudo já está dentro de sob-medida, catalogo, acervo ou pedidos.</Cartao>
      ) : (
        <Cartao className="p-2">
          <ul>
            {pastas.map((p) => (
              <li key={p.nome} className="flex flex-wrap items-center gap-4 rounded-p px-3 py-2.5 hover:bg-realce">
                <Miniatura caminho={p.tresmf[0]} marca={p.alterado} className="h-16 w-16 shrink-0 rounded-p" />
                <div className="min-w-0 flex-1">
                  <div className="truncate font-bold">{p.nome}</div>
                  <div className="text-sm text-suave">
                    {p.arquivos} arquivos · {tamanho(p.tamanho)}
                    {p.tresmf.length > 0 && ` · ${p.tresmf.length} 3MF`}
                    {p.alterado && ` · mexida em ${data(p.alterado)}`}
                  </div>
                </div>
                <div className="hidden w-64 text-sm text-suave lg:block">{p.motivo}</div>
                <div className="w-44 shrink-0">
                  <Selecao
                    value={destino(p)}
                    onChange={(e) => setEscolhas((a) => ({ ...a, [p.nome]: e.target.value as Destino }))}
                    className={cx(destino(p) === 'manter' && 'text-suave')}
                    aria-label={`Destino de ${p.nome}`}
                  >
                    {DESTINOS.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.nome}
                      </option>
                    ))}
                  </Selecao>
                </div>
              </li>
            ))}
          </ul>
        </Cartao>
      )}

      <div className="grid gap-3 text-sm sm:grid-cols-3">
        <Cartao>
          <strong>Sob medida</strong>
          <p className="text-suave">Vira um projeto com histórico de versões. Para peças que você ainda desenvolve.</p>
        </Cartao>
        <Cartao>
          <strong>Catálogo</strong>
          <p className="text-suave">Vira um produto pronto para repetir, com ficha de custo e preço.</p>
        </Cartao>
        <Cartao>
          <strong>Acervo</strong>
          <p className="text-suave">Só guarda: modelos baixados, fotos, experiências. Não aparece nas outras telas.</p>
        </Cartao>
      </div>

      <Modal
        aberto={confirmando}
        aoFechar={() => setConfirmando(false)}
        titulo={`Organizar ${aMover.length} ${aMover.length === 1 ? 'pasta' : 'pastas'}?`}
        descricao="As pastas mudam de lugar dentro da pasta de trabalho. Feche o Bambu Studio antes, senão o Windows não deixa mover."
        rodape={
          <>
            <Botao onClick={() => setConfirmando(false)}>Cancelar</Botao>
            <Botao variante="primario" onClick={mover} disabled={movendo}>
              {movendo ? 'Movendo…' : 'Organizar agora'}
            </Botao>
          </>
        }
      >
        <ul className="flex flex-col gap-1 text-sm">
          {(['sob-medida', 'catalogo', 'acervo'] as Destino[]).map(
            (d) =>
              conta(d) > 0 && (
                <li key={d} className="flex justify-between rounded-p bg-fundo px-3 py-2">
                  <span className="font-semibold">{DESTINOS.find((x) => x.id === d)?.nome}</span>
                  <span>{conta(d)}</span>
                </li>
              ),
          )}
          {conta('manter') > 0 && (
            <li className="flex justify-between px-3 py-2 text-suave">
              <span>Ficam onde estão</span>
              <span>{conta('manter')}</span>
            </li>
          )}
        </ul>
      </Modal>
    </div>
  );
}

interface LinhaRegistro {
  quando: string;
  nivel: 'info' | 'aviso' | 'erro';
  area: string;
  msg: string;
  dados?: Record<string, unknown>;
}

const AREAS: Record<string, string> = { freecad: 'Macro', bambu: 'Bambu', tela: 'Tela', studio: 'Studio', vigia: 'Pastas', backup: 'Backup' };

/** O que o Studio fez por baixo dos panos: gerações, fatiamentos e os erros que apareceram na tela. */
function Registro() {
  const [filtro, setFiltro] = useState<'' | 'aviso' | 'erro'>('aviso');
  const [aberta, setAberta] = useState<number | null>(null);
  const { data, refetch, isFetching } = useQuery({
    queryKey: ['registro', filtro],
    queryFn: () => api.get<{ pasta: string; linhas: LinhaRegistro[] }>(`/api/registro?limite=400${filtro ? `&nivel=${filtro}` : ''}`),
    refetchInterval: 5000,
  });
  const linhas = data?.linhas ?? [];
  return (
    <Cartao className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg">Registro</h2>
          <p className="text-sm text-suave">Cada geração na macro, cada fatiamento e cada erro que apareceu na tela, com o detalhe técnico. Guardado por 60 dias.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Selecao value={filtro} onChange={(e) => setFiltro(e.target.value as typeof filtro)} aria-label="Mostrar">
            <option value="aviso">Só problemas</option>
            <option value="erro">Só erros</option>
            <option value="">Tudo</option>
          </Selecao>
          <Botao onClick={() => refetch()} disabled={isFetching}>
            Atualizar
          </Botao>
          {data?.pasta && (
            <Botao icone={<FolderOpen size={16} />} onClick={() => abrir(data.pasta, 'pasta')}>
              Abrir pasta
            </Botao>
          )}
        </div>
      </div>
      {linhas.length === 0 ? (
        <p className="py-6 text-center text-suave">{filtro ? 'Nenhum problema registrado.' : 'Nada registrado ainda.'}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-linha">
          {linhas.map((l, i) => (
            <li key={`${l.quando}-${i}`} className="py-2">
              <button type="button" className="flex w-full items-start gap-3 text-left" onClick={() => setAberta(aberta === i ? null : i)} disabled={!l.dados}>
                <span className="w-32 shrink-0 pt-0.5 text-xs text-suave tabular-nums">{l.quando.replace('T', ' ')}</span>
                <Selo tom={l.nivel === 'erro' ? 'coral' : l.nivel === 'aviso' ? 'azul' : 'contorno'} className="shrink-0">
                  {AREAS[l.area] ?? l.area}
                </Selo>
                <span className={cx('min-w-0 flex-1 text-sm break-words', l.nivel === 'erro' && 'font-semibold')}>{l.msg}</span>
                {l.dados && <span className="shrink-0 text-xs font-semibold text-acao">{aberta === i ? 'fechar' : 'detalhe'}</span>}
              </button>
              {aberta === i && l.dados && (
                <pre className="rolagem mt-2 max-h-96 overflow-auto rounded-p bg-realce p-3 text-xs break-all whitespace-pre-wrap">
                  {Object.entries(l.dados)
                    .map(([k, v]) => `${k}:\n${typeof v === 'string' ? v : JSON.stringify(v, null, 2)}`)
                    .join('\n\n')}
                </pre>
              )}
            </li>
          ))}
        </ul>
      )}
    </Cartao>
  );
}

export function Ajustes() {
  const [params, setParams] = useSearchParams();
  const aba = (params.get('aba') as Aba) || 'geral';
  return (
    <>
      <Cabecalho legenda="Ajustes" titulo="Como o Studio trabalha" />
      <Abas<Aba>
        className="mb-5"
        abas={[
          { id: 'geral', nome: 'Pastas e programas' },
          { id: 'tarefas', nome: 'Tarefas modelo' },
          { id: 'importar', nome: 'Organizar pastas' },
          { id: 'registro', nome: 'Registro' },
        ]}
        atual={aba}
        aoMudar={(id) => setParams(id === 'geral' ? {} : { aba: id })}
      />
      {aba === 'geral' && <Geral />}
      {aba === 'tarefas' && <TarefasModelo />}
      {aba === 'importar' && <Importar />}
      {aba === 'registro' && <Registro />}
    </>
  );
}
