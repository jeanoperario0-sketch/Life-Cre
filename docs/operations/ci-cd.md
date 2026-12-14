# CI/CD

Workflows live in `.github/workflows/`. The repository is on GitHub since 2026-12-02 and public since
2026-12-05 (owner account on the Free plan). CI runs on every pull request and on `main`; the release workflow stays off until the
repository variable `LIFEOS_DEPLOY_ENABLED` is `true`.

## Current GitHub settings (2026-12-05)

The owner made the repository public on 2026-12-05. Public repositories get these protections on the Free plan.

| Setting | State |
|---|---|
| Visibility | **Public**: code, docs (including `docs/pitch/`) and commit author names and emails are visible to anyone |
| Environment `staging` | Deploys only from branch `main` and tags `v*.*.*`. No secrets yet |
| Environment `production` | Deploys only from tags `v*.*.*`. **Required reviewer: the owner**. No secrets yet |
| Branch protection on `main` | Pull request required (0 approvals, stale approvals dismissed), all 5 CI checks required and up to date, conversations resolved, applies to admins, no force pushes or deletion |
| Tag ruleset `release tags` | `refs/tags/v*`: no deletion, no update, no force push |
| Security | Dependabot alerts and security updates, secret scanning and push protection on |
| `LIFEOS_DEPLOY_ENABLED` | Not set, so nothing deploys |

Secrets stay out of the repository and CI logs as before; a public repository makes that rule stricter, not
looser. Workflows from forks get no secrets and no write token (GitHub default for pull requests from forks).

## CI (`ci.yml`)

| Job | Checks |
|---|---|
| Backend | Pint (style), Pest (feature, authorization, contract and privacy tests on PostgreSQL), `composer audit` |
| Frontend | `tsc`, oxlint, Vitest, production build, `npm audit --omit=dev`, Playwright on the built app under `/life-os-app/` (`npm run test:offline`: offline, real on-device storage, Chromium) |
| Production images | Builds the `api` and `web` images (not pushed) |
| Android | `cap sync android` and `gradlew assembleDebug`; uploads the debug APK as a download (ADR-0025; points at `vars.LIFEOS_APP_URL` when set) |
| Secret scan | gitleaks over the full history |

CI uses no secrets. The backend job copies `.env.example` and generates a throwaway key.

## Release (`release.yml`)

```text
push to main ─▶ images (GHCR, sha-<12>) ─▶ staging deploy ─▶ smoke tests
tag v1.2.3   ─▶ images (GHCR, 1.2.3)    ─▶ staging deploy ─▶ smoke tests ─▶ [approval] ─▶ production deploy ─▶ post-release verification
```

Each deploy job uses a GitHub environment (`staging`, `production`) with its own secrets
([secrets.md](secrets.md)). The deploy step copies `compose.yml` and `deploy-host.sh` to the host over SSH with a
pinned host key and runs `deploy-host.sh <tag>`, which migrates, starts the containers and waits for readiness.
The smoke action (`.github/actions/smoke`) ran `frontend/e2e-smoke`, which was read-only. That suite and its config were retired with the offline foundation; the release workflow that calls the action is retired by a later plan and fails at the smoke step until then.

## Full setup (needs GitHub Pro, Team or a public repository)

Replace `OWNER/REPO`. These commands change repository settings; run them yourself.

```bash
git remote add origin git@github.com:OWNER/REPO.git && git push -u origin main

# Protect main: pull requests only, CI green, one approving review, no force pushes or deletion.
gh api -X PUT repos/OWNER/REPO/branches/main/protection --input - <<'JSON'
{
  "required_status_checks": { "strict": true, "contexts": [
    "Backend (Pint, Pest, composer audit)", "Frontend (types, lint, Vitest, build, Playwright)",
    "Production images build", "Android debug build (unsigned, R3 scaffold)", "Secret scan" ] },
  "enforce_admins": true,
  "required_pull_request_reviews": { "required_approving_review_count": 1, "dismiss_stale_reviews": true },
  "restrictions": null,
  "allow_force_pushes": false,
  "allow_deletions": false,
  "required_conversation_resolution": true
}
JSON

# Environments: staging deploys from main and tags; production only from tags and only after approval.
gh api -X PUT repos/OWNER/REPO/environments/staging
gh api -X PUT repos/OWNER/REPO/environments/production --input - <<'JSON'
{ "reviewers": [ { "type": "User", "id": OWNER_USER_ID } ], "prevent_self_review": false,
  "deployment_branch_policy": { "protected_branches": false, "custom_branch_policies": true } }
JSON
gh api -X POST repos/OWNER/REPO/environments/production/deployment-branch-policies -f name='v*.*.*' -f type=tag

# Tag protection: only maintainers create release tags.
gh api -X POST repos/OWNER/REPO/rulesets --input - <<'JSON'
{ "name": "release tags", "target": "tag", "enforcement": "active",
  "conditions": { "ref_name": { "include": ["refs/tags/v*"], "exclude": [] } },
  "rules": [ { "type": "deletion" }, { "type": "non_fast_forward" }, { "type": "update" } ] }
JSON

# Secrets per environment (values typed at the prompt, never on the command line):
gh secret set DEPLOY_SSH_KEY --env staging < staging_deploy_key
gh secret set DEPLOY_SSH_KNOWN_HOSTS --env staging
gh secret set DEPLOY_TARGET --env staging
gh secret set SMOKE_EMAIL --env staging
gh secret set SMOKE_PASSWORD --env staging
gh variable set LIFEOS_URL --env staging --body https://staging.example.com
# ...repeat for production with production values...
gh variable set LIFEOS_DEPLOY_ENABLED --body true
```

`prevent_self_review: false` lets a single owner approve their own release; set it to `true` when a second
maintainer exists. Replace `ghcr.io/OWNER/life-os` in `compose.yml` or set `LIFEOS_REGISTRY` in `host.env`.

## Dependency updates

Fix known vulnerabilities in production dependencies within P-34 (critical 7 days, high 30 days). Enable
Dependabot security updates for npm, Composer, Docker and GitHub Actions after the repository is on GitHub.
