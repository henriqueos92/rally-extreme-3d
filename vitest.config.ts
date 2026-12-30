import { defineConfig } from 'vitest/config';
export default defineConfig({ test: { include: ['tests/unit/**/*.test.ts', 'tests/multiplayer/**/*.test.ts'], testTimeout: 40000, hookTimeout: 40000 } });
