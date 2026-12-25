import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Download, Eye, EyeOff, FilePenLine, Printer } from 'lucide-react';
import {
  ComputedEmployeeSummary,
  PersonnelStatusNote,
  SchoolSettings,
} from '../../types/dtr';
import {
  compareByOldestEmpNo,
  MONTH_NAMES,
  resolvePayrollGroup,
} from '../../utils/dtrEngine';
import { isSafeRasterLogoDataUrl } from '../../utils/logoImage';
import { StatusNoteModal } from './StatusNoteModal';

export type ReportTab = 'jhs_form7' | 'shs_form7' | 'jhs_mpwrs' | 'shs_mpwrs';

interface ReportsViewProps {
  summaries: ComputedEmployeeSummary[];
  settings: SchoolSettings;
  month: number;
  year: number;
  activeTab: ReportTab;
  onUpdateCause: (employeeId: string, cause: string) => void;
  onUpdateDivisionAction: (employeeId: string, action: string) => void;
  onUpdateStatusNote?: (
    employeeId: string,
    note: PersonnelStatusNote | undefined
  ) => void;
  onExportSingleReport: (tab: ReportTab, hideNoneRows: boolean) => void;
  onExportForm7AndMpwrs: (hideNoneRowsForMpwrs: boolean) => void;
  onExportWorkbook: () => void;
}

function formatPlainAmount(val: number): string {
  return (Number.isFinite(val) ? val : 0).toLocaleString('en-PH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function ReportsView({
  summaries,
  settings,
  month,
  year,
  activeTab,
  onUpdateCause,
  onUpdateDivisionAction,
  onUpdateStatusNote,
  onExportSingleReport,
  onExportForm7AndMpwrs,
  onExportWorkbook,
}: ReportsViewProps) {
  const [hideNoneRows, setHideNoneRows] = useState(false);
  const [editingStatusEmpId, setEditingStatusEmpId] = useState<string | null>(null);
  const [isPrinting, setIsPrinting] = useState(false);
  const [mpwrsPageCount, setMpwrsPageCount] = useState(1);

  const headerRef = useRef<HTMLDivElement>(null);
  const theadRef = useRef<HTMLTableSectionElement>(null);
  const tbodyRef = useRef<HTMLTableSectionElement>(null);
  const certBlockRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleBeforePrint = () => setIsPrinting(true);
    const handleAfterPrint = () => setIsPrinting(false);
    window.addEventListener('beforeprint', handleBeforePrint);
    window.addEventListener('afterprint', handleAfterPrint);
    return () => {
      window.removeEventListener('beforeprint', handleBeforePrint);
      window.removeEventListener('afterprint', handleAfterPrint);
    };
  }, []);

  const showStatusActionCol = Boolean(onUpdateStatusNote) && !isPrinting;

  const isJhs = activeTab === 'jhs_form7' || activeTab === 'jhs_mpwrs';
  const isShs = !isJhs;
  const isForm7 = activeTab === 'jhs_form7' || activeTab === 'shs_form7';
  const isMpwrs = !isForm7;
  const showNumberCol = activeTab === 'shs_form7';
  const safeLogo = isSafeRasterLogoDataUrl(settings.schoolLogoDataUrl)
    ? settings.schoolLogoDataUrl
    : null;

  const monthLabel = `${MONTH_NAMES[month - 1]} ${year}`;
  const monthLabelUpper = monthLabel.toUpperCase();

  const departmentList = summaries
    .filter((s) => resolvePayrollGroup(s.employee) === (isJhs ? 'JHS' : 'SHS'))
    .sort((a, b) => compareByOldestEmpNo(a.employee, b.employee));

  const displayedList =
    isMpwrs && hideNoneRows
      ? departmentList.filter(
          (s) =>
            s.form7TotalMins > 0 ||
            s.reasonText.toUpperCase() !== 'NONE' ||
            s.divisionActionText.toUpperCase() !== 'NONE' ||
            Boolean(s.statusNote)
        )
      : departmentList;

  useLayoutEffect(() => {
    if (!isMpwrs) return;
    const computePageCount = () => {
      // Printable 13" x 8.5" landscape with 0.2" margins = 8.1" tall (777.6 CSS px)
      const PRINT_HEIGHT_PX = 8.1 * 96;
      const headerH = headerRef.current?.getBoundingClientRect().height ?? 74;
      const theadH = theadRef.current?.getBoundingClientRect().height ?? 36;
      const certH = certBlockRef.current?.getBoundingClientRect().height ?? 210;
      const rows = Array.from(tbodyRef.current?.querySelectorAll('tr') ?? []);

      if (displayedList.length === 0 || rows.length < 2) {
        setMpwrsPageCount(1);
        return;
      }

      let used = headerH + theadH + 6;
      let pages = 1;
      for (let i = 0; i + 1 < rows.length; i += 2) {
        const pairH =
          rows[i].getBoundingClientRect().height +
          rows[i + 1].getBoundingClientRect().height;
        if (i > 0 && used + pairH > PRINT_HEIGHT_PX) {
          pages += 1;
          used = theadH + pairH;
        } else {
          used += pairH;
        }
      }
      if (used + certH + 8 > PRINT_HEIGHT_PX) {
        pages += 1;
      }
      setMpwrsPageCount(pages);
    };

    computePageCount();
    window.addEventListener('resize', computePageCount);
    return () => window.removeEventListener('resize', computePageCount);
  }, [isMpwrs, displayedList.length, summaries, settings, isPrinting]);

  const handlePrintPdf = () => {
    flushSync(() => setIsPrinting(true));
    window.print();
    setIsPrinting(false);
  };

  const editingStatusSummary =
    editingStatusEmpId
      ? summaries.find((s) => s.employee.id === editingStatusEmpId) || null
      : null;

  const reportShortName =
    activeTab === 'jhs_form7'
      ? 'JHS Payroll'
      : activeTab === 'shs_form7'
      ? 'SHS Payroll'
      : activeTab === 'jhs_mpwrs'
      ? 'JHS-MPWRS'
      : 'SHS-MPWRS';

  const pdfButtonLabel =
    activeTab === 'jhs_form7'
      ? 'JHS Payroll PDF'
      : activeTab === 'shs_form7'
      ? 'SHS Payroll PDF'
      : activeTab === 'jhs_mpwrs'
      ? 'JHS-MPWRS to PDF'
      : 'SHS-MPWRS to PDF';

  const hiddenCount = departmentList.length - displayedList.length;

  return (
    <div className="space-y-5">
      {/* Action Bar */}
      <div className="no-print flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
        <div className="min-w-0">
          <h2 className="text-2xl font-bold tracking-tight text-[var(--app-ink)]">
            {reportShortName}
          </h2>
          <p className="mt-1 text-sm text-[var(--app-ink-secondary)]">
            {isJhs ? 'Junior High School' : 'Senior High School'} ·{' '}
            <span className="font-mono font-medium text-[var(--app-ink)] tabular-nums">
              {displayedList.length} of {departmentList.length}
            </span>{' '}
            employee{departmentList.length === 1 ? '' : 's'} shown
            {isMpwrs && hideNoneRows && hiddenCount > 0
              ? ` (${hiddenCount} NONE row${hiddenCount === 1 ? '' : 's'} hidden)`
              : ''}
            {' · '}Edit Cause/Division Action directly or click{' '}
            <span className="font-semibold text-[var(--app-ink)]">Status</span> to merge cells for transfers, deployments, resignations, or retirements.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {isMpwrs && (
            <div className="inline-flex items-center rounded-lg bg-[var(--app-surface-muted)] p-0.5 border border-[var(--app-border)]">
              <button
                type="button"
                onClick={() => setHideNoneRows(false)}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  !hideNoneRows
                    ? 'bg-[var(--app-surface)] text-[var(--app-ink)] shadow-xs'
                    : 'text-[var(--app-ink-muted)] hover:text-[var(--app-ink)]'
                }`}
              >
                <Eye className="h-3.5 w-3.5" />
                Show All
              </button>
              <button
                type="button"
                onClick={() => setHideNoneRows(true)}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  hideNoneRows
                    ? 'bg-[var(--app-surface)] text-[var(--app-ink)] shadow-xs'
                    : 'text-[var(--app-ink-muted)] hover:text-[var(--app-ink)]'
                }`}
              >
                <EyeOff className="h-3.5 w-3.5" />
                Hide NONE
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={handlePrintPdf}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-2 text-xs font-medium text-[var(--app-ink-secondary)] transition-colors hover:border-teal-600/50 hover:text-[var(--app-ink)] whitespace-nowrap"
          >
            <Printer className="h-3.5 w-3.5 text-[var(--app-ink-muted)]" />
            {pdfButtonLabel}
          </button>

          <button
            type="button"
            onClick={() => onExportSingleReport(activeTab, isMpwrs && hideNoneRows)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#1a2c25] px-3 py-2 text-xs font-semibold text-[#f3faf7] transition-colors hover:bg-[#243d33] dark:bg-[#243c32] dark:hover:bg-[#2d4b3f] whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            Export {reportShortName}
          </button>

          <button
            type="button"
            onClick={() => onExportForm7AndMpwrs(isMpwrs && hideNoneRows)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-2 text-xs font-semibold text-[#f3faf7] transition-colors hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            Form 7 &amp; MPWRS
          </button>

          <button
            type="button"
            onClick={onExportWorkbook}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-2 text-xs font-medium text-[var(--app-ink-secondary)] transition-colors hover:border-teal-600/50 hover:text-[var(--app-ink)] whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5 text-[var(--app-ink-muted)]" />
            Full Workbook
          </button>
        </div>
      </div>

      {/* Printable Official Sheet (13" x 8.5" landscape, 0.20" margins — crisp physical white paper) */}
      <div className="form7-print-sheet overflow-hidden rounded-xl border border-[var(--app-border)] bg-white p-5 text-black shadow-sm sm:p-8">
        {/* Exact DepEd Header */}
        {isForm7 ? (
          <div className="relative text-center text-black">
            {safeLogo && (
              <img
                src={safeLogo}
                alt={`${settings.schoolName} logo`}
                className="absolute top-0 left-0 h-12 w-12 object-contain"
              />
            )}
            <div className="text-[11px] font-bold tracking-wide">
              DEPARTMENT OF EDUCATION
            </div>
            <div className="text-[11px] font-bold">
              {settings.regionDivision}
            </div>
            <div className="text-[11px] font-bold">
              Implementation of Programs for Basic Education
            </div>
            <div className="text-[11px] font-bold">
              Monthly Payroll Worksheet Report of Service
            </div>
            <div className="mt-1 grid grid-cols-3 items-baseline text-left text-[11px]">
              <div className="font-bold">For the Month of</div>
              <div className="text-center text-[13px] font-bold underline decoration-black underline-offset-2">
                {monthLabel}
              </div>
              <div className="no-print text-right font-mono text-[10px] text-slate-500">
                {reportShortName}
              </div>
            </div>
            <div className="mt-2.5 text-left text-[11px]">
              {isShs ? (
                <>
                  <span className="font-semibold text-[#0070c0] underline underline-offset-2">
                    Station:
                  </span>{' '}
                  <span className="ml-3 font-bold text-black">
                    {settings.schoolName} - SENIOR HIGH SCHOOL
                  </span>
                </>
              ) : (
                <>
                  <span className="font-semibold text-[#0070c0] underline underline-offset-2">
                    Station Code:
                  </span>{' '}
                  <span className="font-mono font-bold text-black">
                    {settings.stationCode}
                  </span>
                  <span className="ml-3 font-bold text-black">
                    {settings.schoolName}
                  </span>
                </>
              )}
            </div>
          </div>
        ) : (
          <div ref={headerRef} className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
            <div className="flex items-start gap-3 text-left">
              {safeLogo && (
                <img
                  src={safeLogo}
                  alt={`${settings.schoolName} logo`}
                  className="h-12 w-12 shrink-0 object-contain"
                />
              )}
              <div>
                <div className="text-xs font-bold text-slate-900">
                  DEPARTMENT OF EDUCATION (DepEd)
                </div>
                <div className="text-xs font-semibold text-slate-800">
                  {settings.regionDivision}
                </div>
                <div className="text-xs font-bold text-slate-900">
                  Implementation of Programs for Basic Education -{' '}
                  <span className="text-rose-700">
                    MONTHLY PAYROLL WORKSHEET AND REPORT OF SERVICE (MPWRS) SUMMARY
                  </span>
                </div>
                <div className="mt-1 text-xs font-semibold text-slate-800">
                  For the MONTH/YEAR OF:{' '}
                  <span className="font-bold text-slate-900">{monthLabel}</span>
                </div>
              </div>
            </div>
            <div className="text-left text-xs sm:text-right shrink-0">
              <div>
                <span className="font-semibold text-slate-700">STATION:</span>{' '}
                <span className="font-bold text-slate-900">
                  {(() => {
                    const base = (
                      (settings.transmittalSchoolLabel || '')
                        .replace(/\s+(NHS|SHS|ES|IS)\b.*$/i, '')
                        .trim() ||
                      settings.schoolName
                        .replace(/\s+(NATIONAL\s+HIGH\s+SCHOOL|HIGH\s+SCHOOL|NHS|SHS)\b.*$/i, '')
                        .trim() ||
                      settings.schoolName
                    ).toUpperCase();
                    return isShs ? `${base} - SHS` : base;
                  })()}
                </span>
              </div>
              <div>
                <span className="font-semibold text-slate-700">Station CODE:</span>{' '}
                <span className="font-mono font-bold text-rose-700">
                  {settings.stationCode}
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Exact Split A / T/U Table with crisp black borders */}
        <div className="mt-1.5 overflow-x-auto print:overflow-visible">
          <table className="form7-print-table w-full border-collapse text-left text-[11px]">
            <thead ref={theadRef}>
              <tr className="bg-white text-center font-bold text-[#0070c0]">
                {showNumberCol && (
                  <th className="border border-black border-t-[1.5px] border-l-[1.5px] px-2 py-2 whitespace-nowrap">
                    No.
                  </th>
                )}
                <th className={`border border-black border-t-[1.5px] px-2 py-2 whitespace-nowrap ${!showNumberCol ? 'border-l-[1.5px]' : ''}`}>
                  EMP. NUM.
                </th>
                <th className="border border-black border-t-[1.5px] px-2.5 py-2 whitespace-nowrap">
                  EMPLOYEE NAME
                </th>
                <th className="border border-black border-t-[1.5px] px-2 py-2 whitespace-nowrap">
                  POSITION
                  <br />
                  TITLE
                </th>
                <th className="border border-black border-t-[1.5px] px-1.5 py-2 whitespace-nowrap">
                  STA
                  <br />
                  TUS
                </th>
                <th className="border border-black border-t-[1.5px] px-2 py-2 whitespace-nowrap">
                  BASIC SALARY
                </th>
                <th className="border border-black border-t-[1.5px] px-2 py-2 whitespace-nowrap">
                  PERA/ACA
                </th>
                <th
                  colSpan={2}
                  className="border border-black border-t-[1.5px] px-2.5 py-2"
                >
                  ABSENCES/UNDERTIME INCLUSIVE
                  <br />
                  DATES
                </th>
                <th className="border border-black border-t-[1.5px] px-2 py-2 whitespace-nowrap">
                  Dy/Hr/Mi
                </th>
                <th className="border border-black border-t-[1.5px] px-2 py-2 whitespace-nowrap">
                  CAUSE
                </th>
                <th className="border border-black border-t-[1.5px] px-2 py-2 whitespace-nowrap">
                  DIVISION
                  <br />
                  ACTION
                </th>
                <th className="border border-black border-t-[1.5px] px-2 py-2 whitespace-nowrap">
                  DEDUCTIONS
                </th>
                <th className="border border-black border-t-[1.5px] border-r-[1.5px] px-2.5 py-2 whitespace-nowrap">
                  REMARKS
                </th>
                {showStatusActionCol && (
                  <th className="status-action-col no-print print:hidden w-12 border-0 bg-white pl-2 py-2 text-center text-[10px] font-semibold tracking-wide text-slate-500 uppercase whitespace-nowrap">
                    Status
                  </th>
                )}
              </tr>
            </thead>
            <tbody ref={tbodyRef}>
              {displayedList.map((s, idx) => {
                const rowNumber = idx + 1;
                const dedLabel = s.form7DeductionsText;
                const hasDeduction = /with\s+deduction/i.test(dedLabel);
                const statusNote = s.statusNote;
                const spanCauseDivDed = statusNote?.mergeSpan === 'cause_div_ded';
                const spanDivDed = statusNote && statusNote.mergeSpan !== 'cause_div_ded';
                const bottomBdr = idx === displayedList.length - 1 ? 'border-b-[1.5px]' : '';

                return [
                  /* Sub-row 1: A (Absences & Paid Leaves — days only, no month) */
                  <tr key={`${s.employee.id}_a`} className="hover:bg-slate-50/70">
                    {showNumberCol && (
                      <td
                        rowSpan={2}
                        className={`border border-black border-l-[1.5px] px-2 py-1 text-center font-mono align-middle tabular-nums ${bottomBdr}`}
                      >
                        {rowNumber}
                      </td>
                    )}
                    <td
                      rowSpan={2}
                      className={`border border-black px-2 py-1 text-center font-mono align-middle whitespace-nowrap ${!showNumberCol ? 'border-l-[1.5px]' : ''} ${bottomBdr}`}
                    >
                      {s.employee.empNo || ''}
                    </td>
                    <td
                      rowSpan={2}
                      className={`border border-black px-2.5 py-1 font-bold text-black align-middle whitespace-nowrap ${bottomBdr}`}
                    >
                      {s.employee.name}
                    </td>
                    <td
                      rowSpan={2}
                      className={`border border-black px-2 py-1 text-center align-middle whitespace-nowrap ${bottomBdr}`}
                    >
                      {s.employee.positionTitle}
                    </td>
                    <td
                      rowSpan={2}
                      className={`border border-black px-1.5 py-1 text-center align-middle whitespace-nowrap ${bottomBdr}`}
                    >
                      {s.employee.status || 'P'}
                    </td>
                    <td
                      rowSpan={2}
                      className={`border border-black px-2 py-1 text-right font-mono align-middle tabular-nums whitespace-nowrap ${bottomBdr}`}
                    >
                      {formatPlainAmount(s.employee.basicMonthlySalary)}
                    </td>
                    <td
                      rowSpan={2}
                      className={`border border-black px-2 py-1 text-right font-mono align-middle tabular-nums whitespace-nowrap ${bottomBdr}`}
                    >
                      {formatPlainAmount(s.employee.peraAca)}
                    </td>

                    {/* Split A cell */}
                    <td className="w-8 border border-black px-1 py-0.5 text-center font-medium italic text-black">
                      A
                    </td>
                    <td className="min-w-[130px] max-w-[200px] border border-black px-2 py-0.5 text-center font-medium text-black break-words tabular-nums">
                      {s.form7AbsenceDatesText}
                    </td>

                    <td
                      rowSpan={2}
                      className={`border border-black px-2 py-1 text-center font-mono align-middle tabular-nums whitespace-nowrap text-black ${bottomBdr}`}
                    >
                      {s.form7DyHrMi}
                    </td>

                    {/* Merged status note OR standard CAUSE / DIVISION ACTION / DEDUCTIONS columns */}
                    {spanCauseDivDed ? (
                      <td
                        rowSpan={2}
                        colSpan={3}
                        onClick={() => onUpdateStatusNote && setEditingStatusEmpId(s.employee.id)}
                        title="Click to edit merged status note"
                        className={`min-w-[260px] cursor-pointer border border-black bg-white px-2.5 py-1.5 text-center align-middle font-medium leading-snug text-black hover:bg-teal-50/60 print:hover:bg-white ${bottomBdr}`}
                      >
                        {statusNote!.text}
                      </td>
                    ) : (
                      <>
                        {/* Editable CAUSE */}
                        <td
                          rowSpan={2}
                          className={`min-w-[110px] max-w-[155px] border border-black px-1 py-1 align-middle ${bottomBdr}`}
                        >
                          <input
                            type="text"
                            value={s.reasonText === 'NONE' ? '' : s.reasonText}
                            onChange={(e) => onUpdateCause(s.employee.id, e.target.value)}
                            placeholder="NONE"
                            aria-label={`Cause for ${s.employee.name}`}
                            className="w-full rounded border border-transparent bg-transparent px-1 py-0.5 text-center text-[11px] text-black placeholder:text-black focus:border-teal-600 focus:bg-white focus:outline-none print:placeholder:text-black"
                          />
                        </td>

                        {spanDivDed ? (
                          <td
                            rowSpan={2}
                            colSpan={2}
                            onClick={() => onUpdateStatusNote && setEditingStatusEmpId(s.employee.id)}
                            title="Click to edit merged status note"
                            className={`min-w-[180px] cursor-pointer border border-black bg-white px-2.5 py-1.5 text-center align-middle font-medium leading-snug text-black hover:bg-teal-50/60 print:hover:bg-white ${bottomBdr}`}
                          >
                            {statusNote!.text}
                          </td>
                        ) : (
                          <>
                            {/* Editable DIVISION ACTION */}
                            <td
                              rowSpan={2}
                              className={`min-w-[115px] max-w-[150px] border border-black px-1 py-1 align-middle ${bottomBdr}`}
                            >
                              <input
                                type="text"
                                value={s.divisionActionText === 'NONE' ? '' : s.divisionActionText}
                                onChange={(e) =>
                                  onUpdateDivisionAction(s.employee.id, e.target.value)
                                }
                                placeholder="NONE"
                                aria-label={`Division action for ${s.employee.name}`}
                                className="w-full rounded border border-transparent bg-transparent px-1 py-0.5 text-center text-[11px] text-black placeholder:text-black focus:border-teal-600 focus:bg-white focus:outline-none print:placeholder:text-black"
                              />
                            </td>

                            <td
                              rowSpan={2}
                              className={`border border-black px-2 py-1 text-center align-middle whitespace-nowrap ${
                                hasDeduction ? 'font-semibold text-black' : 'text-black'
                              } ${bottomBdr}`}
                            >
                              {dedLabel}
                            </td>
                          </>
                        )}
                      </>
                    )}

                    <td
                      rowSpan={2}
                      className={`min-w-[115px] max-w-[155px] border border-black border-r-[1.5px] px-2 py-1 text-center align-middle text-black ${bottomBdr}`}
                    >
                      {s.remarksText}
                    </td>

                    {showStatusActionCol && (
                      <td
                        rowSpan={2}
                        className="status-action-col no-print print:hidden w-12 border-0 bg-white pl-2 py-1 text-center align-middle"
                      >
                        <button
                          type="button"
                          onClick={() => setEditingStatusEmpId(s.employee.id)}
                          title={
                            statusNote
                              ? 'Edit merged status specifics'
                              : 'Add transfer / deployment / promotion / separation specifics'
                          }
                          className={`inline-flex h-6 w-6 items-center justify-center rounded border transition-colors ${
                            statusNote
                              ? 'border-teal-700 bg-teal-50 text-teal-800 hover:bg-teal-100'
                              : 'border-slate-300 bg-white text-slate-500 hover:border-teal-600 hover:text-teal-700'
                          }`}
                        >
                          <FilePenLine className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    )}
                  </tr>,

                  /* Sub-row 2: T/U (Tardiness / Undertime — days only, no month) */
                  <tr key={`${s.employee.id}_tu`} className="hover:bg-slate-50/70">
                    <td className={`w-8 border border-black px-1 py-0.5 text-center font-medium italic text-black ${bottomBdr}`}>
                      T/U
                    </td>
                    <td className={`min-w-[130px] max-w-[200px] border border-black px-2 py-0.5 text-center font-medium text-black break-words tabular-nums ${bottomBdr}`}>
                      {s.form7TardinessDatesText}
                    </td>
                  </tr>,
                ];
              })}

              {displayedList.length === 0 && (
                <tr>
                  <td
                    colSpan={showNumberCol ? 14 : 13}
                    className="h-12 border border-black border-x-[1.5px] border-b-[1.5px] px-4 py-6 text-center text-xs text-slate-500"
                  >
                    <span className="no-print">
                      {summaries.length === 0
                        ? 'No employees loaded yet. Upload your DataSet roster to populate this document.'
                        : isMpwrs && hideNoneRows
                        ? 'No employees have absences, deductions, or status notes for this month.'
                        : 'No employees found in this department group.'}
                    </span>
                  </td>
                  {showStatusActionCol && (
                    <td className="status-action-col no-print print:hidden w-12 border-0 bg-white" />
                  )}
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Exact Certification & Signatory Block */}
        {isMpwrs ? (
          <div ref={certBlockRef} className="print-avoid-break mt-2 text-black">
            {/* Distribution Line */}
            <p className="text-[9px] leading-snug">
              To be prepared in <strong className="text-red-600">4 copies</strong> and distributed:{' '}
              <strong className="text-red-600">Original</strong> - attached to Payroll/DV to be submitted to COA thru the Div. Accountant;{' '}
              <strong className="text-red-600">Copy 2</strong> - PSU File copy;{' '}
              <strong className="text-red-600">Copy 3</strong> - RPSU File;{' '}
              <strong className="text-red-600">Copy 4</strong> - HRMO File copy
            </p>

            {/* Section Title */}
            <div className="mt-2.5 text-[10px] font-bold tracking-wide text-red-600 uppercase">
              Proposed / Recommended Certifications in the MPWRS Summary.
            </div>

            {/* 2-Column Bordered Certification Box matching MPWRS template screenshot */}
            <div className="mt-0.5 grid grid-cols-12 border-[1.5px] border-black text-[9.5px] leading-snug text-black">
              {/* Left Box: School Head / Principal Certification (~66%) */}
              <div className="col-span-12 flex flex-col justify-between border-b border-black p-3 md:col-span-8 md:border-r md:border-b-0">
                <div className="space-y-2.5">
                  <p>
                    I hereby CERTIFY that the foregoing entries in this{' '}
                    <strong className="text-red-600 underline">MPWRS-Summary</strong> consisting of{' '}
                    <span className="inline-block min-w-[26px] border-b border-black text-center font-mono font-bold">
                      {mpwrsPageCount}
                    </span>{' '}
                    {mpwrsPageCount === 1 ? 'page' : 'pages'}, are the TRUE, CORRECT &amp; COMPLETE records of{' '}
                    <span className="font-semibold text-red-600">
                      service rendered, absences/leaves, undertimes, separation from the service, transfers of office, etc.,
                    </span>{' '}
                    incurred by the above-listed employees totaling{' '}
                    <span className="inline-block min-w-[28px] border-b border-black text-center font-mono font-bold">
                      {displayedList.length}
                    </span>
                    , for the month/year{' '}
                    <strong className="underline">{monthLabelUpper}</strong>, based on the entries/information in the accompanying MPWRS, &amp; original copies of Daily Time Records (DTRs) duly certified by them &amp; verified by their immediate supervisor; said DTRs are systematically &amp; securely filed / stored in this Office for a period of at least 10 years, &amp; shall be made available to DepEd / SDO-Camarines Sur officials, COA Audit Team &amp; other govt. oversight offices for verification/validation.
                  </p>
                  <p>
                    Further, I hereby hold myself responsible / accountable{' '}
                    <strong className="text-red-600 italic">
                      administratively and/or criminally,
                    </strong>{' '}
                    for any misrepresentation in this document as may be determined by the officials of the DepEd - SDO Camarines Sur, the COA Audit Team, or any government oversight offices, that resulted or may result in the irregular, unnecessary, excessive, extravagant, or unconscionable public expenditures of government funds.
                  </p>
                </div>

                <div className="mt-7 flex flex-wrap items-end justify-center gap-6 text-center">
                  <div>
                    <div className="min-w-[190px] border-b border-black px-2 pb-0.5 text-[10px] font-bold">
                      {settings.certifiedByName}
                    </div>
                    <div className="mt-0.5 text-[9.5px]">{settings.certifiedByTitle}</div>
                  </div>
                  <div className="pb-1 text-[9.5px]">
                    Date:{' '}
                    <span className="inline-block min-w-[115px] border-b border-black">
                      &nbsp;
                    </span>
                  </div>
                </div>
              </div>

              {/* Right Column: Stacked HRMO Certification + ASDS Approval (~34%) */}
              <div className="col-span-12 flex flex-col md:col-span-4">
                {/* Top Right: HRMO Certification */}
                <div className="flex flex-1 flex-col justify-between border-b border-black p-3">
                  <p>
                    I hereby certify that the foregoing information in the above MPWRS-SUMMARY, consisting of{' '}
                    <span className="inline-block min-w-[24px] border-b border-black text-center font-mono font-bold">
                      {mpwrsPageCount}
                    </span>{' '}
                    {mpwrsPageCount === 1 ? 'page' : 'pages'} are the true, correct &amp; complete records of{' '}
                    <span className="font-semibold text-red-600">
                      service rendered, absences, undertimes, separation from the service, transfers of office, etc.,
                    </span>{' '}
                    based on the review conducted hereof by the undersigned, and as certified herein by the District / School Head.
                  </p>
                  <div className="mt-6 flex items-end justify-between gap-3">
                    <div className="pb-1 text-[9.5px] whitespace-nowrap">
                      Date:{' '}
                      <span className="inline-block min-w-[68px] border-b border-black">
                        &nbsp;
                      </span>
                    </div>
                    <div className="text-center">
                      <div className="min-w-[140px] border-b border-black px-1 pb-0.5 text-[9.5px] font-bold">
                        {settings.hrmoName || 'MARIA DIVINA H. CALLEJA'}
                      </div>
                      <div className="mt-0.5 text-[9px]">
                        {settings.hrmoTitle || 'HRMO Officials'}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Bottom Right: Approval */}
                <div className="flex flex-col justify-between p-3">
                  <div className="font-semibold">
                    Approved, based on the herein certifications:
                  </div>
                  <div className="mt-7 flex items-end justify-between gap-3">
                    <div className="text-center">
                      <div className="min-w-[155px] border-b border-black px-1 pb-0.5 text-[9.5px] font-bold">
                        {settings.approvedByName}
                      </div>
                      <div className="mt-0.5 text-[9px]">
                        {settings.approvedByTitle}
                      </div>
                    </div>
                    <div className="pb-1 text-[9.5px] whitespace-nowrap">
                      Date:{' '}
                      <span className="inline-block min-w-[60px] border-b border-black">
                        &nbsp;
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="print-avoid-break mt-4 grid grid-cols-3 gap-6 text-[10.5px] text-black">
            <div className="flex flex-col justify-between">
              <div>
                <div className="font-semibold">Prepared by:</div>
                <p className="mt-0.5 leading-snug">
                  I hereby certify that foregoing information is the true, correct and complete records of absences, undertimes, separation from service, transfers, etc., incurred by the above-listed personnel, based on / taken from the entries in the accompanying MPWRS.
                </p>
              </div>
              <div className="mt-9">
                <div className="font-bold">{settings.preparedByName}</div>
                <div>{settings.preparedByTitle}</div>
              </div>
            </div>

            <div className="flex flex-col justify-between">
              <div>
                <div className="font-semibold">
                  CERTIFIED TRUE AND CORRECT:
                </div>
              </div>
              <div className="mt-9">
                <div className="font-bold">{settings.certifiedByName}</div>
                <div>{settings.certifiedByTitle}</div>
              </div>
            </div>

            <div className="flex flex-col justify-between">
              <div>
                <div className="font-semibold">APPROVED BY:</div>
                <p className="mt-0.5 leading-snug">
                  I hereby certify that foregoing information is the true, correct and complete records of absences, undertimes, separation from service, transfers, etc., based on the review vis-à-vis, the corresponding MPWRS.
                </p>
              </div>
              <div className="mt-9">
                <div className="font-bold">{settings.approvedByName}</div>
                <div className="italic">{settings.approvedByTitle}</div>
              </div>
            </div>
          </div>
        )}
      </div>

      {onUpdateStatusNote && (
        <StatusNoteModal
          open={editingStatusSummary !== null}
          summary={editingStatusSummary}
          onClose={() => setEditingStatusEmpId(null)}
          onSave={onUpdateStatusNote}
        />
      )}
    </div>
  );
}
