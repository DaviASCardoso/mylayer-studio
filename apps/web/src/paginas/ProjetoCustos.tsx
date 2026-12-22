import { Plus, X } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { precoUnitario, type CustoAvulso, type Filamento, type OrcamentoProjeto, type ProjetoDetalhe, type Teste } from '@mylayer/core';
import type { DadosCusto } from '../componentes/Custo.tsx';
import { Botao, Campo, Cartao, cx, Entrada, Interruptor, Linha, Selecao } from '../componentes/ui.tsx';
import { agir } from '../lib/acoes.ts';
import { api } from '../lib/api.ts';
import { duracao, gramas, moeda, numero, paraNumero } from '../lib/formato.ts';
import { escreverMinutos, lerMinutos } from '../lib/tempo.ts';

const hojeLocal = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const AVULSOS_COMUNS = ['Entrega', 'Acabamento', 'Pintura', 'Modelagem', 'Embalagem especial', 'Lixa e primer'];

function Secao({ titulo, valor, resumo, children }: { titulo: string; valor?: number; resumo: string; children: React.ReactNode }) {
  return (
    <Cartao>
      <div className="mb-4 flex items-start justify-between gap-4">
        <div>
          <h2 className="text-lg">{titulo}</h2>
          <p className="text-sm text-suave">{resumo}</p>
        </div>
        {valor != null && <span className="text-xl font-bold whitespace-nowrap">{moeda(valor)}</span>}
      </div>
      {children}
    </Cartao>
  );
}

export function CampoGramas({ valor, aoSalvar, rotulo = 'Gramas' }: { valor: number | null; aoSalvar: (n: number | null) => void; rotulo?: string }) {
  return (
    <Campo rotulo={rotulo}>
      <Entrada
        key={`g${valor}`}
        inputMode="decimal"
        defaultValue={valor ?? ''}
        placeholder="0"
        onBlur={(e) => {
          const n = e.target.value.trim() ? paraNumero(e.target.value) : null;
          if (n !== valor) aoSalvar(n);
        }}
      />
    </Campo>
  );
}

export function CampoTempo({ valor, aoSalvar, rotulo = 'Tempo' }: { valor: number | null; aoSalvar: (n: number | null) => void; rotulo?: string }) {
  return (
    <Campo rotulo={rotulo}>
      <Entrada
        key={`t${valor}`}
        defaultValue={escreverMinutos(valor)}
        placeholder="1h23"
        onBlur={(e) => {
          const n = lerMinutos(e.target.value);
          if (e.target.value.trim() && n == null) return toast.error('Escreva o tempo como 1h23 ou 83min.');
          if (n !== valor) aoSalvar(n);
        }}
      />
    </Campo>
  );
}

export function EscolhaFilamento({
  valor,
  filamentos,
  aoMudar,
  rotulo = 'Filamento usado',
  className,
}: {
  valor: number | null;
  filamentos: Filamento[];
  aoMudar: (id: number | null) => void;
  rotulo?: string;
  className?: string;
}) {
  return (
    <Campo rotulo={rotulo} className={className}>
      <Selecao value={valor ?? ''} onChange={(e) => aoMudar(e.target.value ? Number(e.target.value) : null)}>
        <option value="">{filamentos.length ? 'Preço médio dos filamentos' : 'Cadastre filamentos em Custos'}</option>
        {filamentos
          .filter((f) => f.ativo || f.id === valor)
          .map((f) => (
            <option key={f.id} value={f.id}>
              {[f.material, f.cor_nome, f.marca].filter(Boolean).join(' · ')}
            </option>
          ))}
      </Selecao>
    </Campo>
  );
}

const NOME_RESULTADO = { pendente: 'sem resultado', ok: 'funcionou', falhou: 'falhou' } as const;

function LinhaTeste({ t }: { t: Teste }) {
  const semDados = !t.gramas && !t.minutos;
  return (
    <li className="flex items-center gap-3 rounded-p px-2 py-2">
      <span className="w-20 shrink-0 font-bold">Teste {t.numero}</span>
      <span className={cx('min-w-0 flex-1 truncate text-sm', t.resultado === 'falhou' ? 'text-coral' : 'text-suave')} title={t.nota}>
        {NOME_RESULTADO[t.resultado]}
        {t.nota && ` · ${t.nota}`}
      </span>
      <span className="hidden w-32 text-right text-sm text-suave sm:block">
        {semDados ? 'sem gramas/tempo' : [t.gramas ? gramas(t.gramas) : null, t.minutos ? duracao(t.minutos) : null].filter(Boolean).join(' · ')}
      </span>
      <span className="w-24 text-right text-sm font-semibold">{moeda(t.custo ?? 0)}</span>
    </li>
  );
}

function NovoAvulso({ aoAdicionar }: { aoAdicionar: (a: CustoAvulso) => void }) {
  const [a, setA] = useState({ descricao: '', valor: '', por_peca: false });
  const pronto = a.descricao.trim() && paraNumero(a.valor) > 0;
  return (
    <form
      className="mt-3 flex flex-wrap items-center gap-2 border-t border-linha pt-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (!pronto) return;
        aoAdicionar({ descricao: a.descricao.trim(), valor: paraNumero(a.valor), por_peca: a.por_peca });
        setA({ descricao: '', valor: '', por_peca: false });
      }}
    >
      <div className="min-w-[180px] flex-1">
        <Entrada value={a.descricao} onChange={(e) => setA({ ...a, descricao: e.target.value })} placeholder="Entrega, acabamento…" list="avulsos-comuns" aria-label="Descrição do custo" />
        <datalist id="avulsos-comuns">
          {AVULSOS_COMUNS.map((x) => (
            <option key={x} value={x} />
          ))}
        </datalist>
      </div>
      <div className="w-28">
        <Entrada inputMode="decimal" value={a.valor} onChange={(e) => setA({ ...a, valor: e.target.value })} placeholder="R$ 0,00" aria-label="Valor" />
      </div>
      <Interruptor ligado={a.por_peca} aoMudar={(por_peca) => setA({ ...a, por_peca })} rotulo="Por peça" />
      <Botao type="submit" icone={<Plus size={17} />} disabled={!pronto}>
        Adicionar
      </Botao>
    </form>
  );
}

export function CustosDoProjeto({ p, dados, aoVerTestes }: { p: ProjetoDetalhe; dados: DadosCusto; aoVerTestes: () => void }) {
  const c = p.custos;
  const o = p.orcamento;
  const salvar = (novo: Partial<OrcamentoProjeto>) => agir(() => api.put(`/api/projetos/${p.id}`, { orcamento: { ...o, ...novo } }));
  const mudarProjeto = (corpo: Record<string, unknown>, ok?: string) => agir(() => api.put(`/api/projetos/${p.id}`, corpo), ok);
  const mats = dados.materiais.filter((m) => m.ativo || o.materiais.some((x) => x.material_id === m.id));
  const canal = dados.canais.find((x) => x.id === o.canal_id);
  const venda = c.venda;

  return (
    <div className="grid items-start gap-6 2xl:grid-cols-[minmax(0,1fr)_380px]">
      <div className="flex min-w-0 flex-col gap-4">
        <Secao titulo="Testes" valor={c.testes} resumo="A soma dos testes impressos que você cadastrou na aba Testes.">
          {p.lista_testes.length ? (
            <ul className="-mx-2 flex flex-col">
              {p.lista_testes.map((t) => (
                <LinhaTeste key={t.id} t={t} />
              ))}
            </ul>
          ) : (
            <p className="text-sm text-suave">Nenhum teste cadastrado.</p>
          )}
          <Botao variante="fantasma" tamanho="p" className="mt-1.5" onClick={aoVerTestes}>
            {p.lista_testes.length ? 'Ver e editar os testes' : 'Cadastrar um teste'}
          </Botao>
        </Secao>

        <Secao
          titulo="Produção final"
          valor={c.producao}
          resumo="O que a impressão das peças entregues gastou, somando todas as unidades, e o que vai junto em cada peça."
        >
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Campo rotulo="Quantidade">
              <Entrada
                key={`q${o.qtd}`}
                inputMode="numeric"
                defaultValue={o.qtd}
                onBlur={(e) => {
                  const qtd = Math.max(1, Math.round(paraNumero(e.target.value)) || 1);
                  if (qtd !== o.qtd) salvar({ qtd });
                }}
              />
            </Campo>
            <CampoGramas rotulo="Gramas, no total" valor={o.final_gramas} aoSalvar={(final_gramas) => salvar({ final_gramas })} />
            <CampoTempo rotulo="Tempo, no total" valor={o.final_minutos} aoSalvar={(final_minutos) => salvar({ final_minutos })} />
            <EscolhaFilamento
              rotulo="Filamento"
              valor={o.final_filamento_id}
              filamentos={dados.filamentos}
              aoMudar={(final_filamento_id) => salvar({ final_filamento_id })}
            />
          </div>

          <div className="mt-4 rounded-m bg-fundo px-4 py-3">
            <Linha rotulo={c.qtd > 1 ? `Imprimir as ${numero(c.qtd)} peças` : 'Imprimir a peça'}>{moeda(c.impressao_total)}</Linha>
            {c.final_sem_dados && <p className="text-sm text-suave">Preencha as gramas e o tempo da produção final para entrar na conta.</p>}
            {c.materiais_peca > 0 && <Linha rotulo="Materiais por peça">{moeda(c.materiais_peca)}</Linha>}
            {c.avulsos_peca > 0 && <Linha rotulo="Avulsos por peça">{moeda(c.avulsos_peca)}</Linha>}
            <div className="mt-1 border-t border-linha pt-1">
              <Linha rotulo={<strong>Cada peça</strong>}>
                <strong>{moeda(c.por_peca)}</strong>
                {c.qtd > 1 && <span className="text-suave"> × {numero(c.qtd)}</span>}
              </Linha>
            </div>
          </div>

          <div className="mt-4">
            <div className="mb-1.5 text-sm font-semibold">Materiais em cada peça</div>
            <div className="flex flex-col gap-2">
              {o.materiais.map((m, i) => (
                <div key={i} className="flex items-center gap-2">
                  <div className="w-20 shrink-0">
                    <Entrada
                      key={`m${i}${m.qtd}`}
                      inputMode="decimal"
                      defaultValue={m.qtd}
                      aria-label="Quantidade por peça"
                      onBlur={(e) => {
                        const qtd = paraNumero(e.target.value) || 1;
                        if (qtd !== m.qtd) salvar({ materiais: o.materiais.map((x, j) => (j === i ? { ...x, qtd } : x)) });
                      }}
                    />
                  </div>
                  <Selecao
                    value={m.material_id}
                    aria-label="Material"
                    onChange={(e) => salvar({ materiais: o.materiais.map((x, j) => (j === i ? { ...x, material_id: Number(e.target.value) } : x)) })}
                  >
                    {mats.map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.nome} ({moeda(precoUnitario(x.preco_pacote, x.qtd_pacote))})
                      </option>
                    ))}
                  </Selecao>
                  <Botao
                    variante="fantasma"
                    tamanho="p"
                    icone={<X size={16} />}
                    aria-label="Remover material"
                    onClick={() => salvar({ materiais: o.materiais.filter((_, j) => j !== i) })}
                  />
                </div>
              ))}
            </div>
            {mats.length ? (
              <Botao
                variante="fantasma"
                tamanho="p"
                className="mt-1.5"
                icone={<Plus size={15} />}
                onClick={() => salvar({ materiais: [...o.materiais, { material_id: mats[0].id, qtd: 1 }] })}
              >
                Adicionar material
              </Botao>
            ) : (
              <p className="text-sm text-suave">Cadastre argolas, ímãs e embalagens em Custos › Materiais para somar aqui.</p>
            )}
          </div>
        </Secao>

        <Secao
          titulo="Custos avulsos"
          valor={c.avulsos_fixos + c.avulsos_peca * c.qtd}
          resumo="Entrega, acabamento, pintura… Ligue “por peça” quando o valor se repete em cada unidade."
        >
          {o.avulsos.length > 0 && (
            <ul className="-mx-2 flex flex-col">
              {o.avulsos.map((a, i) => (
                <li key={i} className="group flex items-center gap-3 rounded-p px-2 py-1.5 hover:bg-realce">
                  <span className="min-w-0 flex-1 font-semibold break-words">{a.descricao}</span>
                  <Interruptor
                    ligado={a.por_peca}
                    aoMudar={(por_peca) => salvar({ avulsos: o.avulsos.map((x, j) => (j === i ? { ...x, por_peca } : x)) })}
                    rotulo="Por peça"
                  />
                  <span className="w-36 text-right">
                    <strong>{moeda(a.valor)}</strong>
                    {a.por_peca && c.qtd > 1 && <span className="block text-xs text-suave">{moeda(a.valor * c.qtd)} no total</span>}
                  </span>
                  <button
                    type="button"
                    onClick={() => salvar({ avulsos: o.avulsos.filter((_, j) => j !== i) })}
                    className="text-suave opacity-0 transition group-hover:opacity-100 hover:text-coral focus-visible:opacity-100"
                    aria-label={`Remover ${a.descricao}`}
                  >
                    <X size={16} />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <NovoAvulso aoAdicionar={(a) => salvar({ avulsos: [...o.avulsos, a] })} />
        </Secao>
      </div>

      <aside className="flex flex-col gap-4 2xl:sticky 2xl:top-6">
        <Cartao>
          <h2 className="mb-2 text-lg">Custo do projeto</h2>
          <Linha rotulo={`Testes (${c.n_testes})`}>{moeda(c.testes)}</Linha>
          <Linha rotulo={c.qtd > 1 ? `Produção (${numero(c.qtd)} × ${moeda(c.por_peca)})` : 'Produção'}>{moeda(c.producao)}</Linha>
          {c.avulsos_fixos > 0 && <Linha rotulo="Avulsos do projeto">{moeda(c.avulsos_fixos)}</Linha>}
          <div className="mt-2 flex items-baseline justify-between border-t border-linha pt-3">
            <span className="font-bold">Total</span>
            <span className="text-3xl font-bold">{moeda(c.total)}</span>
          </div>
          {c.qtd > 1 && c.total > 0 && <p className="mt-1 text-right text-sm text-suave">{moeda(c.total / c.qtd)} por peça, com os testes</p>}
        </Cartao>

        <Cartao>
          <h2 className="mb-3 text-lg">Venda</h2>
          <div className="grid gap-3">
            <Campo rotulo="Vendido por (R$)" dica={c.qtd > 1 ? `O total das ${numero(c.qtd)} peças.` : undefined}>
              <Entrada
                key={`v${p.valor}`}
                inputMode="decimal"
                defaultValue={p.valor ? String(p.valor).replace('.', ',') : ''}
                placeholder="0,00"
                onBlur={(e) => {
                  const valor = paraNumero(e.target.value);
                  if (valor !== p.valor) agir(() => api.put(`/api/projetos/${p.id}`, { valor }));
                }}
              />
            </Campo>
            <Campo rotulo="Por onde">
              <Selecao value={o.canal_id ?? ''} onChange={(e) => salvar({ canal_id: e.target.value ? Number(e.target.value) : null })}>
                <option value="">Direto, sem taxas</option>
                {dados.canais
                  .filter((x) => x.ativo || x.id === o.canal_id)
                  .map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.nome}
                    </option>
                  ))}
              </Selecao>
            </Campo>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-3 rounded-m bg-fundo px-4 py-3">
            <Interruptor
              ligado={Boolean(p.pago_em)}
              aoMudar={(pago) => mudarProjeto({ pago_em: pago ? hojeLocal() : null }, pago ? 'Marcado como pago' : undefined)}
              rotulo="Pago"
            />
            {p.pago_em ? (
              <div className="w-40">
                <Entrada
                  type="date"
                  aria-label="Dia em que foi pago"
                  value={p.pago_em}
                  onChange={(e) => e.target.value && mudarProjeto({ pago_em: e.target.value })}
                />
              </div>
            ) : (
              <span className="text-sm text-suave">Ligue quando o cliente pagar: o lucro entra no mês desse dia, na página inicial.</span>
            )}
          </div>

          {c.sugerido != null && (
            <p className="mt-3 text-sm text-suave">
              Para {numero(c.margem_pct)}% de margem{canal ? `, já com as taxas do canal ${canal.nome}` : ''}: <strong className="text-tinta">{moeda(c.sugerido)}</strong>
            </p>
          )}

          {venda && (
            <div className="mt-4 border-t border-linha pt-3">
              {venda.comissao > 0 && <Linha rotulo={`Comissão (${numero(canal?.comissao_pct ?? 0)}%)`}>− {moeda(venda.comissao)}</Linha>}
              {venda.taxa_fixa > 0 && <Linha rotulo="Taxa fixa">− {moeda(venda.taxa_fixa)}</Linha>}
              {venda.imposto > 0 && <Linha rotulo={`Imposto (${numero(canal?.imposto_pct ?? 0)}%)`}>− {moeda(venda.imposto)}</Linha>}
              <Linha rotulo="Custo do projeto">− {moeda(c.total)}</Linha>
              <div className="mt-2 flex items-center justify-between border-t border-linha pt-3">
                <span className="font-bold">Lucro</span>
                <span className={cx('rounded-full px-3 py-1 font-bold', venda.lucro < 0 ? 'bg-coral text-white' : 'bg-turquesa text-roxo')}>
                  {moeda(venda.lucro)} · {numero(venda.margem_pct)}%
                </span>
              </div>
            </div>
          )}
        </Cartao>
      </aside>
    </div>
  );
}
