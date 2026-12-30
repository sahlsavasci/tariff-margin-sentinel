'use client';

/**
 * Pemulihan jejak agen lewat polling `GET /api/agent-runs/latest` setiap 2 detik
 * selama status masih RUNNING (PRD 9.3, AC-14). Teks dari server selalu
 * dirender sebagai teks React (tidak pernah sebagai HTML).
 */

import { useEffect, useState } from 'react';

export const AGENT_RUN_POLL_INTERVAL_MS = 2000;

interface TraceEntry {
  event: string;
  data: Record<string, unknown>;
}

interface LatestRun {
  run_id: string;
  batch_id: string;
  simulation_id: string | null;
  status: 'RUNNING' | 'COMPLETED' | 'FAILED' | string;
  agent_mode: 'AGENT' | 'FALLBACK' | string;
  manager_instruction: string;
  executive_summary: string | null;
  error_code: string | null;
  duration_ms: number | null;
  trace: TraceEntry[];
}

const STATUS_LABEL: Record<string, string> = {
  RUNNING: 'Berjalan',
  COMPLETED: 'Selesai',
  FAILED: 'Gagal',
};

function traceDetail(entry: TraceEntry): string {
  const data = entry.data;
  if (typeof data.text === 'string') return data.text;
  if (typeof data.summary === 'string') return data.summary;
  if (typeof data.executive_summary === 'string') return data.executive_summary;
  if (typeof data.message === 'string') return data.message;
  if (typeof data.tool_name === 'string') return data.tool_name;
  return '';
}

export function AgentRunPoller() {
  const [run, setRun] = useState<LatestRun | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const controller = new AbortController();

    const poll = async (): Promise<void> => {
      try {
        const response = await fetch('/api/agent-runs/latest', {
          cache: 'no-store',
          signal: controller.signal,
        });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const body = (await response.json()) as { run?: LatestRun | null };
        if (cancelled) return;
        const nextRun = body.run ?? null;
        setRun(nextRun);
        setError(null);
        setLoading(false);
        if (nextRun?.status === 'RUNNING') {
          timer = setTimeout(() => {
            void poll();
          }, AGENT_RUN_POLL_INTERVAL_MS);
        }
      } catch {
        if (cancelled || controller.signal.aborted) return;
        setError('Gagal memuat jejak agen. Coba muat ulang halaman.');
        setLoading(false);
      }
    };

    void poll();
    return () => {
      cancelled = true;
      controller.abort();
      if (timer !== undefined) clearTimeout(timer);
    };
  }, []);

  if (loading) {
    return <p className="mt-2 text-sm text-[#475569]">Memuat jejak agen...</p>;
  }
  if (error) {
    return (
      <p role="alert" className="mt-2 text-sm font-medium text-[#B91C1C]">
        {error}
      </p>
    );
  }
  if (!run) {
    return (
      <p className="mt-2 text-sm text-[#475569]">
        Belum ada simulasi, pilih preset untuk memulai.
      </p>
    );
  }

  const statusLabel = STATUS_LABEL[run.status] ?? run.status;
  return (
    <div className="mt-2 space-y-2 text-sm">
      <p className="text-[#334155]">
        Status: <strong>{statusLabel}</strong> ({run.agent_mode})
        {run.error_code ? ` - ${run.error_code}` : ''}
      </p>
      {run.executive_summary ? (
        <p className="break-words text-[#334155]">{run.executive_summary}</p>
      ) : null}
      {run.trace.length > 0 ? (
        <ol className="space-y-1" aria-label="Jejak eksekusi agen">
          {run.trace.map((entry, index) => {
            const detail = traceDetail(entry);
            return (
              <li
                key={`${entry.event}-${index}`}
                className="break-words rounded border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-1 text-[#334155]"
              >
                <span className="font-mono text-xs font-semibold">{entry.event}</span>
                {detail ? <span> - {detail}</span> : null}
              </li>
            );
          })}
        </ol>
      ) : null}
    </div>
  );
}
