-- 여행 기록장 · 사진 비공개
-- trip-photos 버킷을 비공개로 두고, 로그인한 사용자는 자기 폴더(<user_id>/…)만 읽는다.
-- 앱은 이 권한으로 1시간짜리 임시 주소를 만들어 보여준다 (js/data/api.js 의 signPhotoPaths).
-- 여러 번 실행해도 안전하다. 버킷과 정책은 둘 다 필요하다: 버킷만 비공개면 정책이 허용하는 사람은 계속 읽을 수 있다.

drop policy if exists "trip-photos public read" on storage.objects;
drop policy if exists "trip-photos owner read"  on storage.objects;
create policy "trip-photos owner read" on storage.objects
  for select to authenticated
  using (bucket_id = 'trip-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);

update storage.buckets set public = false where id = 'trip-photos';
