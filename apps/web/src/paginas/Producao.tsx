import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import type { ItemFila, ProjetoResumo } from '@mylayer/core';
import { Miniatura } from '../componentes/Miniatura.tsx';
import { Botao, Cabecalho, Cartao, Selo, Vazio } from '../componentes/ui.tsx';
import { LinhaItem } from './Pedidos.tsx';
import { SeloPrazo } from './SobMedida.tsx';

export function Producao() {
  const { data, isLoading } = useQuery({
    queryKey: ['producao'],
    queryFn: () => api.get<{ fila: ItemFila[]; projetos: ProjetoResumo[] }>('/api/producao'),
    refetchInterval: 15000,
  });
  const fila = data?.fila ?? [];
  const projetos = data?.projetos ?? [];
  const aGerar = fila.filter((i) => i.status === 'a_gerar').length;
  const vazio = !isLoading && !fila.length && !projetos.length;

  return (
    <>
      <Cabecalho
        legenda="Produção"
        titulo="Fila de impressão"
        resumo={
          fila.length
            ? `${fila.length} ${fila.length === 1 ? 'item' : 'itens'} para imprimir, do prazo mais curto ao mais longo${aGerar ? `. ${aGerar} ainda sem arquivo.` : '.'}`
            : 'Tudo que falta imprimir, dos pedidos e dos projetos sob medida, em ordem de prazo.'
        }
      />
      {vazio ? (
        <Vazio
          titulo="Nada na fila"
          acao={
            <Link to="/pedidos">
              <Botao variante="primario">Ver pedidos</Botao>
            </Link>
          }
        >
          Quando um pedido ganha itens, eles aparecem aqui até você marcar como impressos.
        </Vazio>
      ) : (
        <div className="flex flex-col gap-6">
          {fila.length > 0 && (
            <div className="flex flex-col gap-3">
              {fila.map((i) => (
                <Cartao key={i.id} className="entrar p-4">
                  <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
                    <Link to={`/pedidos/${i.pedido_id}`} className="legenda text-acao hover:underline">
                      Pedido {i.pedido_codigo}
                    </Link>
                    {i.cliente_nome && <span className="font-semibold">{i.cliente_nome}</span>}
                    <SeloPrazo quando={i.prazo} />
                  </div>
                  <LinhaItem item={{ ...i, arquivos: i.arquivos.length ? i.arquivos : i.capa && i.produto_tipo === 'fixo' ? [i.capa] : [] }} pasta={i.pasta} compacto />
                </Cartao>
              ))}
            </div>
          )}

          {projetos.length > 0 && (
            <section>
              <h2 className="mb-3 text-xl">Sob medida com impressão por fazer</h2>
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {projetos.map((p) => (
                  <Link key={p.id} to={`/sob-medida/${p.id}`} className="flex items-center gap-4 rounded-m bg-papel p-4 transition hover:-translate-y-0.5">
                    <Miniatura caminho={p.capa} marca={p.capa_marca ?? 0} className="h-20 w-20 shrink-0 rounded-m" />
                    <div className="min-w-0">
                      <div className="legenda text-suave">{p.codigo}</div>
                      <div className="font-bold break-words">{p.titulo}</div>
                      {p.proxima_tarefa && <div className="text-sm text-suave">Agora: {p.proxima_tarefa}</div>}
                      <div className="mt-1 flex flex-wrap gap-1.5">
                        <SeloPrazo quando={p.prazo} />
                        {p.cliente_nome && <Selo tom="contorno">{p.cliente_nome}</Selo>}
                      </div>
                    </div>
                  </Link>
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </>
  );
}

import { api } from '../lib/api.ts';
