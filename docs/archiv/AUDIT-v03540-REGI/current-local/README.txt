2026-12-08 local QA revision of v0.35.40 EGYBEN QA. Not production-ready.
The newer CMD-kapu archive could not be materialized; this revision uses the accessible EGYBEN QA archive.
Removed unreachable legacy deployment implementation; added missing manual release blockers to QA JSON; added two regression tests.
513/513 Node tests passed. 37/39 browser programs passed. Two native storage tests blocked by managed Chromium navigation policy; alternative loopback navigation also blocked, original tests restored. No PostgreSQL binaries or PDF/OCR runtime available locally. No production access, deployment or cloud resource creation.
Original historical audit files retained as historical evidence, not current source hashes. See report.json and logs.
