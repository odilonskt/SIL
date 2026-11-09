import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, IsUUID, MaxLength } from 'class-validator';

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

// #81: teto curto: o nome é um rótulo de lista, não texto livre.
export const CHANNEL_LIST_NAME_MAX_LENGTH = 60;

export class CreateChannelListDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(CHANNEL_LIST_NAME_MAX_LENGTH)
  name: string;
}

export class RenameChannelListDto extends CreateChannelListDto {}

export class AddChannelListItemDto {
  @IsUUID()
  connectionId: string;
}
