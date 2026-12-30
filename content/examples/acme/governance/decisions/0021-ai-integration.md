---
# yaml-language-server: $schema=https://corpospec.com/schemas/v0.18.2/bdr.schema.json
id: governance/decisions/0021-ai-integration
status: accepted
date: "2025-12-15"
decision_makers:
  - people/team/sarah-kim
consulted:
  - Engineering Team
informed:
  - people/team/alex-chen
  - All Hands
pillars:
  - product
financial_impact:
  estimated_cost: 45000
  currency: USD
  recurring: true
risk_level: medium
review_date: "2026-06-15"
supersedes: []
---

# AI-Powered Features Roadmap

## Problem Statement

Acme's differentiation depends on AI capabilities. The company must decide which AI features to prioritize and how to integrate them into the platform.

## Considered Options

An end-to-end automation agent could demonstrate more features. A suggestion that the operator reviews first is easier to measure and undo.

## Decision

Three-phase AI roadmap: (1) AI workflow templates that suggest automations based on usage patterns. (2) Natural language workflow creation. (3) Autonomous workflow optimization that adjusts parameters based on outcomes. Use NovaMind AI API as the primary AI provider.

## Reasoning

The three phases build on each other. Phase 1 provides immediate value and validates the AI approach. Phase 2 lowers the barrier for non-technical users. Phase 3 creates the ultimate moat: workflows that improve themselves. NovaMind AI provides the best reasoning capabilities for understanding business context.
