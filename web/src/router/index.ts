import { defineComponent } from 'vue';
import { createRouter, createWebHistory, type RouteRecordRaw } from 'vue-router';
import { useAuthStore } from '@/stores/auth';

declare module 'vue-router' {
  interface RouteMeta {
    title?: string;
    public?: boolean;
    guestOnly?: boolean;
    requiresAuth?: boolean;
    requiresAdmin?: boolean;
    rootRedirect?: boolean;
  }
}

const RootRedirectPlaceholder = defineComponent({
  name: 'RootRedirectPlaceholder',
  render: () => null,
});

const routes: RouteRecordRaw[] = [
  {
    path: '/',
    name: 'Root',
    component: RootRedirectPlaceholder,
    meta: { rootRedirect: true },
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
    meta: { guestOnly: true, title: '登录' },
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
  if (to.meta.public) {
    return true;
  }

  const authStore = useAuthStore();
  if (!authStore.initialized) {
    await authStore.fetchMe();
  }

  const homePath = authStore.isAdmin ? '/admin/dashboard' : '/m/dashboard';

  if (to.meta.rootRedirect) {
    return authStore.isLoggedIn ? homePath : '/login';
  }

  if (to.meta.guestOnly) {
    if (authStore.isLoggedIn) {
      return homePath;
    }
    return true;
  }

  const requiresAuth = to.matched.some((record) => record.meta.requiresAuth);
  const requiresAdmin = to.matched.some((record) => record.meta.requiresAdmin);

  if (requiresAuth && !authStore.isLoggedIn) {
    return {
      path: '/login',
      query: to.fullPath && to.fullPath !== '/' ? { redirect: to.fullPath } : undefined,
    };
  }

  if (requiresAdmin && !authStore.isAdmin) {
    return '/m/dashboard';
  }

  return true;
});

router.afterEach((to) => {
  if (to.meta.public) return;
  const authStore = useAuthStore();
  const org = authStore.orgName || '红娘管理系统';
  if (to.meta.title) {
    document.title = `${to.meta.title} - ${org}`;
  }
});

export default router;
