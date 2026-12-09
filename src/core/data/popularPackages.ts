// Built with Antigravity IDE
/** Very well-known npm package names, used to spot lookalike (typosquat) names. */
export const popularPackages: { readonly lastUpdated: string; readonly names: readonly string[] } =
  {
    lastUpdated: "2026-12-08",
    names: `
    react react-dom preact vue svelte solid-js next nuxt gatsby astro express koa fastify hono
    @nestjs/core @nestjs/common @angular/core @angular/common react-router react-router-dom
    redux react-redux @reduxjs/toolkit redux-thunk redux-saga mobx zustand jotai immer vuex pinia
    vue-router swr @tanstack/react-query axios node-fetch cross-fetch got superagent request
    undici form-data qs query-string ws socket.io socket.io-client graphql @apollo/client lodash
    lodash-es underscore ramda date-fns moment moment-timezone dayjs luxon uuid nanoid classnames
    clsx chalk picocolors colors color commander yargs minimist inquirer enquirer prompts ora
    execa shelljs cross-env dotenv rimraf mkdirp glob fast-glob minimatch micromatch chokidar
    fs-extra graceful-fs semver debug bluebird rxjs async p-limit zod yup joi ajv class-validator
    class-transformer valibot typescript ts-node tsx tslib esbuild @swc/core rollup vite vitest
    webpack webpack-cli webpack-dev-server parcel turbo lerna @babel/core @babel/preset-env
    @babel/preset-react @babel/preset-typescript @babel/runtime babel-loader ts-loader css-loader
    style-loader sass-loader sass less postcss autoprefixer tailwindcss styled-components
    @emotion/react @emotion/styled @mui/material antd bootstrap react-bootstrap framer-motion
    react-icons lucide-react react-hook-form formik react-select react-dnd react-table recharts
    chart.js d3 three jquery jest ts-jest babel-jest mocha chai sinon jasmine karma cypress
    playwright @playwright/test puppeteer @testing-library/react @testing-library/jest-dom jsdom
    happy-dom supertest nock msw enzyme nyc eslint prettier eslint-config-prettier
    eslint-plugin-react eslint-plugin-import eslint-plugin-react-hooks @typescript-eslint/parser
    @typescript-eslint/eslint-plugin typescript-eslint stylelint husky lint-staged nodemon
    concurrently pm2 npm-run-all cors helmet morgan body-parser cookie-parser express-session
    multer compression passport passport-local jsonwebtoken bcrypt bcryptjs argon2 crypto-js
    express-rate-limit mongoose mongodb mysql mysql2 mssql pg sqlite3 better-sqlite3 redis
    ioredis knex sequelize typeorm prisma @prisma/client drizzle-orm firebase firebase-admin
    aws-sdk @aws-sdk/client-s3 googleapis stripe twilio nodemailer winston pino bunyan log4js
    sharp jimp canvas pdfkit marked markdown-it remark dompurify sanitize-html cheerio xml2js
    csv-parse papaparse js-yaml yaml electron react-native expo i18next react-i18next validator
    mime mime-types serve-static http-proxy-middleware
  `
      .trim()
      .split(/\s+/),
  };
