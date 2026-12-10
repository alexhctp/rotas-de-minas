import type { MouseEvent as ReactMouseEvent } from 'react';
import type { CategoriaRoteiro, RoteiroItem } from '../../shared/types';
import { FotoGaleria } from './FotoGaleria';

interface RoteiroCardProps {
  roteiro: RoteiroItem;
  usuarioAtualId?: string;
  isVoting: boolean;
  onVote: (roteiroId: string) => void;
  /** Layout condensado para o modo inline sem rolagem interna. */
  compact?: boolean;
  onRequestExpand?: (event: ReactMouseEvent<HTMLButtonElement>) => void;
}

const CATEGORIA_ESTILO: Record<CategoriaRoteiro, { badge: string; icone: string }> = {
  Trilha: {
    badge: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
    icone: '🥾',
  },
  Cachoeira: {
    badge: 'bg-sky-50 text-sky-800 ring-sky-200',
    icone: '💧',
  },
  Gastronomia: {
    badge: 'bg-orange-50 text-orange-800 ring-orange-200',
    icone: '🧀',
  },
  Cultura: {
    badge: 'bg-violet-50 text-violet-800 ring-violet-200',
    icone: '🏛️',
  },
  Mirante: {
    badge: 'bg-teal-50 text-teal-800 ring-teal-200',
    icone: '⛰️',
  },
  Outro: {
    badge: 'bg-stone-100 text-stone-700 ring-stone-200',
    icone: '✨',
  },
};

export function RoteiroCard({
  roteiro,
  usuarioAtualId,
  isVoting,
  onVote,
  compact = false,
  onRequestExpand,
}: RoteiroCardProps) {
  const jaVotou = Boolean(
    usuarioAtualId && roteiro.usuariosQueVotaram.includes(usuarioAtualId)
  );
  const estilo = CATEGORIA_ESTILO[roteiro.categoria] ?? CATEGORIA_ESTILO.Outro;

  return (
    <article
      className={`flex min-w-0 flex-col rounded-xl border border-stone-200 bg-white shadow-sm transition-colors hover:border-stone-300 ${
        compact ? 'gap-2 p-3' : 'gap-2.5 p-3.5 sm:gap-3 sm:p-4'
      }`}
    >
      {/* Linha superior: badges de cidade e categoria */}
      <div className="flex flex-wrap items-center gap-1.5 text-xs font-medium">
        <span className="inline-flex max-w-full items-center gap-1 rounded-full bg-stone-100 px-2.5 py-0.5 text-stone-700">
          <span aria-hidden="true" className="shrink-0">
            📍
          </span>
          <span className="truncate">{roteiro.cidadeRegiao}</span>
        </span>
        <span
          className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 ring-1 ring-inset ${estilo.badge}`}
        >
          <span aria-hidden="true">{estilo.icone}</span>
          {roteiro.categoria}
        </span>
      </div>

      {/* Título e descrição */}
      <div className="min-w-0 space-y-1">
        <h2
          className={`break-words text-sm font-semibold leading-snug text-stone-900 sm:text-base ${
            compact ? 'line-clamp-1' : ''
          }`}
        >
          {roteiro.titulo}
        </h2>
        <p
          className={`break-words text-xs leading-relaxed text-stone-600 sm:text-sm ${
            compact ? 'line-clamp-2' : ''
          }`}
        >
          {roteiro.descricaoCurta}
        </p>
      </div>

      {/* Fotos anexadas (até 3) */}
      <FotoGaleria
        fotos={roteiro.fotos}
        titulo={roteiro.titulo}
        compact={compact}
        onRequestExpand={onRequestExpand}
      />

      {/* Destaque visual: Dica de Ouro */}
      <div className="rounded-lg border border-amber-200 bg-amber-50/80 px-2.5 py-2 sm:px-3 sm:py-2.5">
        <p
          className={`flex items-start gap-2 break-words text-xs leading-relaxed text-amber-950 sm:text-sm ${
            compact ? 'line-clamp-2' : ''
          }`}
        >
          <span className="mt-0.5 shrink-0 text-sm" aria-hidden="true">
            💡
          </span>
          <span>
            <strong className="font-semibold text-amber-900">Dica de Ouro: </strong>
            {roteiro.dicaDeOuro}
          </span>
        </p>
      </div>

      {/* Rodapé: autor e botão "Recomendo" */}
      <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-stone-100 pt-2.5">
        <span className="text-xs text-stone-500">
          Sugerido por <span className="font-medium text-stone-700">u/{roteiro.autor}</span>
        </span>

        <button
          type="button"
          onClick={() => onVote(roteiro.id)}
          disabled={isVoting}
          aria-pressed={jaVotou}
          aria-busy={isVoting}
          className={`inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600 disabled:cursor-wait disabled:opacity-70 sm:text-sm ${
            jaVotou
              ? 'bg-orange-600 text-white hover:bg-orange-700'
              : 'border border-stone-300 bg-stone-50 text-stone-800 hover:border-orange-300 hover:bg-orange-50 hover:text-orange-800'
          }`}
        >
          {isVoting ? (
            <span
              className="inline-block size-3.5 animate-spin rounded-full border-2 border-current border-t-transparent"
              aria-hidden="true"
            />
          ) : (
            <span aria-hidden="true">👍</span>
          )}
          <span>Recomendo</span>
          <span
            className={`rounded-full px-1.5 py-0.5 text-xs tabular-nums ${
              jaVotou ? 'bg-white/20 text-white' : 'bg-stone-200/80 text-stone-700'
            }`}
          >
            {roteiro.votos}
          </span>
        </button>
      </div>
    </article>
  );
}
