export const PAGE_SIZES = [20, 50, 100];

export function keyOf(testId, stepNo) {
  return `${testId}::${stepNo}`;
}

export function applyCounts(cases, counts = {}) {
  for (const testCase of cases) {
    for (const step of testCase.steps) {
      step.count = Number(counts[keyOf(testCase.id, step.no)]) || 0;
      step.lastThumb = null;
    }
  }
}

export function collectCounts(cases) {
  const counts = {};
  for (const testCase of cases) {
    for (const step of testCase.steps) {
      if (step.count > 0) {
        counts[keyOf(testCase.id, step.no)] = step.count;
      }
    }
  }
  return counts;
}

export function caseTotal(testCase) {
  return testCase.steps.reduce((sum, step) => sum + (step.count || 0), 0);
}

export function totalShots(cases) {
  return cases.reduce((sum, testCase) => sum + caseTotal(testCase), 0);
}

function normalized(value) {
  return String(value ?? "").replace(/\s+/g, " ").trim().toLowerCase();
}

export function buildEntries(cases, query) {
  const q = normalized(query);
  const entries = [];

  for (const testCase of cases) {
    const caseHit =
      !q ||
      [testCase.id, testCase.title, testCase.workItem].some((value) =>
        normalized(value).includes(q)
      );
    const matchingSteps = q
      ? testCase.steps.filter(
          (step) => normalized(step.no).includes(q) || normalized(step.action).includes(q)
        )
      : testCase.steps;

    if (q && !caseHit && matchingSteps.length === 0) continue;

    entries.push({
      testCase,
      caseHit,
      steps: q && !caseHit ? matchingSteps : testCase.steps
    });
  }

  return entries;
}

export function paginate(entries, page, pageSize) {
  const size = PAGE_SIZES.includes(Number(pageSize)) ? Number(pageSize) : 20;
  const totalPages = Math.max(1, Math.ceil(entries.length / size));
  const current = Math.min(Math.max(1, Number(page) || 1), totalPages);
  const start = (current - 1) * size;
  return {
    items: entries.slice(start, start + size),
    page: current,
    totalPages,
    pageSize: size
  };
}

export function persistedPayload(state) {
  return {
    version: 1,
    rootDir: state.rootDir || null,
    sourceFile: state.sourceFile || null,
    pageSize: PAGE_SIZES.includes(Number(state.pageSize)) ? Number(state.pageSize) : 20,
    counts: collectCounts(state.cases),
    openCases: Object.entries(state.open || {})
      .filter(([, open]) => open)
      .map(([id]) => id)
  };
}

export function restoreOpenState(cases, openCases = [], openFirstWhenEmpty = true) {
  const open = {};
  if (openCases.length) {
    for (const id of openCases) open[id] = true;
  } else if (openFirstWhenEmpty && cases[0]) {
    open[cases[0].id] = true;
  }
  return open;
}
