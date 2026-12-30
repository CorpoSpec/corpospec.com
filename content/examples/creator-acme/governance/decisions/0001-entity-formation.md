---
# yaml-language-server: $schema=https://corpospec.com/schemas/v0.18.2/bdr.schema.json
id: governance/decisions/0001-entity-formation
status: accepted
date: "2025-04-01"
decision_makers:
  - people/team/jamie-lee
consulted:
  - External Legal Counsel
informed:
  - All Hands
pillars:
  - entity
  - legal
financial_impact:
  estimated_cost: 1800
  currency: USD
  recurring: false
risk_level: low
review_date: "2027-04-01"
supersedes: []
---

# C-Corp Formation in Delaware

## Problem Statement

Creator Acme needs a legal entity to sign sponsorship contracts, run payroll, and own intellectual property. The choice of jurisdiction affects tax treatment and the cost of any future capital raise.

## Considered Options

LLC in Delaware (lower setup cost, pass-through taxation), LLC in California (operator's home state), C-Corp in Delaware (default for any future venture-backed path).

## Decision

Form a Delaware C-Corp. The cost premium over an LLC is modest, and the optionality on future capital raises (institutional sponsorships, cohort acquisition, audience-platform M&A) is worth the predictable structure.

## Reasoning

The creator-business path frequently crosses into structured capital — sponsorship pre-payments, cohort enterprise contracts, equity-share arrangements with sub-creators — which a Delaware C-Corp accommodates without restructuring. Founder is the sole shareholder for the foreseeable future.
