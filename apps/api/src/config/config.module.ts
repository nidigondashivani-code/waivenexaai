import { Global, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { validateEnv } from './env.validation.js';
import { AppConfigService } from './app-config.service.js';

@Global()
@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      // .env.local (secrets, gitignored) wins over .env; real environment variables win over both.
      envFilePath: ['.env.local', '.env'],
      // Tests must never pick up a developer's real database or keys.
      ignoreEnvFile: process.env.NODE_ENV === 'test' || process.env.WAVENEXA_EMBEDDED === '1',
      validate: validateEnv,
    }),
  ],
  providers: [AppConfigService],
  exports: [AppConfigService],
})
export class AppConfigModule {}
