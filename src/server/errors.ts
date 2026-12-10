/** Errores con un estado HTTP y un mensaje que se puede enseñar al usuario. */
export class HttpError extends Error {
  constructor(
    readonly status: 400 | 404 | 409,
    message: string,
  ) {
    super(message);
  }
}

export const notFound = (what: string, feminine = false) => new HttpError(404, `${what} no ${feminine ? 'encontrada' : 'encontrado'}.`);

/** Ejecuta un borrado y, si una clave ajena lo impide, responde con un mensaje claro. */
export async function deleteOrExplain<T>(remove: () => Promise<T>, inUseMessage: string): Promise<T> {
  try {
    return await remove();
  } catch (error) {
    if (collectMessages(error).includes('FOREIGN KEY constraint failed')) {
      throw new HttpError(409, inUseMessage);
    }
    throw error;
  }
}

/** Traduce los errores de restricciones de SQLite/D1 a mensajes comprensibles. */
export function fromDbError(error: unknown): HttpError | null {
  const text = collectMessages(error);
  if (text.includes('FOREIGN KEY constraint failed')) {
    return new HttpError(
      409,
      'No se puede guardar: alguna de las opciones elegidas ya no existe o el registro está en uso.',
    );
  }
  if (text.includes('UNIQUE constraint failed')) {
    if (text.includes('profile_url')) {
      return new HttpError(409, 'Ya hay un lead con esa URL de perfil.');
    }
    return new HttpError(409, 'Ya existe un registro con ese nombre.');
  }
  if (text.includes('CHECK constraint failed')) {
    return new HttpError(400, 'Algún valor no es válido.');
  }
  return null;
}

function collectMessages(error: unknown): string {
  const parts: string[] = [];
  let current: unknown = error;
  for (let depth = 0; current && depth < 5; depth++) {
    if (current instanceof Error) {
      parts.push(current.message);
      current = current.cause;
    } else {
      parts.push(String(current));
      break;
    }
  }
  return parts.join(' | ');
}
