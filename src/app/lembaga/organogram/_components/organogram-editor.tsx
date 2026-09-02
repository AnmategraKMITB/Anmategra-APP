// PROTOTYPE (throwaway).
'use client';

import {
  DndContext,
  type DragEndEvent,
  type DragStartEvent,
  MouseSensor,
  TouchSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import { useMemo, useRef, useState } from 'react';
import { Button } from '~/components/ui/button';
import { useToast } from '~/hooks/use-toast';
import { type OrganogramNode } from '~/server/api/types/organogram.type';
import { api } from '~/trpc/react';

import { AssignMemberDialog } from './assign-member-dialog';
import { ChangeKindDialog } from './change-kind-dialog';
import { CreateNodeDialog } from './create-node-dialog';
import { OrgNode } from './org-node';

export function OrganogramEditor({ lembagaId }: { lembagaId: string }) {
  const { toast } = useToast();
  const utils = api.useUtils();
  const treeQuery = api.organogram.getTree.useQuery({ lembagaId });
  const membersQuery = api.organogram.listLembagaMembers.useQuery({
    lembagaId,
  });

  const invalidate = () => utils.organogram.getTree.invalidate({ lembagaId });

  const onErr = (err: { message: string }) =>
    toast({ title: 'Gagal', description: err.message, variant: 'destructive' });

  const createUnit = api.organogram.createUnit.useMutation({
    onSuccess: invalidate,
    onError: onErr,
  });
  const moveUnit = api.organogram.moveUnit.useMutation({
    onSuccess: invalidate,
    onError: onErr,
  });
  const changeKind = api.organogram.changeKind.useMutation({
    onSuccess: invalidate,
    onError: onErr,
  });
  const deleteUnit = api.organogram.deleteUnit.useMutation({
    onSuccess: invalidate,
    onError: onErr,
  });
  const assignMember = api.organogram.assignMember.useMutation({
    onSuccess: invalidate,
    onError: onErr,
  });
  const unassignMember = api.organogram.unassignMember.useMutation({
    onSuccess: invalidate,
    onError: onErr,
  });

  const [createTarget, setCreateTarget] = useState<{
    parentId: string;
    fixedKind: 'unit' | 'posisi';
  } | null>(null);
  const [assignTarget, setAssignTarget] = useState<OrganogramNode | null>(
    null,
  );
  const [kindTarget, setKindTarget] = useState<OrganogramNode | null>(null);
  const [activeDragId, setActiveDragId] = useState<string | null>(null);

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 8 } }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 100, tolerance: 5 },
    }),
  );

  const nodes = treeQuery.data?.nodes ?? [];
  const byId = useMemo(
    () => Object.fromEntries(nodes.map((n) => [n.id, n])),
    [nodes],
  );
  const childrenById = useMemo(() => {
    const map: Record<string, OrganogramNode[]> = {};
    for (const n of nodes) {
      const key = n.parentId ?? '__root__';
      (map[key] ??= []).push(n);
    }
    return map;
  }, [nodes]);
  const roots = (childrenById.__root__ ?? []).slice().sort(
    (a, b) => a.sortOrder - b.sortOrder,
  );

  // NOTE (prototype simplification): drag = reparent only (drop node onto
  // another unit node = becomes its last child). Sibling reordering is done
  // via the ↑/↓ buttons rather than full position-aware drag, to keep this
  // prototype's scope bounded — see report for why.
  const handleDragEnd = (e: DragEndEvent) => {
    setActiveDragId(null);
    const overId = e.over?.id;
    if (!overId || typeof overId !== 'string') return;
    const draggedId = e.active.id as string;
    if (draggedId === overId) return;
    const target = byId[overId];
    if (!target || target.kind === 'posisi') return; // invalid drop target
    const siblingCount = (childrenById[overId] ?? []).length;
    moveUnit.mutate({
      lembagaId,
      unitId: draggedId,
      newParentId: overId,
      newSortOrder: siblingCount,
    });
  };

  const handleReorder = (
    node: OrganogramNode,
    direction: 'up' | 'down',
    siblings: OrganogramNode[],
  ) => {
    const idx = siblings.findIndex((s) => s.id === node.id);
    const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (swapIdx < 0 || swapIdx >= siblings.length) return;
    const other = siblings[swapIdx];
    if (!other) return;
    moveUnit.mutate({
      lembagaId,
      unitId: node.id,
      newParentId: node.parentId,
      newSortOrder: other.sortOrder,
    });
    moveUnit.mutate({
      lembagaId,
      unitId: other.id,
      newParentId: other.parentId,
      newSortOrder: node.sortOrder,
    });
  };

  const canvasRef = useRef<HTMLDivElement>(null);
  const [exporting, setExporting] = useState(false);
  const handleExportPng = async () => {
    if (!canvasRef.current) return;
    setExporting(true);
    try {
      const { toPng } = await import('html-to-image');
      const dataUrl = await toPng(canvasRef.current, {
        backgroundColor: '#ffffff',
        pixelRatio: 2,
      });
      const link = document.createElement('a');
      link.download = 'organogram.png';
      link.href = dataUrl;
      link.click();
    } catch (err) {
      toast({
        title: 'Gagal export PNG',
        description: err instanceof Error ? err.message : 'unknown error',
        variant: 'destructive',
      });
    } finally {
      setExporting(false);
    }
  };

  if (treeQuery.isLoading) return <p>Memuat...</p>;
  if (treeQuery.error) {
    return (
      <p className="text-destructive">
        Gagal memuat: {treeQuery.error.message}
      </p>
    );
  }

  return (
    <div>
      <div className="mb-4 flex items-center gap-2">
        <Button
          onClick={() => setCreateTarget({ parentId: '', fixedKind: 'unit' })}
        >
          + Bidang Root
        </Button>
        <Button variant="outline" disabled={exporting} onClick={handleExportPng}>
          {exporting ? 'Mengekspor...' : 'Export PNG'}
        </Button>
      </div>

      <DndContext
        sensors={sensors}
        onDragStart={(e: DragStartEvent) => setActiveDragId(e.active.id as string)}
        onDragEnd={handleDragEnd}
        onDragCancel={() => setActiveDragId(null)}
      >
        <div ref={canvasRef} className="overflow-x-auto bg-white p-8">
          {roots.length === 0 && (
            <p className="text-sm text-muted-foreground">
              Belum ada struktur — mulai dengan &quot;+ Bidang Root&quot; atau jalankan
              seed prototype.
            </p>
          )}
          <div className="flex w-fit min-w-full items-start justify-center gap-12">
            {roots.map((node) => (
              <OrgNode
                key={node.id}
                node={node}
                childrenById={childrenById}
                canReparent={true}
                activeDragId={activeDragId}
                onAddUnit={(parentId) =>
                  setCreateTarget({ parentId, fixedKind: 'unit' })
                }
                onAddPosisi={(parentId) =>
                  setCreateTarget({ parentId, fixedKind: 'posisi' })
                }
                onAssign={(unitId) => {
                  const n = byId[unitId];
                  if (n) setAssignTarget(n);
                }}
                onChangeKind={(n) => setKindTarget(n)}
                onDelete={(unitId) =>
                  deleteUnit.mutate({ lembagaId, unitId })
                }
                onReorder={handleReorder}
              />
            ))}
          </div>
        </div>
      </DndContext>

      <CreateNodeDialog
        open={!!createTarget}
        fixedKind={createTarget?.fixedKind}
        onOpenChange={(o) => !o && setCreateTarget(null)}
        onSubmit={(values) =>
          createUnit.mutate({
            lembagaId,
            parentId: createTarget?.parentId || null,
            ...values,
          })
        }
      />

      <AssignMemberDialog
        node={assignTarget}
        members={membersQuery.data ?? []}
        onOpenChange={(o) => !o && setAssignTarget(null)}
        onAssign={(userId) => {
          if (!assignTarget) return;
          assignMember.mutate({ lembagaId, unitId: assignTarget.id, userId });
        }}
        onUnassign={(membershipId) =>
          unassignMember.mutate({ lembagaId, membershipId })
        }
      />

      <ChangeKindDialog
        node={kindTarget}
        onOpenChange={(o) => !o && setKindTarget(null)}
        onSubmit={(values) => {
          if (!kindTarget) return;
          changeKind.mutate({ lembagaId, unitId: kindTarget.id, ...values });
          setKindTarget(null);
        }}
      />
    </div>
  );
}
