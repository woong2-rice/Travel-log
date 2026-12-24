// 앱 시작점: 지도 데이터 → 서버 연결(실패하면 예시 기록) → 화면들 → 해시 라우터.
import { h } from './lib/dom.js';
import { loadMaps } from './data/maps.js';
import { boot, setLoginPrompt, store } from './data/store.js';
import { initAchievements } from './data/achievementSync.js';
import { AchievementsView } from './views/AchievementsView.js';
import { createAuthGate } from './components/AuthGate.js';
import { BottomNav, createToast, TABS } from './components/controls.js';
import { createRegionSheet } from './components/RegionSheet.js';
import { MapView } from './views/MapView.js';
import { TimelineView } from './views/TimelineView.js';
import { FlightsView } from './views/FlightsView.js';
import { createFlightSheet } from './components/FlightSheet.js';
import { createJourneySheet } from './components/JourneySheet.js';
import { AnalyticsView } from './views/AnalyticsView.js';
import { SettingsView } from './views/SettingsView.js';
import { NotebookView } from './views/NotebookView.js';
import { PrivacyView } from './views/PrivacyView.js';
import { applyTheme, readTheme, applyCta, readCta } from './lib/theme.js';

applyTheme(readTheme());     // 첫 화면부터 고른 색으로 (깜빡임 방지)
applyCta(readCta());         // 강조색 규칙 (설정 > 지도)


const app = document.getElementById('app');
const intro = document.getElementById('intro');      // index.html 에 적어 둔 소개 (불러오는 동안만)
const main = h('main', { class: 'views', id: 'main' });
const nav = BottomNav();
const toast = createToast();
app.append(main, nav);
document.body.append(toast);

async function start() {
  let maps;
  try {
    [maps] = await Promise.all([loadMaps(), boot()]);
  } catch (err) {
    console.error(err);
    intro?.remove();
    main.replaceChildren(h('div', { class: 'boot-msg', role: 'alert' },
      h('p', {}, '지도 데이터를 불러오지 못했어요. 이 앱은 로컬 서버(예: npx serve)나 배포 주소에서 열어야 해요.'),
      h('button', { type: 'button', class: 'btn btn--secondary', onClick: () => location.reload() }, '다시 시도')));
    return;
  }

  let mapView = null;
  const regionSheet = createRegionSheet({
    maps, toast,
    onClose: () => mapView?.clearSelection(),
    onMoved: (scope, id) => mapView?.selectRegion(scope, id),     // 기록을 다른 지역으로 옮기면 지도도 그 지역으로
  });
  mapView = MapView({ maps, regionSheet, toast });
  const flightSheet = createFlightSheet({ maps, toast });
  const journeySheet = createJourneySheet({ toast });
  const views = {
    map: mapView,
    timeline: TimelineView({ maps, onOpen: (scope, id, name, opts) => { go('map'); mapView.showRegion(scope, id, name, opts); } }),
    flights: FlightsView({ maps, toast, flightSheet, journeySheet }),
    analytics: AnalyticsView({ maps, toast }),
    achievements: AchievementsView({ maps }),     // 기록 탭 안에서 연표와 나란히 (탭 바는 기록 하나)
    notebook: NotebookView({ maps, toast }),     // 수첩 탭: 사진으로 찾기 · 환율 · 꿀팁
    settings: SettingsView({ toast, maps }),     // 수첩의 톱니바퀴 (탭 바에는 수첩으로 표시)
    privacy: PrivacyView(),                      // 로그인 화면 · 설정에서 들어가는 개인정보 처리방침
  };
  intro?.remove();
  main.replaceChildren(...Object.values(views).map((v) => v.el));
  document.body.append(regionSheet.el, flightSheet.el, journeySheet.el);

  // 로그인 시트: 예시 지도를 먼저 보여 주고, 로그인 안 한 채 기록을 남기려 하면 로그인 칸을 연다
  const gate = createAuthGate({ toast });
  document.body.append(gate.el);
  setLoginPrompt((reason) => gate.open(reason));

  let shown = null;                      // 지금 보이는 화면
  let gateWas = null;                    // 처리방침을 읽는 동안 접어 둔 로그인 시트
  function route() {
    const extra = ['#achievements', '#settings', '#privacy'];
    const id = TABS.some((t) => `#${t.id}` === location.hash) || extra.includes(location.hash) ? location.hash.slice(1) : 'map';
    const from = gate.mode ? 'gate' : shown;
    Object.entries(views).forEach(([k, v]) => { v.el.hidden = k !== id; });
    app.dataset.view = id;
    // 처리방침은 로그인하지 않아도 읽을 수 있다: 로그인 시트를 잠시 접고, 나가면 그대로 다시 편다
    if (id === 'privacy' && shown !== 'privacy') { views.privacy.setBack(from); gateWas = gate.suspend(); }
    else if (id !== 'privacy' && shown === 'privacy') { gate.resume(gateWas); gateWas = null; gate.openIfNeeded(); }
    else if (shown && id !== shown && gate.mode === 'peek') gate.browse();      // 다른 탭으로 = 둘러보기
    shown = id;
    nav.setActive({ achievements: 'timeline', settings: 'notebook', privacy: 'notebook' }[id] || id);
    views[id].onShow?.();
    if (id !== 'map' && regionSheet.current) regionSheet.close();
    if (id !== 'flights') { flightSheet.close(); journeySheet.close(); }
    if (id !== 'map') main.scrollTop = 0;
  }
  function go(id) {
    if (location.hash !== `#${id}`) history.pushState(null, '', `#${id}`);
    route();
  }
  window.addEventListener('hashchange', route);
  window.addEventListener('popstate', route);
  // 기록을 불러오지 못했으면 알린다 (빈 화면만 보고 기록이 사라진 줄 알지 않게)
  let shownError = null;
  const tellError = ({ error }) => { if (error && error !== shownError) toast.show(error, { error: true }); shownError = error; };
  store.subscribe(tellError);
  tellError(store.get());

  route();
  if (shown !== 'privacy') gate.openIfNeeded();
  initAchievements({ maps, toast });     // 업적: 기록이 바뀌면 판정 → 저장 → 토스트 (실패해도 앱은 그대로)
}

start();
