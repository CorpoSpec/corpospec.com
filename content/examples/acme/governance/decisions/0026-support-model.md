---
# yaml-language-server: $schema=https://corpospec.com/schemas/v0.20.0/bdr.schema.json
id: governance/decisions/0026-support-model
status: accepted
date: "2026-02-01"
decision_makers:
  - people/team/alex-chen
consulted:
  - people/team/sarah-kim
informed:
  - All Hands
pillars:
  - product
  - people
financial_impact:
  estimated_cost: 0
  currency: USD
  recurring: false
risk_level: low
review_date: "2026-08-01"
supersedes: []
---

# Tiered Support Model

## Problem Statement

As customer count grows, support volume increases. Acme must define support tiers that balance customer satisfaction with operational efficiency.

## Considered Options

A single shared inbox would simplify routing. A separate on-call path for enterprise incidents protects response times when routine questions spike.

## Decision

Three support tiers: (1) Free tier: community forum and documentation only. (2) Starter/Pro: email support with 24-hour SLA. (3) Enterprise: dedicated Slack channel with 4-hour SLA and named support contact.

## Reasoning

Tiered support aligns service levels with customer value. Free tier customers get self-serve resources. Paid customers get email support. Enterprise customers get the high-touch support they need to justify their investment. This model scales without requiring a large support team at the current stage.
