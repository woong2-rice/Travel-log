// 기록 추가 · 수정 폼.
// 필수(상태, 날짜)는 처음부터 보이고, 동행 · 비용 · 사진 · 메모는 접어 둔다.
// 접힌 제목 옆에는 지금 입력된 값이 짧게 보여서 펼치지 않아도 내용을 안다.
// 맨 위 '지역'은 여행 하나의 지역 목록이다 (오사카 → 교토 → 나라): 추가 · 빼기 · ▲▼ 순서, 지역마다 간 날(선택).
// 국내와 해외를 섞을 수 있고, 항공료 칸은 목록에 해외 지역이 있을 때만 보인다.
import { h, icon, disclosure } from '../lib/dom.js';
import { SegmentedToggle } from './controls.js';
import { PrivateImage, clearPrivateSrc } from './PrivateImage.js';
import { compressImage } from '../lib/image.js';
import { TripFlightFields } from './TripFlights.js';
import { COST_KEYS, COST_LABEL, fmtInt, fmtWon, todayIso } from '../lib/format.js';
import { searchRegions } from '../data/regionSearch.js';
import { regionsOf } from '../data/regions.js';
import { loadRegionPrompts, promptFor } from '../data/regionPrompts.js';

const STATUS_OPTIONS = [
  { value: 'visited', label: '다녀왔어요' },
  { value: 'planned', label: '계획 중' },
  { value: 'wishlist', label: '가고 싶어요' },
];

const digits = (v) => Number(String(v).replace(/[^\d]/g, '')) || 0;

export function EntryForm({
  scope, regionId, regionName, displayName = regionName, entry = null, linkedFlights = null, suggestions = [],
  maps = null, onSubmit, onCancel,
}) {
  let status = entry?.status || 'visited';
  let dropFlightCostOk = false;                               // 해외 지역을 모두 빼며 항공료를 버려도 되는지 한 번 물었나
  let photoBlob = null;
  let photoUrl = entry?.photo || null;
  let removePhoto = false;

  // ---- 비행: 가는 편 + 돌아오는 편을 여행 날짜에 맞춰 함께 남긴다. 고칠 때는 연결된 비행을 채워 둔다 ----
  const flightBox = TripFlightFields({ linked: linkedFlights });

  // ---- 지역: 여행 하나에 여러 곳. 지도의 '지역 찾기'와 같은 검색으로 더한다 ----
  const initialRegions = entry ? regionsOf(entry) : [{ scope, regionId, regionName, visitDate: null }];
  let regions = initialRegions.map((r) => ({ ...r }));
  // 사진: 'trip' = 여행 대표 사진 1장, 'region' = 지역마다 사진 (지역 줄마다 고른다). 지역 사진이 하나라도 있으면 'region'으로 연다
  let photoMode = initialRegions.some((r) => r.photo) ? 'region' : 'trip';
  let dropRegionPhotosOk = false;                             // '대표 1장'으로 바꾸며 지역 사진을 버려도 되는지 한 번 물었나
  const sameList = (x, y) => x.length === y.length && x.every((r, i) => r.scope === y[i].scope && r.regionId === y[i].regionId);
  const fullName = (r) => (maps ? maps.label(r.scope, r.regionId, r.regionName).full : r.regionName);
  const hasWorld = () => regions.some((r) => r.scope === 'world');

  const regionList = h('ol', { class: 'form__regions', 'aria-label': '이 여행의 지역 (순서대로)' });
  const regionNote = h('p', { class: 'form__region-note', role: 'status', hidden: true });
  const addBtn = h('button', { type: 'button', class: 'btn btn--text form__region-add', 'aria-expanded': 'false', 'aria-controls': 'f-region-find' }, icon('plus'), '지역 추가');
  const finderInput = h('input', {
    class: 'input', type: 'search', id: 'f-region', placeholder: '더할 지역이나 나라 이름', autocomplete: 'off', enterkeyhint: 'search',
    'aria-label': '더할 지역 찾기',
  });
  const finderList = h('ul', { class: 'map-search__results form__region-results' });
  const finder = h('div', { class: 'form__region-find', id: 'f-region-find', hidden: true }, finderInput, finderList);

  function renderRegions(focus = null) {
    regionList.replaceChildren(...regions.map((r, i) => {
      const name = fullName(r);
      const date = h('input', {
        class: 'input form__region-date', type: 'date', value: r.visitDate || '', 'aria-label': `${name}에 간 날 (선택)`,
      });
      date.addEventListener('change', () => { regions[i].visitDate = date.value || null; });
      const tool = (act, iconName, label, disabled, fn) => h('button', {
        type: 'button', class: 'icon-btn form__region-btn', 'data-act': act, 'aria-label': label, disabled, onClick: fn,
      }, icon(iconName));
      return h('li', { class: `form__region-item${photoMode === 'region' ? ' has-photo' : ''}` },
        h('span', { class: 'form__region-num num', 'aria-hidden': 'true' }, i + 1),
        h('span', { class: 'form__region-name' }, name),
        date,
        photoMode === 'region' ? regionPhotoControl(r, i, name) : null,
        h('span', { class: 'form__region-tools' },
          tool('up', 'up', `${name} 앞으로`, i === 0, () => move(i, -1)),
          tool('down', 'down', `${name} 뒤로`, i === regions.length - 1, () => move(i, 1)),
          tool('remove', 'close', `${name} 빼기`, regions.length === 1, () => removeAt(i))));
    }));
    syncPhoto?.();
    if (focus) {
      // 맨 앞/뒤로 가서 그 버튼이 꺼졌으면 같은 줄의 다른 버튼으로 (키보드 위치를 잃지 않게)
      const item = regionList.children[focus.index];
      (item?.querySelector(`[data-act="${focus.act}"]:not([disabled])`) || item?.querySelector('button:not([disabled])'))?.focus();
    }
    const changed = entry && !sameList(regions, initialRegions);
    regionNote.hidden = !changed;
    regionNote.textContent = changed ? `저장하면 이 여행의 지역이 ${regions.map(fullName).join(' → ')}(으)로 바뀌어요. 지도 · 연표 · 통계도 함께 바뀌어요.` : '';
    dropFlightCostOk = false;
    syncFlightCost?.();
    syncPrompt?.();
  }
  /** 지역 줄의 사진: 미리보기 + 고르기 + 빼기 (지역마다 사진일 때만) */
  function regionPhotoControl(r, i, name) {
    const id = `f-rphoto-${i}`;
    const src = r._preview || r.photo;
    const input = h('input', { type: 'file', accept: 'image/*', id, class: 'sr-only' });
    input.addEventListener('change', async () => {
      const file = input.files[0];
      if (!file) return;
      try {
        const blob = await compressImage(file);
        if (r._preview) URL.revokeObjectURL(r._preview);
        r._blob = blob; r._preview = URL.createObjectURL(blob);
        renderRegions();
        regionList.children[i]?.querySelector('.form__region-photo-pick')?.focus();
      } catch (err) { showError(err.message); }
    });
    return h('span', { class: 'form__region-photo' },
      src ? PrivateImage(src, { class: 'form__region-thumb', alt: `${name} 사진` }) : null,
      h('label', { class: 'btn btn--text form__region-photo-pick', for: id, tabindex: '0' }, icon('photo'), src ? '바꾸기' : '사진'),
      src ? h('button', {
        type: 'button', class: 'btn btn--text btn--danger', 'aria-label': `${name} 사진 빼기`,
        onClick: () => { if (r._preview) URL.revokeObjectURL(r._preview); r._blob = null; r._preview = null; r.photo = null; renderRegions(); },
      }, '빼기') : null,
      input);
  }
  function move(i, d) {
    const j = i + d;
    [regions[i], regions[j]] = [regions[j], regions[i]];
    renderRegions({ index: j, act: d < 0 ? 'up' : 'down' });
  }
  function removeAt(i) {
    regions.splice(i, 1);
    renderRegions({ index: Math.min(i, regions.length - 1), act: 'remove' });
    if (!regionList.contains(document.activeElement)) addBtn.focus();
  }
  const openFinder = (open) => {
    finder.hidden = !open;
    addBtn.setAttribute('aria-expanded', String(open));
    if (open) { finderInput.value = ''; finderList.replaceChildren(); finderInput.focus(); }
  };
  addBtn.addEventListener('click', () => openFinder(finder.hidden));
  const choose = (r) => {
    if (regions.some((x) => x.scope === r.scope && x.regionId === r.id)) {
      finderList.replaceChildren(h('li', { class: 'map-search__none' }, `${r.full}은(는) 이미 들어 있어요.`));
      return;
    }
    regions.push({ scope: r.scope, regionId: r.id, regionName: r.raw, visitDate: null });
    openFinder(false);
    renderRegions();
    addBtn.focus();
  };
  finderInput.addEventListener('input', () => {
    const found = maps ? searchRegions(maps, finderInput.value) : [];
    finderList.replaceChildren(...(found.length || !finderInput.value.trim()
      ? found.map((r) => h('li', {}, h('button', { type: 'button', class: 'map-search__item', onClick: () => choose(r) },
        h('span', {}, r.name), h('span', { class: 'map-search__parent' }, r.parent))))
      : [h('li', { class: 'map-search__none' }, '맞는 지역이 없어요.')]));
  });
  finderInput.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') { ev.preventDefault(); const first = maps && searchRegions(maps, finderInput.value)[0]; if (first) choose(first); }
    if (ev.key === 'Escape') { ev.stopPropagation(); openFinder(false); addBtn.focus(); }
  });
  const regionBox = h('div', { class: 'field form__region' },
    h('span', { class: 'field__label', id: 'f-regions-label' }, '지역'),
    regionList,
    maps ? addBtn : null, maps ? finder : null,
    regionNote);
  let syncFlightCost = null;        // 비용 칸을 만든 뒤 채운다
  let syncPhoto = null;             // 사진 칸을 만든 뒤 채운다
  let syncPrompt = null;            // 메모 칸을 만든 뒤 채운다

  // ---- 필수: 상태 + 날짜 ----
  const statusToggle = SegmentedToggle({
    label: '상태', options: STATUS_OPTIONS, value: status, className: 'segmented--fill',
    onChange: (v) => { status = v; syncDates(); },
  });
  const start = h('input', { class: 'input', type: 'date', id: 'f-start', value: entry?.startDate || todayIso(), required: true });
  const end = h('input', { class: 'input', type: 'date', id: 'f-end', value: entry?.endDate && entry.endDate !== entry.startDate ? entry.endDate : '' });
  start.addEventListener('change', () => { end.min = start.value; });
  end.min = start.value;
  const dates = h('div', { class: 'form__dates' },
    h('label', { class: 'field', for: 'f-start' }, h('span', { class: 'field__label' }, '떠난 날'), start),
    h('label', { class: 'field', for: 'f-end' }, h('span', { class: 'field__label' }, '돌아온 날 (당일이면 비워 두기)'), end));
  function syncDates() { dates.hidden = status === 'wishlist'; if (flightBox) flightBox.el.hidden = status === 'wishlist'; }
  syncDates();

  // ---- 동행 ----
  const companion = h('input', { class: 'input', id: 'f-companion', value: entry?.companion || '', placeholder: '이름을 쉼표로 나눠 적기', autocomplete: 'off' });
  const chips = suggestions.slice(0, 6).map((name) => h('button', {
    type: 'button', class: 'pick', 'aria-pressed': 'false',
    onClick: () => {
      const names = companion.value.split(',').map((t) => t.trim()).filter(Boolean);
      const has = names.includes(name);
      companion.value = (has ? names.filter((n) => n !== name) : [...names, name]).join(', ');
      syncCompanion();
    },
  }, name));
  const companionBox = disclosure({ title: '동행', className: 'form__more' },
    h('label', { class: 'field', for: 'f-companion' }, h('span', { class: 'sr-only' }, '동행'), companion),
    chips.length ? h('div', { class: 'picks', role: 'group', 'aria-label': '전에 함께 간 사람' }, chips) : null);
  function syncCompanion() {
    const names = companion.value.split(',').map((t) => t.trim()).filter(Boolean);
    chips.forEach((c) => c.setAttribute('aria-pressed', String(names.includes(c.textContent))));
    companionBox.setPreview(names.length === 0 ? '' : names.length === 1 ? names[0] : `${names[0]} 외 ${names.length - 1}명`);
  }
  companion.addEventListener('input', syncCompanion);

  // ---- 비용 ----
  const costKeys = COST_KEYS;                                     // 항공료 칸은 해외 지역이 있을 때만 보인다
  const shownCostKeys = () => (hasWorld() ? COST_KEYS : COST_KEYS.filter((k) => k !== 'flight'));
  const costInputs = Object.fromEntries(costKeys.map((k) => [k, h('input', {
    class: 'input num', id: `f-cost-${k}`, inputmode: 'numeric', autocomplete: 'off', placeholder: '0',
    value: entry?.costs?.[k] ? fmtInt(entry.costs[k]) : '',
  })]));
  const costTotalEl = h('span', { class: 'num' });
  const costBox = disclosure({ title: '비용', className: 'form__more' },
    h('div', { class: 'form__costs' }, costKeys.map((k) => h('label', { class: 'field field--cost', for: `f-cost-${k}`, 'data-cost': k },
      h('span', { class: 'field__label' }, COST_LABEL[k]),
      h('span', { class: 'input-unit' }, costInputs[k], h('span', { class: 'input-unit__suffix', 'aria-hidden': 'true' }, '원'))))),
    h('p', { class: 'form__total' }, '합계 ', costTotalEl));
  syncFlightCost = () => {
    const flightField = costBox.querySelector('[data-cost="flight"]');
    if (flightField) flightField.hidden = !hasWorld();
    syncCost();
  };
  function syncCost() {
    const total = shownCostKeys().reduce((s2, k) => s2 + digits(costInputs[k].value), 0);
    costTotalEl.textContent = fmtWon(total);
    costBox.setPreview(total ? fmtWon(total) : '');
  }
  Object.values(costInputs).forEach((inp) => {
    inp.addEventListener('input', syncCost);
    inp.addEventListener('blur', () => { const n = digits(inp.value); inp.value = n ? fmtInt(n) : ''; });
  });

  // ---- 사진 ----
  const fileInput = h('input', { type: 'file', accept: 'image/*', id: 'f-photo', class: 'sr-only' });
  const preview = PrivateImage(photoUrl, { class: 'form__photo', alt: '고른 사진 미리보기', hidden: !photoUrl });
  const removeBtn = h('button', { type: 'button', class: 'btn btn--text btn--danger', hidden: !photoUrl }, '사진 빼기');
  const photoModeToggle = SegmentedToggle({
    label: '사진 넣는 방식', value: photoMode, className: 'segmented--fill form__photo-mode',
    options: [{ value: 'trip', label: '여행 대표 1장' }, { value: 'region', label: '지역마다' }],
    onChange: (v) => { photoMode = v; dropRegionPhotosOk = false; renderRegions(); },
  });
  const photoModeNote = h('p', { class: 'form__region-note' });
  const photoBox = disclosure({ title: '사진', className: 'form__more' },
    photoModeToggle, photoModeNote,
    h('div', { class: 'form__photo-row' },
      preview,
      h('div', { class: 'form__photo-actions' },
        h('label', { class: 'btn btn--secondary', for: 'f-photo' }, icon('photo'), photoUrl ? '다른 사진 고르기' : '사진 고르기'),
        removeBtn),
      fileInput));
  syncPhoto = () => {
    const regionCount = photoMode === 'region' ? regions.filter((r) => r._preview || r.photo).length : 0;
    const n = (preview.hidden ? 0 : 1) + regionCount;
    photoBox.setPreview(n ? `${n}장` : '');
    photoModeNote.textContent = photoMode === 'region'
      ? '위 지역 목록의 줄마다 사진을 넣어요. 아래 대표 사진은 연표 썸네일로 쓰이고, 없으면 첫 지역 사진을 써요.'
      : '여행 전체에 사진 한 장. 지도 사진 모드에서는 이 여행의 모든 지역에 같은 사진이 깔려요.';
  };
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files[0];
    if (!file) return;
    try {
      photoBlob = await compressImage(file);
      if (preview.dataset.objurl) URL.revokeObjectURL(preview.dataset.objurl);
      preview.dataset.objurl = URL.createObjectURL(photoBlob);
      clearPrivateSrc(preview);
      preview.src = preview.dataset.objurl;
      preview.hidden = false; removeBtn.hidden = false; removePhoto = false;
      syncPhoto();
    } catch (err) { showError(err.message); }
  });
  removeBtn.addEventListener('click', () => {
    photoBlob = null; removePhoto = true; preview.hidden = true; removeBtn.hidden = true; fileInput.value = '';
    syncPhoto();
  });

  // ---- 메모 ----
  const place = h('input', { class: 'input', id: 'f-place', value: entry?.place || '', placeholder: scope === 'world' ? '예: 삿포로, 오타루' : '예: 애월, 협재' });
  const note = h('textarea', { class: 'input', id: 'f-note', rows: 3, placeholder: '기억하고 싶은 한 줄' }, entry?.note || '');
  const memoBox = disclosure({ title: '메모', className: 'form__more' },
    h('label', { class: 'field', for: 'f-place' }, h('span', { class: 'field__label' }, '세부 장소'), place),
    h('label', { class: 'field', for: 'f-note' }, h('span', { class: 'field__label' }, '메모'), note));
  const syncMemo = () => memoBox.setPreview([place.value.trim(), note.value.trim()].filter(Boolean).join(' · ').slice(0, 24));
  // 그 지역에서 무엇을 남길지 묻는 한 줄. 메모 빈칸의 안내 글로도 쓴다. 저장되는 값은 없다.
  // 해외는 '세부 장소'에 도시 이름을 적으면 그 도시의 질문으로 바뀐다.
  const promptLine = h('p', { class: 'form__prompt', hidden: true });
  syncPrompt = () => {
    const q = promptFor(regions, undefined, { place: place.value });
    promptLine.textContent = q; promptLine.hidden = !q;
    note.placeholder = q || '기억하고 싶은 한 줄';
  };
  loadRegionPrompts().then(() => syncPrompt?.());
  place.addEventListener('input', () => { syncMemo(); syncPrompt(); });
  note.addEventListener('input', syncMemo);

  // ---- 제출 ----
  const errorEl = h('p', { class: 'form__error', role: 'alert', hidden: true });
  function showError(text) { errorEl.textContent = text; errorEl.hidden = false; }
  const submitLabel = entry ? '수정 저장' : '기록 저장';
  const submit = h('button', { type: 'submit', class: 'btn btn--primary' }, submitLabel);

  const form = h('form', { class: 'entry-form', novalidate: true, 'aria-label': `${displayName} 기록 ${entry ? '수정' : '추가'}` },
    h('div', { class: 'form__essentials' },
      regionBox,
      promptLine,
      h('div', { class: 'field' }, h('span', { class: 'field__label', id: 'f-status-label' }, '상태'), statusToggle),
      dates),
    h('div', { class: 'form__group' }, scope === 'world' ? flightBox?.el : null, companionBox, costBox, photoBox, memoBox, scope === 'world' ? null : flightBox?.el),
    errorEl,
    h('div', { class: 'form__actions' },
      h('button', { type: 'button', class: 'btn btn--text', onClick: () => onCancel?.() }, '취소'),
      submit));

  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    errorEl.hidden = true;
    if (status !== 'wishlist') {
      if (!start.value) { showError('떠난 날을 골라 주세요.'); start.focus(); return; }
      if (end.value && end.value < start.value) { showError('돌아온 날이 떠난 날보다 빨라요.'); end.focus(); return; }
    }
    // '가고 싶어요'로 바꾸면 날짜가 없어지므로 연결된 비행은 그대로 둔다 (비행 탭에서 따로 관리)
    const trip = status === 'wishlist' ? { flights: [], removed: [] } : flightBox.collect(start.value, end.value || start.value);
    if (trip.error) { showError(trip.error); flightBox.el.open = true; flightBox.el.scrollIntoView({ block: 'center' }); return; }
    const costs = Object.fromEntries(COST_KEYS.map((k) => [k, costInputs[k] ? digits(costInputs[k].value) : 0]));
    // 해외 지역을 모두 빼면 항공료 칸이 없어진다: 적어 둔 금액이 있으면 한 번 묻고, 다시 누르면 비우고 저장
    if (!hasWorld() && costs.flight) {
      if (!dropFlightCostOk) {
        dropFlightCostOk = true;
        showError(`해외 지역이 없으면 항공료 칸이 없어서 적어 둔 항공료 ${fmtWon(costs.flight)}은 지워져요. 그래도 저장하려면 '${submitLabel}'을 한 번 더 눌러 주세요.`);
        return;
      }
      costs.flight = 0;
    }
    // '여행 대표 1장'이면 지역 사진은 뺀다: 있던 것이 있으면 한 번 묻고, 다시 누르면 비우고 저장
    const regionPhotoCount = regions.filter((r) => r.photo || r._blob).length;
    if (photoMode === 'trip' && regionPhotoCount) {
      if (!dropRegionPhotosOk) {
        dropRegionPhotosOk = true;
        showError(`'여행 대표 1장'으로 저장하면 지역 사진 ${regionPhotoCount}장이 지워져요. 그래도 저장하려면 '${submitLabel}'을 한 번 더 눌러 주세요.`);
        return;
      }
    }
    const keepRegionPhotos = photoMode === 'region';
    const regionPhotoBlobs = new Map(keepRegionPhotos
      ? regions.filter((r) => r._blob).map((r) => [`${r.scope}:${r.regionId}`, r._blob]) : []);
    const [first] = regions;
    const draft = {
      scope: first.scope, regionId: first.regionId, regionName: first.regionName,
      regions: regions.map(({ _blob, _preview, ...r }) => ({ ...r, photo: keepRegionPhotos ? r.photo || null : null })), status,
      startDate: status === 'wishlist' ? null : start.value,
      endDate: status === 'wishlist' ? null : (end.value || start.value),
      companion: companion.value.split(',').map((t) => t.trim()).filter(Boolean).join(', '),
      place: place.value.trim(), note: note.value.trim(), costs,
    };
    submit.disabled = true;
    submit.textContent = '저장하는 중…';
    try {
      await onSubmit?.(draft, { photoBlob, removePhoto, regionPhotoBlobs, flights: trip.flights, removedFlights: trip.removed || [] });
    } catch (err) {
      console.error(err);
      showError(`저장하지 못했어요. ${err.message || '네트워크를 확인하고 다시 눌러 주세요.'}`);
      submit.disabled = false;
      submit.textContent = submitLabel;
    }
  });

  renderRegions(); syncCompanion(); syncPhoto(); syncMemo();
  form.focusFirst = () => start.focus({ preventScroll: true });
  return form;
}
