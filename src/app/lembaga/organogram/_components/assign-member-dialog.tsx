// PROTOTYPE (throwaway).
'use client';

import { useState } from 'react';
import { Avatar, AvatarFallback, AvatarImage } from '~/components/ui/avatar';
import { Button } from '~/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '~/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '~/components/ui/select';
import { type OrganogramNode } from '~/server/api/types/organogram.type';

export interface AssignMemberDialogProps {
  node: OrganogramNode | null;
  members: { userId: string; name: string | null; image: string | null }[];
  onOpenChange: (open: boolean) => void;
  onAssign: (userId: string) => void;
  onUnassign: (membershipId: string) => void;
}

export function AssignMemberDialog({
  node,
  members,
  onOpenChange,
  onAssign,
  onUnassign,
}: AssignMemberDialogProps) {
  const [selected, setSelected] = useState<string>('');

  return (
    <Dialog open={!!node} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Assign Anggota — {node?.name}</DialogTitle>
        </DialogHeader>

        <div className="flex flex-col gap-2">
          <p className="text-sm text-muted-foreground">Pengisi saat ini:</p>
          {node && node.members.length === 0 && (
            <p className="text-sm text-muted-foreground">Belum ada.</p>
          )}
          {node?.members.map((m) => (
            <div key={m.membershipId} className="flex items-center gap-2">
              <Avatar className="size-8">
                {m.image ? <AvatarImage src={m.image} alt="" /> : null}
                <AvatarFallback className="text-[10px]">
                  {m.name?.slice(0, 2) ?? '?'}
                </AvatarFallback>
              </Avatar>
              <span className="flex-1 text-sm">{m.name ?? m.userId}</span>
              <Button
                size="sm"
                variant="warning"
                onClick={() => onUnassign(m.membershipId)}
              >
                Lepas
              </Button>
            </div>
          ))}
        </div>

        <div className="flex items-end gap-2 pt-3">
          <div className="flex-1">
            <Select value={selected} onValueChange={setSelected}>
              <SelectTrigger>
                <SelectValue placeholder="Pilih anggota lembaga..." />
              </SelectTrigger>
              <SelectContent>
                {members.map((m) => (
                  <SelectItem key={m.userId} value={m.userId}>
                    {m.name ?? m.userId}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <DialogFooter>
          <Button
            disabled={!selected}
            onClick={() => {
              onAssign(selected);
              setSelected('');
            }}
          >
            + Assign
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
