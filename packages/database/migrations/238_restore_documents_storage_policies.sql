-- ============================================================================
-- Migration 238: Restore documents bucket storage RLS policies
-- ============================================================================
-- Drift found on the linked project: migration 036 is recorded as applied, the
-- 'documents' bucket and the public.documents table policies exist, but the four
-- documents_storage_* policies on storage.objects are absent. User-scoped
-- uploads therefore fail with "new row violates row-level security policy".
--
-- Recreates the policies exactly as defined in migration 036 (section 7).
-- Policy path convention: {department_uuid}/{employee_id}/{filename}
-- ============================================================================

-- Select: authenticated users with department access
DROP POLICY IF EXISTS "documents_storage_select" ON storage.objects;
CREATE POLICY "documents_storage_select"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'documents'
    AND public.has_department_access((storage.foldername(name))[1]::uuid)
  );

-- Insert: authenticated users with department access
DROP POLICY IF EXISTS "documents_storage_insert" ON storage.objects;
CREATE POLICY "documents_storage_insert"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'documents'
    AND public.has_department_access((storage.foldername(name))[1]::uuid)
  );

-- Update: users with department access
DROP POLICY IF EXISTS "documents_storage_update" ON storage.objects;
CREATE POLICY "documents_storage_update"
  ON storage.objects FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'documents'
    AND public.has_department_access((storage.foldername(name))[1]::uuid)
  );

-- Delete: admin only
DROP POLICY IF EXISTS "documents_storage_delete" ON storage.objects;
CREATE POLICY "documents_storage_delete"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'documents'
    AND public.is_admin()
  );
