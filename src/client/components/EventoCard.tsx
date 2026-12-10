import type { MouseEvent as ReactMouseEvent } from 'react';
import type { CategoriaEvento, EventoItem } from '../../shared/types';
import { FotoGaleria } from './FotoGaleria';

interface EventoCardProps {
  evento: EventoItem;
  usuarioAtualId?: string;
  isUpdatingRsvp: boolean;
  onToggleRsvp: (eventoId: string) => void;
  /** Layout condensado para o modo inline sem rolagem interna. */
  compact?: boolean;
  onRequestExpand?: (event: ReactMouseEvent<HTMLButtonElement>) => void;
}

const CATEGORIA_EVENTO_ESTILO: Record<CategoriaEvento, { badge: string; icone: string }> = {
  'Festa Típica': {
    badge: 'bg-rose-50 text-rose-800 ring-rose-200',
    icone: '🎉',
  },
  Festival: {
    badge: 'bg-purple-50 text-purple-800 ring-purple-200',
    icone: '🎶',
  },
  Feira: {
    badge: 'bg-amber-50 text-amber-900 ring-amber-200',
    icone: '🧺',
  },
  Show: {
    badge: 'bg-indigo-50 text-indigo-800 ring-indigo-200',
    icone: '🎤',
  },
  Encontro: {
    badge: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
    icone: '🤝',
  },
  Outro: {
    badge: 'bg-stone-100 text-stone-700 ring-stone-200',
    icone: '📌',
  },
};

function parseIsoSeguro(iso: string): { date: Date; isDateOnly: boolean } | null {
  const dateOnlyMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (dateOnlyMatch) {
    const [, ano, mes, dia] = dateOnlyMatch;
    return {
      date: new Date(Date.UTC(Number(ano), Number(mes) - 1, Number(dia))),
      isDateOnly: true,
    };
  }

  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }
  return { date: parsed, isDateOnly: false };
}

function extrairBlocoData(iso: string): { dia: string; mes: string; completo: string } {
  const parsed = parseIsoSeguro(iso);
  if (!parsed) {
    return { dia: '--', mes: 'DATA', completo: iso };
  }

  const tz = parsed.isDateOnly ? 'UTC' : undefined;
  const dia = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', timeZone: tz }).format(
    parsed.date
  );
  const mes = new Intl.DateTimeFormat('pt-BR', { month: 'short', timeZone: tz })
    .format(parsed.date)
    .replace('.', '')
    .toUpperCase();
  const completo = new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: tz,
  }).format(parsed.date);

  return { dia, mes, completo };
}

function formatarPeriodo(dataInicio: string, dataFim?: string): string {
  const inicio = extrairBlocoData(dataInicio);
  if (!dataFim || dataFim === dataInicio) {
    return inicio.completo;
  }
  const fim = extrairBlocoData(dataFim);
  return `${inicio.completo} até ${fim.completo}`;
}

export function EventoCard({
  evento,
  usuarioAtualId,
  isUpdatingRsvp,
  onToggleRsvp,
  compact = false,
  onRequestExpand,
}: EventoCardProps) {
  const confirmado = Boolean(
    usuarioAtualId && evento.usuariosConfirmados.includes(usuarioAtualId)
  );
  const estilo = CATEGORIA_EVENTO_ESTILO[evento.categoria] ?? CATEGORIA_EVENTO_ESTILO.Outro;
  const blocoData = extrairBlocoData(evento.dataInicio);
  const periodoTexto = formatarPeriodo(evento.dataInicio, evento.dataFim);

  return (
    <article
      className={`flex min-w-0 flex-col rounded-xl border border-stone-200 bg-white shadow-sm transition-colors hover:border-stone-300 ${
        compact ? 'gap-2 p-3' : 'gap-2.5 p-3.5 sm:gap-3 sm:p-4'
      }`}
    >
      <div className="flex items-start gap-2.5 sm:gap-3">
        {/* Bloco de data em destaque */}
        <time
          dateTime={evento.dataInicio}
          className="flex w-12 shrink-0 flex-col items-center justify-center rounded-xl border border-orange-200 bg-orange-50 py-1.5 text-center sm:w-14 sm:py-2"
        >
          <span className="text-[10px] font-bold tracking-wider text-orange-700 sm:text-[11px]">
            {blocoData.mes}
          </span>
          <span className="text-lg font-extrabold leading-tight text-orange-950 tabular-nums sm:text-xl">
            {blocoData.dia}
          </span>
        </time>

        {/* Informações principais */}
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-1.5 text-xs font-medium">
            <span className="inline-flex max-w-full items-center gap-1 rounded-full bg-stone-100 px-2 py-0.5 text-stone-700 sm:px-2.5">
              <span aria-hidden="true" className="shrink-0">
                📍
              </span>
              <span className="truncate">{evento.cidadeRegiao}</span>
            </span>
            <span
              className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 ring-1 ring-inset sm:px-2.5 ${estilo.badge}`}
            >
              <span aria-hidden="true">{estilo.icone}</span>
              {evento.categoria}
            </span>
          </div>

          <h2
            className={`break-words text-sm font-semibold leading-snug text-stone-900 sm:text-base ${
              compact ? 'line-clamp-1' : ''
            }`}
          >
            {evento.nome}
          </h2>

          <p className="text-xs font-medium text-stone-500">
            <span aria-hidden="true">🗓️ </span>
            {periodoTexto}
          </p>
        </div>
      </div>

      {/* Fotos anexadas (até 3) */}
      <FotoGaleria
        fotos={evento.fotos}
        titulo={evento.nome}
        compact={compact}
        onRequestExpand={onRequestExpand}
      />

      {/* Descrição e link externo opcional */}
      <div className="min-w-0 space-y-1.5">
        <p
          className={`break-words text-xs leading-relaxed text-stone-600 sm:text-sm ${
            compact ? 'line-clamp-2' : ''
          }`}
        >
          {evento.descricaoCurta}
        </p>

        {evento.linkExterno && (
          <a
            href={evento.linkExterno}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-xs font-semibold text-orange-700 underline decoration-orange-300 underline-offset-2 hover:text-orange-800 focus-visible:rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600"
          >
            Mais informações / Programação
            <span aria-hidden="true">↗</span>
          </a>
        )}
      </div>

      {/* Rodapé: autor e botão "Eu vou" */}
      <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-stone-100 pt-2.5">
        <span className="text-xs text-stone-500">
          Enviado por <span className="font-medium text-stone-700">u/{evento.autor}</span>
        </span>

        <button
          type="button"
          onClick={() => onToggleRsvp(evento.id)}
          disabled={isUpdatingRsvp}
          aria-pressed={confirmado}
          aria-busy={isUpdatingRsvp}
          className={`inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 disabled:cursor-wait disabled:opacity-70 sm:text-sm ${
            confirmado
              ? 'bg-emerald-600 text-white hover:bg-emerald-700'
              : 'border border-stone-300 bg-stone-50 text-stone-800 hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-800'
          }`}
        >
          {isUpdatingRsvp ? (
            <span
              className="inline-block size-3.5 animate-spin rounded-full border-2 border-current border-t-transparent"
              aria-hidden="true"
            />
          ) : (
            <span aria-hidden="true">🎟️</span>
          )}
          <span>Eu vou</span>
          <span
            className={`rounded-full px-1.5 py-0.5 text-xs tabular-nums ${
              confirmado ? 'bg-white/20 text-white' : 'bg-stone-200/80 text-stone-700'
            }`}
          >
            {evento.confirmados}
          </span>
        </button>
      </div>
    </article>
  );
}
