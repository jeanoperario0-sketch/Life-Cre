# Development and test image for the Laravel backend.
# Based on the official Composer image (PHP CLI on Alpine) so Composer and PHP share one image.
# Production images are defined later (ADR-0016); this one is for local work and CI only.
FROM composer:2

# gd + exif (Phase 09, ADR-0012): uploaded images are re-encoded to drop metadata after orientation is applied.
RUN apk add --no-cache postgresql-libs icu-libs libjpeg-turbo libpng libwebp freetype \
 && apk add --no-cache --virtual .build-deps $PHPIZE_DEPS postgresql-dev icu-dev libjpeg-turbo-dev libpng-dev libwebp-dev freetype-dev \
 && docker-php-ext-configure gd --with-jpeg --with-webp --with-freetype \
 && docker-php-ext-install pdo_pgsql intl bcmath pcntl gd exif \
 && apk del .build-deps

# Phase 13: keep function arguments (journal text, keys, passwords) out of stack traces in logs and failed_jobs.
RUN echo 'zend.exception_ignore_args = On' > /usr/local/etc/php/conf.d/lifeos.ini \
 && echo 'expose_php = Off' >> /usr/local/etc/php/conf.d/lifeos.ini

WORKDIR /app
