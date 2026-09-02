// PROTOTYPE (throwaway). Server rejects this when the node still has
// children — see organogram.ts changeKind mutation.
'use client';

import { useEffect, useState } from 'react';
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

export interface ChangeKindDialogProps {
  node: OrganogramNode | null;
  onOpenChange: (open: boolean) => void;
  onSubmit: (values: {
    kind: 'bidang' | 'divisi' | 'subdivisi' | 'posisi';
    positionType?: 'struktural' | 'fungsional' | null;
    unitCategory?: 'inti' | 'pendukung' | null;
  }) => void;
}

export function ChangeKindDialog({
  node,
  onOpenChange,
  onSubmit,
}: ChangeKindDialogProps) {
  const [kind, setKind] = useState<
    'bidang' | 'divisi' | 'subdivisi' | 'posisi'
  >('divisi');
  const [positionType, setPositionType] = useState<
    'struktural' | 'fungsional'
  >('struktural');
  const [unitCategory, setUnitCategory] = useState<'inti' | 'pendukung'>(
    'inti',
  );

  useEffect(() => {
    if (node) {
      setKind(node.kind);
      setPositionType(node.positionType ?? 'struktural');
      setUnitCategory(node.unitCategory ?? 'inti');
    }
  }, [node]);

  return (
    <Dialog open={!!node} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Ubah Jenis — {node?.name}</DialogTitle>
        </DialogHeader>

        <p className="text-sm text-muted-foreground">
          Hanya bisa diubah kalau node ini belum punya anak/sub-node.
        </p>

        <Select value={kind} onValueChange={(v) => setKind(v as typeof kind)}>
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="bidang">Bidang</SelectItem>
            <SelectItem value="divisi">Divisi</SelectItem>
            <SelectItem value="subdivisi">Subdivisi</SelectItem>
            <SelectItem value="posisi">Posisi</SelectItem>
          </SelectContent>
        </Select>

        {kind === 'posisi' ? (
          <Select
            value={positionType}
            onValueChange={(v) => setPositionType(v as typeof positionType)}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="struktural">Struktural</SelectItem>
              <SelectItem value="fungsional">Fungsional</SelectItem>
            </SelectContent>
          </Select>
        ) : kind === 'bidang' ? (
          <Select
            value={unitCategory}
            onValueChange={(v) => setUnitCategory(v as typeof unitCategory)}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="inti">Inti / Operasional</SelectItem>
              <SelectItem value="pendukung">Pendukung</SelectItem>
            </SelectContent>
          </Select>
        ) : null}

        <DialogFooter>
          <Button
            onClick={() =>
              onSubmit(
                kind === 'posisi'
                  ? { kind, positionType }
                  : {
                      kind,
                      unitCategory: kind === 'bidang' ? unitCategory : null,
                    },
              )
            }
          >
            Simpan
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
