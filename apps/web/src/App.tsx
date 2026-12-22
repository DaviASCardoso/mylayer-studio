import { useState } from 'react';
import { Route, Routes } from 'react-router-dom';
import { Busca, type Criar } from './componentes/Busca.tsx';
import { Layout } from './componentes/Layout.tsx';
import { Vazio } from './componentes/ui.tsx';
import { Ajustes } from './paginas/Ajustes.tsx';
import { Catalogo, NovoProduto } from './paginas/Catalogo.tsx';
import { Custos } from './paginas/Custos.tsx';
import { Inicio } from './paginas/Inicio.tsx';
import { NovoPedido, Pedido, Pedidos } from './paginas/Pedidos.tsx';
import { Producao } from './paginas/Producao.tsx';
import { PecaPronta } from './paginas/PecaPronta.tsx';
import { Prontas } from './paginas/Prontas.tsx';
import { Produto } from './paginas/Produto.tsx';
import { Projeto } from './paginas/Projeto.tsx';
import { NovoProjeto, SobMedida } from './paginas/SobMedida.tsx';

export function App() {
  const [busca, setBusca] = useState(false);
  const [criando, setCriando] = useState<Criar | null>(null);
  return (
    <>
      <Routes>
        <Route element={<Layout aoBuscar={() => setBusca(true)} />}>
          <Route index element={<Inicio />} />
          <Route path="pedidos" element={<Pedidos />} />
          <Route path="pedidos/:id" element={<Pedido />} />
          <Route path="sob-medida" element={<SobMedida />} />
          <Route path="sob-medida/:id" element={<Projeto />} />
          <Route path="catalogo" element={<Catalogo />} />
          <Route path="catalogo/:id" element={<Produto />} />
          <Route path="prontas" element={<Prontas />} />
          <Route path="prontas/:id" element={<PecaPronta />} />
          <Route path="producao" element={<Producao />} />
          <Route path="custos" element={<Custos />} />
          <Route path="ajustes" element={<Ajustes />} />
          <Route path="*" element={<Vazio titulo="Página não encontrada">Use o menu ao lado para voltar.</Vazio>} />
        </Route>
      </Routes>
      <Busca aberta={busca} aoMudar={setBusca} aoCriar={setCriando} />
      <NovoPedido aberto={criando === 'pedido'} aoFechar={() => setCriando(null)} />
      <NovoProjeto aberto={criando === 'projeto'} aoFechar={() => setCriando(null)} />
      <NovoProduto aberto={criando === 'produto'} aoFechar={() => setCriando(null)} />
    </>
  );
}
