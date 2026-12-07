import type { Db } from './db/client';
import { catalogRepository } from './repositories/catalogs';
import { companyRepository } from './repositories/companies';
import { stageRepository } from './repositories/stages';

/** Opciones de los desplegables de los formularios. */
export async function loadOptions(db: Db) {
  const [contactTypes, channels, stages, companies] = await Promise.all([
    catalogRepository(db, 'contact-types').list(),
    catalogRepository(db, 'channels').list(),
    stageRepository(db).list(),
    companyRepository(db).list(),
  ]);
  return { contactTypes, channels, stages, companies };
}

export type Options = Awaited<ReturnType<typeof loadOptions>>;
