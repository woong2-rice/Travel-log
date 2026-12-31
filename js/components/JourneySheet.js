// 다른 이동수단(기차 · 버스 · 자동차 · 배) 기록 입력 시트. 비행 입력 시트(FlightSheet.js)와 같은 흐름:
// 수단 → 날짜 → 출발 · 도착(↓↑ 바꾸기) → 회사 · 번호(선택) → 걸린 시간(선택) → 거리 · 메모(접어 둠).
// 역 · 터미널 · 항구는 정해진 공식 목록이 없어 자유 입력이고, 입력칸 아래에 '전에 적은 장소'를 후보로 띄운다.
import { h, icon, disclosure } from '../lib/dom.js';
import { createBottomSheet } from './BottomSheet.js';
import { CloseButton } from './controls.js';
import { store, saveJourney, removeJourney } from '../data/store.js';
import { MODES, modeInfo, checkJourney, placeSuggestions, journeyDupKey } from '../data/journeys.js';
import { todayIso } from '../lib/format.js';
import { listKeys } from '../lib/listKeys.js';

/** 장소 입력칸 + 후보(전에 적은 장소). 후보를 누르면 채운다. 목록에 없는 이름도 그대로 받는다. */
function PlaceField({ id, value, suggest }) {
  const input = h('input', {
    class: 'input', id, type: 'text', value: value || '', autocomplete: 'off', spellcheck: 'false',
    role: 'combobox', 'aria-expanded': 'false', 'aria-controls': `${id}-list`, 'aria-autocomplete': 'list',
  });
  const list = h('ul', { class: 'fl-pick__results', id: `${id}-list`, role: 'listbox', 'aria-label': '전에 적은 장소' });
  const keys = listKeys(input, list);
  const show = (names) => {
    list.replaceChildren(...names.map((name) => h('li', { role: 'none' },
      h('button', { type: 'button', role: 'option', class: 'fl-pick__item', tabindex: '-1', onClick: () => { input.value = name; show([]); } },
        h('span', { class: 'fl-pick__text' }, h('span', { class: 'fl-pick__title' }, name))))));
    keys.reset();
    input.setAttribute('aria-expanded', String(names.length > 0));
  };
  list.addEventListener('mousedown', (ev) => ev.preventDefault());
  input.addEventListener('focus', () => show(suggest(input.value).filter((n) => n !== input.value.trim())));
  input.addEventListener('input', () => show(suggest(input.value).filter((n) => n !== input.value.trim())));
  input.addEventListener('keydown', (ev) => { if (!keys.onKey(ev) && ev.key === 'Escape' && list.childElementCount) { ev.stopPropagation(); show([]); } });
  input.addEventListener('blur', () => setTimeout(() => show([]), 180));
  return { input, list };
}

export function createJourneySheet({ toast }) {
  const sheet = createBottomSheet({ label: '이동 기록' });
  const head = (title) => h('header', { class: 'fl-head' },
    h('h2', { class: 'rs-head__title', tabindex: '-1' }, title), CloseButton('이동 기록 시트 닫기', () => sheet.close()));

  function open(journey = null) {
    let mode = journey?.mode || 'train';
    const modeChips = MODES.map((m) => h('button', {
      type: 'button', class: 'pick jr-mode', 'aria-pressed': String(mode === m.value),
      onClick: () => { mode = m.value; syncMode(); },
    }, icon(m.icon), m.label));

    const date = h('input', { class: 'input', type: 'date', id: 'jr-date', value: journey?.date || todayIso(), required: true });
    const suggest = (q) => placeSuggestions(store.get().journeys, { mode, query: q, limit: 6 });
    const from = PlaceField({ id: 'jr-from', value: journey?.from, suggest });
    const to = PlaceField({ id: 'jr-to', value: journey?.to, suggest });
    const fromLabel = h('span', { class: 'field__label' });
    const toLabel = h('span', { class: 'field__label' });
    const swap = h('button', {
      type: 'button', class: 'icon-btn fl-swap', 'aria-label': '출발과 도착 바꾸기',
      onClick: () => { [from.input.value, to.input.value] = [to.input.value, from.input.value]; },
    }, icon('swap'));

    const operator = h('input', { class: 'input', id: 'jr-op', value: journey?.operator || '', autocomplete: 'off', maxlength: 40 });
    const serviceNo = h('input', { class: 'input', id: 'jr-no', value: journey?.serviceNo || '', autocomplete: 'off', autocapitalize: 'characters', maxlength: 12 });
    const opLabel = h('span', { class: 'field__label' });
    const noLabel = h('span', { class: 'field__label' });
    const noField = h('label', { class: 'field', for: 'jr-no' }, noLabel, serviceNo);

    const hours = h('input', { class: 'input num', id: 'jr-h', 'aria-label': '시간', inputmode: 'numeric', placeholder: '0', maxlength: 3, value: journey?.durationMin ? String(Math.floor(journey.durationMin / 60)) : '' });
    const mins = h('input', { class: 'input num', id: 'jr-m', 'aria-label': '분', inputmode: 'numeric', placeholder: '0', maxlength: 2, value: journey?.durationMin ? String(journey.durationMin % 60) : '' });
    const typedMin = () => (Number(hours.value.replace(/\D/g, '')) || 0) * 60 + (Number(mins.value.replace(/\D/g, '')) || 0);

    const km = h('input', { class: 'input num', id: 'jr-km', inputmode: 'numeric', placeholder: '0', maxlength: 5, value: journey?.distanceKm ? String(journey.distanceKm) : '' });
    const note = h('textarea', { class: 'input', id: 'jr-note', rows: 2, placeholder: '창가 자리, 풍경, 지연 등' }, journey?.note || '');
    const more = disclosure({ title: '거리 · 메모', className: 'form__more', open: Boolean(journey?.distanceKm || journey?.note) },
      h('label', { class: 'field', for: 'jr-km' }, h('span', { class: 'field__label' }, '거리 (선택)'),
        h('span', { class: 'input-unit' }, km, h('span', { class: 'input-unit__suffix' }, 'km'))),
      h('label', { class: 'field', for: 'jr-note' }, h('span', { class: 'field__label' }, '메모'), note));

    function syncMode() {
      const m = modeInfo(mode);
      modeChips.forEach((c, i) => c.setAttribute('aria-pressed', String(MODES[i].value === mode)));
      fromLabel.textContent = m.from; toLabel.textContent = m.to;
      from.input.placeholder = m.fromHint; to.input.placeholder = m.toHint;
      opLabel.textContent = `${m.operator} (선택)`; operator.placeholder = m.operatorHint;
      noField.hidden = m.number === null;
      noLabel.textContent = `${m.number || ''} (선택)`; serviceNo.placeholder = m.numberHint;
    }

    // ---- 삭제 (수정할 때만) · 제출 ----
    const errorEl = h('p', { class: 'form__error', role: 'alert', hidden: true });
    const showError = (text) => { errorEl.textContent = text; errorEl.hidden = false; errorEl.scrollIntoView({ block: 'center' }); };
    const submitLabel = journey ? '수정 저장' : '이동 저장';
    const submit = h('button', { type: 'submit', class: 'btn btn--primary' }, submitLabel);
    const actions = h('div', { class: 'form__actions' });
    const normalActions = () => actions.replaceChildren(...[
      journey ? h('button', { type: 'button', class: 'btn btn--text btn--danger fl-delete', onClick: confirmDelete }, '삭제') : null,
      h('button', { type: 'button', class: 'btn btn--text', onClick: () => sheet.close() }, '취소'),
      submit,
    ].filter(Boolean));
    function confirmDelete() {
      actions.replaceChildren(
        h('span', { class: 'rs-confirm' }, '이 이동 기록을 지울까요?'),
        h('button', { type: 'button', class: 'btn btn--text', onClick: normalActions }, '취소'),
        h('button', {
          type: 'button', class: 'btn btn--text btn--danger',
          onClick: async () => {
            try { await removeJourney(journey.id); sheet.close(); toast.show('이동 기록을 지웠어요.'); }
            catch (err) { console.error(err); normalActions(); showError(`지우지 못했어요. ${err.message || ''}`); }
          },
        }, '지우기'));
    }

    const form = h('form', { class: 'entry-form fl-form', novalidate: true, 'aria-label': journey ? '이동 수정' : '이동 추가' },
      h('div', { class: 'picks jr-modes', role: 'group', 'aria-label': '이동수단' }, modeChips),
      h('label', { class: 'field', for: 'jr-date' }, h('span', { class: 'field__label' }, '날짜'), date),
      h('div', { class: 'fl-route' },
        h('div', { class: 'fl-pick' }, h('label', { class: 'field', for: 'jr-from' }, fromLabel, from.input), from.list),
        swap,
        h('div', { class: 'fl-pick' }, h('label', { class: 'field', for: 'jr-to' }, toLabel, to.input), to.list)),
      h('div', { class: 'fl-pair' },
        h('label', { class: 'field', for: 'jr-op' }, opLabel, operator),
        noField),
      h('div', { class: 'field' },
        h('span', { class: 'field__label', id: 'jr-dur-label' }, '걸린 시간 (선택)'),
        h('div', { class: 'fl-dur', role: 'group', 'aria-labelledby': 'jr-dur-label' },
          h('span', { class: 'input-unit' }, hours, h('span', { class: 'input-unit__suffix' }, '시간')),
          h('span', { class: 'input-unit' }, mins, h('span', { class: 'input-unit__suffix' }, '분')))),
      h('div', { class: 'form__group' }, more),
      errorEl, actions);

    form.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      errorEl.hidden = true;
      const checked = checkJourney({
        mode, date: date.value, from: from.input.value, to: to.input.value,
        operator: operator.value, serviceNo: serviceNo.value,
        durationMin: typedMin(), distanceKm: km.value, note: note.value,
      });
      if (checked.error) { showError(checked.error); return; }
      const key = journeyDupKey(checked.journey);
      if (!journey && store.get().journeys.some((x) => journeyDupKey(x) === key)) { showError('같은 날 같은 구간의 이동이 이미 있어요.'); return; }
      submit.disabled = true;
      submit.textContent = '저장하는 중…';
      try {
        await saveJourney(checked.journey, journey?.id || null);
        sheet.close();
        toast.show(`${modeInfo(mode).label} 이동을 저장했어요.`);
      } catch (err) {
        console.error(err);
        showError(`저장하지 못했어요. ${err.message || '네트워크를 확인하고 다시 눌러 주세요.'}`);
        submit.disabled = false;
        submit.textContent = submitLabel;
      }
    });

    normalActions(); syncMode();
    sheet.body.replaceChildren(head(journey ? '이동 수정' : '이동 추가'), form);
    sheet.open('full');
    sheet.body.scrollTop = 0;
  }

  return { el: sheet.el, open, close: () => sheet.close(), get isOpen() { return sheet.isOpen; } };
}
