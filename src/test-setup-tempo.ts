import { vi } from 'vitest';

// Os testes que montam a tela inteira passam de 5 s em máquina carregada (CI).
vi.setConfig({ testTimeout: 30_000 });
