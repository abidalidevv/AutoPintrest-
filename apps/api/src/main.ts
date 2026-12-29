import 'reflect-metadata';
import { resolveUploadsDir, resolvePinReadRoot, assertRuntimeSecrets } from '@pinpilot/config';
import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import fs from 'node:fs';
import { AppModule } from './app.module.js';
import { ProblemDetailsFilter } from './filters/http-exception.filter.js';

async function bootstrap() {
  assertRuntimeSecrets();
  const app = await NestFactory.create(AppModule);

  // 1. Security Headers Middleware
  app.use((_req: express.Request, res: express.Response, next: express.NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('X-XSS-Protection', '1; mode=block');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    next();
  });

  // 2. Serve static generated 1000x1500 PNG creatives safely from canonical monorepo path
  const uploadsDir = resolveUploadsDir();
  fs.mkdirSync(uploadsDir, { recursive: true });
  app.use(
    '/uploads',
    express.static(uploadsDir, {
      dotfiles: 'ignore',
      index: false,
      maxAge: '1d',
    }),
    (req: express.Request, res: express.Response, next: express.NextFunction) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') return next();
      const root = resolvePinReadRoot('/uploads' + req.path, uploadsDir);
      if (root === uploadsDir) return next();
      res.sendFile(req.path.slice(1), { root, dotfiles: 'deny', maxAge: '1d' });
    },
  );

  app.setGlobalPrefix('api/v1');
  app.useGlobalFilters(new ProblemDetailsFilter());
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    }),
  );

  app.use(cookieParser());
  const allowedOrigins = process.env.CORS_ALLOWED_ORIGINS
    ? process.env.CORS_ALLOWED_ORIGINS.split(',').map((s) => s.trim())
    : [process.env.APP_URL || 'http://localhost:3000', 'http://127.0.0.1:3000'];

  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) return callback(null, true);
        if (allowedOrigins.includes(origin)) return callback(null, true);
        return callback(new Error(`Origin ${origin} not allowed by CORS`), false);
      },
      credentials: true,
    }),
  );

  const config = new DocumentBuilder()
    .setTitle('PinPilot AI Core API')
    .setDescription('RESTful services for PinPilot AI content operations platform')
    .setVersion('2.0')
    .addCookieAuth('pinpilot_session')
    .build();

  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('api/docs', app, document);

  app.enableShutdownHooks();

  const port = process.env.PORT || 4000;
  await app.listen(port, process.env.API_BIND_HOST || '127.0.0.1');
  console.log(`[PinPilot API] Server running on http://localhost:${port}/api/v1`);
  console.log(`[PinPilot API] Swagger OpenAPI docs available at http://localhost:${port}/api/docs`);
}

bootstrap();
