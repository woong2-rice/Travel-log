// 비행 기록과 견주는 기준 수치. 공식 출처가 있는 값만 쓴다 (verified: true 인 것만 화면·업적에 나간다).
// 수치를 바꾸거나 더할 때는 source 에 원문 주소를 적고, 원문에서 확인한 뒤 verified 를 true 로.
// 화면(비행 통계 코멘트), 업적 정의(data/achievements.json 의 at 값), 설정의 '비교 기준 출처'가 이 목록을 함께 쓴다.

export const FACTS = {
  // ---- 거리 (km) ----
  earthRound: {
    value: 40075, unit: 'km', label: '지구 적도 둘레',
    source: 'https://nssdc.gsfc.nasa.gov/planetary/factsheet/earthfact.html',
    note: 'NASA Earth Fact Sheet 적도 반지름 6,378.137km × 2π', verified: true,
  },
  moon: {
    value: 384400, unit: 'km', label: '지구–달 평균 거리',
    source: 'https://science.nasa.gov/moon/facts/', verified: true,
  },
  sun: {
    value: 149597870.7, unit: 'km', label: '지구–태양 평균 거리(1 천문단위)',
    source: 'https://www.iau.org/static/resolutions/IAU2012_English.pdf',
    note: 'IAU 2012 결의 B2: 1 au = 149,597,870,700 m (정확한 값)', verified: true,
  },
  lightSecond: {
    value: 299792.458, unit: 'km', label: '빛이 1초에 가는 거리',
    source: 'https://www.bipm.org/en/measurement-units/si-defining-constants',
    note: 'SI 정의 상수 c = 299,792,458 m/s', verified: true,
  },
  // ---- 시간 (분) ----
  issOrbit: {
    value: 90, unit: 'min', label: '국제우주정거장이 지구를 한 바퀴 도는 시간(약)',
    source: 'https://www.nasa.gov/international-space-station/space-station-facts-and-figures/',
    note: 'NASA: 하루 16바퀴, 약 90분에 한 바퀴', verified: true,
  },
  apollo11: {
    value: 75 * 60 + 50, unit: 'min', label: '아폴로 11호가 발사 후 달 궤도에 들어가기까지',
    source: 'https://www.nasa.gov/history/afj/ap11fj/12day4-loi1.html',
    note: 'NASA Apollo Flight Journal: 달 궤도 진입 점화 GET 075:49:50', verified: true,
  },
  sunlight: {
    value: 149597870.7 / 299792.458 / 60, unit: 'min', label: '햇빛이 지구에 닿는 시간',
    source: 'https://www.iau.org/static/resolutions/IAU2012_English.pdf',
    note: '1 au ÷ 빛의 속도 ≈ 499초(8분 19초). 위 두 공식 상수로 계산', verified: true,
  },
  // ---- 조종사 자격 최소 비행시간 (미국 연방항공청 FAA 규정, 14 CFR Part 61) — '기장이 되는 길' 업적 ----
  pilotPrivate: {
    value: 40 * 60, unit: 'min', label: '자가용 조종사 자격 최소 비행시간 (FAA)',
    source: 'https://www.law.cornell.edu/cfr/text/14/61.109',
    note: '14 CFR 61.109(a): 비행기 단발 자가용 자격에 최소 40시간', verified: true,
  },
  pilotCommercial: {
    value: 250 * 60, unit: 'min', label: '사업용 조종사 자격 최소 비행시간 (FAA)',
    source: 'https://www.law.cornell.edu/cfr/text/14/61.129',
    note: '14 CFR 61.129(a): 비행기 단발 사업용 자격에 조종사로 최소 250시간', verified: true,
  },
  pilotAirline: {
    value: 1500 * 60, unit: 'min', label: '운송용(여객기) 조종사 자격 최소 비행시간 (FAA)',
    source: 'https://www.law.cornell.edu/cfr/text/14/61.159',
    note: '14 CFR 61.159(a): 운송용 조종사(ATP) 자격에 조종사로 최소 1,500시간', verified: true,
  },
  // ---- 확인 필요: 원문을 대조하기 전에는 쓰지 않는다 ----
  crewYear: {
    value: 1000 * 60, unit: 'min', label: '운항승무원 연속 365일 최대 승무시간',
    source: 'https://www.law.go.kr (항공안전법 시행규칙 [별표 18])',
    note: '2차 자료상 1,000시간. 국가법령정보센터 현행 별표 원문 확인 전', verified: false,
  },
  crew28: {
    value: 100 * 60, unit: 'min', label: '운항승무원 연속 28일 최대 승무시간',
    source: 'https://www.law.go.kr (항공안전법 시행규칙 [별표 18])',
    note: '2차 자료상 100시간(기장 1명 등 편성). 현행 별표 원문 확인 전', verified: false,
  },
};

/** 화면에 내보내도 되는 기준만 */
export const verifiedFacts = () => Object.entries(FACTS).filter(([, f]) => f.verified).map(([id, f]) => ({ id, ...f }));
export const fact = (id) => (FACTS[id]?.verified ? FACTS[id] : null);

const nf = new Intl.NumberFormat('ko-KR');
const fmt = (n, digits = 0) => nf.format(Number(n.toFixed(digits)));
/** 0.0123 → '1.2', 0.5 → '50' (퍼센트 숫자만) */
const pctText = (r) => (r >= 0.1 ? fmt(r * 100) : r >= 0.001 ? fmt(r * 100, 1) : fmt(r * 100, 3));

/**
 * 비행 통계 코멘트 후보. stats: flightStats() 결과, next: 업적에서 고른 '다음 목표' 문구들 { count, km, time }.
 * 돌려주는 것: { count: [...], km: [...], time: [...] } — 화면이 그중 하나를 골라 보여준다.
 */
export function flightComments(stats, next = {}) {
  const out = { count: [], km: [], time: [] };
  const km = stats.totalKm; const min = stats.totalMin;
  const f = (id) => fact(id);

  if (stats.count) out.count.push(`한 번에 평균 ${fmt(km / stats.count)}km를 날았어요`);
  if (next.count) out.count.push(next.count);
  if (stats.airportCount >= 2) out.count.push(`공항 ${fmt(stats.airportCount)}곳을 오갔어요`);

  if (f('earthRound') && km) {
    const laps = km / f('earthRound').value;
    out.km.push(laps >= 1 ? `지구 적도 둘레(${fmt(f('earthRound').value)}km)를 ${fmt(laps, 1)}바퀴 돈 거리예요`
      : `지구 적도 둘레(${fmt(f('earthRound').value)}km)의 ${pctText(laps)}%를 날았어요`);
  }
  if (f('moon') && km) {
    const r = km / f('moon').value;
    out.km.push(r >= 1 ? `지구–달 평균 거리(${fmt(f('moon').value)}km)를 ${fmt(r, 1)}번 간 거리예요`
      : `지구에서 달까지(평균 ${fmt(f('moon').value)}km)의 ${pctText(r)}%를 왔어요`);
  }
  if (f('sun') && km) out.km.push(`태양까지(1억 4,960만km) 가는 길의 ${pctText(km / f('sun').value)}%를 날았어요`);
  if (f('lightSecond') && km) {
    const r = km / f('lightSecond').value;
    out.km.push(r >= 1 ? `빛이 ${fmt(r, 1)}초 동안 가는 거리를 날았어요` : `빛은 이 거리를 ${fmt(r, 2)}초 만에 가요`);
  }
  if (next.km) out.km.push(next.km);

  if (f('issOrbit') && min >= f('issOrbit').value) out.time.push(`국제우주정거장이 지구를 ${fmt(min / f('issOrbit').value)}바퀴 도는 시간이에요 (한 바퀴 약 90분)`);
  if (f('apollo11') && min) {
    const r = min / f('apollo11').value;
    out.time.push(r >= 1 ? `아폴로 11호가 달 궤도에 닿기까지 걸린 75시간 50분의 ${fmt(r, 1)}배예요`
      : `아폴로 11호가 달 궤도에 닿기까지 걸린 75시간 50분의 ${pctText(r)}%예요`);
  }
  if (f('sunlight') && min) out.time.push(`햇빛이 지구에 닿는 8분 19초를 ${fmt(min / f('sunlight').value)}번 반복한 시간이에요`);
  if (next.time) out.time.push(next.time);
  return out;
}
