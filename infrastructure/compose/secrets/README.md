# Compose secrets

One directory per environment (`development/`, `testing/`, `staging/`, `production/`), one file per secret,
file name = environment variable name. Files are mounted read-only at `/run/secrets/<NAME>` only into the
services that need them, and exported by the images' `secrets-env` entrypoint. They never appear in
`docker inspect`, image layers or compose files.

```bash
scripts/deployment/generate-secrets.sh development   # random values; never overwrites existing files
```

Third-party credentials (ElevenLabs, Twilio/WhatsApp, OAuth, Stripe, Razorpay, Supabase, GitHub token)
are created empty: paste the real value into the file when you use the integration.
For staging/production prefer pulling these files from your secret manager at deploy time
(AWS Secrets Manager, Azure Key Vault, GCP Secret Manager, Vault) instead of keeping them on disk.
See docs/deployment-guide/secrets-management.md.
