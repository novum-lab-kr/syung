#!/usr/bin/env bash
# Actions 러너에서 서버에 SSH 로 접속해 배포를 부른다(.github/workflows/deploy.yml 의 deploy 잡들이 같이 쓴다).
#   ssh_deploy.sh <몇 번째 러너> <러너 최대 수>      환경 변수: SSH_KEY · KNOWN_HOSTS · HOST
# 러너에 따라 서버 22번 접속이 계속 시간 초과로 끊긴다 — 한 러너에서 되풀이해도 그대로고 새 러너(= 새 잡)를 받으면 된다(2027-01-01).
#   그래서 한 러너에서는 2번만 해 보고, 그래도 접속하지 못하면 unreachable=true 를 남기고 0 으로 끝내 다음 잡에 넘긴다
#   (잡이 실패로 끝나면 뒤에서 성공해도 워크플로 결론이 failure 다). 마지막 러너면 실패로 끝낸다.
# 「접속하지 못함」 = ssh 가 255 · 서버 출력이 한 줄도 없음 · ssh 진단이 접속 단계 실패(connect to host … 시간 초과 · 거부 등) 셋 다일 때만.
#   인증 실패 · 호스트 키 불일치 · 배포가 돌다 실패 · 도중에 끊김은 다시 돌리지 않고 그 종료 코드로 끝낸다.
set -euo pipefail
runner=$1 runners=$2
tries=2
install -m 700 -d ~/.ssh
(umask 077; printf '%s\n' "$SSH_KEY" > ~/.ssh/deploy)
printf '%s\n' "$KNOWN_HOSTS" > ~/.ssh/known_hosts
out=$(mktemp); diag=$(mktemp)
for ((attempt = 1; attempt <= tries; attempt++)); do
  : > "$diag"
  set +e
  # 키는 서버에서 deploy/remote_deploy.sh 만 돌리게 묶여 있다 — 여기 적은 명령은 무시된다. -E: ssh 진단을 서버 출력과 섞지 않는다
  ssh -E "$diag" -i ~/.ssh/deploy -o IdentitiesOnly=yes -o BatchMode=yes -o ConnectTimeout=20 \
    "root@$HOST" deploy 2>&1 | tee "$out"
  rc=${PIPESTATUS[0]}
  set -e
  cat "$diag" >&2
  if [ "$rc" -ne 255 ] || [ -s "$out" ] || ! grep -qE '^ssh: connect to host .* port [0-9]+: ' "$diag"; then exit "$rc"; fi
  echo "서버에 접속하지 못함(러너 $runner/$runners · 시도 $attempt/$tries)"
  if [ "$attempt" -lt "$tries" ]; then sleep "${SSH_RETRY_WAIT:-15}"; fi
done
where="이 러너의 Cloud · Region 은 이 잡 로그의 Set up job → Runner Image Provisioner"
if [ "$runner" -ge "$runners" ]; then
  echo "::error::러너 $runners 개 모두 서버에 접속하지 못했다 — 배포하지 못함. $where"
  exit 255
fi
echo "::warning::러너 $runner/$runners 에서 서버에 접속하지 못했다 — 새 러너에서 다시 시도한다. $where"
echo "unreachable=true" >> "$GITHUB_OUTPUT"
