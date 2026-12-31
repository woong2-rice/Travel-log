// 후보 목록이 붙은 입력칸(공항 · 항공사 · 역 이름)을 키보드로 고르게 한다.
// ↓ ↑ 로 후보를 옮기고 Enter 로 고른다. 초점은 입력칸에 그대로 두고, 고른 후보는 aria-activedescendant 로 알린다.
// 후보는 list 안의 role="option" 버튼이고, 고르면 그 버튼을 누른 것과 같다.

/** 다음에 짚을 후보 번호. 처음에는 ↓ 가 첫 후보, ↑ 가 마지막 후보이고, 끝에서 더 가면 반대쪽으로 돈다 */
export function nextIndex(current, key, count) {
  if (!count) return -1;
  if (current < 0) return key === 'ArrowDown' ? 0 : count - 1;
  return (current + (key === 'ArrowDown' ? 1 : -1) + count) % count;
}

/** 돌려주는 onKey(ev): 이 키를 여기서 처리했으면 true. reset(): 후보를 새로 그린 뒤 부른다 */
export function listKeys(input, list) {
  const options = () => [...list.querySelectorAll('[role="option"]')];
  const activeAt = (all) => all.findIndex((o) => o.getAttribute('aria-selected') === 'true');
  return {
    reset() {
      input.removeAttribute('aria-activedescendant');
      options().forEach((o, i) => { o.id = `${list.id}-${i}`; o.setAttribute('aria-selected', 'false'); });
    },
    onKey(ev) {
      if (ev.isComposing) return false;                       // 한글을 조합하는 동안의 키는 글자 입력기 몫
      const all = options();
      if (!all.length) return false;
      const at = activeAt(all);
      if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
        ev.preventDefault();
        const next = nextIndex(at, ev.key, all.length);
        all.forEach((o, i) => o.setAttribute('aria-selected', String(i === next)));
        input.setAttribute('aria-activedescendant', all[next].id);
        all[next].scrollIntoView({ block: 'nearest' });
        return true;
      }
      if (ev.key === 'Enter' && at >= 0) { ev.preventDefault(); all[at].click(); return true; }
      return false;
    },
  };
}
