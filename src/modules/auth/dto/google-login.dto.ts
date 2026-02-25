import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString } from 'class-validator';

export class GoogleLoginDto {
  @ApiProperty({ description: 'Google ID token from the client' })
  @IsString()
  @IsNotEmpty({ message: 'ID token is required' })
  idToken: string;
}
