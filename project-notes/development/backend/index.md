# Backend Development Guidelines

The backend is the Go module in `db/`, built on PocketBase. It owns collection schema migrations, record hooks, HTTP routes, ActivityPub federation, Meilisearch indexing, imports, and plugin-host orchestration.

## Guides

| Guide | Use when |
|---|---|
| [Directory Structure](./directory-structure.md) | Adding routes, hooks, utilities, or commands |
| [Homepage Featured](./homepage-featured.md) | Changing homepage editor authorization or persisted selection |
| [Operations Publishing](./operations-publishing.md) | Changing operator/reviewer grants, trail drafts, rich articles, protected media, review snapshots, publication, or legacy write fences |
| [Database Guidelines](./database-guidelines.md) | Changing collections, migrations, or queries |
| [Error Handling](./error-handling.md) | Returning request errors or handling background failures |
| [Logging Guidelines](./logging-guidelines.md) | Adding operational logging |
| [Quality Guidelines](./quality-guidelines.md) | Testing or reviewing Go changes |
| [Rich-Text Sanitization](./rich-text-sanitization.md) | Importing, persisting, migrating, or rendering rich HTML |
| [ActivityPub Proxy Secret](./activitypub-proxy-secret.md) | Changing inbound federation proxying or deployment secrets |
| [Production Delivery](./production-delivery.md) | Changing release workflows, production containers, server deployment, or rollback behavior |

## Pre-Development Checklist

- Trace the PocketBase event or route registration in `db/main.go` before adding a handler.
- Check whether a collection change needs a new file under `db/migrations/`.
- Preserve hook ordering and avoid recursive saves; use `UnsafeWithoutHooks()` only for intentional derived-field updates.
- Decide whether Meilisearch, ActivityPub, or plugin state must be updated for the change.
- Add or update focused Go tests beside the affected package.

## Quality Check

With Go 1.27, use `make db-vet db-test` from the repository root. For direct commands in `db/`, use `GOEXPERIMENT=nojsonv2 go run . serve` or `GOEXPERIMENT=nojsonv2 go test ./...`: PocketBase 0.38 can recurse when decoding collections with JSON v2. CI uses Go 1.26.

```powershell
go fmt ./...
go vet ./...
go test ./...
```

For repository container validation, use the Go version and commands documented in `CONTRIBUTING.md` and CI workflows. Do not commit secrets or local PocketBase data.
