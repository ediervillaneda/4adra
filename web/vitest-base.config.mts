import { defineConfig } from 'vitest/config';

// Node 25+ trae un `localStorage` global propio que tapa el de jsdom. CI usa Node 24; esto deja
// las pruebas igual en cualquier versión local.
export default defineConfig({
  test: { execArgv: ['--no-experimental-webstorage'] },
});
