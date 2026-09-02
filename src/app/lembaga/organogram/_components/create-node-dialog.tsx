// PROTOTYPE (throwaway). Node-type-first creation flow.
'use client';

import { useState } from 'react';
import { Button } from '~/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '~/components/ui/dialog';
import { Input } from '~/components/ui/input';
import { Label } from '~/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '~/components/ui/select';

export interface CreateNodeDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  fixedKind?: 'unit' | 'posisi';
  onSubmit: (values: {
    name: string;
    kind: 'bidang' | 'divisi' | 'subdivisi' | 'posisi';
    positionType?: 'struktural' | 'fungsional' | null;
    unitCategory?: 'inti' | 'pendukung' | null;
  }) => void;
}

export function CreateNodeDialog({
  open,
  onOpenChange,
  fixedKind,
  onSubmit,
}: CreateNodeDialogProps) {
  const [step, setStep] = useState<'type' | 'detail'>(
    fixedKind ? 'detail' : 'type',
  );
  const [isPosisi, setIsPosisi] = useState(fixedKind === 'posisi');
  const [name, setName] = useState('');
  const [unitKind, setUnitKind] = useState<'bidang' | 'divisi' | 'subdivisi'>(
    'divisi',
  );
  const [positionType, setPositionType] = useState<
    'struktural' | 'fungsional'
  >('struktural');
  const [unitCategory, setUnitCategory] = useState<'inti' | 'pendukung'>(
    'inti',
  );

  const reset = () => {
    setStep(fixedKind ? 'detail' : 'type');
    setIsPosisi(fixedKind === 'posisi');
    setName('');
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        onOpenChange(o);
        if (!o) reset();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {step === 'type' ? 'Tambah Node — Pilih Jenis' : 'Detail Node'}
          </DialogTitle>
        </DialogHeader>

        {step === 'type' ? (
          <div className="flex gap-3 py-2">
            <Button
              variant="outline"
              className="h-24 flex-1"
              onClick={() => {
                setIsPosisi(false);
                setStep('detail');
              }}
            >
              Unit
              <br />
              (Bidang/Divisi/Subdivisi)
            </Button>
            <Button
              variant="outline"
              className="h-24 flex-1"
              onClick={() => {
                setIsPosisi(true);
                setStep('detail');
              }}
            >
              Posisi
              <br />
              (jabatan, leaf)
            </Button>
          </div>
        ) : (
          <div className="flex flex-col gap-3 py-2">
            <div>
              <Label htmlFor="name">Nama</Label>
              <Input
                id="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={isPosisi ? 'mis. Sekretaris Bidang' : 'mis. Divisi Rekrutmen'}
              />
            </div>

            {isPosisi ? (
              <div>
                <Label>Tipe Posisi</Label>
                <Select
                  value={positionType}
                  onValueChange={(v) => setPositionType(v as typeof positionType)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="struktural">
                      Struktural (garis komando — mis. Kadiv)
                    </SelectItem>
                    <SelectItem value="fungsional">
                      Fungsional (nempel/staf — mis. Wakil, Staf Khusus)
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>
            ) : (
              <>
                <div>
                  <Label>Jenis Unit</Label>
                  <Select
                    value={unitKind}
                    onValueChange={(v) => setUnitKind(v as typeof unitKind)}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="bidang">Bidang</SelectItem>
                      <SelectItem value="divisi">Divisi</SelectItem>
                      <SelectItem value="subdivisi">Subdivisi</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                {unitKind === 'bidang' && (
                  <div>
                    <Label>Kategori (opsional)</Label>
                    <Select
                      value={unitCategory}
                      onValueChange={(v) => setUnitCategory(v as typeof unitCategory)}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="inti">Inti / Operasional</SelectItem>
                        <SelectItem value="pendukung">
                          Pendukung (mis. Sekretariat Jenderal, HR)
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        <DialogFooter>
          {step === 'detail' && !fixedKind && (
            <Button variant="ghost" onClick={() => setStep('type')}>
              Kembali
            </Button>
          )}
          {step === 'detail' && (
            <Button
              disabled={!name.trim()}
              onClick={() => {
                onSubmit(
                  isPosisi
                    ? { name: name.trim(), kind: 'posisi', positionType }
                    : {
                        name: name.trim(),
                        kind: unitKind,
                        unitCategory:
                          unitKind === 'bidang' ? unitCategory : null,
                      },
                );
                onOpenChange(false);
                reset();
              }}
            >
              Buat
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
