import { TRPCError } from '@trpc/server';
import { and, asc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import {
  oprecDivisionProcedure,
  oprecScopedProcedure,
} from '~/server/api/trpc';
import {
  mahasiswa,
  organizationUnit,
  recruitmentAssessor,
  recruitmentDivision,
  users,
} from '~/server/db/schema';

import { assertCanEditDivision, canEditDivision } from './division-scope';
import { logAction } from './log';
import { loadDivisionPengurus } from './pengurus';
import { conflict, lockAssessmentRules, notFound, pgCode } from './services';

const AssessorAddInput = z.object({
  recruitmentId: z.string().min(1),
  identifier: z.string().trim().min(1),
  divisionId: z.string().min(1).nullable().optional(),
});

const AssessorRemoveInput = z.object({
  recruitmentId: z.string().min(1),
  assessorId: z.string().min(1),
});

export const assessorProcedures = {
  assessorList: oprecDivisionProcedure
    .input(z.object({ recruitmentId: z.string().min(1) }))
    .query(async ({ ctx, input }) => {
      const rows = await ctx.db
        .select({
          id: recruitmentAssessor.id,
          userId: recruitmentAssessor.userId,
          name: users.name,
          email: users.email,
          nim: mahasiswa.nim,
          divisionId: recruitmentAssessor.divisionId,
          divisionName: organizationUnit.name,
        })
        .from(recruitmentAssessor)
        .innerJoin(users, eq(users.id, recruitmentAssessor.userId))
        .leftJoin(mahasiswa, eq(mahasiswa.userId, users.id))
        .leftJoin(
          recruitmentDivision,
          eq(recruitmentDivision.id, recruitmentAssessor.divisionId),
        )
        .leftJoin(
          organizationUnit,
          eq(organizationUnit.id, recruitmentDivision.unitId),
        )
        .where(eq(recruitmentAssessor.recruitmentId, input.recruitmentId))
        .orderBy(asc(users.name));

      // Pengurus hanya melihat penilai divisinya (memuat email/NIM orang).
      return rows
        .filter((row) => canEditDivision(ctx.divisionScope, row.divisionId))
        .map((row) => ({
          id: row.id,
          userId: row.userId,
          name: row.name,
          email: row.email,
          nim: row.nim,
          divisionId: row.divisionId,
          divisionLabel:
            row.divisionId === null ? 'Umum' : (row.divisionName ?? 'Umum'),
        }));
    }),

  assessorAdd: oprecDivisionProcedure
    .input(AssessorAddInput)
    .mutation(async ({ ctx, input }) => {
      assertCanEditDivision(ctx.divisionScope, input.divisionId ?? null);
      const identifier = input.identifier.trim();
      let user: { id: string; name: string | null; email: string } | undefined;
      if (/^\d+$/.test(identifier)) {
        const [row] = await ctx.db
          .select({
            id: users.id,
            name: users.name,
            email: users.email,
          })
          .from(mahasiswa)
          .innerJoin(users, eq(users.id, mahasiswa.userId))
          .where(eq(mahasiswa.nim, Number(identifier)));
        user = row;
      } else {
        const [row] = await ctx.db
          .select({
            id: users.id,
            name: users.name,
            email: users.email,
          })
          .from(users)
          .where(sql`lower(${users.email}) = ${identifier.toLowerCase()}`);
        user = row;
      }
      if (!user) {
        notFound('Akun dengan email/NIM tersebut belum terdaftar di sistem.');
      }

      const divisionId = input.divisionId ?? null;
      if (divisionId !== null) {
        const [division] = await ctx.db
          .select({ id: recruitmentDivision.id })
          .from(recruitmentDivision)
          .where(
            and(
              eq(recruitmentDivision.id, divisionId),
              eq(recruitmentDivision.recruitmentId, input.recruitmentId),
            ),
          );
        if (!division) {
          throw new TRPCError({
            code: 'BAD_REQUEST',
            message: 'Divisi itu bukan milik oprec ini.',
          });
        }
      }

      try {
        return await ctx.db.transaction(async (tx) => {
          await lockAssessmentRules(tx, input.recruitmentId);
          const [duplicate] = await tx
            .select({ id: recruitmentAssessor.id })
            .from(recruitmentAssessor)
            .where(
              and(
                eq(recruitmentAssessor.recruitmentId, input.recruitmentId),
                eq(recruitmentAssessor.userId, user.id),
                divisionId === null
                  ? isNull(recruitmentAssessor.divisionId)
                  : eq(recruitmentAssessor.divisionId, divisionId),
              ),
            );
          if (duplicate) conflict('Penilai itu sudah terdaftar.');

          const [row] = await tx
            .insert(recruitmentAssessor)
            .values({
              recruitmentId: input.recruitmentId,
              userId: user.id,
              divisionId,
            })
            .returning({ id: recruitmentAssessor.id });
          await logAction(tx, {
            recruitmentId: input.recruitmentId,
            actorId: ctx.session.user.id,
            action: 'penilai_ditambah',
            entityType: 'recruitment_assessor',
            entityId: row!.id,
            detail: { userId: user.id, divisionId },
          });
          return { id: row!.id };
        });
      } catch (error) {
        if (pgCode(error) === '23505') {
          conflict('Penilai itu sudah terdaftar.');
        }
        throw error;
      }
    }),

  assessorRemove: oprecDivisionProcedure
    .input(AssessorRemoveInput)
    .mutation(async ({ ctx, input }) => {
      return ctx.db.transaction(async (tx) => {
        await lockAssessmentRules(tx, input.recruitmentId);
        const [row] = await tx
          .select({
            id: recruitmentAssessor.id,
            userId: recruitmentAssessor.userId,
            divisionId: recruitmentAssessor.divisionId,
          })
          .from(recruitmentAssessor)
          .where(
            and(
              eq(recruitmentAssessor.id, input.assessorId),
              eq(recruitmentAssessor.recruitmentId, input.recruitmentId),
            ),
          )
          .for('update');
        if (!row) notFound('Penilai tidak ditemukan.');
        assertCanEditDivision(ctx.divisionScope, row.divisionId);
        await tx
          .delete(recruitmentAssessor)
          .where(eq(recruitmentAssessor.id, input.assessorId));
        await logAction(tx, {
          recruitmentId: input.recruitmentId,
          actorId: ctx.session.user.id,
          action: 'penilai_dihapus',
          entityType: 'recruitment_assessor',
          entityId: input.assessorId,
          detail: { userId: row.userId },
        });
        return { success: true };
      });
    }),

  assessorDerived: oprecScopedProcedure
    .input(z.object({ recruitmentId: z.string().min(1) }))
    .query(async ({ ctx, input }) => {
      // Pengurus (jabatan di atas Staf di bagian itu atau di atasnya), lihat `pengurus.ts`.
      const pairs = await loadDivisionPengurus(ctx.db, input.recruitmentId);
      if (pairs.length === 0) return [];
      const [divisions, people] = await Promise.all([
        ctx.db
          .select({
            id: recruitmentDivision.id,
            label: organizationUnit.name,
          })
          .from(recruitmentDivision)
          .innerJoin(
            organizationUnit,
            eq(organizationUnit.id, recruitmentDivision.unitId),
          )
          .where(eq(recruitmentDivision.recruitmentId, input.recruitmentId))
          .orderBy(
            asc(recruitmentDivision.sortOrder),
            asc(organizationUnit.name),
          ),
        ctx.db
          .select({ id: users.id, name: users.name })
          .from(users)
          .where(inArray(users.id, [...new Set(pairs.map((p) => p.userId))])),
      ]);
      const nameOf = new Map(people.map((u) => [u.id, u.name]));
      const order = new Map(divisions.map((d, i) => [d.id, i]));
      const labelOf = new Map(divisions.map((d) => [d.id, d.label]));
      return pairs
        .map((p) => ({
          divisionId: p.divisionId,
          divisionLabel: labelOf.get(p.divisionId) ?? '',
          userId: p.userId,
          name: nameOf.get(p.userId) ?? null,
        }))
        .sort(
          (a, b) =>
            (order.get(a.divisionId) ?? 0) - (order.get(b.divisionId) ?? 0) ||
            (a.name ?? '').localeCompare(b.name ?? '', 'id'),
        );
    }),
};
