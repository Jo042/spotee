"use client";

import { useState } from "react";
import { useMutation } from "@apollo/client/react";
import { Heart } from "lucide-react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/hooks/useAuth";
import { LIKE_SPOT, UNLIKE_SPOT } from "@/graphql/mutations/like";
import { formatCount } from "@/lib/format";

interface LikeButtonProps {
  spotId: string;
  likeCount: number;
  isLiked: boolean | null;
  /** compact: カードの中（アイコンと数字）。labeled: 詳細ページ（アイコンと「いいね 128」） */
  variant?: "compact" | "labeled";
}

export function LikeButton({
  spotId,
  likeCount,
  isLiked,
  variant = "compact",
}: LikeButtonProps) {
  const { user } = useAuth();
  const router = useRouter();
  const [popCount, setPopCount] = useState(0);

  // 応答の Spot でキャッシュが正規化される。サーバーは冪等だが、逆の操作の
  // 順番が入れ替わらないよう、応答が返るまで次を送らない
  const optimisticSpot = (nextLiked: boolean) => ({
    __typename: "Spot" as const,
    id: spotId,
    isLiked: nextLiked,
    likeCount: nextLiked ? likeCount + 1 : Math.max(0, likeCount - 1),
  });

  const [likeSpot, { loading: liking }] = useMutation(LIKE_SPOT, {
    variables: { spotId },
    optimisticResponse: { likeSpot: optimisticSpot(true) },
  });
  const [unlikeSpot, { loading: unliking }] = useMutation(UNLIKE_SPOT, {
    variables: { spotId },
    optimisticResponse: { unlikeSpot: optimisticSpot(false) },
  });

  const loading = liking || unliking;

  const handleClick = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!user) {
      router.push("/login");
      return;
    }
    setPopCount((n) => n + 1);
    void (isLiked ? unlikeSpot() : likeSpot());
  };

  const labeled = variant === "labeled";

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={loading}
      aria-pressed={isLiked ?? false}
      aria-label={labeled ? undefined : `いいね ${likeCount}`}
      className={`flex items-center transition-colors disabled:opacity-50 ${
        labeled ? "gap-1.5 text-sm font-medium" : "-m-2 gap-1 p-2 text-xs"
      } ${
        isLiked
          ? "text-rose-500"
          : labeled
            ? "text-gray-900 hover:text-rose-500"
            : "text-gray-500 hover:text-rose-500"
      }`}
    >
      <Heart
        key={popCount}
        size={labeled ? 20 : 16}
        aria-hidden="true"
        className={`${isLiked ? "fill-rose-500" : ""} ${
          popCount > 0 ? "motion-safe:animate-pop" : ""
        }`}
      />
      <span className="tabular-nums">
        {labeled ? `いいね ${formatCount(likeCount)}` : formatCount(likeCount)}
      </span>
    </button>
  );
}
