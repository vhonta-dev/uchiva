import "reflect-metadata";
import { fileURLToPath } from "node:url";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { apiValidation } from "./api-errors.ts";
import { AppModule } from "./app.module.ts";

const app = await NestFactory.create<NestExpressApplication>(AppModule);
app.useBodyParser("raw", {
  type: "application/vnd.ping-pong.voice",
  limit: 196144,
  inflate: false,
});
app.useBodyParser("raw", { type: "application/octet-stream", limit: "5mb" });
app.setGlobalPrefix("api");
app.useGlobalPipes(apiValidation);
const webRoot = new URL("../../web/dist/", import.meta.url);
app.useStaticAssets(fileURLToPath(webRoot));
const webIndex = fileURLToPath(new URL("index.html", webRoot));
for (const path of [
  "/",
  "/players",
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
await app.listen(Number(process.env.PORT ?? 3000));
