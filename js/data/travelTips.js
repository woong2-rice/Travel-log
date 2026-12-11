// 수첩 > 여행 꿀팁. 나라별 긴급 연락처.
// 공식 자료에서 직접 확인한 번호만 적는다. 새로 넣을 때는 sources 에 출처와 확인한 날을 남긴다.
// (자동으로 긁어 오지 않는다 — 번호가 틀리면 위험하므로 사람이 확인한 값만)

export const COMMON_TIPS = [
  {
    label: '영사안전콜센터 (외교부)', number: '+82-2-3210-0404',
    note: '해외 사건·사고, 여권 분실, 통역 도움 · 24시간',
    source: { name: '외교부 조직도', url: 'https://www.mofa.go.kr/www/pgm/m_4277/uss/org/orgcht.do?seq=183', checked: '2026-12-11' },
  },
];

export const TRAVEL_TIPS = [
  {
    country: '일본',
    items: [
      { label: '경찰', number: '110', note: '24시간 · 무료' },
      { label: '구급 · 소방', number: '119', note: '24시간 · 무료' },
      { label: '일본 방문자 핫라인', number: '050-3816-2787', note: '한국어 가능 · 24시간 (일본정부관광국)', wide: true },
    ],
    sources: [{ name: '일본 관광청 안전 정보 카드', url: 'https://www.mlit.go.jp/kankocho/content/002027221.pdf', checked: '2026-12-11' }],
  },
  {
    country: '태국',
    items: [
      { label: '관광경찰', number: '1155', note: '영어 가능 · 여행자 도움', wide: true },
      { label: '경찰', number: '191', note: '긴급 신고' },
      { label: '구급', number: '1669', note: '응급 의료' },
      { label: '소방', number: '199', note: '' },
      { label: '주태국 대사관 영사과', number: '02-481-6000', note: '태국 안에서 걸 때', wide: true },
    ],
    sources: [
      { name: '영국 정부 태국 여행 안내', url: 'https://www.gov.uk/foreign-travel-advice/thailand/getting-help', checked: '2026-12-11' },
      { name: '주태국 대한민국 대사관 공지', url: 'https://www.mofa.go.kr/th-ko/brd/m_27055/view.do?seq=1280560', checked: '2026-12-11' },
    ],
  },
  {
    country: '대만',
    items: [
      { label: '경찰', number: '110', note: '' },
      { label: '구급 · 소방', number: '119', note: '' },
    ],
    sources: [{ name: '미국재대만협회(AIT) 긴급 안내', url: 'https://web-archive-2022.ait.org.tw/u-s-citizen-services/local-resources-of-u-s-citizens/emergency-assistance/index.html', checked: '2026-12-11' }],
  },
  {
    country: '베트남',
    items: [
      { label: '경찰', number: '113', note: '' },
      { label: '소방', number: '114', note: '' },
      { label: '구급', number: '115', note: '' },
      { label: '알아 둘 점', text: '긴급 번호는 베트남어로만 응답해요.', wide: true },
    ],
    sources: [{ name: '영국 정부 베트남 여행 안내', url: 'https://www.gov.uk/foreign-travel-advice/vietnam/getting-help', checked: '2026-12-11' }],
  },
];

export const tipCountries = () => TRAVEL_TIPS.map((t) => t.country);
export const tipsFor = (country) => TRAVEL_TIPS.find((t) => t.country === country) || null;
