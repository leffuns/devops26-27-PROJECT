// De "slimme" regels van de app: vereisten, conflicten en laadvolgorde.
// Dit bestand kent geen database en geen Express: het werkt alleen met gewone
// JavaScript-objecten. Daardoor is het makkelijk te testen (zie test/).
//
// Een mod ziet er hier zo uit:
//   { id, name, is_active, load_order, requires: [ids], conflicts: [ids] }

/**
 * Zoekt alle problemen in een modlijst.
 * Geeft een lijst terug van { type, severity, modId, otherId }:
 *   missing   (error)   modId is actief maar vereist otherId, en die staat uit
 *   order     (warning) modId laadt vóór otherId, terwijl hij die vereist
 *   conflict  (error)   modId en otherId staan allebei aan maar werken niet samen
 */
export function findIssues(mods) {
  const byId = new Map(mods.map((mod) => [mod.id, mod]));
  const issues = [];

  for (const mod of mods) {
    if (!mod.is_active) continue; // een mod die uit staat, kan geen problemen geven

    for (const requiredId of mod.requires) {
      const required = byId.get(requiredId);
      if (!required) continue;
      if (!required.is_active) {
        issues.push({ type: 'missing', severity: 'error', modId: mod.id, otherId: required.id });
      } else if (required.load_order > mod.load_order) {
        issues.push({ type: 'order', severity: 'warning', modId: mod.id, otherId: required.id });
      }
    }

    for (const otherId of mod.conflicts) {
      const other = byId.get(otherId);
      // "mod.id < other.id" zodat elk conflict maar één keer gemeld wordt.
      if (other && other.is_active && mod.id < other.id) {
        issues.push({ type: 'conflict', severity: 'error', modId: mod.id, otherId: other.id });
      }
    }
  }

  // Fouten eerst, dan waarschuwingen.
  return issues.sort((a, b) => (a.severity === b.severity ? 0 : a.severity === 'error' ? -1 : 1));
}

/**
 * Zou "modId vereist requiresIds" een kringloop maken?
 * Voorbeeld: A vereist B, B vereist C. Als C nu ook A wil vereisen, kan geen
 * van de drie als eerste laden. Dat moeten we weigeren.
 *
 * edges: alle bestaande vereisten als paren [mod, vereist].
 */
export function wouldCreateCycle(modId, requiresIds, edges) {
  const graph = new Map();
  for (const [from, to] of edges) {
    if (from === modId) continue; // de oude vereisten van deze mod worden toch vervangen
    if (!graph.has(from)) graph.set(from, []);
    graph.get(from).push(to);
  }

  // Volg vanaf elke nieuwe vereiste alle pijlen. Komen we terug bij modId? Kringloop.
  const todo = [...requiresIds];
  const seen = new Set();
  while (todo.length > 0) {
    const id = todo.pop();
    if (id === modId) return true;
    if (seen.has(id)) continue;
    seen.add(id);
    todo.push(...(graph.get(id) ?? []));
  }
  return false;
}

/**
 * Zoekt een laadvolgorde waarin elke mod ná zijn vereisten komt,
 * en die verder zo weinig mogelijk verschilt van de huidige volgorde.
 * Geeft de ids terug in de nieuwe volgorde.
 *
 * Werkwijze: neem telkens de bovenste mod uit de huidige lijst waarvan
 * alle vereisten al geplaatst zijn.
 */
export function sortByRequirements(mods) {
  const remaining = [...mods].sort((a, b) => a.load_order - b.load_order || a.id - b.id);
  const known = new Set(mods.map((mod) => mod.id));
  const placed = new Set();
  const result = [];

  while (remaining.length > 0) {
    let index = remaining.findIndex((mod) =>
      mod.requires.every((id) => placed.has(id) || !known.has(id)));
    if (index === -1) index = 0; // kringloop (zou niet mogen bestaan): neem gewoon de volgende
    const [next] = remaining.splice(index, 1);
    placed.add(next.id);
    result.push(next.id);
  }
  return result;
}
