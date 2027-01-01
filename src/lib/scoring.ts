import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import type { LeaderboardRow, MatchResult, ScoringRules } from './types';

export const DEFAULT_SCORING_RULES: ScoringRules = {
  placementPoints: {
    '1': 12,
    '2': 9,
    '3': 8,
    '4': 7,
    '5': 6,
    '6': 5,
    '7': 4,
    '8': 3,
    '9': 2,
    '10': 1,
    '11': 0,
    '12': 0,
  },
  killPointsPerKill: 1,
  booyahBonus: 5,
  tieBreakers: ['totalPoints', 'booyahs', 'totalKills', 'bestPlacement'],
};

export function calculateMatchScore(
  placement: number,
  kills: number,
  booyah: boolean,
  rules: ScoringRules = DEFAULT_SCORING_RULES,
) {
  const safeKills = Math.max(0, Math.floor(Number.isFinite(kills) ? kills : 0));
  const safePlacement = Math.max(1, Math.floor(Number.isFinite(placement) ? placement : 12));
  const placementPoints = rules.placementPoints[String(safePlacement)] ?? 0;
  const killPoints = safeKills * rules.killPointsPerKill;
  const booyahPoints = booyah ? rules.booyahBonus : 0;
  const totalPoints = placementPoints + killPoints + booyahPoints;
  return { placementPoints, killPoints, booyahPoints, totalPoints };
}

export function buildLeaderboard(results: MatchResult[]): LeaderboardRow[] {
  const map = new Map<string, LeaderboardRow>();

  for (const r of results) {
    if (r.status !== 'published') continue;
    const existing = map.get(r.teamId);
    if (!existing) {
      map.set(r.teamId, {
        rank: 0,
        teamId: r.teamId,
        teamName: r.teamName,
        teamLogoUrl: r.teamLogoUrl,
        matchesPlayed: 1,
        booyahs: r.booyah ? 1 : 0,
        totalKills: r.kills,
        placementPoints: r.placementPoints,
        killPoints: r.killPoints,
        booyahPoints: r.booyahPoints,
        totalPoints: r.totalPoints,
        bestPlacement: r.placement,
      });
    } else {
      existing.matchesPlayed += 1;
      existing.booyahs += r.booyah ? 1 : 0;
      existing.totalKills += r.kills;
      existing.placementPoints += r.placementPoints;
      existing.killPoints += r.killPoints;
      existing.booyahPoints += r.booyahPoints;
      existing.totalPoints += r.totalPoints;
      existing.bestPlacement = Math.min(existing.bestPlacement, r.placement);
    }
  }

  const rows = Array.from(map.values()).sort((a, b) => {
    if (b.totalPoints !== a.totalPoints) return b.totalPoints - a.totalPoints;
    if (b.booyahs !== a.booyahs) return b.booyahs - a.booyahs;
    if (b.totalKills !== a.totalKills) return b.totalKills - a.totalKills;
    return a.bestPlacement - b.bestPlacement;
  });

  return rows.map((row, idx) => ({ ...row, rank: idx + 1 }));
}

export function formatINR(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(amount || 0);
}

export function formatDate(dateStr?: string): string {
  if (!dateStr) return 'TBD';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function exportRowsToCSV(filename: string, rows: Record<string, unknown>[]) {
  if (!rows.length) return;
  const headers = Object.keys(rows[0]);
  const csv = [
    headers.join(','),
    ...rows.map((r) =>
      headers
        .map((h) => {
          const val = String(r[h] ?? '').replace(/"/g, '""');
          return `"${val}"`;
        })
        .join(','),
    ),
  ].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export function exportRowsToExcel(filename: string, sheetName: string, rows: Record<string, unknown>[]) {
  if (!rows.length) return;
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31));
  XLSX.writeFile(wb, filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`);
}

export function exportTableToPDF(
  filename: string,
  title: string,
  headers: string[],
  body: (string | number)[][],
) {
  const doc = new jsPDF({ orientation: 'landscape' });
  doc.setFillColor(12, 12, 15);
  doc.rect(0, 0, doc.internal.pageSize.getWidth(), 28, 'F');
  doc.setTextColor(245, 184, 46);
  doc.setFontSize(18);
  doc.text('GH LEAGUES', 14, 13);
  doc.setTextColor(245, 245, 247);
  doc.setFontSize(11);
  doc.text(title, 14, 21);
  doc.setTextColor(120, 120, 130);
  doc.setFontSize(8);
  doc.text(`Generated ${new Date().toLocaleString('en-IN')}`, doc.internal.pageSize.getWidth() - 14, 19, {
    align: 'right',
  });

  autoTable(doc, {
    head: [headers],
    body,
    startY: 34,
    theme: 'grid',
    headStyles: { fillColor: [24, 24, 30], textColor: [245, 184, 46], fontStyle: 'bold' },
    styles: { fontSize: 9, cellPadding: 3 },
  });

  doc.save(filename.endsWith('.pdf') ? filename : `${filename}.pdf`);
}
