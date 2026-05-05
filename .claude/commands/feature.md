---
description: Build a multi-layer feature using the feature-router (db / backend / frontend specialists).
argument-hint: <one-paragraph feature description>
---

Spawn the `feature-router` subagent with the brief below. The router holds the project map, decomposes the work, delegates to `db-engineer` / `backend-engineer` / `frontend-engineer` in the right order, runs verification (lint, tsc, integration tests), and synthesizes the result.

Use the `Agent` tool with `subagent_type: "feature-router"` and pass the brief as the prompt. Do NOT decompose the work yourself in this turn — that's the router's job.

Brief: $ARGUMENTS
