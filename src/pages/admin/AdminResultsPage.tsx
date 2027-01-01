import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { Calculator, CheckCircle2, Crosshair, Image as ImageIcon, Plus, Save, Trash2, Upload } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { AdminLayout } from '../../components/AdminLayout';
import { useAuth } from '../../context/AuthContext';
import { logAdminAction } from '../../lib/adminAudit';
import { db } from '../../lib/firebase';
import { prepareUploadedImage } from '../../lib/media';
import { DEFAULT_SCORING_RULES, calculateMatchScore } from '../../lib/scoring';
import type {
  Match,
  MatchResult,
  MatchResultScreenshot,
  PlayerMatchStat,
  ScoringRules,
  Team,
  Tournament,
} from '../../lib/types';

interface DraftRow {
  rowKey: string;
  existingId?: string;
  teamId: string;
  teamName: string;
  placement: number;
  kills: number;
  booyah: boolean;
}

interface DraftPlayerStat {
  rowKey: string;
  existingId?: string;
  teamId: string;
  teamName: string;
  playerName: string;
  freeFireUid: string;
  publicUid: boolean;
  kills: number;
}

export function AdminResultsPage() {
  const { user, getIdToken } = useAuth();
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [matches, setMatches] = useState<Match[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [selectedTournamentId, setSelectedTournamentId] = useState('');
  const [selectedMatchId, setSelectedMatchId] = useState('');
  const [rows, setRows] = useState<DraftRow[]>([]);
  const [playerRows, setPlayerRows] = useState<DraftPlayerStat[]>([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);

  // Official Result Screenshot state
  const shotInputRef = useRef<HTMLInputElement | null>(null);
  const [shotDataUrl, setShotDataUrl] = useState('');
  const [shotFileName, setShotFileName] = useState('');
  const [shotMimeType, setShotMimeType] = useState('image/webp');
  const [shotRemoved, setShotRemoved] = useState(false);
  const [hadExistingShot, setHadExistingShot] = useState(false);
  const [uploadingShot, setUploadingShot] = useState(false);

  useEffect(() => {
    Promise.all([
      getDocs(query(collection(db, 'tournaments'), limit(50))),
      getDocs(query(collection(db, 'matches'), limit(100))),
      getDocs(query(collection(db, 'teams'), limit(100))),
    ]).then(([tSnap, mSnap, tmSnap]) => {
      const tList = tSnap.docs.map((d) => ({ id: d.id, ...d.data() }) as Tournament);
      const mList = mSnap.docs.map((d) => ({ id: d.id, ...d.data() }) as Match);
      const tmList = tmSnap.docs.map((d) => ({ id: d.id, ...d.data() }) as Team);
      setTournaments(tList);
      setMatches(mList);
      setTeams(tmList);
      if (tList.length) {
        setSelectedTournamentId(tList[0].id);
        const firstMatch = mList.find((m) => m.tournamentId === tList[0].id);
        if (firstMatch) setSelectedMatchId(firstMatch.id);
      }
    });
  }, []);

  const filteredMatches = useMemo(
    () => matches.filter((m) => m.tournamentId === selectedTournamentId).sort((a, b) => a.matchNumber - b.matchNumber),
    [matches, selectedTournamentId],
  );

  const activeTournament = tournaments.find((t) => t.id === selectedTournamentId);
  const activeMatch = matches.find((m) => m.id === selectedMatchId);
  const rules: ScoringRules = activeTournament?.scoringRules || DEFAULT_SCORING_RULES;

  // Load existing results, verified player stats, and official screenshot for selected match
  useEffect(() => {
    if (!selectedMatchId) {
      setRows([]);
      setPlayerRows([]);
      setShotDataUrl('');
      setShotFileName('');
      setHadExistingShot(false);
      setShotRemoved(false);
      return;
    }

    let active = true;
    Promise.all([
      getDocs(query(collection(db, 'matchResults'), where('matchId', '==', selectedMatchId), limit(48))),
      getDocs(query(collection(db, 'playerMatchStats'), where('matchId', '==', selectedMatchId), limit(120))),
      getDoc(doc(db, 'matchResultScreenshots', selectedMatchId)),
    ]).then(([rSnap, pSnap, sSnap]) => {
      if (!active) return;
      const existing = rSnap.docs
        .map((d) => ({ id: d.id, ...d.data() }) as MatchResult)
        .sort((a, b) => a.placement - b.placement);
      setRows(
        existing.map((r) => ({
          rowKey: r.id,
          existingId: r.id,
          teamId: r.teamId,
          teamName: r.teamName,
          placement: r.placement,
          kills: r.kills,
          booyah: r.booyah,
        })),
      );

      const pExisting = pSnap.docs
        .map((d) => ({ id: d.id, ...d.data() }) as PlayerMatchStat)
        .sort((a, b) => b.kills - a.kills);
      setPlayerRows(
        pExisting.map((p) => ({
          rowKey: p.id,
          existingId: p.id,
          teamId: p.teamId,
          teamName: p.teamName,
          playerName: p.playerName,
          freeFireUid: p.freeFireUid || '',
          publicUid: Boolean(p.publicUid),
          kills: p.kills,
        })),
      );

      if (sSnap.exists()) {
        const shot = sSnap.data() as MatchResultScreenshot;
        setShotDataUrl(shot.imageDataUrl);
        setShotFileName(shot.fileName);
        setShotMimeType(shot.mimeType);
        setHadExistingShot(true);
        setShotRemoved(false);
      } else {
        setShotDataUrl('');
        setShotFileName('');
        setHadExistingShot(false);
        setShotRemoved(false);
      }
    });

    return () => {
      active = false;
    };
  }, [selectedMatchId]);

  const addRow = () => {
    const unusedTeam = teams.find((t) => !rows.some((r) => r.teamId === t.id)) || teams[0];
    if (!unusedTeam) {
      setError('Create or register at least one team before entering results.');
      return;
    }
    const nextPos = rows.length + 1;
    setRows((prev) => [
      ...prev,
      {
        rowKey: `draft_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        teamId: unusedTeam.id,
        teamName: unusedTeam.name,
        placement: nextPos,
        kills: 0,
        booyah: nextPos === 1 && !prev.some((r) => r.booyah),
      },
    ]);
  };

  const updateRow = (rowKey: string, patch: Partial<DraftRow>) => {
    setRows((prev) =>
      prev.map((r) => {
        if (r.rowKey !== rowKey) {
          if (patch.booyah === true) return { ...r, booyah: false };
          return r;
        }
        if (patch.teamId) {
          const tm = teams.find((t) => t.id === patch.teamId);
          return { ...r, ...patch, teamName: tm?.name || r.teamName };
        }
        return { ...r, ...patch };
      }),
    );
  };

  const removeRow = async (row: DraftRow) => {
    if (row.existingId) {
      await deleteDoc(doc(db, 'matchResults', row.existingId));
    }
    setRows((prev) => prev.filter((r) => r.rowKey !== row.rowKey));
  };

  const addPlayerRow = () => {
    const defaultTeam = rows[0]
      ? teams.find((t) => t.id === rows[0].teamId) || teams[0]
      : teams[0];
    if (!defaultTeam) {
      setError('Add a team before recording verified player kills.');
      return;
    }
    setPlayerRows((prev) => [
      ...prev,
      {
        rowKey: `pstat_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        teamId: defaultTeam.id,
        teamName: defaultTeam.name,
        playerName: '',
        freeFireUid: '',
        publicUid: false,
        kills: 0,
      },
    ]);
  };

  const updatePlayerRow = (rowKey: string, patch: Partial<DraftPlayerStat>) => {
    setPlayerRows((prev) =>
      prev.map((p) => {
        if (p.rowKey !== rowKey) return p;
        if (patch.teamId) {
          const tm = teams.find((t) => t.id === patch.teamId);
          return { ...p, ...patch, teamName: tm?.name || p.teamName };
        }
        return { ...p, ...patch };
      }),
    );
  };

  const removePlayerRow = async (row: DraftPlayerStat) => {
    if (row.existingId) {
      await deleteDoc(doc(db, 'playerMatchStats', row.existingId));
    }
    setPlayerRows((prev) => prev.filter((p) => p.rowKey !== row.rowKey));
  };

  const handleShotChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setUploadingShot(true);
    try {
      const prepared = await prepareUploadedImage(file, { maxDim: 1400 });
      setShotDataUrl(prepared.dataUrl);
      setShotFileName(prepared.fileName);
      setShotMimeType(prepared.mimeType);
      setShotRemoved(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to process screenshot.');
    } finally {
      setUploadingShot(false);
      if (shotInputRef.current) shotInputRef.current.value = '';
    }
  };

  const computedRows = useMemo(
    () =>
      rows
        .map((r) => ({
          ...r,
          ...calculateMatchScore(r.placement, r.kills, r.booyah, rules),
        }))
        .sort((a, b) => b.totalPoints - a.totalPoints || a.placement - b.placement),
    [rows, rules],
  );

  const validateAndSave = async (status: 'draft' | 'published') => {
    setError('');
    setNotice('');
    if (!user || !activeTournament || !activeMatch) {
      setError('Select a tournament and match first.');
      return;
    }
    if (rows.length === 0) {
      setError('Add at least one team result row.');
      return;
    }

    const seenTeams = new Set<string>();
    const seenPlacements = new Set<number>();
    let booyahCount = 0;
    for (const r of rows) {
      if (r.kills < 0) {
        setError('Kills cannot be negative.');
        return;
      }
      if (seenTeams.has(r.teamId)) {
        setError(`Duplicate team entry detected: ${r.teamName}`);
        return;
      }
      seenTeams.add(r.teamId);
      if (seenPlacements.has(r.placement)) {
        setError(`Multiple teams cannot share placement #${r.placement}.`);
        return;
      }
      seenPlacements.add(r.placement);
      if (r.booyah) booyahCount += 1;
    }
    if (booyahCount > 1) {
      setError('Only one team can receive Booyah per match.');
      return;
    }

    const validPlayerRows = playerRows.filter((p) => p.playerName.trim().length > 0);
    for (const p of validPlayerRows) {
      if (p.kills < 0) {
        setError(`Player "${p.playerName}" kills cannot be negative.`);
        return;
      }
    }

    setSaving(true);
    try {
      const token = await getIdToken();
      let authoritativeResults = computedRows;
      if (token) {
        const resp = await fetch('/api/scoring/calculate', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            scoringRules: rules,
            entries: rows.map((r) => ({
              teamId: r.teamId,
              teamName: r.teamName,
              placement: Number(r.placement),
              kills: Number(r.kills),
              booyah: Boolean(r.booyah),
            })),
          }),
        });
        const data = await resp.json();
        if (!resp.ok) {
          setError(data.error || 'Server scoring validation failed.');
          setSaving(false);
          return;
        }
        authoritativeResults = data.results.map((calc: MatchResult) => {
          const orig = rows.find((r) => r.teamId === calc.teamId);
          return { ...orig, ...calc };
        });
      }

      const batch = writeBatch(db);
      const now = new Date().toISOString();

      for (const r of authoritativeResults) {
        const teamMeta = teams.find((t) => t.id === r.teamId);
        const docId = `${activeMatch.id}_${r.teamId}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
        const payload: Record<string, unknown> = {
          tournamentId: activeTournament.id,
          tournamentName: activeTournament.name,
          matchId: activeMatch.id,
          matchNumber: activeMatch.matchNumber,
          map: activeMatch.map,
          teamId: r.teamId,
          teamName: r.teamName,
          placement: Number(r.placement),
          kills: Number(r.kills),
          booyah: Boolean(r.booyah),
          placementPoints: r.placementPoints,
          killPoints: r.killPoints,
          booyahPoints: r.booyahPoints,
          totalPoints: r.totalPoints,
          status,
          enteredBy: user.uid,
          updatedAt: now,
        };
        if (teamMeta?.logoUrl) {
          payload.teamLogoUrl = teamMeta.logoUrl.slice(0, 500);
        }
        batch.set(doc(db, 'matchResults', docId), payload);
      }

      // Save verified player-level stats (only when explicitly entered by admin)
      for (let i = 0; i < validPlayerRows.length; i += 1) {
        const p = validPlayerRows[i];
        const safeName = p.playerName.trim().toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 20) || `p${i}`;
        const statId = p.existingId || `${activeMatch.id}_${p.teamId}_${safeName}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
        const statPayload: Record<string, unknown> = {
          tournamentId: activeTournament.id,
          tournamentName: activeTournament.name,
          matchId: activeMatch.id,
          matchNumber: activeMatch.matchNumber,
          teamId: p.teamId,
          teamName: p.teamName,
          playerName: p.playerName.trim().slice(0, 60),
          publicUid: Boolean(p.publicUid),
          kills: Math.max(0, Math.floor(Number(p.kills))),
          status,
          enteredBy: user.uid,
          updatedAt: now,
        };
        if (p.publicUid && p.freeFireUid.trim()) {
          statPayload.freeFireUid = p.freeFireUid.trim().slice(0, 32);
        }
        batch.set(doc(db, 'playerMatchStats', statId), statPayload);
      }

      await batch.commit();

      // Save or remove official match result screenshot
      if (shotDataUrl && !shotRemoved) {
        await setDoc(doc(db, 'matchResultScreenshots', activeMatch.id), {
          matchId: activeMatch.id,
          tournamentId: activeTournament.id,
          imageDataUrl: shotDataUrl,
          mimeType: shotMimeType || 'image/webp',
          fileName: (shotFileName || 'match-result.webp').slice(0, 100),
          published: status === 'published',
          uploadedBy: user.uid,
          updatedAt: now,
        });
        setHadExistingShot(true);
      } else if (hadExistingShot && shotRemoved) {
        await deleteDoc(doc(db, 'matchResultScreenshots', activeMatch.id));
        setHadExistingShot(false);
      }

      if (status === 'published') {
        await updateDoc(doc(db, 'matches', activeMatch.id), { status: 'Results Published' });

        for (const r of authoritativeResults) {
          const teamResSnap = await getDocs(
            query(
              collection(db, 'matchResults'),
              where('teamId', '==', r.teamId),
              where('status', '==', 'published'),
              limit(200),
            ),
          );
          const allRes = teamResSnap.docs.map((d) => d.data() as MatchResult);
          await updateDoc(doc(db, 'teams', r.teamId), {
            matchesPlayed: allRes.length,
            booyahs: allRes.filter((x) => x.booyah).length,
            totalKills: allRes.reduce((s, x) => s + x.kills, 0),
            totalPoints: allRes.reduce((s, x) => s + x.totalPoints, 0),
            updatedAt: now,
          });
        }
      }

      await logAdminAction(
        status === 'published' ? 'PUBLISH_RESULTS' : 'SAVE_RESULTS_DRAFT',
        'matchResult',
        `${status === 'published' ? 'Published' : 'Saved draft'} results for ${activeTournament.name} Match #${activeMatch.matchNumber} (${authoritativeResults.length} teams, ${validPlayerRows.length} verified players)`,
        activeMatch.id,
      );

      setNotice(
        status === 'published'
          ? 'Official match results published. Standings, Team Performance, Top Fraggers, and Booyah Records updated automatically.'
          : 'Draft match results saved. Drafts remain hidden from the public Results page.',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save match results.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <AdminLayout title="Automatic Scoring & Match Results">
      <div className="space-y-6">
        <div className="bg-[#111114] border border-[#27272F] rounded-xl p-6 grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
          <div>
            <label className="block text-xs text-[#A1A1AA] mb-1.5">Tournament</label>
            <select
              value={selectedTournamentId}
              onChange={(e) => {
                const tid = e.target.value;
                setSelectedTournamentId(tid);
                const firstM = matches.find((m) => m.tournamentId === tid);
                setSelectedMatchId(firstM?.id || '');
              }}
              className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm"
            >
              {tournaments.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </div>

          <div>
            <label className="block text-xs text-[#A1A1AA] mb-1.5">Match</label>
            <select
              value={selectedMatchId}
              onChange={(e) => setSelectedMatchId(e.target.value)}
              className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm"
            >
              <option value="">Select match...</option>
              {filteredMatches.map((m) => (
                <option key={m.id} value={m.id}>Match #{m.matchNumber} — {m.map} ({m.status})</option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={addRow}
            disabled={!selectedMatchId}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-[#17171C] border border-[#27272F] hover:border-[#F5B82E] rounded-lg text-sm font-medium disabled:opacity-40"
          >
            <Plus className="w-4 h-4 text-[#F5B82E]" /> Add Team Row
          </button>
        </div>

        {/* Formula Banner */}
        <div className="bg-[#0C0C0F] border border-[#27272F] rounded-xl px-5 py-3.5 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-[#A1A1AA]">
          <span className="inline-flex items-center gap-1.5 text-[#F5B82E] font-semibold">
            <Calculator className="w-4 h-4" /> Formula
          </span>
          <span>1st = {rules.placementPoints['1'] ?? 12} · 2nd = {rules.placementPoints['2'] ?? 9} · 3rd = {rules.placementPoints['3'] ?? 8}</span>
          <span>1 Kill = {rules.killPointsPerKill} pt</span>
          <span>Booyah Bonus = +{rules.booyahBonus} pts</span>
          <span className="text-[#F5F5F7]">Total = Placement + Kills + Booyah Bonus</span>
        </div>

        {error && <div className="p-3 rounded-lg bg-[#DC2626]/15 border border-[#DC2626]/30 text-sm text-[#FCA5A5]">{error}</div>}
        {notice && <div className="p-3 rounded-lg bg-[#F5B82E]/15 border border-[#F5B82E]/30 text-sm text-[#FDE68A]">{notice}</div>}

        {/* Team Match Results Table */}
        <div className="bg-[#111114] border border-[#27272F] rounded-xl overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[#27272F] bg-[#0C0C0F] text-xs text-[#A1A1AA]">
                <th className="py-3 px-3 text-left">Rank</th>
                <th className="py-3 px-3 text-left">Team Name</th>
                <th className="py-3 px-3 text-center">Position</th>
                <th className="py-3 px-3 text-center">Kills</th>
                <th className="py-3 px-3 text-center">Booyah</th>
                <th className="py-3 px-3 text-right">Place Pts</th>
                <th className="py-3 px-3 text-right">Kill Pts</th>
                <th className="py-3 px-3 text-right">Bonus</th>
                <th className="py-3 px-3 text-right text-[#F5B82E]">Total Pts</th>
                <th className="py-3 px-3 text-right">Remove</th>
              </tr>
            </thead>
            <tbody>
              {computedRows.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-12 text-center text-[#71717A]">
                    Select a match and click &ldquo;Add Team Row&rdquo; to calculate Free Fire scores automatically.
                  </td>
                </tr>
              ) : (
                computedRows.map((row, idx) => (
                  <tr key={row.rowKey} className="border-b border-[#1E1E25] last:border-b-0">
                    <td className="py-2.5 px-3 font-mono text-[#A1A1AA]">#{idx + 1}</td>
                    <td className="py-2.5 px-3">
                      <select
                        value={row.teamId}
                        onChange={(e) => updateRow(row.rowKey, { teamId: e.target.value })}
                        className="px-2.5 py-1.5 bg-[#08080A] border border-[#27272F] rounded text-sm text-[#F5F5F7]"
                      >
                        {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                      </select>
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      <input
                        type="number"
                        min={1}
                        max={48}
                        value={row.placement}
                        onChange={(e) => updateRow(row.rowKey, { placement: Number(e.target.value) })}
                        className="w-16 text-center px-2 py-1.5 bg-[#08080A] border border-[#27272F] rounded font-mono"
                      />
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={row.kills}
                        onChange={(e) => updateRow(row.rowKey, { kills: Math.max(0, Number(e.target.value)) })}
                        className="w-16 text-center px-2 py-1.5 bg-[#08080A] border border-[#27272F] rounded font-mono"
                      />
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      <input
                        type="checkbox"
                        checked={row.booyah}
                        onChange={(e) => updateRow(row.rowKey, { booyah: e.target.checked })}
                        className="w-4 h-4 accent-[#F5B82E] cursor-pointer"
                      />
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#D4D4D8]">{row.placementPoints}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#D4D4D8]">{row.killPoints}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#F5B82E]">{row.booyahPoints}</td>
                    <td className="py-2.5 px-3 text-right font-mono font-bold tabular-nums text-[#F5F5F7] text-base">{row.totalPoints}</td>
                    <td className="py-2.5 px-3 text-right">
                      <button type="button" onClick={() => removeRow(row)} className="p-1.5 text-[#71717A] hover:text-[#EF4444]">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Optional Official Result Screenshot */}
        <div className="bg-[#111114] border border-[#27272F] rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <ImageIcon className="w-5 h-5 text-[#F5B82E]" />
              <div>
                <h2 className="font-display text-xl font-bold text-[#F5F5F7]">Official Match Result Screenshot</h2>
                <p className="text-xs text-[#71717A]">Optional · Published publicly inside the expandable Match Detail View.</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <input
                ref={shotInputRef}
                type="file"
                accept="image/png,image/jpeg,image/jpg,image/webp"
                onChange={handleShotChange}
                className="hidden"
              />
              <button
                type="button"
                disabled={!selectedMatchId || uploadingShot}
                onClick={() => shotInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#17171C] border border-[#27272F] hover:border-[#F5B82E] rounded-lg disabled:opacity-40"
              >
                <Upload className="w-3.5 h-3.5 text-[#F5B82E]" />
                {uploadingShot ? 'Processing...' : shotDataUrl && !shotRemoved ? 'Replace Screenshot' : 'Upload Screenshot'}
              </button>
              {shotDataUrl && !shotRemoved && (
                <button
                  type="button"
                  onClick={() => {
                    setShotDataUrl('');
                    setShotFileName('');
                    setShotRemoved(true);
                  }}
                  className="inline-flex items-center gap-1 px-3 py-2 text-xs text-[#EF4444] border border-[#DC2626]/30 rounded-lg hover:bg-[#DC2626]/10"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Remove
                </button>
              )}
            </div>
          </div>

          {shotDataUrl && !shotRemoved && (
            <div className="bg-[#08080A] border border-[#27272F] rounded-lg p-3 flex flex-col sm:flex-row items-center gap-4">
              <img src={shotDataUrl} alt="Official match result preview" className="h-28 w-auto rounded object-contain border border-[#1E1E25]" />
              <div className="text-xs text-[#A1A1AA]">
                <div className="text-[#F5F5F7] font-medium">{shotFileName || 'result-screenshot.webp'}</div>
                <div className="mt-0.5">Visibility follows match status (hidden while draft, public once published).</div>
              </div>
            </div>
          )}
        </div>

        {/* Optional Verified Player Kills (powers Top Fraggers) */}
        <div className="bg-[#111114] border border-[#27272F] rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#27272F] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Crosshair className="w-5 h-5 text-[#F5B82E]" />
              <div>
                <h2 className="font-display text-xl font-bold text-[#F5F5F7]">Verified Player Kills (Top Fraggers)</h2>
                <p className="text-xs text-[#71717A]">Optional · Only verified entries entered here appear in public Top Fraggers. Never inferred from team totals.</p>
              </div>
            </div>
            <button
              type="button"
              disabled={!selectedMatchId}
              onClick={addPlayerRow}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#17171C] border border-[#27272F] hover:border-[#F5B82E] rounded-lg disabled:opacity-40"
            >
              <Plus className="w-3.5 h-3.5 text-[#F5B82E]" /> Add Player Stat
            </button>
          </div>
          {playerRows.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[#1E1E25] bg-[#0C0C0F] text-xs text-[#A1A1AA]">
                    <th className="py-2.5 px-3 text-left">Team</th>
                    <th className="py-2.5 px-3 text-left">Player Name</th>
                    <th className="py-2.5 px-3 text-left">Free Fire UID</th>
                    <th className="py-2.5 px-3 text-center">Public UID</th>
                    <th className="py-2.5 px-3 text-center">Kills</th>
                    <th className="py-2.5 px-3 text-right">Remove</th>
                  </tr>
                </thead>
                <tbody>
                  {playerRows.map((p) => (
                    <tr key={p.rowKey} className="border-b border-[#1E1E25] last:border-b-0">
                      <td className="py-2.5 px-3">
                        <select
                          value={p.teamId}
                          onChange={(e) => updatePlayerRow(p.rowKey, { teamId: e.target.value })}
                          className="px-2.5 py-1.5 bg-[#08080A] border border-[#27272F] rounded text-xs"
                        >
                          {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                        </select>
                      </td>
                      <td className="py-2.5 px-3">
                        <input
                          value={p.playerName}
                          onChange={(e) => updatePlayerRow(p.rowKey, { playerName: e.target.value })}
                          placeholder="In-game name"
                          className="px-2.5 py-1.5 bg-[#08080A] border border-[#27272F] rounded text-xs w-40"
                        />
                      </td>
                      <td className="py-2.5 px-3">
                        <input
                          value={p.freeFireUid}
                          onChange={(e) => updatePlayerRow(p.rowKey, { freeFireUid: e.target.value })}
                          placeholder="Optional UID"
                          className="px-2.5 py-1.5 bg-[#08080A] border border-[#27272F] rounded text-xs font-mono w-32"
                        />
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <input
                          type="checkbox"
                          checked={p.publicUid}
                          onChange={(e) => updatePlayerRow(p.rowKey, { publicUid: e.target.checked })}
                          className="w-4 h-4 accent-[#F5B82E] cursor-pointer"
                        />
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <input
                          type="number"
                          min={0}
                          max={100}
                          value={p.kills}
                          onChange={(e) => updatePlayerRow(p.rowKey, { kills: Math.max(0, Number(e.target.value)) })}
                          className="w-16 text-center px-2 py-1.5 bg-[#08080A] border border-[#27272F] rounded font-mono text-xs"
                        />
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <button type="button" onClick={() => removePlayerRow(p)} className="p-1.5 text-[#71717A] hover:text-[#EF4444]">
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="flex flex-wrap justify-end gap-3">
          <button
            type="button"
            disabled={saving || !computedRows.length}
            onClick={() => validateAndSave('draft')}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#17171C] border border-[#27272F] text-[#F5F5F7] font-semibold text-sm rounded-lg hover:border-[#F5B82E] disabled:opacity-40"
          >
            <Save className="w-4 h-4" /> Save Draft
          </button>
          <button
            type="button"
            disabled={saving || !computedRows.length}
            onClick={() => validateAndSave('published')}
            className="inline-flex items-center gap-2 px-6 py-2.5 bg-[#F5B82E] text-[#08080A] font-semibold text-sm rounded-lg hover:bg-[#E0A21B] disabled:opacity-40"
          >
            <CheckCircle2 className="w-4 h-4" /> {saving ? 'Publishing...' : 'Publish Official Results'}
          </button>
        </div>
      </div>
    </AdminLayout>
  );
}
