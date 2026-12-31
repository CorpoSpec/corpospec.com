---
# yaml-language-server: $schema=https://corpospec.com/schemas/v0.21.0/bdr.schema.json
id: governance/decisions/0029-incident-response
status: accepted
date: "2026-02-15"
decision_makers:
  - people/team/sarah-kim
consulted:
  - Engineering Team
informed:
  - people/team/alex-chen
  - All Hands
pillars:
  - product
  - governance
financial_impact:
  estimated_cost: 5000
  currency: USD
  recurring: true
risk_level: medium
review_date: "2026-08-15"
supersedes: []
---

# Incident Response Playbook

## Problem Statement

As Acme grows, production incidents become inevitable. Without a documented response process, incidents take longer to resolve and erode customer trust.

## Considered Options

Paging everyone would work for a total outage. Severity-based escalation preserves the on-call rotation for smaller incidents and identifies who updates customers.

## Decision

Document and practice an incident response playbook. Severity levels: P0 (total outage), P1 (major feature degraded), P2 (minor impact), P3 (cosmetic). On-call rotation starting with engineering leads. Post-incident reviews mandatory for P0 and P1. Status page for customer communication.

## Reasoning

A documented incident response process reduces mean time to resolution (MTTR). Post-incident reviews prevent recurrence. A public status page demonstrates transparency and reduces support ticket volume during incidents. This framework is also a SOC 2 requirement.
