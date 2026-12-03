import * as XLSX from 'xlsx';
import { PROGRAM_MAP } from '../constants/programs';
import type {
  ClassSession,
  SessionAttendance,
  Student,
  StudentTrainingSummary,
} from '../types';
import {
  formatManilaDateTime,
  formatTrainingHours,
  getManilaDateString,
} from './time';

export function exportStudentsToXlsx(students: Student[]): void {
  const rows = students.map((s) => ({
    'Student ID': s.student_code,
    'Full Name': s.full_name,
    'Program Code': s.program_code,
    'Diploma Program': PROGRAM_MAP[s.program_code]?.name ?? s.program_code,
    'Year Level': s.year_level,
    'Batch / Section': s.batch_section,
    Status: s.status,
    'QR Security Token': s.qr_token,
    Email: s.email ?? '',
    'Contact Number': s.contact_number ?? '',
    'Registered At (Manila)': formatManilaDateTime(s.created_at),
  }));

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(rows);
  ws['!cols'] = [
    { wch: 16 },
    { wch: 28 },
    { wch: 14 },
    { wch: 42 },
    { wch: 12 },
    { wch: 16 },
    { wch: 10 },
    { wch: 26 },
    { wch: 26 },
    { wch: 16 },
    { wch: 24 },
  ];
  XLSX.utils.book_append_sheet(wb, ws, 'Diploma Students');
  XLSX.writeFile(wb, `km100-student-qr-roster-${getManilaDateString()}.xlsx`);
}

export function exportAttendanceSummaryToXlsx(
  summaries: StudentTrainingSummary[],
  attendance: SessionAttendance[],
  sessions: ClassSession[],
  students: Student[]
): void {
  const studentMap = new Map(students.map((s) => [s.id, s]));
  const sessionMap = new Map(sessions.map((s) => [s.id, s]));

  const summaryRows = summaries.map((item) => ({
    'Student ID': item.student.student_code,
    'Full Name': item.student.full_name,
    Program: item.student.program_code,
    'Year Level': item.student.year_level,
    'Batch / Section': item.student.batch_section,
    Status: item.student.status,
    'Today Hours': formatTrainingHours(item.todayMinutes),
    'This Week Hours': formatTrainingHours(item.weekMinutes),
    'Monthly Hours': formatTrainingHours(item.monthMinutes),
    Present: item.presentCount,
    Late: item.lateCount,
    Absent: item.absentCount,
    Excused: item.excusedCount,
    'Last Scanned (Manila)': formatManilaDateTime(item.lastScannedAt),
  }));

  const logRows = attendance.map((rec) => {
    const st = studentMap.get(rec.student_id);
    const sess = sessionMap.get(rec.session_id);
    return {
      'Session Date': sess?.session_date ?? '—',
      Program: sess?.program_code ?? st?.program_code ?? '—',
      'Year Level': sess?.year_level ?? st?.year_level ?? '—',
      'Batch / Section': sess?.batch_section ?? st?.batch_section ?? '—',
      'Subject / Class': sess?.subject_title ?? '—',
      'Student ID': st?.student_code ?? '—',
      'Student Name': st?.full_name ?? '—',
      'Attendance Status': rec.status,
      Method: rec.scan_method,
      'Training Hours': formatTrainingHours(rec.training_minutes),
      'Scanned At (Manila)': formatManilaDateTime(rec.scanned_at),
      Remarks: rec.remarks || '',
    };
  });

  const wb = XLSX.utils.book_new();
  const wsSummary = XLSX.utils.json_to_sheet(summaryRows);
  wsSummary['!cols'] = [
    { wch: 16 },
    { wch: 26 },
    { wch: 10 },
    { wch: 12 },
    { wch: 16 },
    { wch: 10 },
    { wch: 14 },
    { wch: 16 },
    { wch: 14 },
    { wch: 10 },
    { wch: 10 },
    { wch: 10 },
    { wch: 10 },
    { wch: 24 },
  ];
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Training Hours Summary');

  const wsLogs = XLSX.utils.json_to_sheet(logRows);
  wsLogs['!cols'] = [
    { wch: 14 },
    { wch: 10 },
    { wch: 12 },
    { wch: 16 },
    { wch: 28 },
    { wch: 16 },
    { wch: 26 },
    { wch: 16 },
    { wch: 14 },
    { wch: 14 },
    { wch: 24 },
    { wch: 26 },
  ];
  XLSX.utils.book_append_sheet(wb, wsLogs, 'Attendance Logs');

  XLSX.writeFile(wb, `km100-attendance-hours-${getManilaDateString()}.xlsx`);
}

export function exportSessionRollCallToXlsx(
  session: ClassSession,
  roster: Array<{
    student: Student;
    record?: SessionAttendance;
  }>
): void {
  const rows = roster.map(({ student, record }) => ({
    'Session Date': session.session_date,
    Subject: session.subject_title,
    Program: session.program_code,
    'Year Level': session.year_level,
    'Batch / Section': session.batch_section,
    'Student ID': student.student_code,
    'Student Name': student.full_name,
    Status: record?.status ?? 'Pending Roll Call',
    Method: record?.scan_method ?? '—',
    'Scanned At (Manila)': formatManilaDateTime(record?.scanned_at),
    'Training Hours': formatTrainingHours(record?.training_minutes ?? 0),
    Remarks: record?.remarks ?? '',
  }));

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(rows);
  ws['!cols'] = [
    { wch: 14 },
    { wch: 28 },
    { wch: 10 },
    { wch: 12 },
    { wch: 16 },
    { wch: 16 },
    { wch: 26 },
    { wch: 18 },
    { wch: 14 },
    { wch: 24 },
    { wch: 14 },
    { wch: 26 },
  ];
  XLSX.utils.book_append_sheet(wb, ws, 'Class Roll Call');
  XLSX.writeFile(
    wb,
    `km100-rollcall-${session.program_code}-${session.session_date}.xlsx`
  );
}

function escapeCsvCell(value: string | number | null | undefined): string {
  const str = String(value ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportScanHistoryToCsv(
  attendance: SessionAttendance[],
  sessions: ClassSession[],
  students: Student[]
): void {
  const studentMap = new Map(students.map((s) => [s.id, s]));
  const sessionMap = new Map(sessions.map((s) => [s.id, s]));

  const headers = [
    'Session Date',
    'Program Code',
    'Year Level',
    'Batch/Section',
    'Subject',
    'Student ID',
    'Student Name',
    'Status',
    'Method',
    'Training Hours',
    'Scanned At (Asia/Manila)',
    'Remarks',
  ];

  const lines = [headers.map(escapeCsvCell).join(',')];

  for (const rec of attendance) {
    const st = studentMap.get(rec.student_id);
    const sess = sessionMap.get(rec.session_id);
    const row = [
      sess?.session_date ?? '',
      sess?.program_code ?? st?.program_code ?? '',
      sess?.year_level ?? st?.year_level ?? '',
      sess?.batch_section ?? st?.batch_section ?? '',
      sess?.subject_title ?? '',
      st?.student_code ?? '',
      st?.full_name ?? '',
      rec.status,
      rec.scan_method,
      formatTrainingHours(rec.training_minutes),
      formatManilaDateTime(rec.scanned_at),
      rec.remarks,
    ];
    lines.push(row.map(escapeCsvCell).join(','));
  }

  const blob = new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `km100-scan-history-${getManilaDateString()}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
