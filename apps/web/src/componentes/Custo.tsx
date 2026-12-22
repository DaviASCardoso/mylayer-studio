import { useQuery } from '@tanstack/react-query';
import { Plus, X } from 'lucide-react';
import {
  analisarPreco,
  calcularCusto,
  precoPorGrama,
  precoSugerido,
  precoUnitario,
  SEM_TAXAS,
  type Canal,
  type Ficha,
  type Filamento,
  type Material,
  type ParametrosCusto,
  type ResultadoCusto,
} from '@mylayer/core';
import { escreverMinutos, lerMinutos } from '../lib/tempo.ts';
import { api } from '../lib/api.ts';
import { moeda, numero, paraNumero } from '../lib/formato.ts';
import { useEstado } from './Layout.tsx';
import { Amostra, Botao, Campo, cx, Entrada, Linha, Selecao } from './ui.tsx';

export interface DadosCusto {
  filamentos: Filamento[];
  materiais: Material[];
  canais: Canal[];
  parametros: ParametrosCusto | undefined;
}

export function useDadosCusto(): DadosCusto {
  const { data: filamentos = [] } = useQuery({ queryKey: ['filamentos'], queryFn: () => api.get<Filamento[]>('/api/t/filamentos') });
  const { data: materiais = [] } = useQuery({ queryKey: ['materiais'], queryFn: () => api.get<Material[]>('/api/t/materiais') });
  const { data: canais = [] } = useQuery({ queryKey: ['canais'], queryFn: () => api.get<Canal[]>('/api/t/canais') });
  const { data: estado } = useEstado();
  return { filamentos, materiais, canais, parametros: estado?.ajustes.custos };
}

export const nomeFilamento = (f: Filamento) => [f.material, f.cor_nome, f.marca].filter(Boolean).join(' · ');

/** Preço por grama: do rolo escolhido ou, sem escolha, a média dos rolos ativos. */
export function precoGramaDe(filamento_id: number | null, filamentos: Filamento[]): number {
  const f = filamentos.find((x) => x.id === filamento_id);
  if (f) return precoPorGrama(f.preco_rolo, f.peso_rolo_g);
  const ativos = filamentos.filter((x) => x.ativo && x.preco_rolo > 0);
  return ativos.length ? ativos.reduce((s, x) => s + precoPorGrama(x.preco_rolo, x.peso_rolo_g), 0) / ativos.length : 0;
}

export function custoDaFicha(ficha: Ficha, d: DadosCusto): ResultadoCusto | null {
  if (!d.parametros) return null;
  return calcularCusto(
    {
      filamentos: ficha.filamentos.map((f) => ({ gramas: f.gramas, preco_grama: precoGramaDe(f.filamento_id, d.filamentos) })),
      minutos: ficha.minutos,
      minutos_trabalho: ficha.minutos_trabalho,
      materiais: ficha.materiais.map((m) => {
        const mat = d.materiais.find((x) => x.id === m.material_id);
        return { qtd: m.qtd, preco_unit: mat ? precoUnitario(mat.preco_pacote, mat.qtd_pacote) : 0 };
      }),
    },
    d.parametros,
  );
}

// ------------------------------------------------------------------ editor da ficha

export function EditorFicha({ ficha, aoMudar, dados }: { ficha: Ficha; aoMudar: (f: Ficha) => void; dados: DadosCusto }) {
  const ativos = dados.filamentos.filter((f) => f.ativo);
  const mats = dados.materiais.filter((m) => m.ativo);
  const filamentos = ficha.filamentos.length ? ficha.filamentos : [{ filamento_id: null, gramas: 0 }];

  const mudarFil = (i: number, novo: Partial<Ficha['filamentos'][number]>) =>
    aoMudar({ ...ficha, filamentos: filamentos.map((f, j) => (j === i ? { ...f, ...novo } : f)) });
  const mudarMat = (i: number, novo: Partial<Ficha['materiais'][number]>) =>
    aoMudar({ ...ficha, materiais: ficha.materiais.map((m, j) => (j === i ? { ...m, ...novo } : m)) });

  return (
    <div className="flex flex-col gap-5">
      <div>
        <div className="mb-1.5 text-sm font-semibold">Filamento</div>
        <div className="flex flex-col gap-2">
          {filamentos.map((f, i) => (
            <div key={i} className="flex items-center gap-2">
              <div className="w-28 shrink-0">
                <Entrada
                  key={`g${i}${f.gramas}`}
                  inputMode="decimal"
                  defaultValue={f.gramas || ''}
                  placeholder="gramas"
                  aria-label="Gramas"
                  onBlur={(e) => mudarFil(i, { gramas: paraNumero(e.target.value) })}
                />
              </div>
              <Selecao
                value={f.filamento_id ?? ''}
                aria-label="Filamento"
                onChange={(e) => mudarFil(i, { filamento_id: e.target.value ? Number(e.target.value) : null })}
              >
                <option value="">{ativos.length ? 'Qualquer um (preço médio)' : 'Cadastre filamentos na aba Filamentos'}</option>
                {ativos.map((x) => (
                  <option key={x.id} value={x.id}>
                    {nomeFilamento(x)}
                  </option>
                ))}
              </Selecao>
              {filamentos.length > 1 && (
                <Botao
                  variante="fantasma"
                  tamanho="p"
                  icone={<X size={16} />}
                  aria-label="Remover filamento"
                  onClick={() => aoMudar({ ...ficha, filamentos: filamentos.filter((_, j) => j !== i) })}
                />
              )}
            </div>
          ))}
        </div>
        <Botao
          variante="fantasma"
          tamanho="p"
          className="mt-1.5"
          icone={<Plus size={15} />}
          onClick={() => aoMudar({ ...ficha, filamentos: [...filamentos, { filamento_id: null, gramas: 0 }] })}
        >
          Outra cor
        </Botao>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <Campo rotulo="Tempo de impressão">
          <Entrada
            key={`t${ficha.minutos}`}
            defaultValue={escreverMinutos(ficha.minutos || null)}
            placeholder="1h23"
            onBlur={(e) => aoMudar({ ...ficha, minutos: lerMinutos(e.target.value) ?? 0 })}
          />
        </Campo>
        <Campo rotulo="Seu trabalho manual">
          <Entrada
            key={`w${ficha.minutos_trabalho}`}
            defaultValue={escreverMinutos(ficha.minutos_trabalho || null)}
            placeholder="10min"
            onBlur={(e) => aoMudar({ ...ficha, minutos_trabalho: lerMinutos(e.target.value) ?? 0 })}
          />
        </Campo>
      </div>

      <div>
        <div className="mb-1.5 text-sm font-semibold">Materiais e embalagem</div>
        <div className="flex flex-col gap-2">
          {ficha.materiais.map((m, i) => (
            <div key={i} className="flex items-center gap-2">
              <div className="w-20 shrink-0">
                <Entrada
                  key={`q${i}${m.qtd}`}
                  inputMode="decimal"
                  defaultValue={m.qtd}
                  aria-label="Quantidade"
                  onBlur={(e) => mudarMat(i, { qtd: paraNumero(e.target.value) || 1 })}
                />
              </div>
              <Selecao value={m.material_id} aria-label="Material" onChange={(e) => mudarMat(i, { material_id: Number(e.target.value) })}>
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
                onClick={() => aoMudar({ ...ficha, materiais: ficha.materiais.filter((_, j) => j !== i) })}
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
            onClick={() => aoMudar({ ...ficha, materiais: [...ficha.materiais, { material_id: mats[0].id, qtd: 1 }] })}
          >
            Adicionar material
          </Botao>
        ) : (
          <p className="text-sm text-suave">Cadastre argolas, ímãs e embalagens em Custos › Materiais para somar aqui.</p>
        )}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ quadro de custo

const PARTES: { chave: keyof ResultadoCusto; nome: string; cor: string }[] = [
  { chave: 'filamento', nome: 'Filamento', cor: '#52489C' },
  { chave: 'energia', nome: 'Energia', cor: '#4062BB' },
  { chave: 'maquina', nome: 'Desgaste da máquina', cor: '#59C3C3' },
  { chave: 'falhas', nome: 'Reserva para falhas', cor: '#9C95CC' },
  { chave: 'materiais', nome: 'Materiais e embalagem', cor: '#8FA5DD' },
  { chave: 'mao_de_obra', nome: 'Seu trabalho', cor: '#A9E0E0' },
];

/** O custo desenhado como uma barra de camadas: cada parte ocupa o que pesa no total. */
export function QuadroCusto({ custo, className }: { custo: ResultadoCusto; className?: string }) {
  const partes = PARTES.filter((p) => custo[p.chave] > 0);
  return (
    <div className={className}>
      <div className="flex items-baseline justify-between">
        <span className="legenda text-suave">Custo de uma unidade</span>
        <span className="text-2xl font-bold">{moeda(custo.total)}</span>
      </div>
      <div className="mt-2 flex h-4 overflow-hidden rounded-full bg-linha" role="img" aria-label="Composição do custo">
        {partes.map((p) => (
          <span key={p.chave} style={{ width: `${(custo[p.chave] / custo.total) * 100}%`, background: p.cor }} title={`${p.nome}: ${moeda(custo[p.chave])}`} />
        ))}
      </div>
      <div className="mt-3">
        {partes.map((p) => (
          <div key={p.chave} className="flex items-center justify-between gap-3 py-1 text-sm">
            <span className="flex items-center gap-2 text-suave">
              <Amostra cor={p.cor} tamanho={10} /> {p.nome}
            </span>
            <span className="font-semibold">{moeda(custo[p.chave])}</span>
          </div>
        ))}
        {!partes.length && <p className="text-sm text-suave">Preencha gramas e tempo para ver o custo.</p>}
      </div>
    </div>
  );
}

/** Do custo ao preço: sugestão pela margem desejada e o que sobra do preço praticado. */
export function QuadroPreco({
  custo,
  canal,
  margem,
  preco,
  className,
}: {
  custo: number;
  canal: Canal | undefined;
  margem: number;
  preco: number;
  className?: string;
}) {
  const taxas = canal ?? SEM_TAXAS;
  const sugerido = precoSugerido(custo, taxas, margem);
  const a = analisarPreco(preco, custo, taxas);
  return (
    <div className={className}>
      <div className="flex items-baseline justify-between">
        <span className="legenda text-suave">Preço para {numero(margem)}% de margem</span>
        <span className="text-2xl font-bold">{sugerido == null ? '—' : moeda(sugerido)}</span>
      </div>
      {sugerido == null && (
        <p className="mt-1 text-sm text-suave">Comissão, imposto e margem somam 100% ou mais: não existe preço que feche. Baixe a margem.</p>
      )}
      {preco > 0 && (
        <div className="mt-4 border-t border-linha pt-3">
          <Linha rotulo={`Vendendo a ${moeda(preco)}`}>{canal?.nome ?? 'sem taxas'}</Linha>
          {a.comissao > 0 && <Linha rotulo={`Comissão (${numero(taxas.comissao_pct)}%)`}>− {moeda(a.comissao)}</Linha>}
          {a.taxa_fixa > 0 && <Linha rotulo="Taxa fixa">− {moeda(a.taxa_fixa)}</Linha>}
          {a.imposto > 0 && <Linha rotulo={`Imposto (${numero(taxas.imposto_pct)}%)`}>− {moeda(a.imposto)}</Linha>}
          <Linha rotulo="Custo">− {moeda(custo)}</Linha>
          <div className="mt-1 flex items-center justify-between border-t border-linha pt-2">
            <span className="font-bold">Lucro por unidade</span>
            <span className={cx('rounded-full px-3 py-1 font-bold', a.lucro < 0 ? 'bg-coral text-white' : 'bg-turquesa text-roxo')}>
              {moeda(a.lucro)} · {numero(a.margem_pct)}%
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
