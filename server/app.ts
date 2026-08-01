import express from "express";
import { sessionMiddleware } from "./auth/session";
import { attachCurrentUser } from "./middleware/currentUser";
import { authRouter } from "./routes/auth";
import { catalogRouter } from "./routes/catalog";
import { labsRouter } from "./labs";
import { graphqlRouter } from "./routes/graphql";

export const app = express();

app.use(express.json());
app.use(sessionMiddleware);
app.use(attachCurrentUser);

app.get("/api/health", (_req, res) => {
  res.json({ status: "ok", phase: 10, message: "AuthzLab API is running" });
});

app.use("/api/auth", authRouter);
app.use("/api", catalogRouter);
app.use("/api", labsRouter);
app.use("/api/graphql", graphqlRouter);
