import { NotFoundException } from '@nestjs/common';
import { LikeService } from './like.service';
import type { PrismaService } from '../../prisma/prisma.service';

const ME = 'user-me';
const SPOT = 'spot-1';

const createService = ({
  spotExists = true,
  created = 1,
  deleted = 1,
}: { spotExists?: boolean; created?: number; deleted?: number } = {}) => {
  const tx = {
    like: {
      createMany: jest.fn().mockResolvedValue({ count: created }),
      deleteMany: jest.fn().mockResolvedValue({ count: deleted }),
    },
    spot: {
      update: jest.fn().mockResolvedValue({ id: SPOT, likeCount: 1 }),
      findUniqueOrThrow: jest.fn().mockResolvedValue({ id: SPOT }),
    },
  };
  const prisma = {
    spot: {
      findUnique: jest.fn().mockResolvedValue(spotExists ? { id: SPOT } : null),
    },
    $transaction: jest.fn((run: (client: typeof tx) => unknown) => run(tx)),
  };

  return {
    tx,
    prisma,
    service: new LikeService(prisma as unknown as PrismaService),
  };
};

describe('LikeService', () => {
  describe('いいねする', () => {
    it('いいねの行を作り、数を1増やす', async () => {
      const { service, tx } = createService({ created: 1 });

      await service.like(ME, SPOT);

      expect(tx.like.createMany).toHaveBeenCalledWith({
        data: [{ userId: ME, spotId: SPOT }],
        skipDuplicates: true,
      });
      expect(tx.spot.update).toHaveBeenCalledWith({
        where: { id: SPOT },
        data: { likeCount: { increment: 1 } },
      });
    });

    it('いいね済みでも成功し、数は変えない（作れた行が0件なら加算しない）', async () => {
      const { service, tx } = createService({ created: 0 });

      await expect(service.like(ME, SPOT)).resolves.toEqual({ id: SPOT });
      expect(tx.spot.update).not.toHaveBeenCalled();
    });

    it('存在しないスポットは NotFoundException になる', async () => {
      const { service, prisma } = createService({ spotExists: false });

      await expect(service.like(ME, SPOT)).rejects.toThrow(NotFoundException);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });
  });

  describe('取り消す', () => {
    it('自分のいいねの行を消し、数を1減らす', async () => {
      const { service, tx } = createService({ deleted: 1 });

      await service.unlike(ME, SPOT);

      expect(tx.like.deleteMany).toHaveBeenCalledWith({
        where: { userId: ME, spotId: SPOT },
      });
      expect(tx.spot.update).toHaveBeenCalledWith({
        where: { id: SPOT },
        data: { likeCount: { decrement: 1 } },
      });
    });

    it('いいねしていなくても成功し、数は変えない（消せた行が0件なら減算しない）', async () => {
      const { service, tx } = createService({ deleted: 0 });

      await expect(service.unlike(ME, SPOT)).resolves.toEqual({ id: SPOT });
      expect(tx.spot.update).not.toHaveBeenCalled();
    });

    it('存在しないスポットは NotFoundException になる', async () => {
      const { service, prisma } = createService({ spotExists: false });

      await expect(service.unlike(ME, SPOT)).rejects.toThrow(NotFoundException);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });
  });
});
