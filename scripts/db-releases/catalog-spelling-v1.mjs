import { readFile } from 'node:fs/promises';

const fold = (name) => String(name || '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('es-CO');

// Nombres del catálogo vigente al retirar el antiguo corrector del arranque.
// La corrección solo cambia mayúsculas; conserva equivalencias, servicios de la agencia e historial.
export const planSpellingChanges = (services, curated) => {
  const taken = new Set(services.map((service) => service.name));
  const changes = [];
  for (const service of services) {
    const next = curated.get(fold(service.name));
    if (!next || next === service.name || fold(next) !== fold(service.name) || taken.has(next)) continue;
    taken.add(next);
    changes.push({ id: service.id, before: service.name, after: next });
  }
  return changes;
};

// El planificador también lo usa el corrector manual. El release recibe una transacción
// PostgreSQL; tanto la corrección como su recibo deben quedar confirmados juntos.
export async function restoreCatalogSpelling(client) {
  const names = JSON.parse(await readFile(new URL('./catalog-names-v1.json', import.meta.url), 'utf8'));
  const curated = new Map(names.map((name) => [fold(name), name]));
  const { rows } = await client.query('SELECT id, name FROM public."ServiceCatalog" ORDER BY id FOR UPDATE');
  for (const change of planSpellingChanges(rows, curated)) {
    await client.query('UPDATE public."ServiceCatalog" SET name = $1 WHERE id = $2', [change.after, change.id]);
  }
}
