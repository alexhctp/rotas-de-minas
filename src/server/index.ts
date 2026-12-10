import { randomUUID } from 'node:crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import {
  context,
  createServer,
  getServerPort,
  media,
  reddit,
  redis,
} from '@devvit/web/server';
import {
  CATEGORIAS_EVENTO,
  CATEGORIAS_ROTEIRO,
  MAX_FOTOS_POR_ITEM,
  type ApiErrorResponse,
  type ApiResponse,
  type CategoriaEvento,
  type CategoriaRoteiro,
  type ConfirmarEventoResponse,
  type CriarEventoRequest,
  type CriarEventoResponse,
  type CriarRoteiroRequest,
  type CriarRoteiroResponse,
  type EventoItem,
  type InitResponse,
  type RoteiroItem,
  type UploadFotoResponse,
  type VotarRoteiroResponse,
} from '../shared/types';

// ============================================================================
// Constantes e Chaves do Redis
// ============================================================================

const REDIS_KEYS = {
  ROTEIROS: 'rotas_de_minas:roteiros',
  EVENTOS: 'rotas_de_minas:eventos',
} as const;

const LIMITES = {
  TITULO_MAX: 120,
  NOME_EVENTO_MAX: 120,
  CIDADE_MAX: 80,
  DESCRICAO_MAX: 500,
  DICA_MAX: 280,
  LINK_MAX: 500,
  FOTO_DATA_URL_MAX_BYTES: 3 * 1024 * 1024,
} as const;

const DATA_URL_IMAGEM_REGEX = /^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=]+)$/;

// ============================================================================
// Utilitários de Resposta HTTP
// ============================================================================

function sendSuccess<T>(res: Response<ApiResponse<T>>, data: T, statusCode = 200): void {
  res.status(statusCode).json({
    status: 'success',
    data,
  });
}

function sendError(
  res: Response<ApiErrorResponse>,
  statusCode: number,
  message: string,
  code?: string,
  details?: Record<string, string>
): void {
  res.status(statusCode).json({
    status: 'error',
    message,
    ...(code ? { code } : {}),
    ...(details && Object.keys(details).length > 0 ? { details } : {}),
  });
}

// ============================================================================
// Utilitários de Data, Parsing e Autenticação
// ============================================================================

function addDaysIsoDate(daysFromToday: number): string {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + daysFromToday);
  return date.toISOString().slice(0, 10);
}

/**
 * Converte uma data ISO ("YYYY-MM-DD" ou timestamp completo) para milissegundos.
 * Para datas sem horário e `asEndOfDay = true`, considera o fim do dia (23:59:59.999 UTC)
 * para manter eventos que acontecem hoje visíveis na lista de futuros.
 */
function parseDateMs(value: string, asEndOfDay = false): number {
  const isDateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value);
  if (isDateOnly) {
    return Date.parse(asEndOfDay ? `${value}T23:59:59.999Z` : `${value}T00:00:00.000Z`);
  }
  return Date.parse(value);
}

function isEventoFuturo(evento: EventoItem, agoraMs = Date.now()): boolean {
  const referencia = evento.dataFim || evento.dataInicio;
  const fimMs = parseDateMs(referencia, true);
  return !Number.isNaN(fimMs) && fimMs >= agoraMs;
}

function safeParseJson<T>(raw: string): T | null {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

async function obterUsuarioLogado(): Promise<{ userId: string; username: string } | null> {
  const username = await reddit.getCurrentUsername();
  if (!username) {
    return null;
  }

  return {
    userId: context.userId ?? username,
    username,
  };
}

// ============================================================================
// Seed Inicial (Demonstração quando o Redis estiver vazio)
// ============================================================================

function criarRoteirosExemplo(): RoteiroItem[] {
  const agora = new Date().toISOString();

  return [
    {
      id: 'seed-roteiro-carrancas',
      titulo: 'Complexo da Zilda e Gruta do Índio',
      cidadeRegiao: 'Carrancas - Campo das Vertentes',
      categoria: 'Cachoeira',
      descricaoCurta:
        'Sequência de poços de água cristalina, escorregador natural em pedra e pequenas grutas cercadas por cerrado preservado.',
      dicaDeOuro:
        'Chegue antes das 9h nos fins de semana e leve calçado antiderrapante para atravessar os trechos de pedra molhada.',
      autor: 'explorador_mg',
      votos: 2,
      usuariosQueVotaram: ['seed_u1', 'seed_u2'],
      criadoEm: agora,
    },
    {
      id: 'seed-roteiro-canastra',
      titulo: 'Rota das Queijarias Artesanais da Serra',
      cidadeRegiao: 'São Roque de Minas - Serra da Canastra',
      categoria: 'Gastronomia',
      descricaoCurta:
        'Percurso por propriedades familiares produtoras de queijo artesanal curado na tábua, com degustação e vista panorâmica da serra.',
      dicaDeOuro:
        'Combine a visita pela manhã diretamente com os produtores; em época de chuva, prefira carro alto ou 4x4 nas estradas de terra.',
      autor: 'queijo_e_cafe',
      votos: 1,
      usuariosQueVotaram: ['seed_u1'],
      criadoEm: agora,
    },
  ];
}

function criarEventosExemplo(): EventoItem[] {
  const agora = new Date().toISOString();

  return [
    {
      id: 'seed-evento-festival-serra',
      nome: 'Festival de Sabores e Música da Serra',
      cidadeRegiao: 'Tiradentes - Campos das Vertentes',
      dataInicio: addDaysIsoDate(15),
      dataFim: addDaysIsoDate(17),
      categoria: 'Festival',
      descricaoCurta:
        'Três dias de cozinha regional ao ar livre, oficinas gastronômicas, cervejas artesanais e apresentações musicais nas praças históricas.',
      linkExterno: 'https://www.reddit.com',
      autor: 'agenda_estadual',
      confirmados: 2,
      usuariosConfirmados: ['seed_u1', 'seed_u2'],
      criadoEm: agora,
    },
    {
      id: 'seed-evento-feira-cafe',
      nome: 'Feira de Café Especial e Artesanato do Sul',
      cidadeRegiao: 'São Lourenço - Circuito das Águas',
      dataInicio: addDaysIsoDate(30),
      categoria: 'Feira',
      descricaoCurta:
        'Encontro de pequenos cafeicultores com degustação guiada de microlotes, cerâmica local e programação cultural gratuita.',
      autor: 'cafe_do_sul',
      confirmados: 1,
      usuariosConfirmados: ['seed_u2'],
      criadoEm: agora,
    },
  ];
}

async function listarRoteirosComSeed(): Promise<RoteiroItem[]> {
  let hash = await redis.hGetAll(REDIS_KEYS.ROTEIROS);

  if (Object.keys(hash).length === 0) {
    const seeds = criarRoteirosExemplo();
    const entries: Record<string, string> = {};
    for (const item of seeds) {
      entries[item.id] = JSON.stringify(item);
    }
    await redis.hSet(REDIS_KEYS.ROTEIROS, entries);
    hash = entries;
  }

  return Object.values(hash)
    .map((raw) => safeParseJson<RoteiroItem>(raw))
    .filter((item): item is RoteiroItem => item !== null)
    .sort((a, b) => b.votos - a.votos || Date.parse(b.criadoEm) - Date.parse(a.criadoEm));
}

async function listarEventosFuturosComSeed(): Promise<EventoItem[]> {
  let hash = await redis.hGetAll(REDIS_KEYS.EVENTOS);

  if (Object.keys(hash).length === 0) {
    const seeds = criarEventosExemplo();
    const entries: Record<string, string> = {};
    for (const item of seeds) {
      entries[item.id] = JSON.stringify(item);
    }
    await redis.hSet(REDIS_KEYS.EVENTOS, entries);
    hash = entries;
  }

  const agoraMs = Date.now();

  return Object.values(hash)
    .map((raw) => safeParseJson<EventoItem>(raw))
    .filter((item): item is EventoItem => item !== null && isEventoFuturo(item, agoraMs))
    .sort((a, b) => {
      const diffData = parseDateMs(a.dataInicio) - parseDateMs(b.dataInicio);
      return diffData !== 0 ? diffData : Date.parse(a.criadoEm) - Date.parse(b.criadoEm);
    });
}

// ============================================================================
// Validações de Entrada
// ============================================================================

type ValidationResult<T> =
  | { ok: true; data: T }
  | { ok: false; details: Record<string, string> };

function isCategoriaRoteiro(value: unknown): value is CategoriaRoteiro {
  return typeof value === 'string' && (CATEGORIAS_ROTEIRO as readonly string[]).includes(value);
}

function isCategoriaEvento(value: unknown): value is CategoriaEvento {
  return typeof value === 'string' && (CATEGORIAS_EVENTO as readonly string[]).includes(value);
}

function isValidHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function isValidHttpsUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function validarFotos(
  rawFotos: unknown
): { ok: true; fotos?: string[] } | { ok: false; message: string } {
  if (rawFotos === undefined || rawFotos === null) {
    return { ok: true };
  }

  if (!Array.isArray(rawFotos)) {
    return { ok: false, message: 'Formato inválido para a lista de fotos.' };
  }

  if (rawFotos.length > MAX_FOTOS_POR_ITEM) {
    return {
      ok: false,
      message: `Você pode anexar no máximo ${MAX_FOTOS_POR_ITEM} fotos por postagem.`,
    };
  }

  const fotosValidadas: string[] = [];
  for (const item of rawFotos) {
    if (typeof item !== 'string') {
      return { ok: false, message: 'Cada foto deve ser uma URL válida.' };
    }
    const url = item.trim();
    if (!url || url.length > LIMITES.LINK_MAX || !isValidHttpsUrl(url)) {
      return {
        ok: false,
        message: 'Uma ou mais fotos possuem URL inválida. Faça o upload novamente.',
      };
    }
    fotosValidadas.push(url);
  }

  return {
    ok: true,
    ...(fotosValidadas.length > 0 ? { fotos: fotosValidadas } : {}),
  };
}

function validarCriarRoteiro(body: unknown): ValidationResult<CriarRoteiroRequest> {
  if (!body || typeof body !== 'object') {
    return { ok: false, details: { body: 'Corpo da requisição inválido.' } };
  }

  const input = body as Record<string, unknown>;
  const details: Record<string, string> = {};

  const titulo = typeof input.titulo === 'string' ? input.titulo.trim() : '';
  const cidadeRegiao = typeof input.cidadeRegiao === 'string' ? input.cidadeRegiao.trim() : '';
  const descricaoCurta =
    typeof input.descricaoCurta === 'string' ? input.descricaoCurta.trim() : '';
  const dicaDeOuro = typeof input.dicaDeOuro === 'string' ? input.dicaDeOuro.trim() : '';

  if (!titulo) {
    details.titulo = 'O título do roteiro é obrigatório.';
  } else if (titulo.length > LIMITES.TITULO_MAX) {
    details.titulo = `O título deve ter no máximo ${LIMITES.TITULO_MAX} caracteres.`;
  }

  if (!cidadeRegiao) {
    details.cidadeRegiao = 'A cidade ou região é obrigatória.';
  } else if (cidadeRegiao.length > LIMITES.CIDADE_MAX) {
    details.cidadeRegiao = `A cidade/região deve ter no máximo ${LIMITES.CIDADE_MAX} caracteres.`;
  }

  if (!isCategoriaRoteiro(input.categoria)) {
    details.categoria = `Categoria inválida. Valores aceitos: ${CATEGORIAS_ROTEIRO.join(', ')}.`;
  }

  if (!descricaoCurta) {
    details.descricaoCurta = 'A descrição curta é obrigatória.';
  } else if (descricaoCurta.length > LIMITES.DESCRICAO_MAX) {
    details.descricaoCurta = `A descrição curta deve ter no máximo ${LIMITES.DESCRICAO_MAX} caracteres.`;
  }

  if (!dicaDeOuro) {
    details.dicaDeOuro = 'A dica de ouro é obrigatória.';
  } else if (dicaDeOuro.length > LIMITES.DICA_MAX) {
    details.dicaDeOuro = `A dica de ouro deve ter no máximo ${LIMITES.DICA_MAX} caracteres.`;
  }

  const validacaoFotos = validarFotos(input.fotos);
  if (!validacaoFotos.ok) {
    details.fotos = validacaoFotos.message;
  }

  if (Object.keys(details).length > 0) {
    return { ok: false, details };
  }

  return {
    ok: true,
    data: {
      titulo,
      cidadeRegiao,
      categoria: input.categoria as CategoriaRoteiro,
      descricaoCurta,
      dicaDeOuro,
      ...(validacaoFotos.ok && validacaoFotos.fotos ? { fotos: validacaoFotos.fotos } : {}),
    },
  };
}

function validarCriarEvento(body: unknown): ValidationResult<CriarEventoRequest> {
  if (!body || typeof body !== 'object') {
    return { ok: false, details: { body: 'Corpo da requisição inválido.' } };
  }

  const input = body as Record<string, unknown>;
  const details: Record<string, string> = {};

  const nome = typeof input.nome === 'string' ? input.nome.trim() : '';
  const cidadeRegiao = typeof input.cidadeRegiao === 'string' ? input.cidadeRegiao.trim() : '';
  const dataInicio = typeof input.dataInicio === 'string' ? input.dataInicio.trim() : '';
  const dataFimRaw = typeof input.dataFim === 'string' ? input.dataFim.trim() : '';
  const descricaoCurta =
    typeof input.descricaoCurta === 'string' ? input.descricaoCurta.trim() : '';
  const linkExternoRaw =
    typeof input.linkExterno === 'string' ? input.linkExterno.trim() : '';

  if (!nome) {
    details.nome = 'O nome do evento é obrigatório.';
  } else if (nome.length > LIMITES.NOME_EVENTO_MAX) {
    details.nome = `O nome do evento deve ter no máximo ${LIMITES.NOME_EVENTO_MAX} caracteres.`;
  }

  if (!cidadeRegiao) {
    details.cidadeRegiao = 'A cidade ou região é obrigatória.';
  } else if (cidadeRegiao.length > LIMITES.CIDADE_MAX) {
    details.cidadeRegiao = `A cidade/região deve ter no máximo ${LIMITES.CIDADE_MAX} caracteres.`;
  }

  const dataInicioMs = parseDateMs(dataInicio);
  if (!dataInicio) {
    details.dataInicio = 'A data de início é obrigatória.';
  } else if (Number.isNaN(dataInicioMs)) {
    details.dataInicio = 'Informe uma data de início válida no formato ISO (ex: 2026-07-15).';
  }

  let dataFim: string | undefined;
  if (dataFimRaw) {
    const dataFimMs = parseDateMs(dataFimRaw, true);
    if (Number.isNaN(dataFimMs)) {
      details.dataFim = 'Informe uma data de fim válida no formato ISO (ex: 2026-07-17).';
    } else if (!Number.isNaN(dataInicioMs) && dataFimMs < dataInicioMs) {
      details.dataFim = 'A data de fim não pode ser anterior à data de início.';
    } else {
      dataFim = dataFimRaw;
    }
  }

  if (!isCategoriaEvento(input.categoria)) {
    details.categoria = `Categoria inválida. Valores aceitos: ${CATEGORIAS_EVENTO.join(', ')}.`;
  }

  if (!descricaoCurta) {
    details.descricaoCurta = 'A descrição curta é obrigatória.';
  } else if (descricaoCurta.length > LIMITES.DESCRICAO_MAX) {
    details.descricaoCurta = `A descrição curta deve ter no máximo ${LIMITES.DESCRICAO_MAX} caracteres.`;
  }

  let linkExterno: string | undefined;
  if (linkExternoRaw) {
    if (linkExternoRaw.length > LIMITES.LINK_MAX) {
      details.linkExterno = `O link externo deve ter no máximo ${LIMITES.LINK_MAX} caracteres.`;
    } else if (!isValidHttpUrl(linkExternoRaw)) {
      details.linkExterno = 'Informe uma URL válida iniciando com http:// ou https://.';
    } else {
      linkExterno = linkExternoRaw;
    }
  }

  const validacaoFotos = validarFotos(input.fotos);
  if (!validacaoFotos.ok) {
    details.fotos = validacaoFotos.message;
  }

  if (Object.keys(details).length > 0) {
    return { ok: false, details };
  }

  return {
    ok: true,
    data: {
      nome,
      cidadeRegiao,
      dataInicio,
      ...(dataFim ? { dataFim } : {}),
      categoria: input.categoria as CategoriaEvento,
      descricaoCurta,
      ...(linkExterno ? { linkExterno } : {}),
      ...(validacaoFotos.ok && validacaoFotos.fotos ? { fotos: validacaoFotos.fotos } : {}),
    },
  };
}

// ============================================================================
// Criação de Post Interativo (Trigger de Instalação e Menu do Subreddit)
// ============================================================================

async function criarPostInterativo() {
  const { subredditName } = context;
  if (!subredditName) {
    throw new Error('subredditName não encontrado no contexto do Devvit.');
  }

  return reddit.submitCustomPost({
    subredditName,
    title: '🗺️ Rotas de Minas — Guia da Comunidade & Calendário Estadual',
    entry: 'default',
  });
}

// ============================================================================
// Aplicação Express e Rotas REST
// ============================================================================

const app = express();

app.use(express.json({ limit: '4mb' }));
app.use(express.urlencoded({ extended: true, limit: '4mb' }));
app.use(express.text({ limit: '4mb' }));

const router = express.Router();

/**
 * Trigger executado automaticamente ao instalar o app em um subreddit.
 */
router.post('/internal/on-app-install', async (_req: Request, res: Response) => {
  try {
    const post = await criarPostInterativo();
    res.json({
      status: 'success',
      message: `Post interativo criado em r/${context.subredditName} (id: ${post.id})`,
    });
  } catch (error) {
    console.error('[POST /internal/on-app-install] Erro ao criar post inicial:', error);
    res.status(400).json({
      status: 'error',
      message: 'Não foi possível criar o post interativo inicial.',
    });
  }
});

/**
 * Ação de menu do subreddit para moderadores criarem novos posts interativos.
 */
router.post('/internal/menu/post-create', async (_req: Request, res: Response) => {
  try {
    const post = await criarPostInterativo();
    res.json({
      navigateTo: `https://reddit.com/r/${context.subredditName}/comments/${post.id}`,
    });
  } catch (error) {
    console.error('[POST /internal/menu/post-create] Erro ao criar post:', error);
    res.status(400).json({
      showToast: 'Não foi possível criar o post do Guia Rotas de Minas.',
    });
  }
});

/**
 * 1. GET /api/init
 * Retorna o username atual do Reddit, a lista de roteiros e os eventos futuros
 * ordenados por data. Popula o Redis com exemplos iniciais caso esteja vazio.
 */
router.get('/api/init', async (_req: Request, res: Response<ApiResponse<InitResponse>>) => {
  try {
    const [usuario, roteiros, eventos] = await Promise.all([
      obterUsuarioLogado(),
      listarRoteirosComSeed(),
      listarEventosFuturosComSeed(),
    ]);

    sendSuccess(res, {
      username: usuario?.username ?? null,
      ...(usuario?.userId ? { usuarioAtualId: usuario.userId } : {}),
      roteiros,
      eventos,
    });
  } catch (error) {
    console.error('[GET /api/init] Erro ao inicializar dados:', error);
    sendError(res, 500, 'Não foi possível carregar os dados iniciais.', 'INIT_ERROR');
  }
});

/**
 * POST /api/upload-foto
 * Recebe uma imagem em Data URL (JPEG, PNG ou WebP), envia para o CDN do Reddit
 * via `@devvit/web/server` (`media.upload`) e retorna `mediaId` e `mediaUrl`.
 */
router.post(
  '/api/upload-foto',
  async (req: Request, res: Response<ApiResponse<UploadFotoResponse>>) => {
    try {
      const usuario = await obterUsuarioLogado();
      if (!usuario) {
        sendError(
          res,
          401,
          'Você precisa estar logado no Reddit para enviar fotos.',
          'UNAUTHORIZED'
        );
        return;
      }

      const body = req.body as Record<string, unknown> | undefined;
      const dataUrl = typeof body?.dataUrl === 'string' ? body.dataUrl.trim() : '';

      const match = DATA_URL_IMAGEM_REGEX.exec(dataUrl);
      if (!match) {
        sendError(
          res,
          400,
          'Formato de imagem inválido. Envie apenas JPG, PNG ou WebP.',
          'INVALID_IMAGE_FORMAT'
        );
        return;
      }

      const base64Data = match[2];
      const estimatedBytes = Math.ceil((base64Data.length * 3) / 4);
      if (estimatedBytes > LIMITES.FOTO_DATA_URL_MAX_BYTES) {
        sendError(
          res,
          400,
          'A imagem excede o limite de 3 MB após compressão. Tente outra foto.',
          'IMAGE_TOO_LARGE'
        );
        return;
      }

      const uploaded = await media.upload({
        url: dataUrl,
        type: 'image',
      });

      sendSuccess(
        res,
        {
          mediaId: uploaded.mediaId,
          mediaUrl: uploaded.mediaUrl,
        },
        201
      );
    } catch (error) {
      console.error('[POST /api/upload-foto] Erro ao fazer upload da imagem:', error);
      sendError(
        res,
        500,
        'Não foi possível enviar a foto para o Reddit. Tente novamente.',
        'UPLOAD_FOTO_ERROR'
      );
    }
  }
);

/**
 * 2. POST /api/roteiros
 * Cria um novo roteiro associado ao username atual, salva no Redis e retorna o item criado.
 */
router.post(
  '/api/roteiros',
  async (req: Request, res: Response<ApiResponse<CriarRoteiroResponse>>) => {
    try {
      const usuario = await obterUsuarioLogado();
      if (!usuario) {
        sendError(
          res,
          401,
          'Você precisa estar logado no Reddit para cadastrar um roteiro.',
          'UNAUTHORIZED'
        );
        return;
      }

      const validacao = validarCriarRoteiro(req.body);
      if (!validacao.ok) {
        sendError(
          res,
          400,
          'Dados inválidos para cadastro de roteiro.',
          'VALIDATION_ERROR',
          validacao.details
        );
        return;
      }

      const novoRoteiro: RoteiroItem = {
        id: randomUUID(),
        ...validacao.data,
        autor: usuario.username,
        votos: 0,
        usuariosQueVotaram: [],
        criadoEm: new Date().toISOString(),
      };

      await redis.hSet(REDIS_KEYS.ROTEIROS, {
        [novoRoteiro.id]: JSON.stringify(novoRoteiro),
      });

      sendSuccess(res, { item: novoRoteiro }, 201);
    } catch (error) {
      console.error('[POST /api/roteiros] Erro ao criar roteiro:', error);
      sendError(res, 500, 'Erro interno ao salvar o roteiro.', 'CREATE_ROTEIRO_ERROR');
    }
  }
);

/**
 * 3. POST /api/roteiros/:id/vote
 * Alterna o voto ("Recomendo") do usuário atual no roteiro e retorna a nova contagem.
 */
router.post(
  '/api/roteiros/:id/vote',
  async (req: Request<{ id: string }>, res: Response<ApiResponse<VotarRoteiroResponse>>) => {
    try {
      const usuario = await obterUsuarioLogado();
      if (!usuario) {
        sendError(
          res,
          401,
          'Você precisa estar logado no Reddit para votar em um roteiro.',
          'UNAUTHORIZED'
        );
        return;
      }

      const roteiroId = req.params.id?.trim();
      if (!roteiroId) {
        sendError(res, 400, 'ID do roteiro inválido.', 'INVALID_ID');
        return;
      }

      const raw = await redis.hGet(REDIS_KEYS.ROTEIROS, roteiroId);
      if (!raw) {
        sendError(res, 404, 'Roteiro não encontrado.', 'NOT_FOUND');
        return;
      }

      const roteiro = safeParseJson<RoteiroItem>(raw);
      if (!roteiro) {
        sendError(res, 500, 'Dados corrompidos para o roteiro solicitado.', 'DATA_CORRUPTED');
        return;
      }

      const jaVotou = roteiro.usuariosQueVotaram.includes(usuario.userId);
      const usuariosQueVotaram = jaVotou
        ? roteiro.usuariosQueVotaram.filter((id) => id !== usuario.userId)
        : [...roteiro.usuariosQueVotaram, usuario.userId];

      const roteiroAtualizado: RoteiroItem = {
        ...roteiro,
        usuariosQueVotaram,
        votos: usuariosQueVotaram.length,
      };

      await redis.hSet(REDIS_KEYS.ROTEIROS, {
        [roteiroId]: JSON.stringify(roteiroAtualizado),
      });

      sendSuccess(res, {
        roteiroId,
        votos: roteiroAtualizado.votos,
        votou: !jaVotou,
        usuariosQueVotaram: roteiroAtualizado.usuariosQueVotaram,
      });
    } catch (error) {
      console.error('[POST /api/roteiros/:id/vote] Erro ao alternar voto:', error);
      sendError(res, 500, 'Erro interno ao registrar o voto.', 'VOTE_ROTEIRO_ERROR');
    }
  }
);

/**
 * 4. POST /api/eventos
 * Cria um novo evento estadual associado ao username atual, salva no Redis e retorna o item criado.
 */
router.post(
  '/api/eventos',
  async (req: Request, res: Response<ApiResponse<CriarEventoResponse>>) => {
    try {
      const usuario = await obterUsuarioLogado();
      if (!usuario) {
        sendError(
          res,
          401,
          'Você precisa estar logado no Reddit para cadastrar um evento.',
          'UNAUTHORIZED'
        );
        return;
      }

      const validacao = validarCriarEvento(req.body);
      if (!validacao.ok) {
        sendError(
          res,
          400,
          'Dados inválidos para cadastro de evento.',
          'VALIDATION_ERROR',
          validacao.details
        );
        return;
      }

      const novoEvento: EventoItem = {
        id: randomUUID(),
        ...validacao.data,
        autor: usuario.username,
        confirmados: 0,
        usuariosConfirmados: [],
        criadoEm: new Date().toISOString(),
      };

      await redis.hSet(REDIS_KEYS.EVENTOS, {
        [novoEvento.id]: JSON.stringify(novoEvento),
      });

      sendSuccess(res, { item: novoEvento }, 201);
    } catch (error) {
      console.error('[POST /api/eventos] Erro ao criar evento:', error);
      sendError(res, 500, 'Erro interno ao salvar o evento.', 'CREATE_EVENTO_ERROR');
    }
  }
);

/**
 * 5. POST /api/eventos/:id/rsvp
 * Alterna a confirmação de presença ("Eu vou") do usuário atual no evento e retorna a nova contagem.
 */
router.post(
  '/api/eventos/:id/rsvp',
  async (req: Request<{ id: string }>, res: Response<ApiResponse<ConfirmarEventoResponse>>) => {
    try {
      const usuario = await obterUsuarioLogado();
      if (!usuario) {
        sendError(
          res,
          401,
          'Você precisa estar logado no Reddit para confirmar presença.',
          'UNAUTHORIZED'
        );
        return;
      }

      const eventoId = req.params.id?.trim();
      if (!eventoId) {
        sendError(res, 400, 'ID do evento inválido.', 'INVALID_ID');
        return;
      }

      const raw = await redis.hGet(REDIS_KEYS.EVENTOS, eventoId);
      if (!raw) {
        sendError(res, 404, 'Evento não encontrado.', 'NOT_FOUND');
        return;
      }

      const evento = safeParseJson<EventoItem>(raw);
      if (!evento) {
        sendError(res, 500, 'Dados corrompidos para o evento solicitado.', 'DATA_CORRUPTED');
        return;
      }

      const jaConfirmou = evento.usuariosConfirmados.includes(usuario.userId);
      const usuariosConfirmados = jaConfirmou
        ? evento.usuariosConfirmados.filter((id) => id !== usuario.userId)
        : [...evento.usuariosConfirmados, usuario.userId];

      const eventoAtualizado: EventoItem = {
        ...evento,
        usuariosConfirmados,
        confirmados: usuariosConfirmados.length,
      };

      await redis.hSet(REDIS_KEYS.EVENTOS, {
        [eventoId]: JSON.stringify(eventoAtualizado),
      });

      sendSuccess(res, {
        eventoId,
        confirmados: eventoAtualizado.confirmados,
        confirmado: !jaConfirmou,
        usuariosConfirmados: eventoAtualizado.usuariosConfirmados,
      });
    } catch (error) {
      console.error('[POST /api/eventos/:id/rsvp] Erro ao alternar RSVP:', error);
      sendError(res, 500, 'Erro interno ao atualizar a confirmação de presença.', 'RSVP_EVENTO_ERROR');
    }
  }
);

app.use(router);

// Middleware de tratamento de JSON malformado e erros inesperados
app.use((err: unknown, _req: Request, res: Response<ApiErrorResponse>, _next: NextFunction) => {
  if (err instanceof SyntaxError && 'body' in err) {
    sendError(res, 400, 'JSON inválido no corpo da requisição.', 'INVALID_JSON');
    return;
  }

  console.error('[Express] Erro não tratado:', err);
  sendError(res, 500, 'Erro interno do servidor.', 'INTERNAL_SERVER_ERROR');
});

// ============================================================================
// Inicialização do Servidor Devvit
// ============================================================================

const port = getServerPort();
const server = createServer(app);

server.on('error', (err) => {
  console.error(`[Server] Erro no servidor: ${err.stack ?? err.message}`);
});

server.listen(port);
