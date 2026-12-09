import type { AuthIdentity } from "../lib/auth";
import { listCentralAcademicYears } from "../lib/academic-years";
import {
  canAccessAllAnalyticsUnits,
  listCentralEmployees,
  listCentralMentees,
  lookupCentralEmployee,
} from "../lib/central-access";
import {
  DASHBOARD_PERIODS,
  PERIOD_DIVISORS,
  YEARLY_TARGET_HOURS,
  periodDateRange,
  periodLabel,
  periodValueForDate,
  type AcademicCalendar,
  type DashboardPeriod,
} from "../lib/dashboard";
import {
  categoryValues,
  toCategorySlug,
} from "../lib/idp-contract";
import { prisma } from "../lib/prisma";
import type { IdpCategory } from "../generated/prisma/enums";

export type AnalyticsEmployee = {
  person_id: string;
  email: string;
  full_name: string;
  unit: string;
  unit_id: string;
};

type AnalyticsEntry = {
  centralPersonId: string;
  category: IdpCategory;
  durationMinutes: number;
  createdAt: Date;
};

type CategorySlug = (typeof categoryValues)[number];

const DAY_MS = 24 * 60 * 60 * 1_000;

export class AdminAnalyticsScopeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AdminAnalyticsScopeError";
  }
}

function rounded(value: number) {
  return Number(value.toFixed(2));
}

const yearlyTargetBySlug: Record<CategorySlug, number> = {
  career: YEARLY_TARGET_HOURS.CAREER,
  "physical-health": YEARLY_TARGET_HOURS.PHYSICAL_HEALTH,
  spirituality: YEARLY_TARGET_HOURS.SPIRITUALITY,
  "mental-health": YEARLY_TARGET_HOURS.MENTAL_HEALTH,
  community: YEARLY_TARGET_HOURS.COMMUNITY_INVOLVEMENT,
};

function periodTargetHours(category: CategorySlug, period: DashboardPeriod) {
  return yearlyTargetBySlug[category] / PERIOD_DIVISORS[period];
}

function emptyCategorySummary() {
  return Object.fromEntries(
    categoryValues.map((category) => [
      category,
      { entries: 0, durationMinutes: 0 },
    ]),
  ) as Record<CategorySlug, { entries: number; durationMinutes: number }>;
}

function jakartaParts(date: Date) {
  const values = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    values.find((value) => value.type === type)?.value ?? "";
  return { year: part("year"), month: part("month"), day: part("day") };
}

function trendBuckets(start: Date, end: Date) {
  const daily = (end.getTime() - start.getTime()) / DAY_MS <= 35;
  const buckets: Array<{ key: string; label: string }> = [];
  if (daily) {
    const format = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Jakarta",
      day: "numeric",
      month: "short",
    });
    for (let current = start; current < end; current = new Date(current.getTime() + DAY_MS)) {
      const parts = jakartaParts(current);
      buckets.push({
        key: `${parts.year}-${parts.month}-${parts.day}`,
        label: format.format(current),
      });
    }
    return { daily, buckets };
  }

  const startParts = jakartaParts(start);
  let year = Number(startParts.year);
  let month = Number(startParts.month);
  const format = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Jakarta",
    month: "short",
    year: "2-digit",
  });
  for (;;) {
    const instant = new Date(Date.UTC(year, month - 1, 1) - 7 * 60 * 60 * 1_000);
    if (instant >= end) break;
    buckets.push({
      key: `${year}-${String(month).padStart(2, "0")}`,
      label: format.format(instant),
    });
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }
  return { daily, buckets };
}

function trendKey(date: Date, daily: boolean) {
  const parts = jakartaParts(date);
  return daily
    ? `${parts.year}-${parts.month}-${parts.day}`
    : `${parts.year}-${parts.month}`;
}

export function buildAdminAnalyticsSnapshot(
  employees: AnalyticsEmployee[],
  entries: AnalyticsEntry[],
  period: { start: Date; end: Date },
  periodType: DashboardPeriod = "yearly",
) {
  const employeeByPerson = new Map(
    employees.map((employee) => [employee.person_id, employee]),
  );
  const staff = employees.map((employee) => ({
    personId: employee.person_id,
    name: employee.full_name,
    email: employee.email,
    unit: employee.unit,
    unitId: employee.unit_id,
    entries: 0,
    durationMinutes: 0,
    lastActivity: null as string | null,
    categories: emptyCategorySummary(),
  }));
  const staffByPerson = new Map(staff.map((employee) => [employee.personId, employee]));
  const categorySets = new Map<CategorySlug, Set<string>>(
    categoryValues.map((category) => [category, new Set<string>()]),
  );
  const categories = emptyCategorySummary();
  const participating = new Set<string>();
  const trendDefinition = trendBuckets(period.start, period.end);
  const trendMap = new Map(
    trendDefinition.buckets.map((bucket) => [
      bucket.key,
      { ...bucket, entries: 0, durationMinutes: 0, people: new Set<string>() },
    ]),
  );

  for (const entry of entries) {
    if (!employeeByPerson.has(entry.centralPersonId)) continue;
    const employee = staffByPerson.get(entry.centralPersonId)!;
    const category = toCategorySlug(entry.category);
    employee.entries += 1;
    employee.durationMinutes += entry.durationMinutes;
    employee.categories[category].entries += 1;
    employee.categories[category].durationMinutes += entry.durationMinutes;
    if (!employee.lastActivity || entry.createdAt.toISOString() > employee.lastActivity) {
      employee.lastActivity = entry.createdAt.toISOString();
    }
    categories[category].entries += 1;
    categories[category].durationMinutes += entry.durationMinutes;
    categorySets.get(category)!.add(entry.centralPersonId);
    participating.add(entry.centralPersonId);
    const bucket = trendMap.get(trendKey(entry.createdAt, trendDefinition.daily));
    if (bucket) {
      bucket.entries += 1;
      bucket.durationMinutes += entry.durationMinutes;
      bucket.people.add(entry.centralPersonId);
    }
  }

  const categoryBreakdown = categoryValues.map((category) => ({
    category,
    ...categories[category],
    staffCount: categorySets.get(category)!.size,
  }));
  const totalDurationMinutes = entries.reduce(
    (total, entry) => total + entry.durationMinutes,
    0,
  );
  const targetCategories = categoryBreakdown.map((item) => {
    const achievedHours = rounded(item.durationMinutes / 60);
    const targetHours = rounded(
      periodTargetHours(item.category, periodType) * employees.length,
    );
    return {
      category: item.category,
      achievedHours,
      targetHours,
      rate: rounded(targetHours > 0 ? (achievedHours / targetHours) * 100 : 0),
    };
  });
  const totalAchievedHours = rounded(totalDurationMinutes / 60);
  const totalTargetHours = rounded(
    targetCategories.reduce((total, item) => total + item.targetHours, 0),
  );
  const staffTargetHours = categoryValues.reduce(
    (total, category) => total + periodTargetHours(category, periodType),
    0,
  );
  const staffWithAchievement = staff.map((employee) => ({
    ...employee,
    achievementRate: rounded(
      staffTargetHours > 0
        ? (employee.durationMinutes / 60 / staffTargetHours) * 100
        : 0,
    ),
    categories: Object.fromEntries(
      categoryValues.map((category) => {
        const summary = employee.categories[category];
        const targetHours = periodTargetHours(category, periodType);
        return [
          category,
          {
            ...summary,
            achievementRate: rounded(
              targetHours > 0
                ? (summary.durationMinutes / 60 / targetHours) * 100
                : 0,
            ),
          },
        ];
      }),
    ),
  }));

  return {
    summary: {
      totalStaff: employees.length,
      participatingStaff: participating.size,
      participationRate: rounded(
        employees.length > 0 ? (participating.size / employees.length) * 100 : 0,
      ),
      totalEntries: entries.length,
      totalDurationMinutes,
      averageMinutesPerParticipant: rounded(
        participating.size > 0 ? totalDurationMinutes / participating.size : 0,
      ),
      targetAchievementRate: rounded(
        totalTargetHours > 0
          ? (totalAchievedHours / totalTargetHours) * 100
          : 0,
      ),
    },
    categories: categoryBreakdown.map((item) => ({
      ...item,
      contributionRate: rounded(
        totalDurationMinutes > 0
          ? (item.durationMinutes / totalDurationMinutes) * 100
          : 0,
      ),
    })),
    targetAchievement: {
      overall: {
        achievedHours: totalAchievedHours,
        targetHours: totalTargetHours,
        rate: rounded(
          totalTargetHours > 0
            ? (totalAchievedHours / totalTargetHours) * 100
            : 0,
        ),
      },
      categories: targetCategories,
    },
    trend: [...trendMap.values()].map(({ people, ...bucket }) => ({
      ...bucket,
      participatingStaff: people.size,
    })),
    staff: staffWithAchievement,
  };
}

async function allEmployees(unitId?: string) {
  const employees: AnalyticsEmployee[] = [];
  for (let page = 1; ; page += 1) {
    const result = await listCentralEmployees({
      page,
      size: 100,
      status: "ACTIVE",
      unitId,
    });
    employees.push(...result.data);
    if (page >= result.paging.total_page) break;
  }
  return employees;
}

async function analyticsScope(identity: AuthIdentity, requestedUnitId?: string) {
  const viewer = await lookupCentralEmployee(identity.personId);
  const canFilterUnits = canAccessAllAnalyticsUnits(identity.role, viewer);
  const ownUnitId = viewer?.unit_id.trim();
  if (!canFilterUnits && !ownUnitId) {
    throw new AdminAnalyticsScopeError(
      "Your Central unit is unavailable for staff analytics",
    );
  }
  const directoryEmployees = await allEmployees(
    canFilterUnits ? undefined : ownUnitId,
  );
  const units = [
    ...new Map(
      directoryEmployees.map((employee) => [
        employee.unit_id,
        { id: employee.unit_id, label: employee.unit },
      ]),
    ).values(),
  ].sort((left, right) => left.label.localeCompare(right.label));
  const unitId = canFilterUnits ? requestedUnitId : ownUnitId;
  const selectedUnit = unitId
    ? units.find((unit) => unit.id === unitId)
    : undefined;
  if (canFilterUnits && unitId && !selectedUnit) {
    throw new AdminAnalyticsScopeError(
      "The selected Central unit is unavailable for staff analytics",
    );
  }
  const employees = unitId
    ? directoryEmployees.filter((employee) => employee.unit_id === unitId)
    : directoryEmployees;
  const allUnits = canFilterUnits && !unitId;
  return {
    employees,
    allUnits,
    canFilterUnits,
    unitId: unitId ?? null,
    units,
    label: allUnits
      ? "All accessible units"
      : selectedUnit?.label ?? viewer?.unit ?? "Own unit",
  };
}

async function analyticsForEmployees(
  identity: AuthIdentity,
  employees: AnalyticsEmployee[],
  input: { period: DashboardPeriod; value?: string },
  academicYears: AcademicCalendar[],
) {
  const personIds = employees.map((employee) => employee.person_id);
  const selectedPeriod = periodDateRange(
    input.period,
    input.value,
    academicYears,
  );
  const baseWhere = {
    centralOrganizationId: identity.organizationId,
    centralPersonId: { in: personIds },
  };
  const [dates, entries] = personIds.length > 0
    ? await Promise.all([
        prisma.idpEntry.findMany({
          where: baseWhere,
          select: { createdAt: true },
          distinct: ["createdAt"],
        }),
        prisma.idpEntry.findMany({
          where: {
            ...baseWhere,
            createdAt: { gte: selectedPeriod.start, lt: selectedPeriod.end },
          },
          select: {
            centralPersonId: true,
            category: true,
            durationMinutes: true,
            createdAt: true,
          },
          orderBy: { createdAt: "asc" },
        }),
      ])
    : [[], []];
  return {
    ...buildAdminAnalyticsSnapshot(
      employees,
      entries,
      selectedPeriod,
      input.period,
    ),
    period: {
      type: input.period,
      value: selectedPeriod.value,
      label: periodLabel(input.period, selectedPeriod.value, academicYears),
      start: selectedPeriod.start.toISOString(),
      end: selectedPeriod.end.toISOString(),
    },
    periods: periodOptions(dates, academicYears),
  };
}

function periodOptions(
  dates: Array<{ createdAt: Date }>,
  academicYears: AcademicCalendar[],
) {
  const now = new Date();
  const current = Object.fromEntries(
    DASHBOARD_PERIODS.map((period) => [
      period,
      periodValueForDate(period, now, academicYears),
    ]),
  ) as Record<DashboardPeriod, string>;
  const options = Object.fromEntries(
    DASHBOARD_PERIODS.map((period) => {
      const values = new Set([
        current[period],
        ...(period === "yearly"
          ? academicYears.map((year) => year.academicYear)
          : period === "semester"
            ? academicYears.flatMap((year) =>
                year.semesters.map((semester) => `${year.academicYear}-S${semester.position}`),
              )
            : []),
        ...dates.map((row) =>
          periodValueForDate(period, row.createdAt, academicYears),
        ),
      ]);
      return [
        period,
        [...values]
          .sort(
            (left, right) =>
              periodDateRange(period, right, academicYears).start.getTime() -
              periodDateRange(period, left, academicYears).start.getTime(),
          )
          .map((value) => ({
            value,
            label: periodLabel(period, value, academicYears),
            ...(period === "yearly" || period === "semester"
              ? {
                  status: academicYears
                    .find((year) => value.startsWith(year.academicYear))
                    ?.status?.toLowerCase(),
                }
              : {}),
          })),
      ];
    }),
  );
  return { current, options };
}

export async function getAdminAnalytics(
  identity: AuthIdentity,
  input: { period: DashboardPeriod; value?: string; unitId?: string },
) {
  const [scope, academicYears] = await Promise.all([
    analyticsScope(identity, input.unitId),
    listCentralAcademicYears(),
  ]);
  const analytics = await analyticsForEmployees(
    identity,
    scope.employees,
    input,
    academicYears,
  );
  return {
    ...analytics,
    scope: {
      allUnits: scope.allUnits,
      canFilterUnits: scope.canFilterUnits,
      unitId: scope.unitId,
      units: scope.units,
      label: scope.label,
    },
  };
}

// Analytics over only the staff CARE assigned to this mentor, from any unit.
export async function getMentorAnalytics(
  identity: AuthIdentity,
  input: { period: DashboardPeriod; value?: string },
) {
  const [assignments, academicYears] = await Promise.all([
    listCentralMentees(identity.personId),
    listCentralAcademicYears(),
  ]);
  const employees: AnalyticsEmployee[] = assignments.map((row) => ({
    person_id: row.mentee.person_id,
    email: row.mentee.email,
    full_name: row.mentee.full_name,
    unit: row.mentee.unit?.name ?? "Not specified",
    unit_id: row.mentee.unit?.id ?? "",
  }));
  const analytics = await analyticsForEmployees(identity, employees, input, academicYears);
  const units = [
    ...new Map(employees.map((employee) => [employee.unit_id, { id: employee.unit_id, label: employee.unit }])).values(),
  ].sort((left, right) => left.label.localeCompare(right.label));
  return {
    ...analytics,
    scope: {
      allUnits: false,
      canFilterUnits: false,
      unitId: null,
      units,
      label: "your mentored staff",
    },
  };
}

export async function getStaffAnalytics(
  identity: AuthIdentity,
  employee: AnalyticsEmployee,
  input: { period: DashboardPeriod; value?: string },
) {
  const academicYears = await listCentralAcademicYears();
  const analytics = await analyticsForEmployees(
    identity,
    [employee],
    input,
    academicYears,
  );
  return {
    ...analytics,
    scope: {
      allUnits: false,
      canFilterUnits: false,
      unitId: employee.unit_id,
      units: [{ id: employee.unit_id, label: employee.unit }],
      label: employee.full_name,
    },
  };
}
