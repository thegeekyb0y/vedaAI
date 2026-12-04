import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { request, json, signUp } from "./lib/verify-client.mjs";

const ADMIN_DB_URL = process.env.VERIFY_DATABASE_URL;
const APP_DB_URL = process.env.VERIFY_APP_DATABASE_URL;

let failures = 0;

const pass = (name) => console.log(`PASS  ${name}`);
const fail = (name, detail) => {
  failures += 1;
  console.error(`FAIL  ${name}${detail ? ` — ${detail}` : ""}`);
};
const check = (condition, name, detail) =>
  condition ? pass(name) : fail(name, detail);

const paperMeta = {
  schoolName: "Verify School",
  subject: "Physics",
  className: "9",
  section: "A",
  timeAllowed: "60 minutes",
  maxMarks: "8",
  instructions: "Attempt all questions.",
};

const main = async () => {
  console.log("Verifying Phase 3\n");

  const userA = await signUp("Phase3 User A");
  const userB = await signUp("Phase3 User B");

  /* 1. Blueprint create + list + cross-workspace isolation */
  const blueprintPayload = {
    name: "Verification Blueprint",
    schoolName: "Verify School",
    examTitle: "Unit Test",
    subject: "Physics",
    grade: "9",
    durationMinutes: 60,
    instructions: "Attempt all questions.",
    sections: [
      {
        title: "Section A",
        questionType: "Multiple Choice Questions",
        questionCount: 2,
        marksPerQuestion: 1,
        bloom: { remember: 50, understand: 50, apply: 0, analyze: 0 },
        instruction: "Choose the correct option.",
      },
      {
        title: "Section B",
        questionType: "Short Answer Questions",
        questionCount: 1,
        marksPerQuestion: 5,
        bloom: { remember: 0, understand: 50, apply: 50, analyze: 0 },
        instruction: "Answer briefly.",
      },
    ],
  };

  const createBlueprintResponse = await request("/api/blueprints", {
    method: "POST",
    jar: userA.jar,
    body: blueprintPayload,
  });
  const blueprint = await json(createBlueprintResponse);
  check(
    createBlueprintResponse.status === 201,
    "creates a workspace blueprint",
    `got ${createBlueprintResponse.status}`,
  );
  check(
    blueprint?.totalMarks === 7 && blueprint?.totalQuestions === 3,
    "blueprint totals are computed server-side",
    JSON.stringify({ marks: blueprint?.totalMarks, questions: blueprint?.totalQuestions }),
  );

  const listA = await json(await request("/api/blueprints", { jar: userA.jar }));
  check(
    Array.isArray(listA) && listA.some((row) => row._id === blueprint._id),
    "owner lists their blueprint",
  );

  const listB = await json(await request("/api/blueprints", { jar: userB.jar }));
  check(
    Array.isArray(listB) && listB.length === 0,
    "other workspace sees no blueprints",
    JSON.stringify(listB),
  );

  const bGetsBlueprint = await request(`/api/blueprints/${blueprint._id}`, {
    jar: userB.jar,
  });
  check(
    bGetsBlueprint.status === 404,
    "cross-workspace blueprint read is 404",
    `got ${bGetsBlueprint.status}`,
  );

  const bPatchesBlueprint = await request(`/api/blueprints/${blueprint._id}`, {
    method: "PATCH",
    jar: userB.jar,
    body: { ...blueprintPayload, name: "Hijacked" },
  });
  check(
    bPatchesBlueprint.status === 404,
    "cross-workspace blueprint update is 404",
    `got ${bPatchesBlueprint.status}`,
  );

  const updateBlueprintResponse = await request(
    `/api/blueprints/${blueprint._id}`,
    {
      method: "PATCH",
      jar: userA.jar,
      body: { ...blueprintPayload, name: "Updated Blueprint" },
    },
  );
  const updatedBlueprint = await json(updateBlueprintResponse);
  check(
    updateBlueprintResponse.status === 200 &&
      updatedBlueprint?.name === "Updated Blueprint",
    "owner updates the blueprint",
    `got ${updateBlueprintResponse.status}`,
  );

  /* 2. Create a paper, then inject a deterministic version */
  const createPaperResponse = await request("/api/assignments", {
    method: "POST",
    jar: userA.jar,
    body: {
      title: "Phase 3 Paper",
      dueDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
      questionTypes: [
        {
          type: "Short Answer Questions",
          noOfQuestions: 2,
          marks: 2,
          bloom: { remember: 25, understand: 50, apply: 25, analyze: 0 },
        },
      ],
      additionalInstructions: "Phase 3 verification",
      syllabusText: "Mechanics and optics.",
      paperMeta,
      idempotencyKey: randomUUID(),
    },
  });
  const paper = await json(createPaperResponse);
  check(
    createPaperResponse.status === 201,
    "creates a paper for editing",
    `got ${createPaperResponse.status}`,
  );

  if (!ADMIN_DB_URL) {
    throw new Error("VERIFY_DATABASE_URL is required");
  }

  const admin = postgres(ADMIN_DB_URL, { max: 1 });
  const [workspaceRow] = await admin`
    select workspace_id from papers where id = ${paper._id}
  `;
  const workspaceA = workspaceRow?.workspace_id;

  const q1Id = randomUUID();
  const q2Id = randomUUID();
  const content = {
    sections: [
      {
        title: "Section A",
        instruction: "Attempt all questions.",
        totalMarks: 5,
        questions: [
          {
            id: q1Id,
            questionNumber: 1,
            questionType: "Multiple Choice Questions",
            text: "Which planet is known as the Red Planet?",
            options: [
              { label: "A", text: "Earth" },
              { label: "B", text: "Mars" },
              { label: "C", text: "Venus" },
              { label: "D", text: "Jupiter" },
            ],
            difficulty: "Easy",
            bloomLevel: "Remember",
            marks: 2,
            answer: "(B) Mars",
            rubric: "2 marks for the correct option.",
          },
          {
            id: q2Id,
            questionNumber: 2,
            questionType: "Short Answer Questions",
            text: "Explain photosynthesis.",
            difficulty: "Moderate",
            bloomLevel: "Apply",
            marks: 3,
            answer: "Plants convert light energy into chemical energy.",
            rubric: "1 mark for light, 1 for chlorophyll, 1 for products.",
          },
        ],
      },
    ],
  };

  const [versionOne] = await admin`
    insert into paper_versions
      (workspace_id, paper_id, version, content, total_marks, question_count)
    values
      (${workspaceA}, ${paper._id}, 1, ${admin.json(content)}, 5, 2)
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

  const loaded = await json(
    await request(`/api/assignments/${paper._id}`, { jar: userA.jar }),
  );
  check(loaded?.version === 1, "paper starts at version 1", JSON.stringify(loaded));
  check(loaded?.totalMarks === 5, "paper total marks are 5");

  const bReadsPaper = await request(`/api/assignments/${paper._id}`, {
    jar: userB.jar,
  });
  check(
    bReadsPaper.status === 404,
    "other workspace cannot read the paper",
    `got ${bReadsPaper.status}`,
  );

  /* 3. Edit version + PDF separation */
  const editedSections = structuredClone(loaded.result.sections);
  editedSections[0].questions[0].text = "Edited: Which planet is the Red Planet?";
  editedSections[0].questions[0].marks = 4;

  const patchResponse = await request(`/api/assignments/${paper._id}`, {
    method: "PATCH",
    jar: userA.jar,
    body: { sections: editedSections, expectedVersion: 1 },
  });
  const patched = await json(patchResponse);
  check(
    patchResponse.status === 200,
    "owner patches the paper",
    `got ${patchResponse.status}`,
  );
  check(patched?.version === 2, "edit creates version 2", `v${patched?.version}`);
  check(
    patched?.totalMarks === 7 && patched?.questionCount === 2,
    "edit recalculates totals (7 marks, 2 questions)",
    JSON.stringify({ marks: patched?.totalMarks, questions: patched?.questionCount }),
  );
  check(
    patched?.result?.sections?.[0]?.questions?.[0]?.text ===
      "Edited: Which planet is the Red Planet?",
    "edited question text is persisted",
  );
  check(
    patched?.result?.sections?.[0]?.questions?.[1]?.text ===
      "Explain photosynthesis.",
    "non-target questions are preserved",
  );

  const bPatchesPaper = await request(`/api/assignments/${paper._id}`, {
    method: "PATCH",
    jar: userB.jar,
    body: { sections: editedSections, expectedVersion: 2 },
  });
  check(
    bPatchesPaper.status === 404,
    "other workspace cannot patch the paper",
    `got ${bPatchesPaper.status}`,
  );

  const studentPdf = await request(
    `/api/assignments/${paper._id}/pdf?variant=student`,
    { jar: userA.jar },
  );
  const answerPdf = await request(
    `/api/assignments/${paper._id}/pdf?variant=answer-key`,
    { jar: userA.jar },
  );
  check(
    studentPdf.status === 200 && answerPdf.status === 200,
    "owner downloads both PDF variants",
    `${studentPdf.status}/${answerPdf.status}`,
  );
  const studentBytes = Buffer.from(await studentPdf.arrayBuffer());
  const answerBytes = Buffer.from(await answerPdf.arrayBuffer());
  check(
    studentBytes.length < answerBytes.length,
    "student PDF stays free of answer-key content",
    `${studentBytes.length} vs ${answerBytes.length}`,
  );

  /* 4. Question bank save / isolation / insert */
  const bankPayload = {
    subject: "Physics",
    topic: "Section A",
    grade: "9",
    questionType: "Multiple Choice Questions",
    difficulty: "Easy",
    bloomLevel: "Remember",
    text: "Which gas do plants absorb during photosynthesis?",
    options: [
      { label: "A", text: "Oxygen" },
      { label: "B", text: "Carbon dioxide" },
      { label: "C", text: "Nitrogen" },
      { label: "D", text: "Hydrogen" },
    ],
    answer: "(B) Carbon dioxide",
    rubric: "1 mark for option B.",
    marks: 1,
    tags: ["photosynthesis"],
    sourcePaperId: paper._id,
  };

  const bankResponse = await request("/api/question-bank", {
    method: "POST",
    jar: userA.jar,
    body: bankPayload,
  });
  const bankItem = await json(bankResponse);
  check(
    bankResponse.status === 201,
    "saves a question to the workspace bank",
    `got ${bankResponse.status}`,
  );

  const bBank = await json(
    await request("/api/question-bank", { jar: userB.jar }),
  );
  check(
    Array.isArray(bBank?.items) && bBank.items.length === 0,
    "other workspace cannot see the bank question",
    JSON.stringify(bBank),
  );

  const bDeletesBank = await request(`/api/question-bank/${bankItem._id}`, {
    method: "DELETE",
    jar: userB.jar,
  });
  check(
    bDeletesBank.status === 404,
    "other workspace cannot delete the bank question",
    `got ${bDeletesBank.status}`,
  );

  const withBank = structuredClone(patched.result.sections);
  withBank[0].questions.push({
    id: randomUUID(),
    questionNumber: 3,
    questionType: bankPayload.questionType,
    text: bankPayload.text,
    options: bankPayload.options,
    difficulty: bankPayload.difficulty,
    bloomLevel: bankPayload.bloomLevel,
    marks: bankPayload.marks,
    answer: bankPayload.answer,
    rubric: bankPayload.rubric,
  });

  const patchBankResponse = await request(`/api/assignments/${paper._id}`, {
    method: "PATCH",
    jar: userA.jar,
    body: { sections: withBank, expectedVersion: 2 },
  });
  const withBankPatched = await json(patchBankResponse);
  check(
    patchBankResponse.status === 200 && withBankPatched?.version === 3,
    "inserts a bank question as version 3",
    `got ${patchBankResponse.status} v${withBankPatched?.version}`,
  );
  check(
    withBankPatched?.totalMarks === 8 &&
      withBankPatched?.questionCount === 3,
    "bank insert recalculates totals (8 marks, 3 questions)",
    JSON.stringify({
      marks: withBankPatched?.totalMarks,
      questions: withBankPatched?.questionCount,
    }),
  );

  /* 5. Single-question regeneration (mock provider) */
  const q1 = withBankPatched.result.sections[0].questions[0];
  const q2 = withBankPatched.result.sections[0].questions[1];

  const regenResponse = await request(
    `/api/assignments/${paper._id}/questions/${q1.id}/regenerate`,
    {
      method: "POST",
      jar: userA.jar,
      body: {
        sections: withBankPatched.result.sections,
        expectedVersion: 3,
        hint: "make it harder",
      },
    },
  );
  const regenerated = await json(regenResponse);
  check(
    regenResponse.status === 200,
    "regenerates a single question",
    `got ${regenResponse.status}`,
  );
  check(
    regenerated?.version === 4,
    "single-question regeneration creates version 4",
    `v${regenerated?.version}`,
  );

  const regeneratedQ1 = regenerated?.result?.sections?.[0]?.questions?.[0];
  const regeneratedQ2 = regenerated?.result?.sections?.[0]?.questions?.[1];
  check(
    regeneratedQ1?.id === q1.id &&
      regeneratedQ1?.text?.includes("(regenerated)"),
    "the target question changed and kept its id",
    JSON.stringify({ id: regeneratedQ1?.id, text: regeneratedQ1?.text }),
  );
  check(
    regeneratedQ2?.text === q2.text && regeneratedQ2?.marks === q2.marks,
    "other questions were untouched",
    JSON.stringify({ text: regeneratedQ2?.text, marks: regeneratedQ2?.marks }),
  );
  check(
    regeneratedQ1?.marks === 4 && regenerated?.totalMarks === 8,
    "regeneration preserves marks and totals",
    JSON.stringify({
      marks: regeneratedQ1?.marks,
      total: regenerated?.totalMarks,
    }),
  );

  const bRegen = await request(
    `/api/assignments/${paper._id}/questions/${q1.id}/regenerate`,
    {
      method: "POST",
      jar: userB.jar,
      body: {
        sections: withBankPatched.result.sections,
        expectedVersion: 3,
      },
    },
  );
  check(
    bRegen.status === 404,
    "other workspace cannot regenerate a question",
    `got ${bRegen.status}`,
  );

  /* 6. Single-question rate limit (10/min; one already used) */
  let lastRateStatus = 0;
  let lastRateHeaders = null;

  for (let attempt = 0; attempt < 10; attempt += 1) {
    const response = await request(
      `/api/assignments/${paper._id}/questions/${randomUUID()}/regenerate`,
      {
        method: "POST",
        jar: userA.jar,
        body: {
          sections: regenerated.result.sections,
          expectedVersion: 4,
        },
      },
    );
    lastRateStatus = response.status;
    lastRateHeaders = response.headers;
    await response.arrayBuffer();
  }

  check(
    lastRateStatus === 429,
    "single-question regeneration is rate limited",
    `got ${lastRateStatus}`,
  );
  check(
    Boolean(lastRateHeaders?.get("retry-after")),
    "rate limit returns Retry-After",
  );
  check(
    Boolean(lastRateHeaders?.get("x-ratelimit-limit")),
    "rate limit returns X-RateLimit-Limit",
  );

  await admin.end();

  /* 7. Direct RLS assertions */
  if (APP_DB_URL) {
    const app = postgres(APP_DB_URL, { max: 1 });

    try {
      const [unset] = await app`select count(*)::int as count from blueprints`;
      check(
        unset.count === 0,
        "RLS fails closed for blueprints without a workspace context",
        `saw ${unset.count}`,
      );

      await app`select set_config('app.workspace_id', ${workspaceA}, false)`;

      const [ownBlueprint] = await app`
        select count(*)::int as count from blueprints where id = ${blueprint._id}
      `;
      check(
        ownBlueprint.count === 1,
        "RLS exposes the owner's blueprint",
        `saw ${ownBlueprint.count}`,
      );

      const [ownBank] = await app`
        select count(*)::int as count from question_bank where id = ${bankItem._id}
      `;
      check(
        ownBank.count === 1,
        "RLS exposes the owner's bank question",
        `saw ${ownBank.count}`,
      );

      await app`select set_config('app.workspace_id', '', false)`;
    } finally {
      await app.end();
    }
  } else {
    console.log("SKIP  direct RLS assertions (VERIFY_APP_DATABASE_URL not set)");
  }

  console.log(
    `\n${failures === 0 ? "ALL CHECKS PASSED" : `${failures} CHECK(S) FAILED`}`,
  );
  process.exit(failures === 0 ? 0 : 1);
};

main().catch((error) => {
  console.error("Verification crashed:", error);
  process.exit(1);
});
