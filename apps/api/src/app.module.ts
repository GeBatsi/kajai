import { Module } from '@nestjs/common'
import { ConfigModule } from '@nestjs/config'
import { validateEnvironment } from './config/env.validation'
import { ThrottlerModule } from '@nestjs/throttler'
import { PrismaModule } from './prisma/prisma.module'
import { FoodsModule } from './foods/foods.module';
import { IngredientsModule } from './ingredients/ingredients.module';
import { ProductAvailabilityModule } from './product-availability/product-availability.module';
import { StoresModule } from './stores/stores.module';
import { AuditModule } from './audit/audit.module';
import { AuthModule } from './auth/auth.module';
import { UsersModule } from './users/users.module';
import { MailModule } from './mail/mail.module';
// import { TokenService } from './token/token.service';
import { TokenModule } from './token/token.module';
import { HealthController } from './health/health.controller'
import { NutritionCorrectionsModule } from './nutrition-corrections/nutrition-corrections.module'

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env.local', '.env', '../../.env.local', '../../.env'],
      validate: validateEnvironment,
    }),
    PrismaModule,
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 100 }]),
    FoodsModule,
    NutritionCorrectionsModule,
    IngredientsModule,
    ProductAvailabilityModule,
    StoresModule,
    AuditModule,
    AuthModule,
    UsersModule,
    MailModule,
    TokenModule,
  ],
  controllers: [HealthController],
  providers: [],
})
export class AppModule {}

