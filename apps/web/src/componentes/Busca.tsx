import { useQuery } from '@tanstack/react-query';
import { Command } from 'cmdk';
import { Calculator, FolderInput, LayoutGrid, Package, PencilRuler, Plus, Printer, ShoppingBag } from 'lucide-react';
import { useEffect, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import type { PedidoResumo, ProdutoResumo, ProjetoResumo } from '@mylayer/core';
import { api } from '../lib/api.ts';

export type Criar = 'pedido' | 'projeto' | 'produto';

const ITEM =
  'flex cursor-pointer items-center gap-3 rounded-p px-3 py-2.5 font-semibold data-[selected=true]:bg-realce [&_small]:ml-auto [&_small]:font-medium [&_small]:text-suave';

/** Busca e atalhos (Ctrl+K): ir para uma tela, criar algo, abrir pedido, projeto ou produto. */
export function Busca({ aberta, aoMudar, aoCriar }: { aberta: boolean; aoMudar: (v: boolean) => void; aoCriar: (o: Criar) => void }) {
  const navegar = useNavigate();
  const { data: pedidos = [] } = useQuery({ queryKey: ['pedidos'], queryFn: () => api.get<PedidoResumo[]>('/api/pedidos') });
  const { data: projetos = [] } = useQuery({ queryKey: ['projetos'], queryFn: () => api.get<ProjetoResumo[]>('/api/projetos') });
  const { data: produtos = [] } = useQuery({ queryKey: ['produtos'], queryFn: () => api.get<ProdutoResumo[]>('/api/produtos') });

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        aoMudar(!aberta);
      }
    };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [aberta, aoMudar]);

  const ir = (para: string) => () => {
    aoMudar(false);
    navegar(para);
  };
  const criar = (o: Criar) => () => {
    aoMudar(false);
    aoCriar(o);
  };
  const linha = (chave: string, icone: ReactNode, texto: string, extra: string | null, acao: () => void, valor?: string) => (
    <Command.Item key={chave} value={valor ?? texto} onSelect={acao} className={ITEM}>
      {icone}
      <span className="min-w-0 truncate">{texto}</span>
      {extra && <small className="shrink-0">{extra}</small>}
    </Command.Item>
  );

  return (
    <Command.Dialog
      open={aberta}
      onOpenChange={aoMudar}
      label="Buscar e ir para"
      overlayClassName="fixed inset-0 z-40 bg-[#1d193b]/55"
      contentClassName="entrar fixed top-[14vh] left-1/2 z-50 w-[calc(100vw-2rem)] max-w-xl -translate-x-1/2 overflow-hidden rounded-g bg-papel text-tinta"
    >
      <Command.Input
        placeholder="Buscar pedido, projeto, produto ou ação…"
        className="h-14 w-full border-b border-linha bg-transparent px-5 text-lg font-semibold outline-none placeholder:font-medium placeholder:text-suave/70"
      />
      <Command.List className="rolagem max-h-[52vh] overflow-y-auto p-2 [&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:pt-3 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:tracking-[0.12em] [&_[cmdk-group-heading]]:text-suave [&_[cmdk-group-heading]]:uppercase">
        <Command.Empty className="px-3 py-6 text-center text-suave">Nada encontrado.</Command.Empty>
        <Command.Group heading="Criar">
          {linha('np', <Plus size={17} />, 'Novo pedido', null, criar('pedido'))}
          {linha('nj', <Plus size={17} />, 'Novo projeto sob medida', null, criar('projeto'))}
          {linha('nd', <Plus size={17} />, 'Novo produto no catálogo', null, criar('produto'))}
        </Command.Group>
        <Command.Group heading="Ir para">
          {linha('g0', <Package size={17} />, 'Peças prontas', null, ir('/prontas'), 'Peças prontas sem personalização fixo pedido quantidade')}
          {linha('g1', <Printer size={17} />, 'Fila de impressão', null, ir('/producao'), 'Fila de impressão produção')}
          {linha('g2', <Calculator size={17} />, 'Simulador de preço', null, ir('/custos?aba=simulador'))}
          {linha('g3', <Calculator size={17} />, 'Filamentos', null, ir('/custos'), 'Filamentos rolos cores')}
          {linha('g4', <FolderInput size={17} />, 'Organizar pastas', null, ir('/ajustes?aba=importar'), 'Organizar pastas importar')}
        </Command.Group>
        {pedidos.length > 0 && (
          <Command.Group heading="Pedidos">
            {pedidos.slice(0, 40).map((p) =>
              linha(`p${p.id}`, <ShoppingBag size={17} />, p.cliente_nome || 'Sem cliente', p.codigo, ir(`/pedidos/${p.id}`), `${p.codigo} ${p.cliente_nome ?? ''} ${p.itens.map((i) => i.descricao).join(' ')}`),
            )}
          </Command.Group>
        )}
        {projetos.length > 0 && (
          <Command.Group heading="Sob medida">
            {projetos.slice(0, 40).map((p) => linha(`j${p.id}`, <PencilRuler size={17} />, p.titulo, p.codigo, ir(`/sob-medida/${p.id}`), `${p.codigo} ${p.titulo} ${p.cliente_nome ?? ''}`))}
          </Command.Group>
        )}
        {produtos.length > 0 && (
          <Command.Group heading="Catálogo">
            {produtos.slice(0, 40).map((p) => linha(`d${p.id}`, p.tipo === 'fixo' ? <Package size={17} /> : <LayoutGrid size={17} />, p.nome, null, ir(p.tipo === 'fixo' ? `/prontas/${p.id}` : `/catalogo/${p.id}`), `${p.nome} ${p.macro}`))}
          </Command.Group>
        )}
      </Command.List>
    </Command.Dialog>
  );
}
