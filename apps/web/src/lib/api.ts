import { QueryClient } from '@tanstack/react-query';

export const consultas = new QueryClient({
  defaultOptions: { queries: { staleTime: 2000, refetchOnWindowFocus: true, retry: 1 } },
});

export class ErroApi extends Error {
  status: number;
  constructor(mensagem: string, status: number) {
    super(mensagem);
    this.status = status;
  }
}

async function pedir<T>(metodo: string, url: string, corpo?: unknown, tipo?: string): Promise<T> {
  const binario = corpo instanceof Blob || corpo instanceof ArrayBuffer;
  let r: Response;
  try {
    r = await fetch(url, {
      method: metodo,
      headers:
        corpo === undefined
          ? undefined
          : { 'content-type': tipo ?? (binario ? 'application/octet-stream' : 'application/json') },
      body: corpo === undefined ? undefined : binario ? (corpo as Blob) : JSON.stringify(corpo),
    });
  } catch {
    throw new ErroApi('O MyLayer Studio não respondeu. Confira se a janela do servidor continua aberta.', 0);
  }
  const texto = await r.text();
  let dados: unknown = null;
  try {
    dados = texto ? JSON.parse(texto) : null;
  } catch {
    dados = null;
  }
  if (!r.ok) throw new ErroApi((dados as { erro?: string } | null)?.erro ?? `Erro ${r.status}`, r.status);
  return dados as T;
}

export const api = {
  get: <T>(url: string) => pedir<T>('GET', url),
  post: <T>(url: string, corpo: unknown = {}) => pedir<T>('POST', url, corpo),
  put: <T>(url: string, corpo: unknown = {}, tipo?: string) => pedir<T>('PUT', url, corpo, tipo),
  del: <T>(url: string) => pedir<T>('DELETE', url),
};

export const q = (caminho: string) => encodeURIComponent(caminho);
export const urlArquivo = (caminho: string) => `/api/arquivo?caminho=${q(caminho)}`;
export const urlMiniatura = (caminho: string) => `/api/miniatura?caminho=${q(caminho)}`;

/** Depois de qualquer gravação, tudo que está na tela é recarregado. */
export const recarregar = () => consultas.invalidateQueries();
