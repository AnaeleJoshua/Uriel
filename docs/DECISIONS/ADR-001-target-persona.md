# ADR-001: Target Persona & Product Positioning

- **Status:** Accepted
- **Date:** 2027-01-01

## Context

Uriel's documentation previously described its technical stack (Express, Sequelize, Redis, BullMQ, Socket.IO) without stating who the product is built for or what concrete problem it solves. Positioning the platform simultaneously for schools, agencies, enterprises, and general users diluted product decisions and README clarity.

## Decision

Uriel's primary target persona is **small-to-medium distributed engineering and product teams** (5–100 members) that need a centralized, multi-tenant backend workspace to manage members, organize projects, coordinate tasks, and collaborate in real time with strict tenant isolation.

## Consequences

- Product copy, workflows, and API design prioritize team workspaces (organisations → projects → tasks → real-time collaboration).
- Documentation clearly distinguishes **implemented APIs** from **prepared database infrastructure** (`notifications`, `messages`, `audit_logs`).
- Future features are evaluated against whether they improve team coordination, security, or operational reliability.
