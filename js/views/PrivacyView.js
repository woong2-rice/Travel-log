// 개인정보 처리방침 화면 (#privacy). 설정 › 계정의 보관 기간 안내에서 들어온다.
// 지금은 웅님이 정한 부분(휴면 계정 정리 · 이메일 없는 계정)만 적었다. 나머지 항목은 docs/questions.md 에서 정한 뒤 채운다.
// 기준은 scripts/inactive-accounts.mjs 와 같아야 한다 (1년 미접속 → 안내 메일 → 6개월 뒤 삭제, 이메일 없는 계정은 건너뜀).
// 화면 모양은 설정 화면(set-sec)을 그대로 따른다. 다듬기는 뮤즈 몫 (docs/muse-brief.md).
import { h, icon } from '../lib/dom.js';

export function PrivacyView() {
  const section = (title, ...body) => h('section', { class: 'set-sec' },
    h('div', { class: 'set-sec__label' }, h('h2', { class: 'set-sec__title' }, title)),
    h('div', { class: 'set-panel privacy-body' }, ...body));

  const el = h('section', { class: 'view view--settings view--privacy', id: 'view-privacy', 'aria-labelledby': 'privacy-h', hidden: true },
    h('header', { class: 'view__head' },
      h('a', { class: 'head-back', href: '#settings' }, icon('chevron'), '설정'),
      h('h1', { class: 'view__title', id: 'privacy-h' }, '개인정보 처리방침')),
    h('p', { class: 'set-note set-note--sub' }, '지금은 계정 보관 기간 부분만 적어 두었어요. 나머지 항목은 정리해서 채울 예정이에요.'),

    section('계정 보관 기간 (휴면 계정 정리)',
      h('ul', { class: 'privacy-list' },
        h('li', {}, '1년 동안 접속하지 않으면 가입한 이메일로 안내 메일을 보내요.'),
        h('li', {}, '안내 메일을 보낸 날부터 6개월 안에 한 번도 접속하지 않으면 계정과 모든 기록(여행 · 비행 · 이동 기록, 업적), 사진(지도용 썸네일 포함)을 삭제해요. 삭제한 뒤에는 되돌릴 수 없어요.'),
        h('li', {}, '그 사이에 앱을 한 번 열기만 해도 삭제 예정이 풀려요.'),
        h('li', {}, '접속한 때는 앱을 연 때, 마지막으로 로그인한 때, 가입한 때 중 가장 늦은 때로 봐요.'))),

    section('이메일 없이 가입한 계정',
      h('p', {}, '카카오 등 SNS 로그인으로 이메일 없이 가입한 계정은 안내 메일을 보낼 수 없어서 휴면 계정 정리 대상이 아니에요. 오래 접속하지 않아도 자동으로 삭제되지 않아요.'),
      h('p', {}, '계정과 기록을 지우려면 설정 › 계정의 회원 탈퇴를 이용해 주세요.')));

  return { el };
}
