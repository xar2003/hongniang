import { watch } from 'vue';
import type { RouteLocationNormalizedLoaded, Router } from 'vue-router';
import { isSubmissionStatus, type SubmissionFilterState } from './submissionHelpers';
import { normalizeMemberFilterQuery } from '@/features/membership/membershipHelpers';

interface AdminRouteSyncOptions {
  route: RouteLocationNormalizedLoaded;
  router: Router;
  filters: SubmissionFilterState;
  reloadFirstPage: () => void;
  openDetailById: (id: number) => void;
}

export function useAdminSubmissionRouteSync(opts: AdminRouteSyncOptions) {
  const { route, router, filters, reloadFirstPage, openDetailById } = opts;

  function applyInitialQuery() {
    if (typeof route.query.ownerId === 'string') filters.ownerId = route.query.ownerId;
    if (isSubmissionStatus(route.query.status)) filters.status = route.query.status;
    if (typeof route.query.keyword === 'string') filters.keyword = route.query.keyword;
    const normalizedMember = normalizeMemberFilterQuery(route.query.memberFilter);
    if (normalizedMember) filters.memberFilter = normalizedMember;
    if (route.query.followUpDue === 'true' || route.query.followUpDue === '1') {
      filters.followUpDue = true;
    }
    if (
      route.query.expiringDays === '7' ||
      route.query.expiringDays === 'true' ||
      route.query.expiringDays === '1'
    ) {
      filters.expiringSoon = true;
    }
  }

  function openInitialSubmissionFromQuery() {
    if (typeof route.query.submissionId === 'string') {
      const id = Number(route.query.submissionId);
      if (Number.isInteger(id) && id > 0) openDetailById(id);
    }
  }

  function syncFlagQuery(
    key: 'followUpDue' | 'expiringDays' | 'memberFilter' | 'publicPool',
    activeValue: string | null
  ) {
    const nextQuery = { ...route.query };
    if (activeValue) nextQuery[key] = activeValue;
    else delete nextQuery[key];
    void router.replace({ query: nextQuery });
  }

  function clearFilterQueryParams() {
    const nextQuery = { ...route.query };
    delete nextQuery.followUpDue;
    delete nextQuery.expiringDays;
    delete nextQuery.memberFilter;
    delete nextQuery.publicPool;
    delete nextQuery.ownerId;
    delete nextQuery.status;
    delete nextQuery.keyword;
    void router.replace({ query: nextQuery });
  }

  watch(
    () => route.query.ownerId,
    (val) => {
      if (typeof val === 'string' && val !== filters.ownerId) {
        filters.ownerId = val;
        reloadFirstPage();
      }
    }
  );
  watch(
    () => route.query.status,
    (val) => {
      if (isSubmissionStatus(val) && val !== filters.status) {
        filters.status = val;
        reloadFirstPage();
      }
    }
  );
  watch(
    () => route.query.followUpDue,
    (val) => {
      const next = val === 'true' || val === '1';
      if (next !== filters.followUpDue) {
        filters.followUpDue = next;
        reloadFirstPage();
      }
    }
  );
  watch(
    () => route.query.expiringDays,
    (val) => {
      const next = val === '7' || val === 'true' || val === '1';
      if (next !== filters.expiringSoon) {
        filters.expiringSoon = next;
        reloadFirstPage();
      }
    }
  );
  watch(
    () => route.query.memberFilter,
    (val) => {
      const next = normalizeMemberFilterQuery(val);
      if (next !== filters.memberFilter) {
        filters.memberFilter = next;
        reloadFirstPage();
      }
    }
  );
  watch(
    () => route.query.submissionId,
    (val) => {
      if (typeof val === 'string') {
        const id = Number(val);
        if (Number.isInteger(id) && id > 0) openDetailById(id);
      }
    }
  );

  return {
    applyInitialQuery,
    openInitialSubmissionFromQuery,
    syncFlagQuery,
    clearFilterQueryParams,
  };
}
