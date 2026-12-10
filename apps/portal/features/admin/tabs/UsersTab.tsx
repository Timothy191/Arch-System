'use client';
// Copyright (c) 2025 Timothy Angelo O'Neil. All rights reserved.
// This software is the original work of Timothy Angelo O'Neil. Timothy Angelo O'Neil is
// the original creator and sole owner of this design and system.
//
// All patent rights associated with this work belong exclusively to Timothy Angelo
// O'Neil, independent of any corporate entity affiliation.
//
// THIS SOFTWARE AND ALL ASSOCIATED DOCUMENTATION ARE THE SOLE PROPERTY OF TIMOTHY
// ANGELO O'NEIL. UNAUTHORIZED USE, REPRODUCTION, MODIFICATION, DISTRIBUTION, OR PUBLIC
// DISPLAY IS STRICTLY PROHIBITED AND MAY RESULT IN LEGAL ACTION.

import type { DepartmentPermission, EmployeeGender, EmployeeRecordType } from '@repo/contract';
import { Button } from '@repo/ui/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@repo/ui/components/ui/dialog';
import { Input } from '@repo/ui/components/ui/input';
import { GlassCard } from '@repo/ui/GlassCard';
import {
  Camera,
  Edit2,
  Loader2,
  QrCode,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  UserPlus,
} from 'lucide-react';
import Image from 'next/image';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { logError } from '@/lib/errors/error-logger';
import {
  type AdminDepartmentOption,
  type AdminEmployeeRecord,
  type AdminSiteOption,
  deactivateEmployeeAdmin,
  getUsersAdminData,
  uploadEmployeePhoto,
  upsertEmployeeAdmin,
} from './actions';
import {
  AccountTypeSelectorBox,
  EmployeeAccessPermissionsSection,
  EmployeeSitePermissionsSection,
} from './EmployeeAccessPermissionsSection';

type Employee = AdminEmployeeRecord;

const LABEL_CLASS = 'mb-2 block font-medium text-[var(--text-body)] text-sm';
const INPUT_CLASS =
  'w-full rounded border border-[var(--border-default)] bg-[var(--bg-secondary)] px-3 py-2 text-[var(--text-heading)]';
const MONO_INPUT_CLASS =
  'w-full rounded border border-[var(--border-default)] bg-[var(--bg-secondary)] px-3 py-2 font-mono text-[var(--text-heading)]';
const TABLE_HEADER_CELL_CLASS =
  'px-4 py-3 font-medium text-[var(--text-muted)] text-xs uppercase tracking-wider';
const MAX_CLIENT_PHOTO_BYTES = 2 * 1024 * 1024;

async function uploadEmployeePhotoFile(
  file: File,
  coyNumber: string
): Promise<{ storagePath: string; previewUrl: string | null } | null> {
  if (file.size > MAX_CLIENT_PHOTO_BYTES) {
    toast.error('Image size must be less than 2 MB');
    return null;
  }
  const uploadForm = new FormData();
  uploadForm.set('photo', file);
  if (coyNumber.trim()) {
    uploadForm.set('coy_number', coyNumber.trim());
  }
  try {
    const res = await uploadEmployeePhoto(uploadForm);
    if (!res.success || !res.storagePath) {
      toast.error(res.error || 'Failed to upload employee photo');
      return null;
    }
    toast.success('Employee photo uploaded to secure storage');
    return { storagePath: res.storagePath, previewUrl: res.previewUrl ?? null };
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'Failed to upload employee photo');
    return null;
  }
}

const GENDER_OPTIONS: ReadonlyArray<{ readonly value: EmployeeGender; readonly label: string }> = [
  { value: 'male', label: 'Male' },
  { value: 'female', label: 'Female' },
  { value: 'other', label: 'Other' },
];

interface EmployeeFormPayload {
  record_type: EmployeeRecordType;
  email: string;
  names: string;
  surname: string;
  full_name: string;
  gender: EmployeeGender | '';
  birthday: string;
  id_number: string;
  job_title: string;
  area: string;
  medical_expiry: string;
  induction_expiry: string;
  coy_number: string;
  qr_code: string;
  photo_url: string;
  photo_storage_path: string | null;
  role: string;
  department_id: string | null;
  accessible_departments: string[];
  department_permissions: Record<string, DepartmentPermission>;
  site_permissions: Record<string, boolean>;
}

function formatDateShort(dateStr: string | null | undefined): string {
  if (!dateStr) return '—';
  const parsed = new Date(dateStr);
  if (Number.isNaN(parsed.getTime())) return '—';
  return parsed.toISOString().split('T')[0] ?? '—';
}

function formatGenderLabel(gender: EmployeeGender | null | undefined): string | null {
  if (gender === 'male') return 'Male';
  if (gender === 'female') return 'Female';
  if (gender === 'other') return 'Other';
  return null;
}

function buildInitialPermissions(employee: Employee | null): Record<string, DepartmentPermission> {
  const result: Record<string, DepartmentPermission> = {
    ...(employee?.department_permissions ?? {}),
  };
  for (const deptId of employee?.accessible_departments ?? []) {
    if (!deptId) continue;
    if (!(deptId in result)) {
      result[deptId] = { read: true, write: true };
    }
  }
  return result;
}

function filterEmployeesForSearch(employees: readonly Employee[], searchTerm: string): Employee[] {
  const query = searchTerm.trim().toLowerCase();
  return employees.filter((emp) => {
    if (!query) return true;
    return (
      emp.full_name.toLowerCase().includes(query) ||
      (emp.employee_code?.toLowerCase().includes(query) ?? false) ||
      (emp.national_id?.toLowerCase().includes(query) ?? false) ||
      (emp.job_title?.toLowerCase().includes(query) ?? false) ||
      (emp.qr_code_data?.toLowerCase().includes(query) ?? false)
    );
  });
}

function buildEmployeeMetaLine(emp: Employee): string {
  const genderLabel = formatGenderLabel(emp.gender);
  const birthday = emp.date_of_birth ? formatDateShort(emp.date_of_birth) : null;
  return [
    emp.first_name || '—',
    emp.last_name || '',
    genderLabel ? `· ${genderLabel}` : '',
    birthday && birthday !== '—' ? `· Born ${birthday}` : '',
  ]
    .filter(Boolean)
    .join(' ');
}

function useUsersAdminData() {
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [departments, setDepartments] = useState<AdminDepartmentOption[]>([]);
  const [sites, setSites] = useState<AdminSiteOption[]>([]);
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async () => {
    try {
      const data = await getUsersAdminData();
      setEmployees(data.employees);
      setDepartments(data.departments);
      setSites(data.sites ?? []);
    } catch (err) {
      const error = err instanceof Error ? err : new Error('Failed to load employee records');
      logError(error, { context: 'users_tab_load_data' });
      toast.error(error.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { employees, departments, sites, loading, reload };
}

function useEmployeeUpsertForm(reload: () => Promise<void>) {
  const [editingEmployee, setEditingEmployee] = useState<Employee | null>(null);
  const [showEditDialog, setShowEditDialog] = useState(false);

  const openEdit = (employee: Employee) => {
    setEditingEmployee(employee);
    setShowEditDialog(true);
  };

  const openCreate = () => {
    setEditingEmployee(null);
    setShowEditDialog(true);
  };

  const closeDialog = () => {
    setShowEditDialog(false);
    setEditingEmployee(null);
  };

  const submitForm = async (formData: EmployeeFormPayload) => {
    const result = await upsertEmployeeAdmin({ id: editingEmployee?.id ?? null, ...formData });
    if (!result.success) {
      const message = result.error || 'Failed to save employee';
      logError(new Error(message), {
        context: editingEmployee ? 'users_tab_update_employee' : 'users_tab_add_employee',
      });
      toast.error(message);
      return;
    }
    toast.success(editingEmployee ? 'Employee updated' : 'Employee added');
    closeDialog();
    await reload();
  };

  return {
    editingEmployee,
    showEditDialog,
    setShowEditDialog,
    openEdit,
    openCreate,
    closeDialog,
    submitForm,
  };
}

function useEmployeeDeactivation(reload: () => Promise<void>) {
  const [pendingDeactivate, setPendingDeactivate] = useState<Employee | null>(null);
  const [isDeactivating, setIsDeactivating] = useState(false);

  const confirmDeactivate = async () => {
    if (!pendingDeactivate) return;
    setIsDeactivating(true);
    try {
      const result = await deactivateEmployeeAdmin(pendingDeactivate.id);
      if (!result.success) {
        const message = result.error || 'Failed to deactivate employee';
        logError(new Error(message), { context: 'users_tab_deactivate_employee' });
        toast.error(message);
        return;
      }
      toast.success(`Deactivated ${pendingDeactivate.full_name}`);
      setPendingDeactivate(null);
      await reload();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to deactivate employee';
      logError(new Error(message), { context: 'users_tab_deactivate_employee' });
      toast.error(message);
    } finally {
      setIsDeactivating(false);
    }
  };

  return { pendingDeactivate, setPendingDeactivate, isDeactivating, confirmDeactivate };
}

function EmployeeAvatar(options: {
  readonly photoUrl: string | null;
  readonly fullName: string;
  readonly qrCode: string;
}) {
  return (
    <div className="relative flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full border border-accent-gold/40 bg-[var(--bg-secondary)]">
      {options.photoUrl ? (
        <Image
          src={options.photoUrl}
          alt={options.fullName}
          fill
          sizes="36px"
          className="object-cover"
          unoptimized
        />
      ) : (
        <EmployeeQrAvatar qrCode={options.qrCode} />
      )}
    </div>
  );
}

function EmployeeIdentityCell({ employee }: { readonly employee: Employee }) {
  const recordTypeLabel = employee.record_type === 'user' ? 'User' : 'Employee';
  return (
    <td className="px-4 py-3.5">
      <div className="flex items-center gap-3">
        <EmployeeAvatar
          photoUrl={employee.photo_url}
          fullName={employee.full_name}
          qrCode={employee.qr_code_data || ''}
        />
        <div>
          <div className="flex items-center gap-2">
            <span className="font-medium text-[var(--text-heading)] text-sm">
              {employee.full_name}
            </span>
            <span className="rounded bg-[var(--bg-secondary)] px-1.5 py-0.5 font-medium text-[10px] text-[var(--text-muted)]">
              {recordTypeLabel}
            </span>
          </div>
          <div className="text-[var(--text-muted)] text-xs">{buildEmployeeMetaLine(employee)}</div>
        </div>
      </div>
    </td>
  );
}

function UserRow(options: {
  readonly employee: Employee;
  readonly deptMap: ReadonlyMap<string, string>;
  readonly onEdit: (employee: Employee) => void;
  readonly onDeactivate: (employee: Employee) => void;
}) {
  const { employee, deptMap, onEdit, onDeactivate } = options;
  const primaryArea = employee.areas?.[0] || '—';
  const primaryDept = employee.department_id
    ? (deptMap.get(employee.department_id) ?? employee.departments?.display_name ?? 'Unassigned')
    : (employee.departments?.display_name ?? 'Unassigned');
  return (
    <tr className="transition-colors hover:bg-[var(--bg-tertiary)]">
      <EmployeeIdentityCell employee={employee} />
      <td className="px-4 py-3.5">
        <div className="font-mono text-[var(--text-heading)] text-xs">
          {employee.employee_code || '—'}
        </div>
        <div className="font-mono text-[var(--text-muted)] text-xs">
          ID: {employee.national_id || '—'}
        </div>
      </td>
      <td className="px-4 py-3.5">
        <div className="text-[var(--text-heading)] text-sm">{employee.job_title || '—'}</div>
      </td>
      <td className="px-4 py-3.5">
        <div className="text-[var(--text-heading)] text-sm">{primaryArea}</div>
      </td>
      <td className="px-4 py-3.5">
        <div className="text-[var(--text-heading)] text-sm">{primaryDept}</div>
      </td>
      <td className="px-4 py-3.5">
        <div className="text-[var(--text-heading)] text-xs">
          {formatDateShort(employee.medical_expiry_date)}
        </div>
      </td>
      <td className="px-4 py-3.5">
        <div className="text-[var(--text-muted)] text-xs">
          {formatDateShort(employee.induction_expiry_date)}
        </div>
      </td>
      <td className="px-4 py-3.5 text-right">
        <div className="flex justify-end gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => onEdit(employee)}
            aria-label={`Edit ${employee.full_name}`}
          >
            <Edit2 className="h-4 w-4" aria-hidden="true" />
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => onDeactivate(employee)}
            className="text-accent-red hover:text-accent-red/80"
            aria-label={`Deactivate ${employee.full_name}`}
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
      </td>
    </tr>
  );
}

function UsersTable(options: {
  readonly loading: boolean;
  readonly employees: readonly Employee[];
  readonly deptMap: ReadonlyMap<string, string>;
  readonly onEdit: (employee: Employee) => void;
  readonly onDeactivate: (employee: Employee) => void;
}) {
  const { loading, employees, deptMap, onEdit, onDeactivate } = options;
  return (
    <GlassCard className="gold-steel-border overflow-hidden p-0">
      <div className="overflow-x-auto">
        <table className="w-full text-left">
          <thead>
            <tr className="border-[var(--border-default)] border-b">
              <th scope="col" className={TABLE_HEADER_CELL_CLASS}>
                Employee
              </th>
              <th scope="col" className={TABLE_HEADER_CELL_CLASS}>
                Coy / ID Number
              </th>
              <th scope="col" className={TABLE_HEADER_CELL_CLASS}>
                Job Title
              </th>
              <th scope="col" className={TABLE_HEADER_CELL_CLASS}>
                Area
              </th>
              <th scope="col" className={TABLE_HEADER_CELL_CLASS}>
                Department & Access
              </th>
              <th scope="col" className={TABLE_HEADER_CELL_CLASS}>
                Medical
              </th>
              <th scope="col" className={TABLE_HEADER_CELL_CLASS}>
                Induction
              </th>
              <th scope="col" className={`${TABLE_HEADER_CELL_CLASS} text-right`}>
                Actions
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border-default)]">
            {loading ? (
              <tr>
                <td colSpan={8} className="px-6 py-12 text-center text-[var(--text-muted)]">
                  Loading...
                </td>
              </tr>
            ) : employees.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-6 py-12 text-center text-[var(--text-muted)]">
                  No employees found.
                </td>
              </tr>
            ) : (
              employees.map((employee) => (
                <UserRow
                  key={employee.id}
                  employee={employee}
                  deptMap={deptMap}
                  onEdit={onEdit}
                  onDeactivate={onDeactivate}
                />
              ))
            )}
          </tbody>
        </table>
      </div>
    </GlassCard>
  );
}

function UsersToolbar(options: {
  readonly searchTerm: string;
  readonly onSearchChange: (value: string) => void;
  readonly onAdd: () => void;
}) {
  return (
    <div className="flex items-center justify-between gap-4">
      <div className="relative flex-1">
        <Search className="pointer-events-none absolute top-1/2 left-3 z-10 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
        <Input
          placeholder="Search employees by name, Coy No, ID, job title, or QR..."
          value={options.searchTerm}
          onChange={(e) => options.onSearchChange(e.target.value)}
          className="gold-steel-border gold-steel-border-slim w-full border-[var(--border-default)] bg-[var(--bg-secondary)] pl-10"
        />
      </div>
      <Button
        className="gold-steel-border gold-steel-border-slim shrink-0 bg-[var(--accent-emerald)] text-[var(--bg-void)] hover:bg-[var(--accent-green)]"
        onClick={options.onAdd}
      >
        <UserPlus className="mr-2 h-4 w-4" />
        Add Employee
      </Button>
    </div>
  );
}

function EmployeeEditDialog(options: {
  readonly open: boolean;
  readonly employee: Employee | null;
  readonly departments: readonly AdminDepartmentOption[];
  readonly sites: readonly AdminSiteOption[];
  readonly onSubmit: (payload: EmployeeFormPayload) => void;
  readonly onClose: () => void;
  readonly onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={options.open} onOpenChange={options.onOpenChange}>
      <DialogContent
        aria-describedby={undefined}
        className="max-h-[90vh] max-w-2xl overflow-y-auto border-[var(--border-default)] bg-[var(--bg-primary)]"
      >
        <DialogHeader>
          <DialogTitle>{options.employee ? 'Edit Employee' : 'Add Employee'}</DialogTitle>
        </DialogHeader>
        <EditEmployeeForm
          employee={options.employee}
          departments={options.departments}
          sites={options.sites}
          onSubmit={options.onSubmit}
          onCancel={options.onClose}
        />
      </DialogContent>
    </Dialog>
  );
}

function DeactivateEmployeeDialog(options: {
  readonly employee: Employee | null;
  readonly isDeactivating: boolean;
  readonly onClose: () => void;
  readonly onConfirm: () => void;
  readonly onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={Boolean(options.employee)} onOpenChange={options.onOpenChange}>
      <DialogContent className="max-w-md border-[var(--border-default)] bg-[var(--bg-primary)]">
        <DialogHeader>
          <DialogTitle>Deactivate Employee</DialogTitle>
          <DialogDescription>
            Are you sure you want to deactivate &ldquo;{options.employee?.full_name}&rdquo;? This
            revokes active portal sessions, marks HR personnel status inactive, and disables issued
            access badges.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            disabled={options.isDeactivating}
            onClick={options.onClose}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="destructive"
            disabled={options.isDeactivating}
            onClick={options.onConfirm}
          >
            {options.isDeactivating ? 'Deactivating...' : 'Confirm Deactivate'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function UsersTab() {
  const { employees, departments, sites, loading, reload } = useUsersAdminData();
  const upsert = useEmployeeUpsertForm(reload);
  const deactivation = useEmployeeDeactivation(reload);
  const [searchTerm, setSearchTerm] = useState('');
  const filteredEmployees = useMemo(
    () => filterEmployeesForSearch(employees, searchTerm),
    [employees, searchTerm]
  );
  const deptMap = useMemo(
    () => new Map(departments.map((dept) => [dept.id, dept.display_name])),
    [departments]
  );

  return (
    <div className="space-y-6">
      <UsersToolbar
        searchTerm={searchTerm}
        onSearchChange={setSearchTerm}
        onAdd={upsert.openCreate}
      />
      <UsersTable
        loading={loading}
        employees={filteredEmployees}
        deptMap={deptMap}
        onEdit={upsert.openEdit}
        onDeactivate={deactivation.setPendingDeactivate}
      />
      <EmployeeEditDialog
        open={upsert.showEditDialog}
        employee={upsert.editingEmployee}
        departments={departments}
        sites={sites}
        onSubmit={upsert.submitForm}
        onClose={upsert.closeDialog}
        onOpenChange={upsert.setShowEditDialog}
      />
      <DeactivateEmployeeDialog
        employee={deactivation.pendingDeactivate}
        isDeactivating={deactivation.isDeactivating}
        onClose={() => deactivation.setPendingDeactivate(null)}
        onConfirm={deactivation.confirmDeactivate}
        onOpenChange={(open) => !open && deactivation.setPendingDeactivate(null)}
      />
    </div>
  );
}

function EmployeeQrAvatar({ qrCode }: { qrCode: string }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [hasRendered, setHasRendered] = useState(false);

  useEffect(() => {
    if (!qrCode || !containerRef.current || typeof window === 'undefined') return;
    let cancelled = false;
    async function mount() {
      try {
        const mod = await import('qr-code-styling');
        if (cancelled || !containerRef.current) return;
        const Ctor = mod.default;
        const instance = new Ctor({
          type: 'svg',
          width: 28,
          height: 28,
          margin: 2,
          data: qrCode,
          dotsOptions: { color: 'oklch(0.21 0.006 285.88)', type: 'rounded' },
          cornersSquareOptions: { color: 'oklch(0.55 0.14 66)', type: 'extra-rounded' },
          cornersDotOptions: { color: 'oklch(0.55 0.14 66)', type: 'dot' },
          backgroundOptions: { color: 'oklch(1 0 0)' },
        });
        containerRef.current.replaceChildren();
        instance.append(containerRef.current);
        if (!cancelled) setHasRendered(true);
      } catch {
        if (!cancelled) setHasRendered(false);
      }
    }
    void mount();
    return () => {
      cancelled = true;
    };
  }, [qrCode]);

  return (
    <div className="flex h-7 w-7 items-center justify-center">
      <div ref={containerRef} className={hasRendered ? 'block' : 'hidden'} />
      {!hasRendered && <QrCode className="h-4 w-4 text-[var(--text-muted)]" aria-hidden="true" />}
    </div>
  );
}

function EditEmployeeForm({
  employee,
  departments,
  sites,
  onSubmit,
  onCancel,
}: {
  employee: Employee | null;
  departments: readonly AdminDepartmentOption[];
  sites: readonly AdminSiteOption[];
  onSubmit: (_data: EmployeeFormPayload) => void;
  onCancel: () => void;
}) {
  const initialFirstParts = (employee?.full_name || '').trim().split(/\s+/);
  const defaultNames = employee?.first_name ?? initialFirstParts[0] ?? '';
  const defaultSurname = employee?.last_name ?? initialFirstParts.slice(1).join(' ') ?? '';
  const defaultRecordType: EmployeeRecordType =
    employee?.record_type ??
    (employee?.auth_id || (employee?.accessible_departments?.length ?? 0) > 0
      ? 'user'
      : 'employee');

  const [recordType, setRecordType] = useState<EmployeeRecordType>(defaultRecordType);
  const [email, setEmail] = useState(employee?.email ?? '');
  const [names, setNames] = useState(defaultNames);
  const [surname, setSurname] = useState(defaultSurname);
  const [fullName, setFullName] = useState(employee?.full_name || '');
  const [gender, setGender] = useState<EmployeeGender | ''>(employee?.gender ?? '');
  const [birthday, setBirthday] = useState<string>(
    employee?.date_of_birth ? (employee.date_of_birth.split('T')[0] ?? '') : ''
  );
  const [idNumber, setIdNumber] = useState(employee?.national_id || '');
  const [jobTitle, setJobTitle] = useState(employee?.job_title || '');
  const [area, setArea] = useState(employee?.areas?.[0] || '');
  const [medicalExpiry, setMedicalExpiry] = useState<string>(
    employee?.medical_expiry_date ? (employee.medical_expiry_date.split('T')[0] ?? '') : ''
  );
  const [inductionExpiry, setInductionExpiry] = useState<string>(
    employee?.induction_expiry_date ? (employee.induction_expiry_date.split('T')[0] ?? '') : ''
  );
  const [coyNumber, setCoyNumber] = useState(employee?.employee_code || '');
  const [qrCode, setQrCode] = useState(employee?.qr_code_data || '');
  const [photoUrl, setPhotoUrl] = useState(employee?.photo_url || '');
  const [photoStoragePath, setPhotoStoragePath] = useState<string | null>(
    employee?.photo_storage_path ?? null
  );
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);
  const [role, setRole] = useState(employee?.role || 'operator');
  const [departmentId, setDepartmentId] = useState(employee?.department_id || '');
  const [accessibleDepts, setAccessibleDepts] = useState<string[]>(
    employee?.accessible_departments || []
  );
  const [departmentPermissions, setDepartmentPermissions] = useState<
    Record<string, DepartmentPermission>
  >(() => buildInitialPermissions(employee));
  const [sitePermissions, setSitePermissions] = useState<Record<string, boolean>>(
    () => employee?.site_permissions ?? {}
  );

  const toggleSitePermission = (siteId: string) => {
    setSitePermissions((prev) => ({ ...prev, [siteId]: !prev[siteId] }));
  };

  const handleApplyBulkSitePermissions = (grantAll: boolean) => {
    setSitePermissions(Object.fromEntries(sites.map((site) => [site.id, grantAll])));
  };

  const availableAreas = useMemo(() => {
    const namesSet = new Set<string>();
    for (const site of sites) {
      if (site.name.trim()) namesSet.add(site.name.trim());
    }
    for (const dept of departments) {
      if (dept.display_name.trim()) namesSet.add(dept.display_name.trim());
    }
    if (area.trim()) {
      namesSet.add(area.trim());
    }
    return Array.from(namesSet).sort((a, b) => a.localeCompare(b));
  }, [area, departments, sites]);

  const requiresInviteEmail = recordType === 'user' && !employee?.auth_id;

  const handleNamesChange = (nextNames: string) => {
    setNames(nextNames);
    setFullName(`${nextNames} ${surname}`.trim());
  };

  const handleSurnameChange = (nextSurname: string) => {
    setSurname(nextSurname);
    setFullName(`${names} ${nextSurname}`.trim());
  };

  const handleFullNameChange = (nextFullName: string) => {
    setFullName(nextFullName);
    const parts = nextFullName.trim().split(/\s+/);
    setNames(parts[0] || '');
    setSurname(parts.slice(1).join(' ') || '');
  };

  const handleGenerateQR = () => {
    const suffix = Date.now().toString(36).slice(-6).toUpperCase();
    const prefix = (coyNumber || names || 'EMP')
      .replace(/[^a-zA-Z0-9]/g, '')
      .substring(0, 6)
      .toUpperCase();
    setQrCode(`QR-${prefix}-${suffix}`);
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsUploadingPhoto(true);
    try {
      const uploaded = await uploadEmployeePhotoFile(file, coyNumber);
      if (!uploaded) return;
      setPhotoStoragePath(uploaded.storagePath);
      setPhotoUrl(uploaded.previewUrl || uploaded.storagePath);
    } finally {
      setIsUploadingPhoto(false);
    }
  };

  const toggleAccessibleDept = (deptId: string) => {
    const isSelected = accessibleDepts.includes(deptId);
    if (isSelected) {
      setAccessibleDepts((prev) => prev.filter((id) => id !== deptId));
      setDepartmentPermissions((prev) => {
        const nextPermissions = { ...prev };
        delete nextPermissions[deptId];
        return nextPermissions;
      });
      return;
    }

    setAccessibleDepts((prev) => [...prev, deptId]);
    setDepartmentPermissions((prev) => ({
      ...prev,
      [deptId]: prev[deptId] ?? { read: true, write: true },
    }));
  };

  const handleUpdatePermission = (options: {
    readonly departmentId: string;
    readonly mode: 'read' | 'write';
  }) => {
    const { departmentId: targetDeptId, mode } = options;
    const current = departmentPermissions[targetDeptId] ?? { read: false, write: false };

    if (mode === 'read') {
      if (current.read) {
        setAccessibleDepts((prev) => prev.filter((id) => id !== targetDeptId));
        setDepartmentPermissions((prev) => {
          const nextPermissions = { ...prev };
          delete nextPermissions[targetDeptId];
          return nextPermissions;
        });
        return;
      }
      if (!accessibleDepts.includes(targetDeptId)) {
        setAccessibleDepts((prev) => [...prev, targetDeptId]);
      }
      setDepartmentPermissions((prev) => ({
        ...prev,
        [targetDeptId]: { read: true, write: current.write },
      }));
      return;
    }

    const nextWrite = !current.write;
    if (!accessibleDepts.includes(targetDeptId)) {
      setAccessibleDepts((prev) => [...prev, targetDeptId]);
    }
    setDepartmentPermissions((prev) => ({
      ...prev,
      [targetDeptId]: { read: true, write: nextWrite },
    }));
  };

  const handleApplyBulkWrite = (canWrite: boolean) => {
    setDepartmentPermissions((prev) => {
      const nextPermissions: Record<string, DepartmentPermission> = { ...prev };
      for (const deptId of accessibleDepts) {
        nextPermissions[deptId] = { read: true, write: canWrite };
      }
      return nextPermissions;
    });
  };

  const handleSubmit = (e: React.SyntheticEvent) => {
    e.preventDefault();
    if (requiresInviteEmail && !email.trim()) {
      toast.error('Email address is required to invite a portal login user');
      return;
    }
    const combinedFullName = fullName.trim() || `${names.trim()} ${surname.trim()}`.trim();
    onSubmit({
      record_type: recordType,
      email: email.trim(),
      names,
      surname,
      full_name: combinedFullName,
      gender,
      birthday,
      id_number: idNumber,
      job_title: jobTitle,
      area,
      medical_expiry: medicalExpiry,
      induction_expiry: inductionExpiry,
      coy_number: coyNumber,
      qr_code: qrCode,
      photo_url: photoUrl,
      photo_storage_path: photoStoragePath,
      role,
      department_id: departmentId || null,
      accessible_departments: accessibleDepts,
      department_permissions: departmentPermissions,
      site_permissions: sitePermissions,
    });
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <AccountTypeSelectorBox recordType={recordType} onChange={setRecordType} />

      {recordType === 'user' && (
        <div>
          <label htmlFor="email" className={LABEL_CLASS}>
            Email Address {requiresInviteEmail && <span className="text-accent-red">*</span>}
          </label>
          <input
            id="email"
            type="email"
            required={requiresInviteEmail}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={INPUT_CLASS}
            placeholder="operator@plantcor.co.za"
          />
          {requiresInviteEmail && (
            <p className="mt-1 text-[var(--text-muted)] text-xs">
              Sends a Supabase Auth invitation so this user receives their own login identity.
            </p>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="names" className={LABEL_CLASS}>
            Names
          </label>
          <input
            id="names"
            type="text"
            value={names}
            onChange={(e) => handleNamesChange(e.target.value)}
            className={INPUT_CLASS}
            placeholder="Enter first name(s)"
          />
        </div>

        <div>
          <label htmlFor="surname" className={LABEL_CLASS}>
            Surname
          </label>
          <input
            id="surname"
            type="text"
            value={surname}
            onChange={(e) => handleSurnameChange(e.target.value)}
            className={INPUT_CLASS}
            placeholder="Enter surname"
          />
        </div>
      </div>

      <div>
        <label htmlFor="fullName" className={LABEL_CLASS}>
          Full Name
        </label>
        <input
          id="fullName"
          type="text"
          value={fullName}
          onChange={(e) => handleFullNameChange(e.target.value)}
          className={INPUT_CLASS}
          placeholder="Enter full name"
        />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <span className={LABEL_CLASS}>Gender</span>
          <div role="radiogroup" aria-label="Gender" className="grid grid-cols-3 gap-2">
            {GENDER_OPTIONS.map((option) => {
              const isSelected = gender === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  data-testid={`gender-${option.value}`}
                  onClick={() => setGender(isSelected ? '' : option.value)}
                  className={`rounded border px-2.5 py-2 font-medium text-sm transition-colors ${
                    isSelected
                      ? 'border-[var(--accent-emerald)] bg-[var(--accent-emerald)] text-[var(--bg-void)]'
                      : 'border-[var(--border-default)] bg-[var(--bg-secondary)] text-[var(--text-heading)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <label htmlFor="birthday" className={LABEL_CLASS}>
            Birthday
          </label>
          <input
            id="birthday"
            type="date"
            value={birthday}
            onChange={(e) => setBirthday(e.target.value)}
            className={INPUT_CLASS}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="idNumber" className={LABEL_CLASS}>
            Id Number
          </label>
          <input
            id="idNumber"
            type="text"
            value={idNumber}
            onChange={(e) => setIdNumber(e.target.value)}
            className={MONO_INPUT_CLASS}
            placeholder="Enter ID / passport number"
          />
        </div>

        <div>
          <label htmlFor="coyNumber" className={LABEL_CLASS}>
            Coy Number
          </label>
          <input
            id="coyNumber"
            type="text"
            value={coyNumber}
            onChange={(e) => setCoyNumber(e.target.value)}
            className={MONO_INPUT_CLASS}
            placeholder="e.g. COY-1042 / EMP-1042"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="jobTitle" className={LABEL_CLASS}>
            Job Title
          </label>
          <input
            id="jobTitle"
            type="text"
            value={jobTitle}
            onChange={(e) => setJobTitle(e.target.value)}
            className={INPUT_CLASS}
            placeholder="e.g. Excavator Operator"
          />
        </div>

        <div>
          <label htmlFor="area" className={LABEL_CLASS}>
            Area
          </label>
          <select
            id="area"
            value={area}
            onChange={(e) => setArea(e.target.value)}
            className={INPUT_CLASS}
          >
            <option value="">Select area</option>
            {availableAreas.map((areaName) => (
              <option key={areaName} value={areaName}>
                {areaName}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="medicalExpiry" className={LABEL_CLASS}>
            Medical Expiry
          </label>
          <input
            id="medicalExpiry"
            type="date"
            value={medicalExpiry}
            onChange={(e) => setMedicalExpiry(e.target.value)}
            className={INPUT_CLASS}
          />
        </div>

        <div>
          <label htmlFor="inductionExpiry" className={LABEL_CLASS}>
            Induction Expiry
          </label>
          <input
            id="inductionExpiry"
            type="date"
            value={inductionExpiry}
            onChange={(e) => setInductionExpiry(e.target.value)}
            className={INPUT_CLASS}
          />
        </div>
      </div>

      <div>
        <label htmlFor="qrCode" className={LABEL_CLASS}>
          QR Code
        </label>
        <div className="flex gap-2">
          <div className="relative flex-1">
            <QrCode className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              id="qrCode"
              type="text"
              value={qrCode}
              onChange={(e) => setQrCode(e.target.value)}
              className="w-full rounded border border-[var(--border-default)] bg-[var(--bg-secondary)] py-2 pr-3 pl-9 font-mono text-[var(--text-heading)]"
              placeholder="QR-EMP-..."
            />
          </div>
          <Button type="button" variant="outline" onClick={handleGenerateQR} className="shrink-0">
            <RefreshCw className="mr-1.5 h-4 w-4" />
            Generate
          </Button>
        </div>
      </div>

      <div>
        <label htmlFor="photo" className={LABEL_CLASS}>
          Photo
        </label>
        <div className="flex items-center gap-3">
          <div className="relative flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-[var(--border-default)] bg-[var(--bg-secondary)]">
            {photoUrl &&
            (photoUrl.startsWith('http://') ||
              photoUrl.startsWith('https://') ||
              photoUrl.startsWith('/')) ? (
              <Image
                src={photoUrl}
                alt="Employee photo preview"
                fill
                sizes="48px"
                className="object-cover"
                unoptimized
              />
            ) : (
              <Camera className="h-5 w-5 text-[var(--text-muted)]" />
            )}
          </div>
          <label className="inline-flex shrink-0 cursor-pointer items-center gap-2 rounded border border-[var(--border-default)] bg-[var(--bg-secondary)] px-3 py-2 font-medium text-[var(--text-heading)] text-sm transition-colors hover:bg-[var(--bg-tertiary)]">
            {isUploadingPhoto ? (
              <Loader2 className="h-4 w-4 animate-spin text-[var(--accent-blue)]" />
            ) : (
              <Upload className="h-4 w-4 text-[var(--accent-blue)]" />
            )}
            <span>{isUploadingPhoto ? 'Uploading...' : 'Upload Photo'}</span>
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              disabled={isUploadingPhoto}
              onChange={(event) => void handlePhotoUpload(event)}
              className="hidden"
            />
          </label>
          <input
            id="photo"
            type="text"
            value={photoUrl}
            onChange={(e) => {
              setPhotoUrl(e.target.value);
              setPhotoStoragePath(null);
            }}
            className="flex-1 rounded border border-[var(--border-default)] bg-[var(--bg-secondary)] px-3 py-2 text-[var(--text-heading)] text-sm"
            placeholder="Or paste photo URL..."
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="role" className={LABEL_CLASS}>
            Role
          </label>
          <select
            id="role"
            value={role}
            onChange={(e) => setRole(e.target.value)}
            className={INPUT_CLASS}
          >
            <option value="operator">Operator</option>
            <option value="supervisor">Supervisor</option>
            <option value="control_room_operator">Control Room Operator</option>
            <option value="access_control">Access Control</option>
            <option value="maintenance">Maintenance</option>
            <option value="viewer">Viewer</option>
            <option value="manager">Manager</option>
            <option value="admin">Admin</option>
          </select>
        </div>

        <div>
          <label htmlFor="department" className={LABEL_CLASS}>
            Primary Department
          </label>
          <select
            id="department"
            value={departmentId}
            onChange={(e) => setDepartmentId(e.target.value)}
            className={INPUT_CLASS}
          >
            <option value="">Select department</option>
            {departments.map((dept) => (
              <option key={dept.id} value={dept.id}>
                {dept.display_name}
              </option>
            ))}
          </select>
        </div>
      </div>

      <EmployeeAccessPermissionsSection
        recordType={recordType}
        departments={departments}
        accessibleDepartments={accessibleDepts}
        departmentPermissions={departmentPermissions}
        onRecordTypeChange={setRecordType}
        onToggleDepartment={toggleAccessibleDept}
        onUpdatePermission={handleUpdatePermission}
        onApplyBulkWrite={handleApplyBulkWrite}
      />

      <EmployeeSitePermissionsSection
        sites={sites}
        sitePermissions={sitePermissions}
        onToggleSite={toggleSitePermission}
        onApplyBulk={handleApplyBulkSitePermissions}
      />

      <div className="flex justify-end gap-2 pt-4">
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button
          type="submit"
          disabled={isUploadingPhoto}
          className="bg-[var(--accent-emerald)] text-[var(--bg-void)] hover:bg-[var(--accent-green)]"
        >
          {employee ? 'Save Changes' : recordType === 'user' ? 'Add User' : 'Add Employee'}
        </Button>
      </div>
    </form>
  );
}
