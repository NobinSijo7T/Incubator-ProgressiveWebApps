import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';
import tailwindcss from '@tailwindcss/vite';
import path from 'node:path';
import { defineConfig } from 'vite';

const basePath = (process.env.BASE_PATH || '') as '' | `/${string}`;

export default defineConfig({
	resolve: {
		alias: {
			$lib: path.resolve('./src/lib')
		}
	},
	plugins: [
		tailwindcss(),
		sveltekit({
			preprocess: vitePreprocess(),
			adapter: adapter({
				pages: 'build',
				assets: 'build',
				fallback: '404.html',
				precompress: false,
				strict: true
			}),
			paths: {
				base: basePath
			},
			serviceWorker: {
				register: true
			}
		})
	],
	optimizeDeps: {
		exclude: ['@mlc-ai/web-llm']
	},
	build: {
		chunkSizeWarningLimit: 7000
	}
});
