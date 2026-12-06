import { gql } from "@/graphql/generated";

export const LIKE_SPOT = gql(`
  mutation LikeSpot($spotId: ID!) {
    likeSpot(spotId: $spotId) {
      id
      isLiked
      likeCount
    }
  }
`);

export const UNLIKE_SPOT = gql(`
  mutation UnlikeSpot($spotId: ID!) {
    unlikeSpot(spotId: $spotId) {
      id
      isLiked
      likeCount
    }
  }
`);
