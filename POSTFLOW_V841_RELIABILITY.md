# 8.4.1 Reliability Preview 1

Only reliability changes; existing ZIP parser, layout, widget, package and signing remain unchanged. No new general features.

Android: all client job IDs are stored before upload, both composer and manual scheduling use the same submission path, ambiguous responses are blocked from retry until server verification, and per-destination server matching includes platform, account, placement and job identity. Native pre-request failures are distinguished from uncertain responses. Direct publishing and scheduled-job edits respect account scope. Server cancellation is no longer displayed as scheduled. Explicit rejected-before-upload jobs can be resubmitted; other failed/uncertain jobs need server-side investigation. Old unknown jobs are intentionally conservative; no automatic retry of uncertain uploads.

Node: rule synchronization and analytics require the selected configured Instagram account. Empty sync clears only that account. Queued events bind to a rule fingerprint; legacy pending events without fingerprints are skipped rather than sent using changed settings. PDF/website/WhatsApp HTTPS links can be included in existing DM text; no direct attachment claim. The global pause still applies to the whole owner server. Deploy Android and Node together: older clients cannot sync rules against the new scoped endpoint. Back up JSON before deploying; existing stored rule records retained. Single-owner deployment only.

## Mandatory remaining gates

Actual WordPress PostFlow Connect v3.1.0 plugin source is absent; main contains only an old scaffold. Do not overwrite the installed plugin. Need current installed ZIP/source, admin 404 diagnostic, authenticated job API and hosting cron access to fix the live backend and implement durable scheduled publication / safe server retries. No production deployment done. Existing WordPress API contract unchanged. Need live test of phone-off publishing, Meta account permissions/webhook, DM link delivery, and real device verification before final release. CI tests are mocked/local checks, not live publication proof. Node JSON persistence is still single-instance, not transactional DB.
