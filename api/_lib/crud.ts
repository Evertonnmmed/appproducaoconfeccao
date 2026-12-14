import {
  HttpError,
  readBody,
  readId,
  requireMethod,
  sendJson,
  withErrorHandling,
  type ApiHandler,
} from './http.js';
import { getAdminClient, requireUser } from './supabase.js';
import { pickFields, type FieldSpecs } from './validate.js';

export interface CollectionConfig {
  table: string;
  /** Campos aceitos no insert. */
  createFields: FieldSpecs;
  /** Campos aceitos no update (padrão: os mesmos do insert, todos opcionais). */
  updateFields?: FieldSpecs;
  /** Select customizado para a listagem (joins via PostgREST). */
  listSelect?: string;
  /** Transforma cada linha da listagem para o formato esperado pelo front. */
  mapRow?: (row: Record<string, any>) => Record<string, any>;
  /** Ordenação da listagem. */
  orderBy?: string;
  /**
   * Chaves estrangeiras a conferir: campo -> tabela referenciada.
   * Garante que o registro referenciado pertence ao mesmo usuário
   * (a service role ignora o RLS, então a checagem é feita aqui).
   */
  references?: Record<string, string>;
}

export async function assertReferencesOwned(
  config: CollectionConfig,
  values: Record<string, unknown>,
  userId: string,
): Promise<void> {
  if (!config.references) return;
  const supabase = getAdminClient();
  for (const [field, table] of Object.entries(config.references)) {
    const refId = values[field];
    if (refId === undefined || refId === null) continue;
    const { data, error } = await supabase
      .from(table)
      .select('id')
      .eq('id', refId as number)
      .eq('user_id', userId)
      .maybeSingle();
    if (error) throw new HttpError(500, 'Erro ao validar os dados.');
    if (!data) throw new HttpError(400, `Registro referenciado inválido: ${field}.`);
  }
}

function optionalSpecs(specs: FieldSpecs): FieldSpecs {
  const result: FieldSpecs = {};
  for (const [field, spec] of Object.entries(specs)) {
    result[field] = { ...spec, required: false };
  }
  return result;
}

/** GET (lista) + POST (cria) para uma coleção, sempre filtrando por user_id do token. */
export function collectionHandler(config: CollectionConfig): ApiHandler {
  return withErrorHandling(async (req, res) => {
    const method = requireMethod(req, ['GET', 'POST']);
    const user = await requireUser(req);
    const supabase = getAdminClient();

    if (method === 'GET') {
      const { data, error } = await supabase
        .from(config.table)
        .select(config.listSelect ?? '*')
        .eq('user_id', user.id)
        .order(config.orderBy ?? 'id', { ascending: true });
      if (error) throw new HttpError(500, 'Erro ao consultar os dados.');
      const rows = (data ?? []) as Record<string, any>[];
      sendJson(res, 200, config.mapRow ? rows.map(config.mapRow) : rows);
      return;
    }

    const values = pickFields(readBody(req), config.createFields);
    await assertReferencesOwned(config, values, user.id);
    const { data, error } = await supabase
      .from(config.table)
      .insert({ ...values, user_id: user.id })
      .select('id')
      .single();
    if (error || !data) throw new HttpError(500, 'Erro ao salvar os dados.');
    sendJson(res, 201, { id: data.id });
  });
}

/** PUT (atualiza) + DELETE para um item, somente se pertencer ao usuário do token. */
export function itemHandler(config: CollectionConfig): ApiHandler {
  return withErrorHandling(async (req, res) => {
    const method = requireMethod(req, ['PUT', 'DELETE']);
    const user = await requireUser(req);
    const id = readId(req);
    const supabase = getAdminClient();

    if (method === 'DELETE') {
      const { error } = await supabase
        .from(config.table)
        .delete()
        .eq('id', id)
        .eq('user_id', user.id);
      if (error) throw new HttpError(500, 'Erro ao excluir os dados.');
      sendJson(res, 200, { success: true });
      return;
    }

    const values = pickFields(
      readBody(req),
      config.updateFields ?? optionalSpecs(config.createFields),
      { partial: true },
    );
    if (Object.keys(values).length === 0) {
      throw new HttpError(400, 'Nenhum campo válido para atualizar.');
    }
    await assertReferencesOwned(config, values, user.id);
    const { error } = await supabase
      .from(config.table)
      .update(values)
      .eq('id', id)
      .eq('user_id', user.id);
    if (error) throw new HttpError(500, 'Erro ao atualizar os dados.');
    sendJson(res, 200, { success: true });
  });
}
