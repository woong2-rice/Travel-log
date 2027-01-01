/* 여행 기록장 · 서비스워커
   - 앱 셸(HTML · styles 폴더 CSS · js 폴더 모듈 · 아이콘 · 지도 JSON)은 오프라인에서도 열리도록 캐시
   - 폰트·supabase-js CDN은 런타임 캐시(stale-while-revalidate)
   - Supabase API(인증·데이터)는 항상 네트워크로 통과시킴 (캐시 안 함)
   - 지도용 사진 썸네일은 js/data/photos.js 가 직접 캐시한다. 그 캐시는 버전이 없어 앱을 업데이트해도 지우지 않는다. */

const VERSION = 'v47';   // 계절 엽서 바탕 12장 추가 (2027-01-01)
const SHELL_CACHE = `travel-log-shell-${VERSION}`;
const RUNTIME_CACHE = `travel-log-runtime-${VERSION}`;
const THUMB_CACHE = 'travel-log-thumbs';

const SHELL_ASSETS = [
  './',
  'index.html',
  'js/charts/charts.js',
  'js/components/BottomSheet.js',
  'js/components/EntryForm.js',
  'js/components/EmptyArt.js',
  'js/components/FlightSheet.js',
  'js/components/JourneySheet.js',
  'js/components/AuthGate.js',
  'js/components/LoginForm.js',
  'js/components/MapCanvas.js',
  'js/components/PhotoSlider.js',
  'js/components/PrivateImage.js',
  'js/components/RecapShare.js',
  'js/components/RegionSheet.js',
  'js/components/Stamps.js',
  'js/components/TripFlights.js',
  'js/components/controls.js',
  'js/data/achievementMeasures.js',
  'js/data/achievementSync.js',
  'js/data/achievements.js',
  'js/data/api.js',
  'js/data/csvImport.js',
  'js/data/airlineLogos.js',
  'js/data/flightCsv.js',
  'js/data/flightData.js',
  'js/data/flightFacts.js',
  'js/data/home.js',
  'js/data/maps.js',
  'js/data/photos.js',
  'js/data/postcardFiles.js',
  'js/data/postcards.js',
  'js/data/receipt.js',
  'js/data/regionPrompts.js',
  'js/data/regionSearch.js',
  'js/data/regions.js',
  'js/data/sample.js',
  'js/data/signedUrls.js',
  'js/data/stamps.js',
  'js/data/stampFiles.js',
  'js/data/stampTable.js',
  'js/data/store.js',
  'js/lib/csv.js',
  'js/lib/dom.js',
  'js/lib/feedback-widget.js',
  'js/lib/flightCard.js',
  'js/lib/format.js',
  'js/lib/image.js',
  'js/lib/panzoom.js',
  'js/lib/theme.js',
  'js/main.js',
  'js/views/AnalyticsView.js',
  'js/views/FlightsView.js',
  'js/views/MapView.js',
  'js/views/SettingsView.js',
  'js/views/TimelineView.js',
  'js/views/AchievementsView.js',
  'js/views/NotebookView.js',
  'js/views/PrivacyView.js',
  'js/components/PhotoImport.js',
  'js/data/fx.js',
  'js/data/photoLocate.js',
  'js/data/photoCoverage.js',
  'js/data/travelTips.js',
  'js/lib/exif.js',
  'js/lib/barcode.js',
  'js/lib/pkpass.js',
  'js/lib/layout.js',
  'js/lib/listKeys.js',
  'js/lib/recapCard.js',
  'js/lib/retry.js',
  'js/data/boardingPass.js',
  'js/data/boardingPassImport.js',
  'js/data/journeys.js',
  'styles/achievements.css',
  'styles/analytics.css',
  'styles/base.css',
  'styles/flights.css',
  'styles/map.css',
  'styles/settings.css',
  'styles/sheet.css',
  'styles/shell.css',
  'styles/timeline.css',
  'styles/tokens.css',
  'styles/notebook.css',
  'manifest.json',
  'favicon.svg',
  'icon/favicon-32.png',
  'icon/apple-touch-icon.png',
  'icon/icon-192.png',
  'icon/icon-512.png',
  'img/empty/no-records.webp',
  'img/empty/no-map.webp',
  'data/kr-map.json',
  'data/region-prompts.json',
  'data/city-prompts.json',
  'data/kr-map.meta.json',
  'data/kr-legacy-ids.json',
  'data/world-map.json',
  'data/world-outlines.json',
  'data/kr-sido.json',
  'data/world-borders.json',
  'data/airports.json',
  'data/airlines.json',
  'data/airline-logos.json',
  'data/airline-logos/7C.svg',
  'data/airline-logos/BX.svg',
  'data/airline-logos/KE.svg',
  'data/airline-logos/TW.svg',
  'data/airline-logos/YP.svg',
  'data/achievements.json',
  'data/country_groups.json'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE)
      .then((cache) => cache.addAll(SHELL_ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys
          .filter((k) => k !== SHELL_CACHE && k !== RUNTIME_CACHE && k !== THUMB_CACHE)
          .map((k) => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

// 페이지에서 즉시 갱신을 원하면 postMessage({type:'SKIP_WAITING'})
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

function isSupabase(url) {
  return url.hostname.endsWith('.supabase.co');
}
function isFontStylesheet(url) {
  return url.hostname === 'fonts.googleapis.com';
}
function isFontFile(url) {
  return url.hostname === 'fonts.gstatic.com';
}
function isCdnScript(url) {
  return url.hostname === 'cdn.jsdelivr.net';
}

async function staleWhileRevalidate(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  const network = fetch(request)
    .then((response) => {
      if (response && response.ok) cache.put(request, response.clone());
      return response;
    })
    .catch(() => null);
  return cached || network || fetch(request);
}

async function cacheFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response && response.ok) cache.put(request, response.clone());
  return response;
}

async function networkFirstDocument(request) {
  const cache = await caches.open(SHELL_CACHE);
  try {
    const response = await fetch(request);
    if (response && response.ok) cache.put('index.html', response.clone());
    return response;
  } catch (err) {
    return (await cache.match(request)) ||
           (await cache.match('index.html')) ||
           (await cache.match('./'));
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // 인증·데이터·사진은 건드리지 않는다 (오프라인이면 앱이 자체 오류 처리)
  if (isSupabase(url)) return;

  // 페이지 이동: 네트워크 우선, 실패 시 캐시된 셸
  if (request.mode === 'navigate') {
    event.respondWith(networkFirstDocument(request));
    return;
  }

  if (url.origin === self.location.origin) {
    event.respondWith(staleWhileRevalidate(request, SHELL_CACHE));
    return;
  }

  if (isFontStylesheet(url) || isCdnScript(url)) {
    event.respondWith(staleWhileRevalidate(request, RUNTIME_CACHE));
    return;
  }

  if (isFontFile(url)) {
    event.respondWith(cacheFirst(request, RUNTIME_CACHE));
    return;
  }

  // 그 외는 기본 동작
});
