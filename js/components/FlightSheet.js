// 비행 기록 입력 시트. 날짜 · 출발/도착 공항(검색) · ↓↑ 바꾸기 · 항공사/편명(선택) · 비행시간(선택).
// 거리는 두 공항 좌표로 바로 계산하고, 비행시간을 비우면 거리로 추정해 '약'으로 보여준다.
// 저장한 뒤 도착 나라가 지도에 아직 없으면 "지도에도 칠할까요?" 를 같은 시트에서 묻는다.
import { h, icon, disclosure } from '../lib/dom.js';
import { createBottomSheet } from './BottomSheet.js';
import { CloseButton } from './controls.js';
import { store, saveFlight, removeFlight, saveEntry, countryVisited, routeForFlightNo } from '../data/store.js';
import {
  loadFlightData, searchAirports, searchAirlines, airportLabel, haversineKm, estimateMin, regionForAirport,
} from '../data/flightData.js';
import { fmtKm, fmtDuration, todayIso } from '../lib/format.js';

const SEATS = [
  { value: 'economy', label: '이코노미' },
  { value: 'premium', label: '프리미엄 이코노미' },
  { value: 'business', label: '비즈니스' },
  { value: 'first', label: '퍼스트' },
];

/**
 * 검색해서 하나 고르는 입력칸 (공항 · 항공사 공용).
 *   search(text) → 후보 목록, describe(item) → { code, title, sub }
 *   freeText(text) → 목록에 없는 값을 그대로 받을 때의 항목 (없으면 목록에서만 고른다)
 */
export function Picker({ id, label, placeholder, search, describe, freeText, onChange }) {
  let selected = null;
  const input = h('input', {
    class: 'input', id, type: 'text', placeholder, autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false',
    role: 'combobox', 'aria-expanded': 'false', 'aria-controls': `${id}-list`, 'aria-autocomplete': 'list',
  });
  const list = h('ul', { class: 'fl-pick__results', id: `${id}-list`, role: 'listbox' });
  const el = h('div', { class: 'fl-pick' },
    h('label', { class: 'field', for: id }, h('span', { class: 'field__label' }, label), input), list);

  const show = (items) => {
    list.replaceChildren(...items.map((item) => {
      const d = describe(item);
      return h('li', { role: 'option' }, h('button', { type: 'button', class: 'fl-pick__item', tabindex: '-1', onClick: () => set(item, true) },
        h('span', { class: 'fl-pick__code' }, d.code),
        h('span', { class: 'fl-pick__text' }, h('span', { class: 'fl-pick__title' }, d.title), d.sub ? h('span', { class: 'fl-pick__sub' }, d.sub) : null)));
    }));
    input.setAttribute('aria-expanded', String(items.length > 0));
  };
  function set(item, notify = false) {
    selected = item || null;
    const d = item && describe(item);
    input.value = d ? [d.code, d.title].filter(Boolean).join(' · ') : '';
    show([]);
    if (notify) onChange?.(selected);
  }

  list.addEventListener('mousedown', (ev) => ev.preventDefault());     // 후보를 누를 때 입력칸 포커스를 잃지 않게
  input.addEventListener('focus', () => input.select());
  input.addEventListener('input', () => {
    if (selected) { selected = null; onChange?.(null); }
    show(search(input.value));
  });
  input.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') {
      ev.preventDefault();                                             // 폼 제출 대신 첫 후보를 고른다
      const first = search(input.value)[0];
      if (!selected && first) set(first, true);
    }
    if (ev.key === 'Escape' && list.childElementCount) { ev.stopPropagation(); show([]); }
  });
  input.addEventListener('blur', () => setTimeout(() => {
    if (!selected && input.value.trim()) {
      const text = input.value.trim();
      const exact = search(text).find((item) => describe(item).code.toLowerCase() === text.toLowerCase());
      const item = exact || freeText?.(text);
      if (item) set(item, true);
    }
    show([]);
  }, 180));

  return { el, set, focus: () => input.focus({ preventScroll: true }), get value() { return selected; } };
}

export function createFlightSheet({ maps, toast }) {
  const sheet = createBottomSheet({ label: '비행 기록' });
  const head = (title) => h('header', { class: 'fl-head' },
    h('h2', { class: 'rs-head__title', tabindex: '-1' }, title), CloseButton('비행 기록 시트 닫기', () => sheet.close()));

  async function open(flight = null) {
    sheet.body.replaceChildren(head(flight ? '비행 수정' : '비행 추가'), h('p', { class: 'empty-line', role: 'status' }, '공항 목록을 불러오는 중…'));
    sheet.open('full');
    let data;
    try { data = await loadFlightData(); } catch (err) {
      console.error(err);
      sheet.body.replaceChildren(head('비행 추가'), h('p', { class: 'form__error', role: 'alert' }, '공항 목록을 불러오지 못했어요. 네트워크를 확인하고 다시 열어 주세요.'));
      return;
    }
    renderForm(flight, data);
  }

  function renderForm(flight, data) {
    const date = h('input', { class: 'input', type: 'date', id: 'fl-date', value: flight?.date || todayIso(), required: true });

    // ---- 출발 · 도착 ----
    const airportDesc = (a) => ({ code: a.iata, ...airportLabel(a) });
    const dep = Picker({ id: 'fl-dep', label: '출발 공항', placeholder: '코드 · 한글 · 영문 (예: ICN, 인천)', search: searchAirports, describe: airportDesc, onChange: syncCalc });
    const arr = Picker({ id: 'fl-arr', label: '도착 공항', placeholder: '예: NRT, 나리타, Tokyo', search: searchAirports, describe: airportDesc, onChange: syncCalc });
    // 목록에서 빠진 옛 공항 코드로 저장된 기록도 수정할 수 있게, 코드만 가진 항목으로 채운다
    const known = (code) => data.airport(code) || (code ? { iata: code, name: '목록에 없는 공항', city: null, countryKo: '' } : null);
    dep.set(known(flight?.dep));
    arr.set(known(flight?.arr));
    const swap = h('button', {
      type: 'button', class: 'icon-btn fl-swap', 'aria-label': '출발과 도착 바꾸기',
      onClick: () => { const a = dep.value; dep.set(arr.value); arr.set(a); syncCalc(); },
    }, icon('swap'));

    // ---- 항공사 · 편명 (선택) ----
    const airlineDesc = (l) => ({ code: l.iata, title: l.name_ko || l.name_en || '', sub: l.name_ko ? l.name_en : '' });
    const freeAirline = (text) => (/^[A-Za-z0-9]{2}$/.test(text) ? { iata: text.toUpperCase(), name_ko: '', name_en: '' } : null);
    const airline = Picker({ id: 'fl-airline', label: '항공사 (선택)', placeholder: '예: KE, 대한항공', search: searchAirlines, describe: airlineDesc, freeText: freeAirline });
    if (flight?.airline) airline.set(data.airline(flight.airline) || freeAirline(flight.airline));
    const flightNo = h('input', { class: 'input', id: 'fl-no', value: flight?.flightNo || '', placeholder: '예: KE703', autocomplete: 'off', autocapitalize: 'characters', maxlength: 8 });
    const noHint = h('p', { class: 'fl-no-hint', role: 'status', hidden: true });
    flightNo.addEventListener('blur', () => {
      flightNo.value = flightNo.value.replace(/\s+/g, '').toUpperCase();
      const code = flightNo.value.match(/^([A-Z0-9]{2})\d{1,4}[A-Z]?$/)?.[1];      // 편명 앞 두 글자로 항공사를 채운다
      if (code && !airline.value) airline.set(data.airline(code) || freeAirline(code));
      // 전에 탄 같은 편명이면 그때 공항으로 (도착 공항이 비어 있을 때만 — 고른 공항은 덮지 않는다)
      const past = !arr.value && routeForFlightNo(store.get().flights, flightNo.value, flight?.id);
      if (past) {
        dep.set(known(past.dep)); arr.set(known(past.arr));
        noHint.textContent = `지난 비행(${past.date.replaceAll('-', '.')})에서 ${past.dep} → ${past.arr} 공항을 채웠어요.`;
        noHint.hidden = false;
        syncCalc();
      }
    });

    // ---- 비행시간 (선택) ----
    const hours = h('input', { class: 'input num', id: 'fl-h', inputmode: 'numeric', placeholder: '0', maxlength: 2, value: flight?.durationMin ? String(Math.floor(flight.durationMin / 60)) : '' });
    const mins = h('input', { class: 'input num', id: 'fl-m', inputmode: 'numeric', placeholder: '0', maxlength: 2, value: flight?.durationMin ? String(flight.durationMin % 60) : '' });
    const typedMin = () => (Number(hours.value.replace(/\D/g, '')) || 0) * 60 + (Number(mins.value.replace(/\D/g, '')) || 0);
    hours.addEventListener('input', syncCalc);
    mins.addEventListener('input', syncCalc);

    // ---- 거리 · 시간 요약 ----
    const calc = h('p', { class: 'fl-calc', 'aria-live': 'polite' });
    const distance = () => (dep.value?.lat !== undefined && arr.value?.lat !== undefined ? haversineKm(dep.value, arr.value) : (flight?.distanceKm || 0));
    function syncCalc() {
      if (!dep.value || !arr.value) { calc.replaceChildren('출발과 도착을 고르면 거리가 계산돼요.'); return; }
      const km = distance();
      const typed = typedMin();
      calc.replaceChildren('거리 ', h('span', { class: 'num fl-calc__num' }, fmtKm(km)), ' · 비행시간 ',
        h('span', { class: 'fl-calc__num' }, `${typed ? '' : '약 '}${fmtDuration(typed || estimateMin(km))}`),
        typed ? null : h('span', { class: 'fl-calc__hint' }, ' (비워 두면 거리로 추정)'));
    }

    // ---- 좌석 · 메모 (접어 둔다) ----
    let seat = flight?.seatClass || '';
    const seatChips = SEATS.map((o) => h('button', {
      type: 'button', class: 'pick', 'aria-pressed': String(seat === o.value),
      onClick: () => { seat = seat === o.value ? '' : o.value; syncMore(); },
    }, o.label));
    const note = h('textarea', { class: 'input', id: 'fl-note', rows: 2, placeholder: '창가 자리, 기내식, 지연 등' }, flight?.note || '');
    const more = disclosure({ title: '좌석 · 메모', className: 'form__more' },
      h('div', { class: 'picks', role: 'group', 'aria-label': '좌석 등급' }, seatChips),
      h('label', { class: 'field', for: 'fl-note' }, h('span', { class: 'field__label' }, '메모'), note));
    function syncMore() {
      seatChips.forEach((c, i) => c.setAttribute('aria-pressed', String(SEATS[i].value === seat)));
      more.setPreview([SEATS.find((o) => o.value === seat)?.label, note.value.trim()].filter(Boolean).join(' · ').slice(0, 24));
    }
    note.addEventListener('input', syncMore);

    // ---- 삭제 (수정할 때만) · 제출 ----
    const errorEl = h('p', { class: 'form__error', role: 'alert', hidden: true });
    // 아래에 붙어 있는 버튼 줄에 가리지 않게, 오류는 화면 가운데로 끌어온다
    const showError = (text) => { errorEl.textContent = text; errorEl.hidden = false; errorEl.scrollIntoView({ block: 'center' }); };
    const submitLabel = flight ? '수정 저장' : '비행 저장';
    const submit = h('button', { type: 'submit', class: 'btn btn--primary' }, submitLabel);
    const actions = h('div', { class: 'form__actions' });
    const normalActions = () => actions.replaceChildren(...[
      flight ? h('button', { type: 'button', class: 'btn btn--text btn--danger fl-delete', onClick: confirmDelete }, '삭제') : null,
      h('button', { type: 'button', class: 'btn btn--text', onClick: () => sheet.close() }, '취소'),
      submit,
    ].filter(Boolean));
    function confirmDelete() {
      actions.replaceChildren(
        h('span', { class: 'rs-confirm' }, '이 비행 기록을 지울까요?'),
        h('button', { type: 'button', class: 'btn btn--text', onClick: normalActions }, '취소'),
        h('button', {
          type: 'button', class: 'btn btn--text btn--danger',
          onClick: async () => {
            try { await removeFlight(flight.id); sheet.close(); toast.show('비행 기록을 지웠어요.'); }
            catch (err) { console.error(err); normalActions(); showError(`지우지 못했어요. ${err.message || ''}`); }
          },
        }, '지우기'));
    }

    const form = h('form', { class: 'entry-form fl-form', novalidate: true, 'aria-label': flight ? '비행 수정' : '비행 추가' },
      h('label', { class: 'field', for: 'fl-date' }, h('span', { class: 'field__label' }, '날짜'), date),
      h('div', { class: 'fl-route' }, dep.el, swap, arr.el),
      calc,
      h('div', { class: 'fl-pair' },
        airline.el,
        h('label', { class: 'field', for: 'fl-no' }, h('span', { class: 'field__label' }, '편명 (선택)'), flightNo, noHint)),
      h('div', { class: 'field' },
        h('span', { class: 'field__label', id: 'fl-dur-label' }, '비행시간 (선택)'),
        h('div', { class: 'fl-dur', role: 'group', 'aria-labelledby': 'fl-dur-label' },
          h('span', { class: 'input-unit' }, hours, h('span', { class: 'input-unit__suffix' }, '시간')),
          h('span', { class: 'input-unit' }, mins, h('span', { class: 'input-unit__suffix' }, '분')))),
      h('div', { class: 'form__group' }, more),
      errorEl, actions);

    form.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      errorEl.hidden = true;
      if (!date.value) { showError('날짜를 골라 주세요.'); date.focus(); return; }
      if (!dep.value) { showError('출발 공항을 목록에서 골라 주세요.'); dep.focus(); return; }
      if (!arr.value) { showError('도착 공항을 목록에서 골라 주세요.'); arr.focus(); return; }
      if (dep.value.iata === arr.value.iata) { showError('출발과 도착이 같은 공항이에요.'); arr.focus(); return; }
      const draft = {
        date: date.value, dep: dep.value.iata, arr: arr.value.iata,
        airline: airline.value?.iata || '', flightNo: flightNo.value.replace(/\s+/g, '').toUpperCase(),
        durationMin: typedMin() || null, distanceKm: distance(),
        seatClass: seat, note: note.value.trim(),
      };
      submit.disabled = true;
      submit.textContent = '저장하는 중…';
      try {
        await saveFlight(draft, flight?.id || null);
        afterSave(draft, arr.value);
      } catch (err) {
        console.error(err);
        showError(`저장하지 못했어요. ${err.message || '네트워크를 확인하고 다시 눌러 주세요.'}`);
        submit.disabled = false;
        submit.textContent = submitLabel;
      }
    });

    normalActions(); syncCalc(); syncMore();
    sheet.body.replaceChildren(head(flight ? '비행 수정' : '비행 추가'), form);
    sheet.body.scrollTop = 0;
    if (!flight) dep.focus();
  }

  /** 저장 뒤: 도착 나라가 지도에 아직 없으면(그리고 이미 다녀온 날짜면) 칠할지 묻는다 */
  function afterSave(draft, arrAirport) {
    const hit = draft.date <= todayIso() ? regionForAirport(arrAirport, maps) : null;
    if (!hit || countryVisited(store.get().entries, hit.country, maps)) {
      sheet.close();
      toast.show('비행을 저장했어요.');
      return;
    }
    const { region, country } = hit;
    const place = maps.label('world', region.id).name;
    const where = place === country ? country : `${country} ${place}`;
    const paint = h('button', { type: 'button', class: 'btn btn--primary' }, '지도에 칠하기');
    const errorEl = h('p', { class: 'form__error', role: 'alert', hidden: true });
    paint.addEventListener('click', async () => {
      paint.disabled = true;
      try {
        await saveEntry({
          scope: 'world', regionId: region.id, regionName: region.name, status: 'visited',
          startDate: draft.date, endDate: draft.date, companion: '', place: '', note: '',
          costs: { flight: 0, lodging: 0, transport: 0, food: 0, other: 0 },
        });
        sheet.close();
        toast.show(`${where}을(를) 지도에 칠했어요.`);
      } catch (err) {
        console.error(err);
        paint.disabled = false;
        errorEl.textContent = `칠하지 못했어요. ${err.message || ''}`;
        errorEl.hidden = false;
      }
    });
    sheet.body.replaceChildren(head('비행을 저장했어요'),
      h('div', { class: 'fl-suggest' },
        h('p', { class: 'fl-suggest__q' }, '지도에도 칠할까요?'),
        h('p', { class: 'fl-suggest__desc' }, `${country}은(는) 아직 지도에 칠해져 있지 않아요. ${arrAirport.name_ko || arrAirport.name}이(가) 있는 `,
          h('strong', {}, where), `을(를) ${draft.date.replaceAll('-', '.')}에 다녀온 곳으로 칠해요.`),
        errorEl,
        h('div', { class: 'form__actions' },
          h('button', { type: 'button', class: 'btn btn--text', onClick: () => sheet.close() }, '괜찮아요'),
          paint)));
    sheet.body.scrollTop = 0;
  }

  return { el: sheet.el, open, close: () => sheet.close(), get isOpen() { return sheet.isOpen; } };
}
