import { Box } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api, urlMiniatura } from '../lib/api.ts';
import { cx } from './ui.tsx';

/** Miniaturas que este navegador já sabe que não existem no servidor (evita repetir o pedido). */
const geradas = new Map<string, string>();

/**
 * Miniatura de um 3MF ou STL. Usa a imagem que o Bambu Studio guarda no arquivo;
 * quando não existe (arquivos do FreeCAD), desenha a peça aqui e guarda para a próxima vez.
 */
export function Miniatura({
  caminho,
  marca,
  className,
  alt = '',
}: {
  caminho: string | null | undefined;
  /** Muda quando o arquivo muda (hash, data), para a imagem não ficar velha. */
  marca?: string | number;
  className?: string;
  alt?: string;
}) {
  const chave = `${caminho}|${marca ?? ''}`;
  const [src, setSrc] = useState<string | null>(null);
  const [falhou, setFalhou] = useState(false);

  useEffect(() => {
    setFalhou(false);
    setSrc(caminho ? (geradas.get(chave) ?? `${urlMiniatura(caminho)}&v=${encodeURIComponent(String(marca ?? ''))}`) : null);
  }, [chave, caminho, marca]);

  async function aoFalhar() {
    if (!caminho || geradas.has(chave)) return setFalhou(true);
    const { renderizavel, renderizarMiniatura } = await import('../lib/render3d.ts');
    if (!renderizavel(caminho)) return setFalhou(true);
    const blob = await renderizarMiniatura(caminho);
    if (!blob) return setFalhou(true);
    const url = URL.createObjectURL(blob);
    geradas.set(chave, url);
    setSrc(url);
    api.put(urlMiniatura(caminho), blob, 'image/png').catch(() => {});
  }

  return (
    <div className={cx('flex items-center justify-center overflow-hidden bg-[#d5eeee] escuro:bg-[#2b5560]', className)}>
      {src && !falhou ? (
        <img src={src} alt={alt} loading="lazy" onError={aoFalhar} className="h-full w-full object-contain p-[6%]" />
      ) : (
        <Box className="text-roxo/40 escuro:text-cinza/40" size={28} aria-hidden />
      )}
    </div>
  );
}
