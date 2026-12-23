// 로그인 시트. 앱은 예시 지도로 먼저 열리고, 로그인은 화면을 막지 않고 권한다.
//   - 'peek': 처음 열 때(로그인 안 됨) 아래에 뜨는 작은 안내. 뒤의 예시 지도를 그대로 만질 수 있다
//   - 'form': 로그인 칸. 안내에서 누르거나, 둘러보는 중에 기록 추가 · 수정 · 삭제를 누르거나, 로그아웃했을 때
//   - 지역을 누르거나 다른 탭으로 가면 안내는 접힌다(= 둘러보기). 로그인하면 저절로 닫힌다
import { h } from '../lib/dom.js';
import { store } from '../data/store.js';
import { LoginForm } from './LoginForm.js';

const BROWSE_KEY = 'travel-log-browse';   // 이번 탭에서 '둘러보기'를 골랐는지 (탭을 닫으면 초기화)
const DEFAULT_REASON = '로그인하면 예시 대신 내 기록이 지도에 칠해지고, 이 계정에 저장돼요.';
const privacyLink = () => h('a', { class: 'gate__privacy', href: '#privacy' }, '개인정보 처리방침');

export function createAuthGate({ toast }) {
  const reasonEl = h('p', { class: 'gate__reason' });
  const offlineEl = h('p', { class: 'gate__offline', hidden: true },
    '지금은 서버에 연결할 수 없어 로그인할 수 없어요. 인터넷 연결을 확인한 뒤 앱을 다시 열어 주세요.');
  const form = LoginForm({ idPrefix: 'gate', onSuccess: () => { toast.show('로그인했어요.'); close(); } });
  const laterBtn = h('button', { type: 'button', class: 'btn btn--text gate__browse', onClick: browse }, '예시 계속 보기');

  const peek = h('div', { class: 'gate__peek' },
    h('h2', { class: 'gate__title', id: 'gate-peek-title' }, '지금은 예시 지도예요'),
    h('p', { class: 'gate__tagline' }, '다녀온 곳을 칠하고, 내 여행 인생을 결산해요.'),
    h('div', { class: 'gate__row' },
      h('button', { type: 'button', class: 'btn btn--primary btn--cta', onClick: () => open() }, '로그인하고 시작하기'),
      h('button', { type: 'button', class: 'btn btn--secondary', onClick: browse }, '둘러보기')),
    privacyLink());
  const login = h('div', { class: 'gate__login' },
    h('h2', { class: 'gate__title', id: 'gate-title' }, '로그인'),
    reasonEl, offlineEl, form, laterBtn, privacyLink());
  const card = h('div', { class: 'gate__card' }, peek, login);
  const el = h('div', { class: 'gate', role: 'dialog', hidden: true },
    h('div', { class: 'gate__scrim', onClick: browse }), card);

  let mode = null;                  // null | 'peek' | 'form'
  let returnFocus = null;

  function setMode(next) {
    mode = next;
    el.hidden = !next;
    if (next) el.dataset.mode = next;
    peek.hidden = next !== 'peek';
    login.hidden = next !== 'form';
    el.setAttribute('aria-modal', String(next === 'form'));
    el.setAttribute('aria-labelledby', next === 'peek' ? 'gate-peek-title' : 'gate-title');
    document.body.classList.toggle('has-peek', next === 'peek');
    document.body.style.setProperty('--peek-h', next === 'peek' ? `${Math.round(card.getBoundingClientRect().height)}px` : '0px');
  }

  function open(reason = DEFAULT_REASON) {
    const { backend } = store.get();
    reasonEl.textContent = reason;
    offlineEl.hidden = backend;
    form.hidden = !backend;
    if (mode !== 'form') returnFocus = document.activeElement;
    setMode('form');
    requestAnimationFrame(() => (backend ? form.focusFirst() : laterBtn.focus()));
  }

  function close() {
    if (!mode) return;
    const hadFocus = el.contains(document.activeElement);
    setMode(null);
    if (hadFocus && returnFocus?.isConnected) returnFocus.focus({ preventScroll: true });
  }

  function browse() {
    try { sessionStorage.setItem(BROWSE_KEY, '1'); } catch { /* 저장 못 해도 이번에는 닫힌다 */ }
    close();
  }

  el.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape') browse();
    if (ev.key === 'Tab' && mode === 'form') {    // 로그인 칸에서는 포커스를 시트 안에 가둔다
      const items = [...login.querySelectorAll('button, input, a[href]')].filter((n) => !n.disabled && n.offsetParent !== null);
      const first = items[0]; const last = items[items.length - 1];
      if (ev.shiftKey && document.activeElement === first) { ev.preventDefault(); last.focus(); }
      else if (!ev.shiftKey && document.activeElement === last) { ev.preventDefault(); first.focus(); }
    }
  });
  document.addEventListener('sheet-open', () => { if (mode === 'peek') browse(); });      // 지역을 누름 = 둘러보기
  window.addEventListener('resize', () => { if (mode === 'peek') setMode('peek'); });
  // 글자판이 올라오면 시트를 그만큼 올린다 (아이폰은 글자판이 화면 위를 덮기만 한다)
  window.visualViewport?.addEventListener('resize', () => {
    const v = window.visualViewport;
    el.style.setProperty('--kb', `${Math.max(0, Math.round(window.innerHeight - v.height - v.offsetTop))}px`);
  });

  // 로그인되면 닫고, 로그아웃되면 다시 연다
  let lastMode = store.get().mode;
  store.subscribe((state) => {
    if (state.mode === lastMode) return;
    if (state.mode === 'cloud') close();
    else if (lastMode === 'cloud') open('로그아웃했어요. 다시 로그인하면 내 기록을 볼 수 있어요.');
    lastMode = state.mode;
  });

  /** 앱 시작 시: 로그인 안 됐고 이번 탭에서 둘러보기를 고르지 않았으면 안내를 띄운다 */
  function openIfNeeded() {
    let browsing = false;
    try { browsing = !!sessionStorage.getItem(BROWSE_KEY); } catch { /* 없음으로 본다 */ }
    if (store.get().mode !== 'cloud' && !browsing && !mode) setMode('peek');
  }

  return {
    el, open, close, openIfNeeded, browse,
    get mode() { return mode; },
    /** 처리방침을 읽으러 갈 때 잠시 접고, 돌아오면 쓰던 그대로(적은 이메일 · 코드 단계) 다시 편다 */
    suspend() { const was = mode; setMode(null); return was; },
    resume(was) { if (was && store.get().mode !== 'cloud') { setMode(was); if (was === 'form') form.focusFirst(); } },
  };
}
