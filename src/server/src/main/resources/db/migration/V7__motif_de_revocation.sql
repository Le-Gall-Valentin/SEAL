-- KEY-13, ADR 0049 (audit, B20) : une révocation porte toujours son motif, et un motif n'existe qu'avec une révocation.
-- La CRL signe u8(reason) : un motif absent serait lu 0 (« non précisé ») sans que rien ne le signale.
ALTER TABLE identity_certificates
  ADD CONSTRAINT identity_certificates_revocation_reason
  CHECK ((revoked_at IS NULL) = (revocation_reason IS NULL));
