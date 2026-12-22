import { Plus, X } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { analisarPreco, limparFaixas, precoPorQuantidade, SEM_TAXAS, type Canal, type FaixaPreco } from '@mylayer/core';
import { moeda, numero, paraNumero } from '../lib/formato.ts';
import { Botao, cx, Entrada, Selo } from './ui.tsx';

/** Uma faixa enquanto é editada (texto, para aceitar "9,50"). */
export interface FaixaEditada {
  a_partir: string;
  preco: string;
}

export const faixasParaEdicao = (faixas: FaixaPreco[] | null | undefined): FaixaEditada[] =>
  (faixas ?? []).map((f) => ({ a_partir: String(f.a_partir), preco: String(f.preco).replace('.', ',') }));

export const faixasDaEdicao = (faixas: FaixaEditada[]): FaixaPreco[] =>
  limparFaixas(faixas.map((f) => ({ a_partir: paraNumero(f.a_partir), preco: paraNumero(f.preco) })));

const QTDS_SUGERIDAS = [10, 25, 50, 100, 200, 500, 1000];

/** Próxima faixa: a próxima quantidade "redonda" e 10% abaixo do último preço. */
function sugerirFaixa(base: number, faixas: FaixaPreco[]): FaixaPreco {
  const ultima = faixas[faixas.length - 1];
  const a_partir = QTDS_SUGERIDAS.find((q) => q > (ultima?.a_partir ?? 1)) ?? (ultima?.a_partir ?? 1) * 2;
  const anterior = ultima?.preco ?? base;
  const passo = anterior >= 10 ? 0.5 : 0.1;
  const preco = Math.max(passo, Math.round((anterior * 0.9) / passo) * passo);
  return { a_partir, preco: Math.round(preco * 100) / 100 };
}

const un = (q: number) => (q === 1 ? '1 unidade' : `${numero(q)} un. ou mais`);

interface Contexto {
  base: number;
  custo: number;
  canal: Canal | undefined;
  margem: number;
  limpas: FaixaPreco[];
}

/** Um degrau da escada: a barra mostra o preço em relação ao preço base. */
function Degrau({ ctx, preco, desde, anterior, children }: { ctx: Contexto; preco: number; desde: number; anterior: number; children: ReactNode }) {
  const { base, custo, margem, limpas } = ctx;
  const a = analisarPreco(preco, custo, ctx.canal ?? SEM_TAXAS);
  const desconto = base > 0 && preco > 0 ? Math.round((1 - preco / base) * 1000) / 10 : 0;
  const prox = limpas.find((f) => f.a_partir > desde);
  const faixa = prox ? (prox.a_partir - 1 === desde ? `${numero(desde)} un.` : `${numero(desde)} a ${numero(prox.a_partir - 1)} un.`) : un(desde);
  const tom = a.lucro < 0 ? 'coral' : a.margem_pct < margem ? 'neutro' : 'turquesa';
  return (
    <div className="rounded-m bg-fundo p-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">{children}</div>
      <div className="mt-2.5 flex items-center gap-3">
        <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-realce" aria-hidden>
          <div
            className={cx('h-full rounded-full transition-all', a.lucro < 0 && custo > 0 ? 'bg-coral' : desconto > 0 ? 'bg-turquesa' : 'bg-roxo')}
            style={{ width: `${base > 0 && preco > 0 ? Math.min(100, Math.max(4, (preco / base) * 100)) : 0}%` }}
          />
        </div>
        <span className="w-32 shrink-0 text-right text-xs font-semibold text-suave">{faixa}</span>
      </div>
      {preco > 0 && (desconto > 0 || custo > 0 || preco >= anterior) && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          {desconto > 0 && <Selo tom="roxo">−{numero(desconto)}% do base</Selo>}
          {custo > 0 && (
            <Selo tom={tom}>
              lucro {moeda(a.lucro)} cada · {numero(a.margem_pct)}%
            </Selo>
          )}
          {preco >= anterior && <span className="text-xs font-semibold text-coral">Não está mais barato que a faixa de antes.</span>}
        </div>
      )}
    </div>
  );
}

/**
 * Tabela de preço por quantidade, desenhada como uma escada: cada degrau mostra até onde
 * vale, o preço final de cada unidade, o desconto sobre o preço base e o lucro que sobra.
 */
export function EditorFaixas({
  base,
  faixas,
  aoMudar,
  custo,
  canal,
  margem,
}: {
  base: number;
  faixas: FaixaEditada[];
  aoMudar: (f: FaixaEditada[]) => void;
  custo: number;
  canal: Canal | undefined;
  margem: number;
}) {
  const limpas = faixasDaEdicao(faixas);
  const ctx: Contexto = { base, custo, canal, margem, limpas };
  const [simular, setSimular] = useState('');
  const qtdSim = Math.max(1, Math.floor(paraNumero(simular)) || limpas[0]?.a_partir || 10);
  const sim = precoPorQuantidade(base, limpas, qtdSim);
  const lucroSim = analisarPreco(sim.preco, custo, canal ?? SEM_TAXAS).lucro;

  const mudar = (i: number, novo: Partial<FaixaEditada>) => aoMudar(faixas.map((f, j) => (j === i ? { ...f, ...novo } : f)));
  const ordenar = () =>
    aoMudar([...faixas].sort((a, b) => (paraNumero(a.a_partir) || Infinity) - (paraNumero(b.a_partir) || Infinity)));
  const adicionar = () => {
    const s = sugerirFaixa(base, limpas);
    aoMudar([...faixas, { a_partir: String(s.a_partir), preco: String(s.preco.toFixed(2)).replace('.', ',') }]);
  };

  return (
    <div className="flex flex-col gap-2.5">
      <Degrau ctx={ctx} preco={base} desde={1} anterior={Infinity}>
        <span className="w-[8.5rem] text-sm font-semibold">Preço base</span>
        <span className="text-lg font-bold">{base > 0 ? moeda(base) : '—'}</span>
        <span className="text-xs text-suave">cada (o preço de venda acima)</span>
      </Degrau>

      {faixas.map((f, i) => {
        const q = Math.floor(paraNumero(f.a_partir));
        const p = paraNumero(f.preco);
        return (
          <Degrau key={i} ctx={ctx} preco={p} desde={Math.max(2, q)} anterior={precoPorQuantidade(base, limpas, q - 1).preco}>
            <label className="flex w-[8.5rem] items-center gap-1.5 text-sm font-semibold whitespace-nowrap">
              A partir de
              <span className="w-14 shrink-0">
                <Entrada
                  inputMode="numeric"
                  className="h-9 px-1 text-center"
                  value={f.a_partir}
                  aria-label="A partir de quantas unidades"
                  onChange={(e) => mudar(i, { a_partir: e.target.value.replace(/\D/g, '') })}
                  onBlur={ordenar}
                />
              </span>
            </label>
            <label className="flex items-center gap-1.5 text-sm font-semibold whitespace-nowrap">
              R$
              <span className="w-24 shrink-0">
                <Entrada
                  inputMode="decimal"
                  className="h-9 text-lg font-bold"
                  value={f.preco}
                  aria-label="Preço final de cada unidade"
                  onChange={(e) => mudar(i, { preco: e.target.value })}
                />
              </span>
              <span className="text-xs font-normal text-suave">cada</span>
            </label>
            <Botao
              variante="fantasma"
              tamanho="p"
              className="ml-auto"
              icone={<X size={16} />}
              aria-label="Remover faixa"
              onClick={() => aoMudar(faixas.filter((_, j) => j !== i))}
            />
            {f.a_partir !== '' && q < 2 && <span className="w-full text-xs font-semibold text-coral">A faixa começa em 2 unidades ou mais.</span>}
            {q >= 2 && faixas.filter((x) => Math.floor(paraNumero(x.a_partir)) === q).length > 1 && (
              <span className="w-full text-xs font-semibold text-coral">Duas faixas com a mesma quantidade: vale a de baixo.</span>
            )}
          </Degrau>
        );
      })}

      <Botao variante="fantasma" tamanho="p" className="self-start" icone={<Plus size={15} />} onClick={adicionar} disabled={!(base > 0)}>
        {base > 0 ? 'Adicionar faixa' : 'Defina o preço de venda primeiro'}
      </Botao>

      {limpas.length > 0 && base > 0 && (
        <div className="mt-1 rounded-m bg-realce p-3">
          <label className="flex flex-wrap items-center gap-2 text-sm font-semibold">
            Simular um pedido de
            <span className="w-20 shrink-0">
              <Entrada
                inputMode="numeric"
                className="h-9 text-center"
                value={simular}
                placeholder={String(qtdSim)}
                aria-label="Quantidade para simular"
                onChange={(e) => setSimular(e.target.value.replace(/\D/g, ''))}
              />
            </span>
            unidades
          </label>
          <div className="mt-3 grid grid-cols-3 gap-2 text-center">
            <div>
              <div className="text-xs text-suave">cada</div>
              <div className="font-bold">{moeda(sim.preco)}</div>
            </div>
            <div>
              <div className="text-xs text-suave">total</div>
              <div className="font-bold">{moeda(sim.preco * qtdSim)}</div>
            </div>
            <div>
              <div className="text-xs text-suave">{custo > 0 ? 'lucro no pedido' : 'cliente economiza'}</div>
              <div className={cx('font-bold', custo > 0 && lucroSim < 0 && 'text-coral')}>
                {custo > 0 ? moeda(lucroSim * qtdSim) : moeda((base - sim.preco) * qtdSim)}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
