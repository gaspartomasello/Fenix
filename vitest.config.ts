import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['packages/*/src/**/*.test.ts'],
    environment: 'node',
    // Algunas pruebas generan el mundo entero: en una máquina cargada tardan más de los 5 s de siempre.
    testTimeout: 30_000,
  },
});
