# aicon 운영 DB 전환

스키마 v2는 `notices.source`를 추가합니다. 기존 aicon 행은 출처가 확인될 때까지 조회와 검색에서 숨깁니다. 이전 버전에서 대기 중인 aicon 알림은 게시판·키워드 모두 v2 마이그레이션에서 취소합니다. 기존 공지 행과 `baseline_at`을 보존하므로 이미 저장한 자체 공지가 원본에서 재확인돼도 신규 알림이 생기지 않습니다. aicon은 즉시 증분 수집 대상으로 지정되고 aicon과 산하 4개 학부의 backfill을 다시 시작합니다.

## 적용 전

1. 실제 Compose 서비스와 SQLite 마운트를 확인합니다. 기존 구성은 서비스 `notice-api`, 배포 디렉터리 `/data/klas-plus-notice`, DB `/data/klas-plus-notice-data/notice.db`, 로컬 상태 확인 포트 `7777`입니다.
2. 운영 DB의 복사본을 만든 뒤 v2를 적용해 아래 조회의 결과와 API를 확인합니다. 복사본을 사용하는 검증 인스턴스는 `DRY_RUN=true`로 실행합니다. Dry run 발송도 대기열을 소비하므로 이 검증에는 운영 DB를 마운트하지 않습니다.
3. 반영할 리비전과 이전 이미지 ID를 기록하고, 공식 main에 반영된 뒤 VPS에서 `update-klas-plus-notice.sh --plan`을 실행해 배포 파일을 확인합니다. 이 명령의 파일 백업과 별도로 DB 백업을 준비합니다.

## 운영 반영

1. `/data/klas-plus-notice`에서 `docker compose stop notice-api`로 DB 작성 프로세스를 정지합니다. `sqlite3`의 `.backup`으로 타임스탬프가 있는 새 경로에 DB를 복제하고, 백업 파일의 `PRAGMA integrity_check;`가 `ok`인지 확인합니다. 운영 DB와 백업은 접근을 제한합니다.
2. 백업에서 기존 aicon 대기열의 규모와 중복 후보를 기록합니다. 같은 번호가 학부 DB에 있으면 검토 후보로 사용합니다.

   ```sql
   SELECT CASE WHEN keyword = '' THEN 'board' ELSE 'keyword' END AS target,
          count(*) AS pending
   FROM outbox WHERE board_id = 'aicon'
   GROUP BY target;

   SELECT a.notice_id, a.title, d.board_id AS department
   FROM notices a
   JOIN notices d ON d.notice_id = a.notice_id
   WHERE a.board_id = 'aicon' AND d.board_id IN ('ce', 'cs', 'ic', 'cni')
   ORDER BY a.notice_id, d.board_id;
   ```

3. 준비한 리비전으로 `update-klas-plus-notice.sh`를 실행합니다. 기존 발송 모드를 확인하고 `/health`, `PRAGMA user_version;`의 값 `2`, 마이그레이션 오류 유무를 확인합니다. 보존할 이전 aicon 알림이 있으면 백업을 기준으로 원본 출처를 개별 검토합니다.
4. aicon 수집 로그와 backfill 완료 여부를 확인합니다. 공개 `/v1/notices`와 `/v1/notices/search`에서 `3603`, `3594`, `3593`, `3592`가 aicon에 나오지 않고, 보관 범위에 있는 정보융합학부 공지는 `ic`에 나오는지 확인합니다. 같은 날짜 범위의 원본 자체 글이 aicon에서 검색되는지도 확인합니다. 출처 확인 불가 로그나 학부의 5페이지 상한 로그가 반복되면 원본 구조와 뒤 페이지의 일반 글을 확인합니다.

   ```sql
   SELECT coalesce(source, 'LEGACY') AS source, count(*)
   FROM notices WHERE board_id = 'aicon' GROUP BY source;

   SELECT o.notice_id, count(*)
   FROM outbox o
   LEFT JOIN notices n ON n.board_id = o.board_id AND n.notice_id = o.notice_id
   WHERE o.board_id = 'aicon' AND coalesce(n.source, '') <> 'COLLEGE'
   GROUP BY o.notice_id;
   ```

   두 번째 결과는 비어 있어야 합니다. 최초 검증 범위는 원본 10페이지입니다. 그 범위 밖에 있거나 원본에서 사라진 기존 자체 공지는 확인될 때까지 숨겨집니다. 예전 글이 필요하면 백업의 행과 해당 원본 출처를 대조합니다.

## 확인된 중복의 물리적 정리 및 롤백

API에서는 마이그레이션부터 제외됩니다. 물리 정리가 필요하면 별도 백업을 만들고 서비스를 멈춘 뒤, 아래 조건을 `SELECT`로 먼저 실행해 삭제 대상과 건수를 검토합니다. 이 조건은 원본 배지로 학부 글임이 확인됐고 학부 DB에 사본이 있는 aicon 행만 선택합니다. 학부 사본이 없는 글과 출처 미확인 글은 숨김 상태로 보관합니다. 대기열 점검 결과가 비어 있을 때 삭제합니다.

```sql
BEGIN IMMEDIATE;
DELETE FROM notices
WHERE board_id = 'aicon' AND source = 'DEPARTMENT'
  AND notice_id IN (
    SELECT notice_id FROM notices WHERE board_id IN ('ce', 'cs', 'ic', 'cni')
  );
SELECT changes() AS removed;
COMMIT;
```

문제가 생기면 서비스를 정지하고 현재 DB도 별도 백업합니다. v1 이미지는 v2 DB를 열 수 없으므로 이전 이미지와 반영 직전 DB 백업을 함께 복구합니다. 복구할 때 현재 DB 본체와 WAL·SHM을 함께 격리한 뒤 백업을 원래 경로에 놓고 DB 소유권과 권한을 확인합니다. v1 백업에는 기존 aicon 대기열도 들어 있으므로 구버전 재기동 전에 보존 여부를 검토합니다.
