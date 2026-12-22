import { useQuery } from '@tanstack/react-query';
import { Calculator, Home, LayoutGrid, Moon, Package, PencilRuler, Printer, Search, Settings, ShoppingBag, Sun } from 'lucide-react';
import { useEffect } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import type { Estado } from '@mylayer/core';
import { api, recarregar } from '../lib/api.ts';
import { Camadas, cx } from './ui.tsx';

const MENU = [
  { para: '/', nome: 'Início', icone: Home, fim: true },
  { para: '/pedidos', nome: 'Pedidos', icone: ShoppingBag },
  { para: '/sob-medida', nome: 'Sob medida', icone: PencilRuler },
  { para: '/catalogo', nome: 'Catálogo', icone: LayoutGrid },
  { para: '/prontas', nome: 'Peças prontas', icone: Package },
  { para: '/producao', nome: 'Produção', icone: Printer },
  { para: '/custos', nome: 'Custos', icone: Calculator },
  { para: '/ajustes', nome: 'Ajustes', icone: Settings },
];

export const useEstado = () => useQuery({ queryKey: ['estado'], queryFn: () => api.get<Estado>('/api/estado') });

export function Layout({ aoBuscar }: { aoBuscar: () => void }) {
  const { data: estado } = useEstado();
  const tema = estado?.ajustes.tema ?? 'claro';
  const escuro = tema === 'escuro' || (tema === 'sistema' && window.matchMedia('(prefers-color-scheme: dark)').matches);

  useEffect(() => {
    document.documentElement.dataset.tema = escuro ? 'escuro' : 'claro';
  }, [escuro]);

  const alternarTema = async () => {
    await api.put('/api/ajustes', { tema: escuro ? 'claro' : 'escuro' });
    recarregar();
  };

  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 flex h-screen w-60 shrink-0 flex-col overflow-hidden bg-barra text-cinza">
        <NavLink to="/" className="block px-6 pt-7 pb-6" aria-label="MyLayer Studio, início">
          <img src="/marca/mylayer-logo-fundo-escuro.svg" alt="MyLayer" className="w-[156px]" />
          <span className="legenda mt-2 block text-cinza/70">Studio</span>
        </NavLink>

        <nav className="flex flex-col gap-1 px-3">
          {MENU.map(({ para, nome, icone: Icone, fim }) => (
            <NavLink
              key={para}
              to={para}
              end={fim}
              className={({ isActive }) =>
                cx(
                  'flex h-11 items-center gap-3 rounded-full px-4 font-semibold transition',
                  isActive ? 'bg-cinza text-roxo' : 'text-cinza/90 hover:bg-white/10',
                )
              }
            >
              <Icone size={19} strokeWidth={2.2} />
              {nome}
            </NavLink>
          ))}
        </nav>

        <div className="mt-4 px-3">
          <button
            type="button"
            onClick={aoBuscar}
            className="flex h-11 w-full items-center gap-3 rounded-full px-4 text-left font-semibold text-cinza/90 ring-1 ring-white/25 transition ring-inset hover:bg-white/10"
          >
            <Search size={18} strokeWidth={2.2} />
            <span className="flex-1">Buscar</span>
            <kbd className="font-sans text-xs text-cinza/70">Ctrl K</kbd>
          </button>
        </div>

        <div className="flex-1" />
        <Camadas className="mb-6 ml-auto w-[62%]" altura={13} />
        <div className="flex items-center justify-between px-6 pb-5 text-xs text-cinza/70">
          <span>v{estado?.versao ?? '…'}</span>
          <button
            type="button"
            onClick={alternarTema}
            className="flex h-8 w-8 items-center justify-center rounded-full hover:bg-white/10"
            aria-label={escuro ? 'Usar tema claro' : 'Usar tema escuro'}
            title={escuro ? 'Tema claro' : 'Tema escuro'}
          >
            {escuro ? <Sun size={16} /> : <Moon size={16} />}
          </button>
        </div>
      </aside>

      <main className="min-w-0 flex-1">
        <div className="mx-auto max-w-[1440px] px-8 py-8">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
