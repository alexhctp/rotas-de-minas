import type {
  ApiErrorResponse,
  ApiResponse,
  ConfirmarEventoResponse,
  CriarEventoRequest,
  CriarEventoResponse,
  CriarRoteiroRequest,
  CriarRoteiroResponse,
  InitResponse,
  UploadFotoRequest,
  UploadFotoResponse,
  VotarRoteiroResponse,
} from '../shared/types';

export class ApiClientError extends Error {
  readonly statusCode: number;
  readonly code?: string;
  readonly details?: Record<string, string>;

  constructor(
    message: string,
    statusCode: number,
    code?: string,
    details?: Record<string, string>
  ) {
    super(message);
    this.name = 'ApiClientError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  let response: Response;

  try {
    response = await fetch(url, {
      ...init,
      headers: {
        Accept: 'application/json',
        ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
        ...init?.headers,
      },
    });
  } catch {
    throw new ApiClientError(
      'Falha de conexão com o servidor. Verifique sua internet e tente novamente.',
      0,
      'NETWORK_ERROR'
    );
  }

  let payload: ApiResponse<T> | null = null;
  try {
    payload = (await response.json()) as ApiResponse<T>;
  } catch {
    payload = null;
  }

  if (!response.ok || !payload || payload.status === 'error') {
    const errPayload = payload && payload.status === 'error' ? (payload as ApiErrorResponse) : null;
    throw new ApiClientError(
      errPayload?.message ?? 'Ocorreu um erro inesperado ao comunicar com o servidor.',
      response.status,
      errPayload?.code,
      errPayload?.details
    );
  }

  return payload.data;
}

export function fetchInitData(signal?: AbortSignal): Promise<InitResponse> {
  return requestJson<InitResponse>('/api/init', { method: 'GET', signal });
}

export function criarRoteiro(dados: CriarRoteiroRequest): Promise<CriarRoteiroResponse> {
  return requestJson<CriarRoteiroResponse>('/api/roteiros', {
    method: 'POST',
    body: JSON.stringify(dados),
  });
}

export function votarRoteiro(roteiroId: string): Promise<VotarRoteiroResponse> {
  return requestJson<VotarRoteiroResponse>(
    `/api/roteiros/${encodeURIComponent(roteiroId)}/vote`,
    { method: 'POST' }
  );
}

export function criarEvento(dados: CriarEventoRequest): Promise<CriarEventoResponse> {
  return requestJson<CriarEventoResponse>('/api/eventos', {
    method: 'POST',
    body: JSON.stringify(dados),
  });
}

export function confirmarEvento(eventoId: string): Promise<ConfirmarEventoResponse> {
  return requestJson<ConfirmarEventoResponse>(
    `/api/eventos/${encodeURIComponent(eventoId)}/rsvp`,
    { method: 'POST' }
  );
}

export function uploadFoto(dados: UploadFotoRequest): Promise<UploadFotoResponse> {
  return requestJson<UploadFotoResponse>('/api/upload-foto', {
    method: 'POST',
    body: JSON.stringify(dados),
  });
}
