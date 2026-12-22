import { Dialog } from 'radix-ui';
import clsx from 'clsx';
import { X } from 'lucide-react';
import {
  forwardRef,
  useId,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';

export const cx = clsx;

// ------------------------------------------------------------------ botão

type Variante = 'primario' | 'secundario' | 'fantasma' | 'alerta';

interface BotaoProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variante?: Variante;
  tamanho?: 'p' | 'm';
  icone?: ReactNode;
}

const VARIANTES: Record<Variante, string> = {
  primario: 'bg-acao text-sobre-acao hover:brightness-110',
  secundario: 'bg-papel text-tinta ring-1 ring-inset ring-linha hover:bg-realce',
  fantasma: 'text-tinta hover:bg-realce',
  alerta: 'bg-coral text-white font-bold hover:brightness-105',
};

export const Botao = forwardRef<HTMLButtonElement, BotaoProps>(function Botao(
  { variante = 'secundario', tamanho = 'm', icone, className, children, type = 'button', ...resto },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      className={cx(
        'inline-flex shrink-0 items-center justify-center gap-2 rounded-full font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 [&>svg]:shrink-0',
        tamanho === 'm' ? 'h-10 text-[0.95rem]' : 'h-8 text-sm',
        children ? (tamanho === 'm' ? 'px-4' : 'px-3') : tamanho === 'm' ? 'w-10' : 'w-8',
        VARIANTES[variante],
        className,
      )}
      {...resto}
    >
      {icone}
      {children}
    </button>
  );
});

// ------------------------------------------------------------------ campos

const BASE_CAMPO =
  'w-full rounded-p bg-papel px-3 text-tinta ring-1 ring-inset ring-linha placeholder:text-suave/70 transition focus:outline-none focus:ring-2 focus:ring-acao disabled:opacity-60';

export const Entrada = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Entrada(
  { className, ...resto },
  ref,
) {
  return <input ref={ref} className={cx(BASE_CAMPO, 'h-10', className)} {...resto} />;
});

export const AreaTexto = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(
  function AreaTexto({ className, rows = 4, ...resto }, ref) {
    return <textarea ref={ref} rows={rows} className={cx(BASE_CAMPO, 'py-2 leading-relaxed', className)} {...resto} />;
  },
);

export const Selecao = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(function Selecao(
  { className, children, ...resto },
  ref,
) {
  return (
    <select ref={ref} className={cx(BASE_CAMPO, 'h-10 pr-8', className)} {...resto}>
      {children}
    </select>
  );
});

export function Campo({
  rotulo,
  dica,
  children,
  className,
}: {
  rotulo: string;
  dica?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label className={cx('flex flex-col gap-1.5', className)}>
      <span className="text-sm font-semibold">{rotulo}</span>
      {children}
      {dica && <span className="text-xs text-suave">{dica}</span>}
    </label>
  );
}

export function Interruptor({
  ligado,
  aoMudar,
  rotulo,
  descricao,
  disabled,
}: {
  ligado: boolean;
  aoMudar: (v: boolean) => void;
  rotulo?: string;
  /** Nome para leitor de tela, quando não há rótulo visível. */
  descricao?: string;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <span className="inline-flex items-center gap-2">
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={ligado}
        aria-label={rotulo ? undefined : descricao}
        title={rotulo ? undefined : descricao}
        disabled={disabled}
        onClick={() => aoMudar(!ligado)}
        className={cx(
          'relative h-6 w-11 shrink-0 rounded-full transition disabled:opacity-50',
          ligado ? 'bg-acao' : 'bg-linha',
        )}
      >
        <span
          className={cx(
            'absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white transition-transform',
            ligado && 'translate-x-5',
          )}
        />
      </button>
      {rotulo && (
        <label htmlFor={id} className="text-sm font-semibold">
          {rotulo}
        </label>
      )}
    </span>
  );
}

// ------------------------------------------------------------------ superfícies

export function Cartao({ className, children, ...resto }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cx('rounded-m bg-papel p-5', className)} {...resto}>
      {children}
    </div>
  );
}

type Tom = 'neutro' | 'turquesa' | 'coral' | 'azul' | 'roxo' | 'contorno';

const TONS: Record<Tom, string> = {
  neutro: 'bg-realce text-tinta',
  turquesa: 'bg-turquesa text-roxo font-bold',
  coral: 'bg-coral text-white font-bold',
  azul: 'bg-azul text-cinza',
  roxo: 'bg-roxo text-cinza',
  contorno: 'ring-1 ring-inset ring-linha text-suave',
};

export function Selo({ tom = 'neutro', children, className }: { tom?: Tom; children: ReactNode; className?: string }) {
  return (
    <span
      className={cx(
        'inline-flex h-6 items-center gap-1 rounded-full px-2.5 text-xs font-semibold whitespace-nowrap',
        TONS[tom],
        className,
      )}
    >
      {children}
    </span>
  );
}

export function Amostra({ cor, tamanho = 16, className }: { cor?: string | null; tamanho?: number; className?: string }) {
  return (
    <span
      className={cx('inline-block shrink-0 rounded-full ring-1 ring-black/10', className)}
      style={{ width: tamanho, height: tamanho, background: cor || 'var(--linha)' }}
    />
  );
}

// ------------------------------------------------------------------ cabeçalho

export function Cabecalho({
  legenda,
  titulo,
  resumo,
  acoes,
}: {
  legenda?: ReactNode;
  titulo: ReactNode;
  resumo?: ReactNode;
  acoes?: ReactNode;
}) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {legenda && <div className="legenda mb-1 text-acao">{legenda}</div>}
        <h1 className="text-[2rem] leading-tight">{titulo}</h1>
        {resumo && <p className="mt-1 max-w-2xl text-suave">{resumo}</p>}
      </div>
      {acoes && <div className="flex flex-wrap items-center gap-2">{acoes}</div>}
    </header>
  );
}

// ------------------------------------------------------------------ grafismo das camadas

const CORES_CAMADAS = ['#F45B69', '#59C3C3', '#59C3C3', '#4062BB', '#4062BB', '#4062BB'];

/**
 * Pílulas empilhadas saindo da borda direita, como no manual da marca:
 * a de cima é mais curta e coral (a que está sendo impressa).
 */
export function Camadas({ quantas = 5, altura = 14, className }: { quantas?: 4 | 5 | 6; altura?: number; className?: string }) {
  return (
    <div className={cx('pointer-events-none flex flex-col items-end', className)} style={{ gap: altura * 0.36 }} aria-hidden>
      {CORES_CAMADAS.slice(0, quantas).map((cor, i) => (
        <span
          key={i}
          className="depositar rounded-l-full"
          style={{ height: altura, width: i === 0 ? '38%' : '100%', background: cor, animationDelay: `${(quantas - i) * 70}ms` }}
        />
      ))}
    </div>
  );
}

/**
 * Progresso como uma peça sendo impressa: cada etapa é uma camada.
 * Prontas em turquesa, a atual em coral, as que faltam em cinza. Empilha de baixo para cima.
 */
export function PilhaCamadas({
  total,
  feitas,
  largura = 44,
  maximo = 8,
  className,
}: {
  total: number;
  feitas: number;
  largura?: number;
  maximo?: number;
  className?: string;
}) {
  if (total <= 0) return null;
  const n = Math.min(total, maximo);
  const prontas = total === feitas ? n : Math.min(n - 1, Math.floor((feitas / total) * n));
  return (
    <div
      className={cx('flex flex-col-reverse gap-[3px]', className)}
      style={{ width: largura }}
      role="img"
      aria-label={`${feitas} de ${total} tarefas feitas`}
      title={`${feitas} de ${total} tarefas feitas`}
    >
      {Array.from({ length: n }, (_, i) => (
        <span
          key={i}
          className={cx('h-[5px] rounded-full', i < prontas ? 'bg-turquesa' : i === prontas ? 'bg-coral' : 'bg-linha')}
          style={{ width: i === prontas && feitas < total ? '55%' : '100%' }}
        />
      ))}
    </div>
  );
}

export function Vazio({ titulo, children, acao }: { titulo: string; children?: ReactNode; acao?: ReactNode }) {
  return (
    <div className="relative overflow-hidden rounded-g bg-papel py-12 pr-[34%] pl-8">
      <h2 className="text-xl">{titulo}</h2>
      {children && <p className="mt-2 max-w-md text-suave">{children}</p>}
      {acao && <div className="mt-5 flex flex-wrap gap-2">{acao}</div>}
      <Camadas className="absolute right-0 bottom-6 w-[28%]" altura={16} />
    </div>
  );
}

// ------------------------------------------------------------------ modal

export function Modal({
  aberto,
  aoFechar,
  titulo,
  descricao,
  children,
  rodape,
  largura = 'max-w-lg',
}: {
  aberto: boolean;
  aoFechar: () => void;
  titulo: string;
  descricao?: ReactNode;
  children: ReactNode;
  rodape?: ReactNode;
  largura?: string;
}) {
  return (
    <Dialog.Root open={aberto} onOpenChange={(v) => !v && aoFechar()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-[#1d193b]/55" />
        <Dialog.Content
          className={cx(
            'entrar fixed top-1/2 left-1/2 z-50 flex max-h-[90vh] w-[calc(100vw-2rem)] -translate-x-1/2 -translate-y-1/2 flex-col rounded-g bg-papel text-tinta',
            largura,
          )}
        >
          <div className="flex items-start justify-between gap-4 px-6 pt-6">
            <div>
              <Dialog.Title className="text-xl font-bold">{titulo}</Dialog.Title>
              {descricao ? (
                <Dialog.Description className="mt-1 text-sm text-suave">{descricao}</Dialog.Description>
              ) : (
                <Dialog.Description className="sr-only">{titulo}</Dialog.Description>
              )}
            </div>
            <Dialog.Close asChild>
              <Botao variante="fantasma" tamanho="p" aria-label="Fechar" icone={<X size={18} />} />
            </Dialog.Close>
          </div>
          <div className="rolagem min-h-0 flex-1 overflow-y-auto px-6 py-5">{children}</div>
          {rodape && <div className="flex flex-wrap justify-end gap-2 border-t border-linha px-6 py-4">{rodape}</div>}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

// ------------------------------------------------------------------ abas

export function Abas<T extends string>({
  abas,
  atual,
  aoMudar,
  className,
}: {
  abas: { id: T; nome: string; contagem?: number }[];
  atual: T;
  aoMudar: (id: T) => void;
  className?: string;
}) {
  return (
    <div role="tablist" className={cx('inline-flex flex-wrap gap-1 rounded-full bg-papel p-1', className)}>
      {abas.map((a) => (
        <button
          key={a.id}
          role="tab"
          type="button"
          aria-selected={a.id === atual}
          onClick={() => aoMudar(a.id)}
          className={cx(
            'inline-flex h-9 items-center gap-2 rounded-full px-4 text-sm font-semibold transition',
            a.id === atual ? 'bg-roxo text-cinza' : 'text-tinta hover:bg-realce',
          )}
        >
          {a.nome}
          {a.contagem != null && (
            <span className={cx('text-xs', a.id === atual ? 'text-cinza/80' : 'text-suave')}>{a.contagem}</span>
          )}
        </button>
      ))}
    </div>
  );
}

export function Linha({ rotulo, children }: { rotulo: ReactNode; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-1.5 text-sm">
      <span className="text-suave">{rotulo}</span>
      <span className="text-right font-semibold">{children}</span>
    </div>
  );
}
