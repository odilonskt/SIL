import { Injectable } from '@nestjs/common';
import {
  SocialPublishResult,
  SocialPublisher,
} from './social-publisher.interface';

@Injectable()
export class SaasFeedPublisher implements SocialPublisher {
  async publish(): Promise<SocialPublishResult> {
    return { success: true };
  }
}
