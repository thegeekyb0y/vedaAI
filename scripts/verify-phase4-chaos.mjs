import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { request, json, signUp } from "./lib/verify-client.mjs";

const ADMIN_DB_URL = process.env.VERIFY_DATABASE_URL;
const APP_DB_URL = process.env.VERIFY_APP_DATABASE_URL;
const BASE_URL = process.env.BASE_URL ?? "http://localhost:3100";

let failures = 0;
const pass = (name) => console.log(`PASS  ${name}`);
const fail = (name, detail) => {
  failures += 1;
  console.error(`FAIL  ${name}${detail ? ` — ${detail}` : ""}`);
};
const check = (condition, name, detail) =>
  condition ? pass(name) : fail(name, detail);

const assignmentBody = (title) => ({
  title,
  dueDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
  questionTypes: [
    { type: "Multiple Choice Questions", noOfQuestions: 2, marks: 1 },
    { type: "Short Answer Questions", noOfQuestions: 2, marks: 2 },
  ],
  additionalInstructions: "Phase 4 chaos verification",
  syllabusText: "Mechanics.",
  paperMeta: {
    schoolName: "Chaos School",
    subject: "Physics",
    className: "9",
    section: "A",
    timeAllowed: "45 minutes",
    maxMarks: "6",
    instructions: "Attempt all questions.",
  },
  idempotencyKey: randomUUID(),
});

const main = async () => {
  if (!ADMIN_DB_URL) throw new Error("VERIFY_DATABASE_URL is required");

  console.log(`Verifying Phase 4 chaos against ${BASE_URL}\n`);

  const user = await signUp("Chaos Teacher");
  const admin = postgres(ADMIN_DB_URL, { max: 2 });

  try {
    /* Security headers + CSP */
    const pageResponse = await request("/sign-in");
    const csp = pageResponse.headers.get("content-security-policy") ?? "";
    check(
      csp.includes("nonce-") &&
        csp.includes("worker-src 'self' blob:") &&
        csp.includes("object-src 'none'"),
      "CSP includes a script nonce, worker-src, and object-src none",
      csp,
    );
    check(
      pageResponse.headers.get("x-content-type-options") === "nosniff",
      "X-Content-Type-Options is nosniff",
    );
    check(
      pageResponse.headers.get("referrer-policy") ===
        "strict-origin-when-cross-origin",
      "Referrer-Policy is strict-origin-when-cross-origin",
    );
    check(
      (pageResponse.headers.get("permissions-policy") ?? "").includes(
        "camera=()",
      ),
      "Permissions-Policy is present",
    );
    check(
      /^[0-9a-f-]{36}$/i.test(pageResponse.headers.get("x-request-id") ?? ""),
      "Proxy correlates requests with x-request-id",
    );

    /* Health check */
    const healthResponse = await request("/api/health");
    const health = await json(healthResponse);
    const healthText = JSON.stringify(health ?? {});
    check(
      healthResponse.status === 200 && health?.checks?.database?.status === "ok",
      "health check reports Postgres connectivity",
      `${healthResponse.status} ${healthText}`,
    );
    check(
      !/postgres(ql)?:\/\//i.test(healthText),
      "health response does not leak connection strings",
    );

    /* Create a paper with a deterministic version */
    const createResponse = await request("/api/assignments", {
      method: "POST",
      jar: user.jar,
      body: assignmentBody("Chaos Paper"),
    });
    const paper = await json(createResponse);
    check(createResponse.status === 201, "creates chaos paper", `got ${createResponse.status}`);

    const [workspaceRow] = await admin`
      select workspace_id from papers where id = ${paper._id}
    `;
    const workspaceId = workspaceRow?.workspace_id;

    const q1Id = randomUUID();
    const q2Id = randomUUID();
    const content = {
      sections: [
        {
          title: "Section A",
          instruction: "Attempt all questions.",
          totalMarks: 6,
          questions: [
            {
              id: q1Id,
              questionNumber: 1,
              questionType: "Multiple Choice Questions",
              text: "Chaos Q1",
              options: [
                { label: "A", text: "One" },
                { label: "B", text: "Two" },
              ],
              difficulty: "Easy",
              bloomLevel: "Remember",
              marks: 2,
              answer: "A",
              rubric: "2 marks for A.",
            },
            {
              id: q2Id,
              questionNumber: 2,
              questionType: "Short Answer Questions",
              text: "Chaos Q2",
              difficulty: "Moderate",
              bloomLevel: "Apply",
              marks: 4,
              answer: "Chaos answer.",
              rubric: "Full marks for a complete answer.",
            },
          ],
        },
      ],
    };

    const [versionOne] = await admin`
      insert into paper_versions
        (workspace_id, paper_id, version, content, total_marks, question_count)
      values
        (${workspaceId}, ${paper._id}, 1, ${admin.json(content)}, 6, 2)
      returning id
    `;
    await admin`
      update papers
      set latest_version_id = ${versionOne.id}, status = 'done', active_run_id = null
      where id = ${paper._id}
    `;
    if (paper.activeRun?.id) {
      await admin`
        update generation_runs
        set status = 'succeeded', finished_at = now()
        where id = ${paper.activeRun.id}
      `;
    }

    /* Concurrent PATCH: one winner, one 409 */
    const bodyA = structuredClone(content.sections);
    bodyA[0].questions[0].text = "Chaos Q1 edited A";
    const bodyB = structuredClone(content.sections);
    bodyB[0].questions[0].text = "Chaos Q1 edited B";

    const [patchA, patchB] = await Promise.all([
      request(`/api/assignments/${paper._id}`, {
        method: "PATCH",
        jar: user.jar,
        body: { sections: bodyA, expectedVersion: 1 },
      }),
      request(`/api/assignments/${paper._id}`, {
        method: "PATCH",
        jar: user.jar,
        body: { sections: bodyB, expectedVersion: 1 },
      }),
    ]);

    const patchStatuses = [patchA.status, patchB.status].sort((a, b) => a - b);
    check(
      patchStatuses[0] === 200 && patchStatuses[1] === 409,
      "concurrent PATCH produces one 200 and one 409",
      `got ${patchStatuses.join("/")}`,
    );

    const winningPatch = patchA.status === 200 ? patchA : patchB;
    const patched = await json(winningPatch);
    const q1 = patched.result.sections[0].questions[0];

    /* Concurrent single-question regeneration: one winner, one 409 */
    const regenBody = {
      sections: patched.result.sections,
      expectedVersion: patched.version,
      hint: "make it harder",
    };

    const [regenA, regenB] = await Promise.all([
      request(
        `/api/assignments/${paper._id}/questions/${q1.id}/regenerate`,
        { method: "POST", jar: user.jar, body: regenBody },
      ),
      request(
        `/api/assignments/${paper._id}/questions/${q1.id}/regenerate`,
        { method: "POST", jar: user.jar, body: regenBody },
      ),
    ]);

    const regenStatuses = [regenA.status, regenB.status].sort((a, b) => a - b);
    check(
      regenStatuses[0] === 200 && regenStatuses[1] === 409,
      "double-click regenerate produces one 200 and one 409",
      `got ${regenStatuses.join("/")}`,
    );

    const winningRegen = regenA.status === 200 ? regenA : regenB;
    const regenerated = await json(winningRegen);
    check(
      regenerated?.result?.sections?.[0]?.questions?.[0]?.text?.includes(
        "(regenerated)",
      ),
      "the winning regeneration changed the target question",
    );

    /* Payload limit */
    const tooLarge = await request("/api/assignments", {
      method: "POST",
      jar: user.jar,
      body: {
        ...assignmentBody("Oversized"),
        title: "x".repeat(600 * 1024),
      },
    });
    const tooLargeBody = await json(tooLarge);
    check(
      tooLarge.status === 413 &&
        tooLargeBody?.error?.code === "PAYLOAD_TOO_LARGE",
      "oversized JSON body returns 413 PAYLOAD_TOO_LARGE",
      `${tooLarge.status} ${JSON.stringify(tooLargeBody)}`,
    );

    /* SSE disconnect: generation must still finish and clean up deterministically */
    const streamPaperResponse = await request("/api/assignments", {
      method: "POST",
      jar: user.jar,
      body: assignmentBody("Disconnect Paper"),
    });
    const streamPaper = await json(streamPaperResponse);
    check(
      streamPaperResponse.status === 201 && Boolean(streamPaper?._id),
      "creates disconnect test paper",
    );

    const controller = new AbortController();
    const streamResponse = await fetch(
      `${BASE_URL}/api/assignments/${streamPaper._id}/generate`,
      {
        method: "POST",
        headers: {
          Origin: BASE_URL,
          Cookie: user.jar.header,
          Accept: "text/event-stream",
        },
        signal: controller.signal,
      },
    );

    check(
      streamResponse.ok && streamResponse.body,
      "starts SSE generation",
      `got ${streamResponse.status}`,
    );

    if (streamResponse.body) {
      const reader = streamResponse.body.getReader();
      await reader.read();
      await reader.cancel();
    }
    controller.abort();

    const deadline = Date.now() + 15_000;
    let runRow = null;
    let paperRow = null;

    while (Date.now() < deadline) {
      [runRow] = await admin`
        select status, lease_token from generation_runs
        where paper_id = ${streamPaper._id}
        order by created_at desc limit 1
      `;
      [paperRow] = await admin`
        select status from papers where id = ${streamPaper._id}
      `;

      if (
        runRow &&
        ["succeeded", "failed", "cancelled"].includes(runRow.status)
      ) {
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 500));
    }

    const [ledger] = await admin`
      select status from credit_ledger
      where ref_id = ${streamPaper._id} and kind = 'reservation'
      order by created_at desc limit 1
    `;
    const [versionCount] = await admin`
      select count(*)::int as count from paper_versions
      where paper_id = ${streamPaper._id}
    `;

    check(
      runRow?.status === "succeeded",
      "disconnected generation reaches a terminal succeeded state",
      JSON.stringify(runRow),
    );
    check(
      runRow?.lease_token === null,
      "disconnected generation releases its lease",
      JSON.stringify(runRow),
    );
    check(
      paperRow?.status === "done" && versionCount?.count === 1,
      "disconnected generation persists exactly one paper version",
      JSON.stringify({ paper: paperRow, versions: versionCount }),
    );
    check(
      ledger?.status === "completed",
      "disconnected generation completes the credit reservation",
      JSON.stringify(ledger),
    );

    /* RLS still fails closed */
    if (APP_DB_URL) {
      const app = postgres(APP_DB_URL, { max: 1 });
      try {
        const [noContext] = await app`
          select count(*)::int as count from paper_versions
          where paper_id = ${paper._id}
        `;
        check(
          noContext.count === 0,
          "RLS fails closed for paper versions with no workspace context",
          `saw ${noContext.count}`,
        );

        await app`select set_config('app.workspace_id', ${workspaceId}, false)`;
        const [withContext] = await app`
          select count(*)::int as count from paper_versions
          where paper_id = ${paper._id}
        `;
        check(
          withContext.count >= 1,
          "RLS exposes the owner's paper versions",
          `saw ${withContext.count}`,
        );
      } finally {
        await app.end();
      }
    }
  } finally {
    await admin.end();
  }

  console.log(
    `\n${failures === 0 ? "ALL CHECKS PASSED" : `${failures} CHECK(S) FAILED`}`,
  );
  process.exit(failures === 0 ? 0 : 1);
};

main().catch((error) => {
  console.error("Chaos verification crashed:", error);
  process.exit(1);
});
