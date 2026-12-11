const CACHE_VERSION = '__SD_CACHE_VERSION__'
const SHELL_CACHE = `sd-app-shell-${CACHE_VERSION}`
const PRECACHE_URLS = /*__SD_PRECACHE_BEGIN__*/ [] /*__SD_PRECACHE_END__*/
const NETWORK_NAV_TIMEOUT_MS = 2500

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => (PRECACHE_URLS.length > 0 ? cache.addAll(PRECACHE_URLS) : Promise.resolve()))
      .then(() => self.skipWaiting())
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith('sd-app-shell-') && key !== SHELL_CACHE)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  )
})

async function fetchWithTimeout(request, timeoutMs) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    return await fetch(request, { signal: controller.signal })
  } finally {
    clearTimeout(timer)
  }
}

async function handleNavigationRequest(request) {
  const cache = await caches.open(SHELL_CACHE)
  try {
    const networkResponse = await fetchWithTimeout(request, NETWORK_NAV_TIMEOUT_MS)
    if (networkResponse && networkResponse.ok) {
      const contentType = networkResponse.headers.get('content-type') || ''
      if (contentType.includes('text/html')) {
        await cache.put('/index.html', networkResponse.clone())
      }
      return networkResponse
    }
  } catch {
    // Offline or slow cellular connection: serve cached SPA shell immediately
  }

  return (
    (await cache.match('/index.html')) ||
    (await cache.match('/')) ||
    Response.error()
  )
}

async function handleAssetRequest(request, isImmutable) {
  const cache = await caches.open(SHELL_CACHE)
  const cached = await cache.match(request)

  if (cached && isImmutable) {
    return cached
  }

  const networkPromise = fetch(request)
    .then((response) => {
      if (response && response.ok) {
        void cache.put(request, response.clone())
      }
      return response
    })
    .catch(() => null)

  if (cached) {
    return cached
  }

  const networkResponse = await networkPromise
  return networkResponse || Response.error()
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return

  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return
  if (url.pathname === '/sw.js') return

  if (request.mode === 'navigate') {
    event.respondWith(handleNavigationRequest(request))
    return
  }

  const isImmutable = url.pathname.startsWith('/assets/')
  event.respondWith(handleAssetRequest(request, isImmutable))
})
