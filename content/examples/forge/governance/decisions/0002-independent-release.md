---
# yaml-language-server: $schema=https://corpospec.com/schemas/v0.19.0/bdr.schema.json
id: governance/decisions/0002-independent-release
title: Separate final inspection from machining
date: "2026-03-26"
status: accepted
decision_makers:
  - people/team/maren-rowick
  - people/team/ivo-ternell
  - people/team/leena-alderwick
pillars:
  - operations
  - product
  - metrics
risk_level: medium
related:
  - governance/decisions/0001-heat-origin
---

# Separate final inspection from machining

## Problem Statement

The same person used to adjust the lathe and approve the first piece. A worn reference plug left two lots awaiting reinspection during the previous shutdown.

## Considered Options

- Continue operator sign-off and replace the plug more often. This leaves an undetected setup error possible.
- Ask the quality lead to approve the first piece independently, with a qualified laboratory available during equipment outages.

## Decision

Use independent first-piece approval and a second measurement after rework. The planner may print a shipping label only for quantities signed off by quality.

## Review

Compare first-pass yield with scrap after three releases. Stop a run when the inspection log has no current reference reading, even if the remaining dispatch window is short.
