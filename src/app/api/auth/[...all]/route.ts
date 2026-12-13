import { auth } from "@/server/auth/auth";

// Better Auth's own endpoints (sign-in, sign-up, sign-out, session). Its limiter and origin check run here.
export const GET = (request: Request) => auth().handler(request);
export const POST = (request: Request) => auth().handler(request);
