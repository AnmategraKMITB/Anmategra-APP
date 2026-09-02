// PROTOTYPE (throwaway).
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

export function OrgNode({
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
}: OrgNodeProps) {
  const [collapsed, setCollapsed] = useState(false);
  const children = (childrenById[node.id] ?? []).slice().sort(
    (a, b) => a.sortOrder - b.sortOrder,
  );
  const isPosisi = node.kind === 'posisi';

  const draggable = useDraggable({ id: node.id, disabled: !canReparent });
  // Only non-posisi nodes are valid drop targets (posisi is a leaf).
  const droppable = useDroppable({ id: node.id, disabled: isPosisi });

  const isBeingDragged = activeDragId === node.id;
  const isInvalidDropWhileDragging =
    activeDragId !== null && activeDragId !== node.id && isPosisi;

  return (
    <div className={cn('flex flex-col', isPosisi ? 'ml-6' : 'ml-0')}>
      <div
        ref={(el) => {
          draggable.setNodeRef(el);
          droppable.setNodeRef(el);
        }}
        {...draggable.listeners}
        {...draggable.attributes}
        className={cn(
          'flex items-center gap-2 rounded-md border p-2 shadow-sm',
          isPosisi ? 'w-fit bg-muted/40' : 'w-fit min-w-64 bg-background',
          isBeingDragged && 'opacity-40',
          droppable.isOver && !isPosisi && 'ring-2 ring-primary',
          isInvalidDropWhileDragging && 'opacity-50',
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
                {node.unitCategory && (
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

      {!collapsed && children.length > 0 && (
        <div className="ml-6 mt-2 flex flex-col gap-2 border-l pl-4">
          {children.map((child) => (
            <OrgNode
              key={child.id}
              node={child}
              childrenById={childrenById}
              canReparent={canReparent}
              activeDragId={activeDragId}
              onAddUnit={onAddUnit}
              onAddPosisi={onAddPosisi}
              onAssign={onAssign}
              onChangeKind={onChangeKind}
              onDelete={onDelete}
              onReorder={onReorder}
            />
          ))}
        </div>
      )}
    </div>
  );
}
