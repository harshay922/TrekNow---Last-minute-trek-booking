# Test credentials

Auth = Emergent-managed Clerk (dev instance in preview). No seeded passwords.

- Admin: the owner signs up with **25m0792@iitb.ac.in** (ADMIN_EMAIL) → role admin on first verified sign-in.
- Test users: create via Clerk Backend API with `+clerk_test` emails (verification code 424242), e.g. `member+clerk_test@example.com` / `Test-pass-12345!`.
  For an admin test user, set `role: "admin", env: "preview"` on its doc in the `users` collection.
- Cron webhook: `POST /api/cron/crawl` with `Authorization: Bearer $WEBHOOK_CRON_SECRET` (in backend/.env).
