import {
  useEffect,
  useId,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import {
  CATEGORIAS_EVENTO,
  CATEGORIAS_ROTEIRO,
  MAX_FOTOS_POR_ITEM,
  type AppTab,
  type CategoriaEvento,
  type CategoriaRoteiro,
  type CriarEventoRequest,
  type CriarRoteiroRequest,
} from '../../shared/types';
import { ApiClientError, uploadFoto } from '../api';
import { processarImagemParaUpload } from '../utils/image';

interface FotoUploadItem {
  id: string;
  previewUrl: string;
  mediaUrl?: string;
  status: 'uploading' | 'done' | 'error';
  error?: string;
}

interface SugerirModalProps {
  isOpen: boolean;
  tipo: AppTab;
  onClose: () => void;
  onSubmitRoteiro: (dados: CriarRoteiroRequest) => Promise<void>;
  onSubmitEvento: (dados: CriarEventoRequest) => Promise<void>;
}

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function SugerirModal({
  isOpen,
  tipo,
  onClose,
  onSubmitRoteiro,
  onSubmitEvento,
}: SugerirModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const titleId = useId();
  const idPrefix = useId();

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [erroGeral, setErroGeral] = useState<string | null>(null);
  const [errosCampos, setErrosCampos] = useState<Record<string, string>>({});
  const [fotos, setFotos] = useState<FotoUploadItem[]>([]);

  const temFotoEnviando = fotos.some((foto) => foto.status === 'uploading');
  const ocupacaoBloqueada = isSubmitting || temFotoEnviando;

  // Estado do formulário de Roteiro
  const [titulo, setTitulo] = useState('');
  const [cidadeRoteiro, setCidadeRoteiro] = useState('');
  const [categoriaRoteiro, setCategoriaRoteiro] = useState<CategoriaRoteiro>('Trilha');
  const [descricaoRoteiro, setDescricaoRoteiro] = useState('');
  const [dicaDeOuro, setDicaDeOuro] = useState('');

  // Estado do formulário de Evento
  const [nomeEvento, setNomeEvento] = useState('');
  const [cidadeEvento, setCidadeEvento] = useState('');
  const [dataInicio, setDataInicio] = useState(getTodayIso);
  const [dataFim, setDataFim] = useState('');
  const [categoriaEvento, setCategoriaEvento] = useState<CategoriaEvento>('Festival');
  const [descricaoEvento, setDescricaoEvento] = useState('');
  const [linkExterno, setLinkExterno] = useState('');

  // Sincroniza abertura/fechamento do <dialog> nativo via showModal()
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen) {
      setErroGeral(null);
      setErrosCampos({});
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  // Fallback de light-dismiss (clique fora) para navegadores sem suporte a closedby="any"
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

    const handlePointerDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };

    const handlePointerUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e) && !ocupacaoBloqueada) {
        dialog.close();
      }
      pressedOutside = false;
    };

    dialog.addEventListener('pointerdown', handlePointerDown);
    dialog.addEventListener('pointerup', handlePointerUp);
    return () => {
      dialog.removeEventListener('pointerdown', handlePointerDown);
      dialog.removeEventListener('pointerup', handlePointerUp);
    };
  }, [ocupacaoBloqueada]);

  function limparErroCampo(campo: string) {
    if (!errosCampos[campo]) return;
    setErrosCampos((prev) => {
      const next = { ...prev };
      delete next[campo];
      return next;
    });
  }

  function limparFotos() {
    setFotos((prev) => {
      for (const foto of prev) {
        URL.revokeObjectURL(foto.previewUrl);
      }
      return [];
    });
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }

  function removerFoto(id: string) {
    setFotos((prev) => {
      const alvo = prev.find((f) => f.id === id);
      if (alvo) {
        URL.revokeObjectURL(alvo.previewUrl);
      }
      return prev.filter((f) => f.id !== id);
    });
    limparErroCampo('fotos');
  }

  async function handleSelecionarFotos(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';
    if (files.length === 0) return;

    limparErroCampo('fotos');

    const vagasRestantes = MAX_FOTOS_POR_ITEM - fotos.length;
    if (vagasRestantes <= 0) {
      setErrosCampos((prev) => ({
        ...prev,
        fotos: `Você já atingiu o limite de ${MAX_FOTOS_POR_ITEM} fotos.`,
      }));
      return;
    }

    if (files.length > vagasRestantes) {
      setErrosCampos((prev) => ({
        ...prev,
        fotos: `Apenas as primeiras ${vagasRestantes} foto(s) foram adicionadas (máximo de ${MAX_FOTOS_POR_ITEM}).`,
      }));
    }

    const selecionados = files.slice(0, vagasRestantes);
    const novosItens: FotoUploadItem[] = selecionados.map((file, idx) => ({
      id: `${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 7)}`,
      previewUrl: URL.createObjectURL(file),
      status: 'uploading',
    }));

    setFotos((prev) => [...prev, ...novosItens]);

    await Promise.all(
      selecionados.map(async (file, idx) => {
        const itemId = novosItens[idx].id;
        try {
          const dataUrl = await processarImagemParaUpload(file);
          const { mediaUrl } = await uploadFoto({ dataUrl });

          setFotos((prev) =>
            prev.map((foto) =>
              foto.id === itemId
                ? { ...foto, mediaUrl, status: 'done', error: undefined }
                : foto
            )
          );
        } catch (err) {
          const mensagem =
            err instanceof ApiClientError || err instanceof Error
              ? err.message
              : 'Falha ao enviar foto.';
          setFotos((prev) =>
            prev.map((foto) =>
              foto.id === itemId ? { ...foto, status: 'error', error: mensagem } : foto
            )
          );
        }
      })
    );
  }

  function resetarFormularios() {
    setTitulo('');
    setCidadeRoteiro('');
    setCategoriaRoteiro('Trilha');
    setDescricaoRoteiro('');
    setDicaDeOuro('');
    setNomeEvento('');
    setCidadeEvento('');
    setDataInicio(getTodayIso());
    setDataFim('');
    setCategoriaEvento('Festival');
    setDescricaoEvento('');
    setLinkExterno('');
    limparFotos();
    setErroGeral(null);
    setErrosCampos({});
  }

  function focarPrimeiroCampoInvalido(campos: Record<string, string>) {
    const primeiro = Object.keys(campos)[0];
    if (!primeiro || !formRef.current) return;
    const elemento = formRef.current.querySelector<HTMLElement>(`[name="${primeiro}"]`);
    elemento?.focus();
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (ocupacaoBloqueada) return;

    setErroGeral(null);

    if (fotos.some((foto) => foto.status === 'error')) {
      setErrosCampos((prev) => ({
        ...prev,
        fotos: 'Remova as fotos que falharam no envio antes de publicar.',
      }));
      return;
    }

    const fotosEnviadas = fotos
      .filter((foto) => foto.status === 'done' && Boolean(foto.mediaUrl))
      .map((foto) => foto.mediaUrl as string);

    if (tipo === 'roteiros') {
      const novosErros: Record<string, string> = {};
      if (!titulo.trim()) novosErros.titulo = 'Informe um título para o roteiro.';
      if (!cidadeRoteiro.trim()) novosErros.cidadeRegiao = 'Informe a cidade ou região.';
      if (!descricaoRoteiro.trim())
        novosErros.descricaoCurta = 'Conte rapidamente por que vale a visita.';
      if (!dicaDeOuro.trim())
        novosErros.dicaDeOuro = 'Adicione uma dica prática (horário, acesso, o que levar).';

      if (Object.keys(novosErros).length > 0) {
        setErrosCampos(novosErros);
        focarPrimeiroCampoInvalido(novosErros);
        return;
      }

      setIsSubmitting(true);
      try {
        await onSubmitRoteiro({
          titulo: titulo.trim(),
          cidadeRegiao: cidadeRoteiro.trim(),
          categoria: categoriaRoteiro,
          descricaoCurta: descricaoRoteiro.trim(),
          dicaDeOuro: dicaDeOuro.trim(),
          ...(fotosEnviadas.length > 0 ? { fotos: fotosEnviadas } : {}),
        });
        resetarFormularios();
        onClose();
      } catch (err) {
        if (err instanceof ApiClientError) {
          setErroGeral(err.message);
          if (err.details) {
            setErrosCampos(err.details);
            focarPrimeiroCampoInvalido(err.details);
          }
        } else {
          setErroGeral('Não foi possível salvar o roteiro. Tente novamente.');
        }
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    // Validação e envio de Evento
    const novosErros: Record<string, string> = {};
    if (!nomeEvento.trim()) novosErros.nome = 'Informe o nome do evento.';
    if (!cidadeEvento.trim()) novosErros.cidadeRegiao = 'Informe a cidade ou região.';
    if (!dataInicio.trim()) novosErros.dataInicio = 'Selecione a data de início.';
    if (dataFim.trim() && dataInicio.trim() && dataFim < dataInicio) {
      novosErros.dataFim = 'A data de fim não pode ser anterior à data de início.';
    }
    if (!descricaoEvento.trim()) {
      novosErros.descricaoCurta = 'Escreva um breve resumo do evento.';
    }
    if (linkExterno.trim()) {
      try {
        const parsed = new URL(linkExterno.trim());
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
          novosErros.linkExterno = 'Use um link iniciando com http:// ou https://.';
        }
      } catch {
        novosErros.linkExterno = 'Informe uma URL válida (ex: https://exemplo.com.br).';
      }
    }

    if (Object.keys(novosErros).length > 0) {
      setErrosCampos(novosErros);
      focarPrimeiroCampoInvalido(novosErros);
      return;
    }

    setIsSubmitting(true);
    try {
      await onSubmitEvento({
        nome: nomeEvento.trim(),
        cidadeRegiao: cidadeEvento.trim(),
        dataInicio: dataInicio.trim(),
        ...(dataFim.trim() ? { dataFim: dataFim.trim() } : {}),
        categoria: categoriaEvento,
        descricaoCurta: descricaoEvento.trim(),
        ...(linkExterno.trim() ? { linkExterno: linkExterno.trim() } : {}),
        ...(fotosEnviadas.length > 0 ? { fotos: fotosEnviadas } : {}),
      });
      resetarFormularios();
      onClose();
    } catch (err) {
      if (err instanceof ApiClientError) {
        setErroGeral(err.message);
        if (err.details) {
          setErrosCampos(err.details);
          focarPrimeiroCampoInvalido(err.details);
        }
      } else {
        setErroGeral('Não foi possível salvar o evento. Tente novamente.');
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  const inputBaseClass =
    'w-full min-h-11 rounded-lg border border-stone-300 bg-white px-3 py-2 text-base text-stone-900 placeholder:text-stone-400 focus-visible:border-orange-600 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-orange-600 aria-[invalid=true]:border-red-600';

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      {...({ closedby: ocupacaoBloqueada ? 'none' : 'any' } as Record<string, string>)}
      onCancel={(e) => {
        if (ocupacaoBloqueada) {
          e.preventDefault();
        }
      }}
      onClose={() => {
        if (dialogRef.current) {
          dialogRef.current.returnValue = '';
        }
        onClose();
      }}
      className="m-auto max-h-[88dvh] w-[min(96vw,32rem)] flex-col overflow-hidden rounded-2xl border border-stone-200 bg-white p-0 text-stone-900 shadow-2xl open:flex [&:modal]:overscroll-contain backdrop:overflow-hidden backdrop:bg-stone-950/55 backdrop:backdrop-blur-[2px] backdrop:overscroll-contain"
    >
      {/* Cabeçalho do modal */}
      <div className="flex shrink-0 items-center justify-between gap-3 border-b border-stone-200 bg-stone-50 px-4 py-3">
        <div>
          <h1 id={titleId} className="text-base font-bold text-stone-900">
            {tipo === 'roteiros' ? '🗺️ Sugerir Roteiro' : '📅 Sugerir Evento Estadual'}
          </h1>
          <p className="text-xs text-stone-500">
            {tipo === 'roteiros'
              ? 'Compartilhe um lugar fora do óbvio com a comunidade.'
              : 'Divulgue uma festa, festival, feira ou encontro no estado.'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => !ocupacaoBloqueada && onClose()}
          disabled={ocupacaoBloqueada}
          aria-label="Fechar formulário"
          className="inline-flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-lg text-stone-500 hover:bg-stone-200/70 hover:text-stone-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600 disabled:opacity-50"
        >
          <span aria-hidden="true" className="text-lg leading-none">
            ✕
          </span>
        </button>
      </div>

      {/* Formulário */}
      <form
        ref={formRef}
        method="POST"
        action={tipo === 'roteiros' ? '/api/roteiros' : '/api/eventos'}
        onSubmit={handleSubmit}
        noValidate
        className="flex min-h-0 flex-1 flex-col overflow-hidden"
      >
        <div className="app-scroller min-h-0 flex-1 space-y-3.5 px-4 py-4">
          {erroGeral && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-800"
            >
              {erroGeral}
            </div>
          )}

          {tipo === 'roteiros' ? (
            <>
              <div className="space-y-1">
                <label
                  htmlFor={`${idPrefix}-titulo`}
                  className="block text-sm font-medium text-stone-800"
                >
                  Título do roteiro <span aria-hidden="true" className="text-red-600">*</span>
                </label>
                <input
                  id={`${idPrefix}-titulo`}
                  name="titulo"
                  type="text"
                  required
                  maxLength={120}
                  autoFocus
                  enterKeyHint="next"
                  value={titulo}
                  onChange={(e) => {
                    setTitulo(e.target.value);
                    limparErroCampo('titulo');
                  }}
                  placeholder="Ex: Cachoeira da Zilda e Gruta do Índio"
                  aria-invalid={Boolean(errosCampos.titulo)}
                  aria-describedby={errosCampos.titulo ? `${idPrefix}-titulo-err` : undefined}
                  className={inputBaseClass}
                />
                {errosCampos.titulo && (
                  <p id={`${idPrefix}-titulo-err`} className="text-xs font-medium text-red-700">
                    {errosCampos.titulo}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label
                    htmlFor={`${idPrefix}-cidade-r`}
                    className="block text-sm font-medium text-stone-800"
                  >
                    Cidade / Região <span aria-hidden="true" className="text-red-600">*</span>
                  </label>
                  <input
                    id={`${idPrefix}-cidade-r`}
                    name="cidadeRegiao"
                    type="text"
                    required
                    maxLength={80}
                    enterKeyHint="next"
                    value={cidadeRoteiro}
                    onChange={(e) => {
                      setCidadeRoteiro(e.target.value);
                      limparErroCampo('cidadeRegiao');
                    }}
                    placeholder="Ex: Carrancas"
                    aria-invalid={Boolean(errosCampos.cidadeRegiao)}
                    aria-describedby={
                      errosCampos.cidadeRegiao ? `${idPrefix}-cidade-r-err` : undefined
                    }
                    className={inputBaseClass}
                  />
                  {errosCampos.cidadeRegiao && (
                    <p
                      id={`${idPrefix}-cidade-r-err`}
                      className="text-xs font-medium text-red-700"
                    >
                      {errosCampos.cidadeRegiao}
                    </p>
                  )}
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor={`${idPrefix}-cat-r`}
                    className="block text-sm font-medium text-stone-800"
                  >
                    Categoria <span aria-hidden="true" className="text-red-600">*</span>
                  </label>
                  <select
                    id={`${idPrefix}-cat-r`}
                    name="categoria"
                    required
                    value={categoriaRoteiro}
                    onChange={(e) => {
                      setCategoriaRoteiro(e.target.value as CategoriaRoteiro);
                      limparErroCampo('categoria');
                    }}
                    aria-invalid={Boolean(errosCampos.categoria)}
                    className={inputBaseClass}
                  >
                    {CATEGORIAS_ROTEIRO.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor={`${idPrefix}-desc-r`}
                  className="block text-sm font-medium text-stone-800"
                >
                  Descrição curta <span aria-hidden="true" className="text-red-600">*</span>
                </label>
                <textarea
                  id={`${idPrefix}-desc-r`}
                  name="descricaoCurta"
                  required
                  rows={3}
                  maxLength={500}
                  value={descricaoRoteiro}
                  onChange={(e) => {
                    setDescricaoRoteiro(e.target.value);
                    limparErroCampo('descricaoCurta');
                  }}
                  placeholder="O que torna esse roteiro especial?"
                  aria-invalid={Boolean(errosCampos.descricaoCurta)}
                  aria-describedby={
                    errosCampos.descricaoCurta ? `${idPrefix}-desc-r-err` : undefined
                  }
                  className={`${inputBaseClass} min-h-[5.5rem] resize-y`}
                />
                {errosCampos.descricaoCurta && (
                  <p id={`${idPrefix}-desc-r-err`} className="text-xs font-medium text-red-700">
                    {errosCampos.descricaoCurta}
                  </p>
                )}
              </div>

              <div className="space-y-1">
                <label
                  htmlFor={`${idPrefix}-dica`}
                  className="block text-sm font-medium text-stone-800"
                >
                  💡 Dica de Ouro <span aria-hidden="true" className="text-red-600">*</span>
                </label>
                <input
                  id={`${idPrefix}-dica`}
                  name="dicaDeOuro"
                  type="text"
                  required
                  maxLength={280}
                  enterKeyHint="done"
                  value={dicaDeOuro}
                  onChange={(e) => {
                    setDicaDeOuro(e.target.value);
                    limparErroCampo('dicaDeOuro');
                  }}
                  placeholder='Ex: "Melhor ir cedo" ou "Precisa de 4x4 na chuva"'
                  aria-invalid={Boolean(errosCampos.dicaDeOuro)}
                  aria-describedby={
                    errosCampos.dicaDeOuro ? `${idPrefix}-dica-err` : `${idPrefix}-dica-help`
                  }
                  className={inputBaseClass}
                />
                {errosCampos.dicaDeOuro ? (
                  <p id={`${idPrefix}-dica-err`} className="text-xs font-medium text-red-700">
                    {errosCampos.dicaDeOuro}
                  </p>
                ) : (
                  <p id={`${idPrefix}-dica-help`} className="text-xs text-stone-500">
                    Aquele segredo prático de quem já foi.
                  </p>
                )}
              </div>
            </>
          ) : (
            <>
              <div className="space-y-1">
                <label
                  htmlFor={`${idPrefix}-nome-e`}
                  className="block text-sm font-medium text-stone-800"
                >
                  Nome do evento <span aria-hidden="true" className="text-red-600">*</span>
                </label>
                <input
                  id={`${idPrefix}-nome-e`}
                  name="nome"
                  type="text"
                  required
                  maxLength={120}
                  autoFocus
                  enterKeyHint="next"
                  value={nomeEvento}
                  onChange={(e) => {
                    setNomeEvento(e.target.value);
                    limparErroCampo('nome');
                  }}
                  placeholder="Ex: Festival de Inverno de Ouro Preto"
                  aria-invalid={Boolean(errosCampos.nome)}
                  aria-describedby={errosCampos.nome ? `${idPrefix}-nome-e-err` : undefined}
                  className={inputBaseClass}
                />
                {errosCampos.nome && (
                  <p id={`${idPrefix}-nome-e-err`} className="text-xs font-medium text-red-700">
                    {errosCampos.nome}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label
                    htmlFor={`${idPrefix}-cidade-e`}
                    className="block text-sm font-medium text-stone-800"
                  >
                    Cidade / Região <span aria-hidden="true" className="text-red-600">*</span>
                  </label>
                  <input
                    id={`${idPrefix}-cidade-e`}
                    name="cidadeRegiao"
                    type="text"
                    required
                    maxLength={80}
                    enterKeyHint="next"
                    value={cidadeEvento}
                    onChange={(e) => {
                      setCidadeEvento(e.target.value);
                      limparErroCampo('cidadeRegiao');
                    }}
                    placeholder="Ex: Tiradentes"
                    aria-invalid={Boolean(errosCampos.cidadeRegiao)}
                    aria-describedby={
                      errosCampos.cidadeRegiao ? `${idPrefix}-cidade-e-err` : undefined
                    }
                    className={inputBaseClass}
                  />
                  {errosCampos.cidadeRegiao && (
                    <p
                      id={`${idPrefix}-cidade-e-err`}
                      className="text-xs font-medium text-red-700"
                    >
                      {errosCampos.cidadeRegiao}
                    </p>
                  )}
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor={`${idPrefix}-cat-e`}
                    className="block text-sm font-medium text-stone-800"
                  >
                    Categoria <span aria-hidden="true" className="text-red-600">*</span>
                  </label>
                  <select
                    id={`${idPrefix}-cat-e`}
                    name="categoria"
                    required
                    value={categoriaEvento}
                    onChange={(e) => {
                      setCategoriaEvento(e.target.value as CategoriaEvento);
                      limparErroCampo('categoria');
                    }}
                    aria-invalid={Boolean(errosCampos.categoria)}
                    className={inputBaseClass}
                  >
                    {CATEGORIAS_EVENTO.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label
                    htmlFor={`${idPrefix}-inicio`}
                    className="block text-sm font-medium text-stone-800"
                  >
                    Data de início <span aria-hidden="true" className="text-red-600">*</span>
                  </label>
                  <input
                    id={`${idPrefix}-inicio`}
                    name="dataInicio"
                    type="date"
                    required
                    value={dataInicio}
                    onChange={(e) => {
                      setDataInicio(e.target.value);
                      limparErroCampo('dataInicio');
                      limparErroCampo('dataFim');
                    }}
                    aria-invalid={Boolean(errosCampos.dataInicio)}
                    aria-describedby={
                      errosCampos.dataInicio ? `${idPrefix}-inicio-err` : undefined
                    }
                    className={inputBaseClass}
                  />
                  {errosCampos.dataInicio && (
                    <p id={`${idPrefix}-inicio-err`} className="text-xs font-medium text-red-700">
                      {errosCampos.dataInicio}
                    </p>
                  )}
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor={`${idPrefix}-fim`}
                    className="block text-sm font-medium text-stone-800"
                  >
                    Data de fim <span className="text-xs font-normal text-stone-500">(opcional)</span>
                  </label>
                  <input
                    id={`${idPrefix}-fim`}
                    name="dataFim"
                    type="date"
                    min={dataInicio || undefined}
                    value={dataFim}
                    onChange={(e) => {
                      setDataFim(e.target.value);
                      limparErroCampo('dataFim');
                    }}
                    aria-invalid={Boolean(errosCampos.dataFim)}
                    aria-describedby={errosCampos.dataFim ? `${idPrefix}-fim-err` : undefined}
                    className={inputBaseClass}
                  />
                  {errosCampos.dataFim && (
                    <p id={`${idPrefix}-fim-err`} className="text-xs font-medium text-red-700">
                      {errosCampos.dataFim}
                    </p>
                  )}
                </div>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor={`${idPrefix}-desc-e`}
                  className="block text-sm font-medium text-stone-800"
                >
                  Descrição curta <span aria-hidden="true" className="text-red-600">*</span>
                </label>
                <textarea
                  id={`${idPrefix}-desc-e`}
                  name="descricaoCurta"
                  required
                  rows={3}
                  maxLength={500}
                  value={descricaoEvento}
                  onChange={(e) => {
                    setDescricaoEvento(e.target.value);
                    limparErroCampo('descricaoCurta');
                  }}
                  placeholder="Programação, atrações, entrada gratuita ou paga..."
                  aria-invalid={Boolean(errosCampos.descricaoCurta)}
                  aria-describedby={
                    errosCampos.descricaoCurta ? `${idPrefix}-desc-e-err` : undefined
                  }
                  className={`${inputBaseClass} min-h-[5.5rem] resize-y`}
                />
                {errosCampos.descricaoCurta && (
                  <p id={`${idPrefix}-desc-e-err`} className="text-xs font-medium text-red-700">
                    {errosCampos.descricaoCurta}
                  </p>
                )}
              </div>

              <div className="space-y-1">
                <label
                  htmlFor={`${idPrefix}-link`}
                  className="block text-sm font-medium text-stone-800"
                >
                  Link externo{' '}
                  <span className="text-xs font-normal text-stone-500">(opcional)</span>
                </label>
                <input
                  id={`${idPrefix}-link`}
                  name="linkExterno"
                  type="url"
                  inputMode="url"
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  enterKeyHint="done"
                  maxLength={500}
                  value={linkExterno}
                  onChange={(e) => {
                    setLinkExterno(e.target.value);
                    limparErroCampo('linkExterno');
                  }}
                  placeholder="https://siteoficial.com.br"
                  aria-invalid={Boolean(errosCampos.linkExterno)}
                  aria-describedby={errosCampos.linkExterno ? `${idPrefix}-link-err` : undefined}
                  className={inputBaseClass}
                />
                {errosCampos.linkExterno && (
                  <p id={`${idPrefix}-link-err`} className="text-xs font-medium text-red-700">
                    {errosCampos.linkExterno}
                  </p>
                )}
              </div>
            </>
          )}

          {/* Seletor de fotos (até 3 fotos para Roteiro ou Evento) */}
          <div className="space-y-2 border-t border-stone-100 pt-3">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor={`${idPrefix}-fotos`}
                className="block text-sm font-medium text-stone-800"
              >
                📷 Fotos{' '}
                <span className="text-xs font-normal text-stone-500">
                  (opcional, até {MAX_FOTOS_POR_ITEM})
                </span>
              </label>
              <span className="text-xs font-medium text-stone-500 tabular-nums">
                {fotos.length}/{MAX_FOTOS_POR_ITEM}
              </span>
            </div>

            <input
              ref={fileInputRef}
              id={`${idPrefix}-fotos`}
              name="fotos"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              disabled={fotos.length >= MAX_FOTOS_POR_ITEM || isSubmitting}
              onChange={(e) => void handleSelecionarFotos(e)}
              aria-describedby={
                errosCampos.fotos ? `${idPrefix}-fotos-err` : `${idPrefix}-fotos-help`
              }
              className="sr-only"
            />

            {fotos.length < MAX_FOTOS_POR_ITEM && (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isSubmitting}
                className="flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-stone-300 bg-stone-50 px-3 py-2.5 text-sm font-medium text-stone-700 transition-colors hover:border-orange-400 hover:bg-orange-50/50 hover:text-orange-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600 disabled:opacity-50"
              >
                <span aria-hidden="true">🖼️</span>
                <span>
                  {fotos.length === 0
                    ? `Adicionar até ${MAX_FOTOS_POR_ITEM} fotos`
                    : `Adicionar mais fotos (${MAX_FOTOS_POR_ITEM - fotos.length} restante${MAX_FOTOS_POR_ITEM - fotos.length > 1 ? 's' : ''})`}
                </span>
              </button>
            )}

            {fotos.length > 0 && (
              <div className="grid grid-cols-3 gap-2">
                {fotos.map((foto, idx) => (
                  <div
                    key={foto.id}
                    className="relative aspect-[4/3] overflow-hidden rounded-lg border border-stone-200 bg-stone-100"
                  >
                    <img
                      src={foto.previewUrl}
                      alt={`Pré-visualização da foto ${idx + 1}`}
                      className={`h-full w-full object-cover ${
                        foto.status === 'uploading' ? 'opacity-60' : ''
                      }`}
                    />

                    {foto.status === 'uploading' && (
                      <div
                        className="absolute inset-0 flex items-center justify-center bg-black/35"
                        aria-label="Enviando foto"
                      >
                        <span className="inline-block size-5 animate-spin rounded-full border-2 border-white border-t-transparent" />
                      </div>
                    )}

                    {foto.status === 'error' && (
                      <div className="absolute inset-x-0 bottom-0 bg-red-700/90 px-1.5 py-1 text-[10px] font-semibold leading-tight text-white">
                        {foto.error ?? 'Erro no envio'}
                      </div>
                    )}

                    {foto.status === 'done' && (
                      <span
                        className="absolute bottom-1 left-1 rounded-full bg-emerald-600/90 px-1.5 py-0.5 text-[10px] font-bold text-white"
                        aria-label="Foto enviada"
                      >
                        ✓
                      </span>
                    )}

                    <button
                      type="button"
                      onClick={() => removerFoto(foto.id)}
                      disabled={isSubmitting}
                      aria-label={`Remover foto ${idx + 1}`}
                      className="absolute right-1 top-1 inline-flex size-6 cursor-pointer items-center justify-center rounded-full bg-stone-900/80 text-xs font-bold text-white hover:bg-red-600 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-white disabled:opacity-50"
                    >
                      ✕
                    </button>
                  </div>
                ))}
              </div>
            )}

            {errosCampos.fotos ? (
              <p id={`${idPrefix}-fotos-err`} className="text-xs font-medium text-red-700">
                {errosCampos.fotos}
              </p>
            ) : (
              <p id={`${idPrefix}-fotos-help`} className="text-xs text-stone-500">
                JPG, PNG ou WebP — otimizadas automaticamente para carregamento rápido no celular.
              </p>
            )}
          </div>
        </div>

        {/* Rodapé com ações */}
        <div className="flex shrink-0 items-center justify-end gap-2 border-t border-stone-200 bg-stone-50 px-4 py-3">
          <button
            type="button"
            onClick={() => !ocupacaoBloqueada && onClose()}
            disabled={ocupacaoBloqueada}
            className="min-h-11 cursor-pointer rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm font-medium text-stone-700 hover:bg-stone-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600 disabled:opacity-50"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={ocupacaoBloqueada}
            aria-busy={ocupacaoBloqueada}
            className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg bg-orange-600 px-4 py-2 text-sm font-semibold text-white hover:bg-orange-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600 disabled:cursor-wait disabled:opacity-70"
          >
            {ocupacaoBloqueada && (
              <span
                className="inline-block size-4 animate-spin rounded-full border-2 border-white border-t-transparent"
                aria-hidden="true"
              />
            )}
            <span>
              {temFotoEnviando
                ? 'Enviando fotos...'
                : isSubmitting
                  ? 'Publicando...'
                  : tipo === 'roteiros'
                    ? 'Publicar Roteiro'
                    : 'Publicar Evento'}
            </span>
          </button>
        </div>
      </form>
    </dialog>
  );
}
