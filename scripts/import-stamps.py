# 뮤즈 도장 그림 넣기: 검사하고, 앱 크기로 줄여 img/stamps/ 에 넣고, 목록 js/data/stampFiles.js 를 새로 쓴다.
#
# 쓰는 법 (저장소 루트에서):
#   py -m pip install pillow
#   py scripts/import-stamps.py <뮤즈가 준 폴더>          넣기
#   py scripts/import-stamps.py <뮤즈가 준 폴더> --dry    검사만
#   py scripts/import-stamps.py                          그림은 그대로 두고 목록만 다시 쓰기
#
# 받는 파일: stamp_이름.webp (800×800, 투명, 120KB 안쪽). 다시 그린 그림(stamp_이름_v2.webp)은 번호가 가장 큰 것을 쓴다.
# 이름은 js/data/stampTable.js 에 있는 것만 받는다. 표에 도시를 더하려면 scripts/build-stamp-table.mjs 의 설명을 본다.
# 화면에서는 64px 로 보이므로 216×216 으로 줄인다 (원래 크기로 두면 도장 150개에 12MB가 넘는다).
import json, re, sys
from pathlib import Path
from PIL import Image

SIZE, MAX_KB, OUT = 800, 120, 216
ROOT = Path(__file__).resolve().parent.parent
STAMPS = ROOT / 'img' / 'stamps'
LIST = ROOT / 'js' / 'data' / 'stampFiles.js'
TABLE = ROOT / 'js' / 'data' / 'stampTable.js'
HEAD = '// 그림이 있는 도장 (img/stamps/). scripts/import-stamps.py 가 만든다. 여기 없는 도시는 표(stampTable.js)에 있어도 도장이 나오지 않는다.\n'


def table():
    rows = [json.loads(l.strip().rstrip(',')) for l in TABLE.read_text(encoding='utf-8').splitlines() if l.startswith('  {')]
    return {r['key']: r['name'] for r in rows}


def problem(path):
    try:
        with Image.open(path) as im:
            im.load()
            if im.format != 'WEBP':
                return 'WebP 그림이 아닙니다'
            if im.size != (SIZE, SIZE):
                return f'크기가 {im.width}×{im.height}입니다. {SIZE}×{SIZE}이어야 합니다'
            if 'A' not in im.getbands() or im.getchannel('A').getextrema()[0] > 0:
                return '바탕이 투명하지 않습니다'
    except OSError:
        return '열리지 않는 그림입니다'
    kb = -(-path.stat().st_size // 1024)
    return f'용량이 {kb}KB입니다. {MAX_KB}KB까지만 받습니다' if kb > MAX_KB else None


def main(args):
    dry = '--dry' in args
    src = next((Path(a) for a in args if not a.startswith('--')), None)
    if src and not src.is_dir():
        sys.exit(f'폴더를 찾지 못했습니다: {src}')
    names, added, bad, done = table(), [], [], set()
    found = []
    for p in sorted(src.iterdir()) if src else []:
        if p.suffix.lower() not in ('.webp', '.png', '.jpg', '.jpeg'):
            continue
        m = re.fullmatch(r'stamp_([a-z_]+?)(?:_v(\d+))?\.webp', p.name)
        found.append((int(m.group(2) or 1) if m else 0, m.group(1) if m else None, p))
    for _, key, p in sorted(found, key=lambda f: -f[0]):      # 새 판부터
        if key in done:
            continue
        why = ('이름이 stamp_도시.webp 꼴이 아닙니다' if key is None
               else '도장 표에 없는 도시입니다 (지도에 없는 곳이거나 이름이 다릅니다)' if key not in names else problem(p))
        if why:
            bad.append(f'{p.name}: {why}')
            continue
        done.add(key)
        added.append(f'{names[key]} ({key})')
        if not dry:
            STAMPS.mkdir(parents=True, exist_ok=True)
            with Image.open(p) as im:
                im.convert('RGBA').resize((OUT, OUT), Image.LANCZOS).save(STAMPS / f'{key}.webp', quality=86, method=6)
    print(f"{'넣을 수 있는' if dry else '넣은'} 도장 {len(added)}개" + (': ' + ', '.join(added) if added else ''))
    if bad:
        print(f'넣지 않은 그림 {len(bad)}개')
        for b in bad:
            print('  ' + b)
    if not dry:
        keys = sorted(p.stem for p in STAMPS.glob('*.webp'))
        LIST.write_text(HEAD + 'export const STAMP_FILES = [\n' + ''.join(f"  '{k}',\n" for k in keys) + '];\n', encoding='utf-8', newline='\n')
        print(f'도장은 모두 {len(keys)}개입니다. 올리기 전에 sw.js 의 VERSION 을 하나 올리고 node --test tests/*.test.mjs 를 돌려 주세요.')
    return 1 if bad else 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
