/**
 * Tipos e interfaces compartilhados entre o cliente (React) e o servidor (Express)
 * do aplicativo Devvit ("Roteiros Fora do Óbvio" e "Calendário Estadual").
 */

// ============================================================================
// Tipos Gerais e Navegação
// ============================================================================

/** Abas principais exibidas dentro do post interativo no Reddit. */
export type AppTab = 'roteiros' | 'calendario';

/** Limite máximo de fotos permitidas por roteiro ou evento. */
export const MAX_FOTOS_POR_ITEM = 3;

/** Representação básica do usuário autenticado do Reddit (fornecida pelo Devvit). */
export interface UsuarioReddit {
  /** ID único do usuário no Reddit (ex: "t2_abc123"). */
  id: string;
  /** Username do Reddit sem o prefixo "u/" (ex: "viajante_mg"). */
  username: string;
}

// ============================================================================
// Domínio: Roteiros Fora do Óbvio
// ============================================================================

export const CATEGORIAS_ROTEIRO = [
  'Trilha',
  'Cachoeira',
  'Gastronomia',
  'Cultura',
  'Mirante',
  'Outro',
] as const;

export type CategoriaRoteiro = (typeof CATEGORIAS_ROTEIRO)[number];

/** Item da aba "Roteiros Fora do Óbvio". */
export interface RoteiroItem {
  /** Identificador único do roteiro (ex: UUID ou ID gerado pelo servidor). */
  id: string;
  /** Título chamativo do roteiro/lugar. */
  titulo: string;
  /** Cidade ou região do estado (ex: "Carrancas", "Serra do Cipó"). */
  cidadeRegiao: string;
  /** Categoria do roteiro. */
  categoria: CategoriaRoteiro;
  /** Descrição curta explicando o que torna o lugar especial. */
  descricaoCurta: string;
  /** Dica prática de quem já foi (ex: "melhor ir cedo", "precisa de 4x4"). */
  dicaDeOuro: string;
  /** URLs de até 3 fotos hospedadas no CDN do Reddit associadas ao roteiro. */
  fotos?: string[];
  /** Username do autor no Reddit. */
  autor: string;
  /** Contagem total de votos "Recomendo". */
  votos: number;
  /** Lista de IDs de usuários do Reddit que já votaram "Recomendo". */
  usuariosQueVotaram: string[];
  /** Data/hora de criação em formato ISO 8601. */
  criadoEm: string;
}

// ============================================================================
// Domínio: Calendário Estadual
// ============================================================================

export const CATEGORIAS_EVENTO = [
  'Festa Típica',
  'Festival',
  'Feira',
  'Show',
  'Encontro',
  'Outro',
] as const;

export type CategoriaEvento = (typeof CATEGORIAS_EVENTO)[number];

/** Item da aba "Calendário Estadual". */
export interface EventoItem {
  /** Identificador único do evento. */
  id: string;
  /** Nome oficial ou popular do evento. */
  nome: string;
  /** Cidade ou região onde o evento acontece. */
  cidadeRegiao: string;
  /** Data (ou data/hora) de início em formato ISO 8601 (ex: "2026-07-15"). */
  dataInicio: string;
  /** Data (ou data/hora) de término em formato ISO 8601, quando houver mais de um dia. */
  dataFim?: string;
  /** Categoria do evento. */
  categoria: CategoriaEvento;
  /** Resumo curto do evento. */
  descricaoCurta: string;
  /** Link externo opcional para ingressos, programação ou página oficial. */
  linkExterno?: string;
  /** URLs de até 3 fotos hospedadas no CDN do Reddit associadas ao evento. */
  fotos?: string[];
  /** Username do autor no Reddit que cadastrou o evento. */
  autor: string;
  /** Contagem total de confirmações "Eu vou". */
  confirmados: number;
  /** Lista de IDs de usuários do Reddit que confirmaram presença ("Eu vou"). */
  usuariosConfirmados: string[];
  /** Data/hora de criação em formato ISO 8601. */
  criadoEm: string;
}

// ============================================================================
// Envelope Padrão da API (Express <-> React)
// ============================================================================

/** Resposta padronizada para erros da API. */
export interface ApiErrorResponse {
  status: 'error';
  message: string;
  code?: string;
  /** Erros de validação por campo (ex: { titulo: "Campo obrigatório" }). */
  details?: Record<string, string>;
}

/** Resposta padronizada para sucesso da API. */
export interface ApiSuccessResponse<T> {
  status: 'success';
  data: T;
}

/** União discriminada para respostas tipadas dos endpoints Express. */
export type ApiResponse<T> = ApiSuccessResponse<T> | ApiErrorResponse;

// ============================================================================
// API: Inicialização (GET /api/init)
// ============================================================================

/** Payload de resposta para carregamento inicial do app dentro do post. */
export interface InitResponse {
  /** Username do usuário logado no Reddit (ou `null` quando visitante deslogado). */
  username: string | null;
  /** ID do usuário autenticado no Reddit para destacar votos e presenças na UI. */
  usuarioAtualId?: string;
  /** Lista de roteiros cadastrados, ordenados por relevância (votos). */
  roteiros: RoteiroItem[];
  /** Lista de eventos futuros, ordenados cronologicamente por data de início. */
  eventos: EventoItem[];
}

// ============================================================================
// API: Roteiros ("Roteiros Fora do Óbvio")
// ============================================================================

/** Parâmetros opcionais de filtro e ordenação para GET /api/roteiros. */
export interface ListarRoteirosQuery {
  categoria?: CategoriaRoteiro;
  cidadeRegiao?: string;
  busca?: string;
  ordenarPor?: 'votos' | 'recentes';
}

/** Payload de resposta para listagem de roteiros. */
export interface ListarRoteirosResponse {
  itens: RoteiroItem[];
  total: number;
  /** ID do usuário autenticado para facilitar o destaque dos itens já votados. */
  usuarioAtualId?: string;
}

/** Corpo da requisição para POST /api/roteiros (autor e votos são definidos no servidor). */
export interface CriarRoteiroRequest {
  titulo: string;
  cidadeRegiao: string;
  categoria: CategoriaRoteiro;
  descricaoCurta: string;
  dicaDeOuro: string;
  /** URLs das fotos já enviadas via POST /api/upload-foto (máximo 3). */
  fotos?: string[];
}

/** Payload de resposta após criação de um novo roteiro. */
export interface CriarRoteiroResponse {
  item: RoteiroItem;
}

/** Dados da requisição para votar/desvotar ("Recomendo") em um roteiro. */
export interface VotarRoteiroRequest {
  roteiroId: string;
}

/** Payload de resposta após alternar o voto "Recomendo" em um roteiro. */
export interface VotarRoteiroResponse {
  roteiroId: string;
  votos: number;
  /** Indica se o usuário atual passou a recomendar (`true`) ou removeu o voto (`false`). */
  votou: boolean;
  usuariosQueVotaram: string[];
}

// ============================================================================
// API: Eventos ("Calendário Estadual")
// ============================================================================

/** Parâmetros opcionais de filtro e ordenação para GET /api/eventos. */
export interface ListarEventosQuery {
  categoria?: CategoriaEvento;
  cidadeRegiao?: string;
  /** Filtro de mês no formato "YYYY-MM" (ex: "2026-07"). */
  mes?: string;
  /** Quando `true`, retorna apenas eventos ainda não encerrados. */
  apenasFuturos?: boolean;
  busca?: string;
  ordenarPor?: 'data' | 'confirmados' | 'recentes';
}

/** Payload de resposta para listagem de eventos. */
export interface ListarEventosResponse {
  itens: EventoItem[];
  total: number;
  /** ID do usuário autenticado para facilitar o destaque dos eventos confirmados. */
  usuarioAtualId?: string;
}

/** Corpo da requisição para POST /api/eventos (autor e confirmados são definidos no servidor). */
export interface CriarEventoRequest {
  nome: string;
  cidadeRegiao: string;
  dataInicio: string;
  dataFim?: string;
  categoria: CategoriaEvento;
  descricaoCurta: string;
  linkExterno?: string;
  /** URLs das fotos já enviadas via POST /api/upload-foto (máximo 3). */
  fotos?: string[];
}

/** Payload de resposta após criação de um novo evento. */
export interface CriarEventoResponse {
  item: EventoItem;
}

/** Dados da requisição para confirmar/cancelar presença ("Eu vou") em um evento. */
export interface ConfirmarEventoRequest {
  eventoId: string;
}

/** Payload de resposta após alternar a confirmação "Eu vou" em um evento. */
export interface ConfirmarEventoResponse {
  eventoId: string;
  confirmados: number;
  /** Indica se o usuário atual confirmou presença (`true`) ou cancelou (`false`). */
  confirmado: boolean;
  usuariosConfirmados: string[];
}

// ============================================================================
// API: Upload de Fotos (POST /api/upload-foto)
// ============================================================================

/** Corpo da requisição para enviar uma foto em Data URL (JPEG, PNG ou WebP). */
export interface UploadFotoRequest {
  dataUrl: string;
}

/** Payload de resposta com a URL hospedada no CDN do Reddit (`i.redd.it`). */
export interface UploadFotoResponse {
  mediaId: string;
  mediaUrl: string;
}
