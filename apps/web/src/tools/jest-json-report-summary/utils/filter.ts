import { compareByDurationDesc } from "./aggregate";
import type {
  Assertion,
  FilteredReport,
  JestFilters,
  JestReport,
} from "./types";

function matchesQuery(assertion: Assertion, query: string): boolean {
  if (!query) return true;
  const haystack = [
    assertion.suiteName,
    assertion.fullName,
    assertion.title,
    assertion.ancestorTitles.join(" › "),
    assertion.failureMessages.join("\n"),
  ]
    .join("\n")
    .toLocaleLowerCase();
  return haystack.includes(query);
}

export function filterReport(
  report: JestReport,
  filters: JestFilters,
): FilteredReport {
  const query = filters.query.trim().toLocaleLowerCase();
  const selectedSuite =
    filters.suiteId === "all" ? null : filters.suiteId;

  const assertions = report.assertions.filter((assertion) => {
    if (selectedSuite && assertion.suiteId !== selectedSuite) return false;
    if (filters.status !== "all" && assertion.status !== filters.status) {
      return false;
    }
    return matchesQuery(assertion, query);
  });

  const visibleSuiteIds = new Set(
    assertions.map((assertion) => assertion.suiteId),
  );
  const suites = report.suites.filter((suite) => {
    if (selectedSuite && suite.id !== selectedSuite) return false;
    if (filters.status === "all" && query === "") return true;
    return visibleSuiteIds.has(suite.id);
  });

  const slowestAssertions = [...assertions]
    .filter((assertion) => assertion.durationMs !== null)
    .sort(
      (a, b) =>
        compareByDurationDesc(a, b) ||
        a.suiteName.localeCompare(b.suiteName) ||
        a.fullName.localeCompare(b.fullName),
    );
  const slowestSuites = [...suites]
    .filter((suite) => suite.durationMs !== null)
    .sort(
      (a, b) =>
        compareByDurationDesc(a, b) || a.name.localeCompare(b.name),
    );

  return {
    assertions,
    failures: assertions.filter(
      (assertion) => assertion.status === "failed",
    ),
    suites,
    slowestAssertions,
    slowestSuites,
  };
}

export function topSlowest<T extends { durationMs: number | null }>(
  items: readonly T[],
  limit: number,
): T[] {
  return items.slice(0, Math.max(0, Math.floor(limit)));
}

export function suiteOptions(report: JestReport | null) {
  return [
    { value: "all", label: "全部套件" },
    ...(report?.suites ?? []).map((suite) => ({
      value: suite.id,
      label: suite.name,
    })),
  ];
}
