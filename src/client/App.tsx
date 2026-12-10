import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent as ReactMouseEvent,
} from 'react';
import {
  exitExpandedMode,
  getWebViewMode,
  requestExpandedMode,
  type WebViewMode,
} from '@devvit/web/client';
import {
  CATEGORIAS_EVENTO,
  CATEGORIAS_ROTEIRO,
  type AppTab,
  type CriarEventoRequest,
  type CriarRoteiroRequest,
  type EventoItem,
  type RoteiroItem,
} from '../shared/types';
import {
  ApiClientError,
  confirmarEvento,
  criarEvento,
  criarRoteiro,
  fetchInitData,
  votarRoteiro,
} from './api';
import { EventoCard } from './components/EventoCard';
import { RoteiroCard } from './components/RoteiroCard';
import { SugerirModal } from './components/SugerirModal';

const PENDING_EXPANDED_ACTION_KEY = 'rotas_de_minas:pending_expanded_action';

interface PendingExpandedAction {
  tab?: AppTab;
  openModal?: boolean;
}

function normalizarTexto(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function lerModoWebViewSeguro(): WebViewMode {
  try {
    return getWebViewMode();
  } catch {
    return 'inline';
  }
}

function salvarAcaoPendente(acao: PendingExpandedAction): void {
  try {
    window.sessionStorage.setItem(PENDING_EXPANDED_ACTION_KEY, JSON.stringify(acao));
  } catch {
    // Ignora caso sessionStorage esteja indisponível no WebView
  }
}

function consumirAcaoPendente(): PendingExpandedAction | null {
  try {
    const raw = window.sessionStorage.getItem(PENDING_EXPANDED_ACTION_KEY);
    if (!raw) return null;
    window.sessionStorage.removeItem(PENDING_EXPANDED_ACTION_KEY);
    return JSON.parse(raw) as PendingExpandedAction;
  } catch {
    return null;
  }
}

function SkeletonCards({ count = 4 }: { count?: number }) {
  return (
    <div
      className={
        count === 1
          ? 'grid grid-cols-1'
          : 'grid grid-cols-1 gap-2.5 sm:grid-cols-2 sm:gap-3'
      }
      aria-busy="true"
      aria-label="Carregando itens"
    >
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="animate-pulse space-y-2.5 rounded-xl border border-stone-200 bg-white p-3.5 sm:p-4"
        >
          <div className="flex gap-2">
            <div className="h-5 w-24 rounded-full bg-stone-200" />
            <div className="h-5 w-20 rounded-full bg-stone-200" />
          </div>
          <div className="h-5 w-3/4 rounded bg-stone-200" />
          <div className="space-y-1.5">
            <div className="h-3.5 w-full rounded bg-stone-100" />
            <div className="h-3.5 w-5/6 rounded bg-stone-100" />
          </div>
          <div className="h-11 w-full rounded-lg bg-amber-50/70" />
          <div className="flex items-center justify-between pt-1.5">
            <div className="h-3.5 w-24 rounded bg-stone-100" />
            <div className="h-9 w-28 rounded-lg bg-stone-200" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function App() {
  const [abaAtiva, setAbaAtiva] = useState<AppTab>('roteiros');
  const [webViewMode, setWebViewMode] = useState<WebViewMode>(lerModoWebViewSeguro);
  const [username, setUsername] = useState<string | null>(null);
  const [usuarioAtualId, setUsuarioAtualId] = useState<string | undefined>(undefined);
  const [roteiros, setRoteiros] = useState<RoteiroItem[]>([]);
  const [eventos, setEventos] = useState<EventoItem[]>([]);

  // Navegação por botões no modo inline (evita qualquer rolagem interna / scroll trap)
  const [indiceInlineRoteiro, setIndiceInlineRoteiro] = useState(0);
  const [indiceInlineEvento, setIndiceInlineEvento] = useState(0);

  // Filtros (usados no Expanded Mode)
  const [categoriaFiltro, setCategoriaFiltro] = useState<string>('');
  const [buscaCidade, setBuscaCidade] = useState<string>('');

  // Estados de carregamento e feedback
  const [isLoading, setIsLoading] = useState(true);
  const [erroInicial, setErroInicial] = useState<string | null>(null);
  const [aviso, setAviso] = useState<{ tipo: 'sucesso' | 'erro'; texto: string } | null>(null);
  const [votandoIds, setVotandoIds] = useState<Record<string, boolean>>({});
  const [confirmandoIds, setConfirmandoIds] = useState<Record<string, boolean>>({});
  const [modalAberto, setModalAberto] = useState(false);

  const tabRoteirosRef = useRef<HTMLButtonElement>(null);
  const tabCalendarioRef = useRef<HTMLButtonElement>(null);
  const scrollContainerRef = useRef<HTMLElement>(null);
  const idPrefix = useId();

  const isExpanded = webViewMode === 'expanded';

  const carregarDados = useCallback(async (signal?: AbortSignal) => {
    setIsLoading(true);
    setErroInicial(null);
    try {
      const data = await fetchInitData(signal);
      setUsername(data.username);
      setUsuarioAtualId(data.usuarioAtualId);
      setRoteiros(data.roteiros);
      setEventos(data.eventos);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      const msg =
        err instanceof ApiClientError
          ? err.message
          : 'Não foi possível carregar o guia da comunidade.';
      setErroInicial(msg);
    } finally {
      if (!signal?.aborted) {
        setIsLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void carregarDados(controller.signal);
    return () => controller.abort();
  }, [carregarDados]);

  // Ao entrar no Expanded Mode, restaura aba ou abertura do modal "+ Sugerir" solicitados no modo inline
  useEffect(() => {
    if (!isExpanded) return;
    const pendente = consumirAcaoPendente();
    if (!pendente) return;
    if (pendente.tab === 'roteiros' || pendente.tab === 'calendario') {
      setAbaAtiva(pendente.tab);
    }
    if (pendente.openModal) {
      setModalAberto(true);
    }
  }, [isExpanded]);

  // Mantém o estado inline/tela cheia sincronizado ao retornar para o post
  useEffect(() => {
    const sincronizarModo = () => {
      const modoAtual = lerModoWebViewSeguro();
      setWebViewMode(modoAtual);
      if (modoAtual === 'inline') {
        setModalAberto(false);
      }
    };
    window.addEventListener('focus', sincronizarModo);
    window.addEventListener('resize', sincronizarModo);
    return () => {
      window.removeEventListener('focus', sincronizarModo);
      window.removeEventListener('resize', sincronizarModo);
    };
  }, []);

  // Limpa automaticamente avisos de feedback após 4 segundos
  useEffect(() => {
    if (!aviso) return;
    const timer = window.setTimeout(() => setAviso(null), 4000);
    return () => window.clearTimeout(timer);
  }, [aviso]);

  // Garante que os índices da paginação inline permaneçam válidos
  useEffect(() => {
    setIndiceInlineRoteiro((prev) =>
      roteiros.length === 0 ? 0 : Math.min(prev, roteiros.length - 1)
    );
  }, [roteiros.length]);

  useEffect(() => {
    setIndiceInlineEvento((prev) =>
      eventos.length === 0 ? 0 : Math.min(prev, eventos.length - 1)
    );
  }, [eventos.length]);

  function abrirModoExpandido(
    event: ReactMouseEvent<HTMLButtonElement>,
    acao?: PendingExpandedAction
  ) {
    salvarAcaoPendente({
      tab: acao?.tab ?? abaAtiva,
      openModal: Boolean(acao?.openModal),
    });

    try {
      requestExpandedMode(event.nativeEvent, 'expanded', {
        title: 'Rotas de Minas — Guia da Comunidade',
      });
      setWebViewMode('expanded');
    } catch {
      // Fallback apenas fora de iframe (ex: preview local no navegador)
      if (window.self === window.top) {
        setWebViewMode('expanded');
        if (acao?.openModal) {
          setModalAberto(true);
        }
        return;
      }
      setAviso({
        tipo: 'erro',
        texto: 'Não foi possível abrir o modo tela cheia neste ambiente.',
      });
    }
  }

  function sairModoExpandido(event: ReactMouseEvent<HTMLButtonElement>) {
    setModalAberto(false);
    try {
      exitExpandedMode(event.nativeEvent);
      setWebViewMode('inline');
    } catch {
      if (window.self === window.top) {
        setWebViewMode('inline');
        return;
      }
      setAviso({
        tipo: 'erro',
        texto: 'Não foi possível recolher o modo tela cheia.',
      });
    }
  }

  function handleBotaoSugerir(event: ReactMouseEvent<HTMLButtonElement>) {
    if (!isExpanded) {
      // Em modo inline, direciona ao Expanded Mode para evitar modal rolável no feed
      abrirModoExpandido(event, { tab: abaAtiva, openModal: true });
      return;
    }
    setModalAberto(true);
  }

  function trocarAba(novaAba: AppTab) {
    if (novaAba === abaAtiva) return;
    setAbaAtiva(novaAba);
    setCategoriaFiltro('');
    scrollContainerRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function handleTabKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      event.preventDefault();
      const proximaAba: AppTab = abaAtiva === 'roteiros' ? 'calendario' : 'roteiros';
      trocarAba(proximaAba);
      const nextRef = proximaAba === 'roteiros' ? tabRoteirosRef : tabCalendarioRef;
      nextRef.current?.focus();
    } else if (event.key === 'Home') {
      event.preventDefault();
      trocarAba('roteiros');
      tabRoteirosRef.current?.focus();
    } else if (event.key === 'End') {
      event.preventDefault();
      trocarAba('calendario');
      tabCalendarioRef.current?.focus();
    }
  }

  // Filtragem local reativa (Expanded Mode)
  const termoBuscaNormalizado = useMemo(() => normalizarTexto(buscaCidade), [buscaCidade]);

  const roteirosFiltrados = useMemo(() => {
    return roteiros.filter((item) => {
      if (categoriaFiltro && item.categoria !== categoriaFiltro) return false;
      if (
        termoBuscaNormalizado &&
        !normalizarTexto(item.cidadeRegiao).includes(termoBuscaNormalizado)
      ) {
        return false;
      }
      return true;
    });
  }, [roteiros, categoriaFiltro, termoBuscaNormalizado]);

  const eventosFiltrados = useMemo(() => {
    return eventos.filter((item) => {
      if (categoriaFiltro && item.categoria !== categoriaFiltro) return false;
      if (
        termoBuscaNormalizado &&
        !normalizarTexto(item.cidadeRegiao).includes(termoBuscaNormalizado)
      ) {
        return false;
      }
      return true;
    });
  }, [eventos, categoriaFiltro, termoBuscaNormalizado]);

  const temFiltrosAtivos = Boolean(categoriaFiltro || buscaCidade.trim());

  async function handleVotarRoteiro(roteiroId: string) {
    if (votandoIds[roteiroId]) return;
    setVotandoIds((prev) => ({ ...prev, [roteiroId]: true }));

    try {
      const resultado = await votarRoteiro(roteiroId);
      setRoteiros((prev) =>
        prev
          .map((item) =>
            item.id === resultado.roteiroId
              ? {
                  ...item,
                  votos: resultado.votos,
                  usuariosQueVotaram: resultado.usuariosQueVotaram,
                }
              : item
          )
          .sort((a, b) => b.votos - a.votos || Date.parse(b.criadoEm) - Date.parse(a.criadoEm))
      );
    } catch (err) {
      const msg =
        err instanceof ApiClientError ? err.message : 'Erro ao registrar sua recomendação.';
      setAviso({ tipo: 'erro', texto: msg });
    } finally {
      setVotandoIds((prev) => ({ ...prev, [roteiroId]: false }));
    }
  }

  async function handleConfirmarEvento(eventoId: string) {
    if (confirmandoIds[eventoId]) return;
    setConfirmandoIds((prev) => ({ ...prev, [eventoId]: true }));

    try {
      const resultado = await confirmarEvento(eventoId);
      setEventos((prev) =>
        prev.map((item) =>
          item.id === resultado.eventoId
            ? {
                ...item,
                confirmados: resultado.confirmados,
                usuariosConfirmados: resultado.usuariosConfirmados,
              }
            : item
        )
      );
    } catch (err) {
      const msg =
        err instanceof ApiClientError ? err.message : 'Erro ao atualizar sua confirmação.';
      setAviso({ tipo: 'erro', texto: msg });
    } finally {
      setConfirmandoIds((prev) => ({ ...prev, [eventoId]: false }));
    }
  }

  async function handleCriarRoteiro(dados: CriarRoteiroRequest) {
    const { item } = await criarRoteiro(dados);
    setRoteiros((prev) =>
      [item, ...prev].sort(
        (a, b) => b.votos - a.votos || Date.parse(b.criadoEm) - Date.parse(a.criadoEm)
      )
    );
    setAviso({ tipo: 'sucesso', texto: `Roteiro "${item.titulo}" adicionado ao guia!` });
  }

  async function handleCriarEvento(dados: CriarEventoRequest) {
    const { item } = await criarEvento(dados);
    setEventos((prev) =>
      [...prev, item].sort((a, b) => Date.parse(a.dataInicio) - Date.parse(b.dataInicio))
    );
    setAviso({ tipo: 'sucesso', texto: `Evento "${item.nome}" adicionado ao calendário!` });
  }

  const categoriasDisponiveis =
    abaAtiva === 'roteiros' ? CATEGORIAS_ROTEIRO : CATEGORIAS_EVENTO;

  // Dados da navegação paginada no modo Inline (sem rolagem interna)
  const totalInlineAtual = abaAtiva === 'roteiros' ? roteiros.length : eventos.length;
  const indiceInlineAtual =
    abaAtiva === 'roteiros' ? indiceInlineRoteiro : indiceInlineEvento;
  const roteiroInlineAtual = roteiros[indiceInlineRoteiro];
  const eventoInlineAtual = eventos[indiceInlineEvento];

  function navegarInline(delta: -1 | 1) {
    if (totalInlineAtual <= 1) return;
    if (abaAtiva === 'roteiros') {
      setIndiceInlineRoteiro((prev) => (prev + delta + roteiros.length) % roteiros.length);
    } else {
      setIndiceInlineEvento((prev) => (prev + delta + eventos.length) % eventos.length);
    }
  }

  // ==========================================================================
  // MODO INLINE (dentro do feed do Reddit — ZERO rolagem vertical interna)
  // ==========================================================================
  if (!isExpanded) {
    return (
      <div className="flex h-full w-full flex-col justify-between overflow-hidden bg-stone-50 text-stone-900 antialiased">
        {/* Topo compacto: cabeçalho + abas */}
        <div className="shrink-0 border-b border-stone-200 bg-white">
          <div className="mx-auto flex w-full max-w-3xl flex-col gap-2 px-3 py-2.5 sm:px-4">
            <header className="flex items-center justify-between gap-2">
              <div className="min-w-0 flex-1">
                <h1 className="truncate text-sm font-bold tracking-tight text-stone-900 sm:text-base">
                  Guia da Comunidade
                </h1>
                <p className="truncate text-[11px] text-stone-500 sm:text-xs">
                  {username ? `u/${username}` : 'Roteiros e agenda cultural do estado'}
                </p>
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleBotaoSugerir}
                  className="inline-flex min-h-9 cursor-pointer items-center gap-1 rounded-lg border border-orange-200 bg-orange-50 px-2.5 py-1.5 text-xs font-semibold text-orange-800 transition-colors hover:bg-orange-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600"
                >
                  <span aria-hidden="true">+</span>
                  <span>Sugerir</span>
                </button>

                <button
                  type="button"
                  onClick={(e) => abrirModoExpandido(e)}
                  className="inline-flex min-h-9 cursor-pointer items-center gap-1 rounded-lg bg-orange-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-orange-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600"
                >
                  <span aria-hidden="true">⛶</span>
                  <span>Explorar</span>
                </button>
              </div>
            </header>

            <div
              role="tablist"
              aria-label="Seções do guia da comunidade"
              className="grid grid-cols-2 rounded-lg border border-stone-200 bg-stone-50/80 p-0.5"
            >
              <button
                ref={tabRoteirosRef}
                id={`${idPrefix}-tab-roteiros`}
                type="button"
                role="tab"
                aria-selected={abaAtiva === 'roteiros'}
                tabIndex={abaAtiva === 'roteiros' ? 0 : -1}
                onClick={() => trocarAba('roteiros')}
                onKeyDown={handleTabKeyDown}
                className="relative flex min-h-9 min-w-0 cursor-pointer items-center justify-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-stone-600 transition-colors hover:text-stone-900 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-orange-600 aria-selected:bg-white aria-selected:text-orange-700 aria-selected:shadow-sm aria-selected:after:absolute aria-selected:after:inset-x-2 aria-selected:after:bottom-0 aria-selected:after:border-b-[3px] aria-selected:after:border-orange-600 sm:text-sm"
              >
                <span aria-hidden="true" className="shrink-0">
                  🗺️
                </span>
                <span className="truncate">
                  Roteiros<span className="hidden sm:inline"> Fora do Óbvio</span>
                </span>
                {!isLoading && (
                  <span className="shrink-0 rounded-full bg-stone-100 px-1.5 py-0.5 text-[10px] text-stone-600 tabular-nums">
                    {roteiros.length}
                  </span>
                )}
              </button>

              <button
                ref={tabCalendarioRef}
                id={`${idPrefix}-tab-calendario`}
                type="button"
                role="tab"
                aria-selected={abaAtiva === 'calendario'}
                tabIndex={abaAtiva === 'calendario' ? 0 : -1}
                onClick={() => trocarAba('calendario')}
                onKeyDown={handleTabKeyDown}
                className="relative flex min-h-9 min-w-0 cursor-pointer items-center justify-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-stone-600 transition-colors hover:text-stone-900 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-orange-600 aria-selected:bg-white aria-selected:text-orange-700 aria-selected:shadow-sm aria-selected:after:absolute aria-selected:after:inset-x-2 aria-selected:after:bottom-0 aria-selected:after:border-b-[3px] aria-selected:after:border-orange-600 sm:text-sm"
              >
                <span aria-hidden="true" className="shrink-0">
                  📅
                </span>
                <span className="truncate">
                  Calendário<span className="hidden sm:inline"> Estadual</span>
                </span>
                {!isLoading && (
                  <span className="shrink-0 rounded-full bg-stone-100 px-1.5 py-0.5 text-[10px] text-stone-600 tabular-nums">
                    {eventos.length}
                  </span>
                )}
              </button>
            </div>
          </div>
        </div>

        {/* Conteúdo central sem rolagem: 1 card em destaque por vez */}
        <main className="mx-auto flex min-h-0 w-full max-w-3xl flex-1 flex-col justify-center gap-2 overflow-hidden px-3 py-2 sm:px-4">
          <div role="status" aria-live="polite" className="empty:hidden">
            {aviso && (
              <div
                className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium ${
                  aviso.tipo === 'sucesso'
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                    : 'border-red-200 bg-red-50 text-red-900'
                }`}
              >
                <span className="truncate">{aviso.texto}</span>
                <button
                  type="button"
                  onClick={() => setAviso(null)}
                  aria-label="Dispensar aviso"
                  className="shrink-0 cursor-pointer rounded px-1 hover:bg-black/5"
                >
                  ✕
                </button>
              </div>
            )}
          </div>

          {isLoading ? (
            <SkeletonCards count={1} />
          ) : erroInicial ? (
            <div
              role="alert"
              className="flex flex-col items-center gap-2.5 rounded-xl border border-red-200 bg-white px-4 py-6 text-center"
            >
              <p className="text-xs font-medium text-red-800 sm:text-sm">{erroInicial}</p>
              <button
                type="button"
                onClick={() => void carregarDados()}
                className="min-h-9 cursor-pointer rounded-lg bg-orange-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-orange-700"
              >
                Tentar novamente
              </button>
            </div>
          ) : abaAtiva === 'roteiros' ? (
            <section role="tabpanel" aria-labelledby={`${idPrefix}-tab-roteiros`}>
              {roteiroInlineAtual ? (
                <RoteiroCard
                  roteiro={roteiroInlineAtual}
                  usuarioAtualId={usuarioAtualId}
                  isVoting={Boolean(votandoIds[roteiroInlineAtual.id])}
                  onVote={handleVotarRoteiro}
                  compact
                  onRequestExpand={(e) => abrirModoExpandido(e)}
                />
              ) : (
                <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-stone-300 bg-white px-4 py-6 text-center">
                  <p className="text-sm font-medium text-stone-700">
                    Ainda não há roteiros cadastrados.
                  </p>
                  <button
                    type="button"
                    onClick={handleBotaoSugerir}
                    className="min-h-9 cursor-pointer rounded-lg bg-orange-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-orange-700"
                  >
                    + Sugerir primeiro roteiro
                  </button>
                </div>
              )}
            </section>
          ) : (
            <section role="tabpanel" aria-labelledby={`${idPrefix}-tab-calendario`}>
              {eventoInlineAtual ? (
                <EventoCard
                  evento={eventoInlineAtual}
                  usuarioAtualId={usuarioAtualId}
                  isUpdatingRsvp={Boolean(confirmandoIds[eventoInlineAtual.id])}
                  onToggleRsvp={handleConfirmarEvento}
                  compact
                  onRequestExpand={(e) => abrirModoExpandido(e)}
                />
              ) : (
                <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-stone-300 bg-white px-4 py-6 text-center">
                  <p className="text-sm font-medium text-stone-700">
                    Ainda não há eventos futuros no calendário.
                  </p>
                  <button
                    type="button"
                    onClick={handleBotaoSugerir}
                    className="min-h-9 cursor-pointer rounded-lg bg-orange-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-orange-700"
                  >
                    + Sugerir evento
                  </button>
                </div>
              )}
            </section>
          )}
        </main>

        {/* Rodapé inline: navegação por botões + entrada para Expanded Mode */}
        <footer className="shrink-0 border-t border-stone-200 bg-white">
          <div className="mx-auto flex w-full max-w-3xl items-center justify-between gap-2 px-3 py-2 sm:px-4">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => navegarInline(-1)}
                disabled={isLoading || totalInlineAtual <= 1}
                aria-label="Item anterior"
                className="inline-flex min-h-9 cursor-pointer items-center rounded-lg border border-stone-300 bg-stone-50 px-2.5 py-1 text-xs font-semibold text-stone-700 hover:bg-stone-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600 disabled:cursor-not-allowed disabled:opacity-45"
              >
                ‹ Anterior
              </button>
              <span className="min-w-11 text-center text-xs font-medium text-stone-600 tabular-nums">
                {totalInlineAtual > 0 ? `${indiceInlineAtual + 1} / ${totalInlineAtual}` : '0 / 0'}
              </span>
              <button
                type="button"
                onClick={() => navegarInline(1)}
                disabled={isLoading || totalInlineAtual <= 1}
                aria-label="Próximo item"
                className="inline-flex min-h-9 cursor-pointer items-center rounded-lg border border-stone-300 bg-stone-50 px-2.5 py-1 text-xs font-semibold text-stone-700 hover:bg-stone-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600 disabled:cursor-not-allowed disabled:opacity-45"
              >
                Próximo ›
              </button>
            </div>

            <button
              type="button"
              onClick={(e) => abrirModoExpandido(e)}
              className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-stone-900 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-stone-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600"
            >
              <span aria-hidden="true">🔍</span>
              <span className="hidden min-[380px]:inline">Ver todos e filtrar</span>
              <span className="min-[380px]:hidden">Ver todos</span>
            </button>
          </div>
        </footer>
      </div>
    );
  }

  // ==========================================================================
  // EXPANDED MODE (Tela cheia — filtros, lista rolável completa, modal e lightbox)
  // ==========================================================================
  return (
    <div className="flex h-dvh w-full flex-col overflow-hidden bg-stone-50 text-stone-900 antialiased">
      {/* Área superior fixa (cabeçalho + abas + filtros compactos) */}
      <div className="shrink-0 border-b border-stone-200 bg-white/95 shadow-sm backdrop-blur-xs">
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-2 px-2.5 pt-2.5 pb-2 sm:gap-2.5 sm:px-4 sm:pt-3 sm:pb-2.5">
          {/* 1. Cabeçalho compacto com Recolher e + Sugerir */}
          <header className="flex items-center justify-between gap-2">
            <div className="min-w-0 flex-1">
              <h1 className="truncate text-sm font-bold tracking-tight text-stone-900 sm:text-lg">
                Guia da Comunidade
              </h1>
              <p className="truncate text-[11px] text-stone-500 sm:text-xs">
                {username ? `u/${username}` : 'Roteiros e agenda do estado'}
              </p>
            </div>

            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                onClick={sairModoExpandido}
                aria-label="Sair da tela cheia"
                title="Recolher visualização"
                className="inline-flex min-h-9 cursor-pointer items-center gap-1 rounded-lg border border-stone-300 bg-stone-50 px-2.5 py-1.5 text-xs font-semibold text-stone-700 transition-colors hover:bg-stone-100 hover:text-stone-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600 sm:min-h-10 sm:px-3"
              >
                <span aria-hidden="true" className="text-sm leading-none">
                  ↙
                </span>
                <span className="hidden min-[380px]:inline">Recolher</span>
              </button>

              <button
                type="button"
                onClick={handleBotaoSugerir}
                className="inline-flex min-h-9 cursor-pointer items-center gap-1 rounded-lg bg-orange-600 px-2.5 py-1.5 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-orange-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600 sm:min-h-10 sm:gap-1.5 sm:px-3.5 sm:text-sm"
              >
                <span aria-hidden="true" className="text-sm leading-none sm:text-base">
                  +
                </span>
                <span>Sugerir</span>
              </button>
            </div>
          </header>

          {/* 2. Navegação por Abas responsiva */}
          <div
            role="tablist"
            aria-label="Seções do guia da comunidade"
            className="grid grid-cols-2 rounded-lg border border-stone-200 bg-stone-50/80 p-0.5"
          >
            <button
              ref={tabRoteirosRef}
              id={`${idPrefix}-tab-roteiros`}
              type="button"
              role="tab"
              aria-selected={abaAtiva === 'roteiros'}
              tabIndex={abaAtiva === 'roteiros' ? 0 : -1}
              onClick={() => trocarAba('roteiros')}
              onKeyDown={handleTabKeyDown}
              className="relative flex min-h-9 min-w-0 cursor-pointer items-center justify-center gap-1 rounded-md px-1.5 py-1.5 text-xs font-semibold text-stone-600 transition-colors hover:text-stone-900 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-orange-600 aria-selected:bg-white aria-selected:text-orange-700 aria-selected:shadow-sm aria-selected:after:absolute aria-selected:after:inset-x-2 aria-selected:after:bottom-0 aria-selected:after:border-b-[3px] aria-selected:after:border-orange-600 sm:min-h-10 sm:gap-1.5 sm:px-3 sm:text-sm"
            >
              <span aria-hidden="true" className="shrink-0">
                🗺️
              </span>
              <span className="truncate">
                Roteiros<span className="hidden sm:inline"> Fora do Óbvio</span>
              </span>
              {!isLoading && (
                <span className="shrink-0 rounded-full bg-stone-100 px-1.5 py-0.5 text-[10px] text-stone-600 tabular-nums sm:text-[11px]">
                  {roteiros.length}
                </span>
              )}
            </button>

            <button
              ref={tabCalendarioRef}
              id={`${idPrefix}-tab-calendario`}
              type="button"
              role="tab"
              aria-selected={abaAtiva === 'calendario'}
              tabIndex={abaAtiva === 'calendario' ? 0 : -1}
              onClick={() => trocarAba('calendario')}
              onKeyDown={handleTabKeyDown}
              className="relative flex min-h-9 min-w-0 cursor-pointer items-center justify-center gap-1 rounded-md px-1.5 py-1.5 text-xs font-semibold text-stone-600 transition-colors hover:text-stone-900 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-orange-600 aria-selected:bg-white aria-selected:text-orange-700 aria-selected:shadow-sm aria-selected:after:absolute aria-selected:after:inset-x-2 aria-selected:after:bottom-0 aria-selected:after:border-b-[3px] aria-selected:after:border-orange-600 sm:min-h-10 sm:gap-1.5 sm:px-3 sm:text-sm"
            >
              <span aria-hidden="true" className="shrink-0">
                📅
              </span>
              <span className="truncate">
                Calendário<span className="hidden sm:inline"> Estadual</span>
              </span>
              {!isLoading && (
                <span className="shrink-0 rounded-full bg-stone-100 px-1.5 py-0.5 text-[10px] text-stone-600 tabular-nums sm:text-[11px]">
                  {eventos.length}
                </span>
              )}
            </button>
          </div>

          {/* 3. Barra de Filtros compacta */}
          <search aria-label="Filtrar itens por categoria e cidade ou região">
            <div className="flex items-center gap-1.5 sm:gap-2">
              <div className="w-[42%] shrink-0 sm:w-44">
                <label htmlFor={`${idPrefix}-filtro-categoria`} className="sr-only">
                  Filtrar por categoria
                </label>
                <select
                  id={`${idPrefix}-filtro-categoria`}
                  name="categoria"
                  value={categoriaFiltro}
                  onChange={(e) => setCategoriaFiltro(e.target.value)}
                  className="min-h-10 w-full truncate rounded-lg border border-stone-300 bg-stone-50 px-2 py-1.5 text-base text-stone-900 focus-visible:border-orange-600 focus-visible:bg-white focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-orange-600 sm:px-2.5 sm:text-sm"
                >
                  <option value="">Categoria: Todas</option>
                  {categoriasDisponiveis.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div className="min-w-0 flex-1">
                <label htmlFor={`${idPrefix}-busca-cidade`} className="sr-only">
                  Buscar por cidade ou região
                </label>
                <input
                  id={`${idPrefix}-busca-cidade`}
                  name="cidadeRegiao"
                  type="search"
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  enterKeyHint="search"
                  value={buscaCidade}
                  onChange={(e) => setBuscaCidade(e.target.value)}
                  placeholder="Cidade ou região..."
                  className="min-h-10 w-full rounded-lg border border-stone-300 bg-stone-50 px-2.5 py-1.5 text-base text-stone-900 placeholder:text-stone-400 focus-visible:border-orange-600 focus-visible:bg-white focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-orange-600 sm:px-3 sm:text-sm"
                />
              </div>

              {temFiltrosAtivos && (
                <button
                  type="button"
                  onClick={() => {
                    setCategoriaFiltro('');
                    setBuscaCidade('');
                  }}
                  aria-label="Limpar filtros"
                  className="min-h-10 shrink-0 cursor-pointer rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600"
                >
                  Limpar
                </button>
              )}
            </div>
          </search>
        </div>
      </div>

      {/* Área principal rolável (exclusiva do Expanded Mode) */}
      <main ref={scrollContainerRef} className="app-scroller min-h-0 flex-1">
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-2.5 px-2.5 pt-2.5 pb-[max(1rem,env(safe-area-inset-bottom))] sm:gap-3 sm:px-4 sm:pt-3.5">
          {/* Feedback dinâmico (toast acessível) */}
          <div role="status" aria-live="polite" className="empty:hidden">
            {aviso && (
              <div
                className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs font-medium sm:text-sm ${
                  aviso.tipo === 'sucesso'
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                    : 'border-red-200 bg-red-50 text-red-900'
                }`}
              >
                <span className="min-w-0 break-words">{aviso.texto}</span>
                <button
                  type="button"
                  onClick={() => setAviso(null)}
                  aria-label="Dispensar aviso"
                  className="shrink-0 cursor-pointer rounded p-1 hover:bg-black/5"
                >
                  ✕
                </button>
              </div>
            )}
          </div>

          {isLoading ? (
            <SkeletonCards count={4} />
          ) : erroInicial ? (
            <div
              role="alert"
              className="flex flex-col items-center gap-3 rounded-2xl border border-red-200 bg-white px-4 py-8 text-center"
            >
              <p className="text-sm font-medium text-red-800">{erroInicial}</p>
              <button
                type="button"
                onClick={() => void carregarDados()}
                className="min-h-10 cursor-pointer rounded-lg bg-orange-600 px-4 py-2 text-sm font-semibold text-white hover:bg-orange-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600"
              >
                Tentar novamente
              </button>
            </div>
          ) : (
            <>
              {/* Painel: Roteiros Fora do Óbvio */}
              <section
                role="tabpanel"
                aria-labelledby={`${idPrefix}-tab-roteiros`}
                hidden={abaAtiva !== 'roteiros'}
              >
                {roteirosFiltrados.length === 0 ? (
                  <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-stone-300 bg-white px-4 py-8 text-center">
                    <p className="text-sm font-medium text-stone-700">
                      {temFiltrosAtivos
                        ? 'Nenhum roteiro encontrado com esses filtros.'
                        : 'Ainda não há roteiros cadastrados.'}
                    </p>
                    <p className="text-xs text-stone-500">
                      {temFiltrosAtivos
                        ? 'Tente outra categoria ou limpe a busca.'
                        : 'Seja o primeiro a compartilhar um lugar incrível!'}
                    </p>
                    {!temFiltrosAtivos && (
                      <button
                        type="button"
                        onClick={() => setModalAberto(true)}
                        className="mt-1 min-h-10 cursor-pointer rounded-lg bg-orange-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-orange-700"
                      >
                        + Sugerir primeiro roteiro
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 sm:gap-3">
                    {roteirosFiltrados.map((roteiro) => (
                      <RoteiroCard
                        key={roteiro.id}
                        roteiro={roteiro}
                        usuarioAtualId={usuarioAtualId}
                        isVoting={Boolean(votandoIds[roteiro.id])}
                        onVote={handleVotarRoteiro}
                      />
                    ))}
                  </div>
                )}
              </section>

              {/* Painel: Calendário Estadual */}
              <section
                role="tabpanel"
                aria-labelledby={`${idPrefix}-tab-calendario`}
                hidden={abaAtiva !== 'calendario'}
              >
                {eventosFiltrados.length === 0 ? (
                  <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-stone-300 bg-white px-4 py-8 text-center">
                    <p className="text-sm font-medium text-stone-700">
                      {temFiltrosAtivos
                        ? 'Nenhum evento futuro encontrado com esses filtros.'
                        : 'Ainda não há eventos futuros no calendário.'}
                    </p>
                    <p className="text-xs text-stone-500">
                      {temFiltrosAtivos
                        ? 'Tente ajustar a categoria ou a cidade.'
                        : 'Sabe de alguma festa, feira ou festival chegando?'}
                    </p>
                    {!temFiltrosAtivos && (
                      <button
                        type="button"
                        onClick={() => setModalAberto(true)}
                        className="mt-1 min-h-10 cursor-pointer rounded-lg bg-orange-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-orange-700"
                      >
                        + Sugerir evento
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 sm:gap-3">
                    {eventosFiltrados.map((evento) => (
                      <EventoCard
                        key={evento.id}
                        evento={evento}
                        usuarioAtualId={usuarioAtualId}
                        isUpdatingRsvp={Boolean(confirmandoIds[evento.id])}
                        onToggleRsvp={handleConfirmarEvento}
                      />
                    ))}
                  </div>
                )}
              </section>
            </>
          )}
        </div>
      </main>

      {/* Modal nativo montado apenas no Expanded Mode */}
      <SugerirModal
        isOpen={modalAberto}
        tipo={abaAtiva}
        onClose={() => setModalAberto(false)}
        onSubmitRoteiro={handleCriarRoteiro}
        onSubmitEvento={handleCriarEvento}
      />
    </div>
  );
}

export default App;
