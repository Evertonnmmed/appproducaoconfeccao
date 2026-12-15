import { HttpError } from './http.js';

// Validação de entrada por whitelist: somente os campos declarados são
// aceitos, com tipo e tamanho verificados. Nada do body cru vai para o banco.

export type FieldType = 'string' | 'number' | 'integer' | 'date' | 'datetime' | 'image' | 'json';

export interface FieldSpec {
  type: FieldType;
  required?: boolean;
  maxLength?: number;
  min?: number;
  max?: number;
  enum?: string[];
  default?: unknown;
}

export type FieldSpecs = Record<string, FieldSpec>;

const MAX_IMAGE_LENGTH = 3_000_000; // ~2,2 MB de imagem em base64
const MAX_JSON_LENGTH = 65_536; // 64 KB de JSON serializado (ex.: details da OP)
const DATE_RE = /^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?$/;

function validateValue(field: string, spec: FieldSpec, value: unknown): unknown {
  if (value === null || value === undefined || value === '') {
    if (spec.required) throw new HttpError(400, `Campo obrigatório ausente: ${field}.`);
    return spec.default !== undefined ? spec.default : null;
  }

  switch (spec.type) {
    case 'string':
    case 'image': {
      if (typeof value !== 'string') {
        throw new HttpError(400, `Campo ${field} deve ser texto.`);
      }
      const max = spec.maxLength ?? (spec.type === 'image' ? MAX_IMAGE_LENGTH : 500);
      if (value.length > max) {
        throw new HttpError(400, `Campo ${field} excede o tamanho máximo (${max} caracteres).`);
      }
      if (spec.type === 'image' && value !== '' && !/^(data:image\/|https?:\/\/)/.test(value)) {
        throw new HttpError(400, `Campo ${field} deve ser uma imagem válida.`);
      }
      const trimmed = spec.type === 'string' ? value.trim() : value;
      if (spec.required && trimmed === '') {
        throw new HttpError(400, `Campo obrigatório ausente: ${field}.`);
      }
      if (spec.enum && !spec.enum.includes(trimmed)) {
        throw new HttpError(400, `Valor inválido para ${field}.`);
      }
      return trimmed;
    }
    case 'number':
    case 'integer': {
      const num = typeof value === 'number' ? value : Number(value);
      if (!Number.isFinite(num)) {
        throw new HttpError(400, `Campo ${field} deve ser um número.`);
      }
      if (spec.type === 'integer' && !Number.isInteger(num)) {
        throw new HttpError(400, `Campo ${field} deve ser um número inteiro.`);
      }
      if (spec.min !== undefined && num < spec.min) {
        throw new HttpError(400, `Campo ${field} abaixo do mínimo (${spec.min}).`);
      }
      if (spec.max !== undefined && num > spec.max) {
        throw new HttpError(400, `Campo ${field} acima do máximo (${spec.max}).`);
      }
      return num;
    }
    case 'date':
    case 'datetime': {
      if (typeof value !== 'string' || !DATE_RE.test(value) || Number.isNaN(Date.parse(value))) {
        throw new HttpError(400, `Campo ${field} deve ser uma data válida.`);
      }
      return value;
    }
    case 'json': {
      // Objeto JSON simples (sem array na raiz), com tamanho limitado.
      if (typeof value !== 'object' || Array.isArray(value)) {
        throw new HttpError(400, `Campo ${field} deve ser um objeto.`);
      }
      let serialized: string;
      try {
        serialized = JSON.stringify(value);
      } catch {
        throw new HttpError(400, `Campo ${field} deve ser um objeto válido.`);
      }
      const max = spec.maxLength ?? MAX_JSON_LENGTH;
      if (serialized.length > max) {
        throw new HttpError(400, `Campo ${field} excede o tamanho máximo (${max} caracteres).`);
      }
      return JSON.parse(serialized) as Record<string, unknown>;
    }
    default:
      throw new HttpError(400, `Campo ${field} inválido.`);
  }
}

/**
 * Monta o objeto a persistir a partir do body, só com campos permitidos.
 * Em updates parciais (partial=true), campos ausentes são omitidos;
 * em inserts, campos ausentes recebem default ou null.
 */
export function pickFields(
  body: Record<string, unknown>,
  specs: FieldSpecs,
  options: { partial?: boolean } = {},
): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [field, spec] of Object.entries(specs)) {
    const present = Object.prototype.hasOwnProperty.call(body, field);
    if (!present) {
      if (options.partial) continue;
      if (spec.required) throw new HttpError(400, `Campo obrigatório ausente: ${field}.`);
      result[field] = spec.default !== undefined ? spec.default : null;
      continue;
    }
    result[field] = validateValue(field, spec, body[field]);
  }
  return result;
}
