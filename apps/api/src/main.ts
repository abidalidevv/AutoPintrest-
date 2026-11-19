import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import { AppModule } from './app.module.js';
import { ProblemDetailsFilter } from './filters/http-exception.filter.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  app.setGlobalPrefix('api/v1');
  app.useGlobalFilters(new ProblemDetailsFilter());

  app.use(cookieParser());
  app.use(
    cors({
      origin: [process.env.APP_URL || 'http://localhost:3000', 'http://127.0.0.1:3000'],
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

  const port = process.env.PORT || 4000;
  await app.listen(port);
  console.log(`[PinPilot API] Server running on http://localhost:${port}/api/v1`);
  console.log(`[PinPilot API] Swagger OpenAPI docs available at http://localhost:${port}/api/docs`);
}

bootstrap();
