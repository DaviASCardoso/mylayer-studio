import { ChevronDown, FolderOpen, X } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import type { CampoMacro, DescricaoMacro } from '@mylayer/core';
import { api } from '../lib/api.ts';
import { paraNumero } from '../lib/formato.ts';
import { AreaTexto, Botao, Campo, cx, Entrada, Interruptor, Selecao } from './ui.tsx';

export type Valores = Record<string, unknown>;

/**
 * Campo de arquivo (logo SVG, STL base, fonte): o caminho continua sendo texto para a macro,
 * mas dá para procurar no PC. A janela é a do Windows, aberta pelo servidor, que devolve o caminho completo.
 */
function CampoArquivo({ c, valor, aoMudar, desligado }: { c: CampoMacro; valor: string; aoMudar: (v: unknown) => void; desligado: boolean }) {
  const [procurando, setProcurando] = useState(false);
  async function procurar() {
    setProcurando(true);
    try {
      const r = await api.post<{ caminho: string }>('/api/escolher-arquivo', { titulo: c.rotulo, filtro: c.filtro, inicial: valor });
      if (r.caminho) aoMudar(r.caminho);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Não consegui abrir a janela de arquivos.');
    } finally {
      setProcurando(false);
    }
  }
  return (
    <div className="flex items-center gap-2">
      <Entrada
        disabled={desligado}
        value={valor}
        onChange={(e) => aoMudar(e.target.value.replace(/^"(.*)"$/, '$1'))}
        placeholder="Vazio = o padrão da macro"
        spellCheck={false}
        title={valor || undefined}
      />
      {valor && !desligado && (
        <Botao variante="fantasma" tamanho="p" icone={<X size={16} />} aria-label="Limpar arquivo" title="Limpar" onClick={() => aoMudar('')} />
      )}
      <Botao tamanho="p" className="shrink-0" icone={<FolderOpen size={15} />} onClick={procurar} disabled={desligado || procurando}>
        {procurando ? 'Escolha na janela…' : 'Procurar…'}
      </Botao>
    </div>
  );
}

function Editor({ c, valor, aoMudar, desligado }: { c: CampoMacro; valor: unknown; aoMudar: (v: unknown) => void; desligado: boolean }) {
  if (c.tipo === 'bool') return <Interruptor ligado={Boolean(valor)} aoMudar={aoMudar} disabled={desligado} />;
  if (c.tipo === 'escolha') {
    const opcoes = c.opcoes ?? [];
    const atual = String(valor ?? '');
    return (
      <Selecao value={atual} onChange={(e) => aoMudar(e.target.value)} disabled={desligado}>
        {!opcoes.includes(atual) && <option value={atual}>{atual || '—'}</option>}
        {opcoes.map((o) => (
          <option key={o} value={o}>
            {c.rotulos?.[o] ?? o}
          </option>
        ))}
      </Selecao>
    );
  }
  if (c.tipo === 'numero') {
    return (
      <Entrada
        key={`${c.nome}:${String(valor)}`}
        inputMode="decimal"
        disabled={desligado}
        defaultValue={valor == null ? '' : String(valor).replace('.', ',')}
        placeholder={c.opcional ? 'automático' : undefined}
        onBlur={(e) => {
          const t = e.target.value.trim();
          if (!t) return aoMudar(c.opcional ? null : valor);
          const n = paraNumero(t);
          aoMudar(c.inteiro ? Math.round(n) : n);
        }}
      />
    );
  }
  if (c.tipo === 'arquivo') return <CampoArquivo c={c} valor={String(valor ?? '')} aoMudar={aoMudar} desligado={desligado} />;
  if (c.multilinha) {
    return <AreaTexto rows={4} disabled={desligado} value={String(valor ?? '')} onChange={(e) => aoMudar(e.target.value)} />;
  }
  return <Entrada disabled={desligado} value={String(valor ?? '')} onChange={(e) => aoMudar(e.target.value)} spellCheck={false} />;
}

/**
 * Formulário montado a partir dos campos que a macro declara.
 * `rapidos` são os campos do dia a dia; o resto fica recolhido em "Mais ajustes".
 */
export function FormMacro({
  descricao,
  base,
  valores,
  aoMudar,
  rapidos,
  ocultar = [],
}: {
  descricao: DescricaoMacro;
  /** Valores do produto, que valem quando o campo não foi mexido. */
  base: Valores;
  valores: Valores;
  aoMudar: (v: Valores) => void;
  rapidos: string[];
  ocultar?: string[];
}) {
  const [aberto, setAberto] = useState(false);
  const valorDe = (c: CampoMacro) => (c.nome in valores ? valores[c.nome] : c.nome in base ? base[c.nome] : c.padrao);
  const campos = descricao.campos.filter((c) => !ocultar.includes(c.nome));
  const doDia = campos.filter((c) => rapidos.includes(c.nome));
  const resto = campos.filter((c) => !rapidos.includes(c.nome));
  const grupos = [...new Set(resto.map((c) => c.grupo))];

  const linha = (c: CampoMacro) => {
    const dep = c.depende ? campos.find((x) => x.nome === c.depende) : undefined;
    const desligado = dep ? !valorDe(dep) : false;
    const mexido = c.nome in valores && valores[c.nome] !== (c.nome in base ? base[c.nome] : c.padrao);
    return (
      <Campo
        key={c.nome}
        rotulo={c.rotulo}
        dica={c.dica || undefined}
        className={cx((c.multilinha || c.tipo === 'arquivo') && 'sm:col-span-2', desligado && 'opacity-50', mexido && '[&>span:first-child]:text-acao')}
      >
        <Editor c={c} valor={valorDe(c)} desligado={desligado} aoMudar={(v) => aoMudar({ ...valores, [c.nome]: v })} />
      </Campo>
    );
  };

  return (
    <div className="flex flex-col gap-4">
      {doDia.length > 0 && <div className="grid gap-4 sm:grid-cols-2">{doDia.map(linha)}</div>}
      {resto.length > 0 && (
        <div>
          <button
            type="button"
            onClick={() => setAberto((v) => !v)}
            aria-expanded={aberto}
            className="flex items-center gap-1.5 text-sm font-semibold text-acao"
          >
            <ChevronDown size={16} className={cx('transition-transform', aberto && 'rotate-180')} />
            {doDia.length ? `Mais ajustes (${resto.length})` : `Ajustes (${resto.length})`}
          </button>
          {aberto && (
            <div className="mt-3 flex flex-col gap-5">
              {grupos.map((g) => (
                <fieldset key={g}>
                  <legend className="legenda mb-2 text-suave">{g}</legend>
                  <div className="grid gap-4 sm:grid-cols-2">{resto.filter((c) => c.grupo === g).map(linha)}</div>
                </fieldset>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
