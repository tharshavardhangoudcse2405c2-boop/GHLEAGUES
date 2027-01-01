import { Download, Search, Trophy } from 'lucide-react';
import { useMemo, useState } from 'react';
import { exportRowsToCSV, exportRowsToExcel, exportTableToPDF } from '../lib/scoring';
import type { LeaderboardRow } from '../lib/types';

export function LeaderboardTable({
  rows,
  title = 'Tournament Leaderboard',
  compact = false,
}: {
  rows: LeaderboardRow[];
  title?: string;
  compact?: boolean;
}) {
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r) => r.teamName.toLowerCase().includes(q));
  }, [rows, search]);

  const toExportRows = () =>
    filtered.map((r) => ({
      Rank: r.rank,
      Team: r.teamName,
      Matches: r.matchesPlayed,
      Booyahs: r.booyahs,
      Kills: r.totalKills,
      'Placement Pts': r.placementPoints,
      'Kill Pts': r.killPoints,
      'Booyah Bonus': r.booyahPoints,
      'Total Pts': r.totalPoints,
    }));

  const handlePDF = () => {
    exportTableToPDF(
      `gh-leagues-${title.toLowerCase().replace(/\s+/g, '-')}.pdf`,
      title,
      ['Rank', 'Team', 'M', 'Booyah', 'Kills', 'Place Pts', 'Kill Pts', 'Bonus', 'Total'],
      filtered.map((r) => [
        r.rank,
        r.teamName,
        r.matchesPlayed,
        r.booyahs,
        r.totalKills,
        r.placementPoints,
        r.killPoints,
        r.booyahPoints,
        r.totalPoints,
      ]),
    );
  };

  return (
    <div className="bg-[#111114] border border-[#27272F] rounded-xl overflow-hidden">
      {!compact && (
        <div className="p-4 sm:p-5 border-b border-[#27272F] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-[#71717A] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search team name..."
              className="w-full pl-9 pr-3 py-2 bg-[#08080A] border border-[#27272F] rounded-lg text-sm text-[#F5F5F7] placeholder:text-[#71717A] focus:border-[#F5B82E] focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={!filtered.length}
              onClick={() => exportRowsToCSV('gh-leagues-leaderboard.csv', toExportRows())}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-[#17171C] border border-[#27272F] text-[#F5F5F7] rounded-lg hover:border-[#F5B82E]/50 disabled:opacity-40 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" /> CSV
            </button>
            <button
              type="button"
              disabled={!filtered.length}
              onClick={() => exportRowsToExcel('gh-leagues-leaderboard.xlsx', 'Leaderboard', toExportRows())}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-[#17171C] border border-[#27272F] text-[#F5F5F7] rounded-lg hover:border-[#F5B82E]/50 disabled:opacity-40 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" /> Excel
            </button>
            <button
              type="button"
              disabled={!filtered.length}
              onClick={handlePDF}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-[#F5B82E] text-[#08080A] rounded-lg hover:bg-[#E0A21B] disabled:opacity-40 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" /> PDF
            </button>
          </div>
        </div>
      )}

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-[#27272F] text-xs text-[#A1A1AA] bg-[#0C0C0F]">
              <th className="py-3 px-4 text-left font-medium">Rank</th>
              <th className="py-3 px-4 text-left font-medium">Team</th>
              <th className="py-3 px-3 text-right font-medium">Matches</th>
              <th className="py-3 px-3 text-right font-medium">Booyahs</th>
              <th className="py-3 px-3 text-right font-medium">Kills</th>
              {!compact && <th className="py-3 px-3 text-right font-medium">Place Pts</th>}
              {!compact && <th className="py-3 px-3 text-right font-medium">Kill Pts</th>}
              {!compact && <th className="py-3 px-3 text-right font-medium">Booyah Pts</th>}
              <th className="py-3 px-4 text-right font-medium text-[#F5B82E]">Total Pts</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={compact ? 6 : 9} className="py-12 px-4 text-center text-[#71717A]">
                  <Trophy className="w-7 h-7 mx-auto mb-2 opacity-40" />
                  <p className="text-sm">No official published match results yet.</p>
                </td>
              </tr>
            ) : (
              filtered.map((row) => {
                const rankColor =
                  row.rank === 1
                    ? 'text-[#F5B82E]'
                    : row.rank === 2
                      ? 'text-[#D4D4D8]'
                      : row.rank === 3
                        ? 'text-[#D97706]'
                        : 'text-[#A1A1AA]';
                const rowBg =
                  row.rank === 1
                    ? 'bg-[#F5B82E]/[0.06]'
                    : row.rank === 2
                      ? 'bg-white/[0.025]'
                      : row.rank === 3
                        ? 'bg-[#B45309]/[0.04]'
                        : 'hover:bg-[#17171C]';

                return (
                  <tr
                    key={row.teamId}
                    className={`border-b border-[#1E1E25] last:border-b-0 transition-colors ${rowBg}`}
                  >
                    <td className={`py-3 px-4 font-mono font-semibold tabular-nums ${rankColor}`}>
                      #{row.rank}
                    </td>
                    <td className="py-3 px-4 font-semibold text-[#F5F5F7] whitespace-nowrap">
                      {row.teamName}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-[#D4D4D8]">
                      {row.matchesPlayed}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-[#F5B82E]">
                      {row.booyahs}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-[#D4D4D8]">
                      {row.totalKills}
                    </td>
                    {!compact && (
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-[#A1A1AA]">
                        {row.placementPoints}
                      </td>
                    )}
                    {!compact && (
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-[#A1A1AA]">
                        {row.killPoints}
                      </td>
                    )}
                    {!compact && (
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-[#A1A1AA]">
                        {row.booyahPoints}
                      </td>
                    )}
                    <td className="py-3 px-4 text-right font-mono font-bold tabular-nums text-[#F5F5F7]">
                      {row.totalPoints}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
