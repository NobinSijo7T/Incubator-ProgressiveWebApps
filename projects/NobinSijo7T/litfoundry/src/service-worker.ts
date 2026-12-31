/// <reference types="@sveltejs/kit" />
/// <reference no-default-lib="true"/>
/// <reference lib="esnext" />
/// <reference lib="webworker" />

import { version } from '$app/env';
import { assets, immutable, prerendered } from '$app/manifest';

const sw = self as unknown as ServiceWorkerGlobalScope;
const CACHE_NAME = `litfoundry-shell-${version}`;
const ASSETS = Array.from(new Set([...immutable, ...assets, ...prerendered]));

sw.addEventListener('install', (event) => {
	event.waitUntil(
		caches
			.open(CACHE_NAME)
			.then((cache) => cache.addAll(ASSETS))
			.then(() => sw.skipWaiting())
	);
});

sw.addEventListener('activate', (event) => {
	event.waitUntil(
		caches
			.keys()
			.then((keys) =>
				Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)))
			)
			.then(() => sw.clients.claim())
	);
});

sw.addEventListener('fetch', (event) => {
	if (event.request.method !== 'GET') return;

	const url = new URL(event.request.url);
	// Never intercept external API calls (Crossref, Ollama localhost, cloud LLM APIs, WebLLM model CDNs)
	if (url.origin !== sw.location.origin) return;

	event.respondWith(
		(async () => {
			const cache = await caches.open(CACHE_NAME);

			if (ASSETS.includes(url.pathname)) {
				const cachedAsset = await cache.match(url.pathname);
				if (cachedAsset) return cachedAsset;
			}

			try {
				const networkResponse = await fetch(event.request);
				if (networkResponse.ok && networkResponse.type === 'basic') {
					cache.put(event.request, networkResponse.clone());
				}
				return networkResponse;
			} catch {
				const cachedFallback = await cache.match(event.request);
				if (cachedFallback) return cachedFallback;
				// Offline SPA route navigation fallback
				if (event.request.mode === 'navigate') {
					const shellFallback = await cache.match('./') || (await cache.match('/'));
					if (shellFallback) return shellFallback;
				}
				return new Response('Offline: resource not cached.', {
					status: 503,
					statusText: 'Service Unavailable'
				});
			}
		})()
	);
});
