/** Generación y comprobación de tokens del servidor MCP. */

export const TOKEN_PREFIX = 'crm_mcp_';

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Huella SHA-256 (hex) de un token. Es lo único que se guarda. */
export async function hashToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return toHex(new Uint8Array(digest));
}

/** Token nuevo con 256 bits aleatorios. */
export async function generateToken() {
  const token = `${TOKEN_PREFIX}${toHex(crypto.getRandomValues(new Uint8Array(32)))}`;
  return { token, hash: await hashToken(token), prefix: token.slice(0, TOKEN_PREFIX.length + 4) };
}

/** Fecha de caducidad en el mismo formato que las columnas (AAAA-MM-DDTHH:MM:SSZ). */
export function expiryFromDays(days: number | null): string | null {
  if (days === null) return null;
  return new Date(Date.now() + days * 86_400_000).toISOString().replace(/\.\d{3}Z$/, 'Z');
}
