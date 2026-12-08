# Security and RLS Review

- **RLS Preserved**: All tables retain RLS enabled with `(SELECT public.is_admin())` and `(SELECT public.has_department_access(...))` InitPlan wrappers.
- **`control_room_shift_reports_select_department`**: Scopes `SELECT` to owning `department_id`, `is_admin()`, or departments listed in `shared_with_departments` via `public.departments`.
- **SECURITY DEFINER**: `sync_to_drill_operations()` and `auto_share_breakdown_with_control_room()` use `SECURITY DEFINER SET search_path = ''`.
- **Ownership**: `department_id` on `breakdowns` is never mutated for sharing; `shared_with_departments` is used exclusively.
