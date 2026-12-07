import { createRouter, createWebHistory, type RouteRecordRaw } from 'vue-router';
import { useAuthStore } from '@/stores/auth';

declare module 'vue-router' {
  interface RouteMeta {
    title?: string;
    public?: boolean;
    guestOnly?: boolean;
    requiresAuth?: boolean;
    requiresAdmin?: boolean;
  }
}

const routes: RouteRecordRaw[] = [
  {
    path: '/',
    name: 'SquareHome',
    component: () => import('@/views/client/SquareHomeView.vue'),
    meta: { public: true, title: '非诚勿扰交友圈' },
  },
  {
    path: '/square',
    redirect: '/',
  },
  {
    path: '/client/login',
    name: 'ClientLogin',
    component: () => import('@/views/client/ClientLoginView.vue'),
    meta: { public: true, title: '嘉宾登录' },
  },
  {
    path: '/client/me',
    name: 'ClientProfile',
    component: () => import('@/views/client/ClientProfileView.vue'),
    meta: { public: true, title: '我的交友主页' },
  },
  {
    path: '/board',
    name: 'AnonymousBoard',
    component: () => import('@/views/client/AnonymousBoardView.vue'),
    meta: { public: true, title: '缘分树洞与留言墙' },
  },
  {
    path: '/g/:guestCode',
    name: 'GuestShareCard',
    component: () => import('@/views/client/GuestShareCardView.vue'),
    meta: { public: true, title: '精选嘉宾名片' },
  },
  {
    path: '/f/:code',
    name: 'PublicForm',
    component: () => import('@/views/public/FormSubmitView.vue'),
    meta: { public: true, title: '缘分信息登记' },
  },
  {
    path: '/login',
    name: 'Login',
    component: () => import('@/views/auth/LoginView.vue'),
    meta: { guestOnly: true, title: '员工登录' },
  },
  {
    path: '/m',
    component: () => import('@/views/matchmaker/MatchmakerLayout.vue'),
    redirect: '/m/dashboard',
    meta: { requiresAuth: true },
    children: [
      {
        path: 'dashboard',
        name: 'MatchmakerDashboard',
        component: () => import('@/views/matchmaker/MatchmakerDashboard.vue'),
        meta: { title: '红娘工作台' },
      },
      {
        path: 'requests',
        name: 'MatchmakerRequests',
        component: () => import('@/views/matchmaker/MatchmakerRequestsView.vue'),
        meta: { title: '牵线意向单' },
      },
      {
        path: 'profile-requests',
        name: 'MatchmakerProfileRequests',
        component: () => import('@/views/matchmaker/MatchmakerProfileRequestsView.vue'),
        meta: { title: '资料变更审核' },
      },
      {
        path: 'board',
        name: 'MatchmakerBoard',
        component: () => import('@/views/matchmaker/MatchmakerBoardView.vue'),
        meta: { title: '留言墙巡查' },
      },
      {
        path: 'form',
        name: 'MatchmakerForm',
        component: () => import('@/views/matchmaker/FormBuilderView.vue'),
        meta: { title: '表单配置' },
      },
      {
        path: 'qrcode',
        name: 'MatchmakerQrcode',
        component: () => import('@/views/matchmaker/QrPosterView.vue'),
        meta: { title: '专属二维码与海报' },
      },
    ],
  },
  {
    path: '/admin',
    component: () => import('@/views/admin/AdminLayout.vue'),
    redirect: '/admin/dashboard',
    meta: { requiresAuth: true, requiresAdmin: true },
    children: [
      {
        path: 'dashboard',
        name: 'AdminDashboard',
        component: () => import('@/views/admin/AdminDashboard.vue'),
        meta: { title: '总览与业绩' },
      },
      {
        path: 'matchmakers',
        name: 'AdminMatchmakers',
        component: () => import('@/views/admin/MatchmakerManage.vue'),
        meta: { title: '红娘团队管理' },
      },
      {
        path: 'submissions',
        name: 'AdminSubmissions',
        component: () => import('@/views/admin/SubmissionManage.vue'),
        meta: { title: '全量客户与提成' },
      },
      {
        path: 'requests',
        name: 'AdminRequests',
        component: () => import('@/views/admin/AdminRequestsView.vue'),
        meta: { title: '全公司牵线意向单' },
      },
      {
        path: 'profile-requests',
        name: 'AdminProfileRequests',
        component: () => import('@/views/admin/AdminProfileRequestsView.vue'),
        meta: { title: '资料变更审核' },
      },
      {
        path: 'celebrations',
        name: 'AdminCelebrations',
        component: () => import('@/views/admin/CelebrationManage.vue'),
        meta: { title: '牵手喜报管理' },
      },
      {
        path: 'board',
        name: 'AdminBoard',
        component: () => import('@/views/admin/BoardManageView.vue'),
        meta: { title: '留言墙内容治理' },
      },
      {
        path: 'reports',
        name: 'AdminReports',
        component: () => import('@/views/admin/ReportsManageView.vue'),
        meta: { title: '举报与风控处置' },
      },
      {
        path: 'audit',
        name: 'admin-audit',
        component: () => import('@/views/admin/AuditLogsView.vue'),
        meta: { title: '防飞单安全审计中心' },
      },
      {
        path: 'storage',
        name: 'AdminStorage',
        component: () => import('@/views/admin/StorageAndSettings.vue'),
        meta: { title: '存储清理与设置' },
      },
    ],
  },
  {
    path: '/:pathMatch(.*)*',
    redirect: '/',
  },
];

const router = createRouter({
  history: createWebHistory(),
  routes,
  scrollBehavior() {
    return { top: 0 };
  },
});

router.beforeEach(async (to) => {
  const requiresAuth = to.matched.some((record) => record.meta.requiresAuth);
  const guestOnly = to.matched.some((record) => record.meta.guestOnly);

  if (!requiresAuth && !guestOnly) {
    return true;
  }

  const authStore = useAuthStore();
  if (!authStore.initialized) {
    await authStore.fetchMe();
  }

  const homePath = authStore.isAdmin ? '/admin/dashboard' : '/m/dashboard';

  if (guestOnly) {
    if (authStore.isLoggedIn) {
      return homePath;
    }
    return true;
  }

  if (requiresAuth && !authStore.isLoggedIn) {
    return {
      path: '/login',
      query: to.fullPath && to.fullPath !== '/' ? { redirect: to.fullPath } : undefined,
    };
  }

  const requiresAdmin = to.matched.some((record) => record.meta.requiresAdmin);
  if (requiresAdmin && !authStore.isAdmin) {
    return '/m/dashboard';
  }

  return true;
});

router.afterEach((to) => {
  if (to.name === 'PublicForm') return;
  if (to.meta.public) {
    if (to.meta.title) {
      document.title = to.meta.title;
    }
    return;
  }
  const authStore = useAuthStore();
  const org = authStore.orgName || '红娘管理系统';
  if (to.meta.title) {
    document.title = `${to.meta.title} - ${org}`;
  }
});

export default router;
