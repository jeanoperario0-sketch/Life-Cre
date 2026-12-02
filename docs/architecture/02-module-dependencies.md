# 02 — Module Dependency Map and Cycle Prevention

| Field | Value |
|---|---|
| Phase | 02 |
| Version | 1.0 (draft for owner review) |
| Date | 2026-12-01 |
| Decisions | ADR-0001, ADR-0002 |

Covers NFR-MNT-001 (no cyclic dependencies) and CTX principle 2 (clear domain boundaries).

---

## 1. Layers

Dependencies point **down** only. A module may depend on modules in lower layers. Same-layer dependencies are forbidden unless listed in §3.

| Layer | Modules | Purpose |
|---|---|---|
| L0 Kernel | `Shared` | Value objects and contracts with no domain knowledge: ownership, IDs, `LocalDate`, `Money`, error codes, export/erase contracts |
| L1 Platform | `Identity`, `Audit`, `Notifications`, `Files` | Accounts, security events, delivery of notifications and reminders, file storage |
| L2 Feature core | `PhysicalCare`, `MentalCare`, `EmotionalCare`, `Habits`, `Journal`, `Finance`, `PersonalDevelopment` | Own member content for one area each |
| L3 Feature composite | `Planner`, `Goals` | Combine core features (daily plan, goal links) |
| L4 Read and orchestration | `Dashboard`, `Reports`, `Privacy`, `Assistant` (Later) | Read across domains or run cross-domain workflows; own no member content (except `Privacy` job records and `Assistant` conversations) |

---

## 2. Dependency map

Solid arrows are allowed dependencies ("uses"). Every domain may also use `Shared`; those arrows are omitted.

```mermaid
flowchart BT
    subgraph L0["L0 Kernel"]
        Shared
    end
    subgraph L1["L1 Platform"]
        Identity
        Audit
        Notifications
        Files
    end
    subgraph L2["L2 Feature core"]
        PhysicalCare
        MentalCare
        EmotionalCare
        Habits
        Journal
        Finance
        PersonalDevelopment
    end
    subgraph L3["L3 Feature composite"]
        Planner
        Goals
    end
    subgraph L4["L4 Read and orchestration"]
        Dashboard
        Reports
        Privacy
        Assistant
    end

    Identity --> Audit
    Notifications --> Identity

    PhysicalCare --> Identity
    PhysicalCare --> Notifications
    MentalCare --> Identity
    EmotionalCare --> Identity
    Habits --> Identity
    Habits --> Notifications
    Journal --> Identity
    Journal --> EmotionalCare
    Journal --> Files
    Finance --> Identity
    PersonalDevelopment --> Identity

    Planner --> Habits
    Planner --> Notifications
    Planner --> Identity
    Goals --> Habits
    Goals --> Planner
    Goals --> Identity

    Dashboard --> Habits
    Dashboard --> EmotionalCare
    Dashboard --> PhysicalCare
    Dashboard --> Journal
    Dashboard --> Finance
    Dashboard --> Planner
    Reports --> Habits
    Reports --> EmotionalCare
    Reports --> PhysicalCare
    Reports --> Journal
    Reports --> Finance
    Privacy --> Identity
    Privacy --> Audit
    Privacy --> Files
    Privacy --> Notifications
    Assistant --> Reports
```

`Privacy` reaches every domain's data only through the `UserDataExporter` and `UserDataEraser` contracts in `Shared` (dependency inversion, §4). It does not import feature domains.

---

## 3. Allowed dependencies (normative list)

Anything not listed is forbidden. Changing this list requires an ADR update (ADR-0002).

| Module | May depend on |
|---|---|
| `Shared` | nothing (framework only) |
| `Audit` | `Shared` |
| `Identity` | `Shared`, `Audit` |
| `Notifications` | `Shared`, `Identity` |
| `Files` | `Shared` |
| `PhysicalCare` | `Shared`, `Identity`, `Notifications` |
| `MentalCare` | `Shared`, `Identity` |
| `EmotionalCare` | `Shared`, `Identity` |
| `Habits` | `Shared`, `Identity`, `Notifications` |
| `Journal` | `Shared`, `Identity`, `Files`, `EmotionalCare` (same-layer exception: mood link, FR-JRN-001) |
| `Finance` | `Shared`, `Identity` |
| `PersonalDevelopment` | `Shared`, `Identity` |
| `Planner` | `Shared`, `Identity`, `Notifications`, `Habits` |
| `Goals` | `Shared`, `Identity`, `Habits`, `Planner` (same-layer exception: task links, FR-GOAL-003) |
| `Dashboard` | `Shared`, `Identity`, `Habits`, `EmotionalCare`, `PhysicalCare`, `Journal`, `Finance`, `Planner` |
| `Reports` | `Shared`, `Identity`, `Habits`, `EmotionalCare`, `PhysicalCare`, `Journal`, `Finance` |
| `Privacy` | `Shared`, `Identity`, `Audit`, `Files`, `Notifications` |
| `Assistant` | `Shared`, `Identity`, `Reports` (same-layer exception, Later) |

`App\Http` (controllers, requests, resources) may use any domain, but each controller uses only the domain it serves plus `Identity` and `Shared`.

---

## 4. What "depend on" may touch

Each domain has a public surface. Other domains may use only these namespaces:

| Namespace | Contents | Example |
|---|---|---|
| `App\Domain\X\Contracts` | Interfaces other domains implement or call | `Notifications\Contracts\ReminderSource` |
| `App\Domain\X\Queries` | Read-only query objects returning DTOs, always owner-scoped | `Habits\Queries\HabitsDueOn` |
| `App\Domain\X\Data` | Immutable DTOs and enums | `Habits\Data\HabitSummary` |
| `App\Domain\X\Events` | Domain events | `EmotionalCare\Events\MoodCheckinDeleted` |
| `App\Domain\X\Services` (named facade class only) | Commands other domains may invoke | `Notifications\Services\ReminderScheduler` |

Everything else (`Models`, `Actions`, `Policies`, internal services) is private to the domain.

### Inversion points that prevent cycles

| Need | Naive design (cycle) | Chosen design |
|---|---|---|
| Notifications must skip a habit reminder when the habit is done (FR-NOT-007) | Notifications → Habits and Habits → Notifications | `Notifications` defines `ReminderSource` (contract: `isSatisfied(ownerId, sourceId, localDate)`, `messageKey()`). `Habits`, `Planner`, `PhysicalCare` implement it and register it by source type. `Notifications` never imports them. |
| Export and deletion must reach every domain (FR-CORE-013, 014) | Privacy → every domain | `Shared` defines `UserDataExporter` and `UserDataEraser`. Each domain implements them and tags its binding. `Privacy` resolves all tagged implementations. |
| Journal entry links a mood check-in; deleting the mood must unlink (FR-JRN-001) | Journal ↔ EmotionalCare | `journal_entries.mood_checkin_id` foreign key with `ON DELETE SET NULL`. `EmotionalCare` knows nothing about `Journal`. |
| Deleting a goal unlinks habits and tasks (FR-GOAL-004) | Goals ↔ Habits/Planner | Links stored only in `Goals.goal_links`. Deleting a habit cascades only the link row (`ON DELETE CASCADE` on `goal_links.habit_id`). |
| Learning sessions shown in mental care and in skills/courses (A-08) | MentalCare ↔ PersonalDevelopment | Sessions owned by `PersonalDevelopment`. The mental-care screen calls `PersonalDevelopment` endpoints from the frontend. |
| Module visibility affects reminders and reports (FR-CORE-011) | Identity → feature domains | `Identity\Queries\VisibleModules` is read by `Notifications`, `Dashboard`, `Reports`. `Identity` never reads feature domains. |

### Database rules

1. A domain reads and writes only its own tables, except through another domain's `Queries`.
2. Foreign keys across domains are allowed only along an allowed dependency edge (for example `goal_links.habit_id → habits.id`) or to `users.id`.
3. Every owned table has `owner_id → users.id ON DELETE CASCADE` as a safety net. The deletion pipeline (ADR-0013) still runs each `UserDataEraser` first, because files and non-relational data are not covered by cascades.

---

## 5. Frontend module map

Frontend modules mirror backend domains. Each exports its public API from `index.ts` (routes, hooks, small components other modules may embed).

| Layer | Frontend modules |
|---|---|
| F0 | `lib`, `components/ui`, `components/shared`, `services` |
| F1 | `auth`, `settings`, `onboarding`, `notifications` |
| F2 | `physical-care`, `mental-care`, `emotional-care`, `habits`, `journal`, `finance`, `personal-development` |
| F3 | `planner`, `calendar`, `goals` |
| F4 | `dashboard`, `reports`, `assistant` |
| App | `app/router`, `app/providers` (may import any module's `index.ts`) |

Rules:

1. F0 imports nothing from F1–F4 or `app`.
2. A module imports another module only through its `index.ts`, and only downward or along the same exceptions as the backend (`journal` → `emotional-care`; `goals` → `planner`).
3. Composition screens that embed widgets from several modules (Today, self-care hub) live in F4 `dashboard` or in a parent route under `app`, not inside a feature module.
4. Allowed same-layer frontend edges: `journal` → `emotional-care` (mood link picker, mirrors the backend edge); `mental-care` → `journal` (reflection form); `mental-care` → `personal-development` (learning sessions). `emotional-care` **must not** import `journal`, because that would close a cycle. The gratitude form is exported by `journal/index.ts` and placed on the Self-care hub, which is a composition screen in F4 `dashboard` (rule 3). Any pair of modules that would import each other fails CI; resolve it by composing at F4 or moving the shared piece down to F0.

---

## 6. Enforcement (cycle prevention)

| Check | Tool | Runs | Fails when |
|---|---|---|---|
| Backend layer and edge rules | deptrac (layers per domain, ruleset = §3) | CI on every PR (NFR-MNT-002) | Any edge not in §3 |
| Backend private namespaces | deptrac collectors on `Contracts|Queries|Data|Events|Services` | CI | A domain imports another domain's `Models`, `Actions`, `Policies` |
| Backend invariants | Pest architecture tests | CI | Controllers use models directly; domains use `App\Http`; `Shared` uses any domain |
| Frontend cycles | dependency-cruiser `no-circular` | CI | Any import cycle |
| Frontend boundaries | dependency-cruiser rules = §5 | CI | Deep import into another module; upward import |
| Database boundaries | Migration review checklist + SQL lint for cross-domain foreign keys | PR review | Foreign key not on an allowed edge |

Tool versions are confirmed when the repository is scaffolded (Phase 03). If deptrac cannot express a rule, the rule moves to a Pest architecture test; it is never dropped.

Illustrative deptrac fragment (shape only, finalized in Phase 03):

```yaml
deptrac:
  paths: [./app]
  layers:
    - name: Shared
      collectors: [{ type: directory, value: app/Domain/Shared/.* }]
    - name: Habits
      collectors: [{ type: directory, value: app/Domain/Habits/.* }]
    - name: Goals
      collectors: [{ type: directory, value: app/Domain/Goals/.* }]
  ruleset:
    Habits: [Shared, Identity, Notifications]
    Goals: [Shared, Identity, Habits, Planner]
```

Illustrative dependency-cruiser rule:

```js
{
  name: 'no-deep-imports-across-modules',
  severity: 'error',
  from: { path: '^src/modules/([^/]+)/' },
  to: { path: '^src/modules/([^/]+)/(?!index\\.ts$)', pathNot: '^src/modules/$1/' },
}
```
