// Praat met de backend. Let op: de URL's zijn RELATIEF ("api/state", zonder / vooraan).
// De app draait onder /mods/, dus de browser vraagt /mods/api/state.
// Traefik haalt /mods eraf en stuurt /api/state door naar de container.
// Nooit "http://mods:3000" gebruiken: die naam bestaat alleen BINNEN het Docker-netwerk,
// en de browser draait op de computer van de bezoeker, niet in Docker.

export class ApiError extends Error {
  constructor(message, status, fields) {
    super(message);
    this.status = status;
    this.fields = fields ?? {};
  }
}

export async function api(method, url, body) {
  const options = { method, headers: { Accept: 'application/json' } };
  if (body !== undefined) {
    options.headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify(body);
  }

  let response;
  try {
    response = await fetch(url, options);
  } catch {
    throw new ApiError('Geen verbinding met de server.', 0);
  }

  const isJson = response.headers.get('content-type')?.includes('application/json');
  const data = isJson ? await response.json() : null;

  if (!response.ok || !isJson) {
    throw new ApiError(data?.error ?? `De server antwoordde met fout ${response.status}.`, response.status, data?.fields);
  }
  return data;
}
