// 사진으로 다녀온 곳 찾기: 사진 고르기 → 위치 · 날짜 읽기(이 기기 안에서만) → 지역 · 날짜별 후보 → 고른 것만 칠하기.
// 사진 파일은 서버에 올리지 않는다 → Supabase 저장 공간을 쓰지 않는다. 저장되는 건 기록 한 줄씩뿐.
import { h, icon } from '../lib/dom.js';
import { store, ensureLoggedIn, importEntries } from '../data/store.js';
import { readPhotos } from '../lib/exif.js';
import { createLocator, planPhotoTrips, tripToEntry } from '../data/photoLocate.js';
import { fmtRange } from '../lib/format.js';

const MAX_FILES = 600;
let seq = 0;

export function PhotoImport({ maps, toast }) {
  seq += 1;
  const idA = `photo-pick-${seq}`; const idB = `photo-file-${seq}`;
  let locate = null;
  // A: 보통 사진 고르기. B: 안드로이드에서 위치가 지워질 때 — 파일 앱(내 파일)으로 원본을 고르게 한다
  const inputA = h('input', { type: 'file', id: idA, accept: 'image/*', multiple: true, class: 'sr-only' });
  const inputB = h('input', { type: 'file', id: idB, accept: 'image/*,audio/*,.jpg,.jpeg,.heic,.heif', multiple: true, class: 'sr-only' });
  const body = h('div', { class: 'pi-body', 'aria-live': 'polite' });

  const el = h('div', { class: 'pi' },
    h('p', { class: 'pi-safe' }, icon('check'), '사진은 올리지 않아요. 이 기기에서 위치와 찍은 날짜만 읽어요.'),
    h('div', { class: 'pi-actions' },
      h('label', { class: 'btn btn--primary btn--cta', for: idA }, icon('photo'), '여행 사진 고르기'),
      h('label', { class: 'btn btn--secondary', for: idB }, '파일 앱에서 고르기')),
    h('p', { class: 'pi-hint' }, "갤럭시 같은 안드로이드 폰은 사진 고르기 화면에서 위치를 지워서 넘겨줘요. 위치가 안 읽히면 '파일 앱에서 고르기'를 눌러 내 파일 › DCIM › Camera 폴더에서 골라 주세요."),
    inputA, inputB, body);

  async function onPick(input) {
    const files = [...input.files].slice(0, MAX_FILES);
    const over = input.files.length > MAX_FILES;
    input.value = '';
    if (!files.length) return;
    body.replaceChildren(h('p', { class: 'pi-progress' }, `사진 ${files.length}장 읽는 중…`));
    let shots;
    try {
      shots = await readPhotos(files, (done, total) => {
        if (done % 10 === 0 || done === total) body.firstChild.textContent = `사진 읽는 중… ${done} / ${total}`;
      });
    } catch {
      body.replaceChildren(h('p', { class: 'form__error', role: 'alert' }, '사진 읽기 도구를 불러오지 못했어요. 인터넷에 연결된 상태에서 다시 해 주세요.'));
      return;
    }
    locate ||= createLocator(maps);
    const ok = shots.filter((s) => s.status === 'ok');
    const blanked = shots.filter((s) => s.status === 'blanked').length;
    const none = shots.length - ok.length - blanked;
    const { entries, home } = store.get();
    const plan = planPhotoTrips(ok, locate, entries, { home });
    render(plan, { total: shots.length, ok: ok.length, blanked, none, over });
  }

  function render(plan, c) {
    const checks = new Map();
    const countBtn = h('button', { type: 'button', class: 'btn btn--primary btn--cta' });
    const sync = () => {
      const n = [...checks.values()].filter((x) => x.checked).length;
      countBtn.textContent = n ? `${n}곳 칠하기` : '칠할 곳을 골라 주세요';
      countBtn.disabled = !n;
    };
    const rows = plan.trips.map((t) => {
      const lab = maps.label(t.scope, t.regionId, t.regionName);
      const box = h('input', { type: 'checkbox', checked: !t.already, 'aria-label': `${lab.full} 칠하기` });
      box.addEventListener('change', sync);
      checks.set(t.key, box);
      const tag = t.already ? h('span', { class: 'tag tag--wishlist' }, '이미 기록함')
        : t.seenBefore ? h('span', { class: 'tag tag--wishlist' }, '다른 날짜 기록 있음') : null;
      return h('li', {}, h('label', { class: 'pi-row' }, box,
        h('span', { class: 'pi-row__main' },
          h('span', { class: 'pi-row__name' }, lab.name, lab.parent ? h('small', {}, ` ${lab.parent}`) : null),
          h('span', { class: 'pi-row__meta num' }, `${fmtRange(t)} · ${t.count}장`)),
        tag));
    });
    countBtn.addEventListener('click', async () => {
      const chosen = plan.trips.filter((t) => checks.get(t.key)?.checked);
      if (!chosen.length) return;
      if (!ensureLoggedIn('사진으로 찾은 곳을 칠하려면 로그인이 필요해요. 기록은 로그인한 계정에 저장돼요.')) return;
      countBtn.disabled = true; countBtn.textContent = '칠하는 중…';
      try {
        const n = await importEntries(chosen.map(tripToEntry));
        toast.show(`${n}곳을 지도에 칠했어요.`);
        body.replaceChildren(h('p', { class: 'pi-done' }, `${n}곳을 칠했어요. 지도와 연표에서 확인해 보세요.`));
      } catch (err) {
        toast.show(`저장하지 못했어요. ${err.message || ''}`, { error: true });
        sync();
      }
    });

    const notes = [];
    if (c.blanked) notes.push(h('p', { class: 'pi-warn' }, `${c.blanked}장은 폰이 위치를 지운 채로 넘겨줬어요. '파일 앱에서 고르기'로 DCIM › Camera 폴더에서 다시 골라 보세요.`));
    if (plan.undated) notes.push(h('p', { class: 'pi-note' }, `위치는 있지만 찍은 날짜가 없는 사진 ${plan.undated}장은 뺐어요.`));
    if (plan.outside) notes.push(h('p', { class: 'pi-note' }, `지도에서 지역을 찾지 못한 사진(바다 위 등) ${plan.outside}장은 뺐어요.`));
    if (c.over) notes.push(h('p', { class: 'pi-note' }, `한 번에 ${MAX_FILES}장까지 읽어요. 나머지는 다시 골라 주세요.`));

    body.replaceChildren(
      h('dl', { class: 'pi-counts' },
        h('div', {}, h('dt', {}, '위치 있음'), h('dd', { class: 'num' }, c.ok)),
        h('div', {}, h('dt', {}, '위치 지워짐'), h('dd', { class: `num${c.blanked ? ' is-warn' : ''}` }, c.blanked)),
        h('div', {}, h('dt', {}, '위치 없음'), h('dd', { class: 'num' }, c.none))),
      ...notes,
      rows.length
        ? h('div', { class: 'pi-result' },
          h('p', { class: 'pi-result__title' }, `다녀온 곳 ${rows.length}건을 찾았어요`),
          h('ul', { class: 'pi-list' }, rows),
          h('p', { class: 'pi-note' }, '같은 곳에서 이틀 넘게 사진이 없으면 다른 여행으로 나눠요. 경계 근처 사진은 이웃 지역으로 잡힐 수 있으니 확인해 주세요.'),
          h('div', { class: 'pi-foot' },
            h('button', { type: 'button', class: 'btn btn--text', onClick: () => body.replaceChildren() }, '취소'),
            countBtn))
        : h('p', { class: 'pi-note' }, '칠할 수 있는 곳을 찾지 못했어요.'));
    sync();
  }

  inputA.addEventListener('change', () => onPick(inputA));
  inputB.addEventListener('change', () => onPick(inputB));
  return el;
}
