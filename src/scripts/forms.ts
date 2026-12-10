/**
 * Comportamiento común de los formularios del CRM.
 *
 * - <form data-api="/api/..." data-method="POST|PUT|PATCH" [data-redirect="/leads/{id}"]>
 *   envía los campos como JSON a la API de Hono. Si falla, enseña los errores junto a cada
 *   campo. Si va bien, redirige (sustituyendo {id} por el id devuelto) o recarga la página.
 * - <button data-delete="/api/..." data-confirm="¿Seguro?" [data-redirect="/leads"]>
 *   borra con DELETE tras pedir confirmación.
 * - <form data-on-success="show-token"> enseña el token devuelto en #token-result en lugar de redirigir.
 * - <select data-autosubmit> envía su formulario al cambiar.
 *
 * Conversión de valores: los checkbox se envían como booleanos, los campos con
 * data-type="number" como números y los vacíos como null.
 */

type Json = Record<string, unknown>;

function serialize(form: HTMLFormElement): Json {
  const data: Json = {};
  for (const element of Array.from(form.elements)) {
    if (
      !(element instanceof HTMLInputElement || element instanceof HTMLSelectElement || element instanceof HTMLTextAreaElement) ||
      !element.name ||
      element.disabled
    ) {
      continue;
    }
    if (element instanceof HTMLInputElement && element.type === 'checkbox') {
      data[element.name] = element.checked;
      continue;
    }
    if (element instanceof HTMLInputElement && element.type === 'radio') {
      if (element.checked) data[element.name] = element.value;
      else if (!(element.name in data)) data[element.name] = null;
      continue;
    }
    const raw = element.value.trim();
    if (raw === '') data[element.name] = null;
    else if (element.dataset.type === 'number') data[element.name] = Number(raw);
    else data[element.name] = element.value;
  }
  return data;
}

function clearErrors(form: HTMLFormElement) {
  form.querySelectorAll('.field-error').forEach((el) => el.remove());
  form.querySelectorAll('[aria-invalid]').forEach((el) => el.removeAttribute('aria-invalid'));
  const summary = form.querySelector<HTMLElement>('.form-error');
  if (summary) summary.textContent = '';
}

function showErrors(form: HTMLFormElement, message: string, fields: Record<string, string> = {}) {
  let summary = form.querySelector<HTMLElement>('.form-error');
  if (!summary) {
    summary = document.createElement('p');
    summary.className = 'form-error';
    summary.setAttribute('role', 'alert');
    form.insertBefore(summary, form.firstChild);
  }
  summary.textContent = message;

  for (const [name, text] of Object.entries(fields)) {
    const input = form.querySelector<HTMLElement>(`[name="${CSS.escape(name)}"]`);
    if (!input) continue;
    input.setAttribute('aria-invalid', 'true');
    const error = document.createElement('small');
    error.className = 'field-error';
    error.textContent = text;
    (input.closest('.field') ?? input.parentElement)?.appendChild(error);
  }
}

async function readError(response: Response) {
  try {
    const body = (await response.json()) as { error?: string; fields?: Record<string, string> };
    return { message: body.error ?? 'No se ha podido guardar.', fields: body.fields };
  } catch {
    return { message: `Error ${response.status}: no se ha podido completar la acción.`, fields: undefined };
  }
}

function go(target: string | undefined, payload: unknown) {
  if (!target) {
    window.location.reload();
    return;
  }
  const id = payload && typeof payload === 'object' && 'id' in payload ? String(payload.id) : '';
  window.location.assign(target.replace('{id}', id));
}

/**
 * Enseña el token recién creado. Vive solo en esta página: no se guarda en ningún sitio y
 * desaparece al recargar o salir (el servidor ya no lo conoce).
 */
function showToken(form: HTMLFormElement, payload: { token: string; name: string }) {
  const result = document.getElementById('token-result');
  if (!result) return;
  result.querySelector<HTMLElement>('[data-token]')!.textContent = payload.token;
  result.querySelector<HTMLElement>('[data-token-name]')!.textContent = payload.name;
  result.querySelectorAll<HTMLElement>('[data-token-inline]').forEach((el) => {
    el.textContent = el.dataset.tokenInline!
      .replace('{token}', payload.token)
      .replace('{origin}', window.location.origin);
  });
  form.hidden = true;
  document.getElementById('token-list')?.setAttribute('hidden', '');
  result.hidden = false;
  result.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

document.addEventListener('click', async (event) => {
  const button = (event.target as Element | null)?.closest<HTMLButtonElement>('button[data-copy]');
  if (!button) return;
  const source = document.querySelector<HTMLElement>(button.dataset.copy!);
  if (!source?.textContent) return;
  const original = button.textContent;
  try {
    await navigator.clipboard.writeText(source.textContent);
    button.textContent = '¡Copiado!';
  } catch {
    const range = document.createRange();
    range.selectNodeContents(source);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    button.textContent = 'Selecciónalo y copia (Ctrl+C)';
  }
  setTimeout(() => (button.textContent = original), 2000);
});

// Al volver con «Atrás» el navegador puede restaurar la página tal cual: reactiva los botones.
window.addEventListener('pageshow', (event) => {
  if (event.persisted) document.querySelectorAll('form[data-api] button[disabled]').forEach((b) => b.removeAttribute('disabled'));
});

document.addEventListener('submit', async (event) => {
  const form = event.target;
  if (!(form instanceof HTMLFormElement) || !form.dataset.api) return;
  event.preventDefault();

  clearErrors(form);
  const submit = form.querySelector<HTMLButtonElement>('button[type="submit"], button:not([type])');
  submit?.setAttribute('disabled', '');
  let navigating = false;

  try {
    const response = await fetch(form.dataset.api, {
      method: form.dataset.method ?? 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify(serialize(form)),
    });
    if (!response.ok) {
      const { message, fields } = await readError(response);
      showErrors(form, message, fields);
      return;
    }
    const payload = response.status === 204 ? null : await response.json();
    if (form.dataset.onSuccess === 'show-token') {
      showToken(form, payload as { token: string; name: string });
      return;
    }
    // Mientras la página recarga, el botón sigue desactivado: así un doble toque no crea duplicados.
    navigating = true;
    go(form.dataset.redirect, payload);
  } catch {
    showErrors(form, 'No hay conexión con el servidor. Inténtalo de nuevo.');
  } finally {
    if (!navigating) submit?.removeAttribute('disabled');
  }
});

document.addEventListener('click', async (event) => {
  const button = (event.target as Element | null)?.closest<HTMLButtonElement>('button[data-delete]');
  if (!button) return;
  event.preventDefault();
  if (!window.confirm(button.dataset.confirm ?? '¿Seguro que quieres borrarlo?')) return;

  button.setAttribute('disabled', '');
  try {
    const response = await fetch(button.dataset.delete!, { method: 'DELETE', headers: { accept: 'application/json' } });
    if (!response.ok) {
      const { message } = await readError(response);
      window.alert(message);
      return;
    }
    go(button.dataset.redirect, null);
  } catch {
    window.alert('No hay conexión con el servidor. Inténtalo de nuevo.');
  } finally {
    button.removeAttribute('disabled');
  }
});

document.addEventListener('change', (event) => {
  const field = event.target;
  if (field instanceof HTMLSelectElement && field.hasAttribute('data-autosubmit')) {
    field.form?.requestSubmit();
  }
});

/* ───────── Plantillas de mensajes ───────── */
import { renderTemplate, unknownPlaceholders, type TemplateLead } from '../lib/templates';

type TemplateOption = { id: number; name: string; content: string; channelId: number | null };

/** Contador de caracteres bajo los textarea con data-counter. */
function updateCounter(textarea: HTMLTextAreaElement) {
  let counter = textarea.parentElement?.querySelector<HTMLElement>(':scope > .counter');
  if (!counter) {
    counter = document.createElement('small');
    counter.className = 'counter';
    counter.setAttribute('aria-live', 'polite');
    textarea.insertAdjacentElement('afterend', counter);
  }
  const n = textarea.value.length;
  counter.textContent = `${n} ${n === 1 ? 'carácter' : 'caracteres'}`;
}

/** Avisa de marcadores que no existen (p. ej. {nombr}). */
function updatePlaceholderWarning(textarea: HTMLTextAreaElement) {
  const warning = textarea.form?.querySelector<HTMLElement>('[data-placeholder-warning]');
  if (!warning) return;
  const unknown = unknownPlaceholders(textarea.value);
  warning.textContent = unknown.length ? `Marcadores desconocidos (no se rellenarán): ${unknown.join(', ')}` : '';
}

document.querySelectorAll<HTMLTextAreaElement>('textarea[data-counter]').forEach(updateCounter);
document.querySelectorAll<HTMLTextAreaElement>('textarea[data-placeholder-check]').forEach(updatePlaceholderWarning);

document.addEventListener('input', (event) => {
  const target = event.target;
  if (!(target instanceof HTMLTextAreaElement)) return;
  if (target.hasAttribute('data-counter')) updateCounter(target);
  if (target.hasAttribute('data-placeholder-check')) updatePlaceholderWarning(target);
});

/** Botones de marcador: insertan {marcador} donde esté el cursor. */
document.addEventListener('click', (event) => {
  const chip = (event.target as Element | null)?.closest<HTMLButtonElement>('button[data-insert]');
  if (!chip) return;
  const textarea = chip.form?.querySelector<HTMLTextAreaElement>('textarea[name="content"]');
  if (!textarea) return;
  const start = textarea.selectionStart ?? textarea.value.length;
  const end = textarea.selectionEnd ?? start;
  textarea.setRangeText(chip.dataset.insert!, start, end, 'end');
  textarea.focus();
  textarea.dispatchEvent(new Event('input', { bubbles: true }));
});

/** Selector de plantilla en el formulario de mensaje: rellena el texto con los datos del lead. */
document.addEventListener('change', (event) => {
  const picker = event.target;
  if (!(picker instanceof HTMLSelectElement) || !picker.hasAttribute('data-template-picker')) return;
  const form = picker.form;
  if (!form) return;
  const hidden = form.elements.namedItem('templateId') as HTMLInputElement;
  const textarea = form.elements.namedItem('content') as HTMLTextAreaElement;
  const notice = form.querySelector<HTMLElement>('[data-template-notice]');

  if (!picker.value) {
    hidden.value = '';
    if (notice) notice.textContent = '';
    return;
  }
  const templates = JSON.parse(form.querySelector('script[data-templates]')?.textContent ?? '[]') as TemplateOption[];
  const template = templates.find((t) => String(t.id) === picker.value);
  if (!template) return;
  if (textarea.value.trim() && !window.confirm('¿Sustituir el texto que ya has escrito por la plantilla?')) {
    picker.value = hidden.value;
    return;
  }
  const lead = JSON.parse(form.dataset.lead ?? '{}') as TemplateLead;
  const { text, missing } = renderTemplate(template.content, lead);
  textarea.value = text;
  textarea.dispatchEvent(new Event('input', { bubbles: true }));
  hidden.value = String(template.id);

  const sent = form.querySelector<HTMLInputElement>('input[name="direction"][value="sent"]');
  if (sent) sent.checked = true;
  const channel = form.elements.namedItem('channelId') as HTMLSelectElement | null;
  if (template.channelId && channel?.querySelector(`option[value="${template.channelId}"]`)) channel.value = String(template.channelId);

  if (notice) {
    notice.textContent = missing.length
      ? `Este lead no tiene datos para ${missing.join(', ')}: complétalo a mano antes de enviarlo.`
      : 'Plantilla aplicada. Revisa el texto antes de copiarlo y enviarlo.';
    notice.classList.toggle('warn', missing.length > 0);
  }
  textarea.focus();
});
