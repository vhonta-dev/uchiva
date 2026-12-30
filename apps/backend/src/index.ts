import "reflect-metadata";
import type { IncomingMessage, ServerResponse } from "node:http";
import { fileURLToPath } from "node:url";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { apiValidation } from "./api-errors.ts";
import { AppModule } from "./app.module.ts";

const app = await NestFactory.create<NestExpressApplication>(AppModule);
app.disable("x-powered-by");
app.use(
  (_request: IncomingMessage, response: ServerResponse, next: () => void) => {
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.setHeader("Referrer-Policy", "no-referrer");
    response.setHeader("X-Frame-Options", "DENY");
    response.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; img-src 'self' blob: data:; frame-ancestors 'none'; base-uri 'none'; object-src 'none'; form-action 'self'; " +
        "script-src 'self' https://apis.google.com; frame-src https://auth.uchiva.vhonta.dev https://accounts.google.com; " +
        "connect-src 'self' https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://auth.uchiva.vhonta.dev",
    );
    next();
  },
);
app.useBodyParser("raw", { type: "application/octet-stream", limit: "5mb" });
app.setGlobalPrefix("api");
app.useGlobalPipes(apiValidation);
const webRoot = new URL("../../web/dist/", import.meta.url);
app.useStaticAssets(fileURLToPath(new URL("assets/", webRoot)), {
  prefix: "/assets/",
  maxAge: "1y",
  immutable: true,
});
app.useStaticAssets(fileURLToPath(webRoot));
const publicPages = ["about", "privacy", "delete-account"] as const;
for (const page of publicPages) {
  app
    .getHttpAdapter()
    .get(
      `/${page}.html`,
      (
        _request: unknown,
        response: { redirect(status: number, path: string): void },
      ) => response.redirect(301, `/${page}`),
    );
}
const publicRoot = new URL("../../web/dist-about/", import.meta.url);
app.useStaticAssets(fileURLToPath(publicRoot));
for (const page of publicPages) {
  const file = fileURLToPath(new URL(`${page}.html`, publicRoot));
  app
    .getHttpAdapter()
    .get(
      `/${page}`,
      (_request: unknown, response: { sendFile(path: string): void }) =>
        response.sendFile(file),
    );
}
const webIndex = fileURLToPath(new URL("index.html", webRoot));
for (const path of [
  "/",
  "/players",
  "/profile",
  "/account/deletion",
  "/admin/players",
  "/stats",
  "/competitions",
  "/competitions/:id",
  "/competitions/:id/games/:gameId",
]) {
  app
    .getHttpAdapter()
    .get(
      path,
      (_request: unknown, response: { sendFile(path: string): void }) => {
        response.sendFile(webIndex);
      },
    );
}
for (const path of ["/games", "/games/:id"]) {
  app
    .getHttpAdapter()
    .get(
      path,
      (_request: unknown, response: { redirect(path: string): void }) => {
        response.redirect("/competitions");
      },
    );
}
app.enableShutdownHooks();
const server = await app.listen(Number(process.env.PORT ?? 3000));
server.keepAliveTimeout = 65_000;
server.headersTimeout = 66_000;
