import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import type { SpotNode } from '../spot/dto/spot.object';

@Injectable()
export class LikeService {
  constructor(private prisma: PrismaService) {}

  /** いいね済みでも成功扱いにする。数は行を作れたときだけ増やす */
  async like(userId: string, spotId: string): Promise<SpotNode> {
    await this.assertSpotExists(spotId);

    return this.prisma.$transaction(async (tx) => {
      // 重複は例外にせず0件として返させる（ON CONFLICT DO NOTHING）。
      // トランザクションの中で例外が起きると、PostgreSQL はその後の数の更新を受け付けない
      const { count } = await tx.like.createMany({
        data: [{ userId, spotId }],
        skipDuplicates: true,
      });
      if (count === 0) {
        return tx.spot.findUniqueOrThrow({ where: { id: spotId } });
      }
      return tx.spot.update({
        where: { id: spotId },
        data: { likeCount: { increment: 1 } },
      });
    });
  }

  /** いいねしていなくても成功扱いにする。数は行を消せたときだけ減らす */
  async unlike(userId: string, spotId: string): Promise<SpotNode> {
    await this.assertSpotExists(spotId);

    return this.prisma.$transaction(async (tx) => {
      const { count } = await tx.like.deleteMany({ where: { userId, spotId } });
      if (count === 0) {
        return tx.spot.findUniqueOrThrow({ where: { id: spotId } });
      }
      return tx.spot.update({
        where: { id: spotId },
        data: { likeCount: { decrement: 1 } },
      });
    });
  }

  async isLiked(userId: string, spotId: string): Promise<boolean> {
    const like = await this.prisma.like.findUnique({
      where: { userId_spotId: { userId, spotId } },
      select: { id: true },
    });
    return like !== null;
  }

  async getLikedSpotIdsByUser(userId: string): Promise<string[]> {
    const likes = await this.prisma.like.findMany({
      where: { userId },
      select: { spotId: true },
    });
    return likes.map((l) => l.spotId);
  }

  private async assertSpotExists(spotId: string): Promise<void> {
    const spot = await this.prisma.spot.findUnique({
      where: { id: spotId },
      select: { id: true },
    });

    if (!spot) {
      throw new NotFoundException(`Spot with id ${spotId} not found`);
    }
  }
}
