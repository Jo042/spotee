import { InputType, Field } from '@nestjs/graphql';
import {
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { IsStorageImageUrl } from '../../common/validation/is-storage-image-url.decorator';
import { NAME_MAX_LENGTH, BIO_MAX_LENGTH } from './user-input.constants';

/** 送らなかった項目は変えない。自己紹介と画像は、null を送ると消える */
@InputType()
export class UpdateProfileInput {
  // IsOptional は null も素通りさせるので、名前には使わない
  @Field(() => String, {
    nullable: true,
    description: '送らなければ変わらない。null は受け付けない',
  })
  @ValidateIf((_, value) => value !== undefined)
  @IsString()
  @Matches(/\S/, { message: '名前を入力してください' })
  @MaxLength(NAME_MAX_LENGTH, {
    message: `名前は${NAME_MAX_LENGTH}文字以内で入力してください`,
  })
  name?: string;

  @Field(() => String, {
    nullable: true,
    description: '送らなければ変わらない。null で消える',
  })
  @IsOptional()
  @IsString()
  @MaxLength(BIO_MAX_LENGTH, {
    message: `自己紹介は${BIO_MAX_LENGTH}文字以内で入力してください`,
  })
  bio?: string | null;

  @Field(() => String, {
    nullable: true,
    description: '送らなければ変わらない。null で消える',
  })
  @IsOptional()
  @IsStorageImageUrl('avatars')
  avatarUrl?: string | null;
}
