// Veilig HTML maken met template strings.
//
//   html`<h1>${mod.name}</h1>`
//
// Alles wat je met ${...} invoegt, wordt "ge-escaped": een mod met de naam
// <script>alert(1)</script> verschijnt als gewone tekst en wordt nooit uitgevoerd.
// Dat beschermt tegen XSS (cross-site scripting).
// Wil je toch HTML invoegen, gebruik dan een ander html`...`-resultaat.

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

class SafeHtml {
  constructor(value) {
    this.value = value;
  }

  toString() {
    return this.value;
  }
}

export function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ESCAPES[char]);
}

function render(value) {
  if (value === null || value === undefined || value === false) return '';
  if (value instanceof SafeHtml) return value.value;
  if (Array.isArray(value)) return value.map(render).join('');
  return escapeHtml(value);
}

export function html(strings, ...values) {
  let result = strings[0];
  values.forEach((value, index) => {
    result += render(value) + strings[index + 1];
  });
  return new SafeHtml(result);
}

// Een icoon uit de <svg>-sprite in index.html.
export function icon(name, className = 'icon') {
  return new SafeHtml(`<svg class="${escapeHtml(className)}" aria-hidden="true"><use href="#i-${escapeHtml(name)}"></use></svg>`);
}
