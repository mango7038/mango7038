# PostFlow 8.4.0 Preview 1

Incremental build; not final release. Existing dated ZIP/TXT/optional manifest and media parser remain unchanged. No new ZIP format. 30-day planner sets dates on selected drafts only; review before using existing server scheduling.

- Account-specific local brand profiles, caption substitutions, filtered media search, 30-day agenda and no-crop image fitting.
- Automation: single matching rule per account/comment, specificity priority, pause/resume, interrupted jobs go to manual attention, explicit 429 retries. Paused new comments are ignored. Owner key remains a single-owner prototype.
- Text-only opt-in AI: configure POSTFLOW_AI_ENDPOINT (HTTPS chat-completions endpoint), POSTFLOW_AI_API_KEY, POSTFLOW_AI_MODEL, optional POSTFLOW_AI_DAILY_LIMIT (default 30). Provider setup required; no media sent. Offline captions retained.
- Same Android package and signing. Version code 22.

## Unresolved release gates

Live WordPress v3.1.0 source not present in this branch; do not replace it with the older scaffold from main. Obtain installed source and diagnostics to fix 404 and implement verified automatic publishing/retries. Existing publishing API contract unchanged. Node server remains single-instance JSON storage, not transactional queue. Deployment, Meta permissions, real publishing/DM delivery, Android update on device, full brand/platform mapping, vision AI, native video tools and verified 2027 calendar are still outstanding. No production deployment or live publication claimed.
