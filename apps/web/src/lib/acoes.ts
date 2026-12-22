import { toast } from 'sonner';
import { api, recarregar } from './api.ts';

/** Executa uma gravação, recarrega a tela e mostra o erro (ou o aviso de sucesso) num toast. */
export async function agir<T>(fn: () => Promise<T>, ok?: string): Promise<T | undefined> {
  try {
    const r = await fn();
    await recarregar();
    if (ok) toast.success(ok);
    return r;
  } catch (e) {
    toast.error(e instanceof Error ? e.message : 'Algo deu errado.');
    return undefined;
  }
}

export type AbrirCom = 'pasta' | 'bambu' | 'freecad' | 'padrao';

export async function abrir(caminho: string, com: AbrirCom) {
  try {
    await api.post('/api/abrir', { caminho, com });
  } catch (e) {
    toast.error(e instanceof Error ? e.message : 'Não consegui abrir.');
  }
}
