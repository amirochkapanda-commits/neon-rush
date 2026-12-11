# ONE 1.0 — release readiness

Target: ONE 1.0.0
Current web product: PWA hosted on Render
Prepared native wrapper: Capacitor 9.1.1 scaffold in `one-native/`

## What is prepared

- [x] Support/help page with common troubleshooting guidance.
- [x] Public issue-reporting route with a privacy warning.
- [x] Store descriptions and screenshot capture brief.
- [x] PWA icon and manifest.
- [x] Capacitor project scaffold for Android and iOS.
- [x] Versioned release checklist.

## Release blockers — do not mark 1.0 stable yet

- [ ] Replace draft privacy wording with confirmed operator identity, contact, hosting/data processors, retention and jurisdiction details.
- [ ] Add a private support contact channel.
- [ ] Complete physical iPhone and Android testing.
- [ ] Complete acceptance testing with 5–10 external users.
- [ ] Fix and retest every critical/major issue.
- [ ] Verify backup restore, offline startup, timer behavior and notification behavior on real devices.
- [ ] Review all 13 languages with competent speakers.
- [ ] Generate and test native Android/iOS projects.
- [ ] Configure native app icons, launch screens, permissions and signing.
- [ ] Produce signed release artifacts and verify installation/update behavior.
- [ ] Prepare final store screenshots from the actual release build.
- [ ] Complete store privacy/data-safety declarations and age/content ratings.
- [ ] Submit to stores and pass review before announcing availability.

## Version policy

- `1.0.0-rc.1`: release-candidate preparation only.
- `1.0.0`: use only after all release blockers are closed and the build is tested.
- Store approval and public availability are separate milestones.

## Rollback

Keep the previous live Render deployment available until the candidate is verified. For a serious web regression, redeploy the last known-good commit from Render. Preserve user backup guidance before any storage schema change.
