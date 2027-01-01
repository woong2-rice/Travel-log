# 계절 엽서 바탕 넣기: 검사하고 img/postcards/ 에 넣은 뒤, 목록 js/data/postcardFiles.js 를 새로 쓴다.
#
# 쓰는 법 (저장소 루트에서):
#   py -m pip install pillow
#   py scripts/import-postcards.py <뮤즈가 준 폴더>          넣기
#   py scripts/import-postcards.py <뮤즈가 준 폴더> --dry    검사만
#   py scripts/import-postcards.py                          그림은 그대로 두고 목록만 다시 쓰기
#
# 받는 파일: postcard_01.webp ~ postcard_12.webp (1200×800, 번호 = 달). 다시 그린 그림(postcard_01_v2.webp)은 번호가 가장 큰 것을 쓴다.
# 원본이 한 장에 1MB를 넘기도 해서 250KB 안쪽으로 다시 눌러 담는다. 그래도 넘으면 넣지 않고 알려 준다.
import io, re, sys
from pathlib import Path
from PIL import Image

SIZE, MAX_KB = (1200, 800), 250
ROOT = Path(__file__).resolve().parent.parent
DIR = ROOT / 'img' / 'postcards'
LIST = ROOT / 'js' / 'data' / 'postcardFiles.js'


def pack(path):
    """(눌러 담은 그림, None) 또는 (None, 넣지 않는 까닭)"""
    try:
        with Image.open(path) as im:
            im.load()
            if im.format != 'WEBP':
                return None, 'WebP 그림이 아닙니다'
            if im.size != SIZE:
                return None, f'크기가 {im.width}×{im.height}입니다. {SIZE[0]}×{SIZE[1]}이어야 합니다'
            rgb = im.convert('RGB')
    except OSError:
        return None, '열리지 않는 그림입니다'
    for quality in (86, 80, 74, 68):
        out = io.BytesIO()
        rgb.save(out, 'WEBP', quality=quality, method=6)
        if out.tell() <= MAX_KB * 1024:
            return out.getvalue(), None
    return None, f'눌러 담아도 {out.tell() // 1024}KB입니다. {MAX_KB}KB까지만 받습니다'


def main(args):
    dry = '--dry' in args
    src = next((Path(a) for a in args if not a.startswith('--')), None)
    if src and not src.is_dir():
        sys.exit(f'폴더를 찾지 못했습니다: {src}')
    found, added, bad, done = [], [], [], set()
    for p in sorted(src.iterdir()) if src else []:
        if p.suffix.lower() not in ('.webp', '.png', '.jpg', '.jpeg'):
            continue
        m = re.fullmatch(r'postcard_(0[1-9]|1[0-2])(?:_v(\d+))?\.webp', p.name)
        found.append((int(m.group(2) or 1) if m else 0, m.group(1) if m else None, p))
    for _, month, p in sorted(found, key=lambda f: -f[0]):      # 새 판부터
        if month in done:
            continue
        data, why = (None, '이름이 postcard_01.webp ~ postcard_12.webp 꼴이 아닙니다') if month is None else pack(p)
        if why:
            bad.append(f'{p.name}: {why}')
            continue
        done.add(month)
        added.append(f'{int(month)}월 {len(data) // 1024}KB')
        if not dry:
            DIR.mkdir(parents=True, exist_ok=True)
            (DIR / f'postcard_{month}.webp').write_bytes(data)
    print(f"{'넣을 수 있는' if dry else '넣은'} 엽서 {len(added)}장" + (': ' + ', '.join(added) if added else ''))
    if bad:
        print(f'넣지 않은 그림 {len(bad)}장')
        for b in bad:
            print('  ' + b)
    if not dry:
        months = sorted(int(p.stem[-2:]) for p in DIR.glob('postcard_*.webp'))
        head = LIST.read_text(encoding='utf-8').splitlines()[0]
        LIST.write_text(f"{head}\nexport const POSTCARD_MONTHS = [{', '.join(map(str, months))}];\n", encoding='utf-8', newline='\n')
        print(f'엽서는 모두 {len(months)}장입니다. 올리기 전에 sw.js 의 VERSION 을 하나 올리고 node --test tests/*.test.mjs 를 돌려 주세요.')
    return 1 if bad else 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
