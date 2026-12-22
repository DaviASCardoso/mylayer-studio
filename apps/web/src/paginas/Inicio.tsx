import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Plus } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { Inicio as TInicio } from '@mylayer/core';
import { Botao, Cabecalho, Camadas, Cartao, PilhaCamadas, Selo } from '../componentes/ui.tsx';
import { api } from '../lib/api.ts';
import { diasAte, moeda, numero } from '../lib/formato.ts';
import { NovoPedido, SeloStatus } from './Pedidos.tsx';
import { SeloPrazo } from './SobMedida.tsx';

const SAUDACAO = () => {
  const h = new Date().getHours();
  return h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
};

function Numero({ rotulo, valor, detalhe, para }: { rotulo: string; valor: string; detalhe?: string; para?: string }) {
  const corpo = (
    <>
      <div className="legenda text-suave">{rotulo}</div>
      <div className="mt-1 text-3xl font-bold">{valor}</div>
      {detalhe && <div className="mt-0.5 text-sm text-suave">{detalhe}</div>}
    </>
  );
  return para ? (
    <Link to={para} className="rounded-m bg-papel p-5 transition hover:-translate-y-0.5">
      {corpo}
    </Link>
  ) : (
    <Cartao>{corpo}</Cartao>
  );
}

function PrimeirosPassos() {
  const passos = [
    { para: '/ajustes?aba=importar', titulo: 'Organize as pastas que já existem', texto: 'O Studio sugere o destino de cada pasta de D:\\fatiamentos. Nada é excluído.' },
    { para: '/custos', titulo: 'Cadastre seus filamentos', texto: 'Com o preço do rolo de cada um, toda peça e todo teste passam a ter custo.' },
    { para: '/catalogo', titulo: 'Crie o primeiro produto', texto: 'Escolha uma macro do FreeCAD e gere o 3MF só digitando o nome.' },
  ];
  return (
    <div className="relative overflow-hidden rounded-g bg-roxo p-8 pr-[30%] text-cinza">
      <h2 className="text-2xl">Por onde começar</h2>
      <ol className="mt-5 flex flex-col gap-3">
        {passos.map((p, i) => (
          <li key={p.para}>
            <Link to={p.para} className="group flex items-start gap-4 rounded-m bg-white/10 p-4 transition hover:bg-white/15">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-cinza font-bold text-roxo">{i + 1}</span>
              <span className="min-w-0 flex-1">
                <span className="block font-bold">{p.titulo}</span>
                <span className="block text-sm text-cinza/80">{p.texto}</span>
              </span>
              <ArrowRight size={18} className="mt-1.5 shrink-0 transition group-hover:translate-x-1" />
            </Link>
          </li>
        ))}
      </ol>
      <Camadas className="absolute right-0 bottom-8 w-[24%]" altura={18} quantas={6} />
    </div>
  );
}

export function Inicio() {
  const { data: d } = useQuery({ queryKey: ['inicio'], queryFn: () => api.get<TInicio>('/api/inicio'), refetchInterval: 20000 });
  const [novo, setNovo] = useState(false);
  if (!d) return null;

  const pedidos = [...d.pedidos].sort((a, b) => (a.prazo ?? '9999').localeCompare(b.prazo ?? '9999'));
  const projetos = [...d.projetos].sort((a, b) => (a.prazo ?? '9999').localeCompare(b.prazo ?? '9999'));
  const atrasados = [...pedidos, ...projetos].filter((x) => (diasAte(x.prazo) ?? 1) < 0).length;
  const paraHoje = [...pedidos, ...projetos].filter((x) => diasAte(x.prazo) === 0).length;

  return (
    <>
      <Cabecalho
        legenda="Início"
        titulo={`${SAUDACAO()}.`}
        resumo={
          d.vazio
            ? 'O MyLayer Studio está pronto. Três passos deixam tudo funcionando.'
            : atrasados
              ? `${atrasados} ${atrasados === 1 ? 'entrega atrasada' : 'entregas atrasadas'}${paraHoje ? ` e ${paraHoje} para hoje` : ''}.`
              : paraHoje
                ? `${paraHoje} ${paraHoje === 1 ? 'entrega' : 'entregas'} para hoje.`
                : 'Nada atrasado.'
        }
        acoes={
          <Botao variante="primario" icone={<Plus size={18} />} onClick={() => setNovo(true)}>
            Novo pedido
          </Botao>
        }
      />

      {d.vazio ? (
        <PrimeirosPassos />
      ) : (
        <div className="flex flex-col gap-6">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Numero rotulo="Para imprimir" valor={String(d.a_imprimir)} detalhe={d.a_imprimir === 1 ? 'item na fila' : 'itens na fila'} para="/producao" />
            <Numero rotulo="Vendido no mês" valor={moeda(d.mes.faturamento)} detalhe={[
                `${numero(d.mes.pecas)} peças impressas`,
                d.mes.projetos_pagos ? `${d.mes.projetos_pagos} sob medida ${d.mes.projetos_pagos === 1 ? 'pago' : 'pagos'}` : '',
              ]
                .filter(Boolean)
                .join(' · ')}
            />
            <Numero rotulo="Lucro no mês" valor={moeda(d.mes.lucro)} detalhe={`custo de ${moeda(d.mes.custo)}, taxas descontadas`} />
            <Numero rotulo="Sob medida" valor={String(projetos.length)} detalhe={projetos.length === 1 ? 'projeto em aberto' : 'projetos em aberto'} para="/sob-medida" />
          </div>

          <div className="grid items-start gap-6 xl:grid-cols-2">
            <section>
              <div className="mb-3 flex items-baseline justify-between">
                <h2 className="text-xl">Pedidos em aberto</h2>
                <Link to="/pedidos" className="text-sm font-semibold text-acao">
                  Ver todos
                </Link>
              </div>
              <Cartao className="p-2">
                {pedidos.length === 0 && <p className="px-3 py-4 text-suave">Nenhum pedido em aberto.</p>}
                <ul>
                  {pedidos.slice(0, 8).map((p) => (
                    <li key={p.id}>
                      <Link to={`/pedidos/${p.id}`} className="flex items-center gap-3 rounded-p px-3 py-2.5 hover:bg-realce">
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-bold">{p.cliente_nome || 'Sem cliente'}</span>
                          <span className="block truncate text-sm text-suave">
                            {p.codigo} · {p.itens.length ? p.itens.map((i) => i.descricao).join(' · ') : 'sem itens'}
                          </span>
                        </span>
                        <SeloPrazo quando={p.prazo} />
                        <SeloStatus status={p.status} />
                      </Link>
                    </li>
                  ))}
                </ul>
              </Cartao>
            </section>

            <section>
              <div className="mb-3 flex items-baseline justify-between">
                <h2 className="text-xl">Sob medida em andamento</h2>
                <Link to="/sob-medida" className="text-sm font-semibold text-acao">
                  Ver quadro
                </Link>
              </div>
              <Cartao className="p-2">
                {projetos.length === 0 && <p className="px-3 py-4 text-suave">Nenhum projeto em andamento.</p>}
                <ul>
                  {projetos.slice(0, 8).map((p) => (
                    <li key={p.id}>
                      <Link to={`/sob-medida/${p.id}`} className="flex items-center gap-3 rounded-p px-3 py-2.5 hover:bg-realce">
                        <span className="flex w-[26px] shrink-0 justify-center">
                          <PilhaCamadas total={p.tarefas_total} feitas={p.tarefas_feitas} largura={26} maximo={6} />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-bold">{p.titulo}</span>
                          <span className="block truncate text-sm text-suave">
                            {p.status === 'aguardando'
                              ? `Aguardando o cliente${p.espera ? `: ${p.espera}` : ''}`
                              : p.proxima_tarefa
                                ? `Agora: ${p.proxima_tarefa}`
                                : p.tarefas_total
                                  ? 'Tudo feito. Falta concluir.'
                                  : p.codigo}
                          </span>
                        </span>
                        <SeloPrazo quando={p.prazo} />
                        {p.status === 'aguardando' && <Selo tom="contorno">Cliente</Selo>}
                      </Link>
                    </li>
                  ))}
                </ul>
              </Cartao>
            </section>
          </div>

        </div>
      )}
      <NovoPedido aberto={novo} aoFechar={() => setNovo(false)} />
    </>
  );
}
