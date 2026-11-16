// data/airports.json 을 만드는 변환 스크립트. (Node 18 이상, 의존성 없음)
//
//   node scripts/build-airports.mjs                  ← OurAirports 에서 airports.csv 를 내려받아 변환
//   node scripts/build-airports.mjs ./airports.csv   ← 이미 받아 둔 CSV 로 변환
//
// 출처: OurAirports (https://ourairports.com/data/, 퍼블릭 도메인)
// 고르는 기준: IATA 코드가 있고(scheduled_service = yes) 정기편이 있는 공항. 폐쇄 공항·헬기장은 뺀다.
// 한글 이름(name_ko)은 scripts/airports-ko.json 에 적은 주요 공항만 채우고 나머지는 null.
// 배열 순서는 큰 공항 → 작은 공항. 앱의 공항 검색이 이 순서를 그대로 순위로 쓴다.

import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const SOURCE = 'https://davidmegginson.github.io/ourairports-data/airports.csv';
const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const TYPE_RANK = { large_airport: 0, medium_airport: 1, small_airport: 2, seaplane_base: 3 };

// OurAirports 의 도시(municipality)는 공항이 실제로 있는 행정구역이라, 사람들이 찾는 도시 이름과 다른 곳이 있다.
// (나리타 → 'Narita', 쿠알라룸푸르 → 'Sepang') 영문 검색이 되도록 주요 공항만 흔히 부르는 도시 이름으로 바꾼다.
const CITY_FIX = {
  NRT: 'Tokyo (Narita)', NGO: 'Nagoya (Tokoname)', SDJ: 'Sendai', FSZ: 'Shizuoka', YNY: 'Yangyang',
  TPE: 'Taipei (Taoyuan)', MFM: 'Macau', KUL: 'Kuala Lumpur (Sepang)', DPS: 'Bali (Denpasar)', CRK: 'Clark (Angeles)',
  CEB: 'Cebu', MPH: 'Boracay (Caticlan)', CXR: 'Nha Trang (Cam Ranh)', USM: 'Koh Samui', GUM: 'Guam', SPN: 'Saipan',
  ROR: 'Koror (Palau)', ATH: 'Athens', BRU: 'Brussels', MXP: 'Milan (Malpensa)', VCE: 'Venice', ZAG: 'Zagreb',
  VVO: 'Vladivostok', SAW: 'Istanbul (Pendik)', IAD: 'Washington, D.C. (Dulles)', EWR: 'Newark (New York)', MRU: 'Mauritius',
};

/** 따옴표 안의 쉼표·줄바꿈·"" 를 처리하는 CSV 파서 */
function parseCsv(text) {
  const rows = []; let row = []; let cell = ''; let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i += 1; } else if (c === '"') quoted = false; else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; } else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; } else if (c !== '\r') cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

const local = process.argv[2];
const csv = local
  ? await readFile(local, 'utf8')
  : await fetch(SOURCE).then((r) => { if (!r.ok) throw new Error(`내려받기 실패: ${r.status}`); return r.text(); });

const [header, ...rows] = parseCsv(csv.replace(/^﻿/, ''));
const col = Object.fromEntries(header.map((name, i) => [name, i]));
for (const need of ['type', 'name', 'latitude_deg', 'longitude_deg', 'iso_country', 'municipality', 'scheduled_service', 'iata_code']) {
  if (!(need in col)) throw new Error(`CSV 에 ${need} 열이 없어요. OurAirports 형식이 바뀌었는지 확인하세요.`);
}

const nameKo = JSON.parse(await readFile(here('./airports-ko.json'), 'utf8'));
const byIata = new Map();
for (const r of rows) {
  const iata = (r[col.iata_code] || '').trim().toUpperCase();
  const type = r[col.type];
  if (!/^[A-Z0-9]{3}$/.test(iata) || r[col.scheduled_service] !== 'yes' || !(type in TYPE_RANK)) continue;
  const lat = Number(r[col.latitude_deg]); const lon = Number(r[col.longitude_deg]);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
  const prev = byIata.get(iata);
  if (prev && prev.rank <= TYPE_RANK[type]) continue;       // 같은 코드가 겹치면 큰 공항을 남긴다
  byIata.set(iata, {
    rank: TYPE_RANK[type],
    out: {
      iata, name: r[col.name].trim(), name_ko: nameKo[iata] || null,
      city: CITY_FIX[iata] || r[col.municipality].trim() || null, country: r[col.iso_country].trim().toUpperCase(),
      lat: Math.round(lat * 1e4) / 1e4, lon: Math.round(lon * 1e4) / 1e4,
    },
  });
}

const list = [...byIata.values()]
  .sort((a, b) => a.rank - b.rank || Number(!a.out.name_ko) - Number(!b.out.name_ko) || a.out.iata.localeCompare(b.out.iata))
  .map((x) => x.out);

const missing = Object.keys(nameKo).filter((code) => !byIata.has(code));
if (missing.length) console.warn(`⚠️ 한글 이름은 있는데 조건에 맞는 공항이 없는 코드: ${missing.join(', ')}`);

const json = `[\n${list.map((a) => JSON.stringify(a)).join(',\n')}\n]\n`;
await writeFile(here('../data/airports.json'), json);
console.log(`공항 ${list.length}곳 (한글 이름 ${list.filter((a) => a.name_ko).length}곳) → data/airports.json, ${(Buffer.byteLength(json) / 1024).toFixed(0)} KB`);
