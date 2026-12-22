import { useQuery } from '@tanstack/react-query';
import type { PerfilFatia } from '@mylayer/core';
import { api } from '../lib/api.ts';
import { numero } from '../lib/formato.ts';
import { Campo, Selecao } from './ui.tsx';

export interface Perfis {
  ok: boolean;
  erro?: string;
  maquina: string;
  processos: { nome: string; seu: boolean; camada: number }[];
  filamentos: { nome: string; seu: boolean }[];
  automatico: PerfilFatia;
}

/** Perfis do Bambu Studio que servem para a impressora (os seus primeiro). */
export function usePerfisFatia() {
  return useQuery({ queryKey: ['perfis-fatia'], queryFn: () => api.get<Perfis>('/api/fatiador/perfis'), staleTime: 60_000 });
}

function Opcoes<T extends { nome: string; seu: boolean }>({ lista, rotulo }: { lista: T[]; rotulo: (x: T) => string }) {
  const seus = lista.filter((x) => x.seu);
  const sistema = lista.filter((x) => !x.seu);
  return (
    <>
      {seus.length > 0 && (
        <optgroup label="Seus perfis">
          {seus.map((x) => (
            <option key={x.nome} value={x.nome}>
              {rotulo(x)}
            </option>
          ))}
        </optgroup>
      )}
      <optgroup label="Do Bambu Studio">
        {sistema.map((x) => (
          <option key={x.nome} value={x.nome}>
            {rotulo(x)}
          </option>
        ))}
      </optgroup>
    </>
  );
}

const comCamada = (p: { nome: string; camada: number }) => (p.camada ? `${p.nome} · ${numero(p.camada)} mm` : p.nome);

/**
 * Processo e filamento para fatiar. Vazio = herda (`herdado` diz o que vale nesse caso).
 * Um perfil salvo que sumiu do Bambu Studio continua na lista, marcado.
 */
export function SeletorPerfis({
  valor,
  aoMudar,
  herdado,
  nomeHerdado,
  perfis,
}: {
  valor: Partial<PerfilFatia>;
  aoMudar: (v: Partial<PerfilFatia>) => void;
  herdado: PerfilFatia;
  /** "Automático" nos Ajustes, "Igual aos Ajustes" no produto. */
  nomeHerdado: string;
  perfis: Perfis;
}) {
  const sumiu = (nome: string | undefined, lista: { nome: string }[]) => Boolean(nome) && !lista.some((x) => x.nome === nome);
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Campo rotulo="Processo" dica="Altura de camada, paredes, preenchimento.">
        <Selecao value={valor.processo ?? ''} onChange={(e) => aoMudar({ ...valor, processo: e.target.value })}>
          <option value="">
            {nomeHerdado}: {herdado.processo || '—'}
          </option>
          {sumiu(valor.processo, perfis.processos) && <option value={valor.processo}>{valor.processo} (não está mais no Bambu)</option>}
          <Opcoes lista={perfis.processos} rotulo={comCamada} />
        </Selecao>
      </Campo>
      <Campo rotulo="Filamento" dica="Densidade e temperatura: mudam os gramas.">
        <Selecao value={valor.filamento ?? ''} onChange={(e) => aoMudar({ ...valor, filamento: e.target.value })}>
          <option value="">
            {nomeHerdado}: {herdado.filamento || '—'}
          </option>
          {sumiu(valor.filamento, perfis.filamentos) && <option value={valor.filamento}>{valor.filamento} (não está mais no Bambu)</option>}
          <Opcoes lista={perfis.filamentos} rotulo={(f) => f.nome} />
        </Selecao>
      </Campo>
    </div>
  );
}
