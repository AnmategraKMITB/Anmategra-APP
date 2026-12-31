/** Visibilitas rapor lembaga. */
import { TRPCError } from '@trpc/server';
import { eq } from 'drizzle-orm';
import { lembagaScopedProcedure } from '~/server/api/trpc';
import { lembaga } from '~/server/db/schema';

import {
  ToggleRaporVisibilityLembagaInputSchema,
  ToggleRaporVisibilityLembagaOutputSchema,
} from '../../types/lembaga.type';

export const raporProcedures = {
  toggleRaporVisibility: lembagaScopedProcedure
    .input(ToggleRaporVisibilityLembagaInputSchema)
    .output(ToggleRaporVisibilityLembagaOutputSchema)
    .mutation(async ({ ctx, input }) => {
      try {
        await ctx.db
          .update(lembaga)
          .set({
            raporVisible: input.rapor_visible,
          })
          .where(eq(lembaga.id, ctx.lembagaId));

        return {
          success: true,
          rapor_visible: input.rapor_visible,
        };
      } catch (error) {
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Terjadi kesalahan saat mengubah visibilitas rapor.',
        });
      }
    }),
};
