---
# yaml-language-server: $schema=https://corpospec.com/schemas/v0.18.2/bdr.schema.json
id: governance/decisions/0032-run-latency-check
status: accepted
date: "2026-04-29"
decision_makers:
  - people/team/sarah-kim
  - people/team/raj-patel
  - people/team/erin-foster
pillars:
  - operations
  - metrics
  - product
related:
  - governance/decisions/0029-incident-response
  - governance/decisions/0031-performance-targets
risk_level: medium
review_date: "2026-07-30"
---

# Check run creation latency before database changes

## Problem Statement

On April 15, [12 customers saw delays](../../operations/incidents/2026-04-015-api-degradation.yaml)
when starting a workflow. [POST /v1/runs](../../operations/api-endpoints/create-run.yaml)
sorted the workspace's entire run history to find recent runs. The small test
workspace hid that cost. At the 99th percentile, requests took 8.2 seconds.

The [emergency index](../../operations/changes/cr-2026-04-001-postgres-index.yaml)
restored the route to 320 ms without a database failover. Engineering
[recorded the approval and recovery samples](../../legal/security/audit-evidence/2026-index-approval.yaml)
and added a large workspace to the regression test on April 21.

## Considered Options

We could watch the overall API percentile after each release. Fast requests
on other routes would mask the slowdown. Replaying a large workspace before
release lets us catch it while the change can still be deferred.

## Decision

At the [April 29 review](../../knowledge/meetings/2026-04-29-run-creation.yaml)
the three attendees agreed to test both an empty workspace and one with a
million synthetic runs. For each workspace, measure the
[route's p99](../../metrics/kpis/run-creation-p99.yaml) over two consecutive
five-minute windows. Each sample must be at most 350 ms. Repeat any window
without traffic. Record timeouts separately and investigate any failures.

The dashboard `dashboards/workflow-api/run-creation-p99` uses this query.

```promql
histogram_quantile(0.99, sum by (le) (
  rate(http_request_duration_ms_bucket{route="/v1/runs",method="POST"}[5m])
))
```

Raj will apply the check to [server 1.8.0](../../operations/releases/server-1-8-0.yaml)
and compare query plans on both engine versions before the
[May 5 database upgrade](../../operations/changes/cr-2026-04-002-rds-upgrade.yaml).
If either test fails, defer the change and notify the people covering
[the release](../../operations/processes/release-train.yaml).

## Reasoning

The 350 ms threshold leaves room below the enterprise latency objective of
500 ms. Customer credits depend on [monthly availability](../../operations/slas/enterprise-2026.yaml).
Erin will review the April totals separately.

On April 15 the team declared the incident at 09:20 UTC and contacted
customers at 09:31. That met both deadlines in the
[customer communications plan](../../operations/bcp/customer-comms-outage.yaml).
Erin will announce maintenance at least 48 hours in advance. If an incident
occurs, the team still has 15 minutes to update the status page and 30 minutes
to contact enterprise accounts directly.
