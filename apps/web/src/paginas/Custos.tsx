import { Package, Pencil, Plus, RotateCcw, ShoppingCart, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  FICHA_VAZIA,
  PARAMETROS_PADRAO,
  precoPorGrama,
  precoUnitario,
  type Canal,
  type Ficha,
  type Filamento,
  type Material,
  type ParametrosCusto,
} from '@mylayer/core';
import { custoDaFicha, EditorFicha, nomeFilamento, QuadroCusto, QuadroPreco, useDadosCusto, type DadosCusto } from '../componentes/Custo.tsx';
import { Abas, Botao, Cabecalho, Campo, Cartao, cx, Entrada, Interruptor, Modal, Selecao, Selo, Vazio } from '../componentes/ui.tsx';
import { agir } from '../lib/acoes.ts';
import { api } from '../lib/api.ts';
import { gramas, moeda, numero, paraNumero } from '../lib/formato.ts';

type Aba = 'filamentos' | 'materiais' | 'maquina' | 'canais' | 'simulador';

const txt = (n: number | null | undefined) => (n ? String(n).replace('.', ',') : '');

// ------------------------------------------------------------------ filamentos

/** Um rolo de filamento em perspectiva, desenhado na cor do filamento. */
function Rolo({ cor, tamanho = 72 }: { cor: string; tamanho?: number }) {
  const carretel = '#5B5A68';
  return (
    <svg viewBox="0 0 100 100" width={tamanho} height={tamanho} aria-hidden className="shrink-0">
      <ellipse cx="36" cy="50" rx="28" ry="43" fill={carretel} />
      <path d="M64 13.5 L36 13.5 A19 36.5 0 0 0 36 86.5 L64 86.5 Z" fill={cor} />
      <path d="M36 13.5 A19 36.5 0 0 0 36 86.5" fill="none" stroke="rgba(0,0,0,0.12)" strokeWidth="1.5" />
      <ellipse cx="64" cy="50" rx="28" ry="43" fill={carretel} />
      <ellipse cx="64" cy="50" rx="18" ry="28" fill={cor} />
      <path d="M70.1 42.3 L80.1 29.4 M68.0 60.4 L74.5 77.7 M56.3 53.1 L43.7 58.3" stroke={carretel} strokeWidth="9" strokeLinecap="round" />
      <ellipse cx="64" cy="50" rx="10.5" ry="15.5" fill={carretel} />
      <ellipse cx="64" cy="50" rx="6" ry="10" fill="#1C1C1C" />
    </svg>
  );
}

/** Aceita o link colado sem "https://". */
const linkCompleto = (s: string) => {
  const t = s.trim();
  return !t || /^https?:\/\//i.test(t) ? t : `https://${t}`;
};

const MATERIAIS_FILAMENTO = ['PLA', 'PLA+', 'PLA Silk', 'PLA Matte', 'PETG', 'TPU', 'ABS', 'ASA'];

function ModalFilamento({ f, aberto, aoFechar }: { f: Filamento | null; aberto: boolean; aoFechar: () => void }) {
  const vazio = { marca: '', material: 'PLA', cor_nome: '', cor_hex: '#52489c', peso_rolo_g: '1000', preco_rolo: '', link: '' };
  const [d, setD] = useState(vazio);
  useEffect(() => {
    if (!aberto) return;
    setD(
      f
        ? { marca: f.marca, material: f.material, cor_nome: f.cor_nome, cor_hex: f.cor_hex, peso_rolo_g: txt(f.peso_rolo_g), preco_rolo: txt(f.preco_rolo), link: f.link ?? '' }
        : vazio,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberto, f]);
  const mudar = (k: keyof typeof d) => (e: { target: { value: string } }) => setD((a) => ({ ...a, [k]: e.target.value }));
  const porGrama = precoPorGrama(paraNumero(d.preco_rolo), paraNumero(d.peso_rolo_g));

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    const corpo = {
      marca: d.marca.trim(),
      material: d.material.trim() || 'PLA',
      cor_nome: d.cor_nome.trim(),
      cor_hex: d.cor_hex,
      peso_rolo_g: paraNumero(d.peso_rolo_g) || 1000,
      preco_rolo: paraNumero(d.preco_rolo),
      link: linkCompleto(d.link),
    };
    const ok = await agir(() => (f ? api.put(`/api/t/filamentos/${f.id}`, corpo) : api.post('/api/t/filamentos', corpo)), f ? 'Filamento atualizado' : 'Filamento cadastrado');
    if (ok) aoFechar();
  }

  return (
    <Modal
      aberto={aberto}
      aoFechar={aoFechar}
      titulo={f ? 'Editar filamento' : 'Novo filamento'}
      descricao="Material, cor e quanto custa o rolo. É o que o Studio usa para calcular o custo das peças."
      rodape={
        <>
          <Botao onClick={aoFechar}>Cancelar</Botao>
          <Botao variante="primario" type="submit" form="form-filamento">
            {f ? 'Salvar' : 'Cadastrar filamento'}
          </Botao>
        </>
      }
    >
      <form id="form-filamento" onSubmit={salvar} className="grid grid-cols-2 gap-4">
        <Campo rotulo="Material">
          <Entrada value={d.material} onChange={mudar('material')} list="materiais-filamento" required />
          <datalist id="materiais-filamento">
            {MATERIAIS_FILAMENTO.map((m) => (
              <option key={m} value={m} />
            ))}
          </datalist>
        </Campo>
        <Campo rotulo="Marca">
          <Entrada value={d.marca} onChange={mudar('marca')} placeholder="eSUN, Voolt, Bambu…" />
        </Campo>
        <Campo rotulo="Cor">
          <Entrada value={d.cor_nome} onChange={mudar('cor_nome')} placeholder="Preto, Roxo…" autoFocus={!f} />
        </Campo>
        <Campo rotulo="Amostra da cor">
          <div className="flex h-10 items-center gap-2">
            <input type="color" value={d.cor_hex} onChange={mudar('cor_hex')} className="h-10 w-14 cursor-pointer rounded-p bg-transparent" aria-label="Cor do filamento" />
            <span className="text-sm text-suave uppercase">{d.cor_hex}</span>
          </div>
        </Campo>
        <Campo rotulo="Peso do rolo (g)">
          <Entrada inputMode="decimal" value={d.peso_rolo_g} onChange={mudar('peso_rolo_g')} />
        </Campo>
        <Campo rotulo="Preço do rolo (R$)" dica={porGrama > 0 ? `${moeda(porGrama * 1000)} por kg · ${numero(porGrama * 100, 2)} centavos por grama` : 'Com frete, se quiser o custo real.'}>
          <Entrada inputMode="decimal" value={d.preco_rolo} onChange={mudar('preco_rolo')} placeholder="0,00" />
        </Campo>
        <Campo rotulo="Link do anúncio" className="col-span-2" dica="Cole o endereço da página onde você compra. Vira um botão para comprar de novo.">
          <Entrada type="text" inputMode="url" value={d.link} onChange={mudar('link')} placeholder="https://shopee.com.br/..." />
        </Campo>
      </form>
    </Modal>
  );
}

function Filamentos({ dados }: { dados: DadosCusto }) {
  const [editando, setEditando] = useState<Filamento | null | 'novo'>(null);
  const lista = [...dados.filamentos].sort((a, b) => Number(b.ativo) - Number(a.ativo) || nomeFilamento(a).localeCompare(nomeFilamento(b)));
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-2xl text-suave">Os filamentos com que você trabalha e quanto custa o rolo de cada um. Mudou o preço? Edite aqui; os pedidos já impressos guardam o custo da época.</p>
        <Botao variante="primario" icone={<Plus size={18} />} onClick={() => setEditando('novo')}>
          Novo filamento
        </Botao>
      </div>
      {lista.length === 0 ? (
        <Vazio titulo="Nenhum filamento cadastrado" acao={<Botao variante="primario" icone={<Plus size={18} />} onClick={() => setEditando('novo')}>Novo filamento</Botao>}>
          Cadastre os filamentos que você usa. Com o preço do rolo de cada um, o Studio calcula o custo de cada peça e de cada teste.
        </Vazio>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {lista.map((f) => {
            return (
              <Cartao key={f.id} className={cx('flex gap-4', !f.ativo && 'opacity-60')}>
                <Rolo cor={f.cor_hex} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-lg">{[f.material, f.cor_nome].filter(Boolean).join(' ')}</h3>
                    {!f.ativo && <Selo tom="contorno">Fora de uso</Selo>}
                  </div>
                  <div className="text-sm text-suave">{f.marca || 'Sem marca'}</div>
                  <div className="mt-2 text-sm">
                    <strong>{moeda(f.preco_rolo)}</strong> <span className="text-suave">o rolo de {gramas(f.peso_rolo_g)}</span>
                  </div>
                  <div className="text-sm text-suave">{moeda(precoPorGrama(f.preco_rolo, f.peso_rolo_g) * 1000)}/kg</div>
                  <div className="mt-3 flex flex-wrap gap-1">
                    <Botao tamanho="p" variante="fantasma" icone={<Pencil size={14} />} onClick={() => setEditando(f)}>
                      Editar
                    </Botao>
                    {f.link && (
                      <Botao tamanho="p" variante="fantasma" icone={<ShoppingCart size={14} />} title={f.link} onClick={() => window.open(f.link, '_blank', 'noopener')}>
                        Comprar de novo
                      </Botao>
                    )}
                    <Botao tamanho="p" variante="fantasma" onClick={() => agir(() => api.put(`/api/t/filamentos/${f.id}`, { ativo: !f.ativo }))}>
                      {f.ativo ? 'Não uso mais' : 'Voltar a usar'}
                    </Botao>
                  </div>
                </div>
              </Cartao>
            );
          })}
        </div>
      )}
      <ModalFilamento f={editando === 'novo' ? null : editando} aberto={editando !== null} aoFechar={() => setEditando(null)} />
    </>
  );
}

// ------------------------------------------------------------------ materiais

/** Foto do material vinda do anúncio; sem foto (ou se o link quebrar), um pacotinho. */
function FotoMaterial({ src, tamanho }: { src: string; tamanho: number }) {
  const [quebrou, setQuebrou] = useState(false);
  useEffect(() => setQuebrou(false), [src]);
  return (
    <span className="flex shrink-0 items-center justify-center overflow-hidden rounded-m bg-white" style={{ width: tamanho, height: tamanho }}>
      {src && !quebrou ? (
        <img src={src} alt="" referrerPolicy="no-referrer" loading="lazy" className="h-full w-full object-contain" onError={() => setQuebrou(true)} />
      ) : (
        <Package size={tamanho * 0.42} className="text-roxo/40" />
      )}
    </span>
  );
}

function ModalMaterial({ m, aberto, aoFechar }: { m: Material | null; aberto: boolean; aoFechar: () => void }) {
  const vazio = { nome: '', categoria: '', qtd_pacote: '', preco_pacote: '', link: '', imagem: '' };
  const [d, setD] = useState(vazio);
  useEffect(() => {
    if (!aberto) return;
    setD(m ? { nome: m.nome, categoria: m.categoria, qtd_pacote: txt(m.qtd_pacote), preco_pacote: txt(m.preco_pacote), link: m.link ?? '', imagem: m.imagem ?? '' } : vazio);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberto, m]);
  const mudar = (k: keyof typeof d) => (e: { target: { value: string } }) => setD((a) => ({ ...a, [k]: e.target.value }));
  const unit = precoUnitario(paraNumero(d.preco_pacote), paraNumero(d.qtd_pacote));

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    const qtd = paraNumero(d.qtd_pacote) || 1;
    const corpo = {
      nome: d.nome.trim(),
      categoria: d.categoria.trim(),
      qtd_pacote: qtd,
      preco_pacote: paraNumero(d.preco_pacote),
      link: linkCompleto(d.link),
      imagem: linkCompleto(d.imagem),
    };
    const ok = await agir(() => (m ? api.put(`/api/t/materiais/${m.id}`, corpo) : api.post('/api/t/materiais', corpo)), m ? 'Material atualizado' : 'Material cadastrado');
    if (ok) aoFechar();
  }

  return (
    <Modal
      aberto={aberto}
      aoFechar={aoFechar}
      titulo={m ? 'Editar material' : 'Novo material'}
      descricao="Tudo que vai junto com a peça e não sai da impressora: argola, corrente, ímã, tag NFC, saquinho, caixa, cartão."
      rodape={
        <>
          <Botao onClick={aoFechar}>Cancelar</Botao>
          <Botao variante="primario" type="submit" form="form-material" disabled={!d.nome.trim()}>
            {m ? 'Salvar' : 'Cadastrar material'}
          </Botao>
        </>
      }
    >
      <form id="form-material" onSubmit={salvar} className="grid grid-cols-2 gap-4">
        <Campo rotulo="Nome" className="col-span-2">
          <Entrada value={d.nome} onChange={mudar('nome')} placeholder="Argola de chaveiro 25 mm" autoFocus={!m} required />
        </Campo>
        <Campo rotulo="Tipo" className="col-span-2">
          <Entrada value={d.categoria} onChange={mudar('categoria')} list="tipos-material" placeholder="Ferragem, Embalagem, Eletrônico…" />
          <datalist id="tipos-material">
            {['Ferragem', 'Embalagem', 'Eletrônico', 'Papelaria', 'Acabamento'].map((t) => (
              <option key={t} value={t} />
            ))}
          </datalist>
        </Campo>
        <Campo rotulo="Quantas vêm no pacote">
          <Entrada inputMode="decimal" value={d.qtd_pacote} onChange={mudar('qtd_pacote')} placeholder="100" />
        </Campo>
        <Campo rotulo="Preço do pacote (R$)" dica={unit > 0 ? `${moeda(unit)} cada` : undefined}>
          <Entrada inputMode="decimal" value={d.preco_pacote} onChange={mudar('preco_pacote')} placeholder="0,00" />
        </Campo>
        <Campo rotulo="Link do anúncio" className="col-span-2" dica="Cole o endereço da página onde você compra. Vira um botão para comprar de novo.">
          <Entrada type="text" inputMode="url" value={d.link} onChange={mudar('link')} placeholder="https://shopee.com.br/..." />
        </Campo>
        <Campo
          rotulo="Link da imagem"
          className="col-span-2"
          dica="No anúncio, clique com o botão direito na foto do produto e escolha “Copiar endereço da imagem”. Vira a miniatura do material."
        >
          <div className="flex items-center gap-3">
            <FotoMaterial src={linkCompleto(d.imagem)} tamanho={56} />
            <Entrada type="text" inputMode="url" value={d.imagem} onChange={mudar('imagem')} placeholder="https://..." />
          </div>
        </Campo>
      </form>
    </Modal>
  );
}

function Materiais({ dados }: { dados: DadosCusto }) {
  const [editando, setEditando] = useState<Material | null | 'novo'>(null);
  const lista = [...dados.materiais].sort((a, b) => a.categoria.localeCompare(b.categoria) || a.nome.localeCompare(b.nome));
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-2xl text-suave">O que acompanha a peça. Cadastre pelo pacote que você compra e o Studio calcula o preço de cada unidade.</p>
        <Botao variante="primario" icone={<Plus size={18} />} onClick={() => setEditando('novo')}>
          Novo material
        </Botao>
      </div>
      {lista.length === 0 ? (
        <Vazio titulo="Nenhum material cadastrado" acao={<Botao variante="primario" icone={<Plus size={18} />} onClick={() => setEditando('novo')}>Novo material</Botao>}>
          Uma argola de 15 centavos some no preço de um chaveiro, mas em 200 chaveiros são 30 reais. Cadastre para entrar na conta.
        </Vazio>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {lista.map((m) => (
            <Cartao key={m.id} className={cx('flex gap-4', !m.ativo && 'opacity-60')}>
              <FotoMaterial src={m.imagem} tamanho={88} />
              <div className="min-w-0 flex-1">
                <h3 className="text-lg leading-snug break-words">{m.nome}</h3>
                {m.categoria && <div className="text-sm text-suave">{m.categoria}</div>}
                <div className="mt-2 text-sm">
                  <strong>{moeda(precoUnitario(m.preco_pacote, m.qtd_pacote))}</strong> <span className="text-suave">cada</span>
                </div>
                <div className="text-sm text-suave">
                  {numero(m.qtd_pacote)} por {moeda(m.preco_pacote)}
                </div>
                <div className="mt-3 flex flex-wrap gap-1">
                  <Botao tamanho="p" variante="fantasma" icone={<Pencil size={14} />} onClick={() => setEditando(m)}>
                    Editar
                  </Botao>
                  {m.link && (
                    <Botao tamanho="p" variante="fantasma" icone={<ShoppingCart size={14} />} title={m.link} onClick={() => window.open(m.link, '_blank', 'noopener')}>
                      Comprar de novo
                    </Botao>
                  )}
                  <Botao
                    tamanho="p"
                    variante="fantasma"
                    icone={<Trash2 size={14} />}
                    aria-label={`Excluir ${m.nome}`}
                    onClick={() => confirm(`Excluir "${m.nome}" do cadastro?`) && agir(() => api.del(`/api/t/materiais/${m.id}`), 'Material excluído')}
                  />
                </div>
              </div>
            </Cartao>
          ))}
        </div>
      )}
      <ModalMaterial m={editando === 'novo' ? null : editando} aberto={editando !== null} aoFechar={() => setEditando(null)} />
    </>
  );
}

// ------------------------------------------------------------------ máquina

const CAMPOS_MAQUINA: { k: keyof ParametrosCusto; rotulo: string; un: string; dica: string }[] = [
  { k: 'potencia_w', rotulo: 'Consumo da impressora', un: 'W', dica: 'Média enquanto imprime. Uma A1 com PLA fica em torno de 100 W; um medidor de tomada dá o número exato.' },
  { k: 'tarifa_kwh', rotulo: 'Preço do kWh', un: 'R$', dica: 'Está na conta de luz: valor total ÷ kWh consumidos.' },
  { k: 'depreciacao_hora', rotulo: 'Desgaste da impressora', un: 'R$/h', dica: 'Preço da impressora ÷ horas que você espera que ela dure. Ex.: R$ 2.500 ÷ 5.000 h = R$ 0,50.' },
  { k: 'manutencao_hora', rotulo: 'Manutenção', un: 'R$/h', dica: 'Bicos, mesa, lubrificante e peças, por hora de impressão.' },
  { k: 'falha_pct', rotulo: 'Impressões perdidas', un: '%', dica: 'De cada 100 impressões, quantas vão para o lixo. Encarece filamento, energia e desgaste.' },
  { k: 'mao_de_obra_hora', rotulo: 'Sua hora de trabalho', un: 'R$/h', dica: 'Para acabamento e embalagem. Deixe 0 se preferir que isso saia da margem.' },
  { k: 'margem_pct', rotulo: 'Margem que você quer', un: '%', dica: 'Quanto do preço de venda deve sobrar como lucro. Usada no preço sugerido.' },
];

function Maquina({ dados }: { dados: DadosCusto }) {
  const p = dados.parametros;
  if (!p) return null;
  const salvar = (k: keyof ParametrosCusto, v: number) => v !== p[k] && agir(() => api.put('/api/ajustes', { custos: { [k]: v } }), 'Salvo');
  const hora = (p.potencia_w / 1000) * p.tarifa_kwh + p.depreciacao_hora + p.manutencao_hora;
  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
      <Cartao className="grid gap-5 sm:grid-cols-2">
        {CAMPOS_MAQUINA.map((c) => (
          <Campo key={c.k} rotulo={`${c.rotulo} (${c.un})`} dica={c.dica}>
            <Entrada key={`${c.k}${p[c.k]}`} inputMode="decimal" defaultValue={txt(p[c.k]) || '0'} onBlur={(e) => salvar(c.k, paraNumero(e.target.value))} />
          </Campo>
        ))}
      </Cartao>
      <Cartao>
        <div className="legenda text-suave">Uma hora de impressão custa</div>
        <div className="mt-1 text-3xl font-bold">{moeda(hora)}</div>
        <p className="mt-2 text-sm text-suave">
          {moeda((p.potencia_w / 1000) * p.tarifa_kwh)} de energia, {moeda(p.depreciacao_hora)} de desgaste e {moeda(p.manutencao_hora)} de manutenção, sem contar o filamento.
        </p>
        <Botao
          className="mt-4"
          tamanho="p"
          variante="fantasma"
          icone={<RotateCcw size={14} />}
          onClick={() => confirm('Voltar todos os valores para os iniciais?') && agir(() => api.put('/api/ajustes', { custos: PARAMETROS_PADRAO }), 'Valores iniciais restaurados')}
        >
          Voltar aos valores iniciais
        </Botao>
      </Cartao>
    </div>
  );
}

// ------------------------------------------------------------------ canais

function Canais({ dados }: { dados: DadosCusto }) {
  const [novo, setNovo] = useState('');
  const salvar = (c: Canal, k: keyof Canal, v: number | string | boolean) => v !== c[k] && agir(() => api.put(`/api/t/canais/${c.id}`, { [k]: v }));
  return (
    <div className="max-w-4xl">
      <p className="mb-4 max-w-2xl text-suave">
        Onde você vende e quanto cada lugar fica do preço. O preço sugerido já sobe para cobrir essas taxas. Os valores da Shopee
        aqui são um ponto de partida: confira os da sua conta, eles mudam conforme o programa de frete.
      </p>
      <Cartao className="overflow-x-auto p-2">
        <table className="w-full min-w-[620px] text-left">
          <thead>
            <tr className="legenda text-suave">
              <th className="px-3 py-2 font-semibold">Canal</th>
              <th className="w-32 px-3 py-2 font-semibold">Comissão (%)</th>
              <th className="w-32 px-3 py-2 font-semibold">Taxa fixa (R$)</th>
              <th className="w-32 px-3 py-2 font-semibold">Imposto (%)</th>
              <th className="w-28 px-3 py-2 font-semibold">Em uso</th>
            </tr>
          </thead>
          <tbody>
            {dados.canais.map((c) => (
              <tr key={c.id} className="border-t border-linha">
                <td className="px-3 py-2">
                  <Entrada key={c.nome} defaultValue={c.nome} aria-label="Nome do canal" onBlur={(e) => e.target.value.trim() && salvar(c, 'nome', e.target.value.trim())} />
                </td>
                {(['comissao_pct', 'taxa_fixa', 'imposto_pct'] as const).map((k) => (
                  <td key={k} className="px-3 py-2">
                    <Entrada key={`${k}${c[k]}`} inputMode="decimal" defaultValue={txt(c[k]) || '0'} aria-label={k} onBlur={(e) => salvar(c, k, paraNumero(e.target.value))} />
                  </td>
                ))}
                <td className="px-3 py-2">
                  <Interruptor ligado={c.ativo} aoMudar={(v) => salvar(c, 'ativo', v)} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Cartao>
      <form
        className="mt-3 flex max-w-md gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!novo.trim()) return;
          await agir(() => api.post('/api/t/canais', { nome: novo.trim() }), 'Canal criado');
          setNovo('');
        }}
      >
        <Entrada value={novo} onChange={(e) => setNovo(e.target.value)} placeholder="Novo canal (Instagram, feira…)" aria-label="Nome do novo canal" />
        <Botao type="submit" icone={<Plus size={17} />} disabled={!novo.trim()}>
          Adicionar
        </Botao>
      </form>
    </div>
  );
}

// ------------------------------------------------------------------ simulador

function Simulador({ dados }: { dados: DadosCusto }) {
  const [ficha, setFicha] = useState<Ficha>({ ...FICHA_VAZIA, filamentos: [{ filamento_id: null, gramas: 20 }], minutos: 60 });
  const [canalId, setCanalId] = useState<number | ''>('');
  const [margem, setMargem] = useState<string>('');
  const [preco, setPreco] = useState('');
  const canais = dados.canais.filter((c) => c.ativo);
  const canal = canais.find((c) => c.id === canalId) ?? canais[0];
  const custo = custoDaFicha(ficha, dados);
  if (!custo || !dados.parametros) return null;
  const m = margem.trim() ? paraNumero(margem) : dados.parametros.margem_pct;
  return (
    <div className="grid items-start gap-5 lg:grid-cols-2">
      <Cartao>
        <h2 className="mb-4 text-lg">A peça</h2>
        <EditorFicha ficha={ficha} aoMudar={setFicha} dados={dados} />
      </Cartao>
      <div className="flex flex-col gap-5">
        <Cartao>
          <QuadroCusto custo={custo} />
        </Cartao>
        <Cartao>
          <div className="mb-4 grid grid-cols-3 gap-3">
            <Campo rotulo="Onde vende">
              <Selecao value={canal?.id ?? ''} onChange={(e) => setCanalId(Number(e.target.value))}>
                {canais.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome}
                  </option>
                ))}
              </Selecao>
            </Campo>
            <Campo rotulo="Margem (%)">
              <Entrada inputMode="decimal" value={margem} onChange={(e) => setMargem(e.target.value)} placeholder={txt(dados.parametros.margem_pct)} />
            </Campo>
            <Campo rotulo="Seu preço (R$)">
              <Entrada inputMode="decimal" value={preco} onChange={(e) => setPreco(e.target.value)} placeholder="0,00" />
            </Campo>
          </div>
          <QuadroPreco custo={custo.total} canal={canal} margem={m} preco={paraNumero(preco)} />
        </Cartao>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ página

export function Custos() {
  const dados = useDadosCusto();
  const [params, setParams] = useSearchParams();
  const aba = (params.get('aba') as Aba) || 'filamentos';
  return (
    <>
      <Cabecalho legenda="Custos" titulo="Quanto custa produzir" resumo="Filamentos, materiais, a máquina e as taxas de venda. É daqui que saem o custo e o preço sugerido de cada peça." />
      <Abas<Aba>
        className="mb-5"
        abas={[
          { id: 'filamentos', nome: 'Filamentos', contagem: dados.filamentos.filter((f) => f.ativo).length },
          { id: 'materiais', nome: 'Materiais', contagem: dados.materiais.length },
          { id: 'maquina', nome: 'Máquina e energia' },
          { id: 'canais', nome: 'Canais de venda' },
          { id: 'simulador', nome: 'Simulador' },
        ]}
        atual={aba}
        aoMudar={(id) => setParams(id === 'filamentos' ? {} : { aba: id })}
      />
      {aba === 'filamentos' && <Filamentos dados={dados} />}
      {aba === 'materiais' && <Materiais dados={dados} />}
      {aba === 'maquina' && <Maquina dados={dados} />}
      {aba === 'canais' && <Canais dados={dados} />}
      {aba === 'simulador' && <Simulador dados={dados} />}
    </>
  );
}
