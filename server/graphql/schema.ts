import { buildSchema } from "graphql";

export const schema = buildSchema(`
  type Profile {
    bio: String
    phone: String
    privateNotes: String
  }

  type Invoice {
    id: Int
    amount: Float
    status: String
  }

  type Order {
    id: Int
    status: String
    total: Float
    """
    Nested field. Pass invoiceId to look up a SPECIFIC invoice instead of
    this order's own one — that override is where Category 15's nested-object
    lab lives.
    """
    invoice(invoiceId: Int): Invoice
  }

  type User {
    id: Int
    name: String
    email: String
    role: String
    organizationId: Int
    profile: Profile
  }

  type Report {
    id: Int
    title: String
    body: String
    organizationId: Int
  }

  type Organization {
    id: Int
    name: String
    userCount: Int
  }

  type Query {
    "Always returns your own account — never vulnerable, useful as a sanity check."
    me: User
    "Object BOLA: returns any user by id, no ownership check."
    user(id: Int!): User
    "Correctly checks ownership at this level — see Order.invoice for where the bug actually is."
    order(id: Int!): Order
    "No ownership check at all — combine several aliased calls to this in one request."
    orderStatus(id: Int!): Order
    "No tenant check — returns any organization by id."
    organization(id: Int!): Organization
    "No role check — meant for admins/org managers only."
    adminReports: [Report]
  }

  type Mutation {
    "No ownership check — updates any user's profile bio by id."
    updateProfileBio(userId: Int!, bio: String!): User
  }
`);
