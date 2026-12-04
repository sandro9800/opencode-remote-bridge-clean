import { timingSafeEqual } from "node:crypto";
export function createAuthentication(token) {
  if (!token || token.length < 32) throw new Error("Bridge token is missing or too short. Run the installer to generate one.");
  const expected = Buffer.from(token, "utf8");
  return function authenticate(req, res, next) {
    const match = /^Bearer\s+(.+)$/i.exec(req.headers.authorization || "");
    const supplied = Buffer.from(match?.[1] || "", "utf8");
    if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) return res.status(401).json({error:"Unauthorized"});
    next();
  };
}
