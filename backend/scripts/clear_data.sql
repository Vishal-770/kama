-- Keep Alembic history. Fail if another table references these tables.
TRUNCATE TABLE
    public.accounts,
    public.audit_logs,
    public.beneficiaries,
    public.entries,
    public.idempotency_keys,
    public.notifications,
    public.refresh_tokens,
    public.sessions,
    public.statements,
    public.transfers,
    public.users
RESTART IDENTITY;
