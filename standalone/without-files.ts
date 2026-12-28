// Vite plugin: what MikroORM would load on a server only, and never does here, left out of the worker's bundle: reading
// folders (the migrations are given as a list: database.ts), making migrations and seeds, dataloaders. Each is loaded
// by an import() when it is used, so what stands for it says so should that ever happen.
import type { Plugin } from 'vite'

export const leftOut = ['@mikro-orm/core/fs-utils', '@mikro-orm/entity-generator', '@mikro-orm/seeder', 'dataloader', 'tinyglobby']

export function withoutFiles(): Plugin {
  const prefix = '\0left-out:'
  return {
    name: 'without-files',
    enforce: 'pre',
    resolveId: (id) => (leftOut.includes(id) ? prefix + id : undefined),
    load: (id) => (id.startsWith(prefix) ? `throw new Error(${JSON.stringify(`${id.slice(prefix.length)} is not in the app without a server.`)})` : undefined),
  }
}
