import { randomUUID } from "node:crypto";
import postgres from "postgres";

const BASE_URL = process.env.BASE_URL ?? "http://localhost:3000";
const ADMIN_DB_URL = process.env.VERIFY_DATABASE_URL;
const APP_DB_URL = process.env.VERIFY_APP_DATABASE_URL;
const INITIAL_CREDITS = Number(process.env.INITIAL_CREDITS ?? 50);

let failures = 0;

const pass = (name) => console.log(`PASS  ${name}`);
const fail = (name, detail) => {
  failures += 1;
  console.error(`FAIL  ${name}${detail ? ` — ${detail}` : ""}`);
};
const check = (condition, name, detail) =>
  condition ? pass(name) : fail(name, detail);

class CookieJar {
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

const request = async (path, options = {}) => {
  const headers = { Origin: BASE_URL, ...(options.headers ?? {}) };

  if (options.jar) {
    headers.Cookie = options.jar.header;
  }
  if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
  }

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

const json = async (response) => {
  try {
    return await response.json();
  } catch {
    return null;
  }
};

const signUp = async (label) => {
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

const assignmentPayload = (title, idempotencyKey) => ({
  title,
  dueDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
  questionTypes: [
    { type: "Short Answer Questions", noOfQuestions: 2, marks: 2 },
  ],
  additionalInstructions: "Phase 2 verification only",
  syllabusText: "Photosynthesis and cellular respiration.",
  paperMeta: {
    schoolName: "Verification School",
    subject: "Biology",
    className: "8",
    section: "A",
    timeAllowed: "45 minutes",
    maxMarks: "4",
    instructions: "Attempt all questions.",
  },
  idempotencyKey,
});

const main = async () => {
  console.log(`Verifying ${BASE_URL}\n`);

  /* 0. Google OAuth is hidden when its env vars are omitted */
  const signInPage = await request("/sign-in");
  const signInHtml = await signInPage.text();
  check(
    signInPage.status === 200 && !signInHtml.includes("Continue with Google"),
    "Google OAuth button is hidden when GOOGLE_* env vars are absent",
    `status ${signInPage.status}`,
  );

  /* 1. Unauthenticated access */
  const anonList = await request("/api/assignments");
  check(
    anonList.status === 401,
    "unauthenticated GET /api/assignments returns 401",
    `got ${anonList.status}`,
  );

  const anonGenerate = await request(
    `/api/assignments/${randomUUID()}/generate`,
    { method: "POST" },
  );
  check(
    anonGenerate.status === 401,
    "unauthenticated POST /api/assignments/:id/generate returns 401",
    `got ${anonGenerate.status}`,
  );

  const anonPdf = await request(
    `/api/assignments/${randomUUID()}/pdf`,
  );
  check(
    anonPdf.status === 401,
    "unauthenticated PDF export returns 401",
    `got ${anonPdf.status}`,
  );

  /* 2. Two independent users */
  const userA = await signUp("User A");
  const userB = await signUp("User B");

  const listA = await request("/api/assignments", { jar: userA.jar });
  const listABody = await json(listA);
  check(listA.status === 200, "User A can list assignments");
  check(
    Array.isArray(listABody) && listABody.length === 0,
    "new workspace starts with no assignments",
    JSON.stringify(listABody),
  );

  /* 3. Create a paper for A (reserves one credit) */
  const createA = await request("/api/assignments", {
    method: "POST",
    jar: userA.jar,
    body: assignmentPayload("User A Paper", randomUUID()),
  });
  const paperA = await json(createA);
  check(createA.status === 201, "User A creates an assignment", `got ${createA.status}`);
  check(
    Boolean(paperA?._id && paperA?.activeRun?.id),
    "created assignment has a durable run",
    JSON.stringify(paperA),
  );

  const creditsA = await json(
    await request("/api/credits", { jar: userA.jar }),
  );
  check(
    creditsA?.balance === INITIAL_CREDITS - 1,
    `credit reservation debits one credit (${INITIAL_CREDITS - 1})`,
    JSON.stringify(creditsA),
  );

  /* 4. Cross-tenant access must fail */
  const bGet = await request(`/api/assignments/${paperA._id}`, {
    jar: userB.jar,
  });
  check(bGet.status === 404, "User B cannot read A's paper", `got ${bGet.status}`);

  const bRegenerate = await request(
    `/api/assignments/${paperA._id}/regenerate`,
    { method: "POST", jar: userB.jar, body: { idempotencyKey: randomUUID() } },
  );
  check(
    bRegenerate.status === 404,
    "User B cannot regenerate A's paper",
    `got ${bRegenerate.status}`,
  );

  const bGenerate = await request(
    `/api/assignments/${paperA._id}/generate`,
    { method: "POST", jar: userB.jar },
  );
  check(
    bGenerate.status === 404,
    "User B cannot start generation for A's paper",
    `got ${bGenerate.status}`,
  );

  const bEvents = await request(`/api/runs/${paperA.activeRun.id}/events`, {
    jar: userB.jar,
  });
  check(
    bEvents.status === 404,
    "User B cannot stream A's run events",
    `got ${bEvents.status}`,
  );

  const bPdf = await request(`/api/assignments/${paperA._id}/pdf`, {
    jar: userB.jar,
  });
  check(
    bPdf.status === 404,
    "User B cannot download A's PDF",
    `got ${bPdf.status}`,
  );

  const aGet = await request(`/api/assignments/${paperA._id}`, {
    jar: userA.jar,
  });
  check(aGet.status === 200, "User A can still read their own paper");

  /* 5. RLS + PDF answer-key isolation (requires the admin DB URL) */
  let workspaceA = null;

  if (ADMIN_DB_URL) {
    const admin = postgres(ADMIN_DB_URL, { max: 1 });

    try {
      const [paperRow] = await admin`
        select workspace_id from papers where id = ${paperA._id}
      `;
      workspaceA = paperRow?.workspace_id;

      check(Boolean(workspaceA), "admin query resolved A's workspace id");

      const content = {
        sections: [
          {
            title: "Section A",
            instruction: "Attempt all questions",
            totalMarks: 4,
            questions: [
              {
                questionNumber: 1,
                text: "State the purpose of chlorophyll.",
                difficulty: "Easy",
                marks: 2,
                answer: "SECRET_ANSWER_ONE",
              },
              {
                questionNumber: 2,
                text: "Name the site of the Calvin cycle.",
                difficulty: "Easy",
                marks: 2,
                answer: "SECRET_ANSWER_TWO",
              },
            ],
          },
        ],
      };

      const [version] = await admin`
        insert into paper_versions
          (workspace_id, paper_id, version, content, total_marks, question_count)
        values
          (${workspaceA}, ${paperA._id}, 1, ${admin.json(content)}, 4, 2)
        returning id
      `;

      await admin`
        update papers
        set latest_version_id = ${version.id}, status = 'done', active_run_id = null
        where id = ${paperA._id}
      `;

      await admin`
        update generation_runs
        set status = 'succeeded', finished_at = now()
        where id = ${paperA.activeRun.id}
      `;

      const aWithResult = await json(
        await request(`/api/assignments/${paperA._id}`, { jar: userA.jar }),
      );
      check(
        aWithResult?.result?.sections?.length === 1,
        "owner sees the validated paper version",
      );

      const studentPdf = await request(
        `/api/assignments/${paperA._id}/pdf?variant=student`,
        { jar: userA.jar },
      );
      const answerPdf = await request(
        `/api/assignments/${paperA._id}/pdf?variant=answer-key`,
        { jar: userA.jar },
      );

      check(
        studentPdf.status === 200 && answerPdf.status === 200,
        "owner can download both PDF variants",
        `${studentPdf.status}/${answerPdf.status}`,
      );

      const studentBytes = Buffer.from(await studentPdf.arrayBuffer());
      const answerBytes = Buffer.from(await answerPdf.arrayBuffer());
      check(
        studentBytes.length < answerBytes.length,
        "student PDF is smaller than the answer-key PDF",
        `${studentBytes.length} vs ${answerBytes.length}`,
      );

      const bPdfWithVersion = await request(
        `/api/assignments/${paperA._id}/pdf?variant=student`,
        { jar: userB.jar },
      );
      check(
        bPdfWithVersion.status === 404,
        "User B still cannot download A's generated PDF",
        `got ${bPdfWithVersion.status}`,
      );
    } finally {
      await admin.end();
    }
  } else {
    console.log("SKIP  RLS/PDF checks (VERIFY_DATABASE_URL not set)");
  }

  if (APP_DB_URL) {
    const app = postgres(APP_DB_URL, { max: 1 });

    try {
      const [unset] = await app`select count(*)::int as count from papers`;
      check(
        unset.count === 0,
        "RLS fails closed without app.workspace_id",
        `saw ${unset.count} rows`,
      );

      if (workspaceA) {
        await app`select set_config('app.workspace_id', ${workspaceA}, false)`;
        const [scoped] = await app`
          select count(*)::int as count from papers where id = ${paperA._id}
        `;
        check(
          scoped.count === 1,
          "RLS exposes rows for the matching workspace",
          `saw ${scoped.count} rows`,
        );
        await app`select set_config('app.workspace_id', '', false)`;
      }
    } finally {
      await app.end();
    }
  } else {
    console.log("SKIP  direct RLS assertion (VERIFY_APP_DATABASE_URL not set)");
  }

  /* 6. Workspace switching + isolation */
  const workspacesA = await json(
    await request("/api/workspaces", { jar: userA.jar }),
  );
  const workspacesB = await json(
    await request("/api/workspaces", { jar: userB.jar }),
  );

  check(
    workspacesA?.workspaces?.length === 1,
    "User A has one provisioned workspace",
    JSON.stringify(workspacesA),
  );
  check(
    workspacesB?.workspaces?.length === 1,
    "User B has one provisioned workspace",
    JSON.stringify(workspacesB),
  );

  const crossSwitch = await request("/api/workspaces/switch", {
    method: "POST",
    jar: userA.jar,
    body: { workspaceId: workspacesB.activeWorkspaceId },
  });
  check(
    crossSwitch.status === 404,
    "User A cannot switch into B's workspace",
    `got ${crossSwitch.status}`,
  );

  const createWorkspace = await request("/api/workspaces", {
    method: "POST",
    jar: userA.jar,
    body: { name: "Second Workspace" },
  });
  const second = await json(createWorkspace);
  check(
    createWorkspace.status === 201,
    "User A can create a second workspace",
    `got ${createWorkspace.status}`,
  );

  const switchToSecond = await request("/api/workspaces/switch", {
    method: "POST",
    jar: userA.jar,
    body: { workspaceId: second.workspace.id },
  });
  check(switchToSecond.status === 200, "User A can switch workspace");

  const listSecond = await json(
    await request("/api/assignments", { jar: userA.jar }),
  );
  check(
    Array.isArray(listSecond) && listSecond.length === 0,
    "the new workspace does not see the first workspace's paper",
    JSON.stringify(listSecond),
  );

  const switchBack = await request("/api/workspaces/switch", {
    method: "POST",
    jar: userA.jar,
    body: { workspaceId: workspacesA.activeWorkspaceId },
  });
  check(switchBack.status === 200, "User A can switch back");

  const listBack = await json(
    await request("/api/assignments", { jar: userA.jar }),
  );
  check(
    Array.isArray(listBack) && listBack.some((paper) => paper._id === paperA._id),
    "switching back restores access to the original paper",
  );

  /* 7. Reverse isolation */
  const createB = await request("/api/assignments", {
    method: "POST",
    jar: userB.jar,
    body: assignmentPayload("User B Paper", randomUUID()),
  });
  const paperB = await json(createB);
  check(createB.status === 201, "User B creates an assignment");

  const aReadsB = await request(`/api/assignments/${paperB._id}`, {
    jar: userA.jar,
  });
  check(
    aReadsB.status === 404,
    "User A cannot read B's paper",
    `got ${aReadsB.status}`,
  );

  /* 8. Generation burst rate limit (5 / 60s per workspace) */
  const rateUser = await signUp("Rate Limit User");
  let lastRateStatus = 0;
  let lastRateHeaders = null;

  for (let attempt = 0; attempt < 6; attempt += 1) {
    const response = await request(
      `/api/assignments/${randomUUID()}/generate`,
      { method: "POST", jar: rateUser.jar },
    );
    lastRateStatus = response.status;
    lastRateHeaders = response.headers;
    // Drain the body so the connection can be reused.
    await response.arrayBuffer();
  }

  check(
    lastRateStatus === 429,
    "generation burst limit returns 429 on the 6th request",
    `got ${lastRateStatus}`,
  );
  check(
    Boolean(lastRateHeaders?.get("retry-after")),
    "429 includes Retry-After",
  );
  check(
    Boolean(lastRateHeaders?.get("x-ratelimit-limit")),
    "429 includes X-RateLimit-Limit",
  );
  check(
    Boolean(lastRateHeaders?.get("x-ratelimit-remaining")),
    "429 includes X-RateLimit-Remaining",
  );
  check(
    Boolean(lastRateHeaders?.get("x-ratelimit-reset")),
    "429 includes X-RateLimit-Reset",
  );

  console.log(
    `\n${failures === 0 ? "ALL CHECKS PASSED" : `${failures} CHECK(S) FAILED`}`,
  );
  process.exit(failures === 0 ? 0 : 1);
};

main().catch((error) => {
  console.error("Verification crashed:", error);
  process.exit(1);
});
