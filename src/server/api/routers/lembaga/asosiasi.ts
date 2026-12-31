/** Permintaan asosiasi mahasiswa ke kegiatan dan lembaga. */
import { TRPCError } from '@trpc/server';
import { and, count, desc, eq, ilike, inArray } from 'drizzle-orm';
import { type z } from 'zod';
import { lembagaScopedProcedure } from '~/server/api/trpc';
import {
  associationRequests,
  associationRequestsLembaga,
  events,
  lembaga,
  users,
} from '~/server/db/schema';

import {
  AcceptRequestAssociationInputSchema,
  AcceptRequestAssociationLembagaInputSchema,
  AcceptRequestAssociationLembagaOutputSchema,
  AcceptRequestAssociationOutputSchema,
  DeclineRequestAssociationInputSchema,
  DeclineRequestAssociationLembagaInputSchema,
  DeclineRequestAssociationLembagaOutputSchema,
  DeclineRequestAssociationOutputSchema,
  GetAllRequestAssociationInputSchema,
  GetAllRequestAssociationKegiatanInputSchema,
  GetAllRequestAssociationLembagaOutputSchema,
  GetAllRequestAssociationOutputSchema,
  GetAllRequestAssociationSummaryInputSchema,
  GetAllRequestedAssociationSummaryOutputSchema,
} from '../../types/lembaga.type';
import {
  addLembagaMember,
  isLembagaMember,
  isPeriodMember,
  upsertPlacementByText,
} from '../organization/membership';

/**
 * Status permintaan berubah di antara pengecekan dan penulisan, biasanya karena
 * pengurus lain baru saja memutuskannya. Penulisan status selalu bersyarat
 * `status = 'Pending'`, jadi keputusan yang pertama masuk yang berlaku.
 */
function requestAlreadyDecided(): never {
  throw new TRPCError({
    code: 'CONFLICT',
    message:
      'Permintaan asosiasi ini baru saja diproses. Muat ulang untuk melihat statusnya.',
  });
}

export const asosiasiProcedures = {
  getAllRequestAssociationSummary: lembagaScopedProcedure
    .input(GetAllRequestAssociationSummaryInputSchema)
    .output(GetAllRequestedAssociationSummaryOutputSchema)
    .query(async ({ ctx, input }) => {
      const conditions1 = [eq(lembaga.id, ctx.lembagaId)];
      const conditions2 = [eq(events.org_id, ctx.lembagaId)];

      if (input.name) {
        conditions1.push(ilike(lembaga.name, `%${input.name}%`));
        conditions2.push(ilike(events.name, `%${input.name}%`));
      }

      const res = [] as z.infer<
        typeof GetAllRequestedAssociationSummaryOutputSchema
      >;

      const lembaga1 = await ctx.db
        .select({
          name: lembaga.name,
          image: users.image,
        })
        .from(lembaga)
        .innerJoin(users, eq(lembaga.userId, users.id))
        .where(and(...conditions1));

      if (lembaga1) {
        const countLembagaRequests = await ctx.db
          .select({
            count: count(),
          })
          .from(associationRequestsLembaga)
          .where(
            and(
              eq(associationRequestsLembaga.lembagaId, ctx.lembagaId),
              eq(associationRequestsLembaga.status, 'Pending'),
            ),
          );

        if (Number(countLembagaRequests[0]?.count ?? 0) > 0) {
          res.push({
            id: ctx.lembagaId,
            name: lembaga1[0]?.name ?? '',
            total_requests: Number(countLembagaRequests[0]?.count ?? 0),
            type: 'Lembaga',
            image: lembaga1[0]?.image ?? null,
          });
        }
      }

      const eventslist = await ctx.db
        .select({
          id: events.id,
          name: events.name,
          image: events.image,
        })
        .from(events)
        .where(and(...conditions2));

      // Get all pending requests for these events in a single grouped query
      const eventIds = eventslist.map((e) => e.id);
      let eventRequestCounts: { event_id: string; count: number }[] = [];
      if (eventIds.length > 0) {
        eventRequestCounts = (await ctx.db
          .select({
            event_id: associationRequests.event_id,
            count: count(),
          })
          .from(associationRequests)
          .where(
            and(
              eq(associationRequests.status, 'Pending'),
              // Only for events in our list
              eventIds.length === 1
                ? eq(associationRequests.event_id, eventIds[0]!)
                : inArray(associationRequests.event_id, eventIds),
            ),
          )
          .groupBy(associationRequests.event_id)) as {
          event_id: string;
          count: number;
        }[];
      }
      // Map event_id to count
      const eventCountMap = new Map<string, number>();
      for (const row of eventRequestCounts) {
        eventCountMap.set(row.event_id, Number(row.count));
      }
      for (const event of eventslist) {
        const count = eventCountMap.get(event.id) ?? 0;
        if (count === 0) continue;
        res.push({
          id: event.id,
          name: event.name ?? '',
          total_requests: count,
          type: 'Kegiatan',
          image: event.image ?? null,
        });
      }
      return res;
    }),

  // Fetch all associated events with lembaga
  getAllRequestAssociation: lembagaScopedProcedure
    .input(GetAllRequestAssociationKegiatanInputSchema)
    .output(GetAllRequestAssociationOutputSchema)
    .query(async ({ ctx, input }) => {
      const eventOrg = await ctx.db.query.events.findFirst({
        where: eq(events.id, input.event_id),
        columns: { org_id: true },
      });

      if (!eventOrg) {
        throw new TRPCError({
          code: 'NOT_FOUND',
          message: 'Kegiatan tidak ditemukan',
        });
      }

      if (eventOrg.org_id !== ctx.lembagaId) {
        throw new TRPCError({
          code: 'UNAUTHORIZED',
          message: 'Anda tidak memiliki izin untuk mengakses data ini.',
        });
      }

      const conditions = [
        eq(associationRequests.event_id, input.event_id),
        eq(associationRequests.status, 'Pending'),
      ];

      if (input.division && input.division.length > 0) {
        conditions.push(inArray(associationRequests.division, input.division));
      }

      const requests = await ctx.db
        .select({
          event_id: associationRequests.event_id,
          event_name: events.name,
          user_id: associationRequests.user_id,
          image: users.image,
          mahasiswa_name: users.name,
          division: associationRequests.division,
          position: associationRequests.position,
        })
        .from(associationRequests)
        .innerJoin(users, eq(associationRequests.user_id, users.id))
        .innerJoin(events, eq(associationRequests.event_id, events.id))
        .where(and(...conditions))
        .orderBy(desc(associationRequests.created_at));

      return requests.map((req) => ({
        event_id: req.event_id ?? '',
        event_name: req.event_name ?? '',
        user_id: req.user_id ?? '',
        image: req.image ?? null,
        mahasiswa_name: req.mahasiswa_name ?? '',
        division: req.division ?? '',
        position: req.position ?? '',
      }));
    }),

  acceptRequestAssociation: lembagaScopedProcedure
    .input(AcceptRequestAssociationInputSchema)
    .output(AcceptRequestAssociationOutputSchema)
    .mutation(async ({ ctx, input }) => {
      try {
        const isExistAndAuthorized = await ctx.db
          .select({ id: associationRequests.id })
          .from(associationRequests)
          .innerJoin(
            events,
            and(
              eq(associationRequests.event_id, events.id),
              eq(events.org_id, ctx.lembagaId),
            ),
          )
          .where(
            and(
              eq(associationRequests.event_id, input.event_id),
              eq(associationRequests.user_id, input.user_id),
              eq(associationRequests.status, 'Pending'),
            ),
          )
          .limit(1);

        if (isExistAndAuthorized.length === 0) {
          throw new TRPCError({
            code: 'NOT_FOUND',
            message: 'Permintaan asosiasi tidak ditemukan.',
          });
        }

        if (await isPeriodMember(ctx.db, input.event_id, input.user_id)) {
          throw new TRPCError({
            code: 'BAD_REQUEST',
            message:
              'User sudah terdaftar di dalam kegiatan, silahkan edit posisi dan divisi di halaman kegiatan tersebut.',
          });
        }

        const eventToUpdate = await ctx.db.query.events.findFirst({
          where: and(
            eq(events.id, input.event_id),
            eq(events.org_id, ctx.lembagaId),
          ),
          columns: {
            id: true,
            participant_count: true,
          },
        });

        if (!eventToUpdate) {
          throw new TRPCError({
            code: 'UNAUTHORIZED',
          });
        }

        await ctx.db.transaction(async (tx) => {
          // Klaim permintaan lebih dulu; penempatan hanya ditulis bila klaim berhasil.
          const claimed = await tx
            .update(associationRequests)
            .set({
              status: 'Accepted',
            })
            .where(
              and(
                eq(associationRequests.event_id, input.event_id),
                eq(associationRequests.user_id, input.user_id),
                eq(associationRequests.status, 'Pending'),
              ),
            )
            .returning({ id: associationRequests.id });
          if (claimed.length === 0) requestAlreadyDecided();

          await upsertPlacementByText(tx, {
            periodId: input.event_id,
            userId: input.user_id,
            division: input.division,
            position: input.position,
            createdBy: ctx.session.user.id,
          });
        });

        return {
          success: true,
        };
      } catch (error) {
        if (error instanceof TRPCError) {
          throw error;
        }
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message:
            'Terjadi kesalahan tak terduga saat menerima permintaan asosiasi.',
        });
      }
    }),

  declineRequestAssociation: lembagaScopedProcedure
    .input(DeclineRequestAssociationInputSchema)
    .output(DeclineRequestAssociationOutputSchema)
    .mutation(async ({ ctx, input }) => {
      try {
        const isExistAndAuthorized = await ctx.db
          .select({ id: associationRequests.id })
          .from(associationRequests)
          .innerJoin(
            events,
            and(
              eq(associationRequests.event_id, events.id),
              eq(events.org_id, ctx.lembagaId),
            ),
          )
          .where(
            and(
              eq(associationRequests.event_id, input.event_id),
              eq(associationRequests.user_id, input.user_id),
              eq(associationRequests.status, 'Pending'),
            ),
          )
          .limit(1);

        if (isExistAndAuthorized.length === 0) {
          throw new TRPCError({
            code: 'NOT_FOUND',
            message: 'Permintaan asosiasi tidak ditemukan.',
          });
        }

        const declined = await ctx.db
          .update(associationRequests)
          .set({
            status: 'Declined',
          })
          .where(
            and(
              eq(associationRequests.event_id, input.event_id),
              eq(associationRequests.user_id, input.user_id),
              eq(associationRequests.status, 'Pending'),
            ),
          )
          .returning({ id: associationRequests.id });
        if (declined.length === 0) requestAlreadyDecided();

        return {
          success: true,
        };
      } catch (error) {
        if (error instanceof TRPCError) {
          throw error;
        }
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message:
            'Terjadi kesalahan tak terduga saat menolak permintaan asosiasi.',
        });
      }
    }),

  getAllRequestAssociationLembaga: lembagaScopedProcedure
    .input(GetAllRequestAssociationInputSchema)
    .output(GetAllRequestAssociationLembagaOutputSchema)
    .query(async ({ ctx, input }) => {
      const conditions = [
        eq(associationRequestsLembaga.lembagaId, ctx.lembagaId),
      ];

      conditions.push(eq(associationRequestsLembaga.status, 'Pending'));

      if (input.division && input.division.length > 0) {
        conditions.push(
          inArray(associationRequestsLembaga.division, input.division),
        );
      }

      const requests = await ctx.db
        .select({
          user_id: associationRequestsLembaga.user_id,
          image: users.image,
          mahasiswa_name: users.name,
          division: associationRequestsLembaga.division,
          position: associationRequestsLembaga.position,
        })
        .from(associationRequestsLembaga)
        .where(and(...conditions))
        .innerJoin(users, eq(associationRequestsLembaga.user_id, users.id))
        .orderBy(desc(associationRequestsLembaga.created_at));
      return {
        requests: requests.map((req) => ({
          user_id: req.user_id ?? '',
          image: req.image ?? null,
          mahasiswa_name: req.mahasiswa_name ?? '',
          division: req.division ?? '',
          position: req.position ?? '',
        })),
      };
    }),

  acceptRequestAssociationLembaga: lembagaScopedProcedure
    .input(AcceptRequestAssociationLembagaInputSchema)
    .output(AcceptRequestAssociationLembagaOutputSchema)
    .mutation(async ({ ctx, input }) => {
      try {
        const isExistAndAuthorized = await ctx.db
          .select({ id: associationRequestsLembaga.id })
          .from(associationRequestsLembaga)
          .where(
            and(
              eq(associationRequestsLembaga.lembagaId, ctx.lembagaId),
              eq(associationRequestsLembaga.user_id, input.user_id),
              eq(associationRequestsLembaga.status, 'Pending'),
            ),
          )
          .limit(1);

        if (isExistAndAuthorized.length === 0) {
          throw new TRPCError({
            code: 'NOT_FOUND',
            message: 'Permintaan asosiasi tidak ditemukan atau sudah diproses.',
          });
        }

        // Check if user is already a member of the lembaga
        if (await isLembagaMember(ctx.db, ctx.lembagaId, input.user_id)) {
          throw new TRPCError({
            code: 'BAD_REQUEST',
            message:
              'User sudah terdaftar di dalam lembaga, silahkan edit posisi dan divisi di halaman anggota.',
          });
        }

        await ctx.db.transaction(async (tx) => {
          // Klaim permintaan lebih dulu; anggota hanya ditambahkan bila klaim berhasil.
          const claimed = await tx
            .update(associationRequestsLembaga)
            .set({
              status: 'Accepted',
            })
            .where(
              and(
                eq(associationRequestsLembaga.lembagaId, ctx.lembagaId),
                eq(associationRequestsLembaga.user_id, input.user_id),
                eq(associationRequestsLembaga.status, 'Pending'),
              ),
            )
            .returning({ id: associationRequestsLembaga.id });
          if (claimed.length === 0) requestAlreadyDecided();

          await addLembagaMember(tx, {
            lembagaId: ctx.lembagaId,
            userId: input.user_id,
            division: input.division,
            position: input.position,
            actorId: ctx.session.user.id,
          });
        });

        return {
          success: true,
          message: 'Permintaan asosiasi berhasil diterima.',
        };
      } catch (error) {
        if (error instanceof TRPCError) {
          throw error;
        }
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message:
            'Terjadi kesalahan tak terduga saat menerima permintaan asosiasi.',
        });
      }
    }),

  declineRequestAssociationLembaga: lembagaScopedProcedure
    .input(DeclineRequestAssociationLembagaInputSchema)
    .output(DeclineRequestAssociationLembagaOutputSchema)
    .mutation(async ({ ctx, input }) => {
      try {
        // Check if the request exists and is pending
        const isExistAndAuthorized = await ctx.db
          .select({ id: associationRequestsLembaga.id })
          .from(associationRequestsLembaga)
          .where(
            and(
              eq(associationRequestsLembaga.lembagaId, ctx.lembagaId),
              eq(associationRequestsLembaga.user_id, input.user_id),
              eq(associationRequestsLembaga.status, 'Pending'),
            ),
          )
          .limit(1);

        if (isExistAndAuthorized.length === 0) {
          throw new TRPCError({
            code: 'NOT_FOUND',
            message: 'Permintaan asosiasi tidak ditemukan atau sudah diproses.',
          });
        }

        // Update the association request status to 'Declined'
        const declined = await ctx.db
          .update(associationRequestsLembaga)
          .set({
            status: 'Declined',
          })
          .where(
            and(
              eq(associationRequestsLembaga.lembagaId, ctx.lembagaId),
              eq(associationRequestsLembaga.user_id, input.user_id),
              eq(associationRequestsLembaga.status, 'Pending'),
            ),
          )
          .returning({ id: associationRequestsLembaga.id });
        if (declined.length === 0) requestAlreadyDecided();

        return {
          success: true,
          message: 'Permintaan asosiasi berhasil ditolak.',
        };
      } catch (error) {
        if (error instanceof TRPCError) {
          throw error;
        }
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message:
            'Terjadi kesalahan tak terduga saat menolak permintaan asosiasi.',
        });
      }
    }),
};
