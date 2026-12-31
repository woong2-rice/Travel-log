// 사진 지도(Photo 모드)에서 '사진이 있는 곳'을 세고, 모드를 켤 때 보여 줄 한 줄 안내를 만든다.
// MapView 의 photoMap() 이 돌려준 사진(Map: key → { photoUrl, … })과 다녀온 단위 수를 받는다. 사진 없는 곳은 Map 에 없다. DOM 을 쓰지 않아 node --test 로 시험한다.

/** { visited: 다녀온 단위 수, withPhoto: 그중 사진이 있는 단위 수 } */
export function photoCoverage(photos, visited = photos?.size ?? 0) {
  let withPhoto = 0;
  for (const v of photos?.values?.() ?? []) {
    if (v?.photoUrl) withPhoto++;
  }
  return { visited, withPhoto };
}

/** 사진 단위 이름: 국내는 시·도, 해외는 나라·지역 */
const unitName = (scope) => (scope === 'world' ? '곳' : '시·도');

/** Photo 모드로 바꿀 때 아래에 잠깐 띄우는 안내. sample = 로그인 전 예시 지도 */
export function photoHint({ visited, withPhoto }, scope, sample = false) {
  if (sample && !withPhoto) return '예시 지도에는 사진이 없어요. 로그인하면 내 사진을 넣을 수 있어요.';
  const unit = unitName(scope);
  if (!visited) return '아직 다녀온 곳이 없어요. 기록을 남기면 사진 지도에 보여요.';
  if (!withPhoto) return `다녀온 ${visited}${unit === '곳' ? '곳' : `개 ${unit}`}에 아직 사진이 없어요. 기록에 사진을 넣으면 그 자리에 보여요.`;
  const rest = visited - withPhoto;
  const head = unit === '곳' ? `사진이 있는 곳 ${withPhoto}곳` : `사진이 있는 시·도 ${withPhoto}곳`;
  return rest ? `${head}. 나머지 ${rest}곳은 사진을 넣으면 채워져요.` : `${head}. 다녀온 곳 모두 사진이 있어요.`;
}
