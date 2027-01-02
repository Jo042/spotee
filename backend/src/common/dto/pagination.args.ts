import { ArgsType, Field, Int } from '@nestjs/graphql';
import { IsOptional, IsString, Max, Min } from 'class-validator';

const PAGE_SIZE_DEFAULT = 20;
/** 画面が一度に頼む最大（20件）に余裕を足した数 */
const PAGE_SIZE_MAX = 50;

const PAGE_SIZE_MESSAGE = `件数は1〜${PAGE_SIZE_MAX}で指定してください`;

/** 一覧を返すクエリの共通の引数 */
@ArgsType()
export class PaginationArgs {
  @Field(() => Int, { nullable: true, defaultValue: PAGE_SIZE_DEFAULT })
  @Min(1, { message: PAGE_SIZE_MESSAGE })
  @Max(PAGE_SIZE_MAX, { message: PAGE_SIZE_MESSAGE })
  first: number;

  /** 中身は並び順によって変わるため、読み取るとき（decodeCursor）に検証する */
  @Field(() => String, { nullable: true })
  @IsOptional()
  @IsString()
  after?: string;
}
