---
name: devops-vercel
description: Change or investigate GitHub Actions, Vercel deployments, Express operations, secrets, health checks, scheduled jobs, backup, or recovery.
---
# DevOps and Operations
Inspect `.github/workflows/`, `vercel.json`, `server.ts`, deployment docs, health checks, cron handlers and operational scripts. Keep Express and Vercel adapters aligned, use least-privilege workflow permissions, and never expose secrets. Pin GitHub Actions to verified full commit SHAs and use Dependabot for Bun and Actions updates. Distinguish application failures from provider quotas and missing configuration.

Never deploy, change production settings, rotate secrets, alter DNS, or run destructive drills without explicit authorization. Update runbooks with verification and rollback steps; test backup and recovery only with isolated data. Report exact workflows or commands inspected or run.
