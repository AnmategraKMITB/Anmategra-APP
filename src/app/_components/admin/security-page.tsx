'use client';

import { type ColumnDef, type SortingState } from '@tanstack/react-table';
import { useState } from 'react';
import { Button } from '~/components/ui/button';
import { Input } from '~/components/ui/input';
import { Textarea } from '~/components/ui/textarea';
import { cn } from '~/lib/utils';
import { api } from '~/trpc/react';

import { AdminDataTable } from './admin-data-table';
import { AdminPageHeader } from './admin-page-header';

const PAGE_SIZE = 25;
const NO_SORT: SortingState = [];
const STATUSES = ['open', 'triage', 'contained', 'closed'] as const;

const SEVERITY_STYLE: Record<string, string> = {
  critical: 'bg-red-100 text-red-800',
  high: 'bg-orange-100 text-orange-800',
  medium: 'bg-yellow-100 text-yellow-800',
  low: 'bg-blue-100 text-blue-800',
  info: 'bg-neutral-200 text-neutral-800',
};

function Severity({ value }: { value: string }) {
  return (
    <span
      className={cn(
        'rounded-full px-2 py-0.5 text-xs font-semibold',
        SEVERITY_STYLE[value] ?? SEVERITY_STYLE.info,
      )}
    >
      {value}
    </span>
  );
}

const when = (d: Date) => d.toLocaleString('id-ID');

type IncidentRow = {
  id: string;
  title: string;
  severity: string;
  status: string;
  ruleId: string;
  firstSeen: Date;
  eventCount: number;
  assigneeName: string | null;
};

type EventRow = {
  id: string;
  type: string;
  severity: string;
  ip: string | null;
  actorId: string | null;
  entity: string | null;
  requestId: string | null;
  created_at: Date;
};

function download(filename: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/markdown' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function IncidentDetail({ id, onClose }: { id: string; onClose: () => void }) {
  const utils = api.useUtils();
  const detail = api.security.incidentGet.useQuery({ id });
  const [notes, setNotes] = useState<string | null>(null);
  const [rootCause, setRootCause] = useState<string | null>(null);
  const [resolution, setResolution] = useState<string | null>(null);
  const update = api.security.incidentUpdate.useMutation({
    onSuccess: () => {
      void utils.security.incidentGet.invalidate({ id });
      void utils.security.incidentList.invalidate();
      void utils.security.summary.invalidate();
    },
  });
  const report = api.security.incidentReport.useQuery(
    { id },
    { enabled: false },
  );

  const incident = detail.data?.incident;
  if (!incident) return <p className="text-sm text-neutral-700">Memuat…</p>;
  const events = detail.data?.events ?? [];

  return (
    <div className="grid gap-4 rounded-[20px] border border-neutral-400 bg-neutral-50 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold">{incident.title}</h2>
          <p className="text-xs text-neutral-700">
            {incident.ruleId} · {incident.id} · {when(incident.firstSeen)}{' '}
            sampai {when(incident.lastSeen)}
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            size="sm"
            variant="dark_blue_outline"
            onClick={async () => {
              const r = await report.refetch();
              if (r.data) download(r.data.filename, r.data.markdown);
            }}
          >
            Ekspor laporan
          </Button>
          <Button size="sm" variant="ghost" onClick={onClose}>
            Tutup
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Severity value={incident.severity} />
        {STATUSES.map((s) => (
          <Button
            key={s}
            size="sm"
            variant={incident.status === s ? 'dark_blue' : 'dark_blue_outline'}
            disabled={update.isPending}
            onClick={() => update.mutate({ id, status: s })}
          >
            {s}
          </Button>
        ))}
        <Button
          size="sm"
          variant="ghost"
          disabled={update.isPending}
          onClick={() => update.mutate({ id, assignToMe: true })}
        >
          Ambil insiden
        </Button>
      </div>

      <pre className="overflow-x-auto rounded-xl bg-neutral-200 p-3 text-xs">
        {JSON.stringify(incident.indicators ?? {}, null, 2)}
      </pre>

      <div className="grid gap-3 md:grid-cols-3">
        {(
          [
            [
              'Catatan analis',
              notes ?? incident.notes ?? '',
              setNotes,
              'notes',
            ],
            [
              'Akar masalah',
              rootCause ?? incident.rootCause ?? '',
              setRootCause,
              'rootCause',
            ],
            [
              'Resolusi',
              resolution ?? incident.resolution ?? '',
              setResolution,
              'resolution',
            ],
          ] as const
        ).map(([label, value, set, key]) => (
          <label key={key} className="grid gap-1 text-sm">
            {label}
            <Textarea
              value={value}
              maxLength={4000}
              onChange={(e) => set(e.target.value)}
              onBlur={() => update.mutate({ id, [key]: value })}
            />
          </label>
        ))}
      </div>

      <div>
        <h3 className="mb-1 text-sm font-semibold">
          Event terkait ({events.length})
        </h3>
        <div className="max-h-64 overflow-auto text-xs">
          {events.map((e) => (
            <div
              key={e.id}
              className="flex flex-wrap gap-x-3 border-b border-neutral-300 py-1"
            >
              <span>{when(e.created_at)}</span>
              <span className="font-semibold">{e.type}</span>
              <span>{e.ip ?? '-'}</span>
              <span className="text-neutral-700">{e.entity ?? ''}</span>
              <span className="text-neutral-700">{e.requestId ?? ''}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function SecurityPage() {
  const utils = api.useUtils();
  const [tab, setTab] = useState<'incidents' | 'events'>('incidents');
  const [selected, setSelected] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState<(typeof STATUSES)[number] | undefined>();
  const [type, setType] = useState('');
  const [ip, setIp] = useState('');
  const [requestId, setRequestId] = useState('');

  const summary = api.security.summary.useQuery();
  const incidents = api.security.incidentList.useQuery(
    { page, pageSize: PAGE_SIZE, status },
    { enabled: tab === 'incidents' },
  );
  const events = api.security.eventList.useQuery(
    {
      page,
      pageSize: PAGE_SIZE,
      type: type.trim() || undefined,
      ip: ip.trim() || undefined,
      requestId: requestId.trim() || undefined,
    },
    { enabled: tab === 'events' },
  );
  const run = api.security.runDetection.useMutation({
    onSuccess: () => {
      void utils.security.invalidate();
    },
  });

  const incidentColumns: ColumnDef<IncidentRow>[] = [
    {
      id: 'sev',
      header: 'Severity',
      enableSorting: false,
      cell: ({ row }) => <Severity value={row.original.severity} />,
    },
    {
      id: 'title',
      header: 'Insiden',
      enableSorting: false,
      cell: ({ row }) => (
        <button
          type="button"
          className="text-left font-semibold underline-offset-2 hover:underline"
          onClick={() => setSelected(row.original.id)}
        >
          {row.original.title}
          <span className="block text-xs font-normal text-neutral-700">
            {row.original.ruleId} · {row.original.eventCount} event
          </span>
        </button>
      ),
    },
    {
      id: 'status',
      header: 'Status',
      enableSorting: false,
      cell: ({ row }) => row.original.status,
    },
    {
      id: 'assignee',
      header: 'Analis',
      enableSorting: false,
      cell: ({ row }) => row.original.assigneeName ?? '-',
    },
    {
      id: 'first',
      header: 'Pertama terlihat',
      enableSorting: false,
      cell: ({ row }) => (
        <span className="whitespace-nowrap text-xs">
          {when(row.original.firstSeen)}
        </span>
      ),
    },
  ];

  const eventColumns: ColumnDef<EventRow>[] = [
    {
      id: 'time',
      header: 'Waktu',
      enableSorting: false,
      cell: ({ row }) => (
        <span className="whitespace-nowrap text-xs">
          {when(row.original.created_at)}
        </span>
      ),
    },
    {
      id: 'sev',
      header: 'Severity',
      enableSorting: false,
      cell: ({ row }) => <Severity value={row.original.severity} />,
    },
    {
      id: 'type',
      header: 'Tipe',
      enableSorting: false,
      cell: ({ row }) => row.original.type,
    },
    {
      id: 'ip',
      header: 'IP',
      enableSorting: false,
      cell: ({ row }) => row.original.ip ?? '-',
    },
    {
      id: 'entity',
      header: 'Entitas',
      enableSorting: false,
      cell: ({ row }) => (
        <span className="text-xs">
          {row.original.entity ?? '-'}
          <span className="block text-neutral-700">
            {row.original.requestId ?? ''}
          </span>
        </span>
      ),
    },
  ];

  return (
    <div className="grid gap-4">
      <AdminPageHeader
        title="Keamanan"
        description="Event keamanan, insiden hasil deteksi D01–D07, triase, dan laporan."
        actions={
          <Button
            size="sm"
            variant="dark_blue_outline"
            disabled={run.isPending}
            onClick={() => run.mutate()}
          >
            Jalankan deteksi
          </Button>
        }
      />

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-[20px] border border-neutral-400 p-4">
          <p className="text-xs text-neutral-700">Insiden terbuka</p>
          <p className="text-3xl font-semibold">
            {summary.data?.openIncidents ?? '-'}
          </p>
        </div>
        <div className="rounded-[20px] border border-neutral-400 p-4 sm:col-span-2">
          <p className="text-xs text-neutral-700">Event 24 jam terakhir</p>
          <p className="mt-1 flex flex-wrap gap-2 text-xs">
            {(summary.data?.eventsByType ?? []).slice(0, 8).map((t) => (
              <span
                key={t.type}
                className="rounded-full bg-neutral-200 px-2 py-0.5"
              >
                {t.type}: <b>{t.n}</b>
              </span>
            ))}
            {summary.data?.eventsByType.length === 0 ? 'Tidak ada.' : null}
          </p>
        </div>
      </div>

      <div className="flex gap-2">
        {(['incidents', 'events'] as const).map((t) => (
          <Button
            key={t}
            size="sm"
            variant={tab === t ? 'dark_blue' : 'dark_blue_outline'}
            onClick={() => {
              setTab(t);
              setPage(1);
            }}
          >
            {t === 'incidents' ? 'Insiden' : 'Event'}
          </Button>
        ))}
      </div>

      {selected ? (
        <IncidentDetail id={selected} onClose={() => setSelected(null)} />
      ) : null}

      {tab === 'incidents' ? (
        <>
          <div className="flex flex-wrap gap-2">
            {[undefined, ...STATUSES].map((s) => (
              <Button
                key={s ?? 'all'}
                size="sm"
                variant={status === s ? 'dark_blue' : 'ghost'}
                onClick={() => {
                  setStatus(s);
                  setPage(1);
                }}
              >
                {s ?? 'semua'}
              </Button>
            ))}
          </div>
          <AdminDataTable
            columns={incidentColumns}
            data={(incidents.data?.rows ?? []) as IncidentRow[]}
            sorting={NO_SORT}
            onSortingChange={() => undefined}
            page={page}
            total={incidents.data?.total ?? 0}
            pageSize={PAGE_SIZE}
            onPageChange={setPage}
            loading={incidents.isLoading}
            error={incidents.isError ? incidents.error.message : null}
            empty="Belum ada insiden."
            rowKey={(row) => row.id}
          />
        </>
      ) : (
        <>
          <div className="grid gap-2 sm:grid-cols-3">
            <Input
              value={type}
              onChange={(e) => {
                setType(e.target.value);
                setPage(1);
              }}
              placeholder="Tipe (login_failure…)"
            />
            <Input
              value={ip}
              onChange={(e) => {
                setIp(e.target.value);
                setPage(1);
              }}
              placeholder="IP"
            />
            <Input
              value={requestId}
              onChange={(e) => {
                setRequestId(e.target.value);
                setPage(1);
              }}
              placeholder="Request ID"
            />
          </div>
          <AdminDataTable
            columns={eventColumns}
            data={(events.data?.rows ?? []) as EventRow[]}
            sorting={NO_SORT}
            onSortingChange={() => undefined}
            page={page}
            total={events.data?.total ?? 0}
            pageSize={PAGE_SIZE}
            onPageChange={setPage}
            loading={events.isLoading}
            error={events.isError ? events.error.message : null}
            empty="Belum ada event."
            rowKey={(row) => row.id}
          />
        </>
      )}
    </div>
  );
}
