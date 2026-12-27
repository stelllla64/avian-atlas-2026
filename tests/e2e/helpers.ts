import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export interface Entry {
  id: string;
  names: { zh: string; en: string; la: string };
  iucn: string;
  realms: string[];
}

const file = join(process.cwd(), 'public', 'data', 'index.json');
const raw = JSON.parse(readFileSync(file, 'utf8')) as Entry[] | { species: Entry[] };
export const ALL: Entry[] = Array.isArray(raw) ? raw : raw.species;
export const byId = (id: string) => {
  const e = ALL.find((s) => s.id === id);
  if (!e) throw new Error('missing ' + id);
  return e;
};
