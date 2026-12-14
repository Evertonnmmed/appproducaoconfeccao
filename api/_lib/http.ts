// Helpers HTTP compartilhados pelas Vercel Serverless Functions.
// Tipos mínimos compatíveis com @vercel/node, sem depender do pacote.

export interface ApiRequest {
  method?: string;
  url?: string;
  headers: Record<string, string | string[] | undefined>;
  query: Record<string, string | string[] | undefined>;
  body?: unknown;
}

export interface ApiResponse {
  status(code: number): ApiResponse;
  json(body: unknown): void;
  setHeader(name: string, value: string): void;
}

export type ApiHandler = (req: ApiRequest, res: ApiResponse) => Promise<void> | void;

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function sendJson(res: ApiResponse, status: number, body: unknown): void {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.status(status).json(body);
}

/** Envolve o handler com tratamento de erro consistente (sem vazar detalhes internos). */
export function withErrorHandling(handler: ApiHandler): ApiHandler {
  return async (req, res) => {
    try {
      await handler(req, res);
    } catch (err) {
      if (err instanceof HttpError) {
        sendJson(res, err.status, { error: err.message });
        return;
      }
      console.error('Erro interno na API:', err);
      sendJson(res, 500, { error: 'Erro interno do servidor.' });
    }
  };
}

export function requireMethod(req: ApiRequest, allowed: string[]): string {
  const method = (req.method || 'GET').toUpperCase();
  if (!allowed.includes(method)) {
    throw new HttpError(405, `Método ${method} não permitido.`);
  }
  return method;
}

/** Lê o corpo JSON já parseado pela Vercel, com limite de tamanho defensivo. */
export function readBody(req: ApiRequest): Record<string, unknown> {
  const body = req.body;
  if (body === undefined || body === null || body === '') return {};
  if (typeof body === 'string') {
    if (body.length > 4_000_000) throw new HttpError(413, 'Payload muito grande.');
    try {
      const parsed = JSON.parse(body);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      throw new HttpError(400, 'Corpo da requisição não é um JSON válido.');
    }
    throw new HttpError(400, 'Corpo da requisição inválido.');
  }
  if (typeof body === 'object' && !Array.isArray(body)) {
    return body as Record<string, unknown>;
  }
  throw new HttpError(400, 'Corpo da requisição inválido.');
}

/** Extrai e valida um id numérico positivo da query (segmento [id]). */
export function readId(req: ApiRequest, param = 'id'): number {
  const raw = req.query[param];
  const value = Array.isArray(raw) ? raw[0] : raw;
  const id = Number(value);
  if (!value || !Number.isInteger(id) || id <= 0) {
    throw new HttpError(400, 'Identificador inválido.');
  }
  return id;
}
