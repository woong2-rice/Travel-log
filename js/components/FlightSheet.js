// 비행 기록 입력 시트. 날짜 · 출발/도착 공항(검색) · ↓↑ 바꾸기 · 항공사/편명(선택) · 비행시간(선택).
// 거리는 두 공항 좌표로 바로 계산하고, 비행시간을 비우면 거리로 추정해 '약'으로 보여준다.
// 저장한 뒤 도착 나라가 지도에 아직 없으면 "지도에도 칠할까요?" 를 같은 시트에서 묻는다.
// 새 비행은 '탑승권 사진으로 채우기'로 바코드를 읽어 칸을 채울 수 있다 (사진은 이 기기 안에서만 읽는다).
// 애플 지갑 탑승권 파일(.pkpass · .pkpasses)도 고를 수 있다 — 파일 안의 바코드 글자를 바로 읽는다 (lib/pkpass.js).
//   한 구간이면 폼에 채워 보여 주고, 여러 구간이면 구간 목록으로 미리 보여 준 뒤 고른 것만 저장한다.
import { h, icon, disclosure } from '../lib/dom.js';
import { createBottomSheet } from './BottomSheet.js';
import { CloseButton } from './controls.js';
import { store, saveFlight, removeFlight, importFlights, saveEntry, countryVisited, routeForFlightNo } from '../data/store.js';
import {
  loadFlightData, searchAirports, searchAirlines, airportLabel, haversineKm, estimateMin, regionForAirport,
} from '../data/flightData.js';
import { fmtKm, fmtDuration, todayIso } from '../lib/format.js';
import { readBarcodeFromFile } from '../lib/barcode.js';
import { planBoardingPasses } from '../data/boardingPassImport.js';
import { readPkpassFile } from '../lib/pkpass.js';
import { flightDupKey } from '../data/flightCsv.js';
import { listKeys } from '../lib/listKeys.js';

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
  const list = h('ul', { class: 'fl-pick__results', id: `${id}-list`, role: 'listbox', 'aria-label': `${label} 후보` });
  const keys = listKeys(input, list);
  const el = h('div', { class: 'fl-pick' },
    h('label', { class: 'field', for: id }, h('span', { class: 'field__label' }, label), input), list);

  const show = (items) => {
    list.replaceChildren(...items.map((item) => {
      const d = describe(item);
      return h('li', { role: 'none' }, h('button', { type: 'button', role: 'option', class: 'fl-pick__item', tabindex: '-1', onClick: () => set(item, true) },
        h('span', { class: 'fl-pick__code' }, d.code),
        h('span', { class: 'fl-pick__text' }, h('span', { class: 'fl-pick__title' }, d.title), d.sub ? h('span', { class: 'fl-pick__sub' }, d.sub) : null)));
    }));
    keys.reset();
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
    if (keys.onKey(ev)) return;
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

/**
 * 탑승권 사진 고르기: 카메라로 찍기 · 사진 고르기(항공사 앱 스크린샷 포함) · 애플 지갑 파일(.pkpass).
 *   onRead(raws) → 오류 문구(문자열) 또는 null. raws 는 바코드 글자 목록(사진은 1개, .pkpasses 는 여러 개).
 *   사진 · 파일은 바코드 글자만 읽고 버린다.
 */
function BoardingPassPicker({ onRead }) {
  const status = h('p', { class: 'fl-pass__status', role: 'status', hidden: true });
  const say = (text, error = false) => { status.textContent = text; status.hidden = !text; status.classList.toggle('form__error', error); };
  const fileInput = (id, capture) => {
    const input = h('input', { type: 'file', accept: 'image/*', id, class: 'sr-only', capture });
    input.addEventListener('change', async () => {
      const file = input.files[0];
      input.value = '';
      if (!file) return;
      say('바코드를 읽는 중…');
      let raw = null;
      try { raw = await readBarcodeFromFile(file); } catch (err) {
        console.error(err);
        say('바코드 읽기 도구를 불러오지 못했어요. 처음 한 번은 인터넷 연결이 필요해요.', true);
        return;
      }
      if (!raw) { say('바코드를 찾지 못했어요. 바코드가 크고 흐리지 않게 나오도록 다시 찍어 주세요.', true); return; }
      const error = onRead([raw]);
      say(error || '', Boolean(error));
    });
    return input;
  };
  const camera = fileInput('fl-pass-camera', 'environment');
  const gallery = fileInput('fl-pass-gallery');
  // 애플 지갑: 지갑 앱 › 탑승권 › 공유 › '파일에 저장' 으로 받은 .pkpass 를 고른다. 사진이 아니라 ZXing 이 필요 없다.
  const wallet = h('input', {
    type: 'file', id: 'fl-pass-wallet', class: 'sr-only',
    accept: '.pkpass,.pkpasses,application/vnd.apple.pkpass,application/vnd.apple.pkpasses',
  });
  wallet.addEventListener('change', async () => {
    const file = wallet.files[0];
    wallet.value = '';
    if (!file) return;
    say('탑승권 파일을 읽는 중…');
    const r = await readPkpassFile(file).catch((err) => { console.error(err); return { error: 'unsupported' }; });
    if (r.error === 'not-zip' || r.error === 'no-pass') { say('애플 지갑 탑승권 파일(.pkpass)이 아니에요. 지갑 앱에서 공유 › 파일에 저장한 파일을 골라 주세요.', true); return; }
    if (r.error) { say('이 기기의 브라우저에서는 탑승권 파일을 열 수 없어요. 탑승권 화면을 캡처해 사진으로 골라 주세요.', true); return; }
    if (!r.messages.length) { say('파일 안에 바코드 정보가 없어요. 탑승권 화면을 캡처해 사진으로 골라 주세요.', true); return; }
    const error = onRead(r.messages);
    say(error || '', Boolean(error));
  });
  const el = h('div', { class: 'fl-pass' },
    h('p', { class: 'field__label' }, '탑승권 사진으로 채우기'),
    h('div', { class: 'fl-pass__btns' },
      camera, h('label', { class: 'btn btn--secondary', for: 'fl-pass-camera' }, icon('photo'), '카메라로 찍기'),
      gallery, h('label', { class: 'btn btn--secondary', for: 'fl-pass-gallery' }, icon('upload'), '사진 고르기')),
    wallet, h('label', { class: 'btn btn--text fl-pass__wallet', for: 'fl-pass-wallet' }, '애플 지갑 탑승권 파일(.pkpass) 고르기'),
    status);
  return { el };
}

/** 확인 문구: 본인 탑승권인지(이름은 보여 주기만) · 연도와 좌석 등급은 짐작한 값 */
function passNotice(passengerName) {
  return [
    h('p', {}, h('strong', {}, `탑승객 ${passengerName}`), ' · 본인 탑승권이 맞는지 확인해 주세요. 이름과 예약번호는 저장하지 않아요.'),
    h('p', {}, '날짜의 연도와 좌석 등급은 바코드로 짐작한 값이에요. 저장하기 전에 꼭 확인해 주세요.'),
  ];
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
    const hours = h('input', { class: 'input num', id: 'fl-h', 'aria-label': '시간', inputmode: 'numeric', placeholder: '0', maxlength: 2, value: flight?.durationMin ? String(Math.floor(flight.durationMin / 60)) : '' });
    const mins = h('input', { class: 'input num', id: 'fl-m', 'aria-label': '분', inputmode: 'numeric', placeholder: '0', maxlength: 2, value: flight?.durationMin ? String(flight.durationMin % 60) : '' });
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

    // ---- 탑승권 사진으로 채우기 (새 비행일 때만) ----
    const passNote = h('div', { class: 'fl-pass__note', role: 'status', hidden: true });
    function fillFromLeg(leg) {
      const f = leg.flight;
      date.value = f.date;
      dep.set(known(f.dep)); arr.set(known(f.arr));
      airline.set(f.airline ? data.airline(f.airline) || freeAirline(f.airline) : null);
      flightNo.value = f.flightNo;
      seat = f.seatClass;
      more.open = true;                                  // 좌석 등급은 짐작한 값 → 펼쳐서 보이게
      syncMore(); syncCalc();
    }
    const pass = flight ? null : BoardingPassPicker({
      onRead: (raws) => {
        const plan = planBoardingPasses(raws, data, store.get().flights);
        if (plan.error) return plan.error;
        if (plan.legs.length > 1) { renderLegs(plan); return null; }
        const leg = plan.legs[0];
        fillFromLeg(leg);
        passNote.replaceChildren(...passNotice(plan.passengerName),
          leg.seatNumber ? h('p', {}, `바코드의 좌석 번호: ${leg.seatNumber}`) : null,
          leg.duplicate ? h('p', {}, h('strong', {}, '이미 같은 비행이 기록에 있어요.')) : null,
          leg.unknownAirport ? h('p', {}, `공항 ${leg.unknownAirport}은(는) 목록에 없어요. 직접 골라 주세요.`) : null);
        passNote.hidden = false;
        return null;
      },
    });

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
      pass?.el, passNote,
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

  /**
   * 탑승권에 구간이 여럿일 때: 구간마다 날짜 · 좌석 등급을 확인하고 고른 것만 한꺼번에 저장한다.
   * 비행 CSV 가져오기처럼 이미 있는 비행(flightDupKey)은 처음부터 빼 두고, 저장할 때 한 번 더 걸러 낸다.
   */
  function renderLegs(plan) {
    const rows = plan.legs.map((leg, i) => {
      const f = leg.flight;
      const check = h('input', { type: 'checkbox', id: `fl-leg-${i}`, checked: !leg.duplicate && !leg.unknownAirport, disabled: Boolean(leg.unknownAirport) });
      const dateIn = h('input', { class: 'input', type: 'date', value: f.date, 'aria-label': `${i + 1}번째 구간 날짜` });
      const seatSel = h('select', { class: 'input', 'aria-label': `${i + 1}번째 구간 좌석 등급` },
        h('option', { value: '' }, '좌석 등급 모름'),
        SEATS.map((o) => h('option', { value: o.value, selected: o.value === f.seatClass }, o.label)));
      const el = h('li', { class: 'fl-bpleg' },
        h('label', { class: 'fl-bpleg__head', for: `fl-leg-${i}` }, check,
          h('span', { class: 'fl-bpleg__route' }, f.dep, h('span', { class: 'fl-ticket__arrow', 'aria-hidden': 'true' }, ' → '), f.arr),
          h('span', { class: 'fl-bpleg__sub' }, [f.flightNo, leg.seatNumber ? `좌석 ${leg.seatNumber}` : '', f.distanceKm ? fmtKm(f.distanceKm) : ''].filter(Boolean).join(' · ')),
          leg.duplicate ? h('span', { class: 'tag tag--wishlist' }, '이미 있음') : null,
          leg.unknownAirport ? h('span', { class: 'tag tag--wishlist' }, `${leg.unknownAirport} 목록에 없음`) : null),
        h('div', { class: 'fl-bpleg__fields' }, dateIn, seatSel));
      return { el, check, read: () => ({ ...f, date: dateIn.value, seatClass: seatSel.value }) };
    });
    const errorEl = h('p', { class: 'form__error', role: 'alert', hidden: true });
    const save = h('button', { type: 'button', class: 'btn btn--primary' }, '고른 구간 저장');
    save.addEventListener('click', async () => {
      errorEl.hidden = true;
      const picked = rows.filter((r) => r.check.checked).map((r) => r.read());
      if (picked.some((f) => !f.date)) { errorEl.textContent = '날짜를 모두 골라 주세요.'; errorEl.hidden = false; return; }
      const seen = new Set(store.get().flights.map(flightDupKey));
      const fresh = picked.filter((f) => { const k = flightDupKey(f); if (seen.has(k)) return false; seen.add(k); return true; });
      if (!fresh.length) { errorEl.textContent = '저장할 새 구간이 없어요.'; errorEl.hidden = false; return; }
      save.disabled = true;
      save.textContent = '저장하는 중…';
      try {
        const n = await importFlights(fresh);
        sheet.close();
        toast.show(`비행 ${n}건을 저장했어요.${picked.length > fresh.length ? ` 이미 있는 ${picked.length - fresh.length}건은 건너뛰었어요.` : ''}`);
      } catch (err) {
        console.error(err);
        save.disabled = false;
        save.textContent = '고른 구간 저장';
        errorEl.textContent = `저장하지 못했어요. ${err.message || '네트워크를 확인하고 다시 눌러 주세요.'}`;
        errorEl.hidden = false;
      }
    });
    sheet.body.replaceChildren(head('탑승권 확인'),
      h('div', { class: 'fl-suggest' },
        h('div', { class: 'fl-pass__note' }, ...passNotice(plan.passengerName)),
        h('ul', { class: 'fl-bplegs' }, rows.map((r) => r.el)),
        errorEl,
        h('div', { class: 'form__actions' },
          h('button', { type: 'button', class: 'btn btn--text', onClick: () => sheet.close() }, '취소'),
          save)));
    sheet.body.scrollTop = 0;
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
