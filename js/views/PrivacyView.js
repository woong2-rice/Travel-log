// 개인정보 처리방침 화면 (#privacy). 로그인 화면과 설정 › 계정에서 들어온다. 로그인하지 않아도 열린다.
// 내용은 실제 동작과 같아야 한다. 아래를 바꾸면 이 글도 함께 고친다:
//   휴면 계정 · 피드백 보관 → scripts/inactive-accounts.mjs   사진 임시 주소 시간 → js/data/signedUrls.js
//   회원 탈퇴 → supabase/functions/delete-account
import { h, icon } from '../lib/dom.js';

const CONTACT = 'woong2biz@gmail.com';

export function PrivacyView() {
  const section = (title, ...body) => h('section', { class: 'set-sec' },
    h('div', { class: 'set-sec__label' }, h('h2', { class: 'set-sec__title' }, title)),
    h('div', { class: 'set-panel privacy-body' }, ...body));
  const list = (...items) => h('ul', { class: 'privacy-list' }, items.map((t) => h('li', {}, t)));
  const pairs = (...rows) => h('dl', { class: 'privacy-pairs' }, rows.map(([k, v]) => h('div', {}, h('dt', {}, k), h('dd', {}, v))));

  const backLabel = h('span', {}, '지도');
  const back = h('a', { class: 'head-back', href: '#map' }, icon('chevron'), backLabel);

  const el = h('section', { class: 'view view--settings view--privacy', id: 'view-privacy', 'aria-labelledby': 'privacy-h', hidden: true },
    h('header', { class: 'view__head' },
      back,
      h('h1', { class: 'view__title', id: 'privacy-h' }, '개인정보 처리방침'),
      h('p', { class: 'view__sub' }, '여행 기록장은 여행 기록을 저장하고 보여 주는 데 필요한 정보만 받아요.')),

    section('모으는 정보와 쓰는 곳',
      pairs(
        ['이메일 주소', '로그인 코드 발송, 계정 구분, 휴면 계정 안내'],
        ['여행 · 비행 · 이동 기록, 업적, 거주 국가', '기록 저장과 지도 · 연표 · 결산 표시. 기록에는 직접 적은 날짜, 지역, 동행, 장소, 메모, 비용이 들어가요.'],
        ['직접 올린 사진과 지도용 작은 사진', '내 기록과 사진 지도에 표시'],
        ['마지막 접속 시각', '휴면 계정 정리'],
        ['피드백 내용과 연락처(선택)', '의견 확인과 답변. 보낼 때 화면 언어와 화면 주소도 함께 저장돼요.']),
      list(
        '사진은 올리기 전에 크기를 줄여 다시 저장해요. 사진 파일에 들어 있던 촬영 위치 정보는 함께 올라가지 않아요.',
        "수첩의 '사진으로 다녀온 곳 찾기'에서 고른 사진은 서버에 올리지 않고 이 기기에서만 읽어요.",
        '동행 칸에는 다른 사람의 실명 대신 별명을 적어 주세요.')),

    section('사진을 볼 수 있는 사람',
      h('p', {}, '올린 사진은 비공개로 보관하고, 로그인한 본인의 화면에만 보여 줘요. 보여 줄 때는 1시간 동안만 쓸 수 있는 임시 주소를 만들어요. 그 주소를 직접 다른 사람에게 보내면 그동안은 열릴 수 있어요.'),
      h('p', {}, '운영자는 장애 처리나 삭제 요청처럼 꼭 필요할 때만 저장소에 접근해요.')),

    section('보관 기간과 삭제',
      list(
        '기록이나 사진을 지우면 저장소에서도 지워요.',
        '설정 › 계정에서 회원 탈퇴를 하면 계정과 기록, 사진을 바로 지워요. 지운 뒤에는 되돌릴 수 없어요.',
        '1년 동안 접속하지 않으면 가입한 이메일로 안내해요. 그 뒤 6개월 안에도 접속하지 않으면 계정과 기록, 사진을 모두 지워요. 앱을 한 번 열기만 하면 삭제 예정이 풀려요.',
        '이메일 없이 가입한 계정은 안내를 보낼 수 없어서 자동으로 지우지 않아요.',
        '피드백은 받은 날부터 1년 뒤에 지워요.')),

    section('맡기는 곳과 외부 서비스',
      h('p', {}, '개인정보를 팔거나 광고에 쓰지 않아요. 서비스를 운영하려고 아래 서비스를 이용해요.'),
      pairs(
        ['Supabase', '계정 · 기록 · 사진 · 피드백 저장 (서울 서버)'],
        ['Cloudflare, GitHub', '웹사이트 제공, 휴면 계정 정리 작업'],
        ['메일 발송 서비스', '로그인 코드와 휴면 계정 안내 메일 발송']),
      h('p', {}, '글꼴 · 프로그램 파일 · 환율 · 배지 그림을 불러올 때 Google Fonts, jsDelivr, Frankfurter, 망고마켓에 IP 주소 같은 접속 정보가 전달될 수 있어요. 이 가운데에는 해외 서버를 쓰는 곳이 있어요. 여행 기록과 사진은 보내지 않아요.')),

    section('이 기기에 저장하는 정보',
      h('p', {}, '로그인 상태, 화면 설정, 빨리 보여 주기 위한 작은 사진을 이 기기에 저장해요. 작은 사진은 로그아웃하면 지워요. 광고용 쿠키는 쓰지 않아요.')),

    section('내 권리',
      h('p', {}, '앱에서 내 기록을 보고, 고치고, 지울 수 있어요. 여행 · 비행 기록은 설정에서 CSV 파일로 받을 수 있어요. 그 밖의 열람 · 정정 · 삭제 · 처리 정지는 아래 이메일로 요청해 주세요.'),
      h('p', {}, '만 14세 미만 어린이의 가입은 받지 않아요. 가입한 사실을 알게 되면 계정과 기록을 지워요.')),

    section('문의',
      pairs(
        ['개인정보 보호책임자', '웅 (여행 기록장 운영자)'],
        ['이메일', h('a', { href: `mailto:${CONTACT}` }, CONTACT)],
        ['시행일', '2026년 12월 23일']),
      h('p', {}, '내용이 바뀌면 이 화면에 새 시행일과 함께 알려요.')));

  /** 어디서 들어왔는지에 맞춰 돌아갈 곳을 정한다 */
  function setBack(from) {
    const [href, label] = { gate: ['#map', '로그인'], settings: ['#settings', '설정'] }[from] || ['#map', '지도'];
    back.setAttribute('href', href);
    backLabel.textContent = label;
  }

  return { el, setBack };
}
