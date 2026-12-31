/** Penempatan lewat jalur closerec. */
import { TRPCError } from '@trpc/server';
import { and, asc, count, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { oprecAssessProcedure } from '~/server/api/trpc';
import {
  application,
  applicationChoice,
  mahasiswa,
  organizationUnit,
  placement,
  placementDecision,
  recruitmentDivision,
  users,
} from '~/server/db/schema';

import { logAction } from '../log';
import { type Queryable, conflict, notFound } from '../services';
import {
  NOT_FINAL,
  PlacementIdInput,
  assertAdmin,
  displayName,
  id,
  loadPlacementDivisions,
} from './shared';
import { writeDecision } from './writes';

async function findUserByIdentifier(db: Queryable, identifier: string) {
  const trimmed = identifier.trim();
  if (/^\d+$/.test(trimmed)) {
    const [row] = await db
      .select({ id: users.id, name: users.name, email: users.email })
      .from(mahasiswa)
      .innerJoin(users, eq(users.id, mahasiswa.userId))
      .where(eq(mahasiswa.nim, Number(trimmed)));
    if (row) return row;
  } else {
    const [row] = await db
      .select({ id: users.id, name: users.name, email: users.email })
      .from(users)
      .where(sql`lower(${users.email}) = ${trimmed.toLowerCase()}`);
    if (row) return row;
  }
  notFound('Akun dengan email/NIM tersebut belum terdaftar di sistem.');
}

export const closerecProcedures = {
  closerecList: oprecAssessProcedure
    .input(PlacementIdInput)
    .query(async ({ ctx }) => {
      assertAdmin(ctx.assess);
      const rows = await ctx.db
        .select({
          choiceId: applicationChoice.id,
          applicationId: application.id,
          userId: application.userId,
          name: displayName,
          nim: mahasiswa.nim,
          divisionId: applicationChoice.divisionId,
          divisionLabel: organizationUnit.name,
          note: placementDecision.reason,
          decidedAt: placementDecision.decidedAt,
        })
        .from(applicationChoice)
        .innerJoin(
          recruitmentDivision,
          eq(recruitmentDivision.id, applicationChoice.divisionId),
        )
        .innerJoin(
          organizationUnit,
          eq(organizationUnit.id, recruitmentDivision.unitId),
        )
        .innerJoin(
          application,
          eq(application.id, applicationChoice.applicationId),
        )
        .innerJoin(users, eq(users.id, application.userId))
        .leftJoin(mahasiswa, eq(mahasiswa.userId, users.id))
        .leftJoin(
          placementDecision,
          eq(placementDecision.choiceId, applicationChoice.id),
        )
        .where(
          and(
            eq(recruitmentDivision.recruitmentId, ctx.recruitment.id),
            eq(applicationChoice.origin, 'closerec'),
          ),
        )
        .orderBy(asc(displayName), asc(application.id));
      return rows;
    }),

  closerecAdd: oprecAssessProcedure
    .input(
      z.object({
        recruitmentId: id,
        identifier: z.string().trim().min(1),
        divisionId: id,
        note: z.string().trim().max(2000).optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      assertAdmin(ctx.assess);
      if (!ctx.recruitment.closerecEnabled) {
        throw new TRPCError({
          code: 'FORBIDDEN',
          message: 'Jalur closerec tidak dibuka untuk oprec ini.',
        });
      }
      if (ctx.recruitment.placementState === 'final') {
        throw new TRPCError({ code: 'FORBIDDEN', message: NOT_FINAL });
      }
      const user = await findUserByIdentifier(ctx.db, input.identifier);
      const divisions = await loadPlacementDivisions(
        ctx.db,
        ctx.recruitment.id,
      );
      const division = divisions.find((row) => row.id === input.divisionId);
      if (!division) {
        throw new TRPCError({
          code: 'BAD_REQUEST',
          message: 'Divisi itu bukan milik oprec ini.',
        });
      }
      return ctx.db.transaction(async (tx) => {
        let [app] = await tx
          .select({ id: application.id })
          .from(application)
          .where(
            and(
              eq(application.recruitmentId, ctx.recruitment.id),
              eq(application.userId, user.id),
            ),
          )
          .for('update');
        if (!app) {
          const [created] = await tx
            .insert(application)
            .values({
              recruitmentId: ctx.recruitment.id,
              userId: user.id,
              source: 'closerec',
            })
            .returning({ id: application.id });
          app = created;
        }
        const [duplicate] = await tx
          .select({ id: applicationChoice.id })
          .from(applicationChoice)
          .where(
            and(
              eq(applicationChoice.applicationId, app!.id),
              eq(applicationChoice.divisionId, division.id),
            ),
          );
        if (duplicate) {
          conflict('Orang ini sudah punya pilihan di divisi tersebut.');
        }
        const [choice] = await tx
          .insert(applicationChoice)
          .values({
            applicationId: app!.id,
            divisionId: division.id,
            rank: null,
            origin: 'closerec',
          })
          .returning({ id: applicationChoice.id });
        await writeDecision(tx, {
          choiceId: choice!.id,
          applicationId: app!.id,
          userId: user.id,
          division,
          decision: 'terima',
          actorId: ctx.session.user.id,
          reason: input.note ?? null,
          source: 'closerec',
          siblingChoiceIds: [choice!.id],
        });
        await logAction(tx, {
          recruitmentId: ctx.recruitment.id,
          actorId: ctx.session.user.id,
          action: 'closerec_ditambah',
          entityType: 'application',
          entityId: app!.id,
          detail: {
            choiceId: choice!.id,
            divisionId: division.id,
            userId: user.id,
          },
        });
        return { id: choice!.id };
      });
    }),

  closerecRemove: oprecAssessProcedure
    .input(z.object({ recruitmentId: id, choiceId: id }))
    .mutation(async ({ ctx, input }) => {
      assertAdmin(ctx.assess);
      if (ctx.recruitment.placementState === 'final') {
        throw new TRPCError({ code: 'FORBIDDEN', message: NOT_FINAL });
      }
      return ctx.db.transaction(async (tx) => {
        const [choice] = await tx
          .select({
            id: applicationChoice.id,
            applicationId: applicationChoice.applicationId,
            origin: applicationChoice.origin,
            source: application.source,
          })
          .from(applicationChoice)
          .innerJoin(
            application,
            eq(application.id, applicationChoice.applicationId),
          )
          .innerJoin(
            recruitmentDivision,
            eq(recruitmentDivision.id, applicationChoice.divisionId),
          )
          .where(
            and(
              eq(applicationChoice.id, input.choiceId),
              eq(recruitmentDivision.recruitmentId, ctx.recruitment.id),
            ),
          );
        if (!choice) notFound('Pilihan closerec itu tidak ditemukan.');
        if (choice.origin !== 'closerec') {
          throw new TRPCError({
            code: 'BAD_REQUEST',
            message: 'Pilihan itu bukan penempatan closerec.',
          });
        }
        await tx
          .delete(placement)
          .where(eq(placement.applicationChoiceId, choice.id));
        await tx
          .delete(applicationChoice)
          .where(eq(applicationChoice.id, choice.id));
        const [remaining] = await tx
          .select({ n: count() })
          .from(applicationChoice)
          .where(eq(applicationChoice.applicationId, choice.applicationId));
        if (choice.source === 'closerec' && (remaining?.n ?? 0) === 0) {
          await tx
            .delete(application)
            .where(eq(application.id, choice.applicationId));
        }
        await logAction(tx, {
          recruitmentId: ctx.recruitment.id,
          actorId: ctx.session.user.id,
          action: 'closerec_dicabut',
          entityType: 'application',
          entityId: choice.applicationId,
          detail: { choiceId: choice.id },
        });
        return { success: true } as const;
      });
    }),
};
