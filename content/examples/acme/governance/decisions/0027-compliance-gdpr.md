---
# yaml-language-server: $schema=https://corpospec.com/schemas/v0.21.0/bdr.schema.json
id: governance/decisions/0027-compliance-gdpr
status: accepted
date: "2026-02-01"
decision_makers:
  - people/team/sarah-kim
consulted:
  - Legal Counsel
informed:
  - people/team/alex-chen
  - All Hands
pillars:
  - legal
financial_impact:
  estimated_cost: 25000
  currency: USD
  recurring: true
risk_level: high
review_date: "2026-08-01"
supersedes: []
---

# GDPR Compliance Plan

## Problem Statement

EU customers and enterprise prospects with EU operations require GDPR compliance. Acme processes personal data (names, emails, workflow data) that falls under GDPR scope.

## Considered Options

A single launch would defer testing until every system supported deletion. Staged implementation allows the privacy team to rehearse access requests against one data source at a time.

## Decision

Implement GDPR compliance in three phases: (1) Privacy policy, cookie consent, and DPA templates by Q2 2026. (2) Data subject access request automation and data deletion workflows by Q3 2026. (3) EU data center deployment and data residency guarantees by Q4 2026.

## Reasoning

GDPR compliance is mandatory for EU market entry (BDR 0020). Phased implementation spreads the cost and effort. Privacy policy and DPAs are table stakes for any enterprise deal. Automated DSAR handling reduces operational burden. EU data residency is the final requirement for enterprise customers with strict data sovereignty policies.
