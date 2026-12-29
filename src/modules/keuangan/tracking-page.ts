import "server-only";

import { eq, gte, isNull, lte, sql } from "drizzle-orm";
import { cashCategories, cashTransactions, residents } from "@/db/schema";
import { secureAction } from "@/lib/action";
import { PAGE_SIZE } from "@/lib/pagination";
import { groupScoped } from "@/lib/scope";
import { buildCashTracking, compactTracking, type TrackingPage, type TrackingResident, type TrackingTransaction } from "./tracking";
import { trackingPageSchema } from "./validators";

type PageResult = {
  configured: string | null;
  first_month: string | null;
  total: string;
  deposits: number;
  nominal: number;
  active_count: number;
  paid_count: number;
  late_count: number;
  current_count: number;
  page: number;
  pages: number;
  reset_filters: boolean;
  people: TrackingResident[];
  payments: TrackingTransaction[];
};

export const getTrackingPage = secureAction({
  kind: "read",
  module: "keuangan",
  action: "lihat",
  schema: trackingPageSchema,
  async handler({ db, orgId, groupId, input }): Promise<TrackingPage> {
    const scope = groupScoped(orgId, groupId);
    const { year, categoryId, status, search, page, focusId } = input;
    const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Jakarta" });
    const current = today.slice(0, 7) + "-01";
    const start = year + "-01-01";
    const end = year + "-12-01";
    const categoryWhere = scope.where(cashCategories,
      eq(cashCategories.type, "kas_rutin"), eq(cashCategories.id, categoryId));
    const paymentWhere = scope.where(cashTransactions,
      eq(cashTransactions.type, "kas_rutin"), eq(cashTransactions.categoryId, categoryId),
      isNull(cashTransactions.cancelledAt), gte(cashTransactions.periodMonth, start),
      lte(cashTransactions.periodMonth, end));
    const residentWhere = scope.where(residents, isNull(residents.archivedAt));
    const statusMatch = status === "paid" ? sql`due > 0 and late = 0`
      : status === "unpaid" ? sql`late > 0` : sql`true`;

    // Satu snapshot untuk ringkasan, posisi warga setelah pembayaran, dan isi halaman.
    // Setoran warga yang diarsipkan tetap masuk kas, tetapi tidak masuk daftar warga aktif.
    const { rows: [result] } = await db.execute<PageResult>(sql`
      with category as (
        select metadata->>'duesStartMonth' as configured
        from ${cashCategories} where ${categoryWhere}
      ), deposits as (
        select resident_id, period_month, amount from ${cashTransactions}
        where ${paymentWhere} and exists (select 1 from category)
      ), totals as (
        select coalesce(sum(amount), 0) as total, count(*)::int as deposits,
          min(period_month) as first_month,
          coalesce((select amount from deposits group by amount
                    order by count(*) desc, amount desc limit 1), 0) as nominal
        from deposits
      ), obligations as (
        select m::date as month
        from generate_series(${start}::timestamp, ${end}::timestamp, interval '1 month') m
        cross join category cross join totals
        where m >= coalesce((configured || '-01')::date, first_month) and m <= ${current}::date
      ), monthly as (
        select resident_id, period_month, sum(amount) as amount
        from deposits group by resident_id, period_month
      ), paid as (
        select resident_id, bool_or(period_month = ${current}::date) as paid_now,
          count(*) filter (where month < ${current}::date) as past_paid
        from monthly left join obligations on period_month = month group by resident_id
      ), active as (
        select id, name, address, paid_now, (select count(*) from obligations) as due,
          (select count(*) from obligations where month < ${current}::date)
            - coalesce(past_paid, 0) as late
        from ${residents} left join paid on resident_id = ${residents.id}
        where ${residentWhere} and exists (select 1 from category)
      ), matched as (
        select *, (${statusMatch} and strpos(lower(name || ' ' || coalesce(address, '')), lower(${search})) > 0) as matches
        from active
      ), counts as (
        select count(*)::int as active_count,
          (count(*) filter (where paid_now))::int as current_count,
          (count(*) filter (where late > 0))::int as late_count,
          (count(*) filter (where due > 0 and late = 0))::int as paid_count,
          exists (select 1 from matched where id = ${focusId ?? null}::uuid and not matches) as reset_filters
        from matched
      ), ranked as (
        select id, name, address, row_number() over (order by name, id) as position
        from matched where matches or (select reset_filters from counts)
      ), bounds as (
        select ceil(count(*)::numeric / ${PAGE_SIZE})::int as pages,
          ((max(position) filter (where id = ${focusId ?? null}::uuid) - 1) / ${PAGE_SIZE} + 1)::int as focus_page
        from ranked
      ), pagination as (
        select pages, greatest(1, least(pages, coalesce(focus_page, ${page}::int))) as page from bounds
      ), visible as (
        select id, name, address, position from ranked order by position
        limit ${PAGE_SIZE} offset (select (page - 1) * ${PAGE_SIZE} from pagination)
      )
      select counts.*, pagination.*, totals.total, totals.deposits, totals.nominal,
        (select configured from category) as configured,
        to_char(totals.first_month, 'YYYY-MM') as first_month,
        coalesce((select json_agg(json_build_object('id', id, 'name', name, 'address', address)
          order by position) from visible), '[]') as people,
        coalesce((select json_agg(json_build_object('residentId', resident_id,
          'periodMonth', period_month, 'amount', amount))
          from monthly join visible on visible.id = resident_id), '[]') as payments
      from counts cross join pagination cross join totals
    `);

    const startMonth = result.configured ?? result.first_month;
    const visible = buildCashTracking({
      year, today, startMonth, residents: result.people, transactions: result.payments,
    });
    return {
      ...compactTracking(visible),
      startSource: result.configured ? "category" : result.first_month ? "transaction" : null,
      nominal: result.nominal,
      totalCollected: Number(result.total),
      transactionCount: result.deposits,
      residentCount: result.active_count,
      paidCurrentMonth: result.current_count,
      lunasCount: result.paid_count,
      arrearsCount: result.late_count,
      page: result.page,
      pages: result.pages,
      resetFilters: result.reset_filters,
    };
  },
});
