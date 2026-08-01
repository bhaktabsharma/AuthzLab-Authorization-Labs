import { Router } from "express";
import { graphql } from "graphql";
import { schema } from "../graphql/schema";
import { rootValue } from "../graphql/resolvers";
import { requireAuth } from "../middleware/currentUser";

export const graphqlRouter = Router();
graphqlRouter.use(requireAuth);

graphqlRouter.post("/", async (req, res) => {
  const { query, variables } = req.body ?? {};
  if (typeof query !== "string") {
    return res.status(400).json({ errors: [{ message: "Request body must include a 'query' string" }] });
  }

  const result = await graphql({
    schema,
    source: query,
    rootValue,
    variableValues: variables,
    contextValue: { currentUser: req.currentUser! },
  });

  res.json(result);
});
