"""Select development checks. Protected main runs never consult this filter."""

import os
import subprocess


ALL = {"web", "browser", "db", "plugins", "contracts"}


def suites_for(path):
    if path.startswith(("docs/", "project-notes/", "app/", ".github/ISSUE_TEMPLATE/")):
        return set()
    if path.endswith(".md") and not path.startswith("web/"):
        return set()
    if path in {"LICENSE", ".gitignore", "crowdin.yml", ".github/FUNDING.yml", ".github/dependabot.yml"}:
        return set()
    if path.startswith(("deploy/", ".github/workflows/deploy-", ".github/workflows/guard_")):
        return {"contracts"}
    if path.startswith("plugins/"):
        return {"plugins"}
    if path.startswith("db/"):
        if not path.endswith("_test.go") and path.startswith((
            "db/routes/", "db/hooks/", "db/migrations/", "db/main.go", "db/Dockerfile", "db/.dockerignore",
        )):
            return {"db", "web", "browser"}
        return {"db"}
    if path.startswith((
        "web/tests/", "web/playwright.", "web/package", "web/src/routes/api/", "web/src/lib/server/",
        "web/Dockerfile", "web/.dockerignore", "web/server.js", "web/vite.config.", "web/svelte.config.",
    )):
        return {"web", "browser"}
    if path.startswith(("web/", "fixtures/gpx-corpus/")):
        return {"web"}
    # CI, shared build inputs and unknown paths get the conservative default.
    return ALL


def changed_suites(base):
    if not base or base == "0" * 40:
        return ALL
    # PR checkout is the merge result with the base as a parent. A multi-commit
    # push may need an older tree. Never truncate the diff to the first 300 files.
    if subprocess.run(["git", "cat-file", "-e", base + "^{commit}"], stderr=subprocess.DEVNULL).returncode:
        if subprocess.run(["git", "fetch", "--no-tags", "--depth=1", "--filter=blob:none", "origin", base]).returncode:
            return ALL
    diff = subprocess.check_output(["git", "diff", "--name-only", "--no-renames", "-z", base, "HEAD"])
    suites = set()
    for path in diff.split(b"\0"):
        if path:
            suites.update(suites_for(os.fsdecode(path)))
    return suites


if __name__ == "__main__":
    print("suites=" + ",".join(sorted(changed_suites(os.environ["BASE_SHA"]))))
