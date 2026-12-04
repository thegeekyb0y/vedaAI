import { randomUUID } from "node:crypto";

export const BASE_URL = process.env.BASE_URL ?? "http://localhost:3000";

export class CookieJar {
  cookies = new Map();

  absorb(response) {
    const setCookies =
      response.headers.getSetCookie?.() ??
      (response.headers.get("set-cookie")
        ? [response.headers.get("set-cookie")]
        : []);

    for (const raw of setCookies) {
      const [pair] = raw.split(";");
      const separator = pair.indexOf("=");
      if (separator > 0) {
        this.cookies.set(
          pair.slice(0, separator),
          pair.slice(separator + 1),
        );
      }
    }
  }

  get header() {
    return [...this.cookies.entries()]
      .map(([name, value]) => `${name}=${value}`)
      .join("; ");
  }

  get hasSession() {
    return [...this.cookies.keys()].some((name) =>
      name.toLowerCase().includes("session_token"),
    );
  }
}

export const request = async (path, options = {}) => {
  const headers = { Origin: BASE_URL, ...(options.headers ?? {}) };

  if (options.jar) headers.Cookie = options.jar.header;
  if (options.body !== undefined) headers["Content-Type"] = "application/json";

  const response = await fetch(`${BASE_URL}${path}`, {
    method: options.method ?? "GET",
    headers,
    body:
      options.body === undefined ? undefined : JSON.stringify(options.body),
    redirect: "manual",
  });

  options.jar?.absorb(response);
  return response;
};

export const json = async (response) => {
  try {
    return await response.json();
  } catch {
    return null;
  }
};

export const signUp = async (label) => {
  const jar = new CookieJar();
  const email = `verify-${randomUUID()}@example.com`;
  const password = "VerifyPass123!";

  const response = await request("/api/auth/sign-up/email", {
    method: "POST",
    jar,
    body: { name: label, email, password },
  });

  if (response.status !== 200 && response.status !== 201) {
    throw new Error(
      `sign-up for ${label} failed (${response.status}): ${await response.text()}`,
    );
  }

  if (!jar.hasSession) {
    const signIn = await request("/api/auth/sign-in/email", {
      method: "POST",
      jar,
      body: { email, password },
    });
    if (!signIn.ok) {
      throw new Error(
        `sign-in for ${label} failed (${signIn.status}): ${await signIn.text()}`,
      );
    }
  }

  if (!jar.hasSession) {
    throw new Error(`no session cookie issued for ${label}`);
  }

  return { jar, email, password };
};
