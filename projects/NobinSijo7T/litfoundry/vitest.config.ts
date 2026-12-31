import { svelte } from '@sveltejs/vite-plugin-svelte';
import { svelteTesting } from '@testing-library/svelte/vite';
import path from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
	plugins: [svelte(), svelteTesting()],
	resolve: {
		alias: {
			$lib: path.resolve('./src/lib'),
			'$app/paths': path.resolve('./tests/mocks/app-paths.ts'),
			'$app/env': path.resolve('./tests/mocks/app-environment.ts'),
			'$app/environment': path.resolve('./tests/mocks/app-environment.ts')
		}
	},
	test: {
		environment: 'jsdom',
		globals: true,
		setupFiles: ['./tests/setup.ts'],
		include: ['tests/unit/**/*.test.ts', 'tests/integration/**/*.test.ts', 'tests/evaluation/**/*.test.ts'],
		coverage: {
			provider: 'v8',
			reporter: ['text', 'html', 'json-summary'],
			include: ['src/lib/**/*.ts'],
			exclude: [
				'src/lib/models/providers/webllm/**',
				'src/lib/pdf/renderer.ts',
				'src/lib/types/**',
				'src/lib/models/types.ts'
			],
			thresholds: {
				lines: 90,
				statements: 90
			}
		}
	}
});
