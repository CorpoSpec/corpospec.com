---
# yaml-language-server: $schema=https://corpospec.com/schemas/v0.21.0/bdr.schema.json
id: governance/decisions/0033-partner-extension-review
status: accepted
date: "2026-05-04"
decision_makers:
  - people/team/sarah-kim
  - people/team/alex-chen
pillars:
  - product
  - integrations
  - market
  - legal
related:
  - governance/decisions/0009-open-source-strategy
  - governance/decisions/0016-competitive-response
  - governance/decisions/0017-partnership-strategy
  - governance/decisions/0022-mobile-strategy
  - governance/decisions/0028-vendor-management
  - governance/decisions/0030-documentation-strategy
risk_level: medium
review_date: "2026-08-04"
---

# Review a partner extension before listing it

## Problem Statement

A partner can publish a connector built with the open SDK before Acme has
reviewed the hosted service that receives customer data. A successful API
call tells us little about the cancellation path or the instructions a
customer will follow on a phone.

## Considered Options

An automatic listing after the SDK tests would leave the processor review
unassigned. Requiring our team to maintain each connector would limit the
marketplace to integrations that fit our own release calendar.

## Decision

For each candidate, record a workflow a customer can complete with the
connector. Start with a workflow that our existing templates cannot handle.
Keep the SDK example public and remove any proprietary template logic from
it. A reviewer must be able to install, run, disconnect and remove the
extension in a mobile browser using its versioned documentation.

When the connector sends customer data to a hosted service, link the vendor
assessment and processing agreement before listing it. Record the extension
version, maintainer, reviewed instructions, data recipients and test results
with the release. Defer listing if any required evidence is missing.

## Review

In August, compare the number of submitted extensions with the number listed.
Group deferrals by the missing item. This decision describes the admission
criteria. It records no approval for an individual connector.
