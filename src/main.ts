import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { ConfigService } from '@nestjs/config';
import helmet from 'helmet';
import * as compression from 'compression';
import * as cookieParser from 'cookie-parser';
import { NestExpressApplication } from '@nestjs/platform-express';
import { join } from 'path';
import { AppModule } from './app.module';
import { LoggerService } from './common/logger/logger.service';
import { SanitizeInterceptor } from './common/interceptors/sanitize.interceptor';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bufferLogs: true,
    rawBody: true, // logistics callbacks are verified over the exact bytes received
  });

  const configService = app.get(ConfigService);
  const logger = app.get(LoggerService);

  app.useLogger(logger);

  // Serve static files
  app.useStaticAssets(join(__dirname, '..', 'uploads'), {
    prefix: '/uploads/',
  });

  // Security
  app.use(helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' }, // Allow images to be loaded from different origins
  }));

  // CORS configuration
  const allowedOrigins = [
    configService.get('FRONTEND_URL'),
    'https://kmercart.com',
    'https://www.kmercart.com',
    'https://kmercart.onrender.com',
    'https://backend-haz9.onrender.com',
    'http://localhost:3000',
    'http://localhost:5173',
  ].filter(Boolean);

  app.enableCors({
    origin: (origin, callback) => {
      if (!origin) return callback(null, true);

      if (
        origin.includes('onrender.com') ||
        origin.includes('kmercart.com') ||
        origin.includes('netlify.app') ||
        origin.includes('146.190.52.160')
      ) {
        return callback(null, true);
      }

      if (allowedOrigins.some(allowed => origin.startsWith(allowed))) {
        callback(null, true);
      } else {
        if (configService.get('NODE_ENV') !== 'production') {
          callback(null, true);
        } else {
          callback(new Error('Not allowed by CORS'));
        }
      }
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'Accept'],
    exposedHeaders: ['Set-Cookie'],
    preflightContinue: false,
    optionsSuccessStatus: 204,
  });

  // Compression
  app.use(compression());

  // Cookie parser
  app.use(cookieParser());

  // Global prefix
  app.setGlobalPrefix(configService.get('API_PREFIX') || 'api');

  // Global interceptors
  app.useGlobalInterceptors(new SanitizeInterceptor());

  // Validation pipe
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: {
        enableImplicitConversion: true,
      },
    }),
  );

  // Swagger documentation (disabled in production to avoid API exposure)
  if (configService.get('NODE_ENV') !== 'production') {
    const config = new DocumentBuilder()
      .setTitle('KmerCart API')
      .setDescription('KmerCart E-Commerce Platform API Documentation')
      .setVersion('1.0')
      .addBearerAuth()
      .addTag('auth', 'Authentication endpoints')
      .addTag('users', 'User management')
      .addTag('products', 'Product management')
      .addTag('categories', 'Category management')
      .addTag('cart', 'Shopping cart')
      .addTag('orders', 'Order management')
      .addTag('reviews', 'Product reviews')
      .addTag('vendors', 'Vendor dashboard')
      .addTag('payouts', 'Vendor payouts')
      .addTag('notifications', 'User notifications')
      .addTag('payments', 'Payment processing')
      .addTag('analytics', 'Analytics and reports')
      .build();

    const document = SwaggerModule.createDocument(app, config);
    SwaggerModule.setup('api/docs', app, document);
  }

  const port = configService.get('PORT') || 3001;
  await app.listen(port);

  logger.log(`Application is running on: http://localhost:${port}`);
  logger.log(`API Documentation: http://localhost:${port}/api/docs`);
}

bootstrap();
