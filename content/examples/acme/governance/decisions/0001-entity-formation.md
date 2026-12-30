---
# yaml-language-server: $schema=https://corpospec.com/schemas/v0.18.2/bdr.schema.json
id: governance/decisions/0001-entity-formation
status: accepted
date: "2025-06-01"
decision_makers:
  - people/team/alex-chen
  - people/team/sarah-kim
consulted:
  - Legal Counsel
informed:
  - All Hands
pillars:
  - entity
  - legal
financial_impact:
  estimated_cost: 2500
  currency: USD
  recurring: false
risk_level: low
review_date: "2026-06-01"
supersedes: []
---

# C-Corp Formation in Delaware

## Problem Statement

Acme needs a legal entity to accept customers, hire employees, and raise venture capital. Jurisdiction and entity type affect fundraising, tax treatment, and operational flexibility.

## Considered Options

An LLC would cost less in the first year. A Delaware corporation lets the founders issue preferred shares at the next financing without a conversion.

## Decision

Form a Delaware C-Corp. Delaware is the default jurisdiction for venture-backed startups. C-Corp structure aligns with standard fundraising instruments (SAFE, priced rounds) and investor expectations.

## Reasoning

Delaware C-Corp eliminates the need for future restructuring. Standard YC SAFE and NVCA documents assume this structure. Formation cost is minimal (~$2,500 including legal fees). Both founders can operate as officers regardless of residence.
