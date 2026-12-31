/** Info umum, profil, dan kegiatan sebuah lembaga. */
import { TRPCError } from '@trpc/server';
import { eq } from 'drizzle-orm';
import { lembagaScopedProcedure, protectedProcedure } from '~/server/api/trpc';
import { lembaga, users } from '~/server/db/schema';

import {
  EditProfilLembagaInputSchema,
  EditProfilLembagaOutputSchema,
  GetInfoLembagaInputSchema,
  GetInfoLembagaOutputSchema,
  GetLembagaEventsInputSchema,
  GetLembagaEventsOutputSchema,
  GetLembagaHighlightedEventInputSchema,
  GetLembagaHighlightedEventOutputSchema,
} from '../../types/lembaga.type';

export const profilProcedures = {
  // Fetch lembaga general information
  getInfo: protectedProcedure
    .input(GetInfoLembagaInputSchema)
    .output(GetInfoLembagaOutputSchema)
    .query(async ({ ctx, input }) => {
      const lembaga = await ctx.db.query.lembaga.findFirst({
        where: (lembaga, { eq }) => eq(lembaga.id, input.lembagaId),
        with: {
          users: {
            columns: {
              image: true,
            },
          },
        },
      });

      if (!lembaga) {
        throw new TRPCError({
          code: 'NOT_FOUND',
          message: 'Lembaga tidak ditemukan',
        });
      }

      const lembagaUsers = lembaga.users as { image: string | null };
      return {
        id: lembaga.id,
        nama: lembaga.name,
        foto: lembagaUsers.image,
        deskripsi: lembaga.description,
        tanggal_berdiri: lembaga.foundingDate,
        tipe_lembaga: lembaga.type,
        raporVisible: lembaga.raporVisible,
        detail_tambahan: {
          jurusan: lembaga.type === 'Himpunan' ? lembaga.major : null,
          bidang: lembaga.type === 'UKM' ? lembaga.field : null,
          jumlah_anggota: lembaga.memberCount,
        },
      };
    }),

  // Fetch highlighted/pinned event
  getHighlightedEvent: protectedProcedure
    .input(GetLembagaHighlightedEventInputSchema)
    .output(GetLembagaHighlightedEventOutputSchema)
    .query(async ({ ctx, input }) => {
      const highlightedEvent = await ctx.db.query.events.findFirst({
        where: (event, { eq, and }) =>
          and(
            eq(event.org_id, input.lembagaId),
            eq(event.is_highlighted, true),
          ),
        orderBy: (event, { desc }) => [desc(event.updated_at)],
      });

      if (!highlightedEvent) return null;

      return {
        id: highlightedEvent.id,
        nama: highlightedEvent.name,
        deskripsi: highlightedEvent.description,
        poster: highlightedEvent.image,
      };
    }),

  // Fetch paginated list of events
  getEvents: protectedProcedure
    .input(GetLembagaEventsInputSchema)
    .output(GetLembagaEventsOutputSchema)
    .query(async ({ ctx, input }) => {
      const limit = 10;
      const offset = (input.page - 1) * limit;

      const [events, totalEvents] = await Promise.all([
        ctx.db.query.events.findMany({
          where: (event, { eq }) => eq(event.org_id, input.lembagaId),
          orderBy: (event, { desc }) => [desc(event.start_date)],
          limit,
          offset,
        }),
        ctx.db.query.events
          .findMany({
            where: (event, { eq }) => eq(event.org_id, input.lembagaId),
            columns: { id: true },
          })
          .then((events) => events.length),
      ]);

      return {
        events: events.map((event) => ({
          id: event.id,
          nama: event.name,
          deskripsi: event.description,
          poster: event.image,
          start_date: event.start_date,
        })),
        totalPages: Math.ceil(totalEvents / limit),
      };
    }),

  editProfil: lembagaScopedProcedure
    .input(EditProfilLembagaInputSchema)
    .output(EditProfilLembagaOutputSchema)
    .mutation(async ({ ctx, input }) => {
      if (input.gambar) {
        // Foto profil lembaga disimpan di akun Owner, bukan akun pengelola.
        const [target] = await ctx.db
          .select({ userId: lembaga.userId })
          .from(lembaga)
          .where(eq(lembaga.id, ctx.lembagaId))
          .limit(1);
        if (target?.userId) {
          await ctx.db
            .update(users)
            .set({
              image: input.gambar,
            })
            .where(eq(users.id, target.userId));
        }
      }

      await ctx.db
        .update(lembaga)
        .set({
          name: input.nama,
          description: input.deskripsi,
          ...(input.tipe ? { type: input.tipe } : {}),
          ...(input.singkatan !== undefined
            ? { acronym: input.singkatan || null }
            : {}),
        })
        .where(eq(lembaga.id, ctx.lembagaId));

      return {
        success: true,
      };
    }),
};
