-- Unique incident refs (apply only after duplicate check on production).

CREATE UNIQUE INDEX incidents_ref_unique ON incidents(ref);
