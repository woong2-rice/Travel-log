// 설정 화면. 구역마다: 왼쪽(또는 위) 제목 · 설명, 오른쪽 패널. 컨트롤은 바로 저장된다.
import { h, icon } from '../lib/dom.js';
import { SegmentedToggle } from '../components/controls.js';
import { store, ensureLoggedIn, importEntries, importFlights, setHomeCountry } from '../data/store.js';
import { planFlightImport, FLIGHT_CSV_HEAD, flightCsvRow } from '../data/flightCsv.js';
import { loadFlightData } from '../data/flightData.js';
import { planImport } from '../data/csvImport.js';
import { toCsv, readTextFile } from '../lib/csv.js';
import * as api from '../data/api.js';
import { readDefaultScope, writeDefaultScope } from './MapView.js';
import { homeOptions, scopeLabels, isKR } from '../data/home.js';
import { verifiedFacts } from '../data/flightFacts.js';
import { regionsOf } from '../data/regions.js';
import { STATUS_LABEL, costTotal, COST_KEYS } from '../lib/format.js';
import { THEMES, readTheme, saveTheme, readCta, saveCta } from '../lib/theme.js';
import { LoginForm } from '../components/LoginForm.js';
import '../lib/feedback-widget.js';   // 피드백 창(런치패드 공용) — window.LaunchFeedback

export function SettingsView({ toast, maps }) {
  const accountPanel = h('div', { class: 'set-panel' });
  const exportCount = h('span', { class: 'num' });
  const flightExportCount = h('span', { class: 'num' });
  const el = h('section', { class: 'view view--settings', id: 'view-settings', 'aria-labelledby': 'set-h', hidden: true },
    h('header', { class: 'view__head' },
      h('a', { class: 'head-back', href: '#notebook' }, icon('chevron'), '수첩'),       // 설정은 수첩의 톱니바퀴로 들어온다
      h('h1', { class: 'view__title', id: 'set-h' }, '설정')));

  const section = (title, desc, panel) => h('section', { class: 'set-sec' },
    h('div', { class: 'set-sec__label' }, h('h2', { class: 'set-sec__title' }, title), desc ? h('p', { class: 'set-sec__desc' }, desc) : null),
    panel);

  // ---- 계정 보관 기간 안내 (scripts/inactive-accounts.mjs 와 같은 기준) ----
  const retentionNote = () => h('p', { class: 'set-retention' },
    '1년 동안 접속하지 않으면 가입한 이메일로 안내 메일을 보내요. 그 뒤 6개월 안에 한 번도 들어오지 않으면 계정과 기록, 사진이 모두 삭제돼요. 앱을 한 번 열기만 하면 삭제 예정이 풀려요. ',
    h('a', { href: '#privacy' }, '개인정보 처리방침 보기'));

  // ---- 내 사진 사용량: 무료 저장 공간 1 GB 는 모든 사용자가 함께 쓴다 ----
  function photoUsageRow(userId) {
    const value = h('p', { class: 'set-row__desc' }, '사진 사용량을 세는 중…');
    api.myPhotoUsage(userId).then(({ files, bytes }) => {
      const mb = bytes / 1048576;
      value.textContent = files
        ? `내 사진 파일 ${files}개 · 약 ${mb < 0.1 ? '0.1 미만' : mb.toFixed(1)} MB (지도용 썸네일 포함). 무료 저장 공간 1 GB 는 모든 사용자가 함께 써요.`
        : '아직 올린 사진이 없어요. 무료 저장 공간 1 GB 는 모든 사용자가 함께 써요.';
    }).catch(() => { value.textContent = '사진 사용량을 불러오지 못했어요.'; });
    return h('div', { class: 'set-row' }, h('div', {}, h('p', { class: 'set-row__title' }, '사진'), value));
  }

  // ---- 회원 탈퇴: 사진 폴더 → 계정 순서로 서버 함수가 지운다. '탈퇴'를 직접 입력해야 진행 ----
  function deleteAccountBlock() {
    const box = h('div', { class: 'set-delete', hidden: true });
    const open = h('button', { type: 'button', class: 'btn btn--text btn--danger', 'aria-expanded': 'false' }, '회원 탈퇴');
    open.addEventListener('click', () => {
      box.hidden = !box.hidden;
      open.setAttribute('aria-expanded', String(!box.hidden));
      if (!box.hidden) box.querySelector('input').focus();
    });
    const input = h('input', { class: 'input', id: 'set-delete-confirm', autocomplete: 'off', placeholder: '탈퇴' });
    const go = h('button', { type: 'button', class: 'btn btn--danger-fill', disabled: true }, '계정과 모든 기록 지우기');
    const err = h('p', { class: 'form__error', role: 'alert', hidden: true });
    input.addEventListener('input', () => { go.disabled = input.value.trim() !== '탈퇴'; });
    go.addEventListener('click', async () => {
      if (input.value.trim() !== '탈퇴') return;
      go.disabled = true; go.textContent = '지우는 중…'; err.hidden = true;
      try {
        await api.deleteMyAccount();
        toast.show('탈퇴했어요. 그동안 고마웠어요.');
      } catch (e) {
        err.textContent = `탈퇴하지 못했어요. ${e.message || ''} 잠시 후 다시 시도해 주세요.`; err.hidden = false;
        go.disabled = false; go.textContent = '계정과 모든 기록 지우기';
      }
    });
    box.append(
      h('p', { class: 'set-delete__warn' }, '탈퇴하면 여행 · 비행 기록, 업적, 사진(지도용 썸네일 포함)이 모두 지워지고 되돌릴 수 없어요. 기록을 남겨 두려면 먼저 아래 \'기록 내보내기\'에서 CSV를 받아 두세요.'),
      h('label', { class: 'field', for: 'set-delete-confirm' }, h('span', { class: 'field__label' }, "진행하려면 '탈퇴'라고 입력해 주세요"), input),
      err, go);
    return h('div', { class: 'set-block set-delete-wrap' }, open, box);
  }

  // ---- 계정 ----
  // SNS 로그인은 이메일이 없을 수 있다 (예: 카카오 비즈 앱이 아니면 이메일 동의 항목을 못 쓴다)
  const PROVIDER_NAME = { kakao: '카카오', naver: '네이버', google: 'Google', apple: 'Apple', email: '이메일' };
  // 네이버처럼 사용자 지정 공급자는 'custom:naver' 로 들어온다 → 앞의 custom: 을 떼고 이름을 찾는다
  const providerKey = (u) => (u.provider || '').replace(/^custom:/, '');
  const accountName = (u) => u.email || `${PROVIDER_NAME[providerKey(u)] || providerKey(u)} 계정으로 로그인함`;
  function renderAccount(state) {
    if (!state.backend) {
      accountPanel.replaceChildren(h('p', {}, '서버에 연결할 수 없어 예시 기록을 보여주고 있어요. 인터넷 연결을 확인한 뒤 앱을 다시 열어 주세요.'));
      return;
    }
    if (state.mode === 'cloud') {
      accountPanel.replaceChildren(
        h('div', { class: 'set-row' },
          h('div', {}, h('p', { class: 'set-row__title' }, accountName(state.user)), h('p', { class: 'set-row__desc' }, '기록이 이 계정에 저장돼요.')),
          h('button', { type: 'button', class: 'btn btn--secondary', onClick: () => api.signOut() }, '로그아웃')),
        photoUsageRow(state.user.id),
        retentionNote(),
        deleteAccountBlock());
      return;
    }
    accountPanel.replaceChildren(
      h('p', { class: 'set-note' }, '지금은 예시 기록이에요. 로그인해야 기록을 남기고 고칠 수 있어요.'),
      LoginForm({ idPrefix: 'acc', onSuccess: () => toast.show('로그인했어요.') }),
      retentionNote());
  }

  // ---- 지도 ----
  const scopeToggle = SegmentedToggle({
    label: '처음 열 지도', value: readDefaultScope(),
    options: [{ value: 'domestic', label: '국내' }, { value: 'world', label: '해외' }],
    onChange: (v) => { writeDefaultScope(v); toast.show('저장했어요.'); },
  });

  // ---- 거주 국가: '국내'의 기준 (국내/해외 통계 · 업적 판정) ----
  const homeSelect = h('select', { class: 'input set-home__select', id: 'set-home', 'aria-describedby': 'set-home-note' },
    homeOptions(maps).map((o) => h('option', { value: o.iso }, o.name)));
  const homeNote = h('p', { class: 'set-note', id: 'set-home-note' });
  function syncHome(iso) {
    homeSelect.value = iso;
    const L = scopeLabels(iso);
    scopeToggle.querySelectorAll('.segmented__opt').forEach((b, i) => { b.textContent = i === 0 ? L.domestic : L.world; });
    homeNote.textContent = isKR(iso)
      ? '국내는 시·군·구 지도, 해외는 세계 지도 기록으로 나눠요.'
      : `국내는 세계 지도의 ${homeSelect.selectedOptions[0]?.textContent || ''} 지역, 나머지는 해외로 나눠요. 시·군·구 지도와 국내 업적은 한국 데이터라 '한국' 여행으로만 보여요.`;
  }
  homeSelect.addEventListener('change', async () => {
    await setHomeCountry(homeSelect.value);
    toast.show(store.get().mode === 'cloud' ? '거주 국가를 바꿨어요. 이 계정의 다른 기기에도 적용돼요.' : '거주 국가를 바꿨어요.');
  });
  let homeShown = null;
  store.subscribe((st) => { if (st.home !== homeShown) { homeShown = st.home; syncHome(st.home); } });
  homeShown = store.get().home;
  syncHome(homeShown);
  // 칠하는 색: 고르면 지도 · 차트 · 아래 색 단계가 바로 바뀐다
  let themeId = readTheme();
  const themeName = h('span', { class: 'theme-name' });
  const swatch = (t) => h('button', {
    type: 'button', class: 'theme-swatch', style: `--sw: ${t.hex}`, 'aria-label': t.label, title: t.label,
    'aria-pressed': String(t.id === themeId),
    onClick: () => {
      themeId = t.id; saveTheme(t.id);
      swatches.forEach((b, i) => b.setAttribute('aria-pressed', String(THEMES[i].id === t.id)));
      themeName.textContent = t.label;
    },
  });
  const swatches = THEMES.map(swatch);
  themeName.textContent = THEMES.find((t) => t.id === themeId)?.label || '';
  const basicSw = swatches.filter((_, i) => !THEMES[i].group);
  const travelSw = swatches.filter((_, i) => THEMES[i].group === 'travel');
  const themePicker = h('div', { class: 'set-block' },
    h('p', { class: 'set-row__title' }, '칠하는 색 ', themeName),
    h('div', { class: 'theme-swatches', role: 'group', 'aria-label': '기본 색' }, basicSw),
    h('p', { class: 'set-sub' }, '여행지 테마 · 바탕색도 같은 결로 바뀌어요'),
    h('div', { class: 'theme-swatches theme-swatches--travel', role: 'group', 'aria-label': '여행지 테마' },
      travelSw.map((b) => h('span', { class: 'theme-chip' }, b, h('span', { class: 'theme-chip__label', 'aria-hidden': 'true' }, b.title)))));
  // 강조색 규칙: B(기본) = 가장 중요한 버튼 · 핵심 숫자도 칠하는 색 / A = 근흑색
  const ctaToggle = SegmentedToggle({
    label: '중요한 버튼 색', value: readCta(),
    options: [{ value: 'accent', label: '칠하는 색' }, { value: 'ink', label: '검정' }],
    onChange: (v) => { saveCta(v); toast.show('저장했어요.'); },
  });

  const legend = h('ol', { class: 'ramp', 'aria-label': '방문 횟수별 색' },
    Array.from({ length: 10 }, (_, i) => h('li', { class: 'ramp__step' },
      h('span', { class: 'ramp__swatch', style: { background: `var(--visit-${i + 1})` } }),
      h('span', { class: 'ramp__label num' }, i === 9 ? '10+' : String(i + 1)))));
  const marks = h('ul', { class: 'marks' },
    h('li', {}, h('span', { class: 'mark mark--planned', 'aria-hidden': 'true' }), STATUS_LABEL.planned),
    h('li', {}, h('span', { class: 'mark mark--wishlist', 'aria-hidden': 'true' }), STATUS_LABEL.wishlist));

  // ---- 피드백 ----
  function openFeedback() {
    window.LaunchFeedback?.open({ app: 'travel-log', lang: 'ko',
      theme: { bg: '#FFFFFF', ink: '#22241F', muted: '#5E615A', surface: '#F3F1EC', accent: '#22241F', accentInk: '#F9F8F6', radius: 12 } });
  }

  // ---- 내보내기 ----
  function exportCsv() {
    const { entries } = store.get();
    if (!entries.length) { toast.show('내보낼 기록이 없어요.', { error: true }); return; }
    // 마지막 '지역ID' 열 덕분에 다시 올릴 때 '중구'처럼 이름이 같은 지역도 정확히 찾는다 (여러 지역 여행은 첫 지역)
    // '지역' 열에는 여행의 모든 지역을 순서대로: '일본 오사카부 > 일본 교토부 > 일본 나라현'
    // '경로ID': 여러 지역 여행을 다시 올릴 때 모든 지역을 정확히 되살린다 (domestic:11140|world:jpn-1852)
    const head = ['시작일', '종료일', '구분', '상태', '지역', '동행', '세부장소', '메모', '항공료', '숙박비', '교통비', '식비', '기타비용', '합계', '지역ID', '경로ID'];
    const rows = entries.map((e) => [e.startDate, e.endDate, e.scope === 'domestic' ? '국내' : '해외', STATUS_LABEL[e.status],
      regionsOf(e).map((r) => maps.label(r.scope, r.regionId, r.regionName).full).join(' > '), e.companion, e.place, e.note, ...COST_KEYS.map((k) => e.costs[k] || 0), costTotal(e), e.regionId,
      regionsOf(e).map((r) => `${r.scope}:${r.regionId}`).join('|')]);
    downloadCsv([head, ...rows], '여행기록');
  }
  function downloadCsv(table, name) {
    const url = URL.createObjectURL(new Blob([`\ufeff${toCsv(table)}`], { type: 'text/csv;charset=utf-8' }));
    const a = h('a', { href: url, download: `${name}_${new Date().toISOString().slice(0, 10)}.csv` });
    document.body.append(a); a.click(); a.remove(); URL.revokeObjectURL(url);
    toast.show('CSV 파일을 내려받았어요.');
  }
  function exportFlightsCsv() {
    const { flights } = store.get();
    if (!flights.length) { toast.show('내보낼 비행 기록이 없어요.', { error: true }); return; }
    const sorted = [...flights].sort((a, b) => (a.date || '').localeCompare(b.date || ''));
    downloadCsv([FLIGHT_CSV_HEAD, ...sorted.map(flightCsvRow)], '비행기록');
  }

  // ---- 가져오기: 파일 고르기 → 미리보기(추가 · 이미 있음 · 확인 필요) → 확인하면 저장 ----
  const fileInput = h('input', { type: 'file', accept: '.csv,text/csv', id: 'import-file', class: 'sr-only' });
  const importPreview = h('div', { class: 'import-preview', hidden: true, 'aria-live': 'polite' });
  const pickLabel = h('label', { class: 'btn btn--secondary', for: 'import-file' }, icon('upload'), 'CSV 파일 고르기');
  pickLabel.addEventListener('click', (ev) => {
    if (!ensureLoggedIn('기록을 가져오려면 로그인이 필요해요. 가져온 기록은 로그인한 계정에 저장돼요.')) ev.preventDefault();
  });
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files[0];
    fileInput.value = '';
    if (!file) return;
    let plan;
    try { plan = planImport(await readTextFile(file), maps, store.get().entries); }
    catch (err) { plan = { error: `파일을 읽지 못했어요. ${err.message || ''}` }; }
    showPlan(importPreview, file.name, plan, importEntries);
  });

  // ---- 비행 기록 가져오기: 같은 미리보기 (공항 코드는 공항 목록에서 확인) ----
  const flightFileInput = h('input', { type: 'file', accept: '.csv,text/csv', id: 'import-flight-file', class: 'sr-only' });
  const flightPreview = h('div', { class: 'import-preview', hidden: true, 'aria-live': 'polite' });
  const flightPickLabel = h('label', { class: 'btn btn--secondary', for: 'import-flight-file' }, icon('upload'), 'CSV 파일 고르기');
  flightPickLabel.addEventListener('click', (ev) => {
    if (!ensureLoggedIn('비행 기록을 가져오려면 로그인이 필요해요.')) ev.preventDefault();
  });
  flightFileInput.addEventListener('change', async () => {
    const file = flightFileInput.files[0];
    flightFileInput.value = '';
    if (!file) return;
    let plan;
    try { plan = planFlightImport(await readTextFile(file), await loadFlightData(), store.get().flights); }
    catch (err) { plan = { error: `파일을 읽지 못했어요. ${err.message || ''}` }; }
    showPlan(flightPreview, file.name, plan, importFlights);
  });

  /** 미리보기: 새로 추가 · 이미 있음 · 확인 필요 → '가져오기'를 누르면 importer(ready) 로 저장 */
  function showPlan(importPreview, name, plan, importer) {
    importPreview.hidden = false;
    if (plan.error) {
      importPreview.replaceChildren(h('p', { class: 'import-preview__error' }, plan.error));
      return;
    }
    const { ready, duplicates, skipped } = plan;
    const confirmBtn = h('button', { type: 'button', class: 'btn btn--primary', disabled: !ready.length }, `${ready.length}건 가져오기`);
    confirmBtn.addEventListener('click', async () => {
      if (!ensureLoggedIn('기록을 가져오려면 로그인이 필요해요.')) return;
      confirmBtn.disabled = true; confirmBtn.textContent = '가져오는 중…';
      try {
        const n = await importer(ready);
        importPreview.hidden = true;
        toast.show(`${n}건을 가져왔어요.`);
      } catch (err) {
        confirmBtn.disabled = false; confirmBtn.textContent = `${ready.length}건 가져오기`;
        toast.show(`가져오지 못했어요. ${err.message || ''}`, { error: true });
      }
    });
    importPreview.replaceChildren(
      h('p', { class: 'import-preview__file' }, name),
      h('dl', { class: 'import-preview__counts' },
        h('div', {}, h('dt', {}, '새로 추가'), h('dd', { class: 'num' }, ready.length)),
        h('div', {}, h('dt', {}, '이미 있음'), h('dd', { class: 'num' }, duplicates)),
        h('div', {}, h('dt', {}, '확인 필요'), h('dd', { class: `num${skipped.length ? ' is-warn' : ''}` }, skipped.length))),
      skipped.length ? h('ul', { class: 'import-preview__issues' },
        skipped.slice(0, 6).map((s2) => h('li', {}, h('span', { class: 'num' }, `${s2.line}행`), s2.reason)),
        skipped.length > 6 ? h('li', { class: 'import-preview__more' }, `외 ${skipped.length - 6}건`) : null) : null,
      h('div', { class: 'import-preview__actions' },
        h('button', { type: 'button', class: 'btn btn--text', onClick: () => { importPreview.hidden = true; } }, '취소'),
        confirmBtn));
  }

  el.append(
    section('계정', '이메일로 받은 코드로 로그인해요. 비밀번호는 없어요.', accountPanel),
    section('지도', '국내의 기준이 되는 나라, 앱을 열 때 먼저 보일 지도, 칠하는 색과 그 농도 기준이에요.', h('div', { class: 'set-panel' },
      h('div', { class: 'set-block' },
        h('div', { class: 'set-row' }, h('label', { class: 'set-row__title', for: 'set-home' }, '거주 국가'), homeSelect),
        homeNote),
      h('div', { class: 'set-row' }, h('p', { class: 'set-row__title' }, '처음 열 지도'), scopeToggle),
      themePicker,
      h('div', { class: 'set-row' }, h('div', {}, h('p', { class: 'set-row__title' }, '중요한 버튼 색'), h('p', { class: 'set-row__desc' }, '＋ 기록 추가 같은 버튼과 핵심 숫자')), ctaToggle),
      h('div', { class: 'set-block' }, h('p', { class: 'set-row__title' }, '방문 횟수별 색'), legend, marks))),
    section('기록 가져오기', "CSV 파일을 올리면 기록에 더해져요. 'CSV 내려받기'로 받은 파일이나 같은 열 이름으로 만든 엑셀 CSV를 쓸 수 있어요. 이미 있는 기록은 건너뛰어요.", h('div', { class: 'set-panel' },
      h('div', { class: 'set-row' }, h('p', { class: 'set-row__title' }, 'CSV에서 기록 추가'), pickLabel, fileInput),
      importPreview,
      h('div', { class: 'set-row' }, h('p', { class: 'set-row__title' }, 'CSV에서 비행 추가'), flightPickLabel, flightFileInput),
      h('p', { class: 'set-note set-note--sub' }, "비행 CSV 열: 날짜 · 출발 · 도착(ICN 같은 공항 코드) · 항공사 · 편명 · 비행시간(분) · 거리(km) · 좌석 · 메모. 거리를 비워 두면 계산해요. 날짜 · 출발 · 도착 · 편명이 같은 비행은 건너뛰어요."),
      flightPreview)),
    section('기록 내보내기', '엑셀에서 열 수 있는 CSV 파일로 모든 여행 · 비행 기록을 받아요.', h('div', { class: 'set-panel' },
      h('div', { class: 'set-row' },
        h('p', { class: 'set-row__title' }, '기록 ', exportCount, '건'),
        h('button', { type: 'button', class: 'btn btn--secondary', onClick: exportCsv }, icon('download'), 'CSV 내려받기')),
      h('div', { class: 'set-row' },
        h('p', { class: 'set-row__title' }, '비행 ', flightExportCount, '건'),
        h('button', { type: 'button', class: 'btn btn--secondary', onClick: exportFlightsCsv }, icon('download'), '비행 CSV 내려받기')))),
    section('피드백', '불편했던 점이나 있었으면 하는 기능을 알려 주세요. 보낸 내용만 전해지고, 기록은 함께 가지 않아요.', h('div', { class: 'set-panel' },
      h('div', { class: 'set-row' },
        h('p', { class: 'set-row__title' }, '의견 보내기'),
        h('button', { type: 'button', class: 'btn btn--secondary', onClick: openFeedback }, '피드백 보내기')))),
    // 지도 출처 (CC BY 4.0 은 출처 표시가 조건)
    section('지도 출처', null, h('div', { class: 'set-panel' },
      h('p', { class: 'set-note' },
        `국내 지도: ${maps.krMeta.version.slice(0, 4)}년 ${Number(maps.krMeta.version.slice(4, 6))}월 기준 행정구역. `,
        '통계청 SGIS 행정동 경계(공공누리 제1유형)를 ',
        h('a', { href: 'https://github.com/vuski/admdongkor', target: '_blank', rel: 'noopener' }, 'vuski/admdongkor'),
        '가 가공한 자료를 시·군·구로 합쳐 썼어요 (CC BY 4.0).'))),
    // 비행 통계 · 업적에서 견주는 기준 수치 (공식 출처가 있는 것만 — js/data/flightFacts.js)
    section('비교 기준 출처', '비행 거리 · 시간을 견줄 때 쓰는 수치예요.', h('div', { class: 'set-panel' },
      h('ul', { class: 'set-sources' }, verifiedFacts().map((f) => h('li', {},
        h('span', {}, f.label), ' ',
        h('a', { href: f.source, target: '_blank', rel: 'noopener' }, new URL(f.source).hostname.replace(/^www\./, ''))))),
      h('p', { class: 'set-note' }, '항공사 로고의 상표권은 각 항공사에 있으며, 어느 항공사인지 알아보기 위해서만 씁니다.'))));

  function render(state) {
    renderAccount(state);
    exportCount.textContent = state.entries.length;
    flightExportCount.textContent = state.flights.length;
  }
  let lastKey = '';
  store.subscribe((state) => {
    const key = `${state.mode}|${state.backend}|${state.user?.id}`;
    if (key !== lastKey) { lastKey = key; renderAccount(state); }     // 입력 중인 폼을 지우지 않게
    exportCount.textContent = state.entries.length;
    flightExportCount.textContent = state.flights.length;
  });
  render(store.get());
  lastKey = `${store.get().mode}|${store.get().backend}|${store.get().user?.id}`;
  return { el };
}
