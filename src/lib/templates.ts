/**
 * Marcadores de las plantillas de mensaje. Se usan igual en el navegador (al elegir una plantilla
 * en la ficha del lead) y en el servidor (API y MCP).
 */

export type TemplateLead = {
  fullName: string;
  headline?: string | null;
  location?: string | null;
  companyName?: string | null;
};

export const PLACEHOLDERS = [
  { key: 'nombre', label: 'Nombre completo', value: (l: TemplateLead) => l.fullName },
  { key: 'nombre_pila', label: 'Nombre de pila', value: (l: TemplateLead) => l.fullName.trim().split(/\s+/)[0] ?? '' },
  { key: 'agencia', label: 'Agencia', value: (l: TemplateLead) => l.companyName ?? '' },
  { key: 'cargo', label: 'Cargo o titular', value: (l: TemplateLead) => l.headline ?? '' },
  { key: 'ubicacion', label: 'Ubicación', value: (l: TemplateLead) => l.location ?? '' },
] as const;

const PATTERN = /\{([a-z_]+)\}/g;

/**
 * Sustituye los marcadores por los datos del lead. Los que no tienen valor (por ejemplo {agencia}
 * en un autónomo) se dejan tal cual y se devuelven en `missing`, para que se vean y se corrijan.
 */
export function renderTemplate(content: string, lead: TemplateLead): { text: string; missing: string[] } {
  const missing = new Set<string>();
  const text = content.replace(PATTERN, (match, key: string) => {
    const placeholder = PLACEHOLDERS.find((p) => p.key === key);
    if (!placeholder) return match;
    const value = placeholder.value(lead).trim();
    if (!value) {
      missing.add(match);
      return match;
    }
    return value;
  });
  return { text, missing: [...missing] };
}

/** Marcadores escritos en la plantilla que no existen (probablemente erratas). */
export function unknownPlaceholders(content: string): string[] {
  const known = new Set<string>(PLACEHOLDERS.map((p) => p.key));
  return [...new Set([...content.matchAll(PATTERN)].map((m) => m[1]).filter((k) => !known.has(k)))].map((k) => `{${k}}`);
}
