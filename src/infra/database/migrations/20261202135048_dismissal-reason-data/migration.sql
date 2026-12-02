-- The negative balance at the termination depends on the dismissal reason (#161), so each version saved
-- before it applies its single treatment to every reason
UPDATE "journey_regime_versions"
SET "termination_negative_balances" = jsonb_build_object(
  'without-cause', "termination_negative_balance",
  'resignation', "termination_negative_balance",
  'with-cause', "termination_negative_balance",
  'mutual-agreement', "termination_negative_balance",
  'fixed-term-end', "termination_negative_balance"
);
