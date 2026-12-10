import { useEffect, useId, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react';

interface FotoGaleriaProps {
  fotos?: string[];
  titulo: string;
  /** Quando `true` (modo inline), reduz altura das miniaturas e redireciona clique para Expanded Mode. */
  compact?: boolean;
  onRequestExpand?: (event: ReactMouseEvent<HTMLButtonElement>) => void;
}

export function FotoGaleria({
  fotos,
  titulo,
  compact = false,
  onRequestExpand,
}: FotoGaleriaProps) {
  const [indiceAtivo, setIndiceAtivo] = useState<number | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  const lista = fotos?.filter(Boolean).slice(0, 3) ?? [];

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (indiceAtivo !== null) {
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [indiceAtivo]);

  // Fallback de light-dismiss para navegadores sem suporte a closedby="any"
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || 'closedBy' in HTMLDialogElement.prototype) return;

    let pressedOutside = false;
    const isOutside = (e: PointerEvent) => {
      const rect = dialog.getBoundingClientRect();
      return (
        e.clientX < rect.left ||
        e.clientX > rect.right ||
        e.clientY < rect.top ||
        e.clientY > rect.bottom
      );
    };

    const onDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const onUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e)) {
        dialog.close();
      }
      pressedOutside = false;
    };

    dialog.addEventListener('pointerdown', onDown);
    dialog.addEventListener('pointerup', onUp);
    return () => {
      dialog.removeEventListener('pointerdown', onDown);
      dialog.removeEventListener('pointerup', onUp);
    };
  }, []);

  if (lista.length === 0) {
    return null;
  }

  const gridClass =
    lista.length === 1
      ? 'grid-cols-1'
      : lista.length === 2
        ? 'grid-cols-2'
        : 'grid-cols-3';

  const sizeClass = compact
    ? 'h-20 w-full'
    : lista.length === 1
      ? 'aspect-[16/10]'
      : 'aspect-[4/3]';

  function irAnterior() {
    setIndiceAtivo((prev) =>
      prev === null ? null : (prev - 1 + lista.length) % lista.length
    );
  }

  function irProxima() {
    setIndiceAtivo((prev) => (prev === null ? null : (prev + 1) % lista.length));
  }

  return (
    <>
      <div className={`grid gap-1.5 ${gridClass}`}>
        {lista.map((url, idx) => (
          <button
            key={`${url}-${idx}`}
            type="button"
            onClick={(event) => {
              if (compact && onRequestExpand) {
                onRequestExpand(event);
                return;
              }
              setIndiceAtivo(idx);
            }}
            aria-label={
              compact
                ? `Abrir em tela cheia para ver foto ${idx + 1} de ${titulo}`
                : `Ampliar foto ${idx + 1} de ${lista.length} de ${titulo}`
            }
            className={`group relative overflow-hidden rounded-lg border border-stone-200 bg-stone-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600 cursor-zoom-in ${sizeClass}`}
          >
            <img
              src={url}
              alt={`Foto ${idx + 1} de ${titulo}`}
              loading="lazy"
              decoding="async"
              className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
            />
          </button>
        ))}
      </div>

      {/* Lightbox nativo com <dialog> (montado apenas no Expanded Mode) */}
      {!compact && (
        <dialog
          ref={dialogRef}
          aria-labelledby={titleId}
          {...({ closedby: 'any' } as Record<string, string>)}
          onClose={() => {
            if (dialogRef.current) {
              dialogRef.current.returnValue = '';
            }
            setIndiceAtivo(null);
          }}
          onKeyDown={(e) => {
            if (lista.length <= 1) return;
            if (e.key === 'ArrowLeft') {
              e.preventDefault();
              irAnterior();
            } else if (e.key === 'ArrowRight') {
              e.preventDefault();
              irProxima();
            }
          }}
          className="m-auto max-h-[90dvh] w-[min(96vw,44rem)] flex-col overflow-hidden rounded-2xl border border-stone-700 bg-stone-950 p-0 text-white shadow-2xl open:flex [&:modal]:overscroll-contain backdrop:overflow-hidden backdrop:bg-black/80 backdrop:overscroll-contain"
        >
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-stone-800 px-3.5 py-2.5">
            <h1 id={titleId} className="truncate text-xs font-semibold text-stone-100 sm:text-sm">
              {titulo}
              {indiceAtivo !== null && lista.length > 1
                ? ` (${indiceAtivo + 1}/${lista.length})`
                : ''}
            </h1>
            <button
              type="button"
              onClick={() => setIndiceAtivo(null)}
              aria-label="Fechar visualização da foto"
              className="inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-lg text-stone-300 hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500"
            >
              <span aria-hidden="true">✕</span>
            </button>
          </div>

          <div className="relative flex min-h-0 flex-1 items-center justify-center bg-black p-2">
            {indiceAtivo !== null && (
              <img
                src={lista[indiceAtivo]}
                alt={`Foto ${indiceAtivo + 1} de ${titulo}`}
                className="max-h-[72dvh] w-auto max-w-full rounded-lg object-contain"
              />
            )}

            {lista.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={irAnterior}
                  aria-label="Foto anterior"
                  className="absolute left-2 top-1/2 inline-flex size-10 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full bg-black/65 text-lg text-white hover:bg-black/85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500"
                >
                  ‹
                </button>
                <button
                  type="button"
                  onClick={irProxima}
                  aria-label="Próxima foto"
                  className="absolute right-2 top-1/2 inline-flex size-10 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full bg-black/65 text-lg text-white hover:bg-black/85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500"
                >
                  ›
                </button>
              </>
            )}
          </div>
        </dialog>
      )}
    </>
  );
}
