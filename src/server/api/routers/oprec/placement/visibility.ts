/** Divisi mana yang boleh melihat daftar diterima divisi lain. */
import { TRPCError } from '@trpc/server';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { oprecAssessProcedure } from '~/server/api/trpc';
import { recruitment, recruitmentVisibilityOverride } from '~/server/db/schema';

import { logAction } from '../log';
import {
  PlacementIdInput,
  assertAdmin,
  id,
  loadPlacementDivisions,
} from './shared';

export const visibilityProcedures = {
  visibilitySettings: oprecAssessProcedure
    .input(PlacementIdInput)
    .query(async ({ ctx }) => {
      assertAdmin(ctx.assess);
      const divisions = await loadPlacementDivisions(
        ctx.db,
        ctx.recruitment.id,
      );
      const overrides = await ctx.db
        .select({
          viewerDivisionId: recruitmentVisibilityOverride.viewerDivisionId,
          targetDivisionId: recruitmentVisibilityOverride.targetDivisionId,
          allowed: recruitmentVisibilityOverride.allowed,
        })
        .from(recruitmentVisibilityOverride)
        .where(
          eq(recruitmentVisibilityOverride.recruitmentId, ctx.recruitment.id),
        );
      return {
        default: ctx.recruitment.visibilityDefault,
        divisions: divisions.map((division) => ({
          id: division.id,
          label: division.label,
          groupLabel: division.groupLabel,
        })),
        overrides,
      };
    }),

  visibilitySave: oprecAssessProcedure
    .input(
      z.object({
        recruitmentId: id,
        default: z.boolean().optional(),
        overrides: z
          .array(
            z.object({
              viewerDivisionId: id,
              targetDivisionId: id,
              allowed: z.boolean(),
            }),
          )
          .max(400)
          .default([]),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      assertAdmin(ctx.assess);
      const divisions = await loadPlacementDivisions(
        ctx.db,
        ctx.recruitment.id,
      );
      const known = new Set(divisions.map((row) => row.id));
      for (const row of input.overrides) {
        if (
          !known.has(row.viewerDivisionId) ||
          !known.has(row.targetDivisionId)
        ) {
          throw new TRPCError({
            code: 'BAD_REQUEST',
            message: 'Ada divisi yang bukan milik oprec ini.',
          });
        }
        if (row.viewerDivisionId === row.targetDivisionId) {
          throw new TRPCError({
            code: 'BAD_REQUEST',
            message:
              'Pengecualian visibilitas harus antar divisi yang berbeda.',
          });
        }
      }
      return ctx.db.transaction(async (tx) => {
        if (input.default !== undefined) {
          await tx
            .update(recruitment)
            .set({ visibilityDefault: input.default })
            .where(eq(recruitment.id, ctx.recruitment.id));
        }
        await tx
          .delete(recruitmentVisibilityOverride)
          .where(
            eq(recruitmentVisibilityOverride.recruitmentId, ctx.recruitment.id),
          );
        if (input.overrides.length > 0) {
          await tx.insert(recruitmentVisibilityOverride).values(
            input.overrides.map((row) => ({
              recruitmentId: ctx.recruitment.id,
              viewerDivisionId: row.viewerDivisionId,
              targetDivisionId: row.targetDivisionId,
              allowed: row.allowed,
            })),
          );
        }
        await logAction(tx, {
          recruitmentId: ctx.recruitment.id,
          actorId: ctx.session.user.id,
          action: 'visibilitas_disimpan',
          entityType: 'recruitment',
          entityId: ctx.recruitment.id,
          detail: {
            default: input.default ?? null,
            overrides: input.overrides.length,
          },
        });
        return { success: true } as const;
      });
    }),
};
