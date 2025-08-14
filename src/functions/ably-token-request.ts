import dotenv from "dotenv";
import * as Ably from "ably";
import type { Handler } from "@netlify/functions";

dotenv.config();

const handler: Handler = async (event) => {
  const apiKey = process.env.ABLY_API_KEY;
  if (!apiKey) {
    return {
      statusCode: 500,
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ error: "ABLY_API_KEY is not defined" }),
    };
  }

  const clientIdParam: string | undefined =
    event.queryStringParameters?.clientId ?? undefined;
  const clientId: string =
    clientIdParam && clientIdParam.trim().length > 0
      ? clientIdParam
      : "anonymous";

  const rest = new Ably.Rest({ key: apiKey });
  const tokenRequest = await rest.auth.createTokenRequest({ clientId });
  return {
    statusCode: 200,
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(tokenRequest),
  };
};

export { handler };
