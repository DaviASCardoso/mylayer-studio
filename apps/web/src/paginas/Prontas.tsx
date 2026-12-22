import { useQuery } from '@tanstack/react-query';
import { FileBox, Package, Plus } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { analisarPreco, SEM_TAXAS, type Canal, type ProdutoDetalhe, type ProdutoResumo } from '@mylayer/core';
import { Miniatura } from '../componentes/Miniatura.tsx';
import { Botao, Cabecalho, Campo, cx, Entrada, Modal, Selo, Vazio } from '../componentes/ui.tsx';
import { api, recarregar } from '../lib/api.ts';
import { moeda, numero, paraNumero } from '../lib/formato.ts';

export const nomeArquivo = (c: string) => c.split(/[\\/]/).pop() ?? c;

/** "chaveiro_claude_v2.gcode.3mf" -> "Chaveiro claude v2" */
const nomeDoArquivo = (c: string) => {
  const t = nomeArquivo(c)
    .replace(/(\.gcode)?\.3mf$/i, '')
    .replace(/[_-]+/g, ' ')
    .trim();
  return t.charAt(0).toUpperCase() + t.slice(1);
};

/** Abre a janela "Abrir" do Windows para escolher um 3MF. Devolve '' se cancelar. */
export async function escolher3mf(inicial = ''): Promise<string> {
  try {
    const r = await api.post<{ caminho: string }>('/api/escolher-arquivo', {
      titulo: 'Escolher o 3MF da peça',
      filtro: 'Projetos 3MF (*.3mf)',
      inicial,
    });
    return r.caminho;
  } catch (e) {
    toast.error(e instanceof Error ? e.message : 'Não consegui abrir a janela de arquivos.');
    return '';
  }
}

/** Unidades por mesa, quando o Bambu Studio já mediu. */
export const porMesa = (p: ProdutoResumo) => (p.mesa?.arquivo === p.arquivo_fixo && p.mesa.cabem ? p.mesa.cabem * Math.max(1, p.unidades_arquivo || 1) : null);

function NovaPronta({ aberto, aoFechar }: { aberto: boolean; aoFechar: () => void }) {
  const navegar = useNavigate();
  const [arquivo, setArquivo] = useState('');
  const [nome, setNome] = useState('');
  const [unidades, setUnidades] = useState('1');
  const [preco, setPreco] = useState('');
  const [acompanha, setAcompanha] = useState('');
  const [procurando, setProcurando] = useState(false);
  const [criando, setCriando] = useState(false);

  async function procurar() {
    setProcurando(true);
    const c = await escolher3mf(arquivo);
    setProcurando(false);
    if (!c) return;
    setArquivo(c);
    if (!nome.trim()) setNome(nomeDoArquivo(c));
  }

  function limpar() {
    setArquivo('');
    setNome('');
    setUnidades('1');
    setPreco('');
    setAcompanha('');
  }

  async function criar(e: React.FormEvent) {
    e.preventDefault();
    setCriando(true);
    try {
      const p = await api.post<ProdutoDetalhe & { avisos: string[] }>('/api/prontas', {
        nome: nome.trim(),
        arquivo,
        unidades_arquivo: Math.max(1, Math.floor(paraNumero(unidades)) || 1),
        preco: paraNumero(preco),
        acompanha: acompanha.split(/[,;\n]/).map((x) => x.trim()).filter(Boolean),
      });
      await recarregar();
      toast.success(p.ficha?.minutos ? 'Peça cadastrada e medida no Bambu Studio' : 'Peça cadastrada');
      for (const a of p.avisos ?? []) toast.warning(a);
      aoFechar();
      limpar();
      navegar(`/prontas/${p.id}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Não consegui cadastrar.');
    } finally {
      setCriando(false);
    }
  }

  return (
    <Modal
      aberto={aberto}
      aoFechar={aoFechar}
      titulo="Nova peça pronta"
      descricao="Uma peça que não muda de um pedido para o outro. Use o 3MF do Bambu Studio já com as pausas e as configurações: o Studio copia a peça quantas vezes o pedido pedir."
      largura="max-w-xl"
      rodape={
        <>
          <Botao onClick={aoFechar}>Cancelar</Botao>
          <Botao variante="primario" type="submit" form="nova-pronta" disabled={!arquivo || criando}>
            {criando ? 'Medindo no Bambu Studio…' : 'Cadastrar peça'}
          </Botao>
        </>
      }
    >
      <form id="nova-pronta" onSubmit={criar} className="grid grid-cols-2 gap-4">
        <div className="col-span-2">
          <div className="mb-1.5 text-sm font-semibold">3MF da peça</div>
          <button
            type="button"
            onClick={procurar}
            disabled={procurando}
            className={cx(
              'flex w-full items-center gap-3 rounded-m p-4 text-left ring-1 transition ring-inset',
              arquivo ? 'bg-realce ring-acao' : 'border-2 border-dashed border-linha ring-transparent hover:bg-realce',
            )}
          >
            <FileBox size={26} className="shrink-0 text-acao" />
            <span className="min-w-0">
              <span className="block font-bold break-all">{arquivo ? nomeArquivo(arquivo) : procurando ? 'Escolha na janela do Windows…' : 'Escolher o 3MF no computador'}</span>
              <span className="block text-sm break-all text-suave">
                {arquivo || 'Projeto do Bambu Studio (.3mf). Um .gcode.3mf também serve: o Studio tira o G-code.'}
              </span>
            </span>
          </button>
          <p className="mt-1.5 text-xs text-suave">O arquivo é copiado para a pasta da peça. O original fica onde está.</p>
        </div>
        <Campo rotulo="Nome" className="col-span-2">
          <Entrada value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Porta-escova de dente" />
        </Campo>
        <Campo rotulo="Unidades no 3MF" dica="Quantas peças vendidas o arquivo já traz. Um par de brincos vendido como par = 1.">
          <Entrada inputMode="numeric" value={unidades} onChange={(e) => setUnidades(e.target.value.replace(/\D/g, ''))} />
        </Campo>
        <Campo rotulo="Preço de uma unidade (R$)" dica="Dá para ajustar depois, com o preço por quantidade.">
          <Entrada inputMode="decimal" value={preco} onChange={(e) => setPreco(e.target.value)} placeholder="0,00" />
        </Campo>
        <Campo rotulo="Acompanha" dica="Separe por vírgula. O custo de cada item entra na ficha, em Materiais." className="col-span-2">
          <Entrada value={acompanha} onChange={(e) => setAcompanha(e.target.value)} placeholder="Argola, saquinho, cartão de agradecimento" />
        </Campo>
      </form>
    </Modal>
  );
}

export function Prontas() {
  const { data: produtos = [], isLoading } = useQuery({ queryKey: ['produtos'], queryFn: () => api.get<ProdutoResumo[]>('/api/produtos') });
  const { data: canais = [] } = useQuery({ queryKey: ['canais'], queryFn: () => api.get<Canal[]>('/api/t/canais') });
  const [nova, setNova] = useState(false);
  const prontas = produtos.filter((p) => p.tipo === 'fixo');
  const botao = (
    <Botao variante="primario" icone={<Plus size={18} />} onClick={() => setNova(true)}>
      Nova peça pronta
    </Botao>
  );

  return (
    <>
      <Cabecalho
        legenda="Peças prontas"
        titulo="Sem personalização"
        resumo="Peças que você só repete. Diga quantas o cliente quer e o Studio monta as mesas no Bambu Studio, com as pausas e as configurações do 3MF original."
        acoes={botao}
      />
      {!isLoading && prontas.length === 0 ? (
        <Vazio titulo="Nenhuma peça pronta ainda" acao={botao}>
          Cadastre o 3MF de uma peça que você já imprime (organizador, vaso, suporte…). Depois, num pedido de 30 unidades, o Studio
          descobre quantas cabem na mesa e divide em mesas iguais.
        </Vazio>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
          {prontas.map((p) => {
            const canal = canais.find((c) => c.id === p.canal_id) ?? SEM_TAXAS;
            const a = analisarPreco(p.preco, p.custo.total, canal);
            const mesa = porMesa(p);
            const ultima = p.faixas?.length ? p.faixas[p.faixas.length - 1] : null;
            return (
              <Link key={p.id} to={`/prontas/${p.id}`} className={cx('entrar overflow-hidden rounded-m bg-papel transition hover:-translate-y-0.5', !p.ativo && 'opacity-60')}>
                <Miniatura caminho={p.capa || p.arquivo_fixo || null} marca={`${p.id}-${p.arquivo_fixo}`} className="aspect-[4/3]" alt={p.nome} />
                <div className="p-4">
                  <div className="flex items-start justify-between gap-2">
                    <h2 className="text-lg leading-snug break-words">{p.nome}</h2>
                    {p.preco > 0 && <span className="shrink-0 rounded-full bg-coral px-2.5 py-0.5 text-sm font-bold text-white">{moeda(p.preco)}</span>}
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {p.unidades_arquivo > 1 && <Selo tom="contorno">{p.unidades_arquivo} por 3MF</Selo>}
                    {mesa && <Selo tom="azul">até {numero(mesa)} por mesa</Selo>}
                    {p.custo.total > 0 && <Selo>custa {moeda(p.custo.total)}</Selo>}
                    {p.preco > 0 && p.custo.total > 0 && <Selo tom={a.lucro < 0 ? 'coral' : 'turquesa'}>{numero(a.margem_pct)}% de margem</Selo>}
                    {p.preco > 0 && ultima && (
                      <Selo tom="roxo">
                        {numero(ultima.a_partir)}+ un.: {moeda(ultima.preco)}
                      </Selo>
                    )}
                  </div>
                  {p.acompanha?.length > 0 && (
                    <p className="mt-2 flex items-center gap-1.5 text-sm text-suave">
                      <Package size={14} className="shrink-0" /> Acompanha {p.acompanha.join(', ').toLowerCase()}
                    </p>
                  )}
                </div>
              </Link>
            );
          })}
        </div>
      )}
      <NovaPronta aberto={nova} aoFechar={() => setNova(false)} />
    </>
  );
}
