// PROTOTYPE (throwaway). Pure-CSS top-down org chart: each node's children
// render as a horizontal row centered below it, connected by a vertical stem
// (parent -> row) and a per-child horizontal/vertical connector (trimmed at
// the first/last child so the bar only spans the actual children, not the
// full row width).
'use client';

import { useDraggable, useDroppable } from '@dnd-kit/core';
import { useState } from 'react';
import { Avatar, AvatarFallback, AvatarImage } from '~/components/ui/avatar';
import { Badge } from '~/components/ui/badge';
import { Button } from '~/components/ui/button';
import { cn } from '~/lib/utils';

import { type OrganogramNode } from '~/server/api/types/organogram.type';

export interface OrgNodeProps {
  node: OrganogramNode;
  childrenById: Record<string, OrganogramNode[]>;
  canReparent: boolean;
  activeDragId: string | null;
  onAddUnit: (parentId: string) => void;
  onAddPosisi: (parentId: string) => void;
  onAssign: (unitId: string) => void;
  onChangeKind: (node: OrganogramNode) => void;
  onDelete: (unitId: string) => void;
  onReorder: (node: OrganogramNode, direction: 'up' | 'down', siblings: OrganogramNode[]) => void;
}

const STEM_HEIGHT = 24; // px, vertical connector segment height
// Visual-only elevation for 'pendukung' Bidang (staff/support function drawn
// at a higher tier than 'inti' operational siblings) — purely cosmetic, does
// not touch parent_id/level.
const PENDUKUNG_LIFT = 16; // px

function NodeBox(props: OrgNodeProps) {
  const {
    node,
    childrenById,
    canReparent,
    activeDragId,
    onAddUnit,
    onAddPosisi,
    onAssign,
    onChangeKind,
    onDelete,
    onReorder,
  } = props;
  const [collapsed, setCollapsed] = useState(false);
  const isPosisi = node.kind === 'posisi';

  const draggable = useDraggable({ id: node.id, disabled: !canReparent });
  // Only non-posisi nodes are valid drop targets (posisi is a leaf).
  const droppable = useDroppable({ id: node.id, disabled: isPosisi });

  const isBeingDragged = activeDragId === node.id;
  const isInvalidDropWhileDragging =
    activeDragId !== null && activeDragId !== node.id && isPosisi;

  const children = (childrenById[node.id] ?? [])
    .slice()
    .sort((a, b) => a.sortOrder - b.sortOrder);
  const hasVisibleChildren = children.length > 0 && !collapsed;

  return (
    <div className="flex flex-col items-center">
      <div
        ref={(el) => {
          draggable.setNodeRef(el);
          droppable.setNodeRef(el);
        }}
        {...draggable.listeners}
        {...draggable.attributes}
        className={cn(
          'flex items-center gap-2 rounded-md border p-2 shadow-sm',
          isPosisi ? 'w-fit bg-muted/40' : 'w-fit min-w-56 bg-background',
          isBeingDragged && 'opacity-40',
          droppable.isOver && !isPosisi && 'ring-2 ring-primary',
          isInvalidDropWhileDragging && 'opacity-50 ring-2 ring-destructive',
          canReparent && !isPosisi && 'cursor-grab',
        )}
      >
        {!isPosisi && children.length > 0 && (
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className="text-xs text-muted-foreground"
          >
            {collapsed ? `▶ (${children.length})` : '▼'}
          </button>
        )}

        {isPosisi && (
          <Avatar className="size-8">
            {node.members[0]?.image ? (
              <AvatarImage src={node.members[0].image} alt="" />
            ) : null}
            <AvatarFallback className="text-[10px]">
              {node.members[0]?.name?.slice(0, 2) ?? '?'}
            </AvatarFallback>
          </Avatar>
        )}

        <div className="flex flex-col">
          <span className={cn('font-medium', isPosisi ? 'text-sm' : 'text-base')}>
            {node.name}
          </span>
          <div className="flex flex-wrap items-center gap-1">
            {isPosisi ? (
              <>
                <Badge variant="outline" className="text-[10px]">
                  {node.positionType ?? 'posisi'}
                </Badge>
                <span className="text-xs text-muted-foreground">
                  {node.members.length > 0
                    ? node.members.map((m) => m.name ?? m.userId).join(', ')
                    : 'Belum ada pengisi'}
                </span>
              </>
            ) : (
              <>
                <Badge variant="outline" className="text-[10px] capitalize">
                  {node.kind}
                </Badge>
                {node.kind === 'bidang' && node.unitCategory && (
                  <Badge
                    variant={node.unitCategory === 'pendukung' ? 'secondary' : 'default'}
                    className="text-[10px] capitalize"
                  >
                    {node.unitCategory}
                  </Badge>
                )}
              </>
            )}
          </div>
        </div>

        <div className="ml-2 flex flex-wrap items-center gap-1">
          <Button size="sm" variant="ghost" className="h-6 px-1 text-xs" onClick={() => onReorder(node, 'up', children)}>
            ↑
          </Button>
          <Button size="sm" variant="ghost" className="h-6 px-1 text-xs" onClick={() => onReorder(node, 'down', children)}>
            ↓
          </Button>
          {isPosisi ? (
            <Button size="sm" variant="dark_blue_outline" className="h-6 text-xs" onClick={() => onAssign(node.id)}>
              + Assign Anggota
            </Button>
          ) : (
            <>
              <Button size="sm" variant="dark_blue_outline" className="h-6 text-xs" onClick={() => onAddUnit(node.id)}>
                + Sub-unit
              </Button>
              <Button size="sm" variant="dark_blue_outline" className="h-6 text-xs" onClick={() => onAddPosisi(node.id)}>
                + Posisi
              </Button>
            </>
          )}
          <Button size="sm" variant="outline" className="h-6 text-xs" onClick={() => onChangeKind(node)}>
            Ubah Jenis
          </Button>
          <Button size="sm" variant="warning" className="h-6 text-xs" onClick={() => onDelete(node.id)}>
            Hapus
          </Button>
        </div>
      </div>

      {hasVisibleChildren && (
        <div className="flex flex-col items-center">
          <div
            className="w-px bg-border"
            style={{ height: STEM_HEIGHT }}
            aria-hidden
          />
          <div className="flex items-start">
            {children.map((child, i) => {
              const isPendukungBidang =
                child.kind === 'bidang' && child.unitCategory === 'pendukung';
              return (
                <div key={child.id} className="relative flex flex-col items-center px-4">
                  {/* Horizontal bar segment: trimmed to the child's own half
                      on the first/last child so it only spans between
                      siblings, never past the outer edges. */}
                  <div
                    className="absolute top-0 h-px bg-border"
                    style={{
                      left: i === 0 ? '50%' : 0,
                      right: i === children.length - 1 ? '50%' : 0,
                    }}
                    aria-hidden
                  />
                  <div
                    className="w-px bg-border"
                    style={{ height: STEM_HEIGHT }}
                    aria-hidden
                  />
                  <div
                    style={
                      isPendukungBidang
                        ? { marginTop: -PENDUKUNG_LIFT }
                        : undefined
                    }
                  >
                    <NodeBox {...props} node={child} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

export function OrgNode(props: OrgNodeProps) {
  return <NodeBox {...props} />;
}
