// PROTOTYPE (throwaway) — organogram editor backend. Not production quality:
// no tests, minimal error handling beyond what's needed to keep the demo
// honest about the rules we designed (posisi = leaf, owner vs admin scope).
import { TRPCError } from '@trpc/server';
import { and, eq, isNull } from 'drizzle-orm';

import {
  createTRPCRouter,
  lembagaScopedProcedure,
} from '~/server/api/trpc';
import {
  kehimpunan,
  organizationMembership,
  organizationStructure,
  organizationUnit,
  users,
  type OrganogramUnitKind,
} from '~/server/db/schema';

import {
  AssignMemberInputSchema,
  ChangeKindInputSchema,
  CreateUnitInputSchema,
  DeleteUnitInputSchema,
  GetTreeInputSchema,
  GetTreeOutputSchema,
  ListLembagaMembersInputSchema,
  ListLembagaMembersOutputSchema,
  MoveUnitInputSchema,
  UnassignMemberInputSchema,
} from '../types/organogram.type';

async function ensureActiveStructure(
  db: typeof import('~/server/db').db,
  lembagaId: string,
) {
  const existing = await db.query.organizationStructure.findFirst({
    where: and(
      eq(organizationStructure.lembagaId, lembagaId),
      eq(organizationStructure.is_active, true),
    ),
  });
  if (existing) return existing;

  const [created] = await db
    .insert(organizationStructure)
    .values({ lembagaId, name: 'Struktur Organisasi', is_active: true })
    .returning();
  if (!created) {
    throw new TRPCError({
      code: 'INTERNAL_SERVER_ERROR',
      message: 'Gagal membuat struktur organisasi.',
    });
  }
  return created;
}

// Unit-kind hierarchy rank (posisi is handled separately as the leaf case).
// A non-posisi child must rank strictly after its parent — skipping a level
// is fine (depth is flexible per lembaga), going sideways/backward isn't
// (e.g. a Bidang can't be placed under another Bidang).
const UNIT_KIND_RANK: Record<'bidang' | 'divisi' | 'subdivisi', number> = {
  bidang: 0,
  divisi: 1,
  subdivisi: 2,
};
const UNIT_KIND_LABEL: Record<'bidang' | 'divisi' | 'subdivisi', string> = {
  bidang: 'Bidang',
  divisi: 'Divisi',
  subdivisi: 'Subdivisi',
};

// Root (no parent) has no kind constraint. Called only when both parent and
// child are non-posisi units (posisi-as-parent is already rejected earlier;
// posisi-as-child has no rank of its own and is always a valid leaf).
function assertValidChildKind(
  parentKind: 'bidang' | 'divisi' | 'subdivisi',
  childKind: 'bidang' | 'divisi' | 'subdivisi',
) {
  if (UNIT_KIND_RANK[childKind] <= UNIT_KIND_RANK[parentKind]) {
    throw new TRPCError({
      code: 'BAD_REQUEST',
      message: `${UNIT_KIND_LABEL[childKind]} tidak bisa diletakkan di bawah ${UNIT_KIND_LABEL[parentKind]}.`,
    });
  }
}

// Walk up from `candidateAncestorId` to make sure `unitId` is not among its
// ancestors — prevents reparenting a node under its own descendant.
async function assertNotCyclic(
  db: typeof import('~/server/db').db,
  unitId: string,
  newParentId: string,
) {
  let cursor: string | null = newParentId;
  while (cursor) {
    if (cursor === unitId) {
      throw new TRPCError({
        code: 'BAD_REQUEST',
        message: 'Tidak bisa memindahkan unit ke bawah anaknya sendiri.',
      });
    }
    const parent: { parent_id: string | null } | undefined =
      await db.query.organizationUnit.findFirst({
        where: eq(organizationUnit.id, cursor),
        columns: { parent_id: true },
      });
    cursor = parent?.parent_id ?? null;
  }
}

export const organogramRouter = createTRPCRouter({
  getTree: lembagaScopedProcedure
    .input(GetTreeInputSchema)
    .output(GetTreeOutputSchema)
    .query(async ({ ctx, input }) => {
      const structure = await ctx.db.query.organizationStructure.findFirst({
        where: and(
          eq(organizationStructure.lembagaId, input.lembagaId),
          eq(organizationStructure.is_active, true),
        ),
      });
      if (!structure) return { structureId: null, nodes: [] };

      const units = await ctx.db.query.organizationUnit.findMany({
        where: eq(organizationUnit.structure_id, structure.id),
        with: {
          memberships: {
            where: eq(organizationMembership.status, 'aktif'),
            with: { user: { columns: { id: true, name: true, image: true } } },
          },
        },
        orderBy: (u, { asc }) => [asc(u.level), asc(u.sort_order)],
      });

      return {
        structureId: structure.id,
        nodes: units.map((u) => ({
          id: u.id,
          parentId: u.parent_id,
          name: u.name,
          kind: u.kind,
          positionType: u.position_type ?? null,
          unitCategory: u.unit_category ?? null,
          level: u.level,
          sortOrder: u.sort_order,
          members: u.memberships.map((m) => ({
            membershipId: m.id,
            userId: m.user_id,
            name: m.user.name,
            image: m.user.image,
          })),
        })),
      };
    }),

  createUnit: lembagaScopedProcedure
    .input(CreateUnitInputSchema)
    .mutation(async ({ ctx, input }) => {
      const structure = await ensureActiveStructure(ctx.db, input.lembagaId);

      let level = 1;
      if (input.parentId) {
        const parent = await ctx.db.query.organizationUnit.findFirst({
          where: eq(organizationUnit.id, input.parentId),
        });
        if (!parent || parent.structure_id !== structure.id) {
          throw new TRPCError({
            code: 'NOT_FOUND',
            message: 'Parent unit tidak ditemukan.',
          });
        }
        if (parent.kind === 'posisi') {
          throw new TRPCError({
            code: 'BAD_REQUEST',
            message: 'Posisi tidak boleh punya sub-unit/posisi di bawahnya.',
          });
        }
        if (input.kind !== 'posisi') {
          assertValidChildKind(parent.kind, input.kind);
        }
        level = parent.level + 1;
      }

      if (input.kind === 'posisi' && !input.positionType) {
        throw new TRPCError({
          code: 'BAD_REQUEST',
          message: 'Posisi butuh position_type (struktural/fungsional).',
        });
      }

      const siblings = await ctx.db.query.organizationUnit.findMany({
        where: input.parentId
          ? eq(organizationUnit.parent_id, input.parentId)
          : and(
              eq(organizationUnit.structure_id, structure.id),
              isNull(organizationUnit.parent_id),
            ),
        columns: { sort_order: true },
      });
      const nextSortOrder =
        siblings.reduce((max, s) => Math.max(max, s.sort_order), -1) + 1;

      const [created] = await ctx.db
        .insert(organizationUnit)
        .values({
          structure_id: structure.id,
          parent_id: input.parentId,
          name: input.name,
          kind: input.kind,
          position_type: input.kind === 'posisi' ? input.positionType : null,
          unit_category:
            input.kind === 'bidang' ? (input.unitCategory ?? null) : null,
          level,
          sort_order: nextSortOrder,
        })
        .returning();

      return created;
    }),

  moveUnit: lembagaScopedProcedure
    .input(MoveUnitInputSchema)
    .mutation(async ({ ctx, input }) => {
      const unit = await ctx.db.query.organizationUnit.findFirst({
        where: eq(organizationUnit.id, input.unitId),
      });
      if (!unit) {
        throw new TRPCError({ code: 'NOT_FOUND' });
      }

      const isReparent = input.newParentId !== unit.parent_id;
      // Design rule: Owner can reparent across the whole tree; Admin can
      // only reorder siblings (no moving a node under a different parent).
      // The current admin-grant model is lembaga-wide, not per-unit-scoped,
      // so this is the closest enforceable approximation for the prototype.
      if (isReparent && ctx.lembagaAccess !== 'owner') {
        throw new TRPCError({
          code: 'FORBIDDEN',
          message: 'Hanya Owner Lembaga yang dapat memindahkan unit antar induk.',
        });
      }

      let newLevel = unit.level;
      if (isReparent) {
        if (input.newParentId) {
          await assertNotCyclic(ctx.db, unit.id, input.newParentId);
          const newParent = await ctx.db.query.organizationUnit.findFirst({
            where: eq(organizationUnit.id, input.newParentId),
          });
          if (!newParent || newParent.structure_id !== unit.structure_id) {
            throw new TRPCError({
              code: 'NOT_FOUND',
              message: 'Parent baru tidak ditemukan.',
            });
          }
          if (newParent.kind === 'posisi') {
            throw new TRPCError({
              code: 'BAD_REQUEST',
              message: 'Tidak bisa drop di atas node Posisi (posisi = leaf).',
            });
          }
          if (unit.kind !== 'posisi') {
            assertValidChildKind(newParent.kind, unit.kind);
          }
          newLevel = newParent.level + 1;
        } else {
          newLevel = 1;
        }
      }

      await ctx.db
        .update(organizationUnit)
        .set({
          parent_id: input.newParentId,
          sort_order: input.newSortOrder,
          level: newLevel,
        })
        .where(eq(organizationUnit.id, unit.id));

      if (isReparent && newLevel !== unit.level) {
        // Prototype-scale (30-100 nodes): plain recursive walk is fine.
        const shiftDescendantLevels = async (
          parentId: string,
          parentLevel: number,
        ) => {
          const children = await ctx.db.query.organizationUnit.findMany({
            where: eq(organizationUnit.parent_id, parentId),
          });
          for (const child of children) {
            const childLevel = parentLevel + 1;
            await ctx.db
              .update(organizationUnit)
              .set({ level: childLevel })
              .where(eq(organizationUnit.id, child.id));
            await shiftDescendantLevels(child.id, childLevel);
          }
        };
        await shiftDescendantLevels(unit.id, newLevel);
      }

      return { ok: true };
    }),

  changeKind: lembagaScopedProcedure
    .input(ChangeKindInputSchema)
    .mutation(async ({ ctx, input }) => {
      const unit = await ctx.db.query.organizationUnit.findFirst({
        where: eq(organizationUnit.id, input.unitId),
      });
      if (!unit) throw new TRPCError({ code: 'NOT_FOUND' });

      const childCount = await ctx.db.query.organizationUnit.findMany({
        where: eq(organizationUnit.parent_id, unit.id),
        columns: { id: true },
      });
      if (childCount.length > 0) {
        throw new TRPCError({
          code: 'BAD_REQUEST',
          message:
            'Node ini masih punya anak — pindahkan atau hapus dulu sebelum mengubah jenisnya.',
        });
      }

      if (input.kind === 'posisi' && !input.positionType) {
        throw new TRPCError({
          code: 'BAD_REQUEST',
          message: 'Posisi butuh position_type (struktural/fungsional).',
        });
      }

      if (input.kind !== 'posisi' && unit.parent_id) {
        const parent = await ctx.db.query.organizationUnit.findFirst({
          where: eq(organizationUnit.id, unit.parent_id),
        });
        if (parent && parent.kind !== 'posisi') {
          assertValidChildKind(parent.kind, input.kind);
        }
      }

      await ctx.db
        .update(organizationUnit)
        .set({
          kind: input.kind as OrganogramUnitKind,
          position_type: input.kind === 'posisi' ? input.positionType : null,
          unit_category:
            input.kind === 'bidang' ? (input.unitCategory ?? null) : null,
        })
        .where(eq(organizationUnit.id, unit.id));

      return { ok: true };
    }),

  deleteUnit: lembagaScopedProcedure
    .input(DeleteUnitInputSchema)
    .mutation(async ({ ctx, input }) => {
      const children = await ctx.db.query.organizationUnit.findMany({
        where: eq(organizationUnit.parent_id, input.unitId),
        columns: { id: true },
      });
      if (children.length > 0) {
        throw new TRPCError({
          code: 'BAD_REQUEST',
          message: 'Hapus/pindahkan dulu anak-anaknya sebelum hapus unit ini.',
        });
      }
      await ctx.db
        .delete(organizationUnit)
        .where(eq(organizationUnit.id, input.unitId));
      return { ok: true };
    }),

  listLembagaMembers: lembagaScopedProcedure
    .input(ListLembagaMembersInputSchema)
    .output(ListLembagaMembersOutputSchema)
    .query(async ({ ctx, input }) => {
      const rows = await ctx.db
        .select({
          userId: users.id,
          name: users.name,
          image: users.image,
        })
        .from(kehimpunan)
        .innerJoin(users, eq(kehimpunan.userId, users.id))
        .where(eq(kehimpunan.lembagaId, input.lembagaId));
      return rows;
    }),

  assignMember: lembagaScopedProcedure
    .input(AssignMemberInputSchema)
    .mutation(async ({ ctx, input }) => {
      const unit = await ctx.db.query.organizationUnit.findFirst({
        where: eq(organizationUnit.id, input.unitId),
      });
      if (!unit) throw new TRPCError({ code: 'NOT_FOUND' });
      if (unit.kind !== 'posisi') {
        throw new TRPCError({
          code: 'BAD_REQUEST',
          message: 'Hanya node Posisi yang bisa di-assign anggota.',
        });
      }
      const [created] = await ctx.db
        .insert(organizationMembership)
        .values({ unit_id: unit.id, user_id: input.userId })
        .returning();
      return created;
    }),

  unassignMember: lembagaScopedProcedure
    .input(UnassignMemberInputSchema)
    .mutation(async ({ ctx, input }) => {
      await ctx.db
        .update(organizationMembership)
        .set({ status: 'nonaktif', left_at: new Date() })
        .where(eq(organizationMembership.id, input.membershipId));
      return { ok: true };
    }),
});
