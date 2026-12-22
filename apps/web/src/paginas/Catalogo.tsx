import { useQuery } from '@tanstack/react-query';
import { Box, Plus, Wand2 } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { analisarPreco, SEM_TAXAS, type Canal, type DescricaoMacro, type ProdutoDetalhe, type ProdutoResumo } from '@mylayer/core';
import { Miniatura } from '../componentes/Miniatura.tsx';
import { Botao, Cabecalho, Campo, cx, Entrada, Modal, Selo, Vazio } from '../componentes/ui.tsx';
import { agir } from '../lib/acoes.ts';
import { api } from '../lib/api.ts';
import { moeda, numero } from '../lib/formato.ts';

export function NovoProduto({ aberto, aoFechar }: { aberto: boolean; aoFechar: () => void }) {
  const navegar = useNavigate();
  const { data: macros, isLoading } = useQuery({
    queryKey: ['macros'],
    queryFn: () => api.get<DescricaoMacro[]>('/api/macros'),
    enabled: aberto,
    staleTime: 60000,
  });
  const [escolha, setEscolha] = useState<string | null>(null);
  const [nome, setNome] = useState('');
  const [criando, setCriando] = useState(false);

  function escolher(m: DescricaoMacro) {
    setEscolha(m.arquivo);
    if (!nome.trim()) setNome(m.titulo.replace(/([a-z])([A-Z])/g, '$1 $2'));
  }

  async function criar(e: React.FormEvent) {
    e.preventDefault();
    if (!escolha) return;
    setCriando(true);
    const p = await agir(() =>
      api.post<ProdutoDetalhe>('/api/produtos', { nome, tipo: 'macro', macro: escolha }),
    );
    setCriando(false);
    if (p) {
      aoFechar();
      setEscolha(null);
      setNome('');
      navegar(`/catalogo/${p.id}`);
    }
  }

  return (
    <Modal
      aberto={aberto}
      aoFechar={aoFechar}
      titulo="Novo produto"
      descricao="Escolha a macro do FreeCAD que desenha a peça. O Studio monta o formulário sozinho e gera o 3MF sem abrir o FreeCAD."
      largura="max-w-3xl"
      rodape={
        <>
          <Botao onClick={aoFechar}>Cancelar</Botao>
          <Botao variante="primario" type="submit" form="novo-produto" disabled={!escolha || !nome.trim() || criando}>
            {criando ? 'Criando…' : 'Criar produto'}
          </Botao>
        </>
      }
    >
      <form id="novo-produto" onSubmit={criar} className="flex flex-col gap-5">
        <Campo rotulo="Nome do produto">
          <Entrada value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Chaveiro com nome" required />
        </Campo>
        <div>
          <div className="mb-2 text-sm font-semibold">De onde vem a peça</div>
          {isLoading && <p className="text-sm text-suave">Lendo as macros do FreeCAD…</p>}
          <div className="grid gap-2 sm:grid-cols-2">
            {(macros ?? []).map((m) => {
              const ok = !m.erro;
              return (
                <button
                  key={m.arquivo}
                  type="button"
                  disabled={!ok}
                  onClick={() => escolher(m)}
                  aria-pressed={escolha === m.arquivo}
                  className={cx(
                    'flex items-start gap-3 rounded-m p-3 text-left ring-1 transition ring-inset',
                    escolha === m.arquivo ? 'bg-realce ring-2 ring-acao' : 'ring-linha hover:bg-realce',
                    !ok && 'cursor-not-allowed opacity-55 hover:bg-transparent',
                  )}
                >
                  <Wand2 size={18} className="mt-0.5 shrink-0 text-acao" />
                  <span className="min-w-0">
                    <span className="block font-bold">{m.nome}</span>
                    <span className="block text-sm text-suave">{ok ? m.resumo || `${m.campos.length} ajustes` : m.erro}</span>
                  </span>
                </button>
              );
            })}
            <Link
              to="/prontas"
              onClick={aoFechar}
              className="flex items-start gap-3 rounded-m p-3 text-left ring-1 ring-linha transition ring-inset hover:bg-realce"
            >
              <Box size={18} className="mt-0.5 shrink-0 text-acao" />
              <span>
                <span className="block font-bold">Peça sem personalização?</span>
                <span className="block text-sm text-suave">Cadastre o 3MF em Peças prontas.</span>
              </span>
            </Link>
          </div>
        </div>
      </form>
    </Modal>
  );
}

export function Catalogo() {
  const { data: todos = [], isLoading } = useQuery({ queryKey: ['produtos'], queryFn: () => api.get<ProdutoResumo[]>('/api/produtos') });
  const produtos = todos.filter((p) => p.tipo === 'macro');
  const { data: canais = [] } = useQuery({ queryKey: ['canais'], queryFn: () => api.get<Canal[]>('/api/t/canais') });
  const [novo, setNovo] = useState(false);
  const botao = (
    <Botao variante="primario" icone={<Plus size={18} />} onClick={() => setNovo(true)}>
      Novo produto
    </Botao>
  );

  return (
    <>
      <Cabecalho
        legenda="Catálogo"
        titulo="Produtos"
        resumo="Peças personalizadas. Cada produto guarda a macro, os ajustes, a ficha de custo e o preço. As que não mudam ficam em Peças prontas."
        acoes={botao}
      />
      {!isLoading && produtos.length === 0 ? (
        <Vazio titulo="O catálogo está vazio" acao={botao}>
          Cadastre um produto para cada macro do FreeCAD. Depois é só digitar o nome do cliente e o Studio entrega o 3MF pronto
          para fatiar.
        </Vazio>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
          {produtos.map((p) => {
            const canal = canais.find((c) => c.id === p.canal_id) ?? SEM_TAXAS;
            const a = analisarPreco(p.preco, p.custo.total, canal);
            return (
              <Link key={p.id} to={`/catalogo/${p.id}`} className={cx('entrar overflow-hidden rounded-m bg-papel transition hover:-translate-y-0.5', !p.ativo && 'opacity-60')}>
                <Miniatura caminho={p.capa || p.arquivo_fixo || null} marca={p.id} className="aspect-[4/3]" alt={p.nome} />
                <div className="p-4">
                  <div className="flex items-start justify-between gap-2">
                    <h2 className="text-lg leading-snug break-words">{p.nome}</h2>
                    {p.preco > 0 && <span className="shrink-0 rounded-full bg-coral px-2.5 py-0.5 text-sm font-bold text-white">{moeda(p.preco)}</span>}
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    <Selo tom="contorno">{p.macro.replace(/\.FCMacro$/i, '')}</Selo>
                    {p.custo.total > 0 && <Selo>custa {moeda(p.custo.total)}</Selo>}
                    {p.preco > 0 && p.custo.total > 0 && <Selo tom={a.lucro < 0 ? 'coral' : 'turquesa'}>{numero(a.margem_pct)}% de margem</Selo>}
                    {p.preco > 0 && p.faixas?.length > 0 && (
                      <Selo tom="roxo">
                        {numero(p.faixas[p.faixas.length - 1].a_partir)}+ un.: {moeda(p.faixas[p.faixas.length - 1].preco)}
                      </Selo>
                    )}
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      )}
      <NovoProduto aberto={novo} aoFechar={() => setNovo(false)} />
    </>
  );
}
