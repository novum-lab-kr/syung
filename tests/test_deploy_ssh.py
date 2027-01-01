"""가짜 ssh 로 deploy/ssh_deploy.sh 를 돌려 본다: 접속부터 못 한 때만 다음 러너(잡)로 넘기는지."""

import os
import re
import stat
import subprocess
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TIMEOUT = "ssh: connect to host test.invalid port 22: Connection timed out"
REFUSED = "ssh: connect to host test.invalid port 22: Connection refused"

# 부를 때마다 steps/<번호> 를 읽는다: 첫 줄 종료 코드 · 둘째 줄 ssh 진단(-E 파일로) · 나머지 서버 출력
FAKE_SSH = """#!/usr/bin/env bash
count=$(( $(cat "$FAKE/count" 2>/dev/null || echo 0) + 1 ))
echo "$count" > "$FAKE/count"
step=$FAKE/steps/$count
[ "$1" = -E ] || exit 99
sed -n 2p "$step" | grep . >> "$2"
sed -n '3,$p' "$step"
exit "$(sed -n 1p "$step")"
"""


class SshDeployTests(unittest.TestCase):
    def run_script(self, *steps, runner=1):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "bin").mkdir()
            (root / "steps").mkdir()
            fake = root / "bin/ssh"
            fake.write_text(FAKE_SSH, encoding="utf-8")
            fake.chmod(0o755)
            for number, (code, diag, output) in enumerate(steps, 1):
                (root / "steps" / str(number)).write_text(f"{code}\n{diag}\n{output}", encoding="utf-8")
            result = root / "github_output"
            result.touch()
            env = {**os.environ, "PATH": f"{root / 'bin'}:{os.environ['PATH']}", "HOME": tmp, "FAKE": tmp,
                   "GITHUB_OUTPUT": str(result), "SSH_RETRY_WAIT": "0",
                   "SSH_KEY": "fake-key", "KNOWN_HOSTS": "fake-hosts", "HOST": "test.invalid"}
            done = subprocess.run(["bash", str(ROOT / "deploy/ssh_deploy.sh"), str(runner), "4"], env=env, text=True,
                                  encoding="utf-8", stdout=subprocess.PIPE, stderr=subprocess.STDOUT, timeout=30)
            self.assertEqual(stat.S_IMODE((root / ".ssh/deploy").stat().st_mode), 0o600)
            self.assertNotIn("fake-key", done.stdout)
            calls = int((root / "count").read_text())
            return done.returncode, calls, "unreachable=true" in result.read_text(), done.stdout

    def test_success(self):
        code, calls, unreachable, _ = self.run_script((0, "", "=== deploy requested\ndone\n"))
        self.assertEqual((code, calls, unreachable), (0, 1, False))

    def test_unreachable_moves_to_next_runner(self):
        for diag in (TIMEOUT, REFUSED):
            code, calls, unreachable, log = self.run_script((255, diag, ""), (255, diag, ""))
            self.assertEqual((code, calls, unreachable), (0, 2, True))
            self.assertIn("::warning::", log)

    def test_second_try_on_same_runner_succeeds(self):
        code, calls, unreachable, log = self.run_script((255, TIMEOUT, ""), (0, "", "done\n"))
        self.assertEqual((code, calls, unreachable), (0, 2, False))
        self.assertNotIn("::warning::", log)

    def test_last_runner_unreachable_fails(self):
        code, calls, unreachable, log = self.run_script((255, TIMEOUT, ""), (255, TIMEOUT, ""), runner=4)
        self.assertEqual((code, calls, unreachable), (255, 2, False))
        self.assertIn("::error::", log)

    def test_other_failures_do_not_retry(self):
        cases = {
            "인증 실패": (255, "root@test.invalid: Permission denied (publickey).", ""),
            "호스트 키 불일치": (255, "Host key verification failed.", ""),
            "진단 없음": (255, "", ""),
            "배포가 돌다 실패": (1, "", "=== deploy requested\ntests failed\n"),
            "도중에 끊김": (255, "client_loop: send disconnect: Broken pipe", "=== deploy requested\n"),
            "출력이 있으면 접속 진단이어도": (255, TIMEOUT, "=== deploy requested\n"),
        }
        for name, step in cases.items():
            with self.subTest(name):
                code, calls, unreachable, _ = self.run_script(step)
                self.assertEqual((code, calls, unreachable), (step[0], 1, False))


class DeployJobsTests(unittest.TestCase):
    def test_each_job_follows_only_an_unreachable_one(self):
        text = (ROOT / ".github/workflows/deploy.yml").read_text(encoding="utf-8")
        jobs = dict(re.findall(r"^  (deploy(?:-\d)?):\n((?:    .*\n|\n)+)", text, re.M))
        self.assertEqual(list(jobs), ["deploy", "deploy-2", "deploy-3", "deploy-4"])
        self.assertIn("    needs: build\n    if: github.event_name != 'pull_request' && github.ref == 'refs/heads/main'\n", jobs["deploy"])
        names = list(jobs)
        for number, name in enumerate(names, 1):
            self.assertIn("    environment: production\n", jobs[name])
            self.assertIn(f"run: deploy/ssh_deploy.sh {number} {len(names)}\n", jobs[name])
            if number > 1:
                before = names[number - 2]
                self.assertIn(f"    needs: {before}\n    if: needs.{before}.outputs.unreachable == 'true'\n", jobs[name])
            if number < len(names):
                self.assertIn("unreachable: ${{ steps.ssh.outputs.unreachable }}", jobs[name])


if __name__ == "__main__":
    unittest.main()
