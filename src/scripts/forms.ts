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

document.addEventListener('submit', async (event) => {
  const form = event.target;
  if (!(form instanceof HTMLFormElement) || !form.dataset.api) return;
  event.preventDefault();

  clearErrors(form);
  const submit = form.querySelector<HTMLButtonElement>('button[type="submit"], button:not([type])');
  submit?.setAttribute('disabled', '');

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
    go(form.dataset.redirect, payload);
  } catch {
    showErrors(form, 'No hay conexión con el servidor. Inténtalo de nuevo.');
  } finally {
    submit?.removeAttribute('disabled');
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
