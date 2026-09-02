/**
 * PROTOTYPE (throwaway) seed script — builds a sample multi-level org tree
 * for one existing lembaga, so the organogram editor has something real to
 * click through. Not run in this sandbox (no reachable DATABASE_URL) —
 * verify against a real dev DB before demoing.
 *
 * Usage: tsx src/server/db/seeding/seed-organogram-prototype.ts
 */
import 'dotenv/config';
import { eq } from 'drizzle-orm';

import { db } from '../index.js';
import {
  kehimpunan,
  lembaga,
  organizationStructure,
  organizationUnit,
  users,
} from '../schema.js';

async function main() {
  const targetLembaga = await db.query.lembaga.findFirst();
  if (!targetLembaga) {
    throw new Error(
      'Tidak ada lembaga di DB — seed lembaga dulu (npm run db:seed-lembaga).',
    );
  }
  console.log(`Seeding organogram prototype for lembaga: ${targetLembaga.name} (${targetLembaga.id})`);

  const [structureRow] = await db
    .insert(organizationStructure)
    .values({
      lembagaId: targetLembaga.id,
      name: 'Struktur Organisasi 2026 (prototype)',
      is_active: true,
    })
    .returning();
  if (!structureRow) throw new Error('Gagal membuat organizationStructure.');
  const structure = structureRow;

  async function unit(opts: {
    name: string;
    kind: 'bidang' | 'divisi' | 'subdivisi' | 'posisi';
    parentId: string | null;
    level: number;
    sortOrder: number;
    positionType?: 'struktural' | 'fungsional' | null;
    unitCategory?: 'inti' | 'pendukung' | null;
  }) {
    const [row] = await db
      .insert(organizationUnit)
      .values({
        structure_id: structure.id,
        parent_id: opts.parentId,
        name: opts.name,
        kind: opts.kind,
        level: opts.level,
        sort_order: opts.sortOrder,
        position_type: opts.kind === 'posisi' ? (opts.positionType ?? null) : null,
        unit_category: opts.kind !== 'posisi' ? (opts.unitCategory ?? null) : null,
      })
      .returning();
    if (!row) throw new Error(`Gagal membuat unit ${opts.name}`);
    return row;
  }

  // Root: Ketua Umum (posisi struktural, root of the tree — no parent).
  const ketuaUmum = await unit({
    name: 'Ketua Umum',
    kind: 'posisi',
    parentId: null,
    level: 1,
    sortOrder: 0,
    positionType: 'struktural',
  });

  // Wakil Ketua — sibling of Ketua Umum (fungsional, nempel, no children).
  await unit({
    name: 'Wakil Ketua Umum',
    kind: 'posisi',
    parentId: null,
    level: 1,
    sortOrder: 1,
    positionType: 'fungsional',
  });

  // Staf Khusus — another fungsional root-level posisi.
  await unit({
    name: 'Staf Khusus Ketua',
    kind: 'posisi',
    parentId: null,
    level: 1,
    sortOrder: 2,
    positionType: 'fungsional',
  });

  // Bidang: PSDM (operasional/inti)
  const psdm = await unit({
    name: 'Bidang PSDM',
    kind: 'bidang',
    parentId: null,
    level: 1,
    sortOrder: 3,
    unitCategory: 'inti',
  });

  // Sekretaris Bidang PSDM — "leher": posisi langsung child dari Bidang, skip Divisi.
  await unit({
    name: 'Sekretaris Bidang PSDM',
    kind: 'posisi',
    parentId: psdm.id,
    level: 2,
    sortOrder: 0,
    positionType: 'fungsional',
  });

  const psdmDivisiRekrutmen = await unit({
    name: 'Divisi Rekrutmen',
    kind: 'divisi',
    parentId: psdm.id,
    level: 2,
    sortOrder: 1,
  });
  await unit({
    name: 'Kepala Divisi Rekrutmen',
    kind: 'posisi',
    parentId: psdmDivisiRekrutmen.id,
    level: 3,
    sortOrder: 0,
    positionType: 'struktural',
  });
  await unit({
    name: 'Staff Rekrutmen',
    kind: 'posisi',
    parentId: psdmDivisiRekrutmen.id,
    level: 3,
    sortOrder: 1,
    positionType: 'struktural',
  });

  const psdmDivisiPengembangan = await unit({
    name: 'Divisi Pengembangan Anggota',
    kind: 'divisi',
    parentId: psdm.id,
    level: 2,
    sortOrder: 2,
  });
  const psdmSubdivisiPelatihan = await unit({
    name: 'Subdivisi Pelatihan',
    kind: 'subdivisi',
    parentId: psdmDivisiPengembangan.id,
    level: 3,
    sortOrder: 0,
  });
  await unit({
    name: 'Staff Pelatihan',
    kind: 'posisi',
    parentId: psdmSubdivisiPelatihan.id,
    level: 4,
    sortOrder: 0,
    positionType: 'struktural',
  });

  // Bidang: Media & Informasi (inti)
  const media = await unit({
    name: 'Bidang Media & Informasi',
    kind: 'bidang',
    parentId: null,
    level: 1,
    sortOrder: 4,
    unitCategory: 'inti',
  });
  const mediaDivisiKonten = await unit({
    name: 'Divisi Konten',
    kind: 'divisi',
    parentId: media.id,
    level: 2,
    sortOrder: 0,
  });
  await unit({
    name: 'Kepala Divisi Konten',
    kind: 'posisi',
    parentId: mediaDivisiKonten.id,
    level: 3,
    sortOrder: 0,
    positionType: 'struktural',
  });

  // Sekretariat Jenderal — support/pendukung function, sibling of other Bidang.
  await unit({
    name: 'Sekretariat Jenderal',
    kind: 'bidang',
    parentId: null,
    level: 1,
    sortOrder: 5,
    unitCategory: 'pendukung',
  });

  // Human Resources — support/pendukung function, sibling of other Bidang.
  const hr = await unit({
    name: 'Human Resources',
    kind: 'bidang',
    parentId: null,
    level: 1,
    sortOrder: 6,
    unitCategory: 'pendukung',
  });
  await unit({
    name: 'Kepala HR',
    kind: 'posisi',
    parentId: hr.id,
    level: 2,
    sortOrder: 0,
    positionType: 'struktural',
  });

  console.log(`Done. structure_id=${structure.id}, root posisi Ketua Umum=${ketuaUmum.id}`);
  console.log('Buka: /lembaga/organogram (login sebagai Owner lembaga ini, atau Admin ter-grant).');

  // Best-effort: assign the first kehimpunan member of this lembaga (if any)
  // as Ketua Umum, purely so the editor has at least one filled posisi to show.
  const firstMember = await db
    .select({ userId: users.id })
    .from(kehimpunan)
    .innerJoin(users, eq(kehimpunan.userId, users.id))
    .where(eq(kehimpunan.lembagaId, targetLembaga.id))
    .limit(1);
  if (firstMember[0]) {
    const { organizationMembership } = await import('../schema.js');
    await db.insert(organizationMembership).values({
      unit_id: ketuaUmum.id,
      user_id: firstMember[0].userId,
    });
    console.log(`Assigned existing member ${firstMember[0].userId} as Ketua Umum.`);
  } else {
    console.log('Tidak ada anggota kehimpunan untuk lembaga ini — Ketua Umum belum ada pengisi.');
  }
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
