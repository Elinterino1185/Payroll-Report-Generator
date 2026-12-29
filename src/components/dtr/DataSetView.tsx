import { useState } from 'react';
import {
  FileSpreadsheet,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  CivilStatus,
  CreditBalanceSnapshot,
  Department,
  EmployeeLeaveCreditsStatus,
  Gender,
  PayrollGroup,
  PersonnelCategory,
  ScheduleType,
  SchoolEmployee,
  WeekdayKey,
} from '../../types/dtr';
import { makeSchedule } from '../../data/schoolData';
import { resolvePersonnelCategory } from '../../utils/cscLeaveRules';
import {
  extractSurnameTab,
  FLEX_DEFAULTS,
  formatCreditValue,
  formatPHP,
  formatTime12h,
  resolvePayrollGroup,
  resolveScheduleType,
} from '../../utils/dtrEngine';

interface DataSetViewProps {
  employees: SchoolEmployee[];
  creditBalancesByEmpId?: Record<string, EmployeeLeaveCreditsStatus>;
  periodLabel?: string;
  defaultPeraAca: number;
  dataSetStartRow: number;
  dataSetEndRow: number | null;
  onChangeRowRange: (startRow: number, endRow: number | null) => void;
  onTriggerDataSetUpload: () => void;
  onUpsertEmployee: (emp: SchoolEmployee) => void;
  onDeleteEmployee: (id: string) => void;
  onClearRoster: () => void;
}

const WEEKDAYS: { key: WeekdayKey; label: string }[] = [
  { key: 'mon', label: 'Monday' },
  { key: 'tue', label: 'Tuesday' },
  { key: 'wed', label: 'Wednesday' },
  { key: 'thu', label: 'Thursday' },
  { key: 'fri', label: 'Friday' },
];

export function DataSetView({
  employees,
  creditBalancesByEmpId,
  periodLabel,
  defaultPeraAca,
  dataSetStartRow,
  dataSetEndRow,
  onChangeRowRange,
  onTriggerDataSetUpload,
  onUpsertEmployee,
  onDeleteEmployee,
  onClearRoster,
}: DataSetViewProps) {
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState<'all' | Department>('all');
  const [classFilter, setClassFilter] = useState<'all' | PersonnelCategory>('all');
  const [editing, setEditing] = useState<SchoolEmployee | null>(null);
  const [confirmClearRoster, setConfirmClearRoster] = useState(false);

  const hasLegacyNtp = employees.some((e) => e.department === 'NTP');

  const filtered = employees.filter((e) => {
    if (deptFilter !== 'all' && e.department !== deptFilter) return false;
    if (classFilter !== 'all' && resolvePersonnelCategory(e) !== classFilter) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      e.name.toLowerCase().includes(q) ||
      e.empNo.toLowerCase().includes(q) ||
      e.positionTitle.toLowerCase().includes(q) ||
      e.sheetTabName.toLowerCase().includes(q) ||
      e.department.toLowerCase().includes(q)
    );
  });

  const handleAddNew = () => {
    setEditing({
      id: `emp_${Date.now()}`,
      sheetTabName: 'NEW',
      name: '',
      empNo: '',
      positionTitle: 'Teacher I',
      department: 'JHS',
      payrollGroup: 'JHS',
      personnelCategory: 'teaching',
      status: 'P',
      basicMonthlySalary: 31705,
      peraAca: defaultPeraAca,
      dob: '',
      email: '',
      schedule: makeSchedule('07:00', '11:15', '12:15', '16:15'),
    });
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || !editing.name.trim()) return;
    onUpsertEmployee({
      ...editing,
      name: editing.name.trim().toUpperCase(),
      personnelCategory: editing.personnelCategory || resolvePersonnelCategory(editing),
      payrollGroup: resolvePayrollGroup(editing),
      sheetTabName: extractSurnameTab(editing.sheetTabName || editing.name),
    });
    setEditing(null);
  };

  const applyMondayToAll = () => {
    if (!editing) return;
    const m = editing.schedule.mon;
    setEditing({
      ...editing,
      schedule: {
        mon: { ...m },
        tue: { ...m },
        wed: { ...m },
        thu: { ...m },
        fri: { ...m },
      },
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
        <div className="min-w-0">
          <h2 className="text-2xl font-bold tracking-tight text-[var(--app-ink)]">
            DataSet Roster
          </h2>
          <p className="mt-1 text-sm text-[var(--app-ink-secondary)]">
            Reads employees from{' '}
            <span className="font-mono font-medium text-[var(--app-ink)]">
              DataSet!A{dataSetStartRow}:A{dataSetEndRow ?? ''}
            </span>{' '}
            (schedules in A–AD).{' '}
            <span className="font-medium text-[var(--app-ink)]">
              Classification (Teaching / Non-Teaching), Dept. (JHS / SHS), Sex, and Civil Status
            </span>{' '}
            trace personnel category, payroll group, and CSC leave eligibility.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-2.5 py-1.5 text-xs text-[var(--app-ink-secondary)]">
            <span>Rows</span>
            <input
              type="number"
              min={1}
              max={500}
              aria-label="Start row"
              value={dataSetStartRow}
              onChange={(e) => {
                const nextStart = Math.max(1, Number(e.target.value) || 5);
                onChangeRowRange(
                  nextStart,
                  dataSetEndRow !== null ? Math.max(nextStart, dataSetEndRow) : null
                );
              }}
              className="w-12 rounded-md border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-1.5 py-0.5 text-center font-mono text-xs text-[var(--app-ink)] tabular-nums focus:border-teal-600 focus:bg-[var(--app-surface)] focus:outline-none dark:focus:border-teal-400"
            />
            <span>to</span>
            <input
              type="number"
              min={dataSetStartRow}
              max={5000}
              aria-label="End row (leave blank for all rows)"
              placeholder="All"
              value={dataSetEndRow ?? ''}
              onChange={(e) => {
                const raw = e.target.value.trim();
                if (!raw) {
                  onChangeRowRange(dataSetStartRow, null);
                } else {
                  const n = Number(raw);
                  onChangeRowRange(
                    dataSetStartRow,
                    Number.isFinite(n) && n >= dataSetStartRow ? n : null
                  );
                }
              }}
              className="w-12 rounded-md border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-1.5 py-0.5 text-center font-mono text-xs text-[var(--app-ink)] tabular-nums placeholder:text-[var(--app-ink-muted)] focus:border-teal-600 focus:bg-[var(--app-surface)] focus:outline-none dark:focus:border-teal-400"
            />
          </div>
          <button
            type="button"
            onClick={onTriggerDataSetUpload}
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-teal-800 whitespace-nowrap"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            Import DataSet Excel
          </button>
          <button
            type="button"
            onClick={handleAddNew}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-3.5 py-2 text-xs font-medium text-[var(--app-ink-secondary)] transition-colors hover:bg-[var(--app-surface-muted)] hover:text-[var(--app-ink)] whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Employee
          </button>
          {!confirmClearRoster ? (
            <button
              type="button"
              disabled={employees.length === 0}
              onClick={() => setConfirmClearRoster(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-3.5 py-2 text-xs font-medium text-[var(--app-ink-secondary)] transition-colors hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700 dark:hover:border-rose-500/40 dark:hover:bg-rose-950/40 dark:hover:text-rose-200 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear Roster
            </button>
          ) : (
            <div className="inline-flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  onClearRoster();
                  setConfirmClearRoster(false);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-rose-700 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-rose-800 whitespace-nowrap"
              >
                Confirm Clear ({employees.length})
              </button>
              <button
                type="button"
                onClick={() => setConfirmClearRoster(false)}
                className="rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-2.5 py-2 text-xs font-medium text-[var(--app-ink-secondary)] hover:bg-[var(--app-surface-muted)] whitespace-nowrap"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Filters + Table */}
      <div className="overflow-hidden rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--app-border)] px-5 py-3.5">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[var(--app-ink-muted)]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, Emp. No., position..."
              className="w-64 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface-muted)] py-1.5 pr-3 pl-8 text-xs text-[var(--app-ink)] placeholder:text-[var(--app-ink-muted)] focus:border-teal-600 focus:bg-[var(--app-surface)] focus:outline-none dark:focus:border-teal-400"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center rounded-lg bg-[var(--app-surface-muted)] p-0.5 border border-[var(--app-border)]">
              {([
                { id: 'all', label: 'All Staff' },
                { id: 'teaching', label: 'Teaching' },
                { id: 'non_teaching', label: 'Non-Teaching' },
              ] as const).map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setClassFilter(c.id)}
                  className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                    classFilter === c.id
                      ? 'bg-[var(--app-surface)] text-[var(--app-ink)] shadow-xs'
                      : 'text-[var(--app-ink-muted)] hover:text-[var(--app-ink)]'
                  }`}
                >
                  {c.label}
                </button>
              ))}
            </div>
            <div className="inline-flex items-center rounded-lg bg-[var(--app-surface-muted)] p-0.5 border border-[var(--app-border)]">
              {(hasLegacyNtp ? (['all', 'JHS', 'SHS', 'NTP'] as const) : (['all', 'JHS', 'SHS'] as const)).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDeptFilter(d)}
                  className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                    deptFilter === d
                      ? 'bg-[var(--app-surface)] text-[var(--app-ink)] shadow-xs'
                      : 'text-[var(--app-ink-muted)] hover:text-[var(--app-ink)]'
                  }`}
                >
                  {d === 'all' ? 'All Depts' : d}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[var(--app-border)] bg-[var(--app-surface-muted)] text-[11px] font-semibold text-[var(--app-ink-secondary)]">
                <th className="px-4 py-2.5">Name</th>
                <th className="px-3 py-2.5">Tab</th>
                <th className="px-3 py-2.5">Emp. No.</th>
                <th className="px-3 py-2.5">Position Title</th>
                <th className="px-3 py-2.5">Classification</th>
                <th className="px-3 py-2.5">Dept.</th>
                <th className="px-3 py-2.5 whitespace-nowrap">Form 7 Sheet</th>
                <th className="px-3 py-2.5 text-right">Monthly Salary</th>
                <th className="px-3 py-2.5 whitespace-nowrap">
                  Credits
                  {periodLabel ? (
                    <span className="ml-1 font-normal text-[10px] text-[var(--app-ink-muted)]">
                      ({periodLabel})
                    </span>
                  ) : null}
                </th>
                <th className="px-3 py-2.5">Mon Schedule</th>
                <th className="px-3 py-2.5">Fri Schedule</th>
                <th className="px-4 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--app-border)]/70">
              {filtered.map((emp) => (
                <tr key={emp.id} className="transition-colors hover:bg-teal-50/40 dark:hover:bg-teal-950/25">
                  <td className="px-4 py-2.5 font-medium text-[var(--app-ink)] whitespace-nowrap">
                    {emp.name}
                    {emp.email && (
                      <div className="text-[11px] font-normal text-[var(--app-ink-muted)]">
                        {emp.email}
                      </div>
                    )}
                  </td>
                  <td className="px-3 py-2.5 font-mono text-[var(--app-ink-secondary)] whitespace-nowrap">
                    {emp.sheetTabName}
                  </td>
                  <td className="px-3 py-2.5 font-mono text-[var(--app-ink-secondary)] whitespace-nowrap">
                    {emp.empNo || '—'}
                  </td>
                  <td className="px-3 py-2.5 text-[var(--app-ink-secondary)] whitespace-nowrap">
                    <div className="text-[var(--app-ink)]">{emp.positionTitle}</div>
                    {(emp.gender && emp.gender !== 'unspecified') ||
                    (emp.civilStatus && emp.civilStatus !== 'unspecified') ||
                    emp.isSoloParent ? (
                      <div className="text-[10px] text-[var(--app-ink-muted)]">
                        {[
                          emp.gender && emp.gender !== 'unspecified'
                            ? emp.gender === 'female'
                              ? 'Female'
                              : 'Male'
                            : '',
                          emp.civilStatus && emp.civilStatus !== 'unspecified'
                            ? emp.civilStatus.charAt(0).toUpperCase() + emp.civilStatus.slice(1)
                            : '',
                          emp.isSoloParent ? 'Solo Parent' : '',
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </div>
                    ) : null}
                  </td>
                  <td className="px-3 py-2.5 whitespace-nowrap">
                    <span
                      className={`inline-block rounded px-2 py-0.5 text-[11px] font-medium ${
                        resolvePersonnelCategory(emp) === 'non_teaching'
                          ? 'bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-200'
                          : 'bg-teal-50 text-teal-800 dark:bg-teal-950/50 dark:text-teal-200'
                      }`}
                    >
                      {resolvePersonnelCategory(emp) === 'non_teaching'
                        ? 'Non-Teaching'
                        : 'Teaching'}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 font-medium text-[var(--app-ink-secondary)] whitespace-nowrap">
                    {emp.department}
                  </td>
                  <td className="px-3 py-2.5 font-mono font-medium text-teal-800 dark:text-teal-300 whitespace-nowrap">
                    {resolvePayrollGroup(emp)}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono text-[var(--app-ink)] tabular-nums whitespace-nowrap">
                    {formatPHP(emp.basicMonthlySalary)}
                  </td>
                  <td className="px-3 py-2.5 font-mono text-[11px] text-[var(--app-ink-secondary)] tabular-nums whitespace-nowrap">
                    {(() => {
                      const lc = creditBalancesByEmpId?.[emp.id];
                      const formatItem = (
                        label: string,
                        snap: CreditBalanceSnapshot | undefined,
                        fallback: number | undefined,
                        accent?: boolean
                      ) => {
                        const value = snap ? snap.remaining : fallback;
                        const hasDed = Boolean(
                          snap && ((snap.priorDeducted || 0) > 0 || snap.deducted > 0)
                        );
                        const hasShortfall = Boolean(snap && snap.shortfall > 0);
                        const tip =
                          snap && hasDed
                            ? `${label}: Start ${formatCreditValue(snap.baseBeginning)} | Prior −${formatCreditValue(snap.priorDeducted)} | This mo −${formatCreditValue(snap.deducted)} | Bal ${formatCreditValue(snap.remaining)}${hasShortfall ? ` (Short ${formatCreditValue(snap.shortfall)})` : ''}`
                            : undefined;
                        return (
                          <span title={tip}>
                            {label}:{' '}
                            <strong
                              className={
                                hasShortfall
                                  ? 'text-rose-700 dark:text-rose-300'
                                  : accent
                                  ? 'text-teal-800 dark:text-teal-300'
                                  : 'text-[var(--app-ink)]'
                              }
                            >
                              {formatCreditValue(value)}
                            </strong>
                          </span>
                        );
                      };

                      if (resolvePersonnelCategory(emp) === 'non_teaching') {
                        return (
                          <span>
                            {formatItem('VL', lc?.vl, emp.vlCredits)}
                            {' · '}
                            {formatItem('SL', lc?.sl, emp.slCredits)}
                            {' · '}
                            {formatItem('SPL', lc?.spl, emp.splCredits ?? 3)}
                            {' · '}
                            {formatItem('WL', lc?.wellness, emp.wellnessCredits ?? 5)}
                            {emp.isSoloParent && (
                              <>
                                {' · '}
                                {formatItem(
                                  'SP',
                                  lc?.soloParent,
                                  emp.soloParentCredits ?? 7,
                                  true
                                )}
                              </>
                            )}
                          </span>
                        );
                      }
                      return (
                        <span>
                          {formatItem('VSC', lc?.vsc, emp.vscCredits)}
                          {' · '}
                          {formatItem('WL', lc?.wellness, emp.wellnessCredits ?? 5)}
                          {emp.isSoloParent && (
                            <>
                              {' · '}
                              {formatItem(
                                'SP',
                                lc?.soloParent,
                                emp.soloParentCredits ?? 7,
                                true
                              )}
                            </>
                          )}
                        </span>
                      );
                    })()}
                  </td>
                  <td className="px-3 py-2.5 font-mono text-[11px] text-[var(--app-ink-secondary)] whitespace-nowrap">
                    {resolveScheduleType(emp) === 'flextime' ? (
                      <span className="font-medium text-teal-800 dark:text-teal-300">
                        Flex {formatTime12h(emp.flexStart || FLEX_DEFAULTS.flexStart)}–{formatTime12h(emp.flexEnd || FLEX_DEFAULTS.flexEnd)}
                      </span>
                    ) : emp.schedule.mon.amIn || emp.schedule.mon.pmOut ? (
                      `${formatTime12h(emp.schedule.mon.amIn) || '—'}–${formatTime12h(emp.schedule.mon.pmOut) || '—'}`
                    ) : (
                      '—'
                    )}
                  </td>
                  <td className="px-3 py-2.5 font-mono text-[11px] text-[var(--app-ink-secondary)] whitespace-nowrap">
                    {resolveScheduleType(emp) === 'flextime' ? (
                      <span className="font-medium text-teal-800 dark:text-teal-300">
                        Out {formatTime12h(emp.flexOutStart || FLEX_DEFAULTS.flexOutStart)}–{formatTime12h(emp.flexOutEnd || FLEX_DEFAULTS.flexOutEnd)}
                      </span>
                    ) : emp.schedule.fri.amIn || emp.schedule.fri.pmOut ? (
                      `${formatTime12h(emp.schedule.fri.amIn) || '—'}–${formatTime12h(emp.schedule.fri.pmOut) || '—'}`
                    ) : (
                      '—'
                    )}
                  </td>
                  <td className="px-4 py-2.5 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setEditing(JSON.parse(JSON.stringify(emp)))}
                        className="rounded p-1.5 text-[var(--app-ink-muted)] hover:bg-[var(--app-surface-muted)] hover:text-teal-800 dark:hover:text-teal-300"
                        title="Edit employee & schedule"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteEmployee(emp.id)}
                        className="rounded p-1.5 text-[var(--app-ink-muted)] hover:bg-rose-50 hover:text-rose-700 dark:hover:bg-rose-950/45 dark:hover:text-rose-200"
                        title="Remove employee"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={12} className="px-4 py-12 text-center text-sm text-[var(--app-ink-muted)]">
                    {employees.length === 0 ? (
                      <div className="flex flex-col items-center">
                        <div className="text-sm font-semibold text-[var(--app-ink)]">
                          No employees in your roster yet
                        </div>
                        <p className="mt-1 text-xs text-[var(--app-ink-muted)]">
                          Import your DataSet Excel workbook or add an employee manually to populate Form 7 and MPWRS.
                        </p>
                        <button
                          type="button"
                          onClick={onTriggerDataSetUpload}
                          className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-teal-800 whitespace-nowrap"
                        >
                          <FileSpreadsheet className="h-3.5 w-3.5" />
                          Import DataSet Excel
                        </button>
                      </div>
                    ) : (
                      'No employees found matching your filter.'
                    )}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Edit Employee & Weekly Teaching Schedule Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[2px]">
          <form
            onSubmit={handleSave}
            className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-[var(--app-border)] px-6 py-4">
              <h3 className="text-base font-semibold text-[var(--app-ink)]">
                {employees.some((e) => e.id === editing.id)
                  ? 'Edit Employee & Teaching Schedule'
                  : 'Add New Employee'}
              </h3>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="rounded p-1 text-[var(--app-ink-muted)] hover:bg-[var(--app-surface-muted)] hover:text-[var(--app-ink)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-5 p-6">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-[var(--app-ink-secondary)]">
                    Full Name (LAST, FIRST M.)
                  </label>
                  <input
                    required
                    type="text"
                    value={editing.name}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        name: e.target.value,
                        sheetTabName: extractSurnameTab(e.target.value),
                      })
                    }
                    className="mt-1 w-full rounded-md border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-3 py-1.5 text-sm text-[var(--app-ink)] focus:border-teal-600 focus:bg-[var(--app-surface)] focus:outline-none dark:focus:border-teal-400"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--app-ink-secondary)]">
                    Worksheet Tab Name
                  </label>
                  <input
                    type="text"
                    value={editing.sheetTabName}
                    onChange={(e) =>
                      setEditing({ ...editing, sheetTabName: e.target.value })
                    }
                    className="mt-1 w-full rounded-md border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-3 py-1.5 font-mono text-sm text-[var(--app-ink)] focus:border-teal-600 focus:bg-[var(--app-surface)] focus:outline-none dark:focus:border-teal-400"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--app-ink-secondary)]">Emp. No.</label>
                  <input
                    type="text"
                    value={editing.empNo}
                    onChange={(e) => setEditing({ ...editing, empNo: e.target.value })}
                    className="mt-1 w-full rounded-md border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-3 py-1.5 font-mono text-sm text-[var(--app-ink)] focus:border-teal-600 focus:bg-[var(--app-surface)] focus:outline-none dark:focus:border-teal-400"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--app-ink-secondary)]">Position Title</label>
                  <input
                    type="text"
                    value={editing.positionTitle}
                    onChange={(e) =>
                      setEditing({ ...editing, positionTitle: e.target.value })
                    }
                    className="mt-1 w-full rounded-md border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-3 py-1.5 text-sm text-[var(--app-ink)] focus:border-teal-600 focus:bg-[var(--app-surface)] focus:outline-none dark:focus:border-teal-400"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--app-ink-secondary)]">Classification</label>
                  <select
                    value={resolvePersonnelCategory(editing)}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        personnelCategory: e.target.value as PersonnelCategory,
                      })
                    }
                    className="mt-1 w-full rounded-md border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-3 py-1.5 text-sm text-[var(--app-ink)] focus:border-teal-600 focus:bg-[var(--app-surface)] focus:outline-none dark:focus:border-teal-400"
                  >
                    <option value="teaching">Teaching (PVP / VSC)</option>
                    <option value="non_teaching">Non-Teaching (VL / SL / SPL)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--app-ink-secondary)]">Dept.</label>
                  <select
                    value={editing.department}
                    onChange={(e) => {
                      const nextDept = e.target.value as Department;
                      setEditing({
                        ...editing,
                        department: nextDept,
                        payrollGroup: resolvePayrollGroup({
                          name: editing.name,
                          positionTitle: editing.positionTitle,
                          department: nextDept,
                        }),
                      });
                    }}
                    className="mt-1 w-full rounded-md border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-3 py-1.5 text-sm text-[var(--app-ink)] focus:border-teal-600 focus:bg-[var(--app-surface)] focus:outline-none dark:focus:border-teal-400"
                  >
                    <option value="JHS">JHS</option>
                    <option value="SHS">SHS</option>
                    {editing.department === 'NTP' && <option value="NTP">NTP (Legacy)</option>}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--app-ink-secondary)]">
                    Form 7 / MPWRS Sheet
                  </label>
                  <select
                    value={resolvePayrollGroup(editing)}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        payrollGroup: e.target.value as PayrollGroup,
                      })
                    }
                    className="mt-1 w-full rounded-md border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-3 py-1.5 text-sm text-[var(--app-ink)] focus:border-teal-600 focus:bg-[var(--app-surface)] focus:outline-none dark:focus:border-teal-400"
                  >
                    <option value="JHS">JHS Payroll &amp; JHS-MPWRS</option>
                    <option value="SHS">SHS Payroll &amp; SHS-MPWRS</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--app-ink-secondary)]">
                    Basic Monthly Salary (₱)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={editing.basicMonthlySalary}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        basicMonthlySalary: Number(e.target.value),
                      })
                    }
                    className="mt-1 w-full rounded-md border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-3 py-1.5 font-mono text-sm text-[var(--app-ink)] tabular-nums focus:border-teal-600 focus:bg-[var(--app-surface)] focus:outline-none dark:focus:border-teal-400"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--app-ink-secondary)]">
                    PERA / ACA (₱)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={editing.peraAca}
                    onChange={(e) =>
                      setEditing({ ...editing, peraAca: Number(e.target.value) })
                    }
                    className="mt-1 w-full rounded-md border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-3 py-1.5 font-mono text-sm text-[var(--app-ink)] tabular-nums focus:border-teal-600 focus:bg-[var(--app-surface)] focus:outline-none dark:focus:border-teal-400"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--app-ink-secondary)]">DOB</label>
                  <input
                    type="text"
                    placeholder="MM/DD/YYYY"
                    value={editing.dob}
                    onChange={(e) => setEditing({ ...editing, dob: e.target.value })}
                    className="mt-1 w-full rounded-md border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-3 py-1.5 font-mono text-sm text-[var(--app-ink)] focus:border-teal-600 focus:bg-[var(--app-surface)] focus:outline-none dark:focus:border-teal-400"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--app-ink-secondary)]">Email Address</label>
                  <input
                    type="email"
                    value={editing.email}
                    onChange={(e) => setEditing({ ...editing, email: e.target.value })}
                    className="mt-1 w-full rounded-md border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-3 py-1.5 text-sm text-[var(--app-ink)] focus:border-teal-600 focus:bg-[var(--app-surface)] focus:outline-none dark:focus:border-teal-400"
                  />
                </div>
              </div>

              {/* CSC Leave Profile (Sex, Civil Status, Solo Parent & Credits) */}
              <div className="rounded-md border border-[var(--app-border)] bg-[var(--app-surface-muted)] p-4">
                <div className="text-xs font-semibold text-[var(--app-ink)]">
                  CSC Leave Profile
                </div>
                <div className="text-[11px] text-[var(--app-ink-muted)]">
                  Filters eligible Civil Service &amp; DepEd leave options on this employee&apos;s worksheet.
                </div>
                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label className="block text-[11px] font-medium text-[var(--app-ink-secondary)]">
                      Sex
                    </label>
                    <select
                      value={editing.gender || 'unspecified'}
                      onChange={(e) =>
                        setEditing({
                          ...editing,
                          gender: e.target.value as Gender,
                        })
                      }
                      className="mt-1 w-full rounded border border-[var(--app-border)] bg-[var(--app-surface)] px-2.5 py-1.5 text-xs text-[var(--app-ink)] focus:border-teal-600 focus:outline-none dark:focus:border-teal-400"
                    >
                      <option value="unspecified">Unspecified</option>
                      <option value="female">Female</option>
                      <option value="male">Male</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[var(--app-ink-secondary)]">
                      Civil Status
                    </label>
                    <select
                      value={editing.civilStatus || 'unspecified'}
                      onChange={(e) =>
                        setEditing({
                          ...editing,
                          civilStatus: e.target.value as CivilStatus,
                        })
                      }
                      className="mt-1 w-full rounded border border-[var(--app-border)] bg-[var(--app-surface)] px-2.5 py-1.5 text-xs text-[var(--app-ink)] focus:border-teal-600 focus:outline-none dark:focus:border-teal-400"
                    >
                      <option value="unspecified">Unspecified</option>
                      <option value="single">Single</option>
                      <option value="married">Married</option>
                      <option value="widowed">Widowed</option>
                      <option value="separated">Separated</option>
                    </select>
                  </div>
                  <div className="flex items-end pb-1">
                    <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[var(--app-ink-secondary)]">
                      <input
                        type="checkbox"
                        checked={Boolean(editing.isSoloParent)}
                        onChange={(e) =>
                          setEditing({
                            ...editing,
                            isSoloParent: e.target.checked,
                          })
                        }
                        className="h-3.5 w-3.5 rounded border-[var(--app-border)] accent-teal-700"
                      />
                      Solo Parent (RA 8972 / RA 11861)
                    </label>
                  </div>
                </div>

                {/* Leave / Service Credits (CSC Omnibus Rules on Leave) */}
                <div className="mt-3 border-t border-[var(--app-border)] pt-3 space-y-3">
                  <p className="text-[10px] text-[var(--app-ink-muted)]">
                    Base starting balances — automatically carry forward and deduct across months (VSC/VL/SL cumulative; WL, SPL, and Solo Parent reset Jan 1).
                  </p>
                  {resolvePersonnelCategory(editing) === 'teaching' ? (
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <div>
                        <label className="block text-[11px] font-medium text-[var(--app-ink-secondary)]">
                          Vacation Service Credits (VSC)
                        </label>
                        <input
                          type="number"
                          min={0}
                          step="0.25"
                          placeholder="e.g., 15"
                          value={editing.vscCredits ?? ''}
                          onChange={(e) => {
                            const raw = e.target.value.trim();
                            const n = Number(raw);
                            setEditing({
                              ...editing,
                              vscCredits:
                                raw !== '' && Number.isFinite(n) && n >= 0 ? n : undefined,
                            });
                          }}
                          className="mt-1 w-full rounded border border-[var(--app-border)] bg-[var(--app-surface)] px-2.5 py-1.5 font-mono text-xs text-[var(--app-ink)] tabular-nums focus:border-teal-600 focus:outline-none dark:focus:border-teal-400"
                        />
                        <p className="mt-1 text-[10px] text-[var(--app-ink-muted)]">
                          Deducted by Sick Leave With Pay (SL-WP).
                        </p>
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-[var(--app-ink-secondary)]">
                          Wellness Leave (WL)
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={5}
                          step="0.5"
                          placeholder="5 (default)"
                          value={editing.wellnessCredits ?? ''}
                          onChange={(e) => {
                            const raw = e.target.value.trim();
                            const n = Number(raw);
                            setEditing({
                              ...editing,
                              wellnessCredits:
                                raw !== '' && Number.isFinite(n) && n >= 0 ? n : undefined,
                            });
                          }}
                          className="mt-1 w-full rounded border border-[var(--app-border)] bg-[var(--app-surface)] px-2.5 py-1.5 font-mono text-xs text-[var(--app-ink)] tabular-nums focus:border-teal-600 focus:outline-none dark:focus:border-teal-400"
                        />
                        <p className="mt-1 text-[10px] text-[var(--app-ink-muted)]">
                          All personnel · 5d/yr max, non-cumulative (DO 002 s. 2026).
                        </p>
                      </div>
                      {editing.isSoloParent ? (
                        <div>
                          <label className="block text-[11px] font-medium text-[var(--app-ink-secondary)]">
                            Solo Parent Leave (SOLO)
                          </label>
                          <input
                            type="number"
                            min={0}
                            max={7}
                            step="0.5"
                            placeholder="7 (default)"
                            value={editing.soloParentCredits ?? ''}
                            onChange={(e) => {
                              const raw = e.target.value.trim();
                              const n = Number(raw);
                              setEditing({
                                ...editing,
                                soloParentCredits:
                                  raw !== '' && Number.isFinite(n) && n >= 0 ? n : undefined,
                              });
                            }}
                            className="mt-1 w-full rounded border border-[var(--app-border)] bg-[var(--app-surface)] px-2.5 py-1.5 font-mono text-xs text-[var(--app-ink)] tabular-nums focus:border-teal-600 focus:outline-none dark:focus:border-teal-400"
                          />
                          <p className="mt-1 text-[10px] text-[var(--app-ink-muted)]">
                            7 working days/yr, non-cumulative (RA 11861).
                          </p>
                        </div>
                      ) : (
                        <div className="flex items-end pb-1.5 text-[10px] text-[var(--app-ink-muted)]">
                          Teachers are not entitled to VL, FL, or SPL under CSC Rule XVI. Check Solo Parent above to enable Solo Parent Leave (7d/yr).
                        </div>
                      )}
                    </div>
                  ) : (
                    <>
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                        <div>
                          <label className="block text-[11px] font-medium text-[var(--app-ink-secondary)]">
                            Vacation Leave (VL) Credits
                          </label>
                          <input
                            type="number"
                            min={0}
                            step="0.25"
                            placeholder="e.g., 12.5"
                            value={editing.vlCredits ?? ''}
                            onChange={(e) => {
                              const raw = e.target.value.trim();
                              const n = Number(raw);
                              setEditing({
                                ...editing,
                                vlCredits:
                                  raw !== '' && Number.isFinite(n) && n >= 0 ? n : undefined,
                              });
                            }}
                            className="mt-1 w-full rounded border border-[var(--app-border)] bg-[var(--app-surface)] px-2.5 py-1.5 font-mono text-xs text-[var(--app-ink)] tabular-nums focus:border-teal-600 focus:outline-none dark:focus:border-teal-400"
                          />
                          <p className="mt-1 text-[10px] text-[var(--app-ink-muted)]">
                            Deducted by VL-WP and Forced Leave (CSC Rule XVI Sec. 25).
                          </p>
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-[var(--app-ink-secondary)]">
                            Sick Leave (SL) Credits
                          </label>
                          <input
                            type="number"
                            min={0}
                            step="0.25"
                            placeholder="e.g., 15"
                            value={editing.slCredits ?? ''}
                            onChange={(e) => {
                              const raw = e.target.value.trim();
                              const n = Number(raw);
                              setEditing({
                                ...editing,
                                slCredits:
                                  raw !== '' && Number.isFinite(n) && n >= 0 ? n : undefined,
                              });
                            }}
                            className="mt-1 w-full rounded border border-[var(--app-border)] bg-[var(--app-surface)] px-2.5 py-1.5 font-mono text-xs text-[var(--app-ink)] tabular-nums focus:border-teal-600 focus:outline-none dark:focus:border-teal-400"
                          />
                          <p className="mt-1 text-[10px] text-[var(--app-ink-muted)]">
                            Deducted by Sick Leave With Pay (SL-WP).
                          </p>
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-[var(--app-ink-secondary)]">
                            Special Privilege Leave (SPL)
                          </label>
                          <input
                            type="number"
                            min={0}
                            max={3}
                            step="0.5"
                            placeholder="3 (default)"
                            value={editing.splCredits ?? ''}
                            onChange={(e) => {
                              const raw = e.target.value.trim();
                              const n = Number(raw);
                              setEditing({
                                ...editing,
                                splCredits:
                                  raw !== '' && Number.isFinite(n) && n >= 0 ? n : undefined,
                              });
                            }}
                            className="mt-1 w-full rounded border border-[var(--app-border)] bg-[var(--app-surface)] px-2.5 py-1.5 font-mono text-xs text-[var(--app-ink)] tabular-nums focus:border-teal-600 focus:outline-none dark:focus:border-teal-400"
                          />
                          <p className="mt-1 text-[10px] text-[var(--app-ink-muted)]">
                            Non-Teaching · 3d/yr non-cumulative (CSC Rule XVI Sec. 21).
                          </p>
                        </div>
                      </div>
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                        <div>
                          <label className="block text-[11px] font-medium text-[var(--app-ink-secondary)]">
                            Wellness Leave (WL)
                          </label>
                          <input
                            type="number"
                            min={0}
                            max={5}
                            step="0.5"
                            placeholder="5 (default)"
                            value={editing.wellnessCredits ?? ''}
                            onChange={(e) => {
                              const raw = e.target.value.trim();
                              const n = Number(raw);
                              setEditing({
                                ...editing,
                                wellnessCredits:
                                  raw !== '' && Number.isFinite(n) && n >= 0 ? n : undefined,
                              });
                            }}
                            className="mt-1 w-full rounded border border-[var(--app-border)] bg-[var(--app-surface)] px-2.5 py-1.5 font-mono text-xs text-[var(--app-ink)] tabular-nums focus:border-teal-600 focus:outline-none dark:focus:border-teal-400"
                          />
                          <p className="mt-1 text-[10px] text-[var(--app-ink-muted)]">
                            All personnel · 5d/yr max, non-cumulative (DO 002 s. 2026).
                          </p>
                        </div>
                        {editing.isSoloParent ? (
                          <div>
                            <label className="block text-[11px] font-medium text-[var(--app-ink-secondary)]">
                              Solo Parent Leave (SOLO)
                            </label>
                            <input
                              type="number"
                              min={0}
                              max={7}
                              step="0.5"
                              placeholder="7 (default)"
                              value={editing.soloParentCredits ?? ''}
                              onChange={(e) => {
                                const raw = e.target.value.trim();
                                const n = Number(raw);
                                setEditing({
                                  ...editing,
                                  soloParentCredits:
                                    raw !== '' && Number.isFinite(n) && n >= 0 ? n : undefined,
                                });
                              }}
                              className="mt-1 w-full rounded border border-[var(--app-border)] bg-[var(--app-surface)] px-2.5 py-1.5 font-mono text-xs text-[var(--app-ink)] tabular-nums focus:border-teal-600 focus:outline-none dark:focus:border-teal-400"
                            />
                            <p className="mt-1 text-[10px] text-[var(--app-ink-muted)]">
                              7 working days/yr, non-cumulative (RA 11861).
                            </p>
                          </div>
                        ) : (
                          <div className="flex items-end pb-1.5 sm:col-span-2 text-[10px] text-[var(--app-ink-muted)]">
                            Check Solo Parent above to enable Solo Parent Leave (7 working days/yr). Leave Wellness/SPL blank to use statutory CSC annual defaults.
                          </div>
                        )}
                      </div>
                    </>
                  )}
                </div>
              </div>

              {/* Schedule Mode (Fixed vs Full Flextime) */}
              <div className="rounded-md border border-[var(--app-border)] bg-[var(--app-surface-muted)] p-4">
                <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                  <div>
                    <div className="text-xs font-semibold text-[var(--app-ink)]">Schedule Mode</div>
                    <div className="text-[11px] text-[var(--app-ink-muted)]">
                      Full Flextime allows arrival between 7:00–9:00 AM and departure 4:00–6:00 PM (8 hrs work + 1 hr lunch).
                    </div>
                  </div>
                  <select
                    value={resolveScheduleType(editing)}
                    onChange={(e) => {
                      const nextMode = e.target.value as ScheduleType;
                      setEditing({
                        ...editing,
                        scheduleType: nextMode,
                        flexStart: editing.flexStart || FLEX_DEFAULTS.flexStart,
                        flexEnd: editing.flexEnd || FLEX_DEFAULTS.flexEnd,
                        flexOutStart: editing.flexOutStart || FLEX_DEFAULTS.flexOutStart,
                        flexOutEnd: editing.flexOutEnd || FLEX_DEFAULTS.flexOutEnd,
                      });
                    }}
                    className="rounded-md border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-1.5 text-xs font-medium text-[var(--app-ink)] focus:border-teal-600 focus:outline-none dark:focus:border-teal-400"
                  >
                    <option value="fixed">Fixed Mon–Fri Schedule</option>
                    <option value="flextime">Full Flextime (7–9 AM / 4–6 PM)</option>
                  </select>
                </div>

                {resolveScheduleType(editing) === 'flextime' && (
                  <div className="mt-3 grid grid-cols-2 gap-3 border-t border-[var(--app-border)] pt-3 sm:grid-cols-4">
                    <div>
                      <label className="block text-[11px] font-medium text-[var(--app-ink-secondary)]">
                        Flex In Earliest
                      </label>
                      <input
                        type="time"
                        value={editing.flexStart || FLEX_DEFAULTS.flexStart}
                        onChange={(e) =>
                          setEditing({ ...editing, flexStart: e.target.value })
                        }
                        className="mt-1 w-full rounded border border-[var(--app-border)] bg-[var(--app-surface)] px-2 py-1 font-mono text-xs text-[var(--app-ink)] focus:border-teal-600 focus:outline-none dark:focus:border-teal-400"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-[var(--app-ink-secondary)]">
                        Flex In Latest
                      </label>
                      <input
                        type="time"
                        value={editing.flexEnd || FLEX_DEFAULTS.flexEnd}
                        onChange={(e) =>
                          setEditing({ ...editing, flexEnd: e.target.value })
                        }
                        className="mt-1 w-full rounded border border-[var(--app-border)] bg-[var(--app-surface)] px-2 py-1 font-mono text-xs text-[var(--app-ink)] focus:border-teal-600 focus:outline-none dark:focus:border-teal-400"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-[var(--app-ink-secondary)]">
                        Flex Out Earliest
                      </label>
                      <input
                        type="time"
                        value={editing.flexOutStart || FLEX_DEFAULTS.flexOutStart}
                        onChange={(e) =>
                          setEditing({ ...editing, flexOutStart: e.target.value })
                        }
                        className="mt-1 w-full rounded border border-[var(--app-border)] bg-[var(--app-surface)] px-2 py-1 font-mono text-xs text-[var(--app-ink)] focus:border-teal-600 focus:outline-none dark:focus:border-teal-400"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-[var(--app-ink-secondary)]">
                        Flex Out Latest
                      </label>
                      <input
                        type="time"
                        value={editing.flexOutEnd || FLEX_DEFAULTS.flexOutEnd}
                        onChange={(e) =>
                          setEditing({ ...editing, flexOutEnd: e.target.value })
                        }
                        className="mt-1 w-full rounded border border-[var(--app-border)] bg-[var(--app-surface)] px-2 py-1 font-mono text-xs text-[var(--app-ink)] focus:border-teal-600 focus:outline-none dark:focus:border-teal-400"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Mon-Fri Teaching Schedule Matrix */}
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <div className="text-xs font-semibold text-[var(--app-ink)]">
                    {resolveScheduleType(editing) === 'flextime'
                      ? 'Reference Mon–Fri Hours (used for half-day reference)'
                      : 'Weekly Teaching Schedule (Mon–Fri)'}
                  </div>
                  <button
                    type="button"
                    onClick={applyMondayToAll}
                    className="text-xs font-medium text-teal-700 hover:underline dark:text-teal-300"
                  >
                    Copy Monday to Tue–Fri
                  </button>
                </div>
                <div className="overflow-x-auto rounded-md border border-[var(--app-border)]">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-[var(--app-border)] bg-[var(--app-surface-muted)] text-[11px] font-semibold text-[var(--app-ink-secondary)]">
                        <th className="px-3 py-2">Day</th>
                        <th className="px-2 py-2">AM IN</th>
                        <th className="px-2 py-2">AM OUT</th>
                        <th className="px-2 py-2">PM IN</th>
                        <th className="px-2 py-2">PM OUT</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--app-border)]/70">
                      {WEEKDAYS.map(({ key, label }) => (
                        <tr key={key}>
                          <td className="px-3 py-2 font-medium text-[var(--app-ink)]">{label}</td>
                          {(['amIn', 'amOut', 'pmIn', 'pmOut'] as const).map((field) => (
                            <td key={field} className="px-2 py-1.5">
                              <input
                                type="time"
                                value={editing.schedule[key][field]}
                                onChange={(e) =>
                                  setEditing({
                                    ...editing,
                                    schedule: {
                                      ...editing.schedule,
                                      [key]: {
                                        ...editing.schedule[key],
                                        [field]: e.target.value,
                                      },
                                    },
                                  })
                                }
                                className="rounded border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-2 py-1 font-mono text-xs text-[var(--app-ink)] focus:border-teal-600 focus:outline-none dark:focus:border-teal-400"
                              />
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-[var(--app-border)] px-6 py-4">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="rounded-md border border-[var(--app-border)] bg-[var(--app-surface)] px-4 py-2 text-xs font-medium text-[var(--app-ink-secondary)] hover:bg-[var(--app-surface-muted)] hover:text-[var(--app-ink)]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-md bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800"
              >
                Save Employee
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
