# Database CA certificates

Public CA certificates used to verify the PostgreSQL server's TLS certificate (`DATABASE_SSL_CA`). They are not secrets.

| File | Issuer | SHA-256 fingerprint (prefix) | Source |
| --- | --- | --- | --- |
| `supabase-ca-2021.crt` | Supabase Root 2021 CA (expires 2031-04-26) | `80:70:25:AD:50:D4:ED:21` | Supabase dashboard → Project Settings → Database → SSL configuration (`prod-ca-2021.crt`) |

The fingerprint was checked against the root certificate presented by the Supabase pooler. `npm run db:check` reports
"server certificate verified" when it matches.
