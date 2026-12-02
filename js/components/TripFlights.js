// 지도에서 여행 기록을 남길 때 함께 적는 '비행' 칸 (접어 둔다).
// 가는 편은 떠난 날, 돌아오는 편은 돌아온 날에 반대 방향으로 저장된다. 거리 · 시간은 비행 탭과 같은 방식으로 계산한다.
// 도착 공항을 비워 두면 비행은 저장하지 않는다.
// 기록을 고칠 때는 linked({ out, back }: 그 여행 날짜에 맞는 기존 비행)를 채워 두고, 저장하면 그 행을 고친다.
import { h, icon, disclosure } from '../lib/dom.js';
import { Picker } from './FlightSheet.js';
import { store, flightStats, routeForFlightNo } from '../data/store.js';
import { loadFlightData, searchAirports, searchAirlines, airportLabel, haversineKm, estimateMin } from '../data/flightData.js';
import { fmtKm, fmtDuration } from '../lib/format.js';

export function TripFlightFields({ linked = null } = {}) {
  const out0 = linked?.out || null;
  const back0 = linked?.back || null;
  const body = h('div', { class: 'tf' }, h('p', { class: 'empty-line', role: 'status' }, '공항 목록을 불러오는 중…'));
  const el = disclosure({ title: '비행', className: 'form__more' }, body);
  let fields = null;                 // 공항 목록을 불러온 뒤에 만든다

  function build(data) {
    const airportDesc = (a) => ({ code: a.iata, ...airportLabel(a) });
    const dep = Picker({ id: 'tf-dep', label: '출발 공항', placeholder: '예: ICN, 인천', search: searchAirports, describe: airportDesc, onChange: sync });
    const arr = Picker({ id: 'tf-arr', label: '도착 공항', placeholder: '예: NRT, 나리타, Tokyo', search: searchAirports, describe: airportDesc, onChange: sync });
    // 고칠 때는 저장된 비행으로, 새 기록이면 출발만 내가 가장 많이 떠난 공항으로 미리 채운다
    dep.set(data.airport(out0 ? out0.dep : flightStats(store.get().flights).topDeparture));
    if (out0) arr.set(data.airport(out0.arr));
    const swap = h('button', {
      type: 'button', class: 'icon-btn fl-swap', 'aria-label': '출발과 도착 바꾸기',
      onClick: () => { const a = dep.value; dep.set(arr.value); arr.set(a); sync(); },
    }, icon('swap'));

    const airlineDesc = (l) => ({ code: l.iata, title: l.name_ko || l.name_en || '', sub: l.name_ko ? l.name_en : '' });
    const freeAirline = (text) => (/^[A-Za-z0-9]{2}$/.test(text) ? { iata: text.toUpperCase(), name_ko: '', name_en: '' } : null);
    const airline = Picker({ id: 'tf-airline', label: '항공사 (선택)', placeholder: '예: KE, 대한항공', search: searchAirlines, describe: airlineDesc, freeText: freeAirline });
    const flightNo = h('input', { class: 'input', id: 'tf-no', placeholder: '예: KE703', autocomplete: 'off', autocapitalize: 'characters', maxlength: 8 });
    const tidy = (input) => { input.value = input.value.replace(/\s+/g, '').toUpperCase(); return input.value; };
    const noHint = h('p', { class: 'fl-no-hint', role: 'status', hidden: true });
    flightNo.addEventListener('blur', () => {
      const code = tidy(flightNo).match(/^([A-Z0-9]{2})\d{1,4}[A-Z]?$/)?.[1];
      if (code && !airline.value) airline.set(data.airline(code) || freeAirline(code));
      // 전에 탄 같은 편명이면 그때 공항으로 (도착 공항이 비어 있을 때만)
      const past = !arr.value && routeForFlightNo(store.get().flights, flightNo.value);
      if (past) {
        dep.set(data.airport(past.dep)); arr.set(data.airport(past.arr));
        noHint.textContent = `지난 비행(${past.date.replaceAll('-', '.')})에서 ${past.dep} → ${past.arr} 공항을 채웠어요.`;
        noHint.hidden = false;
        sync();
      }
    });

    if (out0?.airline) airline.set(data.airline(out0.airline) || freeAirline(out0.airline));
    if (out0?.flightNo) flightNo.value = out0.flightNo;
    const round = h('input', { type: 'checkbox', id: 'tf-round', checked: out0 ? Boolean(back0) : true });
    const backNo = h('input', { class: 'input', id: 'tf-back-no', placeholder: '예: KE704', autocomplete: 'off', autocapitalize: 'characters', maxlength: 8 });
    if (back0?.flightNo) backNo.value = back0.flightNo;
    backNo.addEventListener('blur', () => tidy(backNo));
    const backField = h('label', { class: 'field', for: 'tf-back-no' }, h('span', { class: 'field__label' }, '돌아오는 편명 (선택)'), backNo);
    round.addEventListener('change', sync);

    const calc = h('p', { class: 'fl-calc', 'aria-live': 'polite' });
    function sync() {
      backField.hidden = !round.checked;
      const a = dep.value; const b = arr.value;
      if (!b) {
        calc.replaceChildren(out0 ? '도착 공항을 비우고 저장하면 이 여행에 연결된 비행이 지워져요.'
          : '도착 공항을 고르면 이 여행의 비행도 함께 저장돼요. 비워 두면 비행은 남기지 않아요.');
        el.setPreview('');
        return;
      }
      if (!a) { calc.replaceChildren('출발 공항도 골라 주세요.'); el.setPreview(''); return; }
      const km = haversineKm(a, b);
      calc.replaceChildren('편도 ', h('span', { class: 'num fl-calc__num' }, fmtKm(km)), ' · 약 ', h('span', { class: 'fl-calc__num' }, fmtDuration(estimateMin(km))),
        out0 ? ' · 연결된 비행을 고쳐 저장해요.'
          : round.checked ? ' · 가는 편과 돌아오는 편 2건을 저장해요.' : ' · 가는 편 1건을 저장해요.');
      el.setPreview(`${a.iata} → ${b.iata}${round.checked ? ' · 왕복' : ''}`);
    }

    body.replaceChildren(
      h('div', { class: 'fl-route' }, dep.el, swap, arr.el),
      calc,
      h('div', { class: 'fl-pair' }, airline.el,
        h('label', { class: 'field', for: 'tf-no' }, h('span', { class: 'field__label' }, '편명 (선택)'), flightNo, noHint)),
      h('label', { class: 'tf__check', for: 'tf-round' }, round, h('span', {}, '돌아오는 편도 함께 남기기 ', h('span', { class: 'tf__hint' }, '(돌아온 날, 반대 방향)'))),
      backField);
    fields = { dep, arr, airline, flightNo, backNo, round, tidy };
    sync();
  }

  // 공항 목록(520KB)은 이 칸을 처음 펼칠 때 불러온다
  el.addEventListener('toggle', () => {
    if (!el.open || fields) return;
    loadFlightData().then((data) => { if (!fields) build(data); }).catch((err) => {
      console.error(err);
      body.replaceChildren(h('p', { class: 'form__error', role: 'alert' }, '공항 목록을 불러오지 못했어요. 비행은 비행 탭에서 따로 남겨 주세요.'));
    });
  });

  /**
   * 저장할 비행 목록 { flights, removed }. flights 에 id 가 있으면 기존 행을 고친다. removed: 지울 비행 id.
   * 도착 공항이 비어 있으면 비행 없음(고칠 때는 연결된 비행을 지움), 입력이 어긋나면 error.
   */
  function collect(startDate, endDate) {
    const back = endDate || startDate;
    if (!fields) {
      // 칸을 펼치지 않았으면 연결된 비행은 그대로 두고 날짜만 여행에 맞춘다
      const keep = [];
      if (out0 && out0.date !== startDate) keep.push({ ...out0, date: startDate });
      if (back0 && back0.date !== back) keep.push({ ...back0, date: back });
      return { flights: keep, removed: [] };
    }
    const linkedIds = [out0?.id, back0?.id].filter(Boolean);
    if (!fields.arr.value) return { flights: [], removed: linkedIds };
    const a = fields.dep.value; const b = fields.arr.value;
    if (!a) return { error: '비행의 출발 공항을 골라 주세요. 비행을 남기지 않으려면 도착 공항을 지워 주세요.' };
    if (a.iata === b.iata) return { error: '비행의 출발과 도착이 같은 공항이에요.' };
    const base = { airline: fields.airline.value?.iata || '', durationMin: null, distanceKm: haversineKm(a, b), seatClass: '', note: '' };
    // 고칠 때는 좌석 · 메모처럼 이 칸에 없는 값은 그대로 둔다 (비행시간은 경로가 같을 때만 유지)
    const keepExtra = (prev, dep, arr) => (prev ? {
      id: prev.id, seatClass: prev.seatClass || '', note: prev.note || '',
      durationMin: prev.dep === dep && prev.arr === arr ? prev.durationMin : null,
    } : {});
    const flights = [{ ...base, date: startDate, dep: a.iata, arr: b.iata, flightNo: fields.tidy(fields.flightNo), ...keepExtra(out0, a.iata, b.iata) }];
    if (fields.round.checked) flights.push({ ...base, date: back, dep: b.iata, arr: a.iata, flightNo: fields.tidy(fields.backNo), ...keepExtra(back0, b.iata, a.iata) });
    const removed = !fields.round.checked && back0 ? [back0.id] : [];
    return { flights, removed };
  }

  if (out0) el.setPreview(`${out0.dep} → ${out0.arr}${back0 ? ' · 왕복' : ''}`);

  return { el, collect };
}
