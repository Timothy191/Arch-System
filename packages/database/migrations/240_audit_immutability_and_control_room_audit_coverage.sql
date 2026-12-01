-- ============================================
-- 240: Audit trail immutability + Control Room operational audit coverage
-- ============================================
-- Control Room closeout requirement: every action must leave an audit trail that
-- cannot be altered or removed. Two gaps are closed here:
--   1. audit_logs had an admin DELETE policy (043) and no UPDATE/DELETE guard.
--   2. Operational tables written by the Control Room closeout flow had no
--      process_audit_log() trigger, so their inserts/updates were untraced.

-- 1. Audit trail is append-only for every role, including admin and service role.
DROP POLICY IF EXISTS "audit_logs_delete_admin" ON public.audit_logs;

CREATE OR REPLACE FUNCTION public.prevent_audit_log_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs is append-only: % is not permitted', TG_OP
    USING ERRCODE = 'insufficient_privilege';
END;
$$;

REVOKE EXECUTE ON FUNCTION public.prevent_audit_log_mutation() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS audit_logs_block_update ON public.audit_logs;
CREATE TRIGGER audit_logs_block_update
  BEFORE UPDATE OR DELETE ON public.audit_logs
  FOR EACH ROW EXECUTE FUNCTION public.prevent_audit_log_mutation();

-- 2. Attach the generic audit trigger to the Control Room operational tables that
--    were missing coverage. Existing shift_status/daily_logs coverage is unchanged.
DO $$
DECLARE
  v_table TEXT;
BEGIN
  FOREACH v_table IN ARRAY ARRAY[
    'control_room_shift_reports',
    'hourly_loads',
    'machine_operations',
    'delay_entries',
    'breakdowns',
    'engineering_notes',
    'fuel_logs'
  ]
  LOOP
    IF to_regclass('public.' || v_table) IS NOT NULL THEN
      EXECUTE format('DROP TRIGGER IF EXISTS audit_%s ON public.%I', v_table, v_table);
      EXECUTE format(
        'CREATE TRIGGER audit_%s AFTER INSERT OR UPDATE OR DELETE ON public.%I '
        'FOR EACH ROW EXECUTE FUNCTION public.process_audit_log()',
        v_table,
        v_table
      );
    END IF;
  END LOOP;
END;
$$;
